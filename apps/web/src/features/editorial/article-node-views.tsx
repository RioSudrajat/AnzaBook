import { useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  NodeViewContent,
  NodeViewWrapper,
  type NodeViewProps,
} from "@tiptap/react";
import {
  AlertTriangle,
  Download,
  Headphones,
  Info,
  Lightbulb,
  Lock,
  Trash2,
  Video,
} from "lucide-react";
import {
  ARTICLE_CALLOUT_VARIANTS,
  isAllowedEmbedUrl,
  isSafeArticleAudioUrl,
  type ArticleCalloutVariant,
} from "@starter/shared/article-content";
import { focusOrInsertParagraphAfterNode } from "./extensions";

const CALLOUT_LABELS: Record<ArticleCalloutVariant, string> = {
  note: "Catatan",
  tip: "Kiat",
  warning: "Perhatian",
};

const CALLOUT_STYLES: Record<
  ArticleCalloutVariant,
  { container: string; icon: string; Icon: typeof Info }
> = {
  note: {
    container: "border-[var(--color-rule)] bg-[var(--color-paper-2)]",
    icon: "text-[var(--color-water)]",
    Icon: Info,
  },
  tip: {
    container: "border-[var(--color-green)]/35 bg-[var(--color-green-soft)]/55",
    icon: "text-[var(--color-green)]",
    Icon: Lightbulb,
  },
  warning: {
    container:
      "border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)]/55",
    icon: "text-[var(--color-accent-text)]",
    Icon: AlertTriangle,
  },
};

export function ArticleImageNodeView({
  editor,
  getPos,
  node,
  updateAttributes,
  deleteNode,
  selected,
}: NodeViewProps) {
  const src = typeof node.attrs.src === "string" ? node.attrs.src : "";
  const alt = typeof node.attrs.alt === "string" ? node.attrs.alt : "";
  const caption =
    typeof node.attrs.caption === "string" ? node.attrs.caption : "";

  const [isEditingAlt, setIsEditingAlt] = useState(false);

  const moveCursorBelow = () => {
    setIsEditingAlt(false);
    const pos = typeof getPos === "function" ? getPos() : undefined;
    if (typeof pos === "number") {
      focusOrInsertParagraphAfterNode(editor, pos, node.nodeSize);
    }
  };

  const handleMetaKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === "ArrowDown") {
      event.preventDefault();
      moveCursorBelow();
    } else if (event.key === "Escape") {
      event.preventDefault();
      setIsEditingAlt(false);
      editor.view.focus();
    }
  };

  return (
    <NodeViewWrapper as="figure" className="my-6">
      <div
        data-drag-handle
        className={`relative overflow-hidden rounded-xl transition-shadow ${
          selected
            ? "ring-2 ring-[var(--color-focus)] ring-offset-2 ring-offset-[var(--color-paper)]"
            : ""
        }`}
      >
        <img
          src={src}
          alt={alt || caption || "Gambar artikel"}
          className="block max-h-[540px] w-full object-contain rounded-xl border-0 m-0"
        />

        {selected && (
          <div
            contentEditable={false}
            className="absolute top-2.5 right-2.5 flex items-center gap-1.5"
          >
            <button
              type="button"
              aria-pressed={isEditingAlt}
              onClick={() => setIsEditingAlt((prev) => !prev)}
              title="Ubah teks alternatif gambar (opsional untuk aksesibilitas)"
              className={`inline-flex h-9 items-center rounded-lg border px-2.5 font-mono text-[11px] font-semibold shadow-sm cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                isEditingAlt || alt.trim()
                  ? "border-foreground bg-foreground text-background"
                  : "border-[var(--color-rule)] bg-[var(--color-paper-2)]/95 text-foreground hover:bg-muted"
              }`}
            >
              ALT
            </button>
            <button
              type="button"
              onClick={deleteNode}
              aria-label="Hapus gambar"
              className="inline-flex size-9 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)]/95 text-foreground shadow-sm hover:text-[var(--color-error)] cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {selected ? (
        <div contentEditable={false} className="mt-2 space-y-2 font-sans">
          <input
            type="text"
            value={caption}
            onChange={(e) => updateAttributes({ caption: e.target.value })}
            onKeyDown={handleMetaKeyDown}
            placeholder="Tambahkan keterangan gambar…"
            aria-label="Keterangan gambar"
            maxLength={300}
            className="block min-h-9 w-full rounded-lg border border-transparent bg-transparent px-2.5 text-center text-xs text-foreground placeholder:text-muted-foreground/75 hover:border-[var(--color-rule)] focus:border-[var(--color-rule)] focus:bg-[var(--color-paper-2)] focus:outline-none"
          />

          {isEditingAlt && (
            <div className="mx-auto max-w-md rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-2.5 space-y-1">
              <label className="block text-[11px] font-medium text-muted-foreground">
                Teks alternatif (otomatis memakai keterangan jika dikosongkan)
              </label>
              <input
                type="text"
                autoFocus
                value={alt}
                onChange={(e) => updateAttributes({ alt: e.target.value })}
                onKeyDown={handleMetaKeyDown}
                placeholder="Deskripsikan isi gambar untuk pembaca layar…"
                aria-label="Teks alternatif gambar"
                maxLength={240}
                className="min-h-9 w-full rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-xs text-foreground focus:border-[var(--color-focus)] focus:outline-none"
              />
            </div>
          )}
        </div>
      ) : (
        caption.trim() && (
          <figcaption
            contentEditable={false}
            className="mt-2 text-center font-sans text-xs leading-relaxed text-muted-foreground px-2"
          >
            {caption}
          </figcaption>
        )
      )}
    </NodeViewWrapper>
  );
}

export function ArticleAudioNodeView({
  node,
  updateAttributes,
  deleteNode,
  selected,
}: NodeViewProps) {
  const src = typeof node.attrs.src === "string" ? node.attrs.src.trim() : "";
  const title =
    typeof node.attrs.title === "string" ? node.attrs.title : "Audio Artikel";
  const isNarration = Boolean(node.attrs.isNarration);
  const allowDownload = Boolean(node.attrs.allowDownload);
  const safe = isSafeArticleAudioUrl(src);

  return (
    <NodeViewWrapper
      as="figure"
      data-type="article-audio"
      data-narration={isNarration ? "true" : undefined}
      contentEditable={false}
      className={`my-6 rounded-xl border bg-[var(--color-paper-2)] p-3.5 sm:p-4 font-sans space-y-2.5 ${
        selected
          ? "border-[var(--color-focus)] ring-2 ring-[var(--color-focus)]/25"
          : "border-[var(--color-rule)]"
      }`}
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--color-accent-soft)] text-[var(--color-accent-text)]">
            <Headphones className="size-4" aria-hidden="true" />
          </span>
          <input
            type="text"
            value={title}
            onChange={(e) => updateAttributes({ title: e.target.value })}
            placeholder="Judul audio artikel…"
            aria-label="Judul audio artikel"
            maxLength={180}
            className="min-h-9 min-w-0 flex-1 bg-transparent text-sm font-semibold text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          {isNarration && (
            <span className="shrink-0 rounded-full border border-[var(--color-accent)]/25 bg-[var(--color-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-accent-text)]">
              Narasi
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={deleteNode}
          aria-label="Hapus audio"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-[var(--color-error)] cursor-pointer"
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      </div>

      {safe ? (
        <div className="space-y-2">
          <audio
            controls
            controlsList={allowDownload ? undefined : "nodownload"}
            preload="metadata"
            src={src}
            className="w-full h-10"
          />
          {allowDownload && (
            <div className="flex justify-end">
              <a
                href={src}
                download
                className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-xs font-medium text-foreground no-underline hover:bg-muted"
              >
                <Download className="size-3.5" aria-hidden="true" />
                <span>Unduh audio</span>
              </a>
            </div>
          )}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Sumber berkas audio tidak tersedia.
        </p>
      )}
    </NodeViewWrapper>
  );
}

export function ArticleCalloutNodeView({
  node,
  updateAttributes,
  deleteNode,
}: NodeViewProps) {
  const rawVariant =
    typeof node.attrs.variant === "string" ? node.attrs.variant : "note";
  const variant: ArticleCalloutVariant = (
    ARTICLE_CALLOUT_VARIANTS as readonly string[]
  ).includes(rawVariant)
    ? (rawVariant as ArticleCalloutVariant)
    : "note";
  const style = CALLOUT_STYLES[variant];
  const IconComponent = style.Icon;

  return (
    <NodeViewWrapper
      as="aside"
      data-type="callout-box"
      data-variant={variant}
      className={`my-6 rounded-xl border px-4 py-3.5 font-sans ${style.container}`}
    >
      <div
        contentEditable={false}
        className="mb-2 flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <IconComponent
            className={`size-4 shrink-0 ${style.icon}`}
            aria-hidden="true"
          />
          <span>{CALLOUT_LABELS[variant]}</span>
        </div>

        <div className="flex items-center gap-1">
          {ARTICLE_CALLOUT_VARIANTS.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => updateAttributes({ variant: v })}
              aria-pressed={variant === v}
              className={`min-h-8 rounded-md px-2 text-[11px] font-medium transition-colors cursor-pointer ${
                variant === v
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-muted/80 hover:text-foreground"
              }`}
            >
              {CALLOUT_LABELS[v]}
            </button>
          ))}
          <button
            type="button"
            onClick={deleteNode}
            aria-label="Hapus kotak catatan"
            className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/80 hover:text-[var(--color-error)] cursor-pointer"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <NodeViewContent className="text-sm leading-relaxed text-foreground [&>p:last-child]:mb-0" />
    </NodeViewWrapper>
  );
}

export function ArticleEmbedNodeView({
  node,
  updateAttributes,
  deleteNode,
  selected,
}: NodeViewProps) {
  const src = typeof node.attrs.src === "string" ? node.attrs.src.trim() : "";
  const title =
    typeof node.attrs.title === "string" ? node.attrs.title : "Media tersemat";
  const trusted = isAllowedEmbedUrl(src);

  return (
    <NodeViewWrapper
      as="figure"
      data-type="article-embed"
      className={`my-6 overflow-hidden rounded-xl border bg-[var(--color-paper-2)] font-sans ${
        selected
          ? "border-[var(--color-focus)] ring-2 ring-[var(--color-focus)]/30"
          : "border-[var(--color-rule)]"
      }`}
    >
      <div
        contentEditable={false}
        className="flex items-center justify-between gap-2 border-b border-[var(--color-rule)] px-3.5 py-2 text-xs text-muted-foreground"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Video
            className="size-4 shrink-0 text-[var(--color-accent-text)]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={title}
            onChange={(e) => updateAttributes({ title: e.target.value })}
            placeholder="Judul media tersemat"
            aria-label="Judul media tersemat"
            maxLength={160}
            className="min-h-8 w-full min-w-[160px] bg-transparent text-xs font-medium text-foreground focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={deleteNode}
          aria-label="Hapus media tersemat"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-[var(--color-error)] cursor-pointer"
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
        </button>
      </div>

      {trusted ? (
        <div className="aspect-video w-full bg-[var(--color-paper-3)]/40">
          <iframe
            src={src}
            title={title || "Media tersemat"}
            loading="lazy"
            sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
            referrerPolicy="strict-origin-when-cross-origin"
            className="block size-full border-0 pointer-events-none"
          />
        </div>
      ) : (
        <div className="p-4 text-xs text-muted-foreground">
          Tautan media tidak didukung. Gunakan YouTube, Vimeo, Spotify, atau
          SoundCloud.
        </div>
      )}
    </NodeViewWrapper>
  );
}

export function ArticlePaywallNodeView({
  deleteNode,
  selected,
}: NodeViewProps) {
  return (
    <NodeViewWrapper
      as="div"
      data-type="nakama-paywall"
      contentEditable={false}
      className={`my-8 rounded-xl border border-dashed px-4 py-4 font-sans ${
        selected
          ? "border-[var(--color-focus)] bg-[var(--color-accent-soft)]/60"
          : "border-[var(--color-accent)]/50 bg-[var(--color-accent-soft)]/35"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--color-paper-2)] border border-[var(--color-rule)] text-[var(--color-accent-text)]">
            <Lock className="size-4" aria-hidden="true" />
          </span>
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-semibold text-foreground">
              Batas Pratinjau Gratis (Khusus Pelanggan Nakama)
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Paragraf di atas batas ini tampil sebagai pratinjau. Bagian di
              bawahnya hanya dapat dibaca pelanggan Nakama saat artikel
              diterbitkan berbayar.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={deleteNode}
          aria-label="Hapus batas pratinjau Nakama"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 text-xs font-medium text-muted-foreground hover:text-[var(--color-error)] cursor-pointer"
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
          <span>Hapus</span>
        </button>
      </div>
    </NodeViewWrapper>
  );
}
