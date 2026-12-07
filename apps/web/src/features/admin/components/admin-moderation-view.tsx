import { useEffect, useMemo, useRef, useState } from "react";
import { EyeOff, Search, Trash2, X } from "lucide-react";
import { roleHasPermission } from "@starter/shared/permissions";
import type {
  AdminBookReviewModerationRowDto,
  AdminCreatorPostModerationRowDto,
  AdminParagraphCommentModerationRowDto,
} from "@starter/shared/types";
import { ApiError } from "@/lib/api/client";
import {
  useAdminModerationComments,
  useAdminModerationPosts,
  useAdminModerationReviews,
  useDeleteAdminModerationComment,
  useDeleteAdminModerationReview,
  useUnpublishAdminModerationPost,
} from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";

type ModTab = "reviews" | "comments" | "posts";

type AdminModerationViewProps = {
  currentUserRole: string | null | undefined;
};

export function AdminModerationView({
  currentUserRole,
}: AdminModerationViewProps) {
  const canManage = roleHasPermission(currentUserRole, {
    moderation: ["manage"],
  });

  const [tab, setTab] = useState<ModTab>("reviews");
  const [searchInput, setSearchInput] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [offset, setOffset] = useState(0);

  const [target, setTarget] = useState<
    | { kind: "review"; id: string; label: string }
    | { kind: "comment"; id: string; label: string }
    | { kind: "post"; id: string; label: string }
    | null
  >(null);
  const [reason, setReason] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const reviewsQuery = useAdminModerationReviews({
    search: submittedSearch || undefined,
    limit: 25,
    offset,
  });
  const commentsQuery = useAdminModerationComments({
    search: submittedSearch || undefined,
    limit: 25,
    offset,
  });
  const postsQuery = useAdminModerationPosts({
    search: submittedSearch || undefined,
    limit: 25,
    offset,
  });

  const deleteReviewMutation = useDeleteAdminModerationReview();
  const deleteCommentMutation = useDeleteAdminModerationComment();
  const unpublishPostMutation = useUnpublishAdminModerationPost();

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (target) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [target]);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setErrorMsg(null);
    try {
      if (target.kind === "review") {
        await deleteReviewMutation.mutateAsync({
          reviewId: target.id,
          input: { reason: reason.trim() },
        });
        setFeedback("Ulasan dihapus dan rating buku otomatis dihitung ulang.");
      } else if (target.kind === "comment") {
        await deleteCommentMutation.mutateAsync({
          commentId: target.id,
          input: { reason: reason.trim() },
        });
        setFeedback("Komentar paragraf berhasil dihapus.");
      } else {
        await unpublishPostMutation.mutateAsync({
          postId: target.id,
          input: { reason: reason.trim() },
        });
        setFeedback("Postingan diturunkan dari feed publik.");
      }
      setTarget(null);
      setReason("");
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Gagal memproses moderasi.",
      );
    }
  };

  const reviewColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminBookReviewModerationRowDto>>
  >(
    () => [
      {
        id: "book",
        header: "Buku & Pembaca",
        render: (row) => (
          <div>
            <p className="font-semibold text-foreground">{row.bookTitle}</p>
            <p className="text-xs text-muted-foreground">
              {row.userName} · Rating {(row.ratingHalfSteps / 2).toFixed(1)}/5
            </p>
          </div>
        ),
      },
      {
        id: "content",
        header: "Isi Ulasan",
        render: (row) => (
          <p className="text-xs text-foreground max-w-md line-clamp-2">
            {row.content}
          </p>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) =>
          canManage ? (
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setReason("");
                setTarget({
                  kind: "review",
                  id: row.id,
                  label: `ulasan oleh ${row.userName}`,
                });
              }}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 text-xs font-semibold text-red-700 dark:text-red-300 cursor-pointer"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              Hapus
            </button>
          ) : null,
      },
    ],
    [canManage],
  );

  const commentColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminParagraphCommentModerationRowDto>>
  >(
    () => [
      {
        id: "chapter",
        header: "Buku & Bab",
        render: (row) => (
          <div>
            <p className="font-semibold text-foreground">{row.bookTitle}</p>
            <p className="text-xs text-muted-foreground">
              {row.chapterTitle} (Paragraf #{row.paragraphIndex}) ·{" "}
              {row.userName}
            </p>
          </div>
        ),
      },
      {
        id: "content",
        header: "Komentar",
        render: (row) => (
          <p className="text-xs text-foreground max-w-md line-clamp-2">
            {row.content}
          </p>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) =>
          canManage ? (
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setReason("");
                setTarget({
                  kind: "comment",
                  id: row.id,
                  label: `komentar oleh ${row.userName}`,
                });
              }}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 text-xs font-semibold text-red-700 dark:text-red-300 cursor-pointer"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              Hapus
            </button>
          ) : null,
      },
    ],
    [canManage],
  );

  const postColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminCreatorPostModerationRowDto>>
  >(
    () => [
      {
        id: "author",
        header: "Penulis & Tipe",
        render: (row) => (
          <div>
            <p className="font-semibold text-foreground">{row.authorName}</p>
            <p className="text-xs text-muted-foreground capitalize">
              {row.postType === "note" ? "Catatan" : "Artikel"}
              {row.authorUsername ? ` · @${row.authorUsername}` : ""}
            </p>
          </div>
        ),
      },
      {
        id: "excerpt",
        header: "Cuplikan Konten",
        render: (row) => (
          <p className="text-xs text-foreground max-w-md line-clamp-2">
            {row.title || row.excerpt || "(Tanpa teks)"}
          </p>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) =>
          canManage ? (
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setReason("");
                setTarget({
                  kind: "post",
                  id: row.id,
                  label: `postingan oleh ${row.authorName}`,
                });
              }}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 text-xs font-semibold text-red-700 dark:text-red-300 cursor-pointer"
            >
              <EyeOff className="size-3.5" aria-hidden="true" />
              Turunkan
            </button>
          ) : null,
      },
    ],
    [canManage],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-serif text-xl font-bold text-foreground">
            Moderasi Konten Pembaca
          </h2>
          <p className="text-sm text-muted-foreground">
            Moderasi ulasan buku, komentar paragraf, dan postingan feed publik
            secara teraudit.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSubmittedSearch(searchInput.trim());
            setOffset(0);
          }}
          className="flex gap-2"
        >
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari kata kunci atau penulis..."
              aria-label="Cari konten"
              className="min-h-10 w-56 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] pl-9 pr-3 text-xs"
            />
          </div>
          <button
            type="submit"
            className="min-h-10 rounded-xl bg-foreground px-4 text-xs font-semibold text-background cursor-pointer"
          >
            Cari
          </button>
        </form>
      </div>

      {feedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200"
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Tutup pemberitahuan"
            className="p-1 cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <div
        role="tablist"
        className="flex items-center gap-1.5 overflow-x-auto border-b border-[var(--color-rule)] pb-1"
      >
        {(
          [
            { id: "reviews", label: "Ulasan Buku" },
            { id: "comments", label: "Komentar Paragraf" },
            { id: "posts", label: "Postingan Feed" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => {
              setTab(item.id);
              setOffset(0);
            }}
            className={`min-h-10 shrink-0 whitespace-nowrap rounded-t-xl px-4 text-xs font-semibold cursor-pointer ${
              tab === item.id
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "reviews" && (
        <AdminDataTable
          caption="Daftar ulasan buku"
          columns={reviewColumns}
          rows={reviewsQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={reviewsQuery.isLoading}
          emptyTitle="Belum ada ulasan buku"
          pagination={
            reviewsQuery.data
              ? {
                  total: reviewsQuery.data.meta.total,
                  limit: reviewsQuery.data.meta.limit,
                  offset: reviewsQuery.data.meta.offset,
                  onOffsetChange: setOffset,
                }
              : undefined
          }
        />
      )}

      {tab === "comments" && (
        <AdminDataTable
          caption="Daftar komentar paragraf"
          columns={commentColumns}
          rows={commentsQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={commentsQuery.isLoading}
          emptyTitle="Belum ada komentar paragraf"
          pagination={
            commentsQuery.data
              ? {
                  total: commentsQuery.data.meta.total,
                  limit: commentsQuery.data.meta.limit,
                  offset: commentsQuery.data.meta.offset,
                  onOffsetChange: setOffset,
                }
              : undefined
          }
        />
      )}

      {tab === "posts" && (
        <AdminDataTable
          caption="Daftar postingan feed publik"
          columns={postColumns}
          rows={postsQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={postsQuery.isLoading}
          emptyTitle="Belum ada postingan publik"
          pagination={
            postsQuery.data
              ? {
                  total: postsQuery.data.meta.total,
                  limit: postsQuery.data.meta.limit,
                  offset: postsQuery.data.meta.offset,
                  onOffsetChange: setOffset,
                }
              : undefined
          }
        />
      )}

      <dialog
        ref={dialogRef}
        onCancel={(e) => {
          e.preventDefault();
          setTarget(null);
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) setTarget(null);
        }}
        className="m-auto w-[min(92vw,440px)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        {target && (
          <form onSubmit={handleConfirm} className="p-5 sm:p-6 space-y-4">
            <h3 className="font-serif text-lg font-bold">
              Konfirmasi Moderasi Konten
            </h3>
            <p className="text-xs text-muted-foreground">
              Tindakan pada <strong>{target.label}</strong> akan dicatat di Log
              Audit.
            </p>
            <div>
              <label
                htmlFor="mod-reason"
                className="block text-xs font-semibold mb-1"
              >
                Alasan moderasi (wajib, minimal 5 karakter)
              </label>
              <textarea
                id="mod-reason"
                rows={3}
                required
                minLength={5}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Contoh: Spam tautan eksternal atau pelanggaran hak cipta..."
                className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm"
              />
            </div>
            {errorMsg && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {errorMsg}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTarget(null)}
                className="min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-10 rounded-xl bg-red-600 px-4 text-xs font-semibold text-white cursor-pointer"
              >
                Konfirmasi
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
