import { describe, expect, it } from "vitest";
import {
  extractParagraphsFromContent,
  isAllowedEmbedUrl,
  sanitizeReaderHtml,
} from "../../../web/src/features/reader/content-utils";
import { computeContainedCropDrawRect } from "../../../web/src/features/social/crop-geometry";

describe("reader content utilities", () => {
  it("extracts readable paragraphs from serialized TipTap JSON while skipping breaks", () => {
    const tiptapJson = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Bab Satu: Awal Perjalanan" }],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Paragraf pertama " },
            {
              type: "text",
              marks: [{ type: "bold" }],
              text: "bercetak tebal.",
            },
          ],
        },
        { type: "pageBreak" },
        { type: "chapterBreak", attrs: { title: "Bab Berikut" } },
        {
          type: "blockquote",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Kutipan penting dari arsip." }],
            },
          ],
        },
      ],
    });

    expect(extractParagraphsFromContent(tiptapJson)).toEqual([
      "Bab Satu: Awal Perjalanan",
      "Paragraf pertama bercetak tebal.",
      "Kutipan penting dari arsip.",
    ]);
  });

  it("handles plain text, malformed JSON, and HTML fragments safely", () => {
    expect(extractParagraphsFromContent("")).toEqual([]);
    expect(extractParagraphsFromContent(null)).toEqual([]);
    expect(
      extractParagraphsFromContent("{not valid json\n\nParagraf dua"),
    ).toEqual(["{not valid json", "Paragraf dua"]);
    expect(
      extractParagraphsFromContent(
        '<p>Paragraf HTML satu</p><div data-type="page-break"></div><p>Paragraf dua</p>',
      ),
    ).toEqual(["Paragraf HTML satu", "Paragraf dua"]);
  });

  it("sanitizes dangerous tags, event attributes, and script URLs from HTML", () => {
    const dirty =
      '<p onclick="alert(1)">Teks aman</p><script>steal()</script><iframe src="https://evil.example"></iframe><a href="javascript:alert(2)" onload="x()">Klik</a><a href="https://anzabook.id">Baca</a>';

    const cleaned = sanitizeReaderHtml(dirty);
    expect(cleaned).not.toContain("<script");
    expect(cleaned).not.toContain("<iframe");
    expect(cleaned).not.toContain("onclick");
    expect(cleaned).not.toContain("onload");
    expect(cleaned).not.toContain("javascript:");
    expect(cleaned).toContain("Teks aman");
    expect(cleaned).toContain("https://anzabook.id");
  });

  it("allows only trusted HTTPS embed domains", () => {
    expect(isAllowedEmbedUrl("https://www.youtube.com/embed/abc123")).toBe(
      true,
    );
    expect(
      isAllowedEmbedUrl("https://www.youtube-nocookie.com/embed/abc123"),
    ).toBe(true);
    expect(isAllowedEmbedUrl("https://player.vimeo.com/video/12345")).toBe(
      true,
    );
    expect(isAllowedEmbedUrl("https://open.spotify.com/embed/episode/1")).toBe(
      true,
    );
    expect(isAllowedEmbedUrl("https://w.soundcloud.com/player/?url=abc")).toBe(
      true,
    );

    expect(isAllowedEmbedUrl("http://www.youtube.com/embed/abc123")).toBe(
      false,
    );
    expect(isAllowedEmbedUrl("https://evil.example/embed/1")).toBe(false);
    expect(isAllowedEmbedUrl("javascript:alert(1)")).toBe(false);
    expect(isAllowedEmbedUrl("")).toBe(false);
    expect(isAllowedEmbedUrl(null)).toBe(false);
  });
});

describe("computeContainedCropDrawRect", () => {
  it("respects object-contain vertical fitting on wide banner frames", () => {
    // 600x200 frame (3:1), square 1000x1000 natural photo -> fits by height (200x200 displayed, not 600x600)
    const rect = computeContainedCropDrawRect({
      frameWidth: 600,
      frameHeight: 200,
      naturalWidth: 1000,
      naturalHeight: 1000,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
      targetWidth: 800,
      targetHeight: Math.round(800 / 3),
    });

    expect(rect).not.toBeNull();
    if (!rect) return;
    // scaleX = 800 / 600 = 4/3 -> drawW = 200 * 4/3 = 266.67; scaleY = 267 / 200 -> drawH = 267 (no bottom hairline gap)
    expect(rect.drawW).toBeCloseTo(266.67, 1);
    expect(rect.drawH).toBeCloseTo(267, 1);
    expect(rect.drawX).toBeCloseTo((800 - rect.drawW) / 2, 1);
  });

  it("fits horizontally for ultra-wide natural images and applies zoom + offset", () => {
    const rect = computeContainedCropDrawRect({
      frameWidth: 260,
      frameHeight: 260,
      naturalWidth: 1040,
      naturalHeight: 520,
      zoom: 2,
      offsetX: 10,
      offsetY: -5,
      targetWidth: 320,
      targetHeight: 320,
    });

    expect(rect).not.toBeNull();
    if (!rect) return;
    const scaleFactor = 320 / 260;
    // baseW = 260, baseH = 130 -> with zoom 2 => 520 x 260 in display space
    expect(rect.drawW).toBeCloseTo(520 * scaleFactor, 2);
    expect(rect.drawH).toBeCloseTo(260 * scaleFactor, 2);
    expect(rect.drawX).toBeCloseTo((130 + 10 - 260) * scaleFactor, 2);
    expect(rect.drawY).toBeCloseTo((130 - 5 - 130) * scaleFactor, 2);
  });

  it("returns null for invalid zero or negative dimensions", () => {
    expect(
      computeContainedCropDrawRect({
        frameWidth: 260,
        frameHeight: 260,
        naturalWidth: 100,
        naturalHeight: 0,
        zoom: 1,
        offsetX: 0,
        offsetY: 0,
        targetWidth: 320,
        targetHeight: 320,
      }),
    ).toBeNull();
  });
});
