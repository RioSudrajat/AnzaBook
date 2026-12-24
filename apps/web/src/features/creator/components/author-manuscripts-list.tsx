import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { BookOpen, PenTool, Plus, RotateCcw, Trash2 } from "lucide-react";
import type { ManuscriptSubmissionDto } from "@starter/shared/types";
import { Button } from "@/components/ui/button";
import { ConfirmDeleteDialog } from "@/components/ui/confirm-delete-dialog";
import {
  ItemActionDrawer,
  type ItemActionOption,
} from "@/components/ui/item-action-drawer";
import { BookCover } from "@/features/books/components/book-cover";
import { ManuscriptCoverPlaceholder } from "@/features/books/components/manuscript-cover-placeholder";
import { getManuscriptStatusBadgeClass } from "@/features/publisher/publisher-helpers";
import {
  useCreateManuscriptDraft,
  useDeleteAuthorManuscript,
  useMyManuscripts,
  useWithdrawManuscript,
} from "@/features/social/hooks";
import { formatDigitalPolicy, formatManuscriptStatus } from "@/lib/formatters";
import { isUsableAssetUrl } from "@/lib/media-url";

type AuthorManuscriptsListProps = {
  authorDisplayName: string;
  returnTo?: string;
};

export function AuthorManuscriptsList({
  authorDisplayName,
  returnTo = "/studio?module=manuscripts",
}: AuthorManuscriptsListProps) {
  const navigate = useNavigate();
  const { data: manuscripts = [], isLoading, refetch } = useMyManuscripts(true);
  const createDraftMutation = useCreateManuscriptDraft();
  const withdrawMutation = useWithdrawManuscript();
  const deleteManuscriptMutation = useDeleteAuthorManuscript();

  const [isCreatingDraft, setIsCreatingDraft] = useState(false);
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
  const [withdrawFeedback, setWithdrawFeedback] = useState<{
    id: string;
    message: string;
    isError?: boolean;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] =
    useState<ManuscriptSubmissionDto | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleStartNewManuscript = async () => {
    if (isCreatingDraft) return;
    try {
      setIsCreatingDraft(true);
      const created = await createDraftMutation.mutateAsync({
        title: "",
        synopsis: "",
        proposedDigitalPolicy: "nakama_subscription",
        chapters: [
          {
            chapterNumber: 1,
            titleId: "",
            contentId: "",
            estimatedMinutes: 5,
          },
        ],
      });
      await refetch();
      void navigate({
        to: "/read/$slug",
        params: { slug: `manuscript-${created.id}` },
        search: {
          editorial: "edit",
          returnTo,
        } as never,
      });
    } catch {
      // Mutation error handled silently; user remains in studio.
    } finally {
      setIsCreatingDraft(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BookOpen
            className="size-4 text-[var(--color-accent-text)]"
            aria-hidden="true"
          />
          <h3 className="font-serif text-base font-bold text-foreground">
            Naskah &amp; Draf Buku ({manuscripts.length})
          </h3>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={() => void handleStartNewManuscript()}
          disabled={isCreatingDraft}
          className="min-h-10 text-xs cursor-pointer gap-1.5"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          <span>{isCreatingDraft ? "Menyiapkan…" : "Tulis Naskah Baru"}</span>
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-28 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] animate-pulse motion-reduce:animate-none"
            />
          ))}
        </div>
      ) : manuscripts.length === 0 ? (
        <div className="p-10 rounded-xl border border-dashed border-[var(--color-rule)] text-center space-y-3">
          <p className="text-sm font-medium text-foreground">
            Belum ada draf atau naskah buku di studio
          </p>
          <p className="text-xs text-[var(--color-muted)] max-w-md mx-auto">
            Mulai menulis buku berbab di Editor Naskah dan ajukan ke Penerbit
            Mitra saat siap.
          </p>
          <Button
            type="button"
            size="sm"
            onClick={() => void handleStartNewManuscript()}
            disabled={isCreatingDraft}
            className="min-h-11 text-xs cursor-pointer inline-flex items-center gap-1.5"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span>Mulai Tulis Naskah Baru</span>
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {manuscripts.map((item) => {
            const hasTitle = item.title.trim().length > 0;
            const displayTitle = hasTitle ? item.title : "Naskah Tanpa Judul";
            const hasRealCover =
              item.coverUrl === "template" || isUsableAssetUrl(item.coverUrl);
            const isLockedByPublisher =
              item.status === "in_editing" || item.status === "published";
            const editorialMode = item.status === "draft" ? "edit" : "preview";

            const actionItems: ItemActionOption[] = [
              {
                id: "edit",
                label: "Edit Naskah",
                icon: <PenTool className="size-4" aria-hidden="true" />,
                onSelect: () => {
                  void navigate({
                    to: "/read/$slug",
                    params: { slug: `manuscript-${item.id}` },
                    search: {
                      editorial: editorialMode,
                      returnTo,
                    } as never,
                  });
                },
              },
              ...(item.status === "pending_review"
                ? [
                    {
                      id: "withdraw",
                      label:
                        withdrawingId === item.id
                          ? "Menarik Pengajuan…"
                          : "Tarik Pengajuan",
                      icon: <RotateCcw className="size-4" aria-hidden="true" />,
                      disabled: withdrawingId === item.id,
                      onSelect: () => {
                        void (async () => {
                          setWithdrawFeedback(null);
                          setWithdrawingId(item.id);
                          try {
                            await withdrawMutation.mutateAsync(item.id);
                            setWithdrawFeedback({
                              id: item.id,
                              message:
                                "Naskah berhasil ditarik kembali ke draf.",
                            });
                          } catch (error) {
                            setWithdrawFeedback({
                              id: item.id,
                              isError: true,
                              message:
                                error instanceof Error
                                  ? error.message
                                  : "Gagal menarik kembali naskah.",
                            });
                          } finally {
                            setWithdrawingId(null);
                          }
                        })();
                      },
                    } satisfies ItemActionOption,
                  ]
                : []),
              {
                id: "delete",
                label: "Hapus Naskah",
                variant: "destructive",
                icon: <Trash2 className="size-4" aria-hidden="true" />,
                disabled: isLockedByPublisher,
                description:
                  item.status === "in_editing"
                    ? "Sedang disunting penerbit. Tidak dapat dihapus."
                    : item.status === "published"
                      ? "Sudah terbit menjadi buku resmi."
                      : item.status === "pending_review"
                        ? "Pengajuan akan ditarik dulu sebelum dihapus."
                        : undefined,
                onSelect: () => {
                  setDeleteError(null);
                  setDeleteTarget(item);
                },
              },
            ];

            return (
              <div
                key={item.id}
                className="relative rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5 hover:border-[var(--color-ink)]/40 hover:z-20 focus-within:z-20 transition-colors"
              >
                <Link
                  to="/read/$slug"
                  params={{ slug: `manuscript-${item.id}` }}
                  search={
                    {
                      editorial: editorialMode,
                      returnTo,
                    } as never
                  }
                  aria-label={`Buka naskah ${displayTitle}`}
                  className="absolute inset-0 z-[1] rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
                />

                <div className="relative z-[3] pointer-events-none flex items-start gap-4">
                  {hasRealCover ? (
                    <BookCover
                      book={{
                        title: displayTitle,
                        author: item.authorName || authorDisplayName,
                        coverUrl: item.coverUrl,
                        coverColor: item.coverColor,
                        genres: item.category ? [item.category] : undefined,
                      }}
                      className="w-16 shrink-0"
                      decorative
                    />
                  ) : (
                    <ManuscriptCoverPlaceholder
                      title={item.title}
                      compact
                      className="w-16 shrink-0"
                    />
                  )}

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4
                        className={
                          hasTitle
                            ? "font-serif text-base font-bold text-[var(--color-ink)]"
                            : "font-serif text-base font-normal italic text-[var(--color-muted)]"
                        }
                      >
                        {displayTitle}
                      </h4>
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-[10px] font-semibold uppercase border ${getManuscriptStatusBadgeClass(
                          item.status,
                        )}`}
                      >
                        {formatManuscriptStatus(item.status)}
                      </span>
                    </div>

                    <p className="text-xs text-[var(--color-muted)] line-clamp-2">
                      {item.synopsis.trim() || "Belum ada sinopsis naskah."}
                    </p>

                    {item.editorialNotes && (
                      <div className="mt-2 p-2.5 rounded-lg bg-[var(--color-paper)] border border-[var(--color-rule)] text-xs text-[var(--color-ink-2)]">
                        <span className="font-semibold text-xs block text-[var(--color-ink)] mb-0.5">
                          Catatan Redaksi Penerbit:
                        </span>
                        {item.editorialNotes}
                      </div>
                    )}
                  </div>

                  <div className="pointer-events-auto shrink-0">
                    <ItemActionDrawer
                      ariaLabel={`Tindakan untuk ${displayTitle}`}
                      title={displayTitle}
                      iconVariant="vertical"
                      items={actionItems}
                    />
                  </div>
                </div>

                {withdrawFeedback?.id === item.id && (
                  <p
                    role={withdrawFeedback.isError ? "alert" : "status"}
                    className={`relative z-[2] mt-3 text-xs rounded-lg px-3 py-2 border ${
                      withdrawFeedback.isError
                        ? "border-[var(--color-error)]/40 bg-[var(--color-error-soft)] text-[var(--color-ink)]"
                        : "border-[var(--color-green)]/40 bg-[var(--color-green-soft)] text-[var(--color-ink)]"
                    }`}
                  >
                    {withdrawFeedback.message}
                  </p>
                )}

                <div className="relative z-[2] pointer-events-none mt-3 pt-2.5 border-t border-[var(--color-rule)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-muted)] font-mono">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                    <span>
                      {item.chapters?.length || item.totalChapters || 1} chapter
                    </span>
                    {item.updatedAt && (
                      <span>
                        Diperbarui{" "}
                        {new Date(item.updatedAt).toLocaleDateString("id-ID")}
                      </span>
                    )}
                  </div>
                  <div>
                    Skema:{" "}
                    <strong className="text-[var(--color-ink)] font-sans font-semibold">
                      {formatDigitalPolicy(item.proposedDigitalPolicy)}
                    </strong>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.title.trim()
            ? `Hapus "${deleteTarget.title}"?`
            : "Hapus Naskah Tanpa Judul?"
        }
        description={
          deleteTarget?.status === "pending_review"
            ? "Naskah ini sedang menunggu peninjauan penerbit. Menghapus akan menarik pengajuan terlebih dahulu lalu menghapus seluruh isi naskah secara permanen."
            : "Naskah dan seluruh chapter di dalamnya akan dihapus permanen dan tidak dapat dikembalikan."
        }
        warningNote={
          deleteTarget?.status === "pending_review"
            ? "Status saat ini: Menunggu Peninjauan. Pengajuan ke penerbit akan dibatalkan otomatis."
            : undefined
        }
        confirmLabel="Hapus Naskah"
        isPending={deleteManuscriptMutation.isPending}
        errorMessage={deleteError}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeleteError(null);
          try {
            await deleteManuscriptMutation.mutateAsync({
              idOrSlug: deleteTarget.id,
              withdrawFirst: deleteTarget.status === "pending_review",
            });
            setDeleteTarget(null);
          } catch (error) {
            setDeleteError(
              error instanceof Error
                ? error.message
                : "Gagal menghapus naskah. Silakan coba lagi.",
            );
          }
        }}
        onClose={() => {
          if (!deleteManuscriptMutation.isPending) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
      />
    </div>
  );
}
