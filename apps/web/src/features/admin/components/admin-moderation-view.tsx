import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  Flag,
  MessageSquare,
  Newspaper,
  RefreshCw,
  RotateCcw,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { roleHasPermission } from "@starter/shared/permissions";
import type {
  AdminBookReviewModerationRowDto,
  AdminContentReportRowDto,
  AdminCreatorPostModerationRowDto,
  AdminFeedModerationKind,
  AdminParagraphCommentModerationRowDto,
} from "@starter/shared/types";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { VerifiedBadge } from "@/components/profile/verified-badge";
import { BookCover } from "@/features/books/components/book-cover";
import {
  adminBadgeToneClass,
  formatDateTimeId,
} from "../admin-finance-formatters";
import {
  formatContentReportReason,
  formatContentReportTargetType,
  formatEditionTierLabel,
  formatFeedPostType,
  formatReportStatus,
  getOperationsErrorMessage,
} from "../admin-operations-formatters";
import {
  useAdminModerationComments,
  useAdminModerationPosts,
  useAdminModerationReports,
  useAdminModerationReviews,
  useAdminModerationSummary,
  useDeleteAdminModerationComment,
  useDeleteAdminModerationReview,
  useResolveAdminModerationReport,
  useUnpublishAdminFeedItem,
} from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";

export type AdminModerationSubTab =
  "reports" | "reviews" | "comments" | "posts";
export type AdminContentReportStatusFilter =
  "all" | "open" | "resolved" | "dismissed";
export type AdminContentReportTargetFilter =
  "all" | "post" | "reply" | "quote" | "session";
export type AdminFeedKindFilter =
  "all" | "note" | "article" | "quote" | "session";

export type AdminModerationSearchState = {
  subtab?: AdminModerationSubTab;
  status?: AdminContentReportStatusFilter;
  targetType?: AdminContentReportTargetFilter;
  postKind?: AdminFeedKindFilter;
  maxRating?: number;
  from?: string;
  to?: string;
  q?: string;
  offset?: number;
};

type AdminModerationViewProps = {
  currentUserRole: string | null | undefined;
  search: AdminModerationSearchState;
  onSearchChange: (patch: Partial<AdminModerationSearchState>) => void;
};

type ModerationActionTarget =
  | {
      kind: "report";
      row: AdminContentReportRowDto;
      decision: "resolved" | "dismissed";
    }
  | { kind: "review"; row: AdminBookReviewModerationRowDto }
  | { kind: "comment"; row: AdminParagraphCommentModerationRowDto }
  | {
      kind: "feed";
      row: AdminCreatorPostModerationRowDto;
      feedKind: AdminFeedModerationKind;
    };

type InspectedItem =
  | { kind: "report"; row: AdminContentReportRowDto }
  | { kind: "review"; row: AdminBookReviewModerationRowDto }
  | { kind: "comment"; row: AdminParagraphCommentModerationRowDto }
  | { kind: "feed"; row: AdminCreatorPostModerationRowDto };

const SUB_TABS: ReadonlyArray<{ id: AdminModerationSubTab; label: string }> = [
  { id: "reports", label: "Laporan Konten" },
  { id: "reviews", label: "Ulasan Buku" },
  { id: "comments", label: "Komentar Paragraf" },
  { id: "posts", label: "Postingan Feed Publik" },
];

function getFeedPreviewText(row: AdminCreatorPostModerationRowDto): string {
  const candidates = [row.title, row.bodyText, row.excerpt];
  for (const text of candidates) {
    const cleaned = (text ?? "").trim();
    if (cleaned) return cleaned;
  }
  return "Konten tanpa teks";
}

export function AdminModerationView({
  currentUserRole,
  search,
  onSearchChange,
}: AdminModerationViewProps) {
  const canManage = roleHasPermission(currentUserRole, {
    moderation: ["manage"],
  });

  const subTab: AdminModerationSubTab = search.subtab ?? "reports";
  const reportStatus: AdminContentReportStatusFilter = search.status ?? "open";
  const targetType: AdminContentReportTargetFilter = search.targetType ?? "all";
  const postKind: AdminFeedKindFilter = search.postKind ?? "all";
  const maxRating = search.maxRating;
  const fromDate = search.from ?? "";
  const toDate = search.to ?? "";
  const appliedSearch = (search.q ?? "").trim();
  const offset = search.offset ?? 0;

  const rawSearchQ = search.q ?? "";
  const [searchDraft, setSearchDraft] = useState<{
    source: string;
    text: string;
  }>({ source: rawSearchQ, text: rawSearchQ });
  const searchInput =
    searchDraft.source === rawSearchQ ? searchDraft.text : rawSearchQ;
  const setSearchInput = (next: string) =>
    setSearchDraft({ source: rawSearchQ, text: next });
  const [actionTarget, setActionTarget] =
    useState<ModerationActionTarget | null>(null);
  const [inspected, setInspected] = useState<InspectedItem | null>(null);
  const [reason, setReason] = useState("");
  const [removeTargetOnResolve, setRemoveTargetOnResolve] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const actionDialogRef = useRef<HTMLDialogElement | null>(null);
  const actionCancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const inspectDialogRef = useRef<HTMLDialogElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const searchFieldId = useId();
  const actionTitleId = useId();
  const reasonFieldId = useId();
  const inspectTitleId = useId();

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === appliedSearch) return;
    const timer = window.setTimeout(() => {
      onSearchChange({ q: trimmed || undefined, offset: 0 });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, appliedSearch, onSearchChange]);

  const summaryQuery = useAdminModerationSummary();

  const reportsQuery = useAdminModerationReports(
    {
      status: reportStatus,
      targetType,
      search: appliedSearch || undefined,
      limit: 25,
      offset,
    },
    { enabled: subTab === "reports" },
  );

  const reviewsQuery = useAdminModerationReviews(
    {
      search: appliedSearch || undefined,
      maxRating,
      from: fromDate || undefined,
      to: toDate || undefined,
      limit: 25,
      offset,
    },
    { enabled: subTab === "reviews" },
  );

  const commentsQuery = useAdminModerationComments(
    {
      search: appliedSearch || undefined,
      from: fromDate || undefined,
      to: toDate || undefined,
      limit: 25,
      offset,
    },
    { enabled: subTab === "comments" },
  );

  const postsQuery = useAdminModerationPosts(
    {
      search: appliedSearch || undefined,
      postKind,
      limit: 25,
      offset,
    },
    { enabled: subTab === "posts" },
  );

  const resolveReportMutation = useResolveAdminModerationReport();
  const deleteReviewMutation = useDeleteAdminModerationReview();
  const deleteCommentMutation = useDeleteAdminModerationComment();
  const unpublishFeedMutation = useUnpublishAdminFeedItem();

  const isMutating =
    resolveReportMutation.isPending ||
    deleteReviewMutation.isPending ||
    deleteCommentMutation.isPending ||
    unpublishFeedMutation.isPending;

  useEffect(() => {
    const dlg = actionDialogRef.current;
    if (!dlg) return;
    if (actionTarget) {
      if (!dlg.open) dlg.showModal();
      window.requestAnimationFrame(() => actionCancelBtnRef.current?.focus());
    } else if (dlg.open) {
      dlg.close();
    }
  }, [actionTarget]);

  useEffect(() => {
    const dlg = inspectDialogRef.current;
    if (!dlg) return;
    if (inspected) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [inspected]);

  const summary = summaryQuery.data ?? {
    openReportsCount: 0,
    reviewsCount: 0,
    commentsCount: 0,
    publishedFeedCount: 0,
  };

  const closeActionDialog = () => {
    if (isMutating) return;
    setActionTarget(null);
    setErrorMsg(null);
  };

  const handleConfirmAction = async (e: FormEvent) => {
    e.preventDefault();
    if (!actionTarget) return;
    setErrorMsg(null);

    try {
      if (actionTarget.kind === "report") {
        await resolveReportMutation.mutateAsync({
          reportId: actionTarget.row.id,
          input: {
            status: actionTarget.decision,
            actionOnTarget:
              actionTarget.decision === "resolved" && removeTargetOnResolve
                ? "unpublish"
                : "none",
            resolutionNote: reason.trim(),
          },
        });
        setFeedback(
          actionTarget.decision === "resolved"
            ? removeTargetOnResolve
              ? "Laporan diselesaikan dan konten target telah diturunkan/dihapus."
              : "Laporan konten berhasil diselesaikan."
            : "Laporan konten ditandai diabaikan.",
        );
      } else if (actionTarget.kind === "review") {
        await deleteReviewMutation.mutateAsync({
          reviewId: actionTarget.row.id,
          input: { reason: reason.trim() },
        });
        setFeedback("Ulasan dihapus dan rating buku otomatis dihitung ulang.");
      } else if (actionTarget.kind === "comment") {
        await deleteCommentMutation.mutateAsync({
          commentId: actionTarget.row.id,
          input: { reason: reason.trim() },
        });
        setFeedback("Komentar paragraf berhasil dihapus.");
      } else {
        await unpublishFeedMutation.mutateAsync({
          itemId: actionTarget.row.id,
          input: { kind: actionTarget.feedKind, reason: reason.trim() },
        });
        setFeedback("Item berhasil diturunkan dari feed publik.");
      }

      setActionTarget(null);
      setInspected(null);
      setReason("");
    } catch (err) {
      setErrorMsg(
        getOperationsErrorMessage(err, "Gagal memproses tindakan moderasi."),
      );
    }
  };

  const handleTabKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    let nextIndex = idx;
    if (e.key === "ArrowRight") {
      nextIndex = (idx + 1) % SUB_TABS.length;
    } else if (e.key === "ArrowLeft") {
      nextIndex = (idx - 1 + SUB_TABS.length) % SUB_TABS.length;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = SUB_TABS.length - 1;
    } else {
      return;
    }
    e.preventDefault();
    const target = SUB_TABS[nextIndex];
    if (target) {
      onSearchChange({ subtab: target.id, offset: 0 });
      tabRefs.current[nextIndex]?.focus();
    }
  };

  const handleRefresh = () => {
    void summaryQuery.refetch();
    if (subTab === "reports") void reportsQuery.refetch();
    if (subTab === "reviews") void reviewsQuery.refetch();
    if (subTab === "comments") void commentsQuery.refetch();
    if (subTab === "posts") void postsQuery.refetch();
  };

  const isRefreshing =
    summaryQuery.isFetching ||
    (subTab === "reports" && reportsQuery.isFetching) ||
    (subTab === "reviews" && reviewsQuery.isFetching) ||
    (subTab === "comments" && commentsQuery.isFetching) ||
    (subTab === "posts" && postsQuery.isFetching);

  const hasActiveFilter =
    Boolean(appliedSearch) ||
    (subTab === "reports" &&
      (reportStatus !== "open" || targetType !== "all")) ||
    (subTab === "reviews" &&
      (maxRating !== undefined || Boolean(fromDate) || Boolean(toDate))) ||
    (subTab === "comments" && (Boolean(fromDate) || Boolean(toDate))) ||
    (subTab === "posts" && postKind !== "all");

  const reportColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminContentReportRowDto>>
  >(
    () => [
      {
        id: "target",
        header: "Konten Target & Penulis",
        render: (row) => {
          const targetMeta = formatContentReportTargetType(row.targetType);
          return (
            <div className="flex items-start gap-3 min-w-[260px] max-w-md">
              <EntityAvatar
                src={row.targetAuthorAvatarUrl}
                name={row.targetAuthorName ?? "Pengguna"}
                size="sm"
              />
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${adminBadgeToneClass(targetMeta.tone)}`}
                  >
                    {targetMeta.label}
                  </span>
                  <span className="font-semibold text-xs text-foreground truncate">
                    {row.targetAuthorName ?? "Konten telah dihapus"}
                  </span>
                  {row.targetAuthorUsername && (
                    <span className="text-[11px] text-muted-foreground">
                      @{row.targetAuthorUsername}
                    </span>
                  )}
                </div>
                <p className="text-xs text-foreground/90 line-clamp-2 leading-relaxed">
                  {row.targetPreview || "Pratinjau target tidak tersedia."}
                </p>
              </div>
            </div>
          );
        },
      },
      {
        id: "reporter",
        header: "Pelapor & Alasan",
        render: (row) => (
          <div className="max-w-xs space-y-1">
            <p className="text-xs font-semibold text-foreground">
              {formatContentReportReason(row.reason)}
            </p>
            {row.details && (
              <p className="text-xs text-muted-foreground line-clamp-2">
                {row.details}
              </p>
            )}
            <p className="text-[11px] text-muted-foreground">
              Pelapor: {row.reporterName} ({row.reporterEmail})
            </p>
          </div>
        ),
      },
      {
        id: "status",
        header: "Status & Waktu",
        render: (row) => {
          const meta = formatReportStatus(row.status);
          return (
            <div className="space-y-1 whitespace-nowrap">
              <span
                className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${adminBadgeToneClass(meta.tone)}`}
              >
                {meta.label}
              </span>
              <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
                {formatDateTimeId(row.createdAt)}
              </p>
            </div>
          );
        },
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) => (
          <div className="inline-flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setInspected({ kind: "report", row })}
              className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
            >
              <Eye className="size-3.5" aria-hidden="true" />
              <span>Tinjau</span>
            </button>
            {canManage && row.status === "open" && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setReason("");
                    setRemoveTargetOnResolve(true);
                    setActionTarget({
                      kind: "report",
                      row,
                      decision: "resolved",
                    });
                  }}
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-foreground px-3 text-xs font-semibold text-background hover:opacity-90 cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  <span>Selesaikan</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setReason("");
                    setRemoveTargetOnResolve(false);
                    setActionTarget({
                      kind: "report",
                      row,
                      decision: "dismissed",
                    });
                  }}
                  className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
                >
                  Abaikan
                </button>
              </>
            )}
          </div>
        ),
      },
    ],
    [canManage],
  );

  const reviewColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminBookReviewModerationRowDto>>
  >(
    () => [
      {
        id: "book",
        header: "Buku & Pembaca",
        render: (row) => (
          <div className="flex items-start gap-3 min-w-[260px]">
            <BookCover
              book={{
                title: row.bookTitle,
                author: row.userName,
                coverUrl: row.bookCoverUrl,
              }}
              className="w-8 shrink-0"
              decorative
            />
            <div className="min-w-0 space-y-1">
              <a
                href={`/books/${encodeURIComponent(row.bookSlug)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-foreground hover:underline block truncate max-w-[260px]"
              >
                {row.bookTitle}
              </a>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <EntityAvatar
                  src={row.userAvatarUrl}
                  name={row.userName}
                  size="xs"
                />
                <span className="font-medium text-foreground">
                  {row.userName}
                </span>
                {row.userUsername && <span>@{row.userUsername}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-foreground">
                  <Star
                    className="size-3 text-[var(--color-accent)] fill-[var(--color-accent)]"
                    aria-hidden="true"
                  />
                  {(row.ratingHalfSteps / 2).toFixed(1)}/5
                </span>
                <span className="rounded-full border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                  {formatEditionTierLabel(row.editionTierReviewed)}
                </span>
                {row.isVerifiedReader && (
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${adminBadgeToneClass("verified")}`}
                  >
                    Pembaca Terverifikasi
                  </span>
                )}
              </div>
            </div>
          </div>
        ),
      },
      {
        id: "content",
        header: "Isi Ulasan",
        render: (row) => (
          <p className="text-xs text-foreground max-w-md line-clamp-3 leading-relaxed">
            {row.content}
          </p>
        ),
      },
      {
        id: "created",
        header: "Waktu",
        render: (row) => (
          <span className="font-mono text-xs tabular-nums text-muted-foreground whitespace-nowrap">
            {formatDateTimeId(row.createdAt)}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) => (
          <div className="inline-flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setInspected({ kind: "review", row })}
              className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
            >
              <Eye className="size-3.5" aria-hidden="true" />
              <span>Tinjau</span>
            </button>
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setReason("");
                  setActionTarget({ kind: "review", row });
                }}
                className={`inline-flex min-h-11 items-center gap-1 rounded-xl border px-3 text-xs font-semibold hover:opacity-85 cursor-pointer ${adminBadgeToneClass("danger")}`}
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                <span>Hapus</span>
              </button>
            )}
          </div>
        ),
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
        header: "Buku, Bab & Pembaca",
        render: (row) => (
          <div className="flex items-start gap-3 min-w-[260px]">
            <BookCover
              book={{
                title: row.bookTitle,
                author: row.userName,
                coverUrl: row.bookCoverUrl,
              }}
              className="w-8 shrink-0"
              decorative
            />
            <div className="min-w-0 space-y-1">
              <p className="font-semibold text-foreground truncate max-w-[260px]">
                {row.bookTitle}
              </p>
              <p className="text-xs text-muted-foreground">
                {row.chapterNumber ? `Bab ${row.chapterNumber} · ` : ""}
                {row.chapterTitle} (Paragraf #{row.paragraphIndex})
              </p>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <EntityAvatar
                  src={row.userAvatarUrl}
                  name={row.userName}
                  size="xs"
                />
                <span className="font-medium text-foreground">
                  {row.userName}
                </span>
                {row.userUsername && <span>@{row.userUsername}</span>}
              </div>
            </div>
          </div>
        ),
      },
      {
        id: "content",
        header: "Komentar",
        render: (row) => (
          <p className="text-xs text-foreground max-w-md line-clamp-3 leading-relaxed">
            {row.content}
          </p>
        ),
      },
      {
        id: "created",
        header: "Waktu",
        render: (row) => (
          <span className="font-mono text-xs tabular-nums text-muted-foreground whitespace-nowrap">
            {formatDateTimeId(row.createdAt)}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) => (
          <div className="inline-flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setInspected({ kind: "comment", row })}
              className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
            >
              <Eye className="size-3.5" aria-hidden="true" />
              <span>Tinjau</span>
            </button>
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setReason("");
                  setActionTarget({ kind: "comment", row });
                }}
                className={`inline-flex min-h-11 items-center gap-1 rounded-xl border px-3 text-xs font-semibold hover:opacity-85 cursor-pointer ${adminBadgeToneClass("danger")}`}
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                <span>Hapus</span>
              </button>
            )}
          </div>
        ),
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
        header: "Penulis & Jenis",
        render: (row) => {
          const typeMeta = formatFeedPostType(row.postType);
          return (
            <div className="flex items-start gap-3 min-w-[220px]">
              <EntityAvatar
                src={row.authorAvatarUrl}
                name={row.authorName}
                size="sm"
              />
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-1">
                  <span className="font-semibold text-foreground truncate max-w-[160px]">
                    {row.authorName}
                  </span>
                  {row.authorIsVerified && (
                    <VerifiedBadge entityType="author" size="xs" />
                  )}
                </div>
                {row.authorUsername && (
                  <p className="text-xs text-muted-foreground">
                    @{row.authorUsername}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${adminBadgeToneClass(typeMeta.tone)}`}
                  >
                    {typeMeta.label}
                  </span>
                  {row.hasSpoiler && (
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${adminBadgeToneClass("warning")}`}
                    >
                      Spoiler
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        id: "excerpt",
        header: "Konten & Buku Terkait",
        render: (row) => (
          <div className="max-w-md space-y-1.5">
            <p className="text-xs text-foreground line-clamp-3 leading-relaxed">
              {getFeedPreviewText(row)}
            </p>
            {row.bookTitle && (
              <div className="flex items-center gap-2">
                <BookCover
                  book={{
                    title: row.bookTitle,
                    author: row.authorName,
                    coverUrl: row.bookCoverUrl,
                  }}
                  className="w-5 shrink-0"
                  decorative
                />
                <span className="text-[11px] text-muted-foreground truncate max-w-[240px]">
                  {row.bookTitle}
                </span>
              </div>
            )}
          </div>
        ),
      },
      {
        id: "created",
        header: "Waktu",
        render: (row) => (
          <span className="font-mono text-xs tabular-nums text-muted-foreground whitespace-nowrap">
            {formatDateTimeId(row.createdAt)}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) => (
          <div className="inline-flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setInspected({ kind: "feed", row })}
              className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
            >
              <Eye className="size-3.5" aria-hidden="true" />
              <span>Tinjau</span>
            </button>
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setReason("");
                  setActionTarget({
                    kind: "feed",
                    row,
                    feedKind: row.kind ?? "creator_post",
                  });
                }}
                className={`inline-flex min-h-11 items-center gap-1 rounded-xl border px-3 text-xs font-semibold hover:opacity-85 cursor-pointer ${adminBadgeToneClass("danger")}`}
              >
                <EyeOff className="size-3.5" aria-hidden="true" />
                <span>Turunkan</span>
              </button>
            )}
          </div>
        ),
      },
    ],
    [canManage],
  );

  return (
    <div className="space-y-5">
      {/* Intro & Refresh */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Tindak lanjuti laporan konten dari pembaca, moderasi ulasan buku,
          komentar paragraf, dan seluruh jenis postingan feed publik secara
          teraudit.
        </p>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={isRefreshing}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 self-start sm:self-auto rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer disabled:opacity-50"
        >
          <RefreshCw
            className={`size-4 ${isRefreshing ? "animate-spin motion-reduce:animate-none" : ""}`}
            aria-hidden="true"
          />
          <span>Muat Ulang</span>
        </button>
      </div>

      {/* 4 Interactive KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() =>
            onSearchChange({ subtab: "reports", status: "open", offset: 0 })
          }
          className={`text-left rounded-2xl border p-4 space-y-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
            subTab === "reports"
              ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50"
              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-foreground/30"
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Flag
              className="size-3.5 text-[var(--color-error)]"
              aria-hidden="true"
            />
            <span>Laporan Terbuka</span>
          </span>
          <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {summary.openReportsCount}
          </p>
          <p className="text-xs text-muted-foreground">Perlu keputusan staf</p>
        </button>

        <button
          type="button"
          onClick={() => onSearchChange({ subtab: "reviews", offset: 0 })}
          className={`text-left rounded-2xl border p-4 space-y-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
            subTab === "reviews"
              ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50"
              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-foreground/30"
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <BookOpen className="size-3.5" aria-hidden="true" />
            <span>Ulasan Buku</span>
          </span>
          <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {summary.reviewsCount}
          </p>
          <p className="text-xs text-muted-foreground">Total ulasan tayang</p>
        </button>

        <button
          type="button"
          onClick={() => onSearchChange({ subtab: "comments", offset: 0 })}
          className={`text-left rounded-2xl border p-4 space-y-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
            subTab === "comments"
              ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50"
              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-foreground/30"
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <MessageSquare className="size-3.5" aria-hidden="true" />
            <span>Komentar Paragraf</span>
          </span>
          <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {summary.commentsCount}
          </p>
          <p className="text-xs text-muted-foreground">Diskusi di E-Reader</p>
        </button>

        <button
          type="button"
          onClick={() => onSearchChange({ subtab: "posts", offset: 0 })}
          className={`text-left rounded-2xl border p-4 space-y-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
            subTab === "posts"
              ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50"
              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-foreground/30"
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Newspaper className="size-3.5" aria-hidden="true" />
            <span>Feed Publik</span>
          </span>
          <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {summary.publishedFeedCount}
          </p>
          <p className="text-xs text-muted-foreground">
            Catatan, artikel, kutipan, sesi
          </p>
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm ${adminBadgeToneClass("success")}`}
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Tutup pemberitahuan"
            className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Single-Row Underline Tabs */}
      <div
        role="tablist"
        aria-label="Kategori moderasi konten"
        className="flex flex-nowrap items-center gap-6 overflow-x-auto border-b border-[var(--color-rule)]"
      >
        {SUB_TABS.map((item, idx) => {
          const active = subTab === item.id;
          const count =
            item.id === "reports"
              ? summary.openReportsCount
              : item.id === "reviews"
                ? summary.reviewsCount
                : item.id === "comments"
                  ? summary.commentsCount
                  : summary.publishedFeedCount;
          return (
            <button
              key={item.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              onClick={() => onSearchChange({ subtab: item.id, offset: 0 })}
              className={`relative inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap px-1 pb-2.5 text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                active
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span>{item.label}</span>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[11px] tabular-nums ${adminBadgeToneClass(
                  item.id === "reports" && count > 0 ? "danger" : "neutral",
                )}`}
              >
                {count}
              </span>
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[3px] rounded-t-full bg-[var(--color-accent)]"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Unified Search & Contextual Filters */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-md">
          <label htmlFor={searchFieldId} className="sr-only">
            Cari isi konten, judul buku, atau penulis
          </label>
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id={searchFieldId}
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Cari isi teks, judul buku, @username, atau pelapor..."
            className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] pl-10 pr-10 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                onSearchChange({ q: undefined, offset: 0 });
              }}
              aria-label="Hapus pencarian"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subTab === "reports" && (
            <>
              <select
                aria-label="Filter status laporan konten"
                value={reportStatus}
                onChange={(e) =>
                  onSearchChange({
                    status: e.target.value as AdminContentReportStatusFilter,
                    offset: 0,
                  })
                }
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium text-foreground"
              >
                <option value="open">Laporan Terbuka</option>
                <option value="resolved">Diselesaikan</option>
                <option value="dismissed">Diabaikan</option>
                <option value="all">Semua Status</option>
              </select>

              <select
                aria-label="Filter jenis target laporan"
                value={targetType}
                onChange={(e) =>
                  onSearchChange({
                    targetType: e.target
                      .value as AdminContentReportTargetFilter,
                    offset: 0,
                  })
                }
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium text-foreground"
              >
                <option value="all">Semua Target</option>
                <option value="post">Postingan</option>
                <option value="reply">Balasan</option>
                <option value="quote">Kutipan Buku</option>
                <option value="session">Sesi Baca</option>
              </select>
            </>
          )}

          {subTab === "reviews" && (
            <select
              aria-label="Filter batas rating ulasan"
              value={maxRating ? String(maxRating) : ""}
              onChange={(e) =>
                onSearchChange({
                  maxRating: e.target.value
                    ? Number(e.target.value)
                    : undefined,
                  offset: 0,
                })
              }
              className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium text-foreground"
            >
              <option value="">Semua Rating</option>
              <option value="1">Rating 1 bintang</option>
              <option value="2">Rating maks. 2 bintang</option>
              <option value="3">Rating maks. 3 bintang</option>
              <option value="4">Rating maks. 4 bintang</option>
            </select>
          )}

          {(subTab === "reviews" || subTab === "comments") && (
            <>
              <input
                type="date"
                aria-label="Dari tanggal"
                value={fromDate}
                onChange={(e) =>
                  onSearchChange({
                    from: e.target.value || undefined,
                    offset: 0,
                  })
                }
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs text-foreground"
              />
              <input
                type="date"
                aria-label="Sampai tanggal"
                value={toDate}
                onChange={(e) =>
                  onSearchChange({
                    to: e.target.value || undefined,
                    offset: 0,
                  })
                }
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs text-foreground"
              />
            </>
          )}

          {subTab === "posts" && (
            <select
              aria-label="Filter jenis postingan feed"
              value={postKind}
              onChange={(e) =>
                onSearchChange({
                  postKind: e.target.value as AdminFeedKindFilter,
                  offset: 0,
                })
              }
              className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium text-foreground"
            >
              <option value="all">Semua Jenis Feed</option>
              <option value="note">Catatan</option>
              <option value="article">Artikel</option>
              <option value="quote">Kutipan Buku</option>
              <option value="session">Sesi Baca</option>
            </select>
          )}

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                onSearchChange({
                  status: "open",
                  targetType: "all",
                  postKind: "all",
                  maxRating: undefined,
                  from: undefined,
                  to: undefined,
                  q: undefined,
                  offset: 0,
                });
              }}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>Atur Ulang</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-Tab Tables */}
      {subTab === "reports" && (
        <AdminDataTable
          caption="Antrean laporan konten dari pembaca"
          columns={reportColumns}
          rows={reportsQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={reportsQuery.isLoading}
          isError={reportsQuery.isError}
          errorMessage={
            reportsQuery.error
              ? getOperationsErrorMessage(
                  reportsQuery.error,
                  "Gagal memuat antrean laporan konten.",
                )
              : undefined
          }
          onRetry={() => void reportsQuery.refetch()}
          emptyTitle="Tidak ada laporan konten pada filter ini"
          emptyDescription="Semua laporan pembaca sudah ditangani atau coba ubah filter status."
          pagination={
            reportsQuery.data
              ? {
                  total: reportsQuery.data.meta.total,
                  limit: reportsQuery.data.meta.limit,
                  offset: reportsQuery.data.meta.offset,
                  onOffsetChange: (nextOffset) =>
                    onSearchChange({ offset: nextOffset }),
                }
              : undefined
          }
        />
      )}

      {subTab === "reviews" && (
        <AdminDataTable
          caption="Daftar ulasan buku"
          columns={reviewColumns}
          rows={reviewsQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={reviewsQuery.isLoading}
          isError={reviewsQuery.isError}
          errorMessage={
            reviewsQuery.error
              ? getOperationsErrorMessage(
                  reviewsQuery.error,
                  "Gagal memuat daftar ulasan buku.",
                )
              : undefined
          }
          onRetry={() => void reviewsQuery.refetch()}
          emptyTitle="Belum ada ulasan buku yang cocok"
          emptyDescription="Coba ubah filter rating, rentang tanggal, atau kata kunci."
          pagination={
            reviewsQuery.data
              ? {
                  total: reviewsQuery.data.meta.total,
                  limit: reviewsQuery.data.meta.limit,
                  offset: reviewsQuery.data.meta.offset,
                  onOffsetChange: (nextOffset) =>
                    onSearchChange({ offset: nextOffset }),
                }
              : undefined
          }
        />
      )}

      {subTab === "comments" && (
        <AdminDataTable
          caption="Daftar komentar paragraf"
          columns={commentColumns}
          rows={commentsQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={commentsQuery.isLoading}
          isError={commentsQuery.isError}
          errorMessage={
            commentsQuery.error
              ? getOperationsErrorMessage(
                  commentsQuery.error,
                  "Gagal memuat komentar paragraf.",
                )
              : undefined
          }
          onRetry={() => void commentsQuery.refetch()}
          emptyTitle="Belum ada komentar paragraf"
          emptyDescription="Belum ada komentar di E-Reader pada filter ini."
          pagination={
            commentsQuery.data
              ? {
                  total: commentsQuery.data.meta.total,
                  limit: commentsQuery.data.meta.limit,
                  offset: commentsQuery.data.meta.offset,
                  onOffsetChange: (nextOffset) =>
                    onSearchChange({ offset: nextOffset }),
                }
              : undefined
          }
        />
      )}

      {subTab === "posts" && (
        <AdminDataTable
          caption="Daftar postingan feed publik"
          columns={postColumns}
          rows={postsQuery.data?.data ?? []}
          getRowKey={(row) => `${row.kind ?? "creator_post"}:${row.id}`}
          isLoading={postsQuery.isLoading}
          isError={postsQuery.isError}
          errorMessage={
            postsQuery.error
              ? getOperationsErrorMessage(
                  postsQuery.error,
                  "Gagal memuat daftar feed publik.",
                )
              : undefined
          }
          onRetry={() => void postsQuery.refetch()}
          emptyTitle="Belum ada postingan feed publik"
          emptyDescription="Coba ubah filter jenis feed atau kata kunci pencarian."
          pagination={
            postsQuery.data
              ? {
                  total: postsQuery.data.meta.total,
                  limit: postsQuery.data.meta.limit,
                  offset: postsQuery.data.meta.offset,
                  onOffsetChange: (nextOffset) =>
                    onSearchChange({ offset: nextOffset }),
                }
              : undefined
          }
        />
      )}

      {/* Slide-Over Content Inspector Drawer */}
      <dialog
        ref={inspectDialogRef}
        aria-labelledby={inspectTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setInspected(null);
        }}
        onClick={(e) => {
          if (e.target === inspectDialogRef.current) setInspected(null);
        }}
        className="ml-auto my-0 mr-0 h-full max-h-none w-[min(100vw,560px)] overflow-hidden border-l border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-2xl backdrop:bg-black/50"
      >
        {inspected && (
          <div className="flex h-full flex-col">
            <header className="flex items-start justify-between gap-3 border-b border-[var(--color-rule)] bg-[var(--color-paper)] px-5 py-4">
              <div>
                <h2
                  id={inspectTitleId}
                  className="font-serif text-lg font-bold text-foreground"
                >
                  {inspected.kind === "report"
                    ? "Detail Laporan Konten"
                    : inspected.kind === "review"
                      ? "Detail Ulasan Buku"
                      : inspected.kind === "comment"
                        ? "Detail Komentar Paragraf"
                        : "Detail Item Feed Publik"}
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Periksa teks lengkap sebelum mengambil keputusan moderasi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspected(null)}
                aria-label="Tutup panel tinjauan konten"
                className="inline-flex size-10 items-center justify-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:bg-muted cursor-pointer"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </header>

            <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4 text-sm">
              {inspected.kind === "report" && (
                <>
                  <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-4 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${adminBadgeToneClass(
                          formatContentReportTargetType(
                            inspected.row.targetType,
                          ).tone,
                        )}`}
                      >
                        {
                          formatContentReportTargetType(
                            inspected.row.targetType,
                          ).label
                        }
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${adminBadgeToneClass(
                          formatReportStatus(inspected.row.status).tone,
                        )}`}
                      >
                        {formatReportStatus(inspected.row.status).label}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Penulis target:{" "}
                      <strong className="text-foreground">
                        {inspected.row.targetAuthorName ?? "Tidak tersedia"}
                      </strong>
                      {inspected.row.targetAuthorUsername
                        ? ` (@${inspected.row.targetAuthorUsername})`
                        : ""}
                    </p>
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
                      {inspected.row.targetPreview ||
                        "Konten target sudah dihapus atau tidak memiliki teks."}
                    </p>
                  </div>

                  <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-4 space-y-2 text-xs">
                    <p className="font-semibold text-foreground">
                      Alasan pelaporan:{" "}
                      {formatContentReportReason(inspected.row.reason)}
                    </p>
                    {inspected.row.details && (
                      <p className="whitespace-pre-wrap text-foreground/90 leading-relaxed">
                        {inspected.row.details}
                      </p>
                    )}
                    <p className="text-muted-foreground">
                      Dilaporkan oleh {inspected.row.reporterName} (
                      {inspected.row.reporterEmail}) pada{" "}
                      {formatDateTimeId(inspected.row.createdAt)}
                    </p>
                    {inspected.row.resolutionNote && (
                      <p className="border-t border-[var(--color-rule)] pt-2 text-muted-foreground">
                        <strong className="text-foreground">
                          Catatan resolusi:
                        </strong>{" "}
                        {inspected.row.resolutionNote}
                        {inspected.row.resolvedByName
                          ? ` (${inspected.row.resolvedByName})`
                          : ""}
                      </p>
                    )}
                  </div>
                </>
              )}

              {inspected.kind === "review" && (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <BookCover
                      book={{
                        title: inspected.row.bookTitle,
                        author: inspected.row.userName,
                        coverUrl: inspected.row.bookCoverUrl,
                      }}
                      className="w-11 shrink-0"
                      decorative
                    />
                    <div>
                      <p className="font-semibold text-foreground">
                        {inspected.row.bookTitle}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Oleh {inspected.row.userName} ({inspected.row.userEmail}
                        ) · Rating{" "}
                        {(inspected.row.ratingHalfSteps / 2).toFixed(1)}/5
                      </p>
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-4 whitespace-pre-wrap break-words leading-relaxed">
                    {inspected.row.content}
                  </div>
                </div>
              )}

              {inspected.kind === "comment" && (
                <div className="space-y-3">
                  <p className="text-xs text-muted-foreground">
                    <strong className="text-foreground">
                      {inspected.row.bookTitle}
                    </strong>{" "}
                    · {inspected.row.chapterTitle} (Paragraf #
                    {inspected.row.paragraphIndex}) · Oleh{" "}
                    {inspected.row.userName} ({inspected.row.userEmail})
                  </p>
                  <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-4 whitespace-pre-wrap break-words leading-relaxed">
                    {inspected.row.content}
                  </div>
                </div>
              )}

              {inspected.kind === "feed" && (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <EntityAvatar
                      src={inspected.row.authorAvatarUrl}
                      name={inspected.row.authorName}
                      size="md"
                    />
                    <div>
                      <p className="font-semibold text-foreground">
                        {inspected.row.authorName}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatFeedPostType(inspected.row.postType).label}
                        {inspected.row.authorUsername
                          ? ` · @${inspected.row.authorUsername}`
                          : ""}{" "}
                        · {formatDateTimeId(inspected.row.createdAt)}
                      </p>
                    </div>
                  </div>
                  {inspected.row.title && (
                    <h3 className="font-serif text-base font-bold text-foreground">
                      {inspected.row.title}
                    </h3>
                  )}
                  <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-4 whitespace-pre-wrap break-words leading-relaxed">
                    {inspected.row.bodyText ||
                      inspected.row.excerpt ||
                      "Konten tanpa teks"}
                  </div>
                </div>
              )}
            </div>

            {canManage && (
              <footer className="border-t border-[var(--color-rule)] bg-[var(--color-paper)] px-5 py-3.5 flex justify-end gap-2">
                {inspected.kind === "report" &&
                  inspected.row.status === "open" && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg(null);
                          setReason("");
                          setRemoveTargetOnResolve(false);
                          setActionTarget({
                            kind: "report",
                            row: inspected.row,
                            decision: "dismissed",
                          });
                        }}
                        className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 text-xs font-semibold cursor-pointer"
                      >
                        Abaikan Laporan
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg(null);
                          setReason("");
                          setRemoveTargetOnResolve(true);
                          setActionTarget({
                            kind: "report",
                            row: inspected.row,
                            decision: "resolved",
                          });
                        }}
                        className="min-h-11 rounded-xl bg-foreground px-4 text-xs font-semibold text-background cursor-pointer"
                      >
                        Selesaikan Laporan
                      </button>
                    </>
                  )}

                {inspected.kind === "review" && (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setReason("");
                      setActionTarget({ kind: "review", row: inspected.row });
                    }}
                    className="min-h-11 rounded-xl bg-[var(--color-error)] px-4 text-xs font-semibold text-white cursor-pointer"
                  >
                    Hapus Ulasan Ini
                  </button>
                )}

                {inspected.kind === "comment" && (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setReason("");
                      setActionTarget({ kind: "comment", row: inspected.row });
                    }}
                    className="min-h-11 rounded-xl bg-[var(--color-error)] px-4 text-xs font-semibold text-white cursor-pointer"
                  >
                    Hapus Komentar Ini
                  </button>
                )}

                {inspected.kind === "feed" && (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setReason("");
                      setActionTarget({
                        kind: "feed",
                        row: inspected.row,
                        feedKind: inspected.row.kind ?? "creator_post",
                      });
                    }}
                    className="min-h-11 rounded-xl bg-[var(--color-error)] px-4 text-xs font-semibold text-white cursor-pointer"
                  >
                    Turunkan dari Feed Publik
                  </button>
                )}
              </footer>
            )}
          </div>
        )}
      </dialog>

      {/* Moderation Confirmation Dialog */}
      <dialog
        ref={actionDialogRef}
        aria-labelledby={actionTitleId}
        onCancel={(e) => {
          e.preventDefault();
          closeActionDialog();
        }}
        onClick={(e) => {
          if (e.target === actionDialogRef.current) closeActionDialog();
        }}
        className="m-auto w-[min(92vw,480px)] max-h-[90vh] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-2xl backdrop:bg-black/55"
      >
        {actionTarget && (
          <form onSubmit={handleConfirmAction} className="p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <h2
                id={actionTitleId}
                className="font-serif text-lg font-bold text-foreground"
              >
                {actionTarget.kind === "report"
                  ? actionTarget.decision === "resolved"
                    ? "Selesaikan Laporan Konten"
                    : "Abaikan Laporan Konten"
                  : actionTarget.kind === "review"
                    ? "Hapus Ulasan Buku"
                    : actionTarget.kind === "comment"
                      ? "Hapus Komentar Paragraf"
                      : "Turunkan Item dari Feed Publik"}
              </h2>
              <p className="text-xs text-muted-foreground">
                Semua keputusan moderasi tercatat permanen di Log Audit.
              </p>
            </div>

            {actionTarget.kind === "report" &&
              actionTarget.decision === "resolved" && (
                <label className="flex items-start gap-2.5 rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)]/60 p-3 text-xs font-medium text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={removeTargetOnResolve}
                    onChange={(e) => setRemoveTargetOnResolve(e.target.checked)}
                    className="mt-0.5 size-4 accent-[var(--color-error)]"
                  />
                  <span>
                    Sekaligus turunkan atau hapus konten target yang dilaporkan
                    dari tampilan publik.
                  </span>
                </label>
              )}

            <div className="space-y-1.5">
              <label
                htmlFor={reasonFieldId}
                className="block text-xs font-semibold text-foreground"
              >
                Alasan moderasi / catatan resolusi (wajib, minimal 5 karakter)
              </label>
              <textarea
                id={reasonFieldId}
                rows={3}
                required
                minLength={5}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Contoh: Spam tautan eksternal, ujaran kebencian, atau pelanggaran hak cipta..."
                className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>

            {errorMsg && (
              <p
                role="alert"
                className={`rounded-xl border px-3 py-2 text-xs font-medium ${adminBadgeToneClass("danger")}`}
              >
                {errorMsg}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                ref={actionCancelBtnRef}
                type="button"
                disabled={isMutating}
                onClick={closeActionDialog}
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isMutating}
                className={`min-h-11 rounded-xl px-4 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                  actionTarget.kind === "report" &&
                  actionTarget.decision === "dismissed"
                    ? "bg-foreground text-background hover:opacity-90"
                    : "bg-[var(--color-error)] text-white hover:opacity-90"
                }`}
              >
                {isMutating ? "Memproses..." : "Konfirmasi Keputusan"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
