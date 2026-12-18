import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createApp } from "../app";
import { db } from "../db";
import { user } from "../db/schema";
import { agent, originHeader, signUp } from "./helpers";

const app = createApp();

describe("Phase 0B: Creator posts, unified home feed, recommendations, and 4-role analytics", () => {
  it("allows regular users to publish/draft/unpublish free notes & articles, but blocks paid tier", async () => {
    const client = agent(app);
    await signUp(client, "Pembaca Kreator");

    const paidAttempt = await client
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "article",
        status: "published",
        accessTier: "paid",
        title: "Artikel Berbayar Tanpa Status Penulis",
        bodyText: "Konten ini seharusnya ditolak untuk pengguna biasa.",
      });
    expect(paidAttempt.status).toBe(403);
    expect(paidAttempt.body.error.code).toBe("FORBIDDEN_CREATOR_TIER");

    const noteRes = await client
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "note",
        status: "published",
        accessTier: "free",
        bodyText: "Catatan pagi setelah membaca bab pertama Madilog.",
      });
    expect(noteRes.status).toBe(201);
    expect(noteRes.body.data.postType).toBe("note");
    expect(noteRes.body.data.status).toBe("published");
    const noteId = noteRes.body.data.id as string;

    const draftArticleRes = await client
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "article",
        status: "draft",
        accessTier: "free",
        title: "Esai Tentang Kebiasaan Membaca",
        excerpt: "Bagaimana membaca 15 menit sehari mengubah pola pikir.",
        bodyText: "Draf lengkap esai literasi untuk pembaca AnzaBook.",
      });
    expect(draftArticleRes.status).toBe(201);
    expect(draftArticleRes.body.data.status).toBe("draft");

    const mineDrafts = await client.get("/api/creator/posts/mine?status=draft");
    expect(mineDrafts.status).toBe(200);
    expect(
      mineDrafts.body.data.some(
        (p: { id: string }) => p.id === draftArticleRes.body.data.id,
      ),
    ).toBe(true);

    const feedBeforeUnpublish = await client.get("/api/creator/feed?limit=20");
    expect(feedBeforeUnpublish.status).toBe(200);
    expect(
      feedBeforeUnpublish.body.data.items.some(
        (item: { id: string; kind: string }) =>
          item.kind === "note" && item.id === noteId,
      ),
    ).toBe(true);
    expect(
      feedBeforeUnpublish.body.data.items.some(
        (item: { id: string }) => item.id === draftArticleRes.body.data.id,
      ),
    ).toBe(false);

    const unpublishRes = await client
      .patch(`/api/creator/posts/${encodeURIComponent(noteId)}`)
      .set(originHeader)
      .send({ status: "unpublished" });
    expect(unpublishRes.status).toBe(200);
    expect(unpublishRes.body.data.status).toBe("unpublished");

    const feedAfterUnpublish = await client.get("/api/creator/feed?limit=20");
    expect(
      feedAfterUnpublish.body.data.items.some(
        (item: { id: string }) => item.id === noteId,
      ),
    ).toBe(false);
  });

  it("allows verified authors to publish paid articles and protects analytics ownership", async () => {
    const authorClient = agent(app);
    const authorEmail = await signUp(authorClient, "Penulis Resmi Uji");
    const [authorRow] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, authorEmail))
      .limit(1);
    expect(authorRow).toBeDefined();

    await db
      .update(user)
      .set({ authorStatus: "verified" })
      .where(eq(user.id, authorRow.id));

    const paidArticleRes = await authorClient
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "article",
        status: "published",
        accessTier: "paid",
        title: "Analisis Mendalam Ekosistem Buku",
        excerpt: "Catatan khusus pelanggan tentang masa depan literasi.",
        bodyText: "Isi lengkap artikel berbayar untuk pembaca terdaftar.",
      });
    expect(paidArticleRes.status).toBe(201);
    expect(paidArticleRes.body.data.accessTier).toBe("paid");

    const ownAnalytics = await authorClient.get(
      "/api/creator/analytics?entityType=author&days=30",
    );
    expect(ownAnalytics.status).toBe(200);
    expect(ownAnalytics.body.data.entityType).toBe("author");
    expect(ownAnalytics.body.data.totals.publishedPosts).toBeGreaterThanOrEqual(
      1,
    );
    expect(ownAnalytics.body.data.series.length).toBe(30);

    const intruder = agent(app);
    await signUp(intruder, "Penyusup Analitik");
    const forbiddenAnalytics = await intruder.get(
      `/api/creator/analytics?entityType=author&entityId=${encodeURIComponent(authorRow.id)}&days=7`,
    );
    expect(forbiddenAnalytics.status).toBe(403);

    const recsRes = await intruder.get("/api/creator/recommendations");
    expect(recsRes.status).toBe(200);
    expect(Array.isArray(recsRes.body.data.users)).toBe(true);
    expect(Array.isArray(recsRes.body.data.publishers)).toBe(true);
    expect(Array.isArray(recsRes.body.data.communities)).toBe(true);
  });

  it("enforces the note character limit and stores note attachments through draft to sent", async () => {
    const client = agent(app);
    await signUp(client, "Penulis Catatan");

    const tooLong = await client
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "note",
        status: "published",
        bodyText: "a".repeat(501),
      });
    expect(tooLong.status).toBe(422);

    const draftRes = await client
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "note",
        status: "draft",
        bodyText: "Bab tiga bikin merinding.",
        topicTag: "Bumi Manusia",
        quoteText: "Seorang terpelajar harus juga berlaku adil.",
        mediaUrls: [
          "/api/media/images/11111111-1111-1111-1111-111111111111.png",
          "/api/media/images/22222222-2222-2222-2222-222222222222.png",
        ],
        hasSpoiler: true,
      });
    expect(draftRes.status).toBe(201);
    expect(draftRes.body.data.topicTag).toBe("Bumi Manusia");
    expect(draftRes.body.data.quoteText).toContain("terpelajar");
    expect(draftRes.body.data.mediaUrls).toHaveLength(2);
    expect(draftRes.body.data.coverUrl).toBe(
      "/api/media/images/11111111-1111-1111-1111-111111111111.png",
    );
    expect(draftRes.body.data.hasSpoiler).toBe(true);
    expect(draftRes.body.data.publishedAt).toBeNull();
    const draftId = draftRes.body.data.id as string;

    const tooLongPatch = await client
      .patch(`/api/creator/posts/${encodeURIComponent(draftId)}`)
      .set(originHeader)
      .send({ bodyText: "b".repeat(501) });
    expect(tooLongPatch.status).toBe(422);

    const sendRes = await client
      .patch(`/api/creator/posts/${encodeURIComponent(draftId)}`)
      .set(originHeader)
      .send({
        status: "published",
        bodyText: "Bab tiga bikin merinding, serius.",
      });
    expect(sendRes.status).toBe(200);
    expect(sendRes.body.data.status).toBe("published");
    expect(sendRes.body.data.publishedAt).not.toBeNull();

    const stranger = agent(app);
    await signUp(stranger, "Orang Lain");
    const hijack = await stranger
      .patch(`/api/creator/posts/${encodeURIComponent(draftId)}`)
      .set(originHeader)
      .send({ status: "unpublished" });
    expect(hijack.status).toBe(404);

    const likeRes = await stranger
      .post(`/api/creator/posts/${encodeURIComponent(draftId)}/like`)
      .set(originHeader);
    expect(likeRes.status).toBe(200);
    expect(likeRes.body.data.liked).toBe(true);
    expect(likeRes.body.data.likeCount).toBe(1);

    const replyRes = await stranger
      .post(`/api/creator/posts/${encodeURIComponent(draftId)}/replies`)
      .set(originHeader)
      .send({ bodyText: "Setuju banget, bagian suratnya bikin haru." });
    expect(replyRes.status).toBe(201);
    const parentReplyId = replyRes.body.data.id as string;

    const nestedReplyRes = await client
      .post(`/api/creator/posts/${encodeURIComponent(draftId)}/replies`)
      .set(originHeader)
      .send({
        bodyText: "Iya kan, dialognya kuat sekali.",
        parentReplyId,
      });
    expect(nestedReplyRes.status).toBe(201);
    const nestedReplyId = nestedReplyRes.body.data.id as string;
    expect(nestedReplyRes.body.data.parentReplyId).toBe(parentReplyId);

    const thirdLevelReplyRes = await stranger
      .post(`/api/creator/posts/${encodeURIComponent(draftId)}/replies`)
      .set(originHeader)
      .send({
        bodyText: "Betul, apalagi di bagian akhir bab.",
        parentReplyId: nestedReplyId,
      });
    expect(thirdLevelReplyRes.status).toBe(201);
    expect(thirdLevelReplyRes.body.data.parentReplyId).toBe(nestedReplyId);

    const replyLikeRes = await stranger
      .post(`/api/creator/replies/${encodeURIComponent(parentReplyId)}/like`)
      .set(originHeader);
    expect(replyLikeRes.status).toBe(200);
    expect(replyLikeRes.body.data.liked).toBe(true);
    expect(replyLikeRes.body.data.likeCount).toBe(1);

    const detailRes = await stranger.get(
      `/api/creator/posts/${encodeURIComponent(draftId)}`,
    );
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.likedByMe).toBe(true);
    expect(detailRes.body.data.post.commentCount).toBe(3);
    expect(detailRes.body.data.replies).toHaveLength(1);
    expect(detailRes.body.data.replies[0].likedByMe).toBe(true);
    expect(detailRes.body.data.replies[0].likeCount).toBe(1);
    expect(detailRes.body.data.replies[0].children).toHaveLength(1);
    expect(detailRes.body.data.replies[0].children[0].children).toHaveLength(1);

    const unifiedDiscussionRes = await stranger.get(
      `/api/creator/discussions/note/${encodeURIComponent(draftId)}?replyId=${encodeURIComponent(parentReplyId)}`,
    );
    expect(unifiedDiscussionRes.status).toBe(200);
    expect(unifiedDiscussionRes.body.data.targetType).toBe("note");
    expect(unifiedDiscussionRes.body.data.likeCount).toBe(1);
    expect(unifiedDiscussionRes.body.data.replies).toHaveLength(1);

    const deleteReplyRes = await stranger
      .delete(
        `/api/creator/replies/${encodeURIComponent(thirdLevelReplyRes.body.data.id)}`,
      )
      .set(originHeader);
    expect(deleteReplyRes.status).toBe(204);

    const reportRes = await stranger
      .post("/api/creator/reports")
      .set(originHeader)
      .send({
        targetType: "post",
        targetId: draftId,
        reason: "spoiler",
        details: "Membocorkan alur bab akhir.",
      });
    expect(reportRes.status).toBe(201);

    const authorId = detailRes.body.data.post.authorUserId as string;
    const blockRes = await stranger
      .post(`/api/creator/users/${encodeURIComponent(authorId)}/block`)
      .set(originHeader);
    expect(blockRes.status).toBe(201);

    const feedAfterBlock = await stranger.get("/api/creator/feed?limit=20");
    expect(feedAfterBlock.status).toBe(200);
    expect(
      feedAfterBlock.body.data.items.some(
        (item: { id: string }) => item.id === draftId,
      ),
    ).toBe(false);
  });
});
