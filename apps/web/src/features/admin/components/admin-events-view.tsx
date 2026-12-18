import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Link } from "@tanstack/react-router";
import {
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flag,
  RefreshCw,
  RotateCcw,
  Search,
  X,
  XCircle,
} from "lucide-react";
import { roleHasPermission } from "@starter/shared/permissions";
import type {
  AdminEventReportRowDto,
  AdminEventRowDto,
} from "@starter/shared/types";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { VerifiedBadge } from "@/components/profile/verified-badge";
import { BookCover } from "@/features/books/components/book-cover";
import {
  adminBadgeToneClass,
  formatDateTimeId,
} from "../admin-finance-formatters";
import {
  formatEventFormatLabel,
  formatEventStatus,
  formatReportStatus,
  getOperationsErrorMessage,
} from "../admin-operations-formatters";
import {
  useAdminEventReports,
  useAdminEvents,
  useModerateAdminEvent,
  useResolveAdminEventReport,
} from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";

export type AdminEventsSubTab = "events" | "reports";
export type AdminEventStatusFilter =
  "all" | "draft" | "pending_review" | "published" | "canceled" | "completed";
export type AdminEventFormatFilter = "all" | "offline" | "online" | "hybrid";
export type AdminEventReportStatusFilter =
  "all" | "open" | "resolved" | "dismissed";

export type AdminEventsSearchState = {
  subtab?: AdminEventsSubTab;
  status?: AdminEventStatusFilter;
  format?: AdminEventFormatFilter;
  reportStatus?: AdminEventReportStatusFilter;
  q?: string;
  offset?: number;
};

type AdminEventsViewProps = {
  currentUserRole: string | null | undefined;
  search: AdminEventsSearchState;
  onSearchChange: (patch: Partial<AdminEventsSearchState>) => void;
};

const SUB_TABS: ReadonlyArray<{ id: AdminEventsSubTab; label: string }> = [
  { id: "events", label: "Direktori & Kurasi Acara" },
  { id: "reports", label: "Kotak Masuk Laporan Acara" },
];

export function AdminEventsView({
  currentUserRole,
  search,
  onSearchChange,
}: AdminEventsViewProps) {
  const canManage = roleHasPermission(currentUserRole, {
    events: ["manage-any"],
  });

  const subTab: AdminEventsSubTab = search.subtab ?? "events";
  const eventStatus: AdminEventStatusFilter = search.status ?? "all";
  const eventFormat: AdminEventFormatFilter = search.format ?? "all";
  const reportStatus: AdminEventReportStatusFilter =
    search.reportStatus ?? "open";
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
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [eventAction, setEventAction] = useState<{
    row: AdminEventRowDto;
    status: "published" | "canceled";
  } | null>(null);
  const [reportAction, setReportAction] = useState<{
    row: AdminEventReportRowDto;
    status: "resolved" | "dismissed";
  } | null>(null);
  const [reason, setReason] = useState("");
  const [cancelEventOnResolve, setCancelEventOnResolve] = useState(false);

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const dialogTitleId = useId();
  const reasonFieldId = useId();
  const searchFieldId = useId();

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === appliedSearch) return;
    const timer = window.setTimeout(() => {
      onSearchChange({ q: trimmed || undefined, offset: 0 });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, appliedSearch, onSearchChange]);

  const eventsQuery = useAdminEvents(
    {
      status: eventStatus,
      format: eventFormat,
      search: appliedSearch || undefined,
      limit: 25,
      offset,
    },
    { enabled: subTab === "events" },
  );

  // Lightweight summary fetch when deep-linked directly into the reports tab
  const eventsSummaryFallbackQuery = useAdminEvents(
    { status: "all", format: "all", limit: 1, offset: 0 },
    { enabled: subTab === "reports" },
  );

  const reportsQuery = useAdminEventReports(
    {
      status: reportStatus,
      search: appliedSearch || undefined,
      limit: 25,
      offset,
    },
    { enabled: subTab === "reports" },
  );

  const moderateEventMutation = useModerateAdminEvent();
  const resolveReportMutation = useResolveAdminEventReport();

  const summary = eventsQuery.data?.summary ??
    eventsSummaryFallbackQuery.data?.summary ?? {
      totalEvents: 0,
      pendingReviewCount: 0,
      publishedCount: 0,
      canceledCount: 0,
      openReportsCount: 0,
    };

  const dialogOpen = Boolean(eventAction || reportAction);
  const isSubmitting =
    moderateEventMutation.isPending || resolveReportMutation.isPending;

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (dialogOpen) {
      if (!dlg.open) dlg.showModal();
      window.requestAnimationFrame(() => cancelBtnRef.current?.focus());
    } else if (dlg.open) {
      dlg.close();
    }
  }, [dialogOpen]);

  const closeDialog = () => {
    if (isSubmitting) return;
    setEventAction(null);
    setReportAction(null);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      if (eventAction) {
        await moderateEventMutation.mutateAsync({
          eventId: eventAction.row.id,
          input: { status: eventAction.status, reason: reason.trim() },
        });
        setFeedback(
          `Acara "${eventAction.row.title}" berhasil diubah menjadi ${eventAction.status === "published" ? "Tayang" : "Dibatalkan"}.`,
        );
        setEventAction(null);
      } else if (reportAction) {
        await resolveReportMutation.mutateAsync({
          reportId: reportAction.row.id,
          input: {
            status: reportAction.status,
            cancelEvent:
              reportAction.status === "resolved" && cancelEventOnResolve,
            resolutionNote: reason.trim(),
          },
        });
        setFeedback(
          reportAction.status === "resolved"
            ? cancelEventOnResolve
              ? "Laporan diselesaikan dan acara terkait telah dibatalkan."
              : "Laporan acara berhasil diselesaikan."
            : "Laporan acara ditandai diabaikan.",
        );
        setReportAction(null);
      }
      setReason("");
      setCancelEventOnResolve(false);
    } catch (err) {
      setErrorMsg(
        getOperationsErrorMessage(err, "Gagal memproses tindakan acara."),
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

  const hasActiveFilter =
    Boolean(appliedSearch) ||
    (subTab === "events" && (eventStatus !== "all" || eventFormat !== "all")) ||
    (subTab === "reports" && reportStatus !== "open");

  const isRefreshing =
    subTab === "events" ? eventsQuery.isFetching : reportsQuery.isFetching;

  const eventColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminEventRowDto>>
  >(
    () => [
      {
        id: "title",
        header: "Acara & Penyelenggara",
        render: (row) => (
          <div className="flex items-start gap-3 min-w-[260px]">
            <EntityAvatar
              src={row.calendarAvatarUrl}
              name={row.calendarName}
              size="sm"
              shape="rounded"
            />
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5">
                <a
                  href={`/events/${encodeURIComponent(row.slug)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-foreground hover:underline inline-flex items-center gap-1 max-w-[280px] truncate"
                >
                  <span className="truncate">{row.title}</span>
                  <ExternalLink
                    className="size-3 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </a>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <Link
                  to="/admin/partners"
                  search={{
                    pillar: "communities",
                    partnerId: row.calendarId,
                  }}
                  className="inline-flex items-center gap-1 font-medium text-foreground/85 hover:underline"
                >
                  <span>{row.calendarName}</span>
                  {row.calendarVerificationStatus === "verified" && (
                    <VerifiedBadge entityType="community" size="xs" />
                  )}
                </Link>
                <span aria-hidden="true">·</span>
                <span>{formatEventFormatLabel(row.format)}</span>
                <span aria-hidden="true">·</span>
                <span>{row.locationCity || "Daring"}</span>
              </div>
              {row.bookTitle && (
                <div className="flex items-center gap-2 pt-0.5">
                  <BookCover
                    book={{
                      title: row.bookTitle,
                      author: row.calendarName,
                      coverUrl: row.bookCoverUrl,
                    }}
                    className="w-5 shrink-0"
                    decorative
                  />
                  <span className="text-[11px] text-muted-foreground truncate max-w-[240px]">
                    Bedah buku: {row.bookTitle}
                  </span>
                </div>
              )}
            </div>
          </div>
        ),
      },
      {
        id: "schedule",
        header: "Jadwal",
        render: (row) => (
          <span className="font-mono text-xs tabular-nums text-muted-foreground whitespace-nowrap">
            {formatDateTimeId(row.startAt)}
          </span>
        ),
      },
      {
        id: "rsvp",
        header: "RSVP / Hadir",
        align: "right",
        numeric: true,
        render: (row) => (
          <span className="font-mono text-xs tabular-nums text-foreground">
            {row.rsvpCount} / {row.checkinCount}
          </span>
        ),
      },
      {
        id: "status",
        header: "Status",
        render: (row) => {
          const meta = formatEventStatus(row.status);
          return (
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${adminBadgeToneClass(meta.tone)}`}
              >
                {meta.label}
              </span>
              {row.openReportsCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onSearchChange({
                      subtab: "reports",
                      reportStatus: "open",
                      q: row.title,
                      offset: 0,
                    })
                  }
                  className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold cursor-pointer hover:opacity-85 ${adminBadgeToneClass("danger")}`}
                  title="Lihat laporan terbuka untuk acara ini"
                >
                  <Flag className="size-3" aria-hidden="true" />
                  <span className="font-mono tabular-nums">
                    {row.openReportsCount} laporan
                  </span>
                </button>
              )}
            </div>
          );
        },
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) =>
          canManage ? (
            <div className="inline-flex items-center justify-end gap-2">
              {row.status !== "published" && row.status !== "completed" && (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setReason("");
                    setEventAction({ row, status: "published" });
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-foreground px-3.5 text-xs font-semibold text-background hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  <span>Tayangkan</span>
                </button>
              )}
              {row.status !== "canceled" && row.status !== "completed" && (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setReason("");
                    setEventAction({ row, status: "canceled" });
                  }}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold hover:opacity-85 focus-visible:outline-2 focus-visible:outline-ring cursor-pointer whitespace-nowrap ${adminBadgeToneClass("danger")}`}
                >
                  <XCircle className="size-3.5" aria-hidden="true" />
                  <span>Batalkan</span>
                </button>
              )}
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">Hanya baca</span>
          ),
      },
    ],
    [canManage, onSearchChange],
  );

  const reportColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminEventReportRowDto>>
  >(
    () => [
      {
        id: "event",
        header: "Acara & Pelapor",
        render: (row) => {
          const eventMeta = formatEventStatus(row.eventStatus);
          return (
            <div className="flex items-start gap-3 min-w-[250px]">
              <EntityAvatar
                src={row.reporterAvatarUrl}
                name={row.reporterName}
                size="sm"
              />
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <a
                    href={`/events/${encodeURIComponent(row.eventSlug)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-foreground hover:underline inline-flex items-center gap-1 max-w-[240px] truncate"
                  >
                    <span className="truncate">{row.eventTitle}</span>
                    <ExternalLink
                      className="size-3 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </a>
                  <span
                    className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${adminBadgeToneClass(eventMeta.tone)}`}
                  >
                    {eventMeta.label}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Pelapor:{" "}
                  <span className="font-medium text-foreground">
                    {row.reporterName}
                  </span>
                  {row.reporterUsername ? ` (@${row.reporterUsername})` : ""} ·{" "}
                  <span className="font-mono text-[11px]">
                    {row.reporterEmail}
                  </span>
                </p>
                {row.calendarName && (
                  <p className="text-[11px] text-muted-foreground">
                    Penyelenggara: {row.calendarName}
                  </p>
                )}
              </div>
            </div>
          );
        },
      },
      {
        id: "reason",
        header: "Alasan & Catatan Resolusi",
        render: (row) => (
          <div className="max-w-md space-y-1">
            <p className="text-xs text-foreground leading-relaxed whitespace-pre-line break-words">
              {row.reason}
            </p>
            {row.resolutionNote && (
              <p className="text-[11px] text-muted-foreground rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 py-1.5">
                <strong className="text-foreground">Resolusi:</strong>{" "}
                {row.resolutionNote}
                {row.resolvedByName ? ` (${row.resolvedByName})` : ""}
              </p>
            )}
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
        render: (row) =>
          canManage && row.status === "open" ? (
            <div className="inline-flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setReason("");
                  setCancelEventOnResolve(false);
                  setReportAction({ row, status: "resolved" });
                }}
                className="min-h-11 rounded-xl bg-foreground px-3.5 text-xs font-semibold text-background hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring cursor-pointer whitespace-nowrap"
              >
                Tindak Lanjuti
              </button>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setReason("");
                  setReportAction({ row, status: "dismissed" });
                }}
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer whitespace-nowrap"
              >
                Abaikan
              </button>
            </div>
          ) : row.resolvedAt ? (
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {formatDateTimeId(row.resolvedAt)}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">Hanya baca</span>
          ),
      },
    ],
    [canManage],
  );

  return (
    <div className="space-y-5">
      {/* Intro & Refresh Bar (Shell already renders page H1) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Awasi acara komunitas lintas penyelenggara, kelola kurasi penayangan,
          dan tindak lanjuti laporan pembaca secara teraudit.
        </p>
        <button
          type="button"
          onClick={() => {
            if (subTab === "events") {
              void eventsQuery.refetch();
            } else {
              void Promise.all([
                reportsQuery.refetch(),
                eventsSummaryFallbackQuery.refetch(),
              ]);
            }
          }}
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
            onSearchChange({
              subtab: "events",
              status: "all",
              format: "all",
              offset: 0,
            })
          }
          className={`text-left rounded-2xl border p-4 space-y-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
            subTab === "events" && eventStatus === "all"
              ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50"
              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-foreground/30"
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Calendar className="size-3.5" aria-hidden="true" />
            <span>Total Acara</span>
          </span>
          <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {summary.totalEvents}
          </p>
          <p className="text-xs text-muted-foreground">
            {summary.publishedCount} sedang tayang
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            onSearchChange({
              subtab: "events",
              status: "pending_review",
              offset: 0,
            })
          }
          className={`text-left rounded-2xl border p-4 space-y-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
            subTab === "events" && eventStatus === "pending_review"
              ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50"
              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-foreground/30"
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Clock
              className="size-3.5 text-[var(--color-accent)]"
              aria-hidden="true"
            />
            <span>Menunggu Kurasi</span>
          </span>
          <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {summary.pendingReviewCount}
          </p>
          <p className="text-xs text-muted-foreground">Perlu tinjauan tayang</p>
        </button>

        <button
          type="button"
          onClick={() =>
            onSearchChange({
              subtab: "reports",
              reportStatus: "open",
              offset: 0,
            })
          }
          className={`text-left rounded-2xl border p-4 space-y-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
            subTab === "reports" && reportStatus === "open"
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
          <p className="text-xs text-muted-foreground">Antrean tindak lanjut</p>
        </button>

        <button
          type="button"
          onClick={() =>
            onSearchChange({
              subtab: "events",
              status: "canceled",
              offset: 0,
            })
          }
          className={`text-left rounded-2xl border p-4 space-y-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
            subTab === "events" && eventStatus === "canceled"
              ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50"
              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-foreground/30"
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <XCircle className="size-3.5" aria-hidden="true" />
            <span>Acara Dibatalkan</span>
          </span>
          <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {summary.canceledCount}
          </p>
          <p className="text-xs text-muted-foreground">
            Dinonaktifkan atau batal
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
        aria-label="Submodul agenda dan laporan acara"
        className="flex flex-nowrap items-center gap-6 overflow-x-auto border-b border-[var(--color-rule)]"
      >
        {SUB_TABS.map((item, idx) => {
          const active = subTab === item.id;
          const badgeCount =
            item.id === "events"
              ? summary.pendingReviewCount
              : summary.openReportsCount;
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
              {badgeCount > 0 && (
                <span
                  className={`rounded-full border px-2 py-0.5 font-mono text-[11px] tabular-nums ${adminBadgeToneClass(
                    item.id === "reports" ? "danger" : "warning",
                  )}`}
                >
                  {badgeCount}
                </span>
              )}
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

      {/* Unified Search & Filter Bar */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-md">
          <label htmlFor={searchFieldId} className="sr-only">
            {subTab === "events"
              ? "Cari judul acara, komunitas, atau kota"
              : "Cari judul acara, pelapor, atau isi laporan"}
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
            placeholder={
              subTab === "events"
                ? "Cari judul acara, penyelenggara, atau kota..."
                : "Cari acara, nama pelapor, atau alasan laporan..."
            }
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
          {subTab === "events" ? (
            <>
              <select
                aria-label="Filter status acara"
                value={eventStatus}
                onChange={(e) =>
                  onSearchChange({
                    status: e.target.value as AdminEventStatusFilter,
                    offset: 0,
                  })
                }
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <option value="all">Semua Status</option>
                <option value="pending_review">Menunggu Kurasi</option>
                <option value="published">Tayang</option>
                <option value="draft">Draf</option>
                <option value="canceled">Dibatalkan</option>
                <option value="completed">Selesai</option>
              </select>

              <select
                aria-label="Filter format acara"
                value={eventFormat}
                onChange={(e) =>
                  onSearchChange({
                    format: e.target.value as AdminEventFormatFilter,
                    offset: 0,
                  })
                }
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <option value="all">Semua Format</option>
                <option value="offline">Luring</option>
                <option value="online">Daring</option>
                <option value="hybrid">Hibrida</option>
              </select>
            </>
          ) : (
            <select
              aria-label="Filter status laporan"
              value={reportStatus}
              onChange={(e) =>
                onSearchChange({
                  reportStatus: e.target.value as AdminEventReportStatusFilter,
                  offset: 0,
                })
              }
              className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <option value="open">Laporan Terbuka</option>
              <option value="resolved">Diselesaikan</option>
              <option value="dismissed">Diabaikan</option>
              <option value="all">Semua Status</option>
            </select>
          )}

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                onSearchChange({
                  status: "all",
                  format: "all",
                  reportStatus: "open",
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

      {/* Main Data Table */}
      {subTab === "events" ? (
        <AdminDataTable
          caption="Direktori acara komunitas"
          columns={eventColumns}
          rows={eventsQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={eventsQuery.isLoading}
          isError={eventsQuery.isError}
          errorMessage={
            eventsQuery.error
              ? getOperationsErrorMessage(
                  eventsQuery.error,
                  "Daftar acara gagal dimuat.",
                )
              : undefined
          }
          onRetry={() => void eventsQuery.refetch()}
          emptyTitle="Belum ada acara yang cocok"
          emptyDescription="Coba ganti filter status, format, atau kata kunci pencarian."
          pagination={
            eventsQuery.data
              ? {
                  total: eventsQuery.data.meta.total,
                  limit: eventsQuery.data.meta.limit,
                  offset: eventsQuery.data.meta.offset,
                  onOffsetChange: (nextOffset) =>
                    onSearchChange({ offset: nextOffset }),
                }
              : undefined
          }
        />
      ) : (
        <AdminDataTable
          caption="Daftar laporan penyalahgunaan acara"
          columns={reportColumns}
          rows={reportsQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={reportsQuery.isLoading}
          isError={reportsQuery.isError}
          errorMessage={
            reportsQuery.error
              ? getOperationsErrorMessage(
                  reportsQuery.error,
                  "Daftar laporan acara gagal dimuat.",
                )
              : undefined
          }
          onRetry={() => void reportsQuery.refetch()}
          emptyTitle="Tidak ada laporan acara pada filter ini"
          emptyDescription="Antrean laporan bersih atau coba ganti filter status."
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

      {/* Confirmation Native Dialog */}
      <dialog
        ref={dialogRef}
        aria-labelledby={dialogTitleId}
        onCancel={(e) => {
          e.preventDefault();
          closeDialog();
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) {
            closeDialog();
          }
        }}
        className="m-auto w-[min(92vw,480px)] max-h-[90vh] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-xl backdrop:bg-black/55"
      >
        {dialogOpen && (
          <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <h2
                id={dialogTitleId}
                className="font-serif text-lg font-bold text-foreground"
              >
                {eventAction
                  ? eventAction.status === "published"
                    ? "Tayangkan Acara"
                    : "Batalkan Acara"
                  : reportAction?.status === "resolved"
                    ? "Tindak Lanjuti Laporan Acara"
                    : "Abaikan Laporan Acara"}
              </h2>
              <p className="text-xs text-muted-foreground">
                {eventAction
                  ? `Tindakan untuk "${eventAction.row.title}" akan tercatat di log audit.`
                  : `Laporan terhadap "${reportAction?.row.eventTitle}" oleh ${reportAction?.row.reporterName}.`}
              </p>
            </div>

            {reportAction?.status === "resolved" &&
              reportAction.row.eventStatus !== "canceled" && (
                <label className="flex items-start gap-2.5 rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)]/60 p-3 text-xs font-medium text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cancelEventOnResolve}
                    onChange={(e) => setCancelEventOnResolve(e.target.checked)}
                    className="mt-0.5 size-4 accent-[var(--color-error)]"
                  />
                  <span>
                    Sekaligus batalkan penayangan acara ini agar pendaftaran
                    ditutup dan tautan lokasi disembunyikan.
                  </span>
                </label>
              )}

            <div className="space-y-1.5">
              <label
                htmlFor={reasonFieldId}
                className="block text-xs font-semibold text-foreground"
              >
                Catatan keputusan audit (wajib, minimal 5 karakter)
              </label>
              <textarea
                id={reasonFieldId}
                rows={3}
                required
                minLength={5}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Tuliskan dasar keputusan moderasi secara ringkas..."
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
                ref={cancelBtnRef}
                type="button"
                disabled={isSubmitting}
                onClick={closeDialog}
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className={`min-h-11 rounded-xl px-4 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-ring cursor-pointer disabled:opacity-50 ${
                  eventAction?.status === "canceled" || cancelEventOnResolve
                    ? "bg-[var(--color-error)] text-white hover:opacity-90"
                    : "bg-foreground text-background hover:opacity-90"
                }`}
              >
                {isSubmitting ? "Menyimpan..." : "Simpan Keputusan"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
