export const ARTICLE_MAX_BODY_LENGTH = 60_000;
export const ARTICLE_PUBLISH_MIN_BODY_LENGTH = 20;
export const ARTICLE_MAX_IMAGES = 20;
export const ARTICLE_MAX_JSON_BYTES = 350 * 1024;
export const ARTICLE_MAX_JSON_NODES = 2_000;
export const ARTICLE_MAX_JSON_DEPTH = 12;
export const ARTICLE_MAX_ACTIVE_DRAFTS = 50;

export const ARTICLE_HIGHLIGHT_TOKENS = [
  "paper-yellow",
  "paper-tangerine",
  "paper-sage",
] as const;
export type ArticleHighlightToken = (typeof ARTICLE_HIGHLIGHT_TOKENS)[number];

export const ARTICLE_CALLOUT_VARIANTS = ["note", "tip", "warning"] as const;
export type ArticleCalloutVariant = (typeof ARTICLE_CALLOUT_VARIANTS)[number];

export const ARTICLE_ALLOWED_NODES = new Set<string>([
  "doc",
  "paragraph",
  "heading",
  "blockquote",
  "bulletList",
  "orderedList",
  "listItem",
  "codeBlock",
  "horizontalRule",
  "hardBreak",
  "image",
  "calloutBox",
  "articleEmbed",
  "articleAudio",
  "nakamaPaywall",
  "text",
]);

export const ARTICLE_ALLOWED_MARKS = new Set<string>([
  "bold",
  "italic",
  "strike",
  "code",
  "link",
  "highlight",
]);

export type ArticleMarkNode = {
  type: string;
  attrs?: Record<string, unknown>;
};

export type ArticleDocNode = {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: ArticleMarkNode[];
  content?: ArticleDocNode[];
};

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{6,20}$/;
const VIMEO_ID_REGEX = /^\d{4,15}$/;
const SPOTIFY_PATH_REGEX =
  /^\/(?:embed\/)?(track|episode|show|playlist|album)\/([A-Za-z0-9]{1,64})(?:\/)?$/;

const HIGHLIGHT_SET = new Set<string>(ARTICLE_HIGHLIGHT_TOKENS);
const CALLOUT_SET = new Set<string>(ARTICLE_CALLOUT_VARIANTS);

export function isManagedMediaUrl(
  rawUrl: string,
  allowedPublicOrigin?: string,
): boolean {
  const value = rawUrl.trim();
  if (!value) return false;
  if (value.startsWith("/api/media/") || value.startsWith("/uploads/")) {
    return !value.startsWith("//") && !value.includes("..");
  }
  if (!allowedPublicOrigin) return false;
  try {
    const parsed = new URL(value);
    const allowed = new URL(allowedPublicOrigin);
    return parsed.protocol === "https:" && parsed.origin === allowed.origin;
  } catch {
    return false;
  }
}

export function isSafeArticleImageUrl(
  rawUrl: string,
  opts?: { allowExternalHttps?: boolean; mediaPublicOrigin?: string },
): boolean {
  const value = rawUrl.trim();
  if (!value) return false;
  if (isManagedMediaUrl(value, opts?.mediaPublicOrigin)) return true;
  if (opts?.allowExternalHttps === false) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

const SAFE_AUDIO_PROXY_PATH_REGEX =
  /^\/api\/media\/audio\/[A-Za-z0-9_-]+\.(mp3|m4a|wav|ogg|webm)$/i;
const SAFE_R2_AUDIO_PATH_REGEX =
  /^\/audio\/[A-Za-z0-9_-]+\.(mp3|m4a|wav|ogg|webm)$/i;

export function isSafeArticleAudioUrl(
  rawUrl: string,
  opts?: {
    mediaPublicOrigin?: string;
    apiPublicOrigin?: string;
    allowLocalDevAudio?: boolean;
    allowExternalHttps?: boolean;
  },
): boolean {
  const value = rawUrl.trim();
  if (!value) return false;
  if (SAFE_AUDIO_PROXY_PATH_REGEX.test(value)) {
    return true;
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  if (parsed.search || parsed.hash) return false;

  const isProxyPath = SAFE_AUDIO_PROXY_PATH_REGEX.test(parsed.pathname);
  const isR2Path = SAFE_R2_AUDIO_PATH_REGEX.test(parsed.pathname);
  if (!isProxyPath && !isR2Path) return false;

  if (opts?.mediaPublicOrigin && isR2Path) {
    try {
      const allowed = new URL(opts.mediaPublicOrigin);
      if (parsed.protocol === "https:" && parsed.origin === allowed.origin) {
        return true;
      }
    } catch {
      // Ignore malformed origin config and continue checking fallbacks.
    }
  }

  if (opts?.apiPublicOrigin && isProxyPath) {
    try {
      const allowedApi = new URL(opts.apiPublicOrigin);
      if (parsed.origin === allowedApi.origin) {
        if (parsed.protocol === "https:") return true;
        if (opts.allowLocalDevAudio && parsed.protocol === "http:") return true;
      }
    } catch {
      // Ignore malformed origin config and continue checking fallbacks.
    }
  }

  const isLocalHost =
    parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (
    isProxyPath &&
    isLocalHost &&
    parsed.protocol === "http:" &&
    opts?.allowLocalDevAudio !== false
  ) {
    return true;
  }

  // Client views omit server origin env vars, so allow HTTPS managed paths by default.
  if (opts?.allowExternalHttps !== false && parsed.protocol === "https:") {
    return true;
  }

  return false;
}

export function isSafeArticleLinkUrl(rawUrl: string): boolean {
  const value = rawUrl.trim();
  if (!value) return false;
  if (value.startsWith("/")) {
    return !value.startsWith("//");
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "mailto:";
  } catch {
    return false;
  }
}

export function normalizeEmbedUrl(rawUrl: string): string | null {
  const value = rawUrl.trim();
  if (!value) return null;

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname;

  if (
    host === "youtube.com" ||
    host === "www.youtube.com" ||
    host === "m.youtube.com" ||
    host === "youtube-nocookie.com" ||
    host === "www.youtube-nocookie.com"
  ) {
    if (path === "/watch") {
      const id = parsed.searchParams.get("v")?.trim() ?? "";
      return YOUTUBE_ID_REGEX.test(id)
        ? `https://www.youtube-nocookie.com/embed/${id}`
        : null;
    }
    const embedMatch =
      /^\/(?:embed|shorts)\/([A-Za-z0-9_-]{6,20})(?:\/)?$/.exec(path);
    if (embedMatch?.[1]) {
      return `https://www.youtube-nocookie.com/embed/${embedMatch[1]}`;
    }
    return null;
  }

  if (host === "youtu.be") {
    const id = path.replace(/^\/+/, "").split("/")[0] ?? "";
    return YOUTUBE_ID_REGEX.test(id)
      ? `https://www.youtube-nocookie.com/embed/${id}`
      : null;
  }

  if (host === "vimeo.com" || host === "www.vimeo.com") {
    const id = path.replace(/^\/+/, "").split("/")[0] ?? "";
    return VIMEO_ID_REGEX.test(id)
      ? `https://player.vimeo.com/video/${id}`
      : null;
  }

  if (host === "player.vimeo.com") {
    const match = /^\/video\/(\d{4,15})(?:\/)?$/.exec(path);
    return match?.[1] ? `https://player.vimeo.com/video/${match[1]}` : null;
  }

  if (host === "open.spotify.com") {
    const match = SPOTIFY_PATH_REGEX.exec(path);
    return match?.[1] && match?.[2]
      ? `https://open.spotify.com/embed/${match[1]}/${match[2]}`
      : null;
  }

  if (host === "w.soundcloud.com") {
    if (path === "/player/" || path === "/player") {
      const target = parsed.searchParams.get("url")?.trim() ?? "";
      if (!target.startsWith("https://")) return null;
      return `https://w.soundcloud.com/player/?url=${encodeURIComponent(target)}`;
    }
    return null;
  }

  return null;
}

export function isAllowedEmbedUrl(rawUrl?: string | null): boolean {
  if (!rawUrl) return false;
  const value = rawUrl.trim();
  if (!value) return false;

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname;

  if (
    host === "youtube.com" ||
    host === "www.youtube.com" ||
    host === "youtube-nocookie.com" ||
    host === "www.youtube-nocookie.com"
  ) {
    return /^\/embed\/[A-Za-z0-9_-]{6,20}(?:\/)?$/.test(path);
  }
  if (host === "player.vimeo.com") {
    return /^\/video\/\d{4,15}(?:\/)?$/.test(path);
  }
  if (host === "open.spotify.com") {
    return /^\/embed\/(track|episode|show|playlist|album)\/[A-Za-z0-9]{1,64}(?:\/)?$/.test(
      path,
    );
  }
  if (host === "w.soundcloud.com") {
    const scUrl = parsed.searchParams.get("url")?.trim() ?? "";
    return (
      (path === "/player/" || path === "/player") &&
      scUrl.length > 0 &&
      !/^(?:javascript|vbscript|data):/i.test(scUrl)
    );
  }
  return false;
}

export type ValidateArticleBodyOptions = {
  allowExternalImageHttps?: boolean;
  allowExternalAudioHttps?: boolean;
  allowLocalDevAudio?: boolean;
  mediaPublicOrigin?: string;
  apiPublicOrigin?: string;
};

export type ValidateArticleBodyResult =
  | { ok: true; doc: ArticleDocNode; nodeCount: number }
  | { ok: false; message: string };

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

export function validateArticleBodyJson(
  raw: unknown,
  opts: ValidateArticleBodyOptions = {},
): ValidateArticleBodyResult {
  if (!isPlainRecord(raw) || raw.type !== "doc") {
    return { ok: false, message: "Format isi artikel tidak valid." };
  }

  let serializedLength = 0;
  try {
    serializedLength = JSON.stringify(raw).length;
  } catch {
    return { ok: false, message: "Format isi artikel tidak dapat dibaca." };
  }
  if (serializedLength > ARTICLE_MAX_JSON_BYTES) {
    return {
      ok: false,
      message: "Ukuran isi artikel melebihi batas maksimal 350 KB.",
    };
  }

  let nodeCount = 0;
  let paywallCount = 0;

  function visit(
    node: unknown,
    depth: number,
    parentType: string | null,
  ): string | null {
    if (depth > ARTICLE_MAX_JSON_DEPTH) {
      return "Struktur artikel terlalu dalam.";
    }
    if (!isPlainRecord(node) || typeof node.type !== "string") {
      return "Terdapat blok konten artikel yang tidak valid.";
    }
    nodeCount += 1;
    if (nodeCount > ARTICLE_MAX_JSON_NODES) {
      return `Artikel melebihi batas maksimal ${ARTICLE_MAX_JSON_NODES} blok.`;
    }

    const type = node.type;
    if (!ARTICLE_ALLOWED_NODES.has(type)) {
      return `Jenis blok '${type}' tidak didukung pada artikel.`;
    }
    if (type === "doc" && parentType !== null) {
      return "Dokumen bersarang tidak diperbolehkan.";
    }
    if (type === "nakamaPaywall") {
      if (parentType !== "doc") {
        return "Batas pratinjau Nakama harus diletakkan di tingkat utama dokumen.";
      }
      paywallCount += 1;
      if (paywallCount > 1) {
        return "Hanya satu batas pratinjau Nakama yang diperbolehkan per artikel.";
      }
    }

    const attrs = isPlainRecord(node.attrs) ? node.attrs : {};

    if (type === "heading") {
      const level = attrs.level;
      if (level !== 2 && level !== 3) {
        return "Subjudul artikel hanya mendukung tingkat H2 atau H3.";
      }
    }

    if (type === "calloutBox") {
      const variant = attrs.variant ?? "note";
      if (typeof variant !== "string" || !CALLOUT_SET.has(variant)) {
        return "Jenis kotak catatan tidak valid.";
      }
    }

    if (type === "image") {
      const src = typeof attrs.src === "string" ? attrs.src.trim() : "";
      if (
        !isSafeArticleImageUrl(src, {
          allowExternalHttps: opts.allowExternalImageHttps ?? true,
          mediaPublicOrigin: opts.mediaPublicOrigin,
        })
      ) {
        return "Sumber gambar artikel tidak valid atau tidak diizinkan.";
      }
      if (
        attrs.alt !== undefined &&
        attrs.alt !== null &&
        (typeof attrs.alt !== "string" || attrs.alt.length > 300)
      ) {
        return "Teks alternatif gambar maksimal 300 karakter.";
      }
      if (
        attrs.caption !== undefined &&
        attrs.caption !== null &&
        (typeof attrs.caption !== "string" || attrs.caption.length > 300)
      ) {
        return "Keterangan gambar maksimal 300 karakter.";
      }
    }

    if (type === "articleAudio") {
      const src = typeof attrs.src === "string" ? attrs.src.trim() : "";
      if (
        !isSafeArticleAudioUrl(src, {
          mediaPublicOrigin: opts.mediaPublicOrigin,
          apiPublicOrigin: opts.apiPublicOrigin,
          allowLocalDevAudio: opts.allowLocalDevAudio,
          allowExternalHttps: opts.allowExternalAudioHttps,
        })
      ) {
        return "Sumber audio artikel tidak valid atau tidak diizinkan.";
      }
      if (
        attrs.title !== undefined &&
        attrs.title !== null &&
        (typeof attrs.title !== "string" || attrs.title.length > 180)
      ) {
        return "Judul audio maksimal 180 karakter.";
      }
      if (
        attrs.durationSec !== undefined &&
        attrs.durationSec !== null &&
        (typeof attrs.durationSec !== "number" ||
          !Number.isFinite(attrs.durationSec) ||
          attrs.durationSec < 0 ||
          attrs.durationSec > 86_400)
      ) {
        return "Durasi audio tidak valid.";
      }
      if (
        attrs.isNarration !== undefined &&
        attrs.isNarration !== null &&
        typeof attrs.isNarration !== "boolean"
      ) {
        return "Pengaturan narasi audio tidak valid.";
      }
      if (
        attrs.allowDownload !== undefined &&
        attrs.allowDownload !== null &&
        typeof attrs.allowDownload !== "boolean"
      ) {
        return "Pengaturan unduh audio tidak valid.";
      }
    }

    if (type === "articleEmbed") {
      const src = typeof attrs.src === "string" ? attrs.src.trim() : "";
      if (!isAllowedEmbedUrl(src)) {
        return "Tautan embed harus berasal dari host video atau audio yang diizinkan.";
      }
      if (
        attrs.title !== undefined &&
        attrs.title !== null &&
        (typeof attrs.title !== "string" || attrs.title.length > 180)
      ) {
        return "Judul embed maksimal 180 karakter.";
      }
    }

    if (type === "text") {
      if (typeof node.text !== "string") {
        return "Node teks artikel tidak valid.";
      }
    }

    if (node.marks !== undefined) {
      if (!Array.isArray(node.marks)) {
        return "Format penanda teks artikel tidak valid.";
      }
      for (const mark of node.marks) {
        if (!isPlainRecord(mark) || typeof mark.type !== "string") {
          return "Penanda teks artikel tidak valid.";
        }
        if (!ARTICLE_ALLOWED_MARKS.has(mark.type)) {
          return `Penanda format '${mark.type}' tidak didukung pada artikel.`;
        }
        const mAttrs = isPlainRecord(mark.attrs) ? mark.attrs : {};
        if (mark.type === "link") {
          const href =
            typeof mAttrs.href === "string" ? mAttrs.href.trim() : "";
          if (!isSafeArticleLinkUrl(href)) {
            return "Tautan di dalam artikel menggunakan protokol yang tidak aman.";
          }
        }
        if (mark.type === "highlight") {
          const color =
            typeof mAttrs.color === "string" ? mAttrs.color.trim() : "";
          if (!HIGHLIGHT_SET.has(color)) {
            return "Warna sorotan tidak termasuk palet artikel yang diizinkan.";
          }
        }
      }
    }

    if (node.content !== undefined) {
      if (!Array.isArray(node.content)) {
        return "Daftar anak blok artikel tidak valid.";
      }
      for (const child of node.content) {
        const err = visit(child, depth + 1, type);
        if (err) return err;
      }
    }

    return null;
  }

  const error = visit(raw, 0, null);
  if (error) {
    return { ok: false, message: error };
  }
  return { ok: true, doc: raw as ArticleDocNode, nodeCount };
}

function getTopLevelChildren(
  doc: Record<string, unknown> | null | undefined,
  stopAtPaywall = false,
): ArticleDocNode[] {
  if (!doc || !Array.isArray(doc.content)) return [];
  const children = doc.content as ArticleDocNode[];
  if (!stopAtPaywall) return children;
  const paywallIndex = children.findIndex((n) => n?.type === "nakamaPaywall");
  return paywallIndex >= 0 ? children.slice(0, paywallIndex) : children;
}

function collectNodeInlineText(node: ArticleDocNode | undefined): string {
  if (!node || typeof node !== "object") return "";
  if (node.type === "hardBreak") return "\n";
  if (typeof node.text === "string") return node.text;
  if (!Array.isArray(node.content)) return "";
  return node.content.map((child) => collectNodeInlineText(child)).join("");
}

function collectBlocksText(node: ArticleDocNode, out: string[]): void {
  if (!node || typeof node !== "object") return;
  if (
    node.type === "nakamaPaywall" ||
    node.type === "horizontalRule" ||
    node.type === "image" ||
    node.type === "articleEmbed" ||
    node.type === "articleAudio"
  ) {
    return;
  }
  if (
    node.type === "paragraph" ||
    node.type === "heading" ||
    node.type === "codeBlock" ||
    node.type === "calloutBox"
  ) {
    const text = collectNodeInlineText(node).trim();
    if (text) out.push(text);
    return;
  }
  if (typeof node.text === "string") {
    const text = node.text.trim();
    if (text) out.push(text);
    return;
  }
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      collectBlocksText(child, out);
    }
  }
}

export function extractPlainTextFromArticleJson(
  doc: Record<string, unknown> | null | undefined,
  opts?: { stopAtPaywall?: boolean },
): string {
  const children = getTopLevelChildren(doc, Boolean(opts?.stopAtPaywall));
  const blocks: string[] = [];
  for (const child of children) {
    collectBlocksText(child, blocks);
  }
  return blocks.join("\n\n").trim();
}

function collectImages(
  node: ArticleDocNode,
  out: string[],
  seen: Set<string>,
): void {
  if (!node || typeof node !== "object") return;
  if (node.type === "image") {
    const src =
      typeof node.attrs?.src === "string" ? node.attrs.src.trim() : "";
    if (src && !seen.has(src)) {
      seen.add(src);
      out.push(src);
    }
    return;
  }
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      collectImages(child, out, seen);
    }
  }
}

export function extractFirstAudioFromArticleJson(
  doc: Record<string, unknown> | null | undefined,
  opts?: { stopAtPaywall?: boolean },
): {
  src: string;
  title: string;
  durationSec: number | null;
  isNarration?: boolean;
  allowDownload?: boolean;
} | null {
  const children = getTopLevelChildren(doc, Boolean(opts?.stopAtPaywall));
  const stack: ArticleDocNode[] = [...children];
  let fallback: {
    src: string;
    title: string;
    durationSec: number | null;
    isNarration?: boolean;
    allowDownload?: boolean;
  } | null = null;
  while (stack.length > 0) {
    const node = stack.shift();
    if (!node || typeof node !== "object") continue;
    if (node.type === "articleAudio") {
      const src =
        typeof node.attrs?.src === "string" ? node.attrs.src.trim() : "";
      if (src) {
        const title =
          typeof node.attrs?.title === "string" && node.attrs.title.trim()
            ? node.attrs.title.trim()
            : "Audio Artikel";
        const dur = Number(node.attrs?.durationSec);
        const entry = {
          src,
          title,
          durationSec: Number.isFinite(dur) && dur > 0 ? Math.round(dur) : null,
          isNarration:
            typeof node.attrs?.isNarration === "boolean"
              ? node.attrs.isNarration
              : undefined,
          allowDownload:
            typeof node.attrs?.allowDownload === "boolean"
              ? node.attrs.allowDownload
              : undefined,
        };
        if (entry.isNarration === true) {
          return entry;
        }
        if (!fallback) {
          fallback = entry;
        }
      }
    }
    if (Array.isArray(node.content)) {
      stack.push(...node.content);
    }
  }
  return fallback;
}

export function extractImageUrlsFromArticleJson(
  doc: Record<string, unknown> | null | undefined,
  opts?: { stopAtPaywall?: boolean },
): string[] {
  const children = getTopLevelChildren(doc, Boolean(opts?.stopAtPaywall));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const child of children) {
    collectImages(child, out, seen);
  }
  return out;
}

function clipText(raw: string, maxChars: number): string {
  const normalized = raw.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxChars) return normalized;
  const sliced = normalized.slice(0, maxChars - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  const boundary = lastSpace > maxChars * 0.6 ? lastSpace : sliced.length;
  return `${sliced.slice(0, boundary).trim()}…`;
}

export function extractLeadQuoteFromArticleJson(
  doc: Record<string, unknown> | null | undefined,
  opts?: { stopAtPaywall?: boolean },
): string | null {
  const children = getTopLevelChildren(doc, Boolean(opts?.stopAtPaywall));

  for (const child of children) {
    if (child.type === "blockquote") {
      const blocks: string[] = [];
      collectBlocksText(child, blocks);
      const quote = blocks.join(" ").trim();
      if (quote.length >= 12) {
        return clipText(quote, 180);
      }
    }
  }

  for (const child of children) {
    if (child.type === "paragraph") {
      const text = collectNodeInlineText(child).trim();
      if (text.length >= 12) {
        const sentenceMatch = /^(.+?[.!?])(?:\s|$)/.exec(text);
        const candidate = sentenceMatch?.[1] ?? text;
        return clipText(candidate, 180);
      }
    }
  }

  return null;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function estimateArticleReadingMinutes(
  wordCountOrText: number | string,
): number {
  const words =
    typeof wordCountOrText === "number"
      ? Math.max(0, wordCountOrText)
      : countWords(wordCountOrText);
  return Math.max(1, Math.round(words / 220));
}

export function truncateArticleDocForPaywall(
  doc: Record<string, unknown> | null | undefined,
): {
  doc: Record<string, unknown> | null;
  text: string;
  truncated: boolean;
} {
  if (!doc || !Array.isArray(doc.content)) {
    return { doc: null, text: "", truncated: true };
  }

  const children = doc.content as ArticleDocNode[];
  const paywallIndex = children.findIndex((n) => n?.type === "nakamaPaywall");

  if (paywallIndex >= 0) {
    const beforePaywall = children.slice(0, Math.min(paywallIndex, 4));
    if (beforePaywall.length === 0) {
      return { doc: null, text: "", truncated: true };
    }
    const previewDoc: Record<string, unknown> = {
      type: "doc",
      content: beforePaywall,
    };
    return {
      doc: previewDoc,
      text: extractPlainTextFromArticleJson(previewDoc),
      truncated: true,
    };
  }

  // Fail-closed: when the author has not placed an explicit nakamaPaywall
  // divider, withhold the full paid body and rely on the public excerpt only.
  return {
    doc: null,
    text: "",
    truncated: true,
  };
}

const GUEST_PREVIEW_MAX_PROSE_BLOCKS = 2;
const GUEST_PREVIEW_MAX_WORDS = 65;

const NON_PROSE_PREVIEW_NODES = new Set<string>([
  "image",
  "horizontalRule",
  "articleEmbed",
  "articleAudio",
  "nakamaPaywall",
]);

function getNodeWordCount(node: ArticleDocNode): number {
  return countWords(
    extractPlainTextFromArticleJson({ type: "doc", content: [node] }),
  );
}

function isSubstantiveContentNode(node: ArticleDocNode): boolean {
  if (
    node.type === "image" ||
    node.type === "articleEmbed" ||
    node.type === "articleAudio"
  ) {
    return true;
  }
  return getNodeWordCount(node) > 0;
}

function clipTextToWords(text: string, maxWords: number): string {
  const tokens = text.match(/\S+/g) ?? [];
  if (tokens.length <= maxWords) return text;
  const trimmed = tokens
    .slice(0, maxWords)
    .join(" ")
    .replace(/[,;:\s]+$/, "");
  return trimmed.endsWith("…") ? trimmed : `${trimmed}…`;
}

function clipNodeToWordBudget(
  node: ArticleDocNode,
  budget: { remaining: number; clipped: boolean },
): ArticleDocNode | null {
  if (node.type === "text" && typeof node.text === "string") {
    const wordMatches = [...node.text.matchAll(/\S+/g)];
    if (wordMatches.length === 0) {
      return budget.remaining > 0 ? { ...node } : null;
    }
    if (budget.remaining <= 0) {
      budget.clipped = true;
      return null;
    }
    if (wordMatches.length <= budget.remaining) {
      budget.remaining -= wordMatches.length;
      return { ...node };
    }
    const cutoff = wordMatches[budget.remaining - 1]!;
    const endIdx = (cutoff.index ?? 0) + cutoff[0].length;
    const sliced = node.text.slice(0, endIdx).replace(/[,;:\s]+$/, "");
    budget.remaining = 0;
    budget.clipped = true;
    return {
      ...node,
      text: sliced.endsWith("…") ? sliced : `${sliced}…`,
    };
  }

  if (node.type === "hardBreak") {
    return budget.remaining > 0 ? { ...node } : null;
  }

  if (!Array.isArray(node.content)) {
    return { ...node };
  }

  const nextChildren: ArticleDocNode[] = [];
  for (const child of node.content) {
    if (budget.remaining <= 0) {
      if (getNodeWordCount(child) > 0) {
        budget.clipped = true;
      }
      break;
    }
    const clippedChild = clipNodeToWordBudget(child, budget);
    if (clippedChild) nextChildren.push(clippedChild);
  }

  while (
    nextChildren.length > 0 &&
    nextChildren[nextChildren.length - 1]?.type === "hardBreak"
  ) {
    nextChildren.pop();
  }

  if (nextChildren.length === 0) return null;
  return { ...node, content: nextChildren };
}

/**
 * Limits free articles to a concise opening hook for unauthenticated guests.
 * Leading cover images, headings, and empty paragraphs do not consume the prose
 * allowance so guests always see actual opening text before the signup prompt.
 */
export function truncateArticleDocForGuest(
  doc: Record<string, unknown> | null | undefined,
  bodyText: string,
): {
  doc: Record<string, unknown> | null;
  text: string;
  truncated: boolean;
} {
  if (doc && Array.isArray(doc.content)) {
    const children = doc.content as ArticleDocNode[];
    const totalWords = countWords(
      bodyText || extractPlainTextFromArticleJson(doc),
    );
    const proseCount = children.filter(
      (node) =>
        !NON_PROSE_PREVIEW_NODES.has(node.type) &&
        node.type !== "heading" &&
        getNodeWordCount(node) > 0,
    ).length;

    if (
      proseCount <= GUEST_PREVIEW_MAX_PROSE_BLOCKS &&
      totalWords <= GUEST_PREVIEW_MAX_WORDS
    ) {
      return {
        doc,
        text: bodyText,
        truncated: false,
      };
    }

    const previewBlocks: ArticleDocNode[] = [];
    let leadingImageKept = false;
    let proseBlocksKept = 0;
    let wordsUsed = 0;
    let wasClipped = false;
    let lastIndex = -1;

    for (let i = 0; i < children.length; i += 1) {
      const node = children[i]!;
      if (node.type === "nakamaPaywall") continue;

      if (NON_PROSE_PREVIEW_NODES.has(node.type)) {
        if (
          proseBlocksKept === 0 &&
          node.type === "image" &&
          !leadingImageKept
        ) {
          previewBlocks.push(node);
          leadingImageKept = true;
          lastIndex = i;
        }
        continue;
      }

      const blockWords = getNodeWordCount(node);
      if (blockWords === 0) continue;

      if (node.type === "heading") {
        if (proseBlocksKept === 0) {
          previewBlocks.push(node);
          lastIndex = i;
          continue;
        }
        break;
      }

      if (proseBlocksKept === 0 && blockWords > GUEST_PREVIEW_MAX_WORDS) {
        const singleBlockCap = Math.min(
          GUEST_PREVIEW_MAX_WORDS,
          Math.max(25, Math.floor(totalWords * 0.45)),
        );
        const budget = { remaining: singleBlockCap, clipped: false };
        const clipped = clipNodeToWordBudget(node, budget);
        if (clipped) {
          previewBlocks.push(clipped);
          proseBlocksKept += 1;
          wordsUsed += getNodeWordCount(clipped);
          wasClipped = budget.clipped;
          lastIndex = i;
        }
        break;
      }

      if (
        proseBlocksKept >= GUEST_PREVIEW_MAX_PROSE_BLOCKS ||
        (proseBlocksKept > 0 &&
          wordsUsed + blockWords > GUEST_PREVIEW_MAX_WORDS)
      ) {
        break;
      }

      previewBlocks.push(node);
      proseBlocksKept += 1;
      wordsUsed += blockWords;
      lastIndex = i;
    }

    const hasOmittedContent = children
      .slice(lastIndex + 1)
      .some((node) => isSubstantiveContentNode(node));

    const previewDoc: Record<string, unknown> = {
      type: "doc",
      content: previewBlocks,
    };
    return {
      doc: previewDoc,
      text: extractPlainTextFromArticleJson(previewDoc),
      truncated: wasClipped || hasOmittedContent,
    };
  }

  const paragraphs = bodyText
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const totalWords = countWords(bodyText);
  if (
    paragraphs.length <= GUEST_PREVIEW_MAX_PROSE_BLOCKS &&
    totalWords <= GUEST_PREVIEW_MAX_WORDS
  ) {
    return {
      doc: doc ?? null,
      text: bodyText,
      truncated: false,
    };
  }

  const kept: string[] = [];
  let wordsUsed = 0;
  let wasClipped = false;

  for (let i = 0; i < paragraphs.length; i += 1) {
    const para = paragraphs[i]!;
    const blockWords = countWords(para);
    if (i === 0 && blockWords > GUEST_PREVIEW_MAX_WORDS) {
      const singleBlockCap = Math.min(
        GUEST_PREVIEW_MAX_WORDS,
        Math.max(25, Math.floor(totalWords * 0.45)),
      );
      kept.push(clipTextToWords(para, singleBlockCap));
      wasClipped = true;
      break;
    }
    if (
      kept.length >= GUEST_PREVIEW_MAX_PROSE_BLOCKS ||
      (kept.length > 0 && wordsUsed + blockWords > GUEST_PREVIEW_MAX_WORDS)
    ) {
      break;
    }
    kept.push(para);
    wordsUsed += blockWords;
  }

  return {
    doc: null,
    text: kept.join("\n\n"),
    truncated: wasClipped || kept.length < paragraphs.length,
  };
}
