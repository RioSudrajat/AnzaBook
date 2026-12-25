import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { encodeZeroWidthFingerprint } from "@starter/shared/drm-steganography";
import { createApp } from "../app";
import { db } from "../db";
import { articleHighlights, memberships, user } from "../db/schema";
import { agent, originHeader, setRole, signUp } from "./helpers";

const app = createApp();

async function getUserIdByEmail(email: string): Promise<string> {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  if (!row) throw new Error(`User not found: ${email}`);
  return row.id;
}

describe("Creator Articles API, Paywall, Bookmarks, and Studio", () => {
  it("supports lazy drafts, enforces publish completeness (422), optimistic locking (409), and preserves explicit null coverUrl", async () => {
    const suffix = randomUUID().slice(0, 6);
    const author = agent(app);
    await signUp(author, `Author Draft ${suffix}`);

    // 1. Lazy empty draft succeeds
    const reqId = randomUUID();
    const createDraft = await author
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        requestId: reqId,
        postType: "article",
        status: "draft",
        title: null,
        bodyText: "",
      });
    expect(createDraft.status).toBe(201);
    const postId = createDraft.body.data.id as string;
    expect(createDraft.body.data.status).toBe("draft");
    expect(createDraft.body.data.version).toBe(1);

    // 2. Idempotent retry with same requestId returns existing draft
    const duplicateDraft = await author
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        requestId: reqId,
        postType: "article",
        status: "draft",
        title: null,
        bodyText: "",
      });
    expect(duplicateDraft.status).toBe(201);
    expect(duplicateDraft.body.data.id).toBe(postId);

    // 3. Attempting to publish incomplete draft returns 422 ARTICLE_INCOMPLETE
    const badPublish = await author
      .patch(`/api/creator/posts/${postId}`)
      .set(originHeader)
      .send({ status: "published", expectedVersion: 1 });
    expect(badPublish.status).toBe(422);
    expect(badPublish.body.error.code).toBe("ARTICLE_INCOMPLETE");

    // 4. Autosave with TipTap JSON derives bodyText, wordCount, mediaUrls, and preserves explicit null coverUrl
    const docWithImage = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Ini adalah paragraf pembuka artikel panjang tentang kebiasaan membaca di ruang baca publik.",
            },
          ],
        },
        {
          type: "image",
          attrs: {
            src: "/api/media/images/11111111-1111-1111-1111-111111111111.webp",
            alt: "Sudut baca",
          },
        },
      ],
    };

    const setNoCover = await author
      .patch(`/api/creator/posts/${postId}`)
      .set(originHeader)
      .send({
        expectedVersion: 1,
        title: "Catatan Ruang Baca",
        coverUrl: null,
        bodyJson: docWithImage,
      });
    expect(setNoCover.status).toBe(200);
    expect(setNoCover.body.data.version).toBe(2);
    expect(setNoCover.body.data.coverUrl).toBeNull();
    expect(setNoCover.body.data.mediaUrls).toEqual([
      "/api/media/images/11111111-1111-1111-1111-111111111111.webp",
    ]);
    expect(setNoCover.body.data.wordCount).toBeGreaterThan(8);

    // Follow-up autosave without coverUrl field must NOT overwrite null coverUrl
    const secondAutosave = await author
      .patch(`/api/creator/posts/${postId}`)
      .set(originHeader)
      .send({
        expectedVersion: 2,
        excerpt: "Ringkasan singkat ruang baca",
        bodyJson: docWithImage,
      });
    expect(secondAutosave.status).toBe(200);
    expect(secondAutosave.body.data.version).toBe(3);
    expect(secondAutosave.body.data.coverUrl).toBeNull();

    // 5. Stale expectedVersion triggers 409 VERSION_CONFLICT
    const stalePatch = await author
      .patch(`/api/creator/posts/${postId}`)
      .set(originHeader)
      .send({
        expectedVersion: 2,
        title: "Timpa Basi",
      });
    expect(stalePatch.status).toBe(409);
    expect(stalePatch.body.error.code).toBe("VERSION_CONFLICT");

    // 6. Publish succeeds and auto-extracts quoteText
    const publishRes = await author
      .patch(`/api/creator/posts/${postId}`)
      .set(originHeader)
      .send({
        expectedVersion: 3,
        status: "published",
        topicTag: "Literasi",
      });
    expect(publishRes.status).toBe(200);
    expect(publishRes.body.data.status).toBe("published");
    expect(publishRes.body.data.quoteText).toContain("Ini adalah paragraf");

    // 7. Editing an already-published article to empty title fails with 422 ARTICLE_INCOMPLETE
    const breakPublished = await author
      .patch(`/api/creator/posts/${postId}`)
      .set(originHeader)
      .send({
        expectedVersion: publishRes.body.data.version,
        title: "",
      });
    expect(breakPublished.status).toBe(422);
    expect(breakPublished.body.error.code).toBe("ARTICLE_INCOMPLETE");
  });

  it("accepts ~200 KB article payloads via articleJsonBody and rejects note with bodyJson", async () => {
    const suffix = randomUUID().slice(0, 6);
    const author = agent(app);
    await signUp(author, `Large Article ${suffix}`);

    // Rich-text AST ~127 KB serialized JSON (>100 KB default jsonBody cap) while keeping plain text under 60k chars
    const paragraphs = Array.from({ length: 300 }, (_, idx) => ({
      type: "paragraph",
      content: [
        {
          type: "text",
          marks: [{ type: "bold" }],
          text: `Bagian ${idx + 1}: `,
        },
        {
          type: "text",
          marks: [
            {
              type: "link",
              attrs: {
                href: `https://avens.my.id/referensi/esais-panjang-bagian-${idx + 1}`,
              },
            },
          ],
          text: "Membaca memperluas cakrawala pemikiran, ",
        },
        {
          type: "text",
          marks: [{ type: "highlight", attrs: { color: "paper-yellow" } }],
          text: "menumbuhkan empati sosial, dan melatih ketelitian bernalar bagi pembaca.",
        },
      ],
    }));

    const payload = {
      postType: "article" as const,
      status: "draft" as const,
      title: "Esai Panjang 180KB",
      bodyJson: { type: "doc", content: paragraphs },
    };
    expect(Buffer.byteLength(JSON.stringify(payload), "utf8")).toBeGreaterThan(
      110 * 1024,
    );

    const largeCreate = await author
      .post("/api/creator/posts")
      .set(originHeader)
      .send(payload);
    expect(largeCreate.status).toBe(201);
    expect(largeCreate.body.data.wordCount).toBeGreaterThan(2500);

    const noteWithJson = await author
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "note",
        status: "published",
        bodyText: "Catatan biasa",
        bodyJson: { type: "doc", content: [] },
      });
    expect(noteWithJson.status).toBe(422);
  });

  it("enforces paid tier RBAC, fail-closed paywall truncation, summary projection on feed/studio, and owner-only /edit endpoint", async () => {
    const suffix = randomUUID().slice(0, 6);
    const regularUser = agent(app);
    const regularEmail = await signUp(regularUser, `Regular ${suffix}`);
    const regularId = await getUserIdByEmail(regularEmail);

    const author = agent(app);
    const authorEmail = await signUp(author, `Verified Author ${suffix}`);
    const authorId = await getUserIdByEmail(authorEmail);

    const nakamaReader = agent(app);
    const nakamaEmail = await signUp(nakamaReader, `Nakama Reader ${suffix}`);
    const nakamaId = await getUserIdByEmail(nakamaEmail);

    // Regular user cannot create paid article
    const forbiddenPaid = await regularUser
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "article",
        status: "published",
        accessTier: "paid",
        title: "Coba Berbayar",
        bodyText: "Isi cukup panjang untuk menguji batas akses berbayar.",
      });
    expect(forbiddenPaid.status).toBe(403);

    // Promote author to verified and grant Nakama to nakamaReader
    await db
      .update(user)
      .set({ authorStatus: "verified" })
      .where(eq(user.id, authorId));
    await db.insert(memberships).values({
      userId: nakamaId,
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
    });

    const paidDoc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Paragraf pembuka publik sebelum dinding pratinjau Nakama.",
            },
          ],
        },
        { type: "nakamaPaywall" },
        {
          type: "blockquote",
          content: [
            {
              type: "text",
              text: "RAHASIA_NAKAMA_TIDAK_BOLEH_BOCOR_KE_NON_MEMBER",
            },
          ],
        },
        {
          type: "image",
          attrs: {
            src: "/api/media/images/22222222-2222-2222-2222-222222222222.webp",
          },
        },
      ],
    };

    const createdPaid = await author
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "article",
        status: "published",
        accessTier: "paid",
        title: "Esai Eksklusif Nakama",
        bodyJson: paidDoc,
      });
    expect(createdPaid.status).toBe(201);
    const paidId = createdPaid.body.data.id as string;
    // Auto cover/quote must NOT leak post-paywall content
    expect(createdPaid.body.data.coverUrl).toBeNull();
    expect(createdPaid.body.data.quoteText ?? "").not.toContain(
      "RAHASIA_NAKAMA",
    );

    // Non-Nakama reader receives truncated preview only (no secret text, no secret mediaUrls)
    const anonDetail = await request(app).get(
      `/api/creator/discussions/article/${paidId}`,
    );
    expect(anonDetail.status).toBe(200);
    expect(anonDetail.body.data.creatorPost.isPaywalled).toBe(true);
    expect(anonDetail.body.data.creatorPost.previewTruncated).toBe(true);
    expect(anonDetail.body.data.creatorPost.mediaUrls).toEqual([]);
    expect(JSON.stringify(anonDetail.body.data.creatorPost)).not.toContain(
      "RAHASIA_NAKAMA",
    );
    expect(anonDetail.body.data.creatorPost.bodyText).toContain(
      "Paragraf pembuka publik",
    );
    expect(
      anonDetail.body.data.creatorPost.readingTimeMinutes,
    ).toBeGreaterThanOrEqual(1);

    // Nakama reader receives full content
    const nakamaDetail = await nakamaReader.get(
      `/api/creator/discussions/article/${paidId}`,
    );
    expect(nakamaDetail.status).toBe(200);
    expect(nakamaDetail.body.data.creatorPost.isPaywalled).toBe(false);
    expect(JSON.stringify(nakamaDetail.body.data.creatorPost)).toContain(
      "RAHASIA_NAKAMA",
    );

    // Feed summary projection omits bodyJson for articles
    const feedRes = await request(app).get("/api/creator/feed?mode=for_you");
    expect(feedRes.status).toBe(200);
    const feedArticle = feedRes.body.data.items.find(
      (it: { kind: string; id: string }) =>
        it.kind === "article" && it.id === paidId,
    );
    expect(feedArticle).toBeDefined();
    expect(feedArticle.creatorPost.bodyJson).toBeNull();
    expect(feedArticle.creatorPost.bodyText).toBe("");
    expect(feedArticle.creatorPost.readingTimeMinutes).toBeGreaterThanOrEqual(
      1,
    );

    // Owner-only /edit endpoint
    const ownerEdit = await author.get(`/api/creator/posts/${paidId}/edit`);
    expect(ownerEdit.status).toBe(200);
    expect(ownerEdit.body.data.bodyJson).not.toBeNull();

    const otherEdit = await regularUser.get(
      `/api/creator/posts/${paidId}/edit`,
    );
    expect(otherEdit.status).toBe(404);

    // Prevent unused var warning
    expect(regularId).toBeTruthy();
  });

  it("supports atomic bookmarks, /studio/posts search/filter/sort/counts, and keeps /posts/mine array backward-compatible", async () => {
    const suffix = randomUUID().slice(0, 6);
    const author = agent(app);
    await signUp(author, `Studio Author ${suffix}`);
    const reader = agent(app);
    await signUp(reader, `Bookmark Reader ${suffix}`);

    const pubArticle = await author
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "article",
        status: "published",
        title: `Manifesto 100%_Literasi ${suffix}`,
        topicTag: "Penerbitan",
        bodyText:
          "Artikel panjang terbit untuk menguji bookmark, pencarian studio, dan kompatibilitas daftar.",
      });
    expect(pubArticle.status).toBe(201);
    const articleId = pubArticle.body.data.id as string;

    const draftArticle = await author
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "article",
        status: "draft",
        title: `Draf Esai ${suffix}`,
        bodyText: "",
      });
    expect(draftArticle.status).toBe(201);
    const draftId = draftArticle.body.data.id as string;

    // Bookmarking a draft fails 404
    const draftBookmark = await reader
      .post(`/api/creator/posts/${draftId}/bookmark`)
      .set(originHeader);
    expect(draftBookmark.status).toBe(404);

    // Toggle bookmark ON then OFF on published article
    const bmOn = await reader
      .post(`/api/creator/posts/${articleId}/bookmark`)
      .set(originHeader);
    expect(bmOn.status).toBe(200);
    expect(bmOn.body.data).toEqual({ bookmarked: true, bookmarkCount: 1 });

    const bmList = await reader.get("/api/creator/bookmarks");
    expect(bmList.status).toBe(200);
    expect(
      bmList.body.data.items.some((p: { id: string }) => p.id === articleId),
    ).toBe(true);
    expect(bmList.body.data.items[0].bodyJson).toBeNull();
    expect(bmList.body.data.items[0].bookmarkedByMe).toBe(true);

    const bmOff = await reader
      .post(`/api/creator/posts/${articleId}/bookmark`)
      .set(originHeader);
    expect(bmOff.status).toBe(200);
    expect(bmOff.body.data).toEqual({ bookmarked: false, bookmarkCount: 0 });

    // /studio/posts returns counts, search escaping `%` / `_`, and summary projection
    const studioSearch = await author.get(
      `/api/creator/studio/posts?status=published&postType=article&q=${encodeURIComponent("100%_Literasi")}`,
    );
    expect(studioSearch.status).toBe(200);
    expect(studioSearch.body.data.items.length).toBe(1);
    expect(studioSearch.body.data.items[0].id).toBe(articleId);
    expect(studioSearch.body.data.items[0].bodyJson).toBeNull();
    expect(studioSearch.body.data.counts.published).toBe(1);

    const studioAll = await author.get(
      "/api/creator/studio/posts?status=all&postType=article",
    );
    expect(studioAll.status).toBe(200);
    expect(studioAll.body.data.counts).toEqual({
      published: 1,
      draft: 1,
      unpublished: 0,
    });

    // Backward-compatible /posts/mine still returns an array
    const legacyMine = await author.get("/api/creator/posts/mine");
    expect(legacyMine.status).toBe(200);
    expect(Array.isArray(legacyMine.body.data)).toBe(true);
  });

  it("persists article highlights per user and exposes published notes on public profiles", async () => {
    const suffix = randomUUID().slice(0, 6);
    const author = agent(app);
    await signUp(author, `Highlight Author ${suffix}`);
    const reader = agent(app);
    await signUp(reader, `Highlight Reader ${suffix}`);

    const meRes = await author.get("/api/social/me");
    expect(meRes.status).toBe(200);
    const authorUsername = meRes.body.data.username as string;

    // Published Gagasan note appears on public profile
    const noteRes = await author
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "note",
        status: "published",
        bodyText: `Gagasan uji ${suffix} untuk profil publik.`,
      });
    expect(noteRes.status).toBe(201);

    const profileRes = await request(app).get(
      `/api/social/users/${encodeURIComponent(authorUsername)}`,
    );
    expect(profileRes.status).toBe(200);
    expect(
      (profileRes.body.data.publicNotes ?? []).some(
        (n: { id: string }) => n.id === noteRes.body.data.id,
      ),
    ).toBe(true);

    // Article with audio node accepted in dev/test and highlight CRUD synced via DB
    const articleRes = await author
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "article",
        status: "published",
        title: `Artikel Audio Highlight ${suffix}`,
        bodyJson: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "Kalimat pembuka yang akan diberi stabilo dan catatan pribadi pembaca.",
                },
              ],
            },
            {
              type: "articleAudio",
              attrs: {
                src: "/api/media/audio/11111111-1111-1111-1111-111111111111.wav",
                title: "Narasi Pembuka",
              },
            },
          ],
        },
      });
    expect(articleRes.status).toBe(201);
    const articleId = articleRes.body.data.id as string;

    const createHl = await reader
      .post(`/api/creator/posts/${articleId}/highlights`)
      .set(originHeader)
      .send({
        selectedText: "Kalimat pembuka yang akan diberi stabilo",
        color: "yellow",
        note: "Catatan pertama pembaca",
        anchor: {
          startOffset: 0,
          endOffset: 40,
          prefix: "",
          suffix: " dan catatan pribadi pembaca.",
        },
      });
    expect(createHl.status).toBe(201);
    expect(createHl.body.data.anchor).toEqual({
      startOffset: 0,
      endOffset: 40,
      prefix: "",
      suffix: " dan catatan pribadi pembaca.",
    });
    const highlightId = createHl.body.data.id as string;

    // Zero-width DRM chars stripped before 1200-char limit and DB storage
    const zw = encodeZeroWidthFingerprint("ANZ-A1B2C3D4E5F6");
    const pollutedRes = await reader
      .post(`/api/creator/posts/${articleId}/highlights`)
      .set(originHeader)
      .send({
        selectedText: `${"Kalimat panjang ".repeat(40)}${zw.repeat(20)}`,
        color: "green",
        anchor: {
          startOffset: 0,
          endOffset: 10,
          prefix: `awal${zw}`,
          suffix: `${zw}akhir`,
        },
      });
    expect(pollutedRes.status).toBe(201);
    expect(pollutedRes.body.data.selectedText).not.toContain("\u2063");
    expect(pollutedRes.body.data.selectedText).not.toContain("\u200B");
    expect(pollutedRes.body.data.anchor.prefix).toBe("awal");
    expect(pollutedRes.body.data.anchor.suffix).toBe("akhir");
    await reader
      .delete(`/api/creator/highlights/${pollutedRes.body.data.id}`)
      .set(originHeader);

    // Zero-width-only text and inverted anchor rejected with 422
    const zwOnlyRes = await reader
      .post(`/api/creator/posts/${articleId}/highlights`)
      .set(originHeader)
      .send({ selectedText: `${zw} ${zw}`, color: "yellow" });
    expect(zwOnlyRes.status).toBe(422);

    const badAnchorRes = await reader
      .post(`/api/creator/posts/${articleId}/highlights`)
      .set(originHeader)
      .send({
        selectedText: "Kalimat pembuka",
        color: "yellow",
        anchor: { startOffset: 20, endOffset: 10, prefix: "", suffix: "" },
      });
    expect(badAnchorRes.status).toBe(422);

    // Legacy polluted DB row is returned sanitized
    const readerMe = await reader.get("/api/social/me");
    expect(readerMe.status).toBe(200);
    const [legacyRow] = await db
      .insert(articleHighlights)
      .values({
        userId: readerMe.body.data.id as string,
        postId: articleId,
        selectedText: `Kalimat pembuka${zw}`,
        color: "coral",
      })
      .returning({ id: articleHighlights.id });

    // Reader sees own highlights sanitized; author does not see reader's private highlights
    const readerList = await reader.get(
      `/api/creator/posts/${articleId}/highlights`,
    );
    expect(readerList.status).toBe(200);
    expect(readerList.body.data.length).toBe(2);
    const createdItem = readerList.body.data.find(
      (h: { id: string }) => h.id === highlightId,
    );
    const legacyItem = readerList.body.data.find(
      (h: { id: string }) => h.id === legacyRow!.id,
    );
    expect(createdItem.note).toBe("Catatan pertama pembaca");
    expect(createdItem.anchor).toEqual({
      startOffset: 0,
      endOffset: 40,
      prefix: "",
      suffix: " dan catatan pribadi pembaca.",
    });
    expect(legacyItem.selectedText).toBe("Kalimat pembuka");
    expect(legacyItem.anchor).toBeNull();
    await reader
      .delete(`/api/creator/highlights/${legacyRow!.id}`)
      .set(originHeader);

    const authorList = await author.get(
      `/api/creator/posts/${articleId}/highlights`,
    );
    expect(authorList.status).toBe(200);
    expect(authorList.body.data.length).toBe(0);

    // Update note & color
    const patchHl = await reader
      .patch(`/api/creator/highlights/${highlightId}`)
      .set(originHeader)
      .send({ color: "blue", note: "Catatan diperbarui" });
    expect(patchHl.status).toBe(200);
    expect(patchHl.body.data.color).toBe("blue");
    expect(patchHl.body.data.note).toBe("Catatan diperbarui");

    // Delete by another user rejected (404)
    const badDel = await author
      .delete(`/api/creator/highlights/${highlightId}`)
      .set(originHeader);
    expect(badDel.status).toBe(404);

    // Owner delete succeeds
    const goodDel = await reader
      .delete(`/api/creator/highlights/${highlightId}`)
      .set(originHeader);
    expect(goodDel.status).toBe(204);

    // Multi-paragraph free article truncates for guest but serves full body to signed-in reader
    const longFreeArticle = await author
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "article",
        status: "published",
        title: `Artikel Gratis Panjang ${suffix}`,
        excerpt: "Ringkasan pembuka artikel panjang.",
        bodyJson: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Paragraf pembuka tamu." }],
            },
            {
              type: "paragraph",
              content: [{ type: "text", text: "Paragraf kedua untuk tamu." }],
            },
            {
              type: "paragraph",
              content: [{ type: "text", text: "Paragraf ketiga." }],
            },
            {
              type: "paragraph",
              content: [{ type: "text", text: "PARAGRAF_KHUSUS_MEMBER_SAJA" }],
            },
          ],
        },
      });
    expect(longFreeArticle.status).toBe(201);
    const freeArticleId = longFreeArticle.body.data.id as string;

    const guestView = await request(app).get(
      `/api/creator/discussions/article/${freeArticleId}`,
    );
    expect(guestView.status).toBe(200);
    expect(guestView.body.data.creatorPost.isPaywalled).toBe(false);
    expect(guestView.body.data.creatorPost.previewTruncated).toBe(true);
    expect(JSON.stringify(guestView.body.data.creatorPost)).not.toContain(
      "PARAGRAF_KHUSUS_MEMBER_SAJA",
    );

    const memberView = await reader.get(
      `/api/creator/discussions/article/${freeArticleId}`,
    );
    expect(memberView.status).toBe(200);
    expect(memberView.body.data.creatorPost.previewTruncated).toBe(false);
    expect(JSON.stringify(memberView.body.data.creatorPost)).toContain(
      "PARAGRAF_KHUSUS_MEMBER_SAJA",
    );

    // Article DRM: opaque ANZ- watermark (no PII), GUEST- watermark, private no-store,
    // event logging, admin forensic trace, and 7-strike suspension blocking non-owner reads.
    expect(guestView.headers["cache-control"]).toContain("private");
    expect(guestView.headers["cache-control"]).toContain("no-store");
    expect(guestView.body.data.watermark).toMatch(/^GUEST-[A-F0-9]{8}$/);

    const memberWatermark = memberView.body.data.watermark as string;
    expect(memberWatermark).toMatch(/^ANZ-[A-F0-9]{12}$/);
    expect(memberWatermark).not.toContain("@");
    expect(memberView.headers["cache-control"]).toContain("no-store");

    const memberViewAgain = await reader.get(
      `/api/creator/discussions/article/${freeArticleId}`,
    );
    expect(memberViewAgain.body.data.watermark).toBe(memberWatermark);

    const drmEventRes = await reader
      .post("/api/reading/drm-events")
      .set(originHeader)
      .send({
        bookSlug: `article-${freeArticleId}`,
        eventType: "clipboard_copy",
        triggerDetail: "Percobaan salin artikel uji",
        watermarkCode: memberWatermark,
        clientOs: "linux",
      });
    expect(drmEventRes.status).toBe(201);
    expect(drmEventRes.body.data.riskLevel).toBe("high");
    expect(drmEventRes.body.data.highRiskCount).toBe(1);

    // Unknown article UUID returns 404
    const missingArticleEv = await reader
      .post("/api/reading/drm-events")
      .set(originHeader)
      .send({
        bookSlug: "article-00000000-0000-4000-8000-000000000000",
        eventType: "clipboard_copy",
        triggerDetail: "Artikel tidak ada",
        watermarkCode: memberWatermark,
        clientOs: "linux",
      });
    expect(missingArticleEv.status).toBe(404);

    // Admin forensic trace resolves article title and slug
    const adminAgent = agent(app);
    const adminEmail = await signUp(adminAgent, `DRM Admin ${suffix}`);
    await setRole(adminEmail, "super_admin");
    const traceRes = await adminAgent.get(
      `/api/admin/drm-events/trace/${encodeURIComponent(memberWatermark)}`,
    );
    expect(traceRes.status).toBe(200);
    expect(traceRes.body.data.bookSlug).toBe(`article-${freeArticleId}`);
    expect(traceRes.body.data.bookTitle).toBe(
      `Artikel Gratis Panjang ${suffix}`,
    );
    expect(traceRes.body.data.recentEvents.length).toBeGreaterThanOrEqual(1);

    // Complete 7 high-risk strikes to trigger automatic suspension
    for (let i = 2; i <= 7; i += 1) {
      const strikeRes = await reader
        .post("/api/reading/drm-events")
        .set(originHeader)
        .send({
          bookSlug: `article-${freeArticleId}`,
          eventType: "screenshot_shortcut",
          triggerDetail: `PrintScreen strike #${i}`,
          watermarkCode: memberWatermark,
          clientOs: "linux",
        });
      expect(strikeRes.status).toBe(201);
      if (i === 7) {
        expect(strikeRes.body.data.suspensionTriggered).toBe(true);
      }
    }

    const suspendedRead = await reader.get(
      `/api/creator/discussions/article/${freeArticleId}`,
    );
    expect(suspendedRead.status).toBe(403);
    expect(suspendedRead.body.error.code).toBe("READER_SUSPENDED");
  });
});
