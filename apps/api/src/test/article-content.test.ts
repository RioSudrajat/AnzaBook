import { describe, expect, it } from "vitest";
import {
  ARTICLE_MAX_JSON_DEPTH,
  ARTICLE_MAX_JSON_NODES,
  countWords,
  estimateArticleReadingMinutes,
  extractFirstAudioFromArticleJson,
  extractImageUrlsFromArticleJson,
  extractLeadQuoteFromArticleJson,
  extractPlainTextFromArticleJson,
  isAllowedEmbedUrl,
  isManagedMediaUrl,
  isSafeArticleAudioUrl,
  isSafeArticleLinkUrl,
  normalizeEmbedUrl,
  truncateArticleDocForGuest,
  truncateArticleDocForPaywall,
  validateArticleBodyJson,
} from "@starter/shared/article-content";
import { detectValidatedAudioType } from "../lib/storage";

describe("Shared article content utilities", () => {
  it("normalizes and strictly validates embed URLs", () => {
    expect(
      normalizeEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
    ).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(normalizeEmbedUrl("https://youtu.be/dQw4w9WgXcQ")).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    );
    expect(
      normalizeEmbedUrl(
        "https://open.spotify.com/episode/4rOoJ6Egrf8K2IrywzwOMk",
      ),
    ).toBe("https://open.spotify.com/embed/episode/4rOoJ6Egrf8K2IrywzwOMk");
    expect(normalizeEmbedUrl("https://vimeo.com/123456789")).toBe(
      "https://player.vimeo.com/video/123456789",
    );

    expect(isAllowedEmbedUrl("https://www.youtube.com/embed/dQw4w9WgXcQ")).toBe(
      true,
    );
    expect(
      isAllowedEmbedUrl("https://www.youtube.com/redirect?q=https://evil.test"),
    ).toBe(false);
    expect(isAllowedEmbedUrl("https://evil.example/embed/1")).toBe(false);
    expect(isAllowedEmbedUrl("javascript:alert(1)")).toBe(false);
  });

  it("enforces managed media URLs and safe article links", () => {
    expect(isManagedMediaUrl("/api/media/images/abc.webp")).toBe(true);
    expect(isManagedMediaUrl("/uploads/abc.png")).toBe(true);
    expect(
      isManagedMediaUrl(
        "https://assets.avens.my.id/images/abc.jpg",
        "https://assets.avens.my.id",
      ),
    ).toBe(true);
    expect(
      isManagedMediaUrl(
        "https://tracker.evil.test/pixel.png",
        "https://assets.avens.my.id",
      ),
    ).toBe(false);

    expect(isSafeArticleLinkUrl("https://avens.my.id/books/contoh")).toBe(true);
    expect(isSafeArticleLinkUrl("/books/contoh")).toBe(true);
    expect(isSafeArticleLinkUrl("mailto:halo@avens.my.id")).toBe(true);
    expect(isSafeArticleLinkUrl("//evil.test/phish")).toBe(false);
    expect(isSafeArticleLinkUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeArticleLinkUrl("data:text/html,<h1>x</h1>")).toBe(false);

    const sampleAudioId = "11111111-1111-1111-1111-111111111111.wav";
    expect(isSafeArticleAudioUrl(`/api/media/audio/${sampleAudioId}`)).toBe(
      true,
    );
    expect(
      isSafeArticleAudioUrl(
        `http://localhost:4000/api/media/audio/${sampleAudioId}`,
        {
          allowLocalDevAudio: true,
          allowExternalHttps: false,
          apiPublicOrigin: "http://localhost:4000",
        },
      ),
    ).toBe(true);
    expect(
      isSafeArticleAudioUrl(
        `http://localhost:4000/api/media/audio/${sampleAudioId}`,
        {
          allowLocalDevAudio: false,
          allowExternalHttps: false,
          apiPublicOrigin: "https://api.avens.my.id",
        },
      ),
    ).toBe(false);
    expect(
      isSafeArticleAudioUrl(
        `https://assets.avens.my.id/audio/${sampleAudioId}`,
        {
          allowLocalDevAudio: false,
          allowExternalHttps: false,
          mediaPublicOrigin: "https://assets.avens.my.id",
        },
      ),
    ).toBe(true);
    expect(
      isSafeArticleAudioUrl(
        `https://api.avens.my.id/api/media/audio/${sampleAudioId}`,
        {
          allowLocalDevAudio: false,
          allowExternalHttps: false,
          apiPublicOrigin: "https://api.avens.my.id",
        },
      ),
    ).toBe(true);
    expect(
      isSafeArticleAudioUrl(`https://evil.test/audio/${sampleAudioId}`, {
        allowLocalDevAudio: false,
        allowExternalHttps: false,
        mediaPublicOrigin: "https://assets.avens.my.id",
        apiPublicOrigin: "https://api.avens.my.id",
      }),
    ).toBe(false);
    expect(isSafeArticleAudioUrl("/api/media/audio/../secret.wav")).toBe(false);
    expect(
      isSafeArticleAudioUrl(
        "/api/media/audio/22222222-2222-2222-2222-222222222222.webm",
      ),
    ).toBe(true);
    expect(
      isSafeArticleAudioUrl(
        `https://assets.avens.my.id/audio/${sampleAudioId}?token=leak`,
        {
          allowExternalHttps: true,
          mediaPublicOrigin: "https://assets.avens.my.id",
        },
      ),
    ).toBe(false);
  });

  it("detects WebM audio magic bytes and prefers narration audio in extraction", () => {
    const webmHeader = Buffer.concat([
      Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x84]),
      Buffer.from("webm"),
      Buffer.alloc(16),
    ]);
    expect(detectValidatedAudioType(webmHeader)).toEqual({
      mime: "audio/webm",
      ext: "webm",
    });

    const mkvHeader = Buffer.concat([
      Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x88]),
      Buffer.from("matroska"),
      Buffer.alloc(16),
    ]);
    expect(detectValidatedAudioType(mkvHeader)).toBeNull();

    const docWithAudio = {
      type: "doc",
      content: [
        {
          type: "articleAudio",
          attrs: {
            src: "/api/media/audio/11111111-1111-1111-1111-111111111111.mp3",
            title: "Klip Biasa",
            isNarration: false,
            allowDownload: true,
          },
        },
        {
          type: "articleAudio",
          attrs: {
            src: "/api/media/audio/22222222-2222-2222-2222-222222222222.webm",
            title: "Narasi Penulis",
            durationSec: 42,
            isNarration: true,
            allowDownload: false,
          },
        },
      ],
    };
    expect(validateArticleBodyJson(docWithAudio).ok).toBe(true);
    expect(extractFirstAudioFromArticleJson(docWithAudio)).toEqual({
      src: "/api/media/audio/22222222-2222-2222-2222-222222222222.webm",
      title: "Narasi Penulis",
      durationSec: 42,
      isNarration: true,
      allowDownload: false,
    });
    expect(
      validateArticleBodyJson({
        type: "doc",
        content: [
          {
            type: "articleAudio",
            attrs: {
              src: "/api/media/audio/22222222-2222-2222-2222-222222222222.webm",
              isNarration: "yes",
            },
          },
        ],
      }).ok,
    ).toBe(false);
  });

  it("validates curated article TipTap JSON and rejects unsafe or oversized ASTs", () => {
    const validDoc = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Pendahuluan" }],
        },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Teks dengan sorotan",
              marks: [{ type: "highlight", attrs: { color: "paper-yellow" } }],
            },
            {
              type: "text",
              text: " dan tautan",
              marks: [{ type: "link", attrs: { href: "https://avens.my.id" } }],
            },
          ],
        },
        {
          type: "image",
          attrs: {
            src: "/api/media/images/11111111-1111-1111-1111-111111111111.webp",
            alt: "Rak buku",
            caption: "Suasana ruang baca",
          },
        },
        {
          type: "articleEmbed",
          attrs: {
            src: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
            title: "Bedah Buku",
          },
        },
        {
          type: "calloutBox",
          attrs: { variant: "tip" },
          content: [{ type: "text", text: "Catatan singkat penulis." }],
        },
        { type: "nakamaPaywall" },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Isi eksklusif Nakama." }],
        },
      ],
    };

    const res = validateArticleBodyJson(validDoc);
    expect(res.ok).toBe(true);

    // Reject unknown node
    expect(
      validateArticleBodyJson({
        type: "doc",
        content: [{ type: "pollBlock", attrs: { question: "x" } }],
      }).ok,
    ).toBe(false);

    // Reject heading level 1
    expect(
      validateArticleBodyJson({
        type: "doc",
        content: [{ type: "heading", attrs: { level: 1 } }],
      }).ok,
    ).toBe(false);

    // Reject nested nakamaPaywall
    expect(
      validateArticleBodyJson({
        type: "doc",
        content: [
          {
            type: "blockquote",
            content: [{ type: "nakamaPaywall" }],
          },
        ],
      }).ok,
    ).toBe(false);

    // Reject disallowed highlight color
    expect(
      validateArticleBodyJson({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "x",
                marks: [{ type: "highlight", attrs: { color: "#ff00ff" } }],
              },
            ],
          },
        ],
      }).ok,
    ).toBe(false);

    // Reject SVG data URL image
    expect(
      validateArticleBodyJson({
        type: "doc",
        content: [
          {
            type: "image",
            attrs: { src: "data:image/svg+xml,<svg onload=alert(1)>" },
          },
        ],
      }).ok,
    ).toBe(false);

    // Reject excessive depth
    let deep: Record<string, unknown> = {
      type: "paragraph",
      content: [{ type: "text", text: "deep" }],
    };
    for (let i = 0; i < ARTICLE_MAX_JSON_DEPTH + 2; i += 1) {
      deep = { type: "blockquote", content: [deep] };
    }
    expect(validateArticleBodyJson({ type: "doc", content: [deep] }).ok).toBe(
      false,
    );

    // Reject excessive total node count
    const tooMany = Array.from({ length: ARTICLE_MAX_JSON_NODES + 5 }, () => ({
      type: "horizontalRule",
    }));
    expect(validateArticleBodyJson({ type: "doc", content: tooMany }).ok).toBe(
      false,
    );
  });

  it("extracts text, images, and lead quote respecting stopAtPaywall", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Paragraf pembuka pertama." }],
        },
        {
          type: "image",
          attrs: { src: "/api/media/images/pre.webp" },
        },
        { type: "nakamaPaywall" },
        {
          type: "blockquote",
          content: [
            { type: "text", text: "Kutipan rahasia di balik paywall." },
          ],
        },
        {
          type: "image",
          attrs: { src: "/api/media/images/secret.webp" },
        },
      ],
    };

    expect(extractPlainTextFromArticleJson(doc)).toContain(
      "Kutipan rahasia di balik paywall.",
    );
    expect(
      extractPlainTextFromArticleJson(doc, { stopAtPaywall: true }),
    ).not.toContain("Kutipan rahasia");
    expect(extractImageUrlsFromArticleJson(doc)).toEqual([
      "/api/media/images/pre.webp",
      "/api/media/images/secret.webp",
    ]);
    expect(
      extractImageUrlsFromArticleJson(doc, { stopAtPaywall: true }),
    ).toEqual(["/api/media/images/pre.webp"]);
    expect(extractLeadQuoteFromArticleJson(doc, { stopAtPaywall: true })).toBe(
      "Paragraf pembuka pertama.",
    );
  });

  it("truncates paywalled articles safely for marker, index-0, long paragraph, and plain-text fallback", () => {
    const marked = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Pembuka gratis." }],
        },
        { type: "nakamaPaywall" },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Rahasia berbayar." }],
        },
      ],
    };
    const r1 = truncateArticleDocForPaywall(marked);
    expect(r1.truncated).toBe(true);
    expect(r1.text).toBe("Pembuka gratis.");
    expect(JSON.stringify(r1.doc)).not.toContain("Rahasia berbayar");

    const indexZero = {
      type: "doc",
      content: [
        { type: "nakamaPaywall" },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Semua berbayar." }],
        },
      ],
    };
    const r2 = truncateArticleDocForPaywall(indexZero);
    expect(r2.truncated).toBe(true);
    expect(r2.text).toBe("");

    const unmarkedPaid = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Isi berbayar tanpa pembatas." }],
        },
      ],
    };
    const r3 = truncateArticleDocForPaywall(unmarkedPaid);
    expect(r3.truncated).toBe(true);
    expect(r3.doc).toBeNull();
    expect(r3.text).toBe("");

    const r4 = truncateArticleDocForPaywall(null);
    expect(r4.truncated).toBe(true);
    expect(r4.doc).toBeNull();
    expect(r4.text).toBe("");

    expect(countWords("Satu dua   tiga empat")).toBe(4);
    expect(estimateArticleReadingMinutes(440)).toBe(2);
    expect(estimateArticleReadingMinutes(10)).toBe(1);

    const longFreeDoc = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Satu." }] },
        { type: "paragraph", content: [{ type: "text", text: "Dua." }] },
        { type: "paragraph", content: [{ type: "text", text: "Tiga." }] },
        { type: "paragraph", content: [{ type: "text", text: "Empat." }] },
        { type: "paragraph", content: [{ type: "text", text: "Lima." }] },
      ],
    };
    const guestCut = truncateArticleDocForGuest(
      longFreeDoc,
      "Satu.\n\nDua.\n\nTiga.\n\nEmpat.\n\nLima.",
    );
    expect(guestCut.truncated).toBe(true);
    expect(guestCut.text).toContain("Satu.");
    expect(guestCut.text).toContain("Dua.");
    expect(guestCut.text).not.toContain("Tiga.");
    expect(guestCut.text).not.toContain("Lima.");

    const longEssayP1 = Array.from({ length: 60 }, () => "kata").join(" ");
    const longEssayP2 = Array.from({ length: 60 }, () => "lanjut").join(" ");
    const longEssayDoc = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: longEssayP1 }] },
        { type: "paragraph", content: [{ type: "text", text: longEssayP2 }] },
        { type: "paragraph", content: [{ type: "text", text: "Akhir." }] },
      ],
    };
    const essayCut = truncateArticleDocForGuest(
      longEssayDoc,
      `${longEssayP1}\n\n${longEssayP2}\n\nAkhir.`,
    );
    expect(essayCut.truncated).toBe(true);
    expect(essayCut.text).toContain("kata");
    expect(essayCut.text).not.toContain("lanjut");

    const poemDoc = {
      type: "doc",
      content: Array.from({ length: 10 }, (_, idx) => ({
        type: "paragraph",
        content: [{ type: "text", text: `Baris puisi ke-${idx + 1}` }],
      })),
    };
    const poemCut = truncateArticleDocForGuest(
      poemDoc,
      Array.from({ length: 10 }, (_, idx) => `Baris puisi ke-${idx + 1}`).join(
        "\n\n",
      ),
    );
    expect(poemCut.truncated).toBe(true);
    expect(poemCut.text).toContain("Baris puisi ke-1");
    expect(poemCut.text).toContain("Baris puisi ke-2");
    expect(poemCut.text).not.toContain("Baris puisi ke-3");

    const shortFreeDoc = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Pendek." }] },
      ],
    };
    expect(truncateArticleDocForGuest(shortFreeDoc, "Pendek.").truncated).toBe(
      false,
    );

    const imageLedEssayDoc = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: {
            src: "https://assets.avens.my.id/images/cover.png",
            alt: "",
          },
        },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Paragraf pembuka yang seharusnya tetap terlihat oleh pembaca tamu meski ada gambar sampul di awal dokumen.",
            },
          ],
        },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Paragraf kedua yang ikut muncul sebentar sebagai lanjutan konteks sebelum batas cuplikan diterapkan.",
            },
          ],
        },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Paragraf ketiga yang disembunyikan sepenuhnya untuk pembaca tamu sampai mereka masuk ke akun.",
            },
          ],
        },
      ],
    };
    const imageLedCut = truncateArticleDocForGuest(
      imageLedEssayDoc,
      "Paragraf pembuka yang seharusnya tetap terlihat oleh pembaca tamu meski ada gambar sampul di awal dokumen.\n\nParagraf kedua yang ikut muncul sebentar sebagai lanjutan konteks sebelum batas cuplikan diterapkan.\n\nParagraf ketiga yang disembunyikan sepenuhnya untuk pembaca tamu sampai mereka masuk ke akun.",
    );
    expect(imageLedCut.truncated).toBe(true);
    expect(imageLedCut.text).toContain("Paragraf pembuka");
    expect(imageLedCut.text).not.toContain("Paragraf ketiga");

    const imagePlusSingleLongParagraph = Array.from(
      { length: 137 },
      (_, idx) => `kata${idx + 1}`,
    ).join(" ");
    const singleLongDoc = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: { src: "https://assets.avens.my.id/images/hero.png", alt: "" },
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: imagePlusSingleLongParagraph }],
        },
      ],
    };
    const singleLongCut = truncateArticleDocForGuest(
      singleLongDoc,
      imagePlusSingleLongParagraph,
    );
    expect(singleLongCut.truncated).toBe(true);
    expect(singleLongCut.text).toContain("kata1");
    expect(singleLongCut.text).not.toContain("kata137");
    expect(singleLongCut.text.endsWith("…")).toBe(true);
    expect(countWords(singleLongCut.text)).toBeLessThanOrEqual(65);
    expect(countWords(singleLongCut.text)).toBeGreaterThanOrEqual(25);

    const imageHeadingEmptyDoc = {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: { src: "https://assets.avens.my.id/images/hero.png", alt: "" },
        },
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Subjudul Awal" }],
        },
        { type: "paragraph", content: [] },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Kalimat pembuka pertama yang wajib tampil setelah subjudul dan gambar sampul.",
            },
          ],
        },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Kalimat kedua yang menjadi penutup cuplikan singkat untuk tamu.",
            },
          ],
        },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Bagian rahasia ketiga yang harus disembunyikan dari tamu.",
            },
          ],
        },
      ],
    };
    const headingCut = truncateArticleDocForGuest(
      imageHeadingEmptyDoc,
      "Subjudul Awal\n\nKalimat pembuka pertama yang wajib tampil setelah subjudul dan gambar sampul.\n\nKalimat kedua yang menjadi penutup cuplikan singkat untuk tamu.\n\nBagian rahasia ketiga yang harus disembunyikan dari tamu.",
    );
    expect(headingCut.truncated).toBe(true);
    expect(headingCut.text).toContain("Kalimat pembuka pertama");
    expect(headingCut.text).not.toContain("Bagian rahasia ketiga");
  });
});
