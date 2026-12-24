import { Fragment, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Download,
  Headphones,
  Info,
  Lightbulb,
} from "lucide-react";
import {
  ARTICLE_CALLOUT_VARIANTS,
  ARTICLE_HIGHLIGHT_TOKENS,
  isAllowedEmbedUrl,
  isSafeArticleAudioUrl,
  isSafeArticleImageUrl,
  isSafeArticleLinkUrl,
  type ArticleCalloutVariant,
  type ArticleDocNode,
  type ArticleMarkNode,
} from "@starter/shared/article-content";
import { ImageLightbox } from "@/components/ui/image-lightbox";

const HIGHLIGHT_TOKEN_SET = new Set<string>(ARTICLE_HIGHLIGHT_TOKENS);
const CALLOUT_VARIANT_SET = new Set<string>(ARTICLE_CALLOUT_VARIANTS);

type LightboxState = {
  url: string;
  alt: string;
  caption?: string | null;
};

type ArticleBodyRendererProps = {
  bodyJson?: Record<string, unknown> | null;
  bodyText?: string | null;
  skipCoverUrl?: string | null;
  hiddenFingerprint?: string;
  className?: string;
};

const CALLOUT_META: Record<
  ArticleCalloutVariant,
  {
    label: string;
    containerClass: string;
    iconClass: string;
    Icon: typeof Info;
  }
> = {
  note: {
    label: "Catatan",
    containerClass:
      "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-foreground",
    iconClass: "text-[var(--color-water)]",
    Icon: Info,
  },
  tip: {
    label: "Kiat",
    containerClass:
      "border-[var(--color-green)]/35 bg-[var(--color-green-soft)]/55 text-foreground",
    iconClass: "text-[var(--color-green)]",
    Icon: Lightbulb,
  },
  warning: {
    label: "Perhatian",
    containerClass:
      "border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)]/55 text-foreground",
    iconClass: "text-[var(--color-accent-text)]",
    Icon: AlertTriangle,
  },
};

function renderMarks(
  text: string,
  marks: ArticleMarkNode[] | undefined,
  keyPrefix: string,
): ReactNode {
  if (!marks || marks.length === 0) return text;

  let content: ReactNode = text;
  for (let i = 0; i < marks.length; i += 1) {
    const mark = marks[i];
    if (!mark || typeof mark.type !== "string") continue;
    const markKey = `${keyPrefix}-m${i}`;

    switch (mark.type) {
      case "code":
        content = <code key={markKey}>{content}</code>;
        break;
      case "bold":
        content = <strong key={markKey}>{content}</strong>;
        break;
      case "italic":
        content = <em key={markKey}>{content}</em>;
        break;
      case "strike":
        content = <s key={markKey}>{content}</s>;
        break;
      case "highlight": {
        const token =
          typeof mark.attrs?.color === "string" ? mark.attrs.color.trim() : "";
        if (HIGHLIGHT_TOKEN_SET.has(token)) {
          content = (
            <mark key={markKey} data-highlight={token}>
              {content}
            </mark>
          );
        }
        break;
      }
      case "link": {
        const href =
          typeof mark.attrs?.href === "string" ? mark.attrs.href.trim() : "";
        if (isSafeArticleLinkUrl(href)) {
          const isExternal = href.startsWith("https://");
          content = (
            <a
              key={markKey}
              href={href}
              target={isExternal ? "_blank" : undefined}
              rel={isExternal ? "noopener noreferrer ugc" : "ugc"}
            >
              {content}
            </a>
          );
        }
        break;
      }
      default:
        break;
    }
  }
  return content;
}

function getEmbedHeightClass(src: string): string {
  try {
    const host = new URL(src).hostname.toLowerCase();
    if (host === "open.spotify.com") {
      return src.includes("/track/") || src.includes("/episode/")
        ? "h-[152px]"
        : "h-[352px]";
    }
    if (host === "w.soundcloud.com") {
      return "h-[166px]";
    }
  } catch {
    // Fall through to 16:9 default.
  }
  return "aspect-video";
}

export function ArticleBodyRenderer({
  bodyJson,
  bodyText,
  skipCoverUrl,
  hiddenFingerprint = "",
  className = "",
}: ArticleBodyRendererProps) {
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const fingerprintNode = hiddenFingerprint ? (
    <span aria-hidden="true" data-drm-fp="true" className="select-text">
      {hiddenFingerprint}
    </span>
  ) : null;

  const normalizedSkipCover = skipCoverUrl?.trim() || null;
  let skippedFirstCover = false;

  const renderNode = (node: ArticleDocNode, key: string): ReactNode => {
    if (!node || typeof node.type !== "string") return null;

    const children = Array.isArray(node.content)
      ? node.content.map((child, idx) => renderNode(child, `${key}-${idx}`))
      : null;

    switch (node.type) {
      case "doc":
        return <Fragment key={key}>{children}</Fragment>;

      case "text":
        return (
          <Fragment key={key}>
            {renderMarks(node.text ?? "", node.marks, key)}
          </Fragment>
        );

      case "hardBreak":
        return <br key={key} />;

      case "paragraph": {
        const hasChild = Array.isArray(node.content) && node.content.length > 0;
        if (!hasChild) {
          return (
            <p key={key} className="min-h-[1em]" aria-hidden="true">
              {"\u00A0"}
            </p>
          );
        }
        return (
          <p key={key}>
            {children}
            {fingerprintNode}
          </p>
        );
      }

      case "heading": {
        const level = Number(node.attrs?.level);
        if (level === 2) return <h2 key={key}>{children}</h2>;
        return <h3 key={key}>{children}</h3>;
      }

      case "blockquote":
        return (
          <blockquote key={key}>
            {children}
            {fingerprintNode}
          </blockquote>
        );

      case "bulletList":
        return <ul key={key}>{children}</ul>;

      case "orderedList":
        return <ol key={key}>{children}</ol>;

      case "listItem":
        return <li key={key}>{children}</li>;

      case "codeBlock": {
        const codeText = Array.isArray(node.content)
          ? node.content
              .map((c) => (typeof c.text === "string" ? c.text : ""))
              .join("")
          : "";
        return (
          <pre key={key}>
            <code>{codeText}</code>
          </pre>
        );
      }

      case "horizontalRule":
        return <hr key={key} />;

      case "image": {
        const src =
          typeof node.attrs?.src === "string" ? node.attrs.src.trim() : "";
        if (!src || !isSafeArticleImageUrl(src)) return null;

        if (!skippedFirstCover && normalizedSkipCover) {
          skippedFirstCover = true;
          if (src === normalizedSkipCover) {
            return null;
          }
        }

        const caption =
          typeof node.attrs?.caption === "string" && node.attrs.caption.trim()
            ? node.attrs.caption.trim()
            : null;
        const alt =
          typeof node.attrs?.alt === "string" && node.attrs.alt.trim()
            ? node.attrs.alt.trim()
            : (caption ?? "Ilustrasi artikel");
        const width =
          typeof node.attrs?.width === "number" && node.attrs.width > 0
            ? node.attrs.width
            : undefined;
        const height =
          typeof node.attrs?.height === "number" && node.attrs.height > 0
            ? node.attrs.height
            : undefined;

        return (
          <figure key={key} className="my-7 space-y-2">
            <button
              type="button"
              onClick={() => setLightbox({ url: src, alt, caption })}
              aria-label={`Perbesar gambar: ${alt}`}
              className="block w-full overflow-hidden rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-3)]/40 cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <img
                src={src}
                alt={alt}
                width={width}
                height={height}
                loading="lazy"
                decoding="async"
                className="w-full h-auto max-h-[620px] object-contain border-0 rounded-none"
              />
            </button>
            {caption && (
              <figcaption className="text-center font-sans text-xs leading-relaxed text-muted-foreground px-2">
                {caption}
              </figcaption>
            )}
          </figure>
        );
      }

      case "calloutBox": {
        const rawVariant =
          typeof node.attrs?.variant === "string" ? node.attrs.variant : "note";
        const variant: ArticleCalloutVariant = CALLOUT_VARIANT_SET.has(
          rawVariant,
        )
          ? (rawVariant as ArticleCalloutVariant)
          : "note";
        const meta = CALLOUT_META[variant];
        const IconComponent = meta.Icon;

        return (
          <aside
            key={key}
            aria-label={meta.label}
            className={`my-6 rounded-xl border px-4 py-3.5 font-sans text-sm leading-relaxed ${meta.containerClass}`}
          >
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold">
              <IconComponent
                className={`size-4 shrink-0 ${meta.iconClass}`}
                aria-hidden="true"
              />
              <span>{meta.label}</span>
            </div>
            <div className="[&>p:last-child]:mb-0">{children}</div>
          </aside>
        );
      }

      case "articleEmbed": {
        const src =
          typeof node.attrs?.src === "string" ? node.attrs.src.trim() : "";
        if (!isAllowedEmbedUrl(src)) return null;
        const captionTitle =
          typeof node.attrs?.title === "string" ? node.attrs.title.trim() : "";
        const title = captionTitle || "Media tersemat";
        const heightClass = getEmbedHeightClass(src);

        return (
          <figure
            key={key}
            className="my-7 overflow-hidden rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]"
          >
            <iframe
              src={src}
              title={title}
              loading="lazy"
              sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
              referrerPolicy="strict-origin-when-cross-origin"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className={`block w-full border-0 ${heightClass}`}
            />
            {captionTitle && (
              <figcaption className="border-t border-[var(--color-rule)] px-3.5 py-2 font-sans text-xs text-muted-foreground">
                {captionTitle}
              </figcaption>
            )}
          </figure>
        );
      }

      case "articleAudio": {
        const src =
          typeof node.attrs?.src === "string" ? node.attrs.src.trim() : "";
        if (!isSafeArticleAudioUrl(src)) return null;
        const title =
          typeof node.attrs?.title === "string" && node.attrs.title.trim()
            ? node.attrs.title.trim()
            : "Audio Artikel";
        const isNarration = Boolean(node.attrs?.isNarration);
        const allowDownload = Boolean(node.attrs?.allowDownload);
        return (
          <figure
            key={key}
            data-type="article-audio"
            data-narration={isNarration ? "true" : undefined}
            className="my-7 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 font-sans space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--color-accent-soft)] text-[var(--color-accent-text)]">
                  <Headphones className="size-4" aria-hidden="true" />
                </span>
                <figcaption className="min-w-0 truncate text-sm font-semibold text-foreground">
                  {title}
                </figcaption>
                {isNarration && (
                  <span className="shrink-0 rounded-full border border-[var(--color-accent)]/25 bg-[var(--color-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-accent-text)]">
                    Narasi
                  </span>
                )}
              </div>
              {allowDownload && (
                <a
                  href={src}
                  download
                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-xs font-medium text-foreground no-underline hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Unduh</span>
                </a>
              )}
            </div>
            <audio
              controls
              controlsList={allowDownload ? undefined : "nodownload"}
              preload="metadata"
              src={src}
              className="w-full h-10"
            />
          </figure>
        );
      }

      case "nakamaPaywall":
        // Rendered externally by ArticleReaderView when paywalled; omitted in full view.
        return null;

      default:
        return null;
    }
  };

  const doc =
    bodyJson &&
    typeof bodyJson === "object" &&
    (bodyJson as ArticleDocNode).type === "doc" &&
    Array.isArray((bodyJson as ArticleDocNode).content)
      ? (bodyJson as ArticleDocNode)
      : null;

  const fallbackParagraphs =
    !doc && bodyText
      ? bodyText
          .split(/\n\n+/)
          .map((p) => p.trim())
          .filter(Boolean)
      : [];

  return (
    <>
      <div className={`anza-article-prose ${className}`}>
        {doc ? (
          renderNode(doc, "doc")
        ) : (
          <>
            {fallbackParagraphs.map((paragraph, idx) => (
              <p key={idx} className="whitespace-pre-line">
                {paragraph}
                {fingerprintNode}
              </p>
            ))}
          </>
        )}
      </div>

      {lightbox && (
        <ImageLightbox
          url={lightbox.url}
          alt={lightbox.alt}
          caption={lightbox.caption}
          onClose={() => setLightbox(null)}
        />
      )}
    </>
  );
}
