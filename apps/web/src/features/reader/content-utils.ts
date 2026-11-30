type TipTapJsonNode = {
  type?: string;
  text?: string;
  content?: TipTapJsonNode[];
};

const SKIPPED_TIPTAP_NODES = new Set([
  "chapterBreak",
  "pageBreak",
  "horizontalRule",
  "audioEmbed",
  "videoEmbed",
  "substackButton",
]);

const ALLOWED_EMBED_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "player.vimeo.com",
  "open.spotify.com",
  "w.soundcloud.com",
]);

function collectInlineText(node: TipTapJsonNode): string {
  if (typeof node.text === "string") {
    return node.text;
  }
  if (!Array.isArray(node.content)) {
    return "";
  }
  return node.content.map((child) => collectInlineText(child)).join("");
}

function collectTipTapBlocks(node: TipTapJsonNode, out: string[]): void {
  if (!node || typeof node !== "object") return;
  if (node.type && SKIPPED_TIPTAP_NODES.has(node.type)) return;

  if (
    node.type === "paragraph" ||
    node.type === "heading" ||
    node.type === "calloutBox"
  ) {
    const text = collectInlineText(node).trim();
    if (text) out.push(text);
    return;
  }

  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      collectTipTapBlocks(child, out);
    }
  }
}

type DomAttrLike = {
  name: string;
  value: string;
};

type DomElementLike = {
  textContent: string | null;
  attributes: ArrayLike<DomAttrLike>;
  remove(): void;
  removeAttribute(name: string): void;
  querySelectorAll(selectors: string): Iterable<DomElementLike>;
};

type DomDocumentLike = {
  body: DomElementLike & { innerHTML: string };
  querySelectorAll(selectors: string): Iterable<DomElementLike>;
};

type DomParserConstructorLike = new () => {
  parseFromString(str: string, type: string): DomDocumentLike;
};

function createDomParser(): InstanceType<DomParserConstructorLike> | null {
  const ctor = (
    globalThis as unknown as { DOMParser?: DomParserConstructorLike }
  ).DOMParser;
  return typeof ctor === "function" ? new ctor() : null;
}

export function extractParagraphsFromContent(text?: string | null): string[] {
  if (!text) return [];
  const trimmed = text.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as TipTapJsonNode;
      if (parsed && parsed.type === "doc" && Array.isArray(parsed.content)) {
        const blocks: string[] = [];
        collectTipTapBlocks(parsed, blocks);
        return blocks;
      }
    } catch {
      // Fall through to plain-text or HTML extraction for non-JSON strings.
    }
  }

  if (!trimmed.includes("<")) {
    return trimmed
      .split(/\n\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
  }

  const parser = createDomParser();
  if (parser) {
    const doc = parser.parseFromString(trimmed, "text/html");
    for (const el of doc.querySelectorAll(
      '[data-type="chapter-break"], [data-type="page-break"], .tiptap-chapter-break, .tiptap-page-break',
    )) {
      el.remove();
    }

    const paras: string[] = [];
    for (const el of doc.body.querySelectorAll(
      "p, h1, h2, h3, h4, blockquote, li",
    )) {
      const value = el.textContent?.trim();
      if (value) paras.push(value);
    }
    if (paras.length > 0) return paras;
    const fallback = doc.body.textContent?.trim();
    return fallback ? [fallback] : [];
  }

  return trimmed
    .replace(/<[^>]*>/g, "\n\n")
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

const DANGEROUS_URL_PATTERN =
  /^\s*(?:javascript|vbscript|data\s*:\s*text\/html)/i;

export function sanitizeReaderHtml(html: string): string {
  if (!html) return "";

  const parser = createDomParser();
  if (parser) {
    const doc = parser.parseFromString(html, "text/html");
    for (const el of doc.querySelectorAll(
      "script, style, iframe, object, embed, form, base, meta, link",
    )) {
      el.remove();
    }

    for (const el of doc.body.querySelectorAll("*")) {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const value = attr.value;
        if (name.startsWith("on")) {
          el.removeAttribute(attr.name);
          continue;
        }
        if (
          (name === "href" || name === "src" || name === "xlink:href") &&
          DANGEROUS_URL_PATTERN.test(value)
        ) {
          el.removeAttribute(attr.name);
        }
      }
    }

    return doc.body.innerHTML;
  }

  // SSR / Node fallback when DOMParser is unavailable
  return html
    .replace(
      /<\s*(script|style|iframe|object|embed|form|base|meta|link)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      "",
    )
    .replace(
      /<\s*(script|style|iframe|object|embed|form|base|meta|link)\b[^>]*\/?>/gi,
      "",
    )
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(
      /\s+(href|src)\s*=\s*(?:"\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"]*"|'\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^']*')/gi,
      "",
    );
}

export function isAllowedEmbedUrl(rawUrl?: string | null): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    return ALLOWED_EMBED_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}
