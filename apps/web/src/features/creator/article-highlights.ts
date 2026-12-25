import type {
  ArticleHighlightAnchorDto,
  HighlightColor,
} from "@starter/shared/types";
import {
  HIGHLIGHT_COLORS,
  buildCanonicalTextIndex,
  computeHighlightAnchorFromDomPoints,
  findHighlightMatch,
  normalizeHighlightText,
  type ArticleHighlightItem,
  type CanonicalCharUnit,
  type CanonicalTextIndex,
  type HighlightDomNode,
  type HighlightMatchResult,
  type HighlightTextRun,
} from "./article-highlights-core";

export {
  buildCanonicalTextIndex,
  computeHighlightAnchorFromDomPoints,
  findHighlightMatch,
  normalizeHighlightText,
  type ArticleHighlightItem,
  type CanonicalCharUnit,
  type CanonicalTextIndex,
  type HighlightDomNode,
  type HighlightMatchResult,
  type HighlightTextRun,
};

export type FallbackHighlightRect = {
  highlightId: string;
  color: HighlightColor;
  left: number;
  top: number;
  width: number;
  height: number;
};

export type ArticleHighlightController = {
  clear: () => void;
  hitTest: (clientX: number, clientY: number) => string | null;
  scrollTo: (highlightId: string) => boolean;
  usesFallbackOverlay: boolean;
  measureFallbackRects: () => FallbackHighlightRect[];
};

/** Computes a W3C-style anchor from a live browser Range inside an article container. */
export function computeArticleHighlightAnchor(
  container: HTMLElement | null,
  range: Range | null | undefined,
): ArticleHighlightAnchorDto | null {
  if (!container || !range) return null;
  if (range.collapsed) return null;
  if (
    !container.contains(range.startContainer) ||
    !container.contains(range.endContainer)
  ) {
    return null;
  }
  return computeHighlightAnchorFromDomPoints(
    container,
    range.startContainer,
    range.startOffset,
    range.endContainer,
    range.endOffset,
  );
}

/** Applies article highlights via CSS Custom Highlight API or measures non-mutating fallback rects. */
export function applyArticleCssHighlights(
  container: HTMLElement | null,
  items: ArticleHighlightItem[],
): ArticleHighlightController {
  const cssWithHighlights =
    typeof CSS !== "undefined"
      ? (CSS as unknown as {
          highlights?: Map<string, unknown>;
        })
      : null;
  const HighlightCtor =
    typeof globalThis !== "undefined"
      ? (
          globalThis as unknown as {
            Highlight?: new (...ranges: Range[]) => unknown;
          }
        ).Highlight
      : undefined;
  const supportsCssHighlights = Boolean(
    cssWithHighlights?.highlights && HighlightCtor,
  );

  const clearKeys = () => {
    if (!cssWithHighlights?.highlights) return;
    for (const color of HIGHLIGHT_COLORS) {
      cssWithHighlights.highlights.delete(`anza-art-${color}`);
    }
  };

  const trackedEntries: Array<{
    id: string;
    color: HighlightColor;
    ranges: Range[];
  }> = [];

  const hitTest = (clientX: number, clientY: number): string | null => {
    for (let i = trackedEntries.length - 1; i >= 0; i -= 1) {
      const entry = trackedEntries[i];
      if (!entry) continue;
      for (const range of entry.ranges) {
        const rects = range.getClientRects();
        for (let j = 0; j < rects.length; j += 1) {
          const r = rects[j];
          if (
            r &&
            r.width > 0 &&
            r.height > 0 &&
            clientX >= r.left - 2 &&
            clientX <= r.right + 2 &&
            clientY >= r.top - 2 &&
            clientY <= r.bottom + 2
          ) {
            return entry.id;
          }
        }
      }
    }
    return null;
  };

  const scrollTo = (highlightId: string): boolean => {
    const entry = trackedEntries.find((item) => item.id === highlightId);
    const firstRange = entry?.ranges[0];
    if (!firstRange) return false;
    const node = firstRange.startContainer;
    const el =
      node instanceof HTMLElement
        ? node
        : (node.parentElement ?? container ?? null);
    if (!el) return false;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    return true;
  };

  const measureFallbackRects = (): FallbackHighlightRect[] => {
    if (!container || trackedEntries.length === 0) return [];
    const baseRect = container.getBoundingClientRect();
    const rects: FallbackHighlightRect[] = [];
    for (const entry of trackedEntries) {
      for (const range of entry.ranges) {
        const clientRects = range.getClientRects();
        for (let i = 0; i < clientRects.length; i += 1) {
          const r = clientRects[i];
          if (!r || r.width < 1 || r.height < 1) continue;
          rects.push({
            highlightId: entry.id,
            color: entry.color,
            left: r.left - baseRect.left,
            top: r.top - baseRect.top,
            width: r.width,
            height: r.height,
          });
        }
      }
    }
    return rects;
  };

  clearKeys();
  if (!container || items.length === 0) {
    return {
      clear: clearKeys,
      hitTest,
      scrollTo,
      usesFallbackOverlay: !supportsCssHighlights,
      measureFallbackRects,
    };
  }

  const index = buildCanonicalTextIndex(container);
  if (!index.canonicalText) {
    return {
      clear: clearKeys,
      hitTest,
      scrollTo,
      usesFallbackOverlay: !supportsCssHighlights,
      measureFallbackRects,
    };
  }

  const rangesByColor: Record<HighlightColor, Range[]> = {
    yellow: [],
    green: [],
    coral: [],
    blue: [],
  };

  for (const item of items) {
    const match = findHighlightMatch<Text>(index, item);
    if (!match) continue;

    const itemRanges: Range[] = [];
    for (const run of match.runs) {
      try {
        const range = new Range();
        range.setStart(run.node, run.startOffset);
        range.setEnd(run.node, run.endOffset);
        itemRanges.push(range);
        rangesByColor[item.color].push(range);
      } catch {
        // Ignore stale range boundaries after concurrent DOM updates.
      }
    }

    if (itemRanges.length > 0) {
      trackedEntries.push({
        id: item.id,
        color: item.color,
        ranges: itemRanges,
      });
    }
  }

  if (supportsCssHighlights && cssWithHighlights?.highlights && HighlightCtor) {
    for (const color of HIGHLIGHT_COLORS) {
      const ranges = rangesByColor[color];
      if (ranges.length > 0) {
        cssWithHighlights.highlights.set(
          `anza-art-${color}`,
          new HighlightCtor(...ranges),
        );
      }
    }
  }

  return {
    clear: clearKeys,
    hitTest,
    scrollTo,
    usesFallbackOverlay: !supportsCssHighlights,
    measureFallbackRects,
  };
}
