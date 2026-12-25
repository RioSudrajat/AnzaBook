import { stripZeroWidthCharacters } from "@starter/shared/drm-steganography";
import type {
  ArticleHighlightAnchorDto,
  HighlightColor,
} from "@starter/shared/types";

export type ArticleHighlightItem = {
  id: string;
  text: string;
  color: HighlightColor;
  createdAt: string;
  anchor?: ArticleHighlightAnchorDto | null;
};

export type HighlightDomNode = {
  nodeType: number;
  nodeName: string;
  nodeValue: string | null;
  childNodes: ArrayLike<HighlightDomNode>;
  getAttribute?: (name: string) => string | null;
};

export type CanonicalCharUnit = {
  node: HighlightDomNode;
  rawStart: number;
  rawEnd: number;
};

export type CanonicalTextIndex = {
  canonicalText: string;
  units: Array<CanonicalCharUnit | null>;
};

export type HighlightTextRun<
  TNode extends HighlightDomNode = HighlightDomNode,
> = {
  node: TNode;
  startOffset: number;
  endOffset: number;
};

export type HighlightMatchResult<
  TNode extends HighlightDomNode = HighlightDomNode,
> = {
  matchStart: number;
  matchEnd: number;
  runs: Array<HighlightTextRun<TNode>>;
};

export const HIGHLIGHT_COLORS: readonly HighlightColor[] = [
  "yellow",
  "green",
  "coral",
  "blue",
];

const ANCHOR_CONTEXT_LENGTH = 32;
const MAX_ANCHOR_CANDIDATES = 200;

const ZERO_WIDTH_CHARS = new Set([
  "\u200B",
  "\u200C",
  "\u200D",
  "\u2060",
  "\u2063",
  "\uFEFF",
]);
const WHITESPACE_CHAR_REGEX = /[\s\u00A0]/;

const BLOCK_TAG_NAMES = new Set([
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "BR",
  "DD",
  "DETAILS",
  "DIALOG",
  "DIV",
  "DL",
  "DT",
  "FIELDSET",
  "FIGCAPTION",
  "FIGURE",
  "FOOTER",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HEADER",
  "HR",
  "LI",
  "MAIN",
  "NAV",
  "OL",
  "P",
  "PRE",
  "SECTION",
  "SUMMARY",
  "TABLE",
  "TD",
  "TH",
  "TR",
  "UL",
]);

const SKIPPED_TAG_NAMES = new Set([
  "AUDIO",
  "IFRAME",
  "NOSCRIPT",
  "SCRIPT",
  "STYLE",
  "SVG",
  "TEMPLATE",
  "VIDEO",
]);

function getTagName(node: HighlightDomNode): string {
  return node.nodeName.toUpperCase();
}

function getAttr(node: HighlightDomNode, name: string): string | null {
  return typeof node.getAttribute === "function"
    ? node.getAttribute(name)
    : null;
}

function shouldSkipElement(node: HighlightDomNode): boolean {
  const tag = getTagName(node);
  if (SKIPPED_TAG_NAMES.has(tag)) return true;
  if (getAttr(node, "data-drm-fp") === "true") return true;
  if (getAttr(node, "data-highlight-fallback") === "true") return true;

  // Empty spacer paragraphs emitted for blank TipTap lines contain only NBSP/whitespace.
  if (tag === "P" && getAttr(node, "aria-hidden") === "true") {
    let text = "";
    for (let i = 0; i < node.childNodes.length; i += 1) {
      const child = node.childNodes[i];
      if (child && child.nodeType === 3) {
        text += child.nodeValue ?? "";
      } else {
        return false;
      }
    }
    if (normalizeHighlightText(text).length === 0) return true;
  }
  return false;
}

function containsDomNode(
  ancestor: HighlightDomNode,
  target: HighlightDomNode,
): boolean {
  if (ancestor === target) return true;
  for (let i = 0; i < ancestor.childNodes.length; i += 1) {
    const child = ancestor.childNodes[i];
    if (child && containsDomNode(child, target)) return true;
  }
  return false;
}

function normalizeContextWhitespace(value: string): string {
  return stripZeroWidthCharacters(value).replace(/[\s\u00A0]+/g, " ");
}

/** Strips invisible DRM characters and collapses whitespace/NBSP into single spaces. */
export function normalizeHighlightText(text: string): string {
  return normalizeContextWhitespace(text).trim();
}

/** Builds a normalized text index mapped back to raw DOM text-node character offsets. */
export function buildCanonicalTextIndex(
  root: HighlightDomNode,
): CanonicalTextIndex {
  const chars: string[] = [];
  const units: Array<CanonicalCharUnit | null> = [];
  let pendingBlockBreak = false;
  let endsWithSpace = false;

  const pushSpace = (unit: CanonicalCharUnit | null) => {
    chars.push(" ");
    units.push(unit);
    endsWithSpace = true;
  };

  const walk = (node: HighlightDomNode, isRoot: boolean) => {
    if (node.nodeType === 3) {
      const value = node.nodeValue ?? "";
      for (let rawIdx = 0; rawIdx < value.length; rawIdx += 1) {
        const ch = value[rawIdx]!;
        if (ZERO_WIDTH_CHARS.has(ch)) continue;

        if (WHITESPACE_CHAR_REGEX.test(ch)) {
          if (chars.length > 0 && !pendingBlockBreak) {
            if (!endsWithSpace) {
              pushSpace({ node, rawStart: rawIdx, rawEnd: rawIdx + 1 });
            } else {
              const prev = units[units.length - 1];
              if (prev && prev.node === node) {
                prev.rawEnd = rawIdx + 1;
              }
            }
          }
          continue;
        }

        if (pendingBlockBreak) {
          if (chars.length > 0 && !endsWithSpace) {
            pushSpace(null);
          }
          pendingBlockBreak = false;
        }

        chars.push(ch);
        units.push({ node, rawStart: rawIdx, rawEnd: rawIdx + 1 });
        endsWithSpace = false;
      }
      return;
    }

    if (node.nodeType !== 1) return;
    if (!isRoot && shouldSkipElement(node)) return;

    const tag = getTagName(node);
    const isBlock = !isRoot && BLOCK_TAG_NAMES.has(tag);
    if (isBlock && chars.length > 0) {
      pendingBlockBreak = true;
    }

    for (let i = 0; i < node.childNodes.length; i += 1) {
      const child = node.childNodes[i];
      if (child) walk(child, false);
    }

    if (isBlock && chars.length > 0) {
      pendingBlockBreak = true;
    }
  };

  walk(root, true);

  while (chars.length > 0 && chars[chars.length - 1] === " ") {
    chars.pop();
    units.pop();
  }

  return {
    canonicalText: chars.join(""),
    units,
  };
}

function scoreAnchorCandidate(
  canonicalText: string,
  pos: number,
  exactLength: number,
  anchor: ArticleHighlightAnchorDto,
): number {
  const expectedPrefix = normalizeContextWhitespace(anchor.prefix);
  const expectedSuffix = normalizeContextWhitespace(anchor.suffix);
  let score = 0;

  if (expectedPrefix.length > 0) {
    const actualPrefix = canonicalText.slice(
      Math.max(0, pos - expectedPrefix.length),
      pos,
    );
    const len = Math.min(actualPrefix.length, expectedPrefix.length);
    for (let i = 1; i <= len; i += 1) {
      if (
        actualPrefix[actualPrefix.length - i] ===
        expectedPrefix[expectedPrefix.length - i]
      ) {
        score += 1;
      } else {
        break;
      }
    }
  }

  if (expectedSuffix.length > 0) {
    const afterStart = pos + exactLength;
    const actualSuffix = canonicalText.slice(
      afterStart,
      afterStart + expectedSuffix.length,
    );
    const len = Math.min(actualSuffix.length, expectedSuffix.length);
    for (let i = 0; i < len; i += 1) {
      if (actualSuffix[i] === expectedSuffix[i]) {
        score += 1;
      } else {
        break;
      }
    }
  }

  return score;
}

function resolveCanonicalStart(
  canonicalText: string,
  exact: string,
  anchor?: ArticleHighlightAnchorDto | null,
): number {
  if (
    anchor &&
    anchor.startOffset >= 0 &&
    anchor.endOffset > anchor.startOffset &&
    anchor.endOffset <= canonicalText.length &&
    canonicalText.slice(anchor.startOffset, anchor.endOffset) === exact
  ) {
    return anchor.startOffset;
  }

  const firstIdx = canonicalText.indexOf(exact);
  if (firstIdx === -1) return -1;
  if (!anchor) return firstIdx;

  let bestIdx = firstIdx;
  let bestScore = scoreAnchorCandidate(
    canonicalText,
    firstIdx,
    exact.length,
    anchor,
  );
  let bestDistance = Math.abs(firstIdx - anchor.startOffset);

  let searchFrom = firstIdx + 1;
  let count = 1;
  while (count < MAX_ANCHOR_CANDIDATES) {
    const idx = canonicalText.indexOf(exact, searchFrom);
    if (idx === -1) break;
    count += 1;

    const score = scoreAnchorCandidate(
      canonicalText,
      idx,
      exact.length,
      anchor,
    );
    const distance = Math.abs(idx - anchor.startOffset);
    if (score > bestScore || (score === bestScore && distance < bestDistance)) {
      bestIdx = idx;
      bestScore = score;
      bestDistance = distance;
    }
    searchFrom = idx + 1;
  }

  return bestIdx;
}

/** Resolves a highlight item to contiguous per-text-node runs within a canonical index. */
export function findHighlightMatch<
  TNode extends HighlightDomNode = HighlightDomNode,
>(
  index: CanonicalTextIndex,
  item: ArticleHighlightItem,
): HighlightMatchResult<TNode> | null {
  const exact = normalizeHighlightText(item.text);
  if (exact.length < 2 || !index.canonicalText) return null;

  const matchStart = resolveCanonicalStart(
    index.canonicalText,
    exact,
    item.anchor,
  );
  if (matchStart === -1) return null;
  const matchEnd = matchStart + exact.length;

  const runs: Array<HighlightTextRun<TNode>> = [];
  let current: HighlightTextRun<TNode> | null = null;

  for (let i = matchStart; i < matchEnd; i += 1) {
    const unit = index.units[i];
    if (!unit) {
      current = null;
      continue;
    }
    const node = unit.node as TNode;
    if (current && current.node === node) {
      current.endOffset = unit.rawEnd;
    } else {
      current = { node, startOffset: unit.rawStart, endOffset: unit.rawEnd };
      runs.push(current);
    }
  }

  return runs.length > 0 ? { matchStart, matchEnd, runs } : null;
}

/** Computes a W3C-style position + prefix/suffix anchor from DOM boundary points. */
export function computeHighlightAnchorFromDomPoints(
  root: HighlightDomNode,
  startNode: HighlightDomNode,
  startOffset: number,
  endNode: HighlightDomNode,
  endOffset: number,
): ArticleHighlightAnchorDto | null {
  const chars: string[] = [];
  let pendingBlockBreak = false;
  let endsWithSpace = false;
  let seenStart = false;
  let seenEnd = false;
  let minIdx = -1;
  let maxIdx = -1;

  const markSelected = (idx: number) => {
    if (!seenStart || seenEnd) return;
    if (minIdx === -1) minIdx = idx;
    maxIdx = idx;
  };

  const pushSpace = (selected: boolean) => {
    const idx = chars.length;
    chars.push(" ");
    endsWithSpace = true;
    if (selected) markSelected(idx);
  };

  const walk = (node: HighlightDomNode, isRoot: boolean) => {
    if (node.nodeType === 3) {
      const value = node.nodeValue ?? "";
      for (let rawIdx = 0; rawIdx < value.length; rawIdx += 1) {
        if (node === startNode && rawIdx === startOffset) seenStart = true;
        if (node === endNode && rawIdx === endOffset) seenEnd = true;

        const ch = value[rawIdx]!;
        if (ZERO_WIDTH_CHARS.has(ch)) continue;

        if (WHITESPACE_CHAR_REGEX.test(ch)) {
          if (chars.length > 0 && !pendingBlockBreak) {
            if (!endsWithSpace) {
              pushSpace(true);
            } else {
              markSelected(chars.length - 1);
            }
          }
          continue;
        }

        if (pendingBlockBreak) {
          if (chars.length > 0 && !endsWithSpace) {
            pushSpace(false);
          }
          pendingBlockBreak = false;
        }

        const idx = chars.length;
        chars.push(ch);
        endsWithSpace = false;
        markSelected(idx);
      }

      if (node === startNode && startOffset >= value.length) seenStart = true;
      if (node === endNode && endOffset >= value.length) seenEnd = true;
      return;
    }

    if (node.nodeType !== 1) return;
    if (!isRoot && shouldSkipElement(node)) {
      if (!seenStart && containsDomNode(node, startNode)) seenStart = true;
      if (!seenEnd && containsDomNode(node, endNode)) seenEnd = true;
      return;
    }

    const tag = getTagName(node);
    const isBlock = !isRoot && BLOCK_TAG_NAMES.has(tag);
    if (isBlock && chars.length > 0) {
      pendingBlockBreak = true;
    }

    if (node === startNode && startOffset === 0) seenStart = true;
    if (node === endNode && endOffset === 0) seenEnd = true;

    for (let i = 0; i < node.childNodes.length; i += 1) {
      const child = node.childNodes[i];
      if (child) walk(child, false);
      if (node === startNode && i + 1 === startOffset) seenStart = true;
      if (node === endNode && i + 1 === endOffset) seenEnd = true;
    }

    if (isBlock && chars.length > 0) {
      pendingBlockBreak = true;
    }
  };

  walk(root, true);

  while (chars.length > 0 && chars[chars.length - 1] === " ") {
    chars.pop();
  }

  if (minIdx === -1 || maxIdx === -1 || chars.length === 0) return null;

  let trimmedStart = minIdx;
  let trimmedEnd = Math.min(chars.length, maxIdx + 1);
  while (trimmedStart < trimmedEnd && chars[trimmedStart] === " ") {
    trimmedStart += 1;
  }
  while (trimmedEnd > trimmedStart && chars[trimmedEnd - 1] === " ") {
    trimmedEnd -= 1;
  }
  if (trimmedEnd <= trimmedStart) return null;

  const canonicalText = chars.join("");
  return {
    startOffset: trimmedStart,
    endOffset: trimmedEnd,
    prefix: canonicalText.slice(
      Math.max(0, trimmedStart - ANCHOR_CONTEXT_LENGTH),
      trimmedStart,
    ),
    suffix: canonicalText.slice(trimmedEnd, trimmedEnd + ANCHOR_CONTEXT_LENGTH),
  };
}
