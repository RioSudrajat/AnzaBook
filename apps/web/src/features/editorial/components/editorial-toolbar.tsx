import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  AlertTriangle,
  Bold,
  Code,
  Code2,
  Heading2,
  Heading3,
  Headphones,
  Highlighter,
  ImagePlus,
  Info,
  Italic,
  Lightbulb,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Lock,
  Minus,
  Plus,
  Quote,
  Redo2,
  Strikethrough,
  Undo2,
  Unlink,
  Video,
  X,
} from "lucide-react";
import {
  ARTICLE_MAX_IMAGES,
  extractImageUrlsFromArticleJson,
  isSafeArticleLinkUrl,
  normalizeEmbedUrl,
  type ArticleHighlightToken,
} from "@starter/shared/article-content";
import { useUploadMediaImage } from "@/features/social/hooks";
import {
  AudioInsertDialog,
  type AudioInsertResult,
} from "@/components/editor/audio-insert-dialog";
import { ApiError } from "@/lib/api/client";

type EditorialToolbarProps = {
  editor: Editor | null;
  canUsePaidTier: boolean;
  onImageUploaded?: (url: string) => void;
  onPaywallInserted?: () => void;
};

type ActivePopover = "highlight" | "link" | "insert" | "embed" | null;

const HIGHLIGHT_OPTIONS: ReadonlyArray<{
  token: ArticleHighlightToken;
  label: string;
  swatchVar: string;
}> = [
  {
    token: "paper-yellow",
    label: "Kuning Kertas",
    swatchVar: "var(--highlight-paper-yellow)",
  },
  {
    token: "paper-tangerine",
    label: "Tangerin Lembut",
    swatchVar: "var(--highlight-paper-tangerine)",
  },
  {
    token: "paper-sage",
    label: "Hijau Sage",
    swatchVar: "var(--highlight-paper-sage)",
  },
];

async function readImageDimensions(
  file: File,
): Promise<{ width?: number; height?: number }> {
  if (typeof window === "undefined") return {};
  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const dims = await new Promise<{ width?: number; height?: number }>(
        (resolve) => {
          const img = new window.Image();
          img.onload = () =>
            resolve({
              width: img.naturalWidth || undefined,
              height: img.naturalHeight || undefined,
            });
          img.onerror = () => resolve({});
          img.src = objectUrl;
        },
      );
      return dims;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return {};
  }
}

export function EditorialToolbar({
  editor,
  canUsePaidTier,
  onImageUploaded,
  onPaywallInserted,
}: EditorialToolbarProps) {
  const toolbarRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadMutation = useUploadMediaImage();

  const [activePopover, setActivePopover] = useState<ActivePopover>(null);
  const [isAudioDialogOpen, setIsAudioDialogOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const [embedUrl, setEmbedUrl] = useState("");
  const [embedTitle, setEmbedTitle] = useState("");
  const [embedError, setEmbedError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [focusedIndex, setFocusedIndex] = useState(0);

  const state = useEditorState({
    editor,
    selector: (ctx) => {
      const ed = ctx.editor;
      if (!ed) {
        return {
          canUndo: false,
          canRedo: false,
          h2: false,
          h3: false,
          bold: false,
          italic: false,
          strike: false,
          code: false,
          codeBlock: false,
          bulletList: false,
          orderedList: false,
          blockquote: false,
          link: false,
          linkHref: "",
          highlight: false,
          highlightToken: null as string | null,
          hasPaywall: false,
        };
      }
      let hasPaywall = false;
      ed.state.doc.descendants((node) => {
        if (node.type.name === "nakamaPaywall") {
          hasPaywall = true;
          return false;
        }
        return true;
      });
      return {
        canUndo: ed.can().undo(),
        canRedo: ed.can().redo(),
        h2: ed.isActive("heading", { level: 2 }),
        h3: ed.isActive("heading", { level: 3 }),
        bold: ed.isActive("bold"),
        italic: ed.isActive("italic"),
        strike: ed.isActive("strike"),
        code: ed.isActive("code"),
        codeBlock: ed.isActive("codeBlock"),
        bulletList: ed.isActive("bulletList"),
        orderedList: ed.isActive("orderedList"),
        blockquote: ed.isActive("blockquote"),
        link: ed.isActive("link"),
        linkHref: (ed.getAttributes("link").href as string | undefined) ?? "",
        highlight: ed.isActive("highlight"),
        highlightToken:
          (ed.getAttributes("highlight").color as string | undefined) ?? null,
        hasPaywall,
      };
    },
  });

  useEffect(() => {
    if (!activePopover) return;
    const onPointerDown = (event: MouseEvent) => {
      if (
        toolbarRef.current &&
        !toolbarRef.current.contains(event.target as Node)
      ) {
        setActivePopover(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setActivePopover(null);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [activePopover]);

  if (!editor || !state) return null;

  const handleToolbarKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const container = toolbarRef.current;
    if (!container) return;
    const buttons = Array.from(
      container.querySelectorAll<HTMLButtonElement>(
        'button[data-toolbar-item="true"]:not(:disabled)',
      ),
    );
    if (buttons.length === 0) return;

    const current = buttons.findIndex((b) => b === document.activeElement);
    if (current === -1) return;

    let nextIndex = -1;
    if (event.key === "ArrowRight") {
      nextIndex = (current + 1) % buttons.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (current - 1 + buttons.length) % buttons.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = buttons.length - 1;
    }

    if (nextIndex >= 0) {
      event.preventDefault();
      setFocusedIndex(nextIndex);
      buttons[nextIndex]?.focus();
    }
  };

  const openLinkPopover = () => {
    if (activePopover === "link") {
      setActivePopover(null);
      return;
    }
    setLinkUrl(state.linkHref || "https://");
    setLinkError(null);
    setActivePopover("link");
  };

  const handleApplyLink = (event: FormEvent) => {
    event.preventDefault();
    const cleaned = linkUrl.trim();
    if (!cleaned) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setActivePopover(null);
      setStatusMessage("Tautan dihapus.");
      return;
    }
    if (!isSafeArticleLinkUrl(cleaned)) {
      setLinkError("Gunakan tautan https://, mailto:, atau jalur internal /.");
      return;
    }
    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .setLink({ href: cleaned })
      .run();
    setActivePopover(null);
    setLinkError(null);
    setStatusMessage("Tautan ditambahkan.");
  };

  const handleUnsetLink = () => {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    setActivePopover(null);
    setStatusMessage("Tautan dihapus.");
  };

  const handleFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const existingImages = extractImageUrlsFromArticleJson(
      editor.getJSON() as Record<string, unknown>,
    );
    if (existingImages.length >= ARTICLE_MAX_IMAGES) {
      setStatusMessage(`Maksimal ${ARTICLE_MAX_IMAGES} gambar per artikel.`);
      return;
    }

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setStatusMessage("Gambar harus berformat JPG, PNG, atau WebP.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setStatusMessage("Ukuran gambar maksimal 5 MB.");
      return;
    }

    setStatusMessage("Mengunggah gambar…");
    try {
      const [uploaded, dims] = await Promise.all([
        uploadMutation.mutateAsync(file),
        readImageDimensions(file),
      ]);
      const inserted = editor
        .chain()
        .focus()
        .insertArticleImage({
          src: uploaded.url,
          alt: "",
          ...dims,
        })
        .run();
      if (!inserted) {
        setStatusMessage("Gambar gagal disisipkan ke editor. Coba lagi.");
        return;
      }
      onImageUploaded?.(uploaded.url);
      setStatusMessage("Gambar disisipkan. Lanjut mengetik di bawahnya.");
    } catch (err) {
      setStatusMessage(
        err instanceof ApiError
          ? err.message
          : "Gagal mengunggah gambar. Coba lagi.",
      );
    }
  };

  const handleAudioInsert = (audio: AudioInsertResult): boolean => {
    const inserted = editor
      .chain()
      .focus()
      .insertArticleAudio({
        src: audio.src,
        title: audio.title,
        durationSec: audio.durationSec,
        isNarration: audio.isNarration,
        allowDownload: audio.allowDownload,
      })
      .run();
    if (!inserted) {
      return false;
    }
    onImageUploaded?.(audio.src);
    setStatusMessage("Audio berhasil disisipkan ke artikel.");
    return true;
  };

  const handleInsertEmbed = (event: FormEvent) => {
    event.preventDefault();
    const normalized = normalizeEmbedUrl(embedUrl);
    if (!normalized) {
      setEmbedError(
        "URL tidak didukung. Gunakan tautan YouTube, Vimeo, Spotify, atau SoundCloud.",
      );
      return;
    }
    editor
      .chain()
      .focus()
      .insertArticleEmbed({
        src: normalized,
        title: embedTitle.trim() || "Media tersemat",
      })
      .run();
    setEmbedUrl("");
    setEmbedTitle("");
    setEmbedError(null);
    setActivePopover(null);
    setStatusMessage("Media berhasil disematkan.");
  };

  const tabIndexFor = (idx: number) => (idx === focusedIndex ? 0 : -1);

  const focusgroupAttrs = {
    focusgroup: "toolbar wrap",
  } as Record<string, string>;

  return (
    <div
      ref={toolbarRef}
      className="sticky top-14 z-30 border-b border-[var(--color-rule)] bg-[var(--color-paper)]/95 backdrop-blur-sm"
    >
      <div className="mx-auto max-w-4xl px-3 sm:px-6">
        <div
          role="toolbar"
          aria-label="Alat format artikel"
          onKeyDown={handleToolbarKeyDown}
          {...focusgroupAttrs}
          className="flex items-center gap-0.5 overflow-x-auto py-1.5"
        >
          <ToolbarButton
            label="Urungkan"
            disabled={!state.canUndo}
            tabIndex={tabIndexFor(0)}
            onClick={() => editor.chain().focus().undo().run()}
          >
            <Undo2 className="size-4" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Ulangi"
            disabled={!state.canRedo}
            tabIndex={tabIndexFor(1)}
            onClick={() => editor.chain().focus().redo().run()}
          >
            <Redo2 className="size-4" aria-hidden="true" />
          </ToolbarButton>

          <ToolbarDivider />

          <ToolbarButton
            label="Subjudul H2"
            pressed={state.h2}
            tabIndex={tabIndexFor(2)}
            onClick={() =>
              editor.chain().focus().toggleHeading({ level: 2 }).run()
            }
          >
            <Heading2 className="size-4" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Subjudul H3"
            pressed={state.h3}
            tabIndex={tabIndexFor(3)}
            onClick={() =>
              editor.chain().focus().toggleHeading({ level: 3 }).run()
            }
          >
            <Heading3 className="size-4" aria-hidden="true" />
          </ToolbarButton>

          <ToolbarDivider />

          <ToolbarButton
            label="Tebal"
            pressed={state.bold}
            tabIndex={tabIndexFor(4)}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold className="size-4" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Miring"
            pressed={state.italic}
            tabIndex={tabIndexFor(5)}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic className="size-4" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Coret"
            pressed={state.strike}
            tabIndex={tabIndexFor(6)}
            onClick={() => editor.chain().focus().toggleStrike().run()}
          >
            <Strikethrough className="size-4" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Kode Sebaris"
            pressed={state.code}
            tabIndex={tabIndexFor(7)}
            onClick={() => editor.chain().focus().toggleCode().run()}
          >
            <Code className="size-4" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Sorotan Teks"
            pressed={state.highlight}
            ariaExpanded={activePopover === "highlight"}
            tabIndex={tabIndexFor(8)}
            onClick={() =>
              setActivePopover((prev) =>
                prev === "highlight" ? null : "highlight",
              )
            }
          >
            <Highlighter className="size-4" aria-hidden="true" />
          </ToolbarButton>

          <ToolbarDivider />

          <ToolbarButton
            label="Daftar Butir"
            pressed={state.bulletList}
            tabIndex={tabIndexFor(9)}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            <List className="size-4" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Daftar Bernomor"
            pressed={state.orderedList}
            tabIndex={tabIndexFor(10)}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            <ListOrdered className="size-4" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Blok Kutipan"
            pressed={state.blockquote}
            tabIndex={tabIndexFor(11)}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
          >
            <Quote className="size-4" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Blok Kode"
            pressed={state.codeBlock}
            tabIndex={tabIndexFor(12)}
            onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          >
            <Code2 className="size-4" aria-hidden="true" />
          </ToolbarButton>

          <ToolbarDivider />

          <ToolbarButton
            label="Tautan"
            pressed={state.link}
            ariaExpanded={activePopover === "link"}
            tabIndex={tabIndexFor(13)}
            onClick={openLinkPopover}
          >
            <Link2 className="size-4" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Unggah Gambar"
            disabled={uploadMutation.isPending}
            tabIndex={tabIndexFor(14)}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploadMutation.isPending ? (
              <Loader2
                className="size-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : (
              <ImagePlus className="size-4" aria-hidden="true" />
            )}
          </ToolbarButton>
          <ToolbarButton
            label="Sisipkan Audio"
            ariaExpanded={isAudioDialogOpen}
            tabIndex={tabIndexFor(15)}
            onClick={() => {
              setActivePopover(null);
              setIsAudioDialogOpen(true);
            }}
          >
            <Headphones className="size-4" aria-hidden="true" />
          </ToolbarButton>

          <ToolbarDivider />

          <button
            type="button"
            data-toolbar-item="true"
            tabIndex={tabIndexFor(16)}
            aria-haspopup="menu"
            aria-expanded={
              activePopover === "insert" || activePopover === "embed"
            }
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              setActivePopover((prev) => (prev === "insert" ? null : "insert"))
            }
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span>Sisip</span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => void handleFileSelected(e)}
          className="hidden"
          aria-label="Pilih gambar untuk disisipkan"
        />

        {activePopover === "highlight" && (
          <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-2.5 shadow-sm">
            <span className="text-xs font-medium text-muted-foreground px-1">
              Warna sorotan:
            </span>
            {HIGHLIGHT_OPTIONS.map((opt) => (
              <button
                key={opt.token}
                type="button"
                aria-pressed={state.highlightToken === opt.token}
                onClick={() => {
                  editor
                    .chain()
                    .focus()
                    .toggleHighlight({ color: opt.token })
                    .run();
                  setActivePopover(null);
                }}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium cursor-pointer ${
                  state.highlightToken === opt.token
                    ? "border-foreground text-foreground"
                    : "border-[var(--color-rule)] text-foreground hover:bg-muted/60"
                }`}
              >
                <span
                  className="size-3.5 rounded-full border border-[var(--color-rule)]"
                  style={{ backgroundColor: opt.swatchVar }}
                  aria-hidden="true"
                />
                <span>{opt.label}</span>
              </button>
            ))}
            {state.highlight && (
              <button
                type="button"
                onClick={() => {
                  editor.chain().focus().unsetHighlight().run();
                  setActivePopover(null);
                }}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
              >
                <X className="size-3.5" aria-hidden="true" />
                <span>Hapus</span>
              </button>
            )}
          </div>
        )}

        {activePopover === "link" && (
          <form
            onSubmit={handleApplyLink}
            className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-2.5 shadow-sm"
          >
            <input
              autoFocus
              type="url"
              value={linkUrl}
              onChange={(e) => {
                setLinkUrl(e.target.value);
                setLinkError(null);
              }}
              placeholder="https://contoh.id/referensi"
              aria-label="Alamat tautan"
              className="min-h-10 flex-1 min-w-[200px] rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs text-foreground outline-none focus:border-[var(--color-focus)]"
            />
            <button
              type="submit"
              className="inline-flex min-h-10 items-center rounded-lg bg-foreground px-3.5 text-xs font-semibold text-background hover:opacity-90 cursor-pointer"
            >
              Simpan
            </button>
            {state.link && (
              <button
                type="button"
                onClick={handleUnsetLink}
                className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-[var(--color-rule)] px-3 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <Unlink className="size-3.5" aria-hidden="true" />
                <span>Lepas</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActivePopover(null)}
              aria-label="Tutup panel tautan"
              className="inline-flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
            {linkError && (
              <p role="alert" className="w-full text-xs text-destructive px-1">
                {linkError}
              </p>
            )}
          </form>
        )}

        {activePopover === "insert" && (
          <div
            role="menu"
            aria-label="Sisipkan blok konten"
            className="mb-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-2 shadow-sm"
          >
            <InsertMenuItem
              icon={<Info className="size-4 text-[var(--color-water)]" />}
              title="Kotak Catatan"
              description="Sorot informasi penting"
              onClick={() => {
                editor.chain().focus().insertArticleCallout("note").run();
                setActivePopover(null);
              }}
            />
            <InsertMenuItem
              icon={<Lightbulb className="size-4 text-[var(--color-green)]" />}
              title="Kotak Kiat"
              description="Saran praktis untuk pembaca"
              onClick={() => {
                editor.chain().focus().insertArticleCallout("tip").run();
                setActivePopover(null);
              }}
            />
            <InsertMenuItem
              icon={
                <AlertTriangle className="size-4 text-[var(--color-accent-text)]" />
              }
              title="Kotak Perhatian"
              description="Peringatan atau konteks khusus"
              onClick={() => {
                editor.chain().focus().insertArticleCallout("warning").run();
                setActivePopover(null);
              }}
            />
            <InsertMenuItem
              icon={<Minus className="size-4 text-muted-foreground" />}
              title="Garis Pemisah"
              description="Jeda antar bagian esai"
              onClick={() => {
                editor.chain().focus().setHorizontalRule().run();
                setActivePopover(null);
              }}
            />
            <InsertMenuItem
              icon={
                <Video className="size-4 text-[var(--color-accent-text)]" />
              }
              title="Sematkan Video / Audio"
              description="YouTube, Vimeo, Spotify, SoundCloud"
              onClick={() => {
                setEmbedError(null);
                setActivePopover("embed");
              }}
            />
            {canUsePaidTier && (
              <InsertMenuItem
                icon={
                  <Lock className="size-4 text-[var(--color-accent-text)]" />
                }
                title="Batas Pratinjau Nakama"
                description={
                  state.hasPaywall
                    ? "Sudah ada batas di artikel ini"
                    : "Pisahkan pratinjau gratis & isi berbayar"
                }
                disabled={state.hasPaywall}
                onClick={() => {
                  editor.chain().focus().insertArticlePaywall().run();
                  onPaywallInserted?.();
                  setActivePopover(null);
                  setStatusMessage("Batas pratinjau Nakama disisipkan.");
                }}
              />
            )}
          </div>
        )}

        {activePopover === "embed" && (
          <form
            onSubmit={handleInsertEmbed}
            className="mb-2 space-y-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-foreground">
                Sematkan Video atau Audio
              </p>
              <button
                type="button"
                onClick={() => setActivePopover(null)}
                aria-label="Tutup panel sematan"
                className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                autoFocus
                type="url"
                value={embedUrl}
                onChange={(e) => {
                  setEmbedUrl(e.target.value);
                  setEmbedError(null);
                }}
                placeholder="Tempel tautan YouTube, Vimeo, Spotify, atau SoundCloud"
                aria-label="Tautan media"
                className="min-h-10 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs text-foreground outline-none focus:border-[var(--color-focus)]"
              />
              <input
                type="text"
                value={embedTitle}
                onChange={(e) => setEmbedTitle(e.target.value)}
                placeholder="Judul media (opsional)"
                aria-label="Judul media"
                maxLength={160}
                className="min-h-10 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs text-foreground outline-none focus:border-[var(--color-focus)]"
              />
            </div>
            {embedError && (
              <p role="alert" className="text-xs text-destructive">
                {embedError}
              </p>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex min-h-10 items-center rounded-lg bg-[var(--color-accent)] px-4 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer"
              >
                Sematkan Media
              </button>
            </div>
          </form>
        )}

        <div
          role="status"
          aria-live="polite"
          className={
            statusMessage
              ? "pb-1.5 text-[11px] font-mono text-muted-foreground"
              : "sr-only"
          }
        >
          {statusMessage ?? ""}
        </div>
      </div>

      <AudioInsertDialog
        isOpen={isAudioDialogOpen}
        onClose={() => setIsAudioDialogOpen(false)}
        onInsert={handleAudioInsert}
        defaultTitle="Audio Artikel"
      />
    </div>
  );
}

function ToolbarDivider() {
  return (
    <span
      aria-hidden="true"
      className="mx-1 h-5 w-px shrink-0 bg-[var(--color-rule)]"
    />
  );
}

function ToolbarButton({
  label,
  pressed,
  disabled = false,
  ariaExpanded,
  tabIndex,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  ariaExpanded?: boolean;
  tabIndex: number;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-toolbar-item="true"
      tabIndex={tabIndex}
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      aria-expanded={ariaExpanded}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`inline-flex size-10 shrink-0 items-center justify-center rounded-lg transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-ring ${
        pressed
          ? "bg-foreground text-background"
          : "text-foreground/85 hover:bg-muted hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

function InsertMenuItem({
  icon,
  title,
  description,
  disabled = false,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className="flex min-h-11 items-start gap-2.5 rounded-lg px-3 py-2 text-left transition-colors hover:bg-muted/80 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
    >
      <span className="mt-0.5 shrink-0" aria-hidden="true">
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-semibold text-foreground">
          {title}
        </span>
        <span className="block text-[11px] text-muted-foreground">
          {description}
        </span>
      </span>
    </button>
  );
}
