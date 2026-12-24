import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Check,
  Globe,
  ImageOff,
  ImagePlus,
  Loader2,
  Lock,
  Save,
  X,
} from "lucide-react";
import type {
  CreatorPostAccessTier,
  CreatorPostDto,
} from "@starter/shared/types";
import { ARTICLE_EXCERPT_MAX_LENGTH } from "@starter/shared/validators/creator";
import { ArticleFeedCard } from "@/features/creator/components/feed-cards";
import { useFeedTopics } from "@/features/creator/hooks";
import { useUploadMediaImage } from "@/features/social/hooks";
import { ApiError } from "@/lib/api/client";
import { isUsableAssetUrl } from "@/lib/media-url";

export type CoverMode = "auto" | "custom" | "none";

type ArticlePublishDrawerProps = {
  open: boolean;
  onClose: () => void;
  previewPost: CreatorPostDto;
  isPublished: boolean;
  canPublish: boolean;
  publishBlockReason: string | null;
  canUsePaidTier: boolean;
  isSubmitting: boolean;
  submitError: string | null;
  bodyImageUrls: string[];
  coverMode: CoverMode;
  coverUrl: string | null;
  onSelectCover: (mode: CoverMode, url: string | null) => void;
  excerpt: string;
  onExcerptChange: (value: string) => void;
  topicTag: string;
  onTopicTagChange: (value: string) => void;
  accessTier: CreatorPostAccessTier;
  onAccessTierChange: (tier: CreatorPostAccessTier) => void;
  onSaveDraft: () => Promise<void>;
  onPublishOrUpdate: () => Promise<void>;
};

export function ArticlePublishDrawer({
  open,
  onClose,
  previewPost,
  isPublished,
  canPublish,
  publishBlockReason,
  canUsePaidTier,
  isSubmitting,
  submitError,
  bodyImageUrls,
  coverMode,
  coverUrl,
  onSelectCover,
  excerpt,
  onExcerptChange,
  topicTag,
  onTopicTagChange,
  accessTier,
  onAccessTierChange,
  onSaveDraft,
  onPublishOrUpdate,
}: ArticlePublishDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const headingId = useId();
  const uploadMutation = useUploadMediaImage();

  const [uploadError, setUploadError] = useState<string | null>(null);
  const topicsQuery = useFeedTopics("", open);
  const suggestedTopics = [
    ...(topicsQuery.data?.curatedTopics ?? []),
    ...(topicsQuery.data?.liveTopics ?? []),
  ].slice(0, 8);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) return null;

  const handleCoverUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setUploadError("Sampul harus berformat JPG, PNG, atau WebP.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError("Ukuran sampul maksimal 5 MB.");
      return;
    }

    setUploadError(null);
    try {
      const uploaded = await uploadMutation.mutateAsync(file);
      onSelectCover("custom", uploaded.url);
    } catch (err) {
      setUploadError(
        err instanceof ApiError
          ? err.message
          : "Gagal mengunggah sampul. Coba lagi.",
      );
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      className="fixed inset-0 m-0 ml-auto mt-auto sm:mt-0 h-[92dvh] sm:h-dvh w-full sm:w-[490px] max-w-full max-h-dvh rounded-t-2xl sm:rounded-none sm:rounded-l-2xl border-t sm:border-t-0 sm:border-l border-[var(--color-rule)] bg-[var(--color-paper)] text-foreground p-0 shadow-2xl backdrop:bg-black/55"
    >
      <div className="flex h-full flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-4 shrink-0">
          <div className="min-w-0">
            <h2
              id={headingId}
              className="font-serif text-lg font-bold text-foreground leading-tight"
            >
              {isPublished
                ? "Pengaturan & Pembaruan Artikel"
                : "Siap Dipublish"}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Periksa tampilan kartu di feed sebelum dibagikan ke pembaca.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel publikasi"
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-foreground">
                Pratinjau Kartu Feed
              </h3>
              <span className="font-mono text-[11px] text-muted-foreground">
                {coverUrl ? "Dengan sampul" : "Kartu tipografi"}
              </span>
            </div>
            <div className="pointer-events-none select-none">
              <ArticleFeedCard post={previewPost} preview />
            </div>
          </section>

          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-foreground">
                Gambar Sampul
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={uploadMutation.isPending}
                  onClick={() => coverInputRef.current?.click()}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
                >
                  {uploadMutation.isPending ? (
                    <Loader2
                      className="size-3.5 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                  ) : (
                    <ImagePlus className="size-3.5" aria-hidden="true" />
                  )}
                  <span>Unggah Sampul</span>
                </button>
                <button
                  type="button"
                  aria-pressed={coverMode === "none"}
                  onClick={() => onSelectCover("none", null)}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium cursor-pointer ${
                    coverMode === "none"
                      ? "border-foreground bg-foreground text-background"
                      : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <ImageOff className="size-3.5" aria-hidden="true" />
                  <span>Tanpa Sampul</span>
                </button>
              </div>
            </div>

            <input
              ref={coverInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handleCoverUpload(e)}
              className="hidden"
              aria-label="Unggah gambar sampul khusus"
            />

            {bodyImageUrls.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] text-muted-foreground">
                  {coverMode === "auto"
                    ? "Otomatis memakai gambar pertama di artikel. Klik gambar lain untuk mengganti:"
                    : "Pilih dari gambar yang sudah ada di isi artikel:"}
                </p>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {bodyImageUrls.map((url, idx) => {
                    const isSelected = coverMode !== "none" && coverUrl === url;
                    return (
                      <button
                        key={`${url}-${idx}`}
                        type="button"
                        onClick={() =>
                          onSelectCover(idx === 0 ? "auto" : "custom", url)
                        }
                        aria-label={`Pilih gambar ${idx + 1} sebagai sampul`}
                        aria-pressed={isSelected}
                        className={`relative h-14 w-24 shrink-0 overflow-hidden rounded-lg border-2 cursor-pointer ${
                          isSelected
                            ? "border-[var(--color-accent)]"
                            : "border-[var(--color-rule)] hover:border-foreground/40"
                        }`}
                      >
                        <img
                          src={url}
                          alt={`Pilihan sampul ${idx + 1}`}
                          className="size-full object-cover"
                        />
                        {isSelected && (
                          <span className="absolute right-1 bottom-1 inline-flex size-5 items-center justify-center rounded-full bg-[var(--color-accent)] text-[var(--color-accent-ink)]">
                            <Check className="size-3" aria-hidden="true" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {coverMode === "custom" &&
              isUsableAssetUrl(coverUrl) &&
              !bodyImageUrls.includes(coverUrl!) && (
                <p className="text-[11px] text-muted-foreground">
                  Menggunakan gambar sampul khusus yang diunggah.
                </p>
              )}

            {uploadError && (
              <p role="alert" className="text-xs text-destructive">
                {uploadError}
              </p>
            )}
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="article-publish-excerpt"
                className="text-xs font-semibold text-foreground"
              >
                Ringkasan Feed
              </label>
              <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                {excerpt.length}/{ARTICLE_EXCERPT_MAX_LENGTH}
              </span>
            </div>
            <textarea
              id="article-publish-excerpt"
              rows={3}
              maxLength={ARTICLE_EXCERPT_MAX_LENGTH}
              value={excerpt}
              onChange={(e) => onExcerptChange(e.target.value)}
              placeholder="Kosongkan untuk diambil otomatis dari paragraf pembuka artikel."
              className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 py-2.5 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground/75 outline-none focus:border-[var(--color-focus)]"
            />
          </section>

          <section className="space-y-2">
            <label
              htmlFor="article-publish-topic"
              className="text-xs font-semibold text-foreground"
            >
              Topik
            </label>
            <input
              id="article-publish-topic"
              type="text"
              maxLength={40}
              value={topicTag}
              onChange={(e) => onTopicTagChange(e.target.value)}
              placeholder="Misal: Sastra, Filsafat, Resensi"
              className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-sm text-foreground placeholder:text-muted-foreground/75 outline-none focus:border-[var(--color-focus)]"
            />
            {suggestedTopics.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {suggestedTopics.map((topic) => (
                  <button
                    key={topic.slug}
                    type="button"
                    onClick={() => onTopicTagChange(topic.label)}
                    className={`min-h-8 rounded-full border px-2.5 text-xs transition-colors cursor-pointer ${
                      topicTag.toLowerCase() === topic.label.toLowerCase()
                        ? "border-foreground bg-foreground text-background"
                        : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {topic.label}
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2.5">
            <span className="block text-xs font-semibold text-foreground">
              Akses Pembaca
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={accessTier === "free"}
                onClick={() => onAccessTierChange("free")}
                className={`flex min-h-14 flex-col items-start justify-center rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                  accessTier === "free"
                    ? "border-foreground bg-[var(--color-paper-2)] ring-1 ring-foreground"
                    : "border-[var(--color-rule)] bg-[var(--color-paper-2)]/60 hover:bg-[var(--color-paper-2)]"
                }`}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Globe className="size-3.5" aria-hidden="true" />
                  <span>Gratis</span>
                </span>
                <span className="text-[11px] text-muted-foreground mt-0.5">
                  Terbuka untuk semua pembaca
                </span>
              </button>

              <button
                type="button"
                disabled={!canUsePaidTier}
                aria-pressed={accessTier === "paid"}
                onClick={() => {
                  if (canUsePaidTier) onAccessTierChange("paid");
                }}
                className={`flex min-h-14 flex-col items-start justify-center rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                  !canUsePaidTier
                    ? "border-[var(--color-rule)] bg-[var(--color-paper-3)]/40 opacity-65 cursor-not-allowed"
                    : accessTier === "paid"
                      ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50 ring-1 ring-[var(--color-accent)] cursor-pointer"
                      : "border-[var(--color-rule)] bg-[var(--color-paper-2)]/60 hover:bg-[var(--color-paper-2)] cursor-pointer"
                }`}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Lock className="size-3.5" aria-hidden="true" />
                  <span>Pelanggan Nakama</span>
                </span>
                <span className="text-[11px] text-muted-foreground mt-0.5">
                  {canUsePaidTier
                    ? "Khusus pelanggan aktif"
                    : "Khusus Penulis Resmi"}
                </span>
              </button>
            </div>
            {!canUsePaidTier && (
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Artikel berbayar tersedia untuk Penulis Resmi &amp; Penerbit
                Mitra.{" "}
                <Link
                  to="/partner-program"
                  onClick={onClose}
                  className="inline-flex items-center gap-0.5 font-medium text-[var(--color-accent-text)] hover:underline"
                >
                  <span>Pelajari Partner Program</span>
                  <ArrowUpRight className="size-3" aria-hidden="true" />
                </Link>
              </p>
            )}
          </section>

          {publishBlockReason && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)]/45 px-3.5 py-2.5 text-xs text-foreground"
            >
              {publishBlockReason}
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/40 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
            >
              {submitError}
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3.5 shrink-0">
          {!isPublished ? (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void onSaveDraft()}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
            >
              <Save className="size-3.5" aria-hidden="true" />
              <span>Simpan Draf</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
            >
              Batal
            </button>
          )}

          <button
            type="button"
            disabled={isSubmitting || !canPublish}
            onClick={() => void onPublishOrUpdate()}
            className="inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl bg-[var(--color-accent)] px-5 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <Loader2
                className="size-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : (
              <Globe className="size-4" aria-hidden="true" />
            )}
            <span>
              {isPublished ? "Simpan & Perbarui" : "Publish Sekarang"}
            </span>
          </button>
        </footer>
      </div>
    </dialog>
  );
}
