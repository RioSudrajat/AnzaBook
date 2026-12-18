const DANGEROUS_URL_REGEX =
  /^\s*(?:javascript|vbscript|data\s*:\s*text\/html)/i;
const MAX_PASTED_DATA_IMAGE_LENGTH = 128 * 1024;

const NEUTRAL_INK_COLORS = new Set([
  "black",
  "windowtext",
  "inherit",
  "initial",
  "unset",
  "currentcolor",
  "transparent",
  "#000",
  "#000000",
  "#111",
  "#111111",
  "#1f1f1f",
  "#222",
  "#222222",
  "#202124",
  "#333",
  "#333333",
]);

function isNeutralInkColor(rawColor: string): boolean {
  const normalized = rawColor.trim().toLowerCase().replace(/\s+/g, "");
  if (!normalized || NEUTRAL_INK_COLORS.has(normalized)) {
    return true;
  }

  const rgbMatch = /^rgba?\((\d+),(\d+),(\d+)(?:,([0-9.]+))?\)$/.exec(
    normalized,
  );
  if (!rgbMatch) {
    return false;
  }

  const r = Number(rgbMatch[1]);
  const g = Number(rgbMatch[2]);
  const b = Number(rgbMatch[3]);
  const a = rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1;
  if (a === 0) return true;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max <= 65 && max - min <= 15;
}

function isBoldFontWeight(rawValue: string): boolean {
  const normalized = rawValue.trim().toLowerCase();
  if (normalized === "bold" || normalized === "bolder") return true;
  const numeric = Number(normalized);
  return Number.isFinite(numeric) && numeric >= 600;
}

function isNormalFontWeight(rawValue: string): boolean {
  const normalized = rawValue.trim().toLowerCase();
  if (normalized === "normal" || normalized === "lighter") return true;
  const numeric = Number(normalized);
  return Number.isFinite(numeric) && numeric > 0 && numeric <= 500;
}

type SanitizedStyleResult = {
  cleanedStyle: string;
  isNormalWeightBoldTag: boolean;
};

function sanitizeInlineStyle(
  rawStyle: string,
  tagName: string,
): SanitizedStyleResult {
  const kept: string[] = [];
  let isNormalWeightBoldTag = false;

  for (const part of rawStyle.split(";")) {
    const colonIdx = part.indexOf(":");
    if (colonIdx <= 0) continue;
    const prop = part.slice(0, colonIdx).trim().toLowerCase();
    const val = part.slice(colonIdx + 1).trim();
    if (!val) continue;

    if (prop === "text-align") {
      const lower = val.toLowerCase();
      if (
        lower === "left" ||
        lower === "center" ||
        lower === "right" ||
        lower === "justify"
      ) {
        kept.push(`text-align: ${lower}`);
      }
      continue;
    }

    if (prop === "color") {
      if (!isNeutralInkColor(val)) {
        kept.push(`color: ${val}`);
      }
      continue;
    }

    if (prop === "font-weight") {
      if (tagName === "b" && isNormalFontWeight(val)) {
        isNormalWeightBoldTag = true;
      } else if (isBoldFontWeight(val)) {
        kept.push(`font-weight: ${val}`);
      }
      continue;
    }

    if (prop === "font-style") {
      const lower = val.toLowerCase();
      if (lower === "italic" || lower === "oblique") {
        kept.push(`font-style: ${lower}`);
      }
      continue;
    }

    if (prop === "text-decoration" || prop === "text-decoration-line") {
      const lower = val.toLowerCase();
      if (lower.includes("underline") || lower.includes("line-through")) {
        kept.push(`${prop}: ${lower}`);
      }
    }
  }

  return {
    cleanedStyle: kept.join("; "),
    isNormalWeightBoldTag,
  };
}

function isOversizedDataImage(src: string): boolean {
  const trimmed = src.trim();
  return (
    /^data:image\//i.test(trimmed) &&
    trimmed.length > MAX_PASTED_DATA_IMAGE_LENGTH
  );
}

type DomAttrLike = {
  name: string;
  value: string;
};

type DomNodeLike = {
  parentNode: DomNodeLike | null;
  firstChild: DomNodeLike | null;
  insertBefore(
    newChild: DomNodeLike,
    refChild: DomNodeLike | null,
  ): DomNodeLike;
  removeChild(child: DomNodeLike): DomNodeLike;
};

type DomElementLike = DomNodeLike & {
  tagName: string;
  attributes: ArrayLike<DomAttrLike>;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  remove(): void;
};

type DomDocumentLike = {
  body: DomElementLike & {
    innerHTML: string;
    querySelectorAll(selectors: string): Iterable<DomElementLike>;
  };
  querySelectorAll(selectors: string): Iterable<DomElementLike>;
};

function sanitizeViaDomParser(html: string): string | null {
  const ctor = (
    globalThis as unknown as {
      DOMParser?: new () => {
        parseFromString(str: string, type: string): DomDocumentLike;
      };
    }
  ).DOMParser;
  if (typeof ctor !== "function") return null;

  const doc = new ctor().parseFromString(html, "text/html");
  for (const el of doc.querySelectorAll(
    "script, style, meta, link, title, object, embed",
  )) {
    el.remove();
  }

  // Google Docs wraps pasted content in <b id="docs-internal-guid-..." style="font-weight:normal">.
  for (const b of Array.from(doc.body.querySelectorAll("b"))) {
    const id = b.getAttribute("id") ?? "";
    const style = b.getAttribute("style") ?? "";
    const { isNormalWeightBoldTag } = sanitizeInlineStyle(style, "b");
    if (id.startsWith("docs-internal-guid") || isNormalWeightBoldTag) {
      const parent = b.parentNode;
      if (parent) {
        while (b.firstChild) {
          parent.insertBefore(b.firstChild, b);
        }
        parent.removeChild(b);
      }
    }
  }

  for (const el of Array.from(doc.body.querySelectorAll("*"))) {
    const tag = el.tagName.toLowerCase();
    if (tag === "img") {
      const src = el.getAttribute("src") ?? "";
      if (DANGEROUS_URL_REGEX.test(src) || isOversizedDataImage(src)) {
        el.remove();
        continue;
      }
    }

    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (
        name.startsWith("on") ||
        name === "class" ||
        name === "dir" ||
        (name === "id" && attr.value.startsWith("docs-internal-guid"))
      ) {
        el.removeAttribute(attr.name);
        continue;
      }

      if (name === "style") {
        const { cleanedStyle } = sanitizeInlineStyle(attr.value, tag);
        if (cleanedStyle) {
          el.setAttribute("style", cleanedStyle);
        } else {
          el.removeAttribute("style");
        }
        continue;
      }

      if (
        (name === "href" || name === "src" || name === "xlink:href") &&
        DANGEROUS_URL_REGEX.test(attr.value)
      ) {
        el.removeAttribute(attr.name);
      }
    }
  }

  return doc.body.innerHTML;
}

function sanitizeAttributeFallback(html: string): string {
  let output = html
    .replace(/<\s*(script|style)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*(meta|link|script|style)\b[^>]*\/?>/gi, "")
    .replace(/<img\b[^>]*>/gi, (imgTag) => {
      const srcMatch = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(imgTag);
      const src = srcMatch ? (srcMatch[1] ?? srcMatch[2] ?? "") : "";
      if (DANGEROUS_URL_REGEX.test(src) || isOversizedDataImage(src)) {
        return "";
      }
      return imgTag;
    });

  // Unwrap Google Docs' fake non-bold <b> wrapper into a neutral <span>.
  output = output.replace(/<b(\b[^>]*)>/gi, (fullMatch, attrs: string) => {
    const idMatch = /\bid\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    const idVal = idMatch ? (idMatch[1] ?? idMatch[2] ?? "") : "";
    const styleMatch = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    const styleVal = styleMatch ? (styleMatch[1] ?? styleMatch[2] ?? "") : "";
    const { isNormalWeightBoldTag } = sanitizeInlineStyle(styleVal, "b");
    if (idVal.startsWith("docs-internal-guid") || isNormalWeightBoldTag) {
      return `<span${attrs}>`;
    }
    return fullMatch;
  });
  // Balance unmatched closing </b> if the opening wrapper became <span>.
  if (output.includes("<span") && !/<b\b/i.test(output)) {
    output = output.replace(/<\/b>/gi, "</span>");
  }

  output = output
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+(?:class|dir)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(
      /\s+id\s*=\s*(?:"docs-internal-guid[^"]*"|'docs-internal-guid[^']*')/gi,
      "",
    )
    .replace(
      /\s+(href|src)\s*=\s*(?:"\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"]*"|'\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^']*')/gi,
      "",
    )
    .replace(
      /<([a-z0-9]+)([^>]*?)\s+style\s*=\s*(?:"([^"]*)"|'([^']*)')([^>]*)>/gi,
      (
        _full,
        tag: string,
        before: string,
        dbl?: string,
        sgl?: string,
        after = "",
      ) => {
        const rawStyle = dbl ?? sgl ?? "";
        const { cleanedStyle } = sanitizeInlineStyle(
          rawStyle,
          tag.toLowerCase(),
        );
        const styleAttr = cleanedStyle ? ` style="${cleanedStyle}"` : "";
        return `<${tag}${before}${styleAttr}${after}>`;
      },
    );

  return output;
}

/**
 * Strips Google Docs/Word inline ink colors, background styles, font families,
 * non-bold wrapper tags, dangerous URLs, and oversized inline data images while
 * preserving semantic formatting (bold, italic, headings, lists, alignment).
 */
export function cleanPastedEditorialHtml(html: string): string {
  if (!html) return "";
  return sanitizeViaDomParser(html) ?? sanitizeAttributeFallback(html);
}
