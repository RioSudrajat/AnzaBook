import { describe, expect, it } from "vitest";
import { encodeZeroWidthFingerprint } from "@starter/shared/drm-steganography";
import {
  buildCanonicalTextIndex,
  computeHighlightAnchorFromDomPoints,
  findHighlightMatch,
  normalizeHighlightText,
  type HighlightDomNode,
} from "../../../web/src/features/creator/article-highlights-core";

function makeText(text: string): HighlightDomNode {
  return {
    nodeType: 3,
    nodeName: "#text",
    nodeValue: text,
    childNodes: [],
    getAttribute: () => null,
  };
}

function makeEl(
  tagName: string,
  children: HighlightDomNode[],
  attrs: Record<string, string> = {},
): HighlightDomNode {
  const lower = tagName.toLowerCase();
  const normalizedAttrs: Record<string, string> = {};
  for (const [k, v] of Object.entries(attrs)) {
    normalizedAttrs[k.toLowerCase()] = v;
  }
  return {
    nodeType: 1,
    nodeName: lower.toUpperCase(),
    nodeValue: null,
    childNodes: children,
    getAttribute: (name: string) => normalizedAttrs[name.toLowerCase()] ?? null,
  };
}

const fp = () =>
  makeEl("span", [makeText(encodeZeroWidthFingerprint("ANZ-A1B2C3D4E5F6"))], {
    "aria-hidden": "true",
    "data-drm-fp": "true",
  });

function sliceRunsText(
  runs: Array<{
    node: HighlightDomNode;
    startOffset: number;
    endOffset: number;
  }>,
): string {
  return runs
    .map((r) => (r.node.nodeValue ?? "").slice(r.startOffset, r.endOffset))
    .join(" ");
}

function buildPoemArticleRoot() {
  const p1 = makeEl("p", [
    makeText("seumpama paras adalah alasan dari tulisan-tulisanku jatuh hati,"),
    fp(),
  ]);
  const p2 = makeEl("p", [
    makeText("tolong jangan sekali-kali kau baca"),
    fp(),
  ]);
  const p3 = makeEl("p", [
    makeText("sebab akan hilang selaksa makna daripadanya"),
    fp(),
  ]);
  const p4 = makeEl("p", [makeText("namun,"), fp()]);
  const p5 = makeEl("p", [
    makeText(
      "seumpama tulisan-tulisanku jatuh pada gelap, badai gemuruh, atau apa yang kau sebut rapuh",
    ),
    fp(),
  ]);
  const p6 = makeEl("p", [
    makeText(
      "kau harus percaya ada rasa yang lebih jauh, dari kata yang kau sebut sungguh",
    ),
    fp(),
  ]);
  const p7 = makeEl("p", [makeText("yaa, sewajarnya"), fp()]);
  const bq = makeEl("blockquote", [p1, p2, p3, p4, p5, p6, p7, fp()]);
  const h3 = makeEl("h3", [
    makeText(
      "tak besar kepala, tak mengiba, atau mengelukan balas yang\u00A0sama",
    ),
  ]);
  const pEnd = makeEl("p", [
    makeText("sederhananya, aku menulis dan kau membaca"),
    fp(),
  ]);
  const root = makeEl("div", [bq, h3, pEnd], { class: "anza-article-prose" });
  return { root, p1, p2, p3, p4, p5, p6, p7, bq, h3, pEnd };
}

describe("article highlights canonical index and W3C anchoring", () => {
  it("normalizes zero-width characters, NBSP, newlines, and repeated spaces", () => {
    const zw = encodeZeroWidthFingerprint("ANZ-0123456789AB");
    expect(
      normalizeHighlightText(`  halo${zw}\n\ndunia\u00A0\u00A0indah  `),
    ).toBe("halo dunia indah");
    expect(normalizeHighlightText(`${zw}   ${zw}`)).toBe("");
  });

  it("matches a legacy single-paragraph highlight polluted with DRM zero-width characters", () => {
    const { root } = buildPoemArticleRoot();
    const zw = encodeZeroWidthFingerprint("ANZ-A1B2C3D4E5F6");
    const index = buildCanonicalTextIndex(root);
    const match = findHighlightMatch(index, {
      id: "h1",
      text: `tolong jangan sekali-kali kau baca${zw}`,
      color: "yellow",
      createdAt: "2026-12-24T00:00:00.000Z",
    });

    expect(match).not.toBeNull();
    expect(match!.runs).toHaveLength(1);
    expect(sliceRunsText(match!.runs)).toBe(
      "tolong jangan sekali-kali kau baca",
    );
  });

  it("matches a multi-paragraph highlight spanning blockquote paragraphs, h3 with NBSP, and closing paragraph", () => {
    const { root } = buildPoemArticleRoot();
    const zw = encodeZeroWidthFingerprint("ANZ-A1B2C3D4E5F6");
    const legacySelection = [
      `seumpama paras adalah alasan dari tulisan-tulisanku jatuh hati,${zw}`,
      `tolong jangan sekali-kali kau baca${zw}`,
      `sebab akan hilang selaksa makna daripadanya${zw}`,
      `namun,${zw}`,
      `seumpama tulisan-tulisanku jatuh pada gelap, badai gemuruh, atau apa yang kau sebut rapuh${zw}`,
      `kau harus percaya ada rasa yang lebih jauh, dari kata yang kau sebut sungguh${zw}`,
      `yaa, sewajarnya${zw}`,
      "tak besar kepala, tak mengiba, atau mengelukan balas yang sama",
      "sederhananya, aku menulis dan kau membaca",
    ].join("\n\n");

    const index = buildCanonicalTextIndex(root);
    const match = findHighlightMatch(index, {
      id: "h-multi",
      text: legacySelection,
      color: "yellow",
      createdAt: "2026-12-24T00:00:00.000Z",
    });

    expect(match).not.toBeNull();
    expect(match!.runs).toHaveLength(9);
    expect(match!.runs[0]!.node.nodeValue).toContain("seumpama paras");
    expect(match!.runs[7]!.node.nodeValue).toContain("balas yang\u00A0sama");
    expect(match!.runs[8]!.node.nodeValue).toContain(
      "sederhananya, aku menulis dan kau membaca",
    );
  });

  it("matches across inline formatting marks and hard breaks without inserting extra spaces inside words", () => {
    const t1 = makeText("Kata ");
    const t2 = makeText("tebal");
    const t3 = makeText(", miring");
    const t4 = makeText("dan baris baru");
    const root = makeEl("div", [
      makeEl("p", [
        t1,
        makeEl("strong", [t2]),
        makeEl("em", [t3]),
        makeEl("br", []),
        t4,
      ]),
    ]);

    const index = buildCanonicalTextIndex(root);
    expect(index.canonicalText).toBe("Kata tebal, miring dan baris baru");

    const match = findHighlightMatch(index, {
      id: "h-inline",
      text: "Kata tebal, miring\ndan baris baru",
      color: "green",
      createdAt: "2026-12-24T00:00:00.000Z",
    });

    expect(match).not.toBeNull();
    expect(match!.runs).toHaveLength(4);
    expect(
      match!.runs.map((r) =>
        r.node.nodeValue?.slice(r.startOffset, r.endOffset),
      ),
    ).toEqual(["Kata ", "tebal", ", miring", "dan baris baru"]);
  });

  it("skips DRM fingerprints, fallback overlays, svg, script, style, and empty aria-hidden spacers", () => {
    const root = makeEl("div", [
      makeEl("p", [makeText("Awal kalimat"), fp()]),
      makeEl("p", [makeText("\u00A0")], { "aria-hidden": "true" }),
      makeEl("div", [makeText("Overlay text")], {
        "data-highlight-fallback": "true",
      }),
      makeEl("svg", [makeEl("title", [makeText("Ikon")])]),
      makeEl("script", [makeText("console.log(1)")]),
      makeEl("style", [makeText(".a{color:red}")]),
      makeEl("p", [makeText("akhir kalimat")]),
    ]);

    const index = buildCanonicalTextIndex(root);
    expect(index.canonicalText).toBe("Awal kalimat akhir kalimat");
  });

  it("computes W3C anchors from DOM text or element endpoints and clamps DRM spans", () => {
    const tA = makeText("baris pertama namun, selesai");
    const tB = makeText("baris kedua namun, selesai");
    const pA = makeEl("p", [tA, fp()]);
    const pB = makeEl("p", [tB, fp()]);
    const root = makeEl("div", [pA, pB]);

    const secondAnchor = computeHighlightAnchorFromDomPoints(
      root,
      tB,
      12,
      tB,
      18,
    );
    expect(secondAnchor).not.toBeNull();
    expect(secondAnchor!.prefix).toContain("baris kedua ");
    expect(secondAnchor!.suffix).toBe(" selesai");

    // Element-level triple-click selection spanning pA (including trailing DRM span)
    const tripleClickAnchor = computeHighlightAnchorFromDomPoints(
      root,
      pA,
      0,
      pA,
      pA.childNodes.length,
    );
    expect(tripleClickAnchor).not.toBeNull();
    expect(tripleClickAnchor!.startOffset).toBe(0);
    expect(tripleClickAnchor!.endOffset).toBe(
      "baris pertama namun, selesai".length,
    );
  });

  it("disambiguates repeated phrases via W3C anchor even after earlier paragraphs are edited", () => {
    const originalRoot = makeEl("div", [
      makeEl("p", [makeText("bab satu menulis kata namun, berhenti di sini.")]),
      makeEl("p", [makeText("bab dua menulis kata namun, lanjut ke sana.")]),
    ]);
    const originalIndex = buildCanonicalTextIndex(originalRoot);
    const secondPos = originalIndex.canonicalText.indexOf(
      "namun,",
      originalIndex.canonicalText.indexOf("bab dua"),
    );
    const t2 = originalRoot.childNodes[1]!.childNodes[0]!;
    const offsetInT2 = t2.nodeValue!.indexOf("namun,");
    const anchor = computeHighlightAnchorFromDomPoints(
      originalRoot,
      t2,
      offsetInT2,
      t2,
      offsetInT2 + "namun,".length,
    );
    expect(anchor).not.toBeNull();
    expect(anchor!.startOffset).toBe(secondPos);

    // Author prepends extra text to paragraph 1, shifting offsets forward
    const editedP2Text = makeText(
      "bab dua menulis kata namun, lanjut ke sana.",
    );
    const editedRoot = makeEl("div", [
      makeEl("p", [
        makeText(
          "pengantar baru yang panjang. bab satu menulis kata namun, berhenti di sini.",
        ),
      ]),
      makeEl("p", [editedP2Text]),
    ]);
    const editedIndex = buildCanonicalTextIndex(editedRoot);
    const match = findHighlightMatch(editedIndex, {
      id: "h-dup",
      text: "namun,",
      color: "coral",
      createdAt: "2026-12-24T00:00:00.000Z",
      anchor,
    });

    expect(match).not.toBeNull();
    expect(match!.runs).toHaveLength(1);
    expect(match!.runs[0]!.node).toBe(editedP2Text);
  });

  it("returns null for empty or zero-width-only highlight text", () => {
    const { root } = buildPoemArticleRoot();
    const index = buildCanonicalTextIndex(root);
    const zw = encodeZeroWidthFingerprint("ANZ-A1B2C3D4E5F6");

    expect(
      findHighlightMatch(index, {
        id: "h-empty",
        text: `${zw} ${zw}`,
        color: "blue",
        createdAt: "2026-12-24T00:00:00.000Z",
      }),
    ).toBeNull();
  });
});
