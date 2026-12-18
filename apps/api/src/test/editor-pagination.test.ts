import { describe, expect, it } from "vitest";
import {
  EDITOR_MAX_PAGE_CHARS,
  EDITOR_MAX_PAGE_HEIGHT_PX,
  EDITOR_MAX_PAGE_WORDS,
  computePageMetricsInSlice,
  computePageNumberAfterBreakAtPos,
  computeProseMirrorPageContext,
  shouldAutoInsertPageBreakOnEnter,
  type ProseMirrorDocLike,
} from "../../../web/src/features/reader/editor/page-limit";
import {
  buildUnifiedDocFromChapters,
  extractChaptersFromJson,
  normalizeManuscriptJson,
} from "../../../web/src/features/reader/editor/manuscript-json";

describe("Editor Auto-Pagination & Live Chapter Breaks", () => {
  it("tracks current page words, chars, and page index inside a chapter cleanly", () => {
    const nodes = [
      { type: "chapterBreak", textContent: "Bab 1: Permulaan" },
      { type: "paragraph", textContent: "Satu dua tiga empat lima." },
      { type: "pageBreak", textContent: "" },
      { type: "paragraph", textContent: "Halaman kedua bab satu dimulai." },
      {
        type: "paragraph",
        textContent: "Lanjutan paragraf kedua halaman dua.",
      },
    ];

    const page1 = computePageMetricsInSlice(nodes, 1);
    expect(page1).toEqual({
      pageNumber: 1,
      wordsInPage: 5,
      charsInPage: 25,
    });

    const page2 = computePageMetricsInSlice(nodes, 4);
    expect(page2).toEqual({
      pageNumber: 2,
      wordsInPage: 10,
      charsInPage: 67,
    });
  });

  it("resets page numbering to 1 whenever a new chapterBreak starts", () => {
    const nodes = [
      { type: "chapterBreak", textContent: "Bab 1" },
      { type: "paragraph", textContent: "Teks bab satu" },
      { type: "pageBreak", textContent: "" },
      { type: "paragraph", textContent: "Halaman dua bab satu" },
      { type: "chapterBreak", textContent: "Bab 2" },
      { type: "paragraph", textContent: "Halaman satu bab dua" },
    ];

    expect(computePageMetricsInSlice(nodes, 5).pageNumber).toBe(1);
  });

  it("auto-inserts a page break on Enter only at end of non-empty body block once 1-page capacity is reached", () => {
    expect(
      shouldAutoInsertPageBreakOnEnter({
        wordsInPage: EDITOR_MAX_PAGE_WORDS - 10,
        charsInPage: EDITOR_MAX_PAGE_CHARS - 50,
        renderedPageHeightPx: EDITOR_MAX_PAGE_HEIGHT_PX - 40,
        cursorAtEndOfBlock: true,
        currentBlockHasText: true,
        parentTypeName: "paragraph",
      }),
    ).toBe(false);

    expect(
      shouldAutoInsertPageBreakOnEnter({
        wordsInPage: EDITOR_MAX_PAGE_WORDS,
        charsInPage: 1200,
        renderedPageHeightPx: 400,
        cursorAtEndOfBlock: true,
        currentBlockHasText: true,
        parentTypeName: "paragraph",
      }),
    ).toBe(true);

    expect(
      shouldAutoInsertPageBreakOnEnter({
        wordsInPage: 80,
        charsInPage: 500,
        renderedPageHeightPx: EDITOR_MAX_PAGE_HEIGHT_PX,
        cursorAtEndOfBlock: true,
        currentBlockHasText: true,
        parentTypeName: "paragraph",
      }),
    ).toBe(true);

    // Mid-paragraph split or empty line or inside chapter title should never auto-break
    expect(
      shouldAutoInsertPageBreakOnEnter({
        wordsInPage: EDITOR_MAX_PAGE_WORDS + 20,
        charsInPage: 2000,
        renderedPageHeightPx: 900,
        cursorAtEndOfBlock: false,
        currentBlockHasText: true,
        parentTypeName: "paragraph",
      }),
    ).toBe(false);

    expect(
      shouldAutoInsertPageBreakOnEnter({
        wordsInPage: EDITOR_MAX_PAGE_WORDS + 20,
        charsInPage: 2000,
        renderedPageHeightPx: 900,
        cursorAtEndOfBlock: true,
        currentBlockHasText: false,
        parentTypeName: "paragraph",
      }),
    ).toBe(false);

    expect(
      shouldAutoInsertPageBreakOnEnter({
        wordsInPage: EDITOR_MAX_PAGE_WORDS + 20,
        charsInPage: 2000,
        renderedPageHeightPx: 900,
        cursorAtEndOfBlock: true,
        currentBlockHasText: true,
        parentTypeName: "chapterBreak",
      }),
    ).toBe(false);
  });

  it("extracts live inline chapterBreak titles while staying backward compatible with legacy attrs.title and pageBreak nodes", () => {
    const unified = buildUnifiedDocFromChapters([
      {
        chapterNumber: 1,
        titleId: "Bab Pertama Live",
        contentId: "Paragraf pembuka.",
      },
      {
        chapterNumber: 2,
        titleId: "Bab Kedua Live",
        contentId: "Paragraf bab dua.",
      },
    ]);

    const firstNode = unified.content?.[0];
    expect(firstNode?.type).toBe("chapterBreak");
    expect(firstNode?.content?.[0]?.text).toBe("Bab Pertama Live");

    // Simulate editing the live inline text of Chapter 1 & adding a pageBreak inside Chapter 2
    const editedDoc = {
      type: "doc",
      content: [
        {
          type: "chapterBreak",
          attrs: { chapterNumber: 1 },
          content: [{ type: "text", text: "Judul Baru Diedit Live" }],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Isi bab satu." }],
        },
        {
          type: "chapterBreak",
          attrs: { chapterNumber: 2, title: "Legacy Title" },
          content: [{ type: "text", text: "Judul Bab Dua Live" }],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Halaman pertama bab dua." }],
        },
        { type: "pageBreak" },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Halaman kedua bab dua." }],
        },
      ],
    };

    const chapters = extractChaptersFromJson(editedDoc);
    expect(chapters).toHaveLength(2);
    expect(chapters[0].title).toBe("Judul Baru Diedit Live");
    expect(chapters[1].title).toBe("Judul Bab Dua Live");
    expect(chapters[1].doc.content?.some((n) => n.type === "pageBreak")).toBe(
      true,
    );

    const legacyMigrated = normalizeManuscriptJson({
      type: "doc",
      content: [
        {
          type: "chapterBreak",
          attrs: { chapterNumber: 1, title: "Judul Lama Atom" },
        },
        { type: "paragraph", content: [{ type: "text", text: "Isi lama." }] },
      ],
    });
    expect(legacyMigrated.content?.[0]?.content?.[0]?.text).toBe(
      "Judul Lama Atom",
    );
  });

  it("computes sequential page numbers per break across multi-chapter docs and handles depth-0 boundaries accurately", () => {
    const rawChildren = [
      { type: { name: "chapterBreak" }, textContent: "Bab 1", nodeSize: 10 },
      { type: { name: "paragraph" }, textContent: "Hal 1 bab 1", nodeSize: 20 },
      { type: { name: "pageBreak" }, textContent: "", nodeSize: 1 }, // pos 30
      { type: { name: "paragraph" }, textContent: "Hal 2 bab 1", nodeSize: 20 },
      { type: { name: "pageBreak" }, textContent: "", nodeSize: 1 }, // pos 51
      { type: { name: "chapterBreak" }, textContent: "Bab 2", nodeSize: 10 }, // pos 52
      { type: { name: "paragraph" }, textContent: "Hal 1 bab 2", nodeSize: 20 },
      { type: { name: "pageBreak" }, textContent: "", nodeSize: 1 }, // pos 82
      { type: { name: "paragraph" }, textContent: "Hal 2 bab 2", nodeSize: 20 },
      { type: { name: "chapterBreak" }, textContent: "Bab 3", nodeSize: 10 },
      { type: { name: "paragraph" }, textContent: "Hal 1 bab 3", nodeSize: 20 },
    ];

    const starts: number[] = [];
    let total = 0;
    for (const child of rawChildren) {
      starts.push(total);
      total += child.nodeSize;
    }

    const doc: ProseMirrorDocLike = {
      content: { size: total },
      childCount: rawChildren.length,
      child(index) {
        return rawChildren[index]!;
      },
      resolve(pos) {
        const clamped = Math.max(0, Math.min(pos, total));
        for (let i = 0; i < rawChildren.length; i++) {
          const start = starts[i]!;
          const end = start + rawChildren[i]!.nodeSize;
          if (clamped === start) {
            return { depth: 0, index: () => i };
          }
          if (clamped > start && clamped < end) {
            return { depth: 1, index: () => i };
          }
        }
        return { depth: 0, index: () => rawChildren.length };
      },
    };

    expect(computePageNumberAfterBreakAtPos(doc, 30)).toBe(2);
    expect(computePageNumberAfterBreakAtPos(doc, 51)).toBe(3);
    expect(computePageNumberAfterBreakAtPos(doc, 82)).toBe(2);

    // Depth-0 positions right at or after pageBreak nodes must stay in their chapter
    expect(computeProseMirrorPageContext(doc, 30).pageNumber).toBe(2);
    expect(computeProseMirrorPageContext(doc, 31).pageNumber).toBe(2);
    expect(computeProseMirrorPageContext(doc, 51).pageNumber).toBe(3);
    expect(computeProseMirrorPageContext(doc, 83).pageNumber).toBe(2);
    expect(computeProseMirrorPageContext(doc, 133).pageNumber).toBe(1);
  });

  it("prefers valid TipTap JSON in contentId over stale blueprintContent when rebuilding chapters", () => {
    const savedChapterDoc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Halaman satu tersimpan." }],
        },
        { type: "pageBreak" },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Halaman dua tersimpan." }],
        },
        { type: "pageBreak" },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Halaman tiga tersimpan." }],
        },
      ],
    };
    const staleBlueprintDoc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Cetak biru lama yang basi." }],
        },
      ],
    };

    const rebuilt = buildUnifiedDocFromChapters([
      {
        chapterNumber: 1,
        titleId: "Bab Multi Halaman",
        contentId: JSON.stringify(savedChapterDoc),
        blueprintContent: JSON.stringify(staleBlueprintDoc),
      },
    ]);

    const reExtracted = extractChaptersFromJson(rebuilt);
    expect(reExtracted).toHaveLength(1);
    expect(reExtracted[0]!.plainTextParagraphs).toEqual([
      "Halaman satu tersimpan.",
      "Halaman dua tersimpan.",
      "Halaman tiga tersimpan.",
    ]);
    expect(
      reExtracted[0]!.doc.content?.filter((node) => node.type === "pageBreak"),
    ).toHaveLength(2);
  });
});
