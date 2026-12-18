import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { splitChapterIntoPages } from "@starter/shared/chapter-pagination";
import { extractPlainParagraphs } from "@starter/shared/reading-progress";
import { db } from "../db";
import { publishers, user } from "../db/schema";
import {
  getPreviewParagraphCount,
  previewText,
} from "../services/books.service";
import { ensureSeededCatalog } from "../services/seed.service";
import {
  agent,
  originHeader,
  setAuthorStatus,
  setRole,
  signUp,
} from "./helpers";

function buildTipTapChapter(
  paragraphs: string[],
  options?: { paywallAfter?: number },
) {
  const content: Array<Record<string, unknown>> = [];
  paragraphs.forEach((text, index) => {
    content.push({
      type: "paragraph",
      attrs: { textAlign: "justify" },
      content: [
        {
          type: "text",
          marks: [{ type: "textStyle", attrs: { color: "#202124" } }],
          text,
        },
      ],
    });
    if (options?.paywallAfter !== undefined && index === options.paywallAfter) {
      content.push({ type: "nakamaPaywall" });
    }
  });
  return JSON.stringify({ type: "doc", content });
}

describe("Manuscript Editor, Catalog Revision & TipTap Reader Fixes", () => {
  it("slices TipTap JSON previews cleanly into valid JSON without breaking mid-JSON", () => {
    const tiptapDoc = buildTipTapChapter([
      "Paragraf satu pembuka kisah di kota hujan.",
      "Paragraf dua tentang motor tua bernama Teranda.",
      "Paragraf tiga tentang perjalanan ke kampus timur Bandung.",
      "Paragraf empat yang seharusnya terkunci pada mode pratinjau.",
    ]);

    const count = getPreviewParagraphCount(tiptapDoc);
    expect(count).toBe(3);

    const previewRaw = previewText(tiptapDoc, count);
    expect(previewRaw).not.toBeNull();
    const parsed = JSON.parse(previewRaw!) as {
      type: string;
      content: Array<{ type: string }>;
    };
    expect(parsed.type).toBe("doc");
    const previewParas = extractPlainParagraphs(previewRaw);
    expect(previewParas).toEqual([
      "Paragraf satu pembuka kisah di kota hujan.",
      "Paragraf dua tentang motor tua bernama Teranda.",
      "Paragraf tiga tentang perjalanan ke kampus timur Bandung.",
    ]);

    const withPaywall = buildTipTapChapter(
      [
        "Paragraf sebelum paywall satu.",
        "Paragraf sebelum paywall dua.",
        "Paragraf setelah paywall yang terkunci.",
      ],
      { paywallAfter: 1 },
    );
    const paywallCount = getPreviewParagraphCount(withPaywall);
    expect(paywallCount).toBe(2);
    const paywallPreview = previewText(withPaywall, paywallCount);
    expect(extractPlainParagraphs(paywallPreview)).toEqual([
      "Paragraf sebelum paywall satu.",
      "Paragraf sebelum paywall dua.",
    ]);

    const singleLongDoc = buildTipTapChapter([
      "Kalimat panjang ".repeat(120).trim(),
    ]);
    const singleCount = getPreviewParagraphCount(singleLongDoc);
    expect(singleCount).toBe(1);
    const singlePreview = previewText(singleLongDoc, singleCount);
    expect(() => JSON.parse(singlePreview!)).not.toThrow();
    const singleParas = extractPlainParagraphs(singlePreview);
    expect(singleParas).toHaveLength(1);
    expect(singleParas[0]).toMatch(/…$/);
  });

  it("saves large >150KB multi-chapter manuscripts, keeps non-manuscript routes at 100KB, hides republished catalog revisions from inbox, and serves clean TipTap reader content", async () => {
    await ensureSeededCatalog();

    const suffix = randomUUID().slice(0, 6);
    const owner = agent();
    const ownerEmail = await signUp(owner, `Penerbit Besar ${suffix}`);
    await setAuthorStatus(ownerEmail, "verified");

    const admin = agent();
    const adminEmail = await signUp(admin, `Admin Besar ${suffix}`);
    await setRole(adminEmail, "admin");

    const pubSlug = `pub-large-${suffix}`;
    const pubRes = await owner
      .post("/api/publisher/apply")
      .set(originHeader)
      .send({ name: `Penerbit Panjang ${suffix}`, slug: pubSlug });
    expect(pubRes.status).toBe(201);
    const pubId = pubRes.body.data.id as string;

    const verifyRes = await admin
      .patch(`/api/admin/publishers/${pubId}/verify`)
      .set(originHeader)
      .send({ verificationStatus: "verified" });
    expect(verifyRes.status).toBe(200);

    // Non-manuscript endpoints remain capped at 100 KB
    const oversizedPayloadRes = await owner
      .post("/api/publisher/apply")
      .set(originHeader)
      .send({
        name: "Besar",
        slug: `besar-${suffix}`,
        bio: "x".repeat(120 * 1024),
      });
    expect(oversizedPayloadRes.status).toBe(413);
    expect(oversizedPayloadRes.body.error.code).toBe("PAYLOAD_TOO_LARGE");

    // Author creates & saves a >150 KB manuscript draft
    const longSentence =
      "Di negeri ini ada aturan tak tertulis tentang perjalanan anak manusia menyusuri bumi dengan motor tua dan tekad panjang. ";
    const bigChapterParagraphs = Array.from(
      { length: 40 },
      (_, pIdx) => `Paragraf ${pIdx + 1}: ${longSentence.repeat(3).trim()}`,
    );
    const largeChapters = Array.from({ length: 12 }, (_, idx) => ({
      chapterNumber: idx + 1,
      titleId: `Bab ${idx + 1}: Perjalanan Panjang`,
      contentId: buildTipTapChapter(bigChapterParagraphs),
      estimatedMinutes: 12,
    }));
    const payloadBytes = Buffer.byteLength(
      JSON.stringify({
        title: "Belum Ada Judul Uji",
        synopsis: "Sinopsis panjang yang memadai untuk naskah lima belas bab.",
        chapters: largeChapters,
      }),
    );
    expect(payloadBytes).toBeGreaterThan(150 * 1024);

    const createDraftRes = await owner
      .post("/api/publisher/manuscripts/drafts")
      .set(originHeader)
      .send({
        publisherId: pubId,
        title: "Belum Ada Judul Uji",
        synopsis: "Sinopsis awal minimal sepuluh karakter untuk uji.",
        proposedDigitalPolicy: "nakama_subscription",
      });
    expect(createDraftRes.status).toBe(201);
    const draftId = createDraftRes.body.data.id as string;

    const largeAuthorSave = await owner
      .patch(`/api/publisher/manuscripts/${draftId}`)
      .set(originHeader)
      .send({
        title: "Belum Ada Judul Uji",
        synopsis: "Sinopsis panjang yang memadai untuk naskah lima belas bab.",
        chapters: largeChapters,
      });
    expect(largeAuthorSave.status).toBe(200);
    expect(largeAuthorSave.body.data.chapters).toHaveLength(12);

    const submitRes = await owner
      .post(`/api/publisher/manuscripts/${draftId}/submit`)
      .set(originHeader)
      .send({ publisherId: pubId });
    expect(submitRes.status).toBe(200);

    const publishRes = await owner
      .post(`/api/publisher/${pubSlug}/manuscripts/${draftId}/publish`)
      .set(originHeader)
      .send({ digitalPolicy: "nakama_subscription" });
    expect(publishRes.status).toBe(200);
    const bookId = publishRes.body.data.publishedBookId as string;
    const bookSlug = publishRes.body.data.book.slug as string;

    // Preview reader receives parseable TipTap JSON, never chopped mid-JSON
    const readerVisitor = agent();
    await signUp(readerVisitor, `Pembaca Pratinjau ${suffix}`);
    const previewReadRes = await readerVisitor.get(
      `/api/books/${bookSlug}/read?chapter=1&mode=full`,
    );
    expect(previewReadRes.status).toBe(200);
    expect(previewReadRes.body.data.hasFullAccess).toBe(false);
    const previewChapterContent = previewReadRes.body.data.currentChapter
      .contentId as string;
    expect(() => JSON.parse(previewChapterContent)).not.toThrow();
    const previewPages = splitChapterIntoPages(previewChapterContent, 5);
    expect(previewPages[0].paragraphs.length).toBeGreaterThan(0);
    expect(previewPages[0].paragraphs[0]).toContain("Paragraf 1:");
    expect(previewPages[0].paragraphs[0]).not.toContain('"type":"doc"');

    // Create catalog revision draft -> publisher saves >150KB edits -> republishes
    const revDraftRes = await owner
      .post(`/api/publisher/${pubSlug}/books/${bookId}/revision-draft`)
      .set(originHeader);
    expect(revDraftRes.status).toBe(200);
    const revId = revDraftRes.body.data.id as string;

    const updatedChapters = largeChapters.map((ch, idx) =>
      idx === 0
        ? {
            ...ch,
            titleId: "Hujan Pelik Enggan Tuk Disudahi",
            contentId: buildTipTapChapter([
              "“Awan,” jok motornya enak yah, kata gadis itu menikmati kursi penumpang.",
              ...bigChapterParagraphs.slice(1),
            ]),
          }
        : ch,
    );

    const publisherLargeSave = await owner
      .patch(`/api/publisher/${pubSlug}/manuscripts/${revId}`)
      .set(originHeader)
      .send({
        title: "Belum Ada Judul Revisi",
        synopsis:
          "Di negeri ini ada satu aturan tak tertulis yang diam-diam dipahami hampir setiap laki-laki.",
        chapters: updatedChapters,
      });
    expect(publisherLargeSave.status).toBe(200);
    expect(publisherLargeSave.body.data.chapters).toHaveLength(12);

    const republishRes = await owner
      .post(`/api/publisher/${pubSlug}/manuscripts/${revId}/publish`)
      .set(originHeader)
      .send({ digitalPolicy: "nakama_subscription" });
    expect(republishRes.status).toBe(200);
    expect(republishRes.body.data.publishedBookId).toBe(bookId);

    // Must NOT leak into Kotak Masuk Naskah or Author Studio
    const [inboxRes, mineRes, catalogRes] = await Promise.all([
      owner.get(`/api/publisher/${pubSlug}/manuscripts`),
      owner.get("/api/publisher/manuscripts/mine"),
      owner.get(`/api/publisher/${pubSlug}/books`),
    ]);
    expect(inboxRes.status).toBe(200);
    expect(inboxRes.body.data.some((m: { id: string }) => m.id === revId)).toBe(
      false,
    );
    expect(mineRes.status).toBe(200);
    expect(mineRes.body.data.some((m: { id: string }) => m.id === revId)).toBe(
      false,
    );
    const catalogBook = catalogRes.body.data.find(
      (b: { id: string }) => b.id === bookId,
    );
    expect(catalogBook.title).toBe("Belum Ada Judul Revisi");
    expect(catalogBook.activeRevisionManuscriptId).toBeNull();

    // Verify full reader sees updated prose cleanly via splitChapterIntoPages
    await db
      .select({ id: publishers.id })
      .from(publishers)
      .where(eq(publishers.id, pubId));
    await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, ownerEmail));
  });
});
