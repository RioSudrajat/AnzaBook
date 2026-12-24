import {
  ARTICLE_HIGHLIGHT_TOKENS,
  isSafeArticleImageUrl,
  isSafeArticleLinkUrl,
} from "@starter/shared/article-content";
import { cleanPastedEditorialHtml } from "@/features/reader/editor/paste-sanitizer";

const ALLOWED_HIGHLIGHT_SET = new Set<string>(ARTICLE_HIGHLIGHT_TOKENS);
const FORBIDDEN_ARTICLE_TAGS =
  "script, style, svg, math, iframe, video, audio, object, embed, form, input, button, textarea, select, base, meta, link";

/**
 * Cleans HTML pasted from Google Docs, Word, or web pages before Tiptap parses it.
 * Wraps the base editorial sanitizer and adds article-specific restrictions:
 * strips data-URI images, embedded media tags, inline styles (color/alignment),
 * and unsafe links.
 */
export function cleanArticlePastedHtml(html: string): string {
  if (!html) return "";
  const baseCleaned = cleanPastedEditorialHtml(html);

  if (typeof globalThis.DOMParser === "function") {
    const parser = new globalThis.DOMParser();
    const doc = parser.parseFromString(baseCleaned, "text/html");

    for (const el of doc.querySelectorAll(FORBIDDEN_ARTICLE_TAGS)) {
      el.remove();
    }

    for (const img of Array.from(doc.body.querySelectorAll("img"))) {
      const src = img.getAttribute("src")?.trim() ?? "";
      if (
        !src ||
        src.toLowerCase().startsWith("data:") ||
        !isSafeArticleImageUrl(src)
      ) {
        img.remove();
      }
    }

    for (const el of Array.from(doc.body.querySelectorAll("*"))) {
      el.removeAttribute("style");
      el.removeAttribute("class");

      for (const attr of Array.from(el.attributes)) {
        if (attr.name.toLowerCase().startsWith("on")) {
          el.removeAttribute(attr.name);
        }
      }

      if (el.tagName === "A") {
        const href = el.getAttribute("href")?.trim() ?? "";
        if (!href || !isSafeArticleLinkUrl(href)) {
          el.removeAttribute("href");
        }
      }

      if (el.tagName === "MARK") {
        const token = el.getAttribute("data-highlight")?.trim() ?? "";
        if (!ALLOWED_HIGHLIGHT_SET.has(token)) {
          el.removeAttribute("data-highlight");
        }
      }
    }

    return doc.body.innerHTML;
  }

  // SSR/Node fallback
  return baseCleaned
    .replace(
      /<\s*(svg|math|iframe|video|audio|object|embed|form|script|style)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      "",
    )
    .replace(/<img\b[^>]*\bsrc\s*=\s*["']\s*data:[^"']*["'][^>]*\/?>/gi, "")
    .replace(/\s+(?:style|class)\s*=\s*(?:"[^"]*"|'[^']*')/gi, "");
}
