import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  FileText,
  ImagePlus,
  Loader2,
  MapPin,
  Quote,
  Search,
  Smile,
  Trash2,
  X,
} from "lucide-react";
import type { CreatorPostDto } from "@starter/shared/types";
import {
  NOTE_MAX_IMAGES,
  NOTE_MAX_LENGTH,
} from "@starter/shared/validators/creator";
import { booksListQuery } from "@/features/books/queries";
import {
  useMySocialProfile,
  useUploadMediaImage,
} from "@/features/social/hooks";
import { spotsListQuery } from "@/features/spots/queries";
import { ApiError } from "@/lib/api/client";
import { isUsableAssetUrl } from "@/lib/media-url";
import {
  useCreateCreatorPost,
  useDeleteCreatorPost,
  useMyCreatorPosts,
  useUpdateCreatorPost,
} from "../hooks";

type ComposerView = "compose" | "drafts";
type ToolPanel = "book" | "spot" | "emoji" | null;

type AttachedBook = { id: string; title: string; author: string };
type AttachedSpot = { id: string; name: string; city: string };

const EMOJI_SET = [
  "📚",
  "📖",
  "🔖",
  "✍️",
  "☕",
  "🌙",
  "✨",
  "💡",
  "🤔",
  "😍",
  "😭",
  "😂",
  "🔥",
  "❤️",
  "👏",
  "🙏",
  "🌿",
  "🌧️",
  "🕯️",
  "🎧",
  "🗺️",
  "📝",
  "💭",
  "🫶",
];

type NoteComposerDialogProps = {
  onClose: () => void;
};

export function NoteComposerDialog({ onClose }: NoteComposerDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();

  const { data: profile } = useMySocialProfile();
  const createMutation = useCreateCreatorPost();
  const updateMutation = useUpdateCreatorPost();
  const deleteMutation = useDeleteCreatorPost();
  const uploadMutation = useUploadMediaImage();
  const draftsQuery = useMyCreatorPosts({
    status: "draft",
    postType: "note",
    limit: 30,
  });
  const drafts = draftsQuery.data ?? [];

  const [view, setView] = useState<ComposerView>("compose");
  const [toolPanel, setToolPanel] = useState<ToolPanel>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmDeleteDraftId, setConfirmDeleteDraftId] = useState<
    string | null
  >(null);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);

  const [bodyText, setBodyText] = useState("");
  const [topicTag, setTopicTag] = useState("");
  const [isEditingTopic, setIsEditingTopic] = useState(false);
  const [showQuote, setShowQuote] = useState(false);
  const [quoteText, setQuoteText] = useState("");
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [book, setBook] = useState<AttachedBook | null>(null);
  const [spot, setSpot] = useState<AttachedSpot | null>(null);
  const [hasSpoiler, setHasSpoiler] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    textareaRef.current?.focus();
  }, []);

  const trimmedLength = bodyText.trim().length;
  const remaining = NOTE_MAX_LENGTH - bodyText.length;
  const isOverLimit = remaining < 0;
  const isBusy =
    createMutation.isPending ||
    updateMutation.isPending ||
    uploadMutation.isPending ||
    uploadingCount > 0;
  const canSend = trimmedLength > 0 && !isOverLimit && !isBusy;
  const hasContent =
    trimmedLength > 0 ||
    Boolean(
      quoteText.trim() ||
      mediaUrls.length > 0 ||
      book ||
      spot ||
      topicTag.trim(),
    );

  const displayName = profile?.name || "Pembaca AnzaBook";
  const avatarUrl = profile?.image ?? null;

  const switchView = (next: ComposerView) => {
    setToolPanel(null);
    setConfirmDiscard(false);
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => unknown;
    };
    if (!reduceMotion && typeof doc.startViewTransition === "function") {
      doc.startViewTransition(() => {
        flushSync(() => setView(next));
      });
    } else {
      setView(next);
    }
  };

  const resetForm = () => {
    setEditingDraftId(null);
    setBodyText("");
    setTopicTag("");
    setIsEditingTopic(false);
    setShowQuote(false);
    setQuoteText("");
    setMediaUrls([]);
    setBook(null);
    setSpot(null);
    setHasSpoiler(false);
    setError(null);
  };

  const buildPayload = () => ({
    bodyText: bodyText.trim(),
    topicTag: topicTag.trim() || null,
    quoteText: showQuote ? quoteText.trim() || null : null,
    coverUrl: mediaUrls[0] ?? null,
    mediaUrls,
    quotedBookId: book?.id ?? null,
    spotId: spot?.id ?? null,
    hasSpoiler,
  });

  const persist = async (status: "draft" | "published") => {
    setError(null);
    if (!trimmedLength) {
      setError(
        status === "draft"
          ? "Tulis sesuatu dulu sebelum menyimpan draf."
          : "Catatan belum ada isinya.",
      );
      return false;
    }
    if (isOverLimit) {
      setError(`Catatan maksimal ${NOTE_MAX_LENGTH} karakter.`);
      return false;
    }
    try {
      if (editingDraftId) {
        await updateMutation.mutateAsync({
          id: editingDraftId,
          input: { ...buildPayload(), status },
        });
      } else {
        await createMutation.mutateAsync({
          postType: "note",
          accessTier: "free",
          status,
          ...buildPayload(),
        });
      }
      return true;
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Catatan gagal disimpan. Coba lagi sebentar.",
      );
      return false;
    }
  };

  const handleSend = async () => {
    if (!canSend) return;
    if (await persist("published")) onClose();
  };

  const handleSaveDraft = async () => {
    if (await persist("draft")) onClose();
  };

  const requestClose = () => {
    if (view === "drafts") {
      switchView("compose");
      return;
    }
    if (toolPanel) {
      setToolPanel(null);
      return;
    }
    if (hasContent && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };

  const loadDraft = (draft: CreatorPostDto) => {
    setEditingDraftId(draft.id);
    setBodyText(draft.bodyText);
    setTopicTag(draft.topicTag ?? "");
    setShowQuote(Boolean(draft.quoteText));
    setQuoteText(draft.quoteText ?? "");
    setMediaUrls(
      draft.mediaUrls?.length
        ? draft.mediaUrls
        : draft.coverUrl
          ? [draft.coverUrl]
          : [],
    );
    setBook(
      draft.quotedBook
        ? {
            id: draft.quotedBook.id,
            title: draft.quotedBook.title,
            author: draft.quotedBook.author,
          }
        : null,
    );
    setSpot(
      draft.spot
        ? { id: draft.spot.id, name: draft.spot.name, city: draft.spot.city }
        : null,
    );
    setHasSpoiler(draft.hasSpoiler);
    setError(null);
    switchView("compose");
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleDeleteDraft = async (id: string) => {
    try {
      await deleteMutation.mutateAsync(id);
      if (editingDraftId === id) resetForm();
    } catch {
      setError("Draf gagal dihapus. Coba lagi.");
    }
  };

  const handleImagePick = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;

    const remainingSlots = NOTE_MAX_IMAGES - mediaUrls.length;
    if (remainingSlots <= 0) {
      setError(`Maksimal ${NOTE_MAX_IMAGES} gambar per catatan.`);
      return;
    }

    const selected = files.slice(0, remainingSlots);
    for (const file of selected) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        setError("Gambar harus berformat JPG, PNG, atau WebP.");
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setError("Ukuran setiap gambar maksimal 5 MB.");
        return;
      }
    }

    setError(null);
    setUploadingCount(selected.length);
    try {
      const uploadedUrls: string[] = [];
      for (const file of selected) {
        const uploaded = await uploadMutation.mutateAsync(file);
        uploadedUrls.push(uploaded.url);
      }
      setMediaUrls((prev) =>
        [...prev, ...uploadedUrls].slice(0, NOTE_MAX_IMAGES),
      );
      if (files.length > remainingSlots) {
        setError(`Maksimal ${NOTE_MAX_IMAGES} gambar per catatan.`);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Gambar gagal diunggah.",
      );
    } finally {
      setUploadingCount(0);
    }
  };

  const insertEmoji = (emoji: string) => {
    const el = textareaRef.current;
    if (!el) {
      setBodyText((prev) => prev + emoji);
      return;
    }
    const start = el.selectionStart ?? bodyText.length;
    const end = el.selectionEnd ?? bodyText.length;
    const next = bodyText.slice(0, start) + emoji + bodyText.slice(end);
    setBodyText(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const caret = start + emoji.length;
      el.setSelectionRange(caret, caret);
    });
  };

  const handleTextareaKeyDown = (
    event: ReactKeyboardEvent<HTMLTextAreaElement>,
  ) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void handleSend();
    }
  };

  const toggleTool = (panel: Exclude<ToolPanel, null>) =>
    setToolPanel((current) => (current === panel ? null : panel));

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) requestClose();
      }}
      style={{ viewTransitionName: "note-composer" }}
      className="m-auto w-[min(94vw,38rem)] max-h-[92dvh] overflow-y-auto rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-2xl backdrop:bg-black/55"
    >
      <div className="relative">
        <section
          inert={view !== "compose"}
          aria-hidden={view !== "compose"}
          className={`transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none ${
            view === "compose"
              ? "relative translate-x-0 opacity-100"
              : "pointer-events-none absolute inset-x-0 top-0 -translate-x-6 opacity-0"
          }`}
        >
          <header className="grid grid-cols-[1fr_auto_1fr] items-center border-b border-[var(--color-rule)] px-4 py-3">
            <button
              type="button"
              onClick={requestClose}
              className="justify-self-start inline-flex min-h-11 items-center rounded-lg px-2 text-sm text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
            >
              Batal
            </button>
            <h2 id={titleId} className="text-sm font-semibold">
              {editingDraftId ? "Lanjutkan draf" : "Catatan baru"}
            </h2>
            <button
              type="button"
              onClick={() => switchView("drafts")}
              aria-label={`Buka draf (${drafts.length})`}
              title="Draf"
              className="relative justify-self-end inline-flex size-11 items-center justify-center rounded-full text-foreground hover:bg-muted/70 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
            >
              <FileText className="size-5" aria-hidden="true" />
              {drafts.length > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-4 rounded-full bg-[var(--color-accent)] px-1 text-[9px] font-bold leading-4 text-[var(--color-accent-ink)]">
                  {drafts.length}
                </span>
              )}
            </button>
          </header>

          <div className="flex gap-3 px-4 pt-4 sm:px-5">
            <div className="flex flex-col items-center">
              <ComposerAvatar name={displayName} imageUrl={avatarUrl} />
              <span
                className="mt-2 w-px flex-1 bg-[var(--color-rule)]"
                aria-hidden="true"
              />
            </div>

            <div className="min-w-0 flex-1 pb-2">
              <div className="flex flex-wrap items-center gap-1 text-sm">
                <span className="font-semibold">{displayName}</span>
                <ChevronRight
                  className="size-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
                {isEditingTopic ? (
                  <input
                    autoFocus
                    value={topicTag}
                    maxLength={64}
                    onChange={(e) => setTopicTag(e.target.value)}
                    onBlur={() => setIsEditingTopic(false)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        setIsEditingTopic(false);
                        textareaRef.current?.focus();
                      }
                    }}
                    aria-label="Topik catatan"
                    placeholder="Topik atau judul buku"
                    className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsEditingTopic(true)}
                    className={`rounded-md px-1 text-sm cursor-pointer hover:bg-muted/60 ${
                      topicTag ? "text-foreground" : "text-muted-foreground"
                    }`}
                  >
                    {topicTag || "Tambah topik"}
                  </button>
                )}
              </div>

              <label htmlFor={`${titleId}-body`} className="sr-only">
                Isi catatan
              </label>
              <textarea
                id={`${titleId}-body`}
                ref={textareaRef}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                onKeyDown={handleTextareaKeyDown}
                placeholder="Lagi baca apa hari ini?"
                rows={2}
                className="mt-1 block w-full resize-none bg-transparent text-[15px] leading-relaxed outline-none placeholder:text-muted-foreground [field-sizing:content] min-h-14 max-h-[40vh]"
              />

              {showQuote && (
                <div className="mt-2 flex items-start gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] py-2.5 pr-2 pl-3">
                  <Quote
                    className="mt-0.5 size-4 shrink-0 text-[var(--color-accent-text)]"
                    aria-hidden="true"
                  />
                  <textarea
                    autoFocus={!quoteText}
                    value={quoteText}
                    maxLength={600}
                    onChange={(e) => setQuoteText(e.target.value)}
                    aria-label="Kutipan dari buku"
                    placeholder="Tempel kalimat favoritmu dari buku…"
                    rows={2}
                    className="block w-full resize-none bg-transparent font-serif text-sm italic leading-relaxed outline-none placeholder:text-muted-foreground [field-sizing:content] min-h-10"
                  />
                  <RemoveChipButton
                    label="Hapus kutipan"
                    onClick={() => {
                      setShowQuote(false);
                      setQuoteText("");
                    }}
                  />
                </div>
              )}

              {(mediaUrls.length > 0 || uploadingCount > 0) && (
                <div className="mt-3">
                  {mediaUrls.length <= 1 && uploadingCount === 0 ? (
                    isUsableAssetUrl(mediaUrls[0]) && (
                      <div className="relative inline-block max-w-full overflow-hidden rounded-xl border border-[var(--color-rule)] bg-muted">
                        <img
                          src={mediaUrls[0]}
                          alt="Lampiran catatan"
                          className="block h-auto w-auto max-h-[320px] max-w-full object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => setMediaUrls([])}
                          aria-label="Hapus gambar"
                          className="absolute top-2 right-2 inline-flex size-8 items-center justify-center rounded-full bg-black/65 text-white hover:bg-black/80 cursor-pointer"
                        >
                          <X className="size-4" aria-hidden="true" />
                        </button>
                      </div>
                    )
                  ) : (
                    <div className="flex gap-2 overflow-x-auto snap-x snap-mandatory pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {mediaUrls.map(
                        (url, index) =>
                          isUsableAssetUrl(url) && (
                            <div
                              key={`${url}-${index}`}
                              className="relative shrink-0 snap-start overflow-hidden rounded-xl border border-[var(--color-rule)] bg-muted"
                            >
                              <img
                                src={url}
                                alt={`Lampiran catatan ${index + 1}`}
                                className="block h-[200px] sm:h-[220px] w-auto max-w-[260px] object-cover"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setMediaUrls((prev) =>
                                    prev.filter((_, i) => i !== index),
                                  )
                                }
                                aria-label={`Hapus gambar ${index + 1}`}
                                className="absolute top-2 right-2 inline-flex size-8 items-center justify-center rounded-full bg-black/65 text-white hover:bg-black/80 cursor-pointer"
                              >
                                <X className="size-4" aria-hidden="true" />
                              </button>
                            </div>
                          ),
                      )}
                      {uploadingCount > 0 && (
                        <div className="flex h-[200px] sm:h-[220px] w-44 shrink-0 snap-start items-center justify-center rounded-xl border border-[var(--color-rule)] bg-muted text-xs text-muted-foreground">
                          <Loader2
                            className="mr-2 size-4 animate-spin motion-reduce:animate-none"
                            aria-hidden="true"
                          />
                          Mengunggah…
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {(book || spot || hasSpoiler) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {book && (
                    <AttachmentChip
                      icon={
                        <BookOpen className="size-3.5" aria-hidden="true" />
                      }
                      label={`${book.title} · ${book.author}`}
                      onRemove={() => setBook(null)}
                      removeLabel="Lepas buku"
                    />
                  )}
                  {spot && (
                    <AttachmentChip
                      icon={<MapPin className="size-3.5" aria-hidden="true" />}
                      label={`${spot.name}, ${spot.city}`}
                      onRemove={() => setSpot(null)}
                      removeLabel="Lepas sudut baca"
                    />
                  )}
                  {hasSpoiler && (
                    <AttachmentChip
                      icon={<EyeOff className="size-3.5" aria-hidden="true" />}
                      label="Ada spoiler"
                      onRemove={() => setHasSpoiler(false)}
                      removeLabel="Hapus tanda spoiler"
                    />
                  )}
                </div>
              )}

              <div
                role="toolbar"
                aria-label="Alat catatan"
                className="mt-3 flex flex-wrap items-center gap-0.5 -ml-2"
              >
                <ToolButton
                  label={
                    mediaUrls.length >= NOTE_MAX_IMAGES
                      ? `Maksimal ${NOTE_MAX_IMAGES} gambar`
                      : `Tambah gambar (${mediaUrls.length}/${NOTE_MAX_IMAGES})`
                  }
                  active={mediaUrls.length > 0}
                  onClick={() => fileInputRef.current?.click()}
                  disabled={
                    uploadingCount > 0 || mediaUrls.length >= NOTE_MAX_IMAGES
                  }
                >
                  <ImagePlus className="size-5" aria-hidden="true" />
                </ToolButton>
                <ToolButton
                  label="Sebut buku"
                  active={toolPanel === "book" || Boolean(book)}
                  onClick={() => toggleTool("book")}
                >
                  <BookOpen className="size-5" aria-hidden="true" />
                </ToolButton>
                <ToolButton
                  label="Tambah kutipan"
                  active={showQuote}
                  onClick={() => setShowQuote((prev) => !prev)}
                >
                  <Quote className="size-5" aria-hidden="true" />
                </ToolButton>
                <ToolButton
                  label="Tandai sudut baca"
                  active={toolPanel === "spot" || Boolean(spot)}
                  onClick={() => toggleTool("spot")}
                >
                  <MapPin className="size-5" aria-hidden="true" />
                </ToolButton>
                <ToolButton
                  label="Sisipkan emoji"
                  active={toolPanel === "emoji"}
                  onClick={() => toggleTool("emoji")}
                >
                  <Smile className="size-5" aria-hidden="true" />
                </ToolButton>
                <ToolButton
                  label={hasSpoiler ? "Hapus tanda spoiler" : "Tandai spoiler"}
                  active={hasSpoiler}
                  onClick={() => setHasSpoiler((prev) => !prev)}
                >
                  <EyeOff className="size-5" aria-hidden="true" />
                </ToolButton>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="hidden"
                  onChange={(e) => void handleImagePick(e)}
                />
              </div>

              {toolPanel === "book" && (
                <BookPicker
                  onPick={(picked) => {
                    setBook(picked);
                    setToolPanel(null);
                  }}
                />
              )}
              {toolPanel === "spot" && (
                <SpotPicker
                  onPick={(picked) => {
                    setSpot(picked);
                    setToolPanel(null);
                  }}
                />
              )}
              {toolPanel === "emoji" && (
                <div className="mt-2 grid grid-cols-8 gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-2">
                  {EMOJI_SET.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => insertEmoji(emoji)}
                      aria-label={`Sisipkan ${emoji}`}
                      className="inline-flex aspect-square min-h-9 items-center justify-center rounded-lg text-lg hover:bg-muted cursor-pointer"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="mx-4 mb-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive sm:mx-5"
            >
              {error}
            </p>
          )}

          {confirmDiscard ? (
            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-rule)] px-4 py-3 sm:px-5">
              <div>
                <p className="text-sm font-medium">
                  {trimmedLength > 0
                    ? "Simpan catatan ini ke draf?"
                    : "Buang perubahan yang belum dikirim?"}
                </p>
                {trimmedLength === 0 && (
                  <p className="text-[11px] text-muted-foreground">
                    Tambahkan teks terlebih dahulu jika ingin menyimpannya ke
                    draf.
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium text-destructive hover:bg-destructive/10 cursor-pointer"
                >
                  Buang
                </button>
                {trimmedLength > 0 ? (
                  <button
                    type="button"
                    onClick={() => void handleSaveDraft()}
                    disabled={isBusy}
                    className="inline-flex min-h-11 items-center rounded-full border border-[var(--color-rule)] px-4 text-sm font-semibold hover:bg-muted cursor-pointer disabled:opacity-50"
                  >
                    Simpan draf
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDiscard(false)}
                    className="inline-flex min-h-11 items-center rounded-full border border-[var(--color-rule)] px-4 text-sm font-semibold hover:bg-muted cursor-pointer"
                  >
                    Lanjut menulis
                  </button>
                )}
              </div>
            </footer>
          ) : (
            <footer className="flex items-center justify-between gap-3 border-t border-[var(--color-rule)] px-4 py-3 sm:px-5">
              <p className="hidden text-xs text-muted-foreground sm:block">
                Ctrl + Enter untuk kirim
              </p>
              <div className="ml-auto flex items-center gap-3">
                <CharacterRing remaining={remaining} />
                <button
                  type="button"
                  onClick={() => void handleSend()}
                  disabled={!canSend}
                  className="inline-flex min-h-11 min-w-20 items-center justify-center rounded-full bg-[var(--color-accent)] px-5 text-sm font-semibold text-[var(--color-accent-ink)] transition-[filter,opacity] hover:brightness-95 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {createMutation.isPending || updateMutation.isPending ? (
                    <Loader2
                      className="size-4 animate-spin motion-reduce:animate-none"
                      aria-label="Mengirim"
                    />
                  ) : (
                    "Kirim"
                  )}
                </button>
              </div>
            </footer>
          )}
        </section>

        <section
          inert={view !== "drafts"}
          aria-hidden={view !== "drafts"}
          aria-label="Draf catatan"
          className={`flex flex-col transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none ${
            view === "drafts"
              ? "relative h-[min(78vh,40rem)] translate-x-0 opacity-100"
              : "pointer-events-none absolute inset-x-0 top-0 translate-x-6 opacity-0"
          }`}
        >
          <header className="grid grid-cols-[1fr_auto_1fr] items-center border-b border-[var(--color-rule)] px-4 py-3">
            <button
              type="button"
              onClick={() => switchView("compose")}
              aria-label="Kembali ke catatan"
              className="justify-self-start inline-flex size-11 items-center justify-center rounded-full hover:bg-muted/70 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
            >
              <ChevronLeft className="size-5" aria-hidden="true" />
            </button>
            <h2 className="text-sm font-semibold">Draf</h2>
            <span aria-hidden="true" />
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {draftsQuery.isLoading ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                <Loader2
                  className="mr-2 size-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
                Memuat draf…
              </div>
            ) : draftsQuery.isError ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
                <p className="text-sm text-muted-foreground">
                  Draf belum bisa dimuat.
                </p>
                <button
                  type="button"
                  onClick={() => void draftsQuery.refetch()}
                  className="inline-flex min-h-11 items-center rounded-full border border-[var(--color-rule)] px-4 text-sm font-medium hover:bg-muted cursor-pointer"
                >
                  Coba lagi
                </button>
              </div>
            ) : drafts.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-1 px-6 text-center text-muted-foreground">
                <FileText
                  className="mb-4 size-20 stroke-[1.5]"
                  aria-hidden="true"
                />
                <p className="text-sm font-semibold">Belum ada draf</p>
                <p className="text-sm">Draf kamu akan muncul di sini.</p>
              </div>
            ) : (
              <ul className="divide-y divide-[var(--color-rule)]">
                {drafts.map((draft) => (
                  <li
                    key={draft.id}
                    className="flex items-start gap-3 px-4 py-3 sm:px-5"
                  >
                    <button
                      type="button"
                      onClick={() => loadDraft(draft)}
                      className="min-w-0 flex-1 rounded-lg text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <p className="text-[11px] font-mono text-muted-foreground">
                        {new Date(draft.updatedAt).toLocaleString("id-ID", {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                        {draft.topicTag ? ` · ${draft.topicTag}` : ""}
                      </p>
                      <p className="mt-0.5 line-clamp-3 whitespace-pre-line text-sm text-foreground">
                        {draft.bodyText}
                      </p>
                    </button>
                    {confirmDeleteDraftId === draft.id ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteDraftId(null)}
                          className="min-h-9 rounded-lg border border-[var(--color-rule)] px-2.5 text-xs font-medium hover:bg-muted cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={deleteMutation.isPending}
                          onClick={() => {
                            void handleDeleteDraft(draft.id).finally(() =>
                              setConfirmDeleteDraftId(null),
                            );
                          }}
                          className="min-h-9 rounded-lg bg-destructive px-2.5 text-xs font-semibold text-white hover:opacity-90 cursor-pointer disabled:opacity-50"
                        >
                          Hapus
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteDraftId(draft.id)}
                        disabled={deleteMutation.isPending}
                        aria-label="Hapus draf"
                        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </dialog>
  );
}

function ComposerAvatar({
  name,
  imageUrl,
}: {
  name: string;
  imageUrl: string | null;
}) {
  return (
    <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--color-accent)]/30 bg-[var(--color-accent-soft)] font-serif text-sm font-bold text-[var(--color-ink)]">
      {isUsableAssetUrl(imageUrl) ? (
        <img src={imageUrl} alt="" className="size-full object-cover" />
      ) : (
        <span aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
      )}
    </div>
  );
}

function ToolButton({
  label,
  onClick,
  active = false,
  disabled = false,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={`inline-flex size-10 items-center justify-center rounded-full transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring ${
        active
          ? "bg-[var(--color-accent-soft)] text-[var(--color-accent-text)]"
          : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

function RemoveChipButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
    >
      <X className="size-3.5" aria-hidden="true" />
    </button>
  );
}

function AttachmentChip({
  icon,
  label,
  onRemove,
  removeLabel,
}: {
  icon: ReactNode;
  label: string;
  onRemove: () => void;
  removeLabel: string;
}) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-[var(--color-rule)] bg-[var(--color-paper)] py-0.5 pr-0.5 pl-3 text-xs">
      {icon}
      <span className="truncate">{label}</span>
      <RemoveChipButton label={removeLabel} onClick={onRemove} />
    </span>
  );
}

function useDebouncedValue(value: string, delayMs = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

function PickerShell({
  label,
  query,
  onQueryChange,
  children,
}: {
  label: string;
  query: string;
  onQueryChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="mt-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-2">
      <div className="flex items-center gap-2 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5">
        <Search className="size-4 text-muted-foreground" aria-hidden="true" />
        <input
          autoFocus
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          aria-label={label}
          placeholder={label}
          className="min-h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <div className="mt-1 max-h-52 overflow-y-auto">{children}</div>
    </div>
  );
}

function PickerStatus({ children }: { children: ReactNode }) {
  return (
    <p className="px-2 py-3 text-center text-xs text-muted-foreground">
      {children}
    </p>
  );
}

function BookPicker({ onPick }: { onPick: (book: AttachedBook) => void }) {
  const [query, setQuery] = useState("");
  const search = useDebouncedValue(query.trim());
  const booksQuery = useQuery({
    ...booksListQuery({ search: search || undefined, limit: 6 }),
  });
  const items = booksQuery.data?.data ?? [];

  return (
    <PickerShell label="Cari judul buku" query={query} onQueryChange={setQuery}>
      {booksQuery.isLoading ? (
        <PickerStatus>Mencari buku…</PickerStatus>
      ) : booksQuery.isError ? (
        <PickerStatus>Daftar buku belum bisa dimuat.</PickerStatus>
      ) : items.length === 0 ? (
        <PickerStatus>Buku tidak ditemukan.</PickerStatus>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() =>
                  onPick({
                    id: item.id,
                    title: item.title,
                    author: item.author,
                  })
                }
                className="flex w-full min-h-11 flex-col items-start rounded-lg px-2.5 py-1.5 text-left hover:bg-muted cursor-pointer"
              >
                <span className="text-sm font-medium">{item.title}</span>
                <span className="text-xs text-muted-foreground">
                  {item.author}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </PickerShell>
  );
}

function SpotPicker({ onPick }: { onPick: (spot: AttachedSpot) => void }) {
  const [query, setQuery] = useState("");
  const search = useDebouncedValue(query.trim());
  const spotsQuery = useQuery({
    ...spotsListQuery({ q: search || undefined, limit: 6, sort: "popular" }),
  });
  const items = spotsQuery.data?.data ?? [];

  return (
    <PickerShell label="Cari sudut baca" query={query} onQueryChange={setQuery}>
      {spotsQuery.isLoading ? (
        <PickerStatus>Mencari sudut baca…</PickerStatus>
      ) : spotsQuery.isError ? (
        <PickerStatus>Sudut baca belum bisa dimuat.</PickerStatus>
      ) : items.length === 0 ? (
        <PickerStatus>Sudut baca tidak ditemukan.</PickerStatus>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() =>
                  onPick({ id: item.id, name: item.name, city: item.city })
                }
                className="flex w-full min-h-11 flex-col items-start rounded-lg px-2.5 py-1.5 text-left hover:bg-muted cursor-pointer"
              >
                <span className="text-sm font-medium">{item.name}</span>
                <span className="text-xs text-muted-foreground">
                  {item.city}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </PickerShell>
  );
}

function CharacterRing({ remaining }: { remaining: number }) {
  const used = NOTE_MAX_LENGTH - remaining;
  const ratio = Math.min(Math.max(used / NOTE_MAX_LENGTH, 0), 1);
  const radius = 9;
  const circumference = 2 * Math.PI * radius;
  const isWarning = remaining <= 40 && remaining >= 0;
  const isOver = remaining < 0;
  const stroke = isOver
    ? "var(--color-error, #dc2626)"
    : isWarning
      ? "var(--color-accent)"
      : "var(--color-ink)";

  if (used === 0) return null;

  return (
    <div className="flex items-center gap-1.5">
      {(isWarning || isOver) && (
        <span
          className={`font-mono text-xs tabular-nums ${
            isOver ? "text-destructive" : "text-muted-foreground"
          }`}
        >
          {remaining}
        </span>
      )}
      <svg
        viewBox="0 0 24 24"
        className="size-6 -rotate-90"
        role="img"
        aria-label={`${used} dari ${NOTE_MAX_LENGTH} karakter`}
      >
        <circle
          cx="12"
          cy="12"
          r={radius}
          fill="none"
          stroke="var(--color-rule)"
          strokeWidth="2.5"
        />
        <circle
          cx="12"
          cy="12"
          r={radius}
          fill="none"
          stroke={stroke}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
        />
      </svg>
    </div>
  );
}
