import type { HighlightColor } from "@starter/shared/types";

export type ArticleHighlightItem = {
  id: string;
  text: string;
  color: HighlightColor;
  createdAt: string;
};

const HIGHLIGHT_COLORS: readonly HighlightColor[] = [
  "yellow",
  "green",
  "coral",
  "blue",
];

function storageKey(articleId: string): string {
  return `anza:article-highlights:${articleId}`;
}

export function parseArticleHighlights(
  raw: string | null,
): ArticleHighlightItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ArticleHighlightItem =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as ArticleHighlightItem).id === "string" &&
        typeof (item as ArticleHighlightItem).text === "string" &&
        (item as ArticleHighlightItem).text.trim().length > 0 &&
        HIGHLIGHT_COLORS.includes((item as ArticleHighlightItem).color),
    );
  } catch {
    return [];
  }
}

export function articleHighlightsStorageKey(articleId: string): string {
  return storageKey(articleId);
}

export function loadArticleHighlights(
  articleId: string,
): ArticleHighlightItem[] {
  if (typeof window === "undefined") return [];
  try {
    return parseArticleHighlights(
      window.localStorage.getItem(storageKey(articleId)),
    );
  } catch {
    return [];
  }
}

export function saveArticleHighlights(
  articleId: string,
  items: ArticleHighlightItem[],
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(articleId), JSON.stringify(items));
  } catch {
    // Ignore quota or privacy-mode storage errors.
  }
}

export function createArticleHighlightId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `ahl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

type TextSegment = {
  node: Text;
  start: number;
  end: number;
};

function collectTextSegments(root: HTMLElement): {
  fullText: string;
  segments: TextSegment[];
} {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const segments: TextSegment[] = [];
  let fullText = "";
  let current = walker.nextNode();
  while (current) {
    const textNode = current as Text;
    if (textNode.parentElement?.closest('[data-drm-fp="true"]')) {
      current = walker.nextNode();
      continue;
    }
    const value = textNode.nodeValue ?? "";
    if (value.length > 0) {
      const start = fullText.length;
      fullText += value;
      segments.push({ node: textNode, start, end: fullText.length });
    }
    current = walker.nextNode();
  }
  return { fullText, segments };
}

function resolveBoundary(
  segments: TextSegment[],
  offset: number,
  isEnd: boolean,
): { node: Text; offset: number } | null {
  for (const seg of segments) {
    if (isEnd ? offset <= seg.end : offset < seg.end) {
      return {
        node: seg.node,
        offset: Math.max(0, Math.min(seg.node.length, offset - seg.start)),
      };
    }
  }
  return null;
}

export type ArticleHighlightController = {
  clear: () => void;
  hitTest: (clientX: number, clientY: number) => string | null;
  scrollTo: (highlightId: string) => boolean;
};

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

  const clearKeys = () => {
    if (!cssWithHighlights?.highlights) return;
    for (const color of HIGHLIGHT_COLORS) {
      cssWithHighlights.highlights.delete(`anza-art-${color}`);
    }
  };

  const trackedRanges: Array<{ id: string; range: Range }> = [];

  const hitTest = (clientX: number, clientY: number): string | null => {
    for (let i = trackedRanges.length - 1; i >= 0; i -= 1) {
      const entry = trackedRanges[i];
      if (!entry) continue;
      const rects = entry.range.getClientRects();
      for (let j = 0; j < rects.length; j += 1) {
        const r = rects[j];
        if (
          r &&
          clientX >= r.left - 2 &&
          clientX <= r.right + 2 &&
          clientY >= r.top - 2 &&
          clientY <= r.bottom + 2
        ) {
          return entry.id;
        }
      }
    }
    return null;
  };

  const scrollTo = (highlightId: string): boolean => {
    const entry = trackedRanges.find((item) => item.id === highlightId);
    if (!entry) return false;
    const node = entry.range.startContainer;
    const el =
      node instanceof HTMLElement
        ? node
        : (node.parentElement ?? container ?? null);
    if (!el) return false;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    return true;
  };

  clearKeys();
  if (!container || items.length === 0) {
    return { clear: clearKeys, hitTest, scrollTo };
  }

  const { fullText, segments } = collectTextSegments(container);
  if (segments.length === 0 || !fullText) {
    return { clear: clearKeys, hitTest, scrollTo };
  }

  const rangesByColor: Record<HighlightColor, Range[]> = {
    yellow: [],
    green: [],
    coral: [],
    blue: [],
  };

  for (const item of items) {
    const needle = item.text.trim();
    if (needle.length < 2) continue;

    let matchStart = fullText.indexOf(needle);
    let matchLength = needle.length;
    if (matchStart === -1) {
      // Fallback for multi-space / newline selections normalized by getSelection().
      const pattern = needle
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        .replace(/\s+/g, "\\s+");
      const re = new RegExp(pattern);
      const match = re.exec(fullText);
      if (!match) continue;
      matchStart = match.index;
      matchLength = match[0].length;
    }

    const matchEnd = matchStart + matchLength;
    const startPt = resolveBoundary(segments, matchStart, false);
    const endPt = resolveBoundary(segments, matchEnd, true);
    if (!startPt || !endPt) continue;

    try {
      const range = new Range();
      range.setStart(startPt.node, startPt.offset);
      range.setEnd(endPt.node, endPt.offset);
      rangesByColor[item.color].push(range);
      trackedRanges.push({ id: item.id, range });
    } catch {
      // Ignore stale range boundaries.
    }
  }

  if (cssWithHighlights?.highlights && HighlightCtor) {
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

  return { clear: clearKeys, hitTest, scrollTo };
}
