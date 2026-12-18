import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  FileSearch,
  LoaderCircle,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserX,
  X,
  XCircle,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from "recharts";
import { decodeZeroWidthFingerprint } from "@starter/shared/drm-steganography";
import { roleHasPermission } from "@starter/shared/permissions";
import type {
  DrmReaderSuspensionDto,
  DrmSecurityEventDto,
  DrmSecurityEventType,
  DrmSecurityRiskLevel,
  DrmSuspensionStatus,
} from "@starter/shared/types";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { BookCover } from "@/features/books/components/book-cover";
import { usePrefersReducedMotion } from "../admin-catalog-partners-formatters";
import {
  adminBadgeToneClass,
  formatDateTimeId,
  triggerFileDownload,
} from "../admin-finance-formatters";
import {
  DRM_EVENT_TYPE_LABELS,
  formatDrmRiskLevel,
  formatDrmSuspensionSource,
  formatDrmSuspensionStatus,
  getOperationsErrorMessage,
} from "../admin-operations-formatters";
import { downloadAdminDrmForensicBundle } from "../api";
import {
  useAdminDrmEvents,
  useAdminDrmSuspensions,
  useAdminDrmTrace,
  useManualFreezeAdminDrmReader,
  useReviewAdminDrmSuspension,
} from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";

export type AdminDrmSearchState = {
  trace?: string;
  suspensionStatus?: "all" | DrmSuspensionStatus;
  suspensionSearch?: string;
  suspensionOffset?: number;
  riskLevel?: "all" | DrmSecurityRiskLevel;
  eventType?: "all" | DrmSecurityEventType;
  q?: string;
  offset?: number;
};

type AdminDrmViewProps = {
  currentUserRole: string | null | undefined;
  search: AdminDrmSearchState;
  onSearchChange: (patch: Partial<AdminDrmSearchState>) => void;
};

const SUSPENSION_TABS: ReadonlyArray<{
  id: "all" | DrmSuspensionStatus;
  label: string;
}> = [
  { id: "all", label: "Semua Status" },
  { id: "appeal_pending", label: "Menunggu Tinjauan" },
  { id: "suspended", label: "Dibekukan" },
  { id: "reinstated", label: "Dipulihkan" },
  { id: "rejected", label: "Banding Ditolak" },
];

const RISK_FILTERS: ReadonlyArray<{
  id: "all" | DrmSecurityRiskLevel;
  label: string;
}> = [
  { id: "all", label: "Semua Risiko" },
  { id: "high", label: "Risiko Tinggi" },
  { id: "medium", label: "Risiko Sedang" },
  { id: "low", label: "Risiko Rendah" },
];

const drmRiskChartConfig = {
  count: {
    label: "Jumlah Insiden",
    theme: { light: "#C93B2B", dark: "#E86354" },
  },
} satisfies ChartConfig;

const RISK_BAR_COLORS = {
  high: "var(--color-error)",
  medium: "var(--color-accent)",
  low: "var(--color-muted)",
} as const;

type FreezeDialogTarget = {
  userId: string;
  userName: string;
  userEmail: string;
  bookSlug?: string | null;
};

type ReviewDialogTarget = {
  suspension: DrmReaderSuspensionDto;
  action: "approve" | "reject";
};

export function AdminDrmView({
  currentUserRole,
  search,
  onSearchChange,
}: AdminDrmViewProps) {
  const canTrace = roleHasPermission(currentUserRole, { drm: ["trace"] });
  const canManage = roleHasPermission(currentUserRole, { drm: ["manage"] });
  const reducedMotion = usePrefersReducedMotion();

  const activeTraceCode = (search.trace ?? "").trim().toUpperCase();
  const suspensionStatus = search.suspensionStatus ?? "all";
  const appliedSuspensionSearch = (search.suspensionSearch ?? "").trim();
  const suspensionOffset = search.suspensionOffset ?? 0;
  const riskFilter = search.riskLevel ?? "all";
  const eventTypeFilter = search.eventType ?? "all";
  const appliedEventSearch = (search.q ?? "").trim();
  const eventOffset = search.offset ?? 0;

  const rawSuspensionSearch = search.suspensionSearch ?? "";
  const rawEventSearch = search.q ?? "";
  const [traceDraft, setTraceDraft] = useState<{
    source: string;
    text: string;
  }>({ source: activeTraceCode, text: activeTraceCode });
  const traceInput =
    traceDraft.source === activeTraceCode ? traceDraft.text : activeTraceCode;
  const setTraceInput = useCallback(
    (next: string) => setTraceDraft({ source: activeTraceCode, text: next }),
    [activeTraceCode],
  );

  const [stegoInput, setStegoInput] = useState("");
  const [stegoStatus, setStegoStatus] = useState<string | null>(null);

  const [suspSearchDraft, setSuspSearchDraft] = useState<{
    source: string;
    text: string;
  }>({ source: rawSuspensionSearch, text: rawSuspensionSearch });
  const suspensionSearchInput =
    suspSearchDraft.source === rawSuspensionSearch
      ? suspSearchDraft.text
      : rawSuspensionSearch;
  const setSuspensionSearchInput = (next: string) =>
    setSuspSearchDraft({ source: rawSuspensionSearch, text: next });

  const [eventSearchDraft, setEventSearchDraft] = useState<{
    source: string;
    text: string;
  }>({ source: rawEventSearch, text: rawEventSearch });
  const eventSearchInput =
    eventSearchDraft.source === rawEventSearch
      ? eventSearchDraft.text
      : rawEventSearch;
  const setEventSearchInput = (next: string) =>
    setEventSearchDraft({ source: rawEventSearch, text: next });
  const [chartOpen, setChartOpen] = useState(false);

  const [feedback, setFeedback] = useState<{
    tone: "success" | "danger";
    text: string;
  } | null>(null);
  const [exportingFormat, setExportingFormat] = useState<"json" | "csv" | null>(
    null,
  );

  // Dialog states
  const [freezeTarget, setFreezeTarget] = useState<FreezeDialogTarget | null>(
    null,
  );
  const [freezeReason, setFreezeReason] = useState("");
  const [reviewTarget, setReviewTarget] = useState<ReviewDialogTarget | null>(
    null,
  );
  const [reviewNote, setReviewNote] = useState("");
  const [dialogError, setDialogError] = useState<string | null>(null);

  const traceSectionRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const dialogCancelRef = useRef<HTMLButtonElement | null>(null);
  const suspTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const dialogTitleId = useId();
  const dialogTextareaId = useId();
  const suspensionSearchId = useId();
  const eventSearchId = useId();

  useEffect(() => {
    const trimmed = suspensionSearchInput.trim();
    if (trimmed === appliedSuspensionSearch) return;
    const timer = window.setTimeout(() => {
      onSearchChange({
        suspensionSearch: trimmed || undefined,
        suspensionOffset: 0,
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [suspensionSearchInput, appliedSuspensionSearch, onSearchChange]);

  useEffect(() => {
    const trimmed = eventSearchInput.trim();
    if (trimmed === appliedEventSearch) return;
    const timer = window.setTimeout(() => {
      onSearchChange({ q: trimmed || undefined, offset: 0 });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [eventSearchInput, appliedEventSearch, onSearchChange]);

  const eventsQuery = useAdminDrmEvents({
    riskLevel: riskFilter,
    eventType: eventTypeFilter,
    search: appliedEventSearch || undefined,
    limit: 25,
    offset: eventOffset,
  });

  const traceQuery = useAdminDrmTrace(activeTraceCode, {
    enabled: canTrace && Boolean(activeTraceCode),
  });

  const suspensionsQuery = useAdminDrmSuspensions({
    status: suspensionStatus,
    search: appliedSuspensionSearch || undefined,
    limit: 25,
    offset: suspensionOffset,
  });

  const reviewSuspensionMutation = useReviewAdminDrmSuspension();
  const manualFreezeMutation = useManualFreezeAdminDrmReader();

  const dialogOpen = Boolean(freezeTarget || reviewTarget);
  const isDialogSubmitting =
    reviewSuspensionMutation.isPending || manualFreezeMutation.isPending;

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (dialogOpen) {
      if (!dlg.open) dlg.showModal();
      window.requestAnimationFrame(() => dialogCancelRef.current?.focus());
    } else if (dlg.open) {
      dlg.close();
    }
  }, [dialogOpen]);

  const summary = eventsQuery.data?.summary ?? {
    totalEvents: 0,
    highRiskCount: 0,
    mediumRiskCount: 0,
    lowRiskCount: 0,
    last24hHighRiskCount: 0,
    uniqueFlaggedUsersCount: 0,
  };

  const suspensionSummary = suspensionsQuery.data?.summary ?? {
    activeSuspendedCount: 0,
    appealPendingCount: 0,
    reinstatedCount: 0,
    rejectedCount: 0,
  };

  const riskChartData = useMemo(
    () => [
      {
        key: "high" as const,
        label: "Risiko Tinggi",
        count: summary.highRiskCount,
      },
      {
        key: "medium" as const,
        label: "Risiko Sedang",
        count: summary.mediumRiskCount,
      },
      {
        key: "low" as const,
        label: "Risiko Rendah",
        count: summary.lowRiskCount,
      },
    ],
    [summary.highRiskCount, summary.mediumRiskCount, summary.lowRiskCount],
  );

  const jumpToTraceCode = useCallback(
    (code: string) => {
      const normalized = code.trim().toUpperCase();
      if (!normalized) return;
      setTraceInput(normalized);
      onSearchChange({ trace: normalized });
      traceSectionRef.current?.scrollIntoView({
        behavior: reducedMotion ? "auto" : "smooth",
        block: "start",
      });
    },
    [onSearchChange, reducedMotion, setTraceInput],
  );

  const handleExportForensic = async (
    watermarkCode: string,
    format: "json" | "csv",
  ) => {
    setFeedback(null);
    setExportingFormat(format);
    try {
      const { blob, filename } = await downloadAdminDrmForensicBundle(
        watermarkCode,
        format,
      );
      triggerFileDownload(blob, filename);
      setFeedback({
        tone: "success",
        text: `Paket bukti forensik ${watermarkCode} (${format.toUpperCase()}) berhasil diunduh dan tercatat di log audit.`,
      });
    } catch (err) {
      setFeedback({
        tone: "danger",
        text: getOperationsErrorMessage(
          err,
          "Gagal mengunduh paket bukti forensik.",
        ),
      });
    } finally {
      setExportingFormat(null);
    }
  };

  const closeDialog = () => {
    if (isDialogSubmitting) return;
    setFreezeTarget(null);
    setReviewTarget(null);
    setDialogError(null);
  };

  const handleDialogSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setDialogError(null);
    try {
      if (freezeTarget) {
        await manualFreezeMutation.mutateAsync({
          userId: freezeTarget.userId,
          reason: freezeReason.trim(),
          bookSlug: freezeTarget.bookSlug || undefined,
        });
        setFeedback({
          tone: "success",
          text: `Akses E-Reader untuk ${freezeTarget.userName} (${freezeTarget.userEmail}) berhasil dibekukan.`,
        });
        setFreezeTarget(null);
        setFreezeReason("");
      } else if (reviewTarget) {
        await reviewSuspensionMutation.mutateAsync({
          id: reviewTarget.suspension.id,
          input: {
            action: reviewTarget.action,
            reviewNote: reviewNote.trim() || undefined,
          },
        });
        setFeedback({
          tone: "success",
          text:
            reviewTarget.action === "approve"
              ? `Akses E-Reader ${reviewTarget.suspension.userName} berhasil dipulihkan.`
              : `Pengajuan banding ${reviewTarget.suspension.userName} ditolak.`,
        });
        setReviewTarget(null);
        setReviewNote("");
      }
    } catch (err) {
      setDialogError(
        getOperationsErrorMessage(
          err,
          "Gagal memproses tindakan keamanan DRM.",
        ),
      );
    }
  };

  const handleSuspensionTabKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    let nextIndex = idx;
    if (e.key === "ArrowRight") {
      nextIndex = (idx + 1) % SUSPENSION_TABS.length;
    } else if (e.key === "ArrowLeft") {
      nextIndex = (idx - 1 + SUSPENSION_TABS.length) % SUSPENSION_TABS.length;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = SUSPENSION_TABS.length - 1;
    } else {
      return;
    }
    e.preventDefault();
    const target = SUSPENSION_TABS[nextIndex];
    if (target) {
      onSearchChange({ suspensionStatus: target.id, suspensionOffset: 0 });
      suspTabRefs.current[nextIndex]?.focus();
    }
  };

  const suspensionColumns = useMemo<
    ReadonlyArray<AdminTableColumn<DrmReaderSuspensionDto>>
  >(
    () => [
      {
        id: "reader",
        header: "Pembaca",
        render: (row) => (
          <div className="flex items-start gap-3 min-w-[220px]">
            <EntityAvatar
              src={row.userAvatarUrl}
              name={row.userName}
              size="sm"
            />
            <div className="min-w-0 space-y-0.5">
              <p className="font-semibold text-foreground truncate max-w-[180px]">
                {row.userName}
              </p>
              {row.username && (
                <p className="text-xs text-muted-foreground">@{row.username}</p>
              )}
              <p className="font-mono text-[11px] text-muted-foreground break-all">
                {row.userEmail}
              </p>
            </div>
          </div>
        ),
      },
      {
        id: "status",
        header: "Status & Sumber",
        render: (row) => {
          const statusMeta = formatDrmSuspensionStatus(row.status);
          const sourceMeta = formatDrmSuspensionSource(row.suspensionSource);
          return (
            <div className="space-y-1.5 min-w-[175px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${adminBadgeToneClass(statusMeta.tone)}`}
                >
                  {statusMeta.label}
                </span>
                <span
                  className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${adminBadgeToneClass(sourceMeta.tone)}`}
                >
                  {sourceMeta.label}
                </span>
              </div>
              <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                Siklus ke-{row.cycleNumber}
                {row.suspensionSource === "manual"
                  ? " · Tindakan staf"
                  : ` · ${row.triggerCount} / 7 pemicu`}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Pemicu:{" "}
                <span className="text-foreground font-medium">
                  {DRM_EVENT_TYPE_LABELS[row.lastEventType] ??
                    row.lastEventType}
                </span>
                {row.lastBookSlug ? ` (${row.lastBookSlug})` : ""}
              </p>
            </div>
          );
        },
      },
      {
        id: "details",
        header: "Alasan Pembekuan & Banding",
        render: (row) => (
          <div className="max-w-md space-y-1.5 text-xs">
            {row.freezeReason && (
              <p className="rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 py-1.5 text-foreground">
                <strong className="text-muted-foreground font-medium">
                  Alasan pembekuan:{" "}
                </strong>
                {row.freezeReason}
              </p>
            )}
            {row.appealMessage && (
              <p className="rounded-lg border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)]/40 px-2.5 py-1.5 text-foreground">
                <strong className="font-semibold">Banding pembaca: </strong>
                {row.appealMessage}
              </p>
            )}
            {row.reviewNote && (
              <p className="text-[11px] text-muted-foreground">
                <strong className="text-foreground">Catatan tinjauan:</strong>{" "}
                {row.reviewNote}
              </p>
            )}
            {!row.freezeReason && !row.appealMessage && !row.reviewNote && (
              <span className="text-muted-foreground">
                Belum ada permintaan peninjauan dari pembaca.
              </span>
            )}
          </div>
        ),
      },
      {
        id: "suspendedAt",
        header: "Dibekukan Pada",
        render: (row) => (
          <span className="font-mono text-xs tabular-nums text-muted-foreground whitespace-nowrap">
            {formatDateTimeId(row.suspendedAt)}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) =>
          canManage && row.status !== "reinstated" ? (
            <div className="inline-flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDialogError(null);
                  setReviewNote("");
                  setReviewTarget({ suspension: row, action: "approve" });
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-foreground px-3.5 text-xs font-semibold text-background hover:opacity-90 cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                <span>Pulihkan Akses</span>
              </button>
              {row.status !== "rejected" && (
                <button
                  type="button"
                  onClick={() => {
                    setDialogError(null);
                    setReviewNote("");
                    setReviewTarget({ suspension: row, action: "reject" });
                  }}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold hover:opacity-85 cursor-pointer whitespace-nowrap ${adminBadgeToneClass("danger")}`}
                >
                  <XCircle className="size-3.5" aria-hidden="true" />
                  <span>Tolak</span>
                </button>
              )}
            </div>
          ) : row.reinstatedAt ? (
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              Pulih {formatDateTimeId(row.reinstatedAt)}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">Hanya baca</span>
          ),
      },
    ],
    [canManage],
  );

  const eventColumns = useMemo<
    ReadonlyArray<AdminTableColumn<DrmSecurityEventDto>>
  >(
    () => [
      {
        id: "risk",
        header: "Prioritas",
        render: (row) => {
          const meta = formatDrmRiskLevel(row.riskLevel);
          return (
            <div className="space-y-1 whitespace-nowrap">
              <span
                className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${adminBadgeToneClass(meta.tone)}`}
              >
                {meta.label}
              </span>
              <p className="text-[11px] text-muted-foreground">
                {meta.priorityNote}
              </p>
            </div>
          );
        },
      },
      {
        id: "reader",
        header: "Pembaca",
        render: (row) => (
          <div className="flex items-start gap-2.5 min-w-[190px]">
            <EntityAvatar
              src={row.userAvatarUrl}
              name={row.userName}
              size="xs"
            />
            <div className="min-w-0">
              <p className="font-semibold text-xs text-foreground truncate max-w-[155px]">
                {row.username ? `@${row.username}` : row.userName}
              </p>
              <p className="text-[11px] text-muted-foreground truncate max-w-[155px]">
                {row.userName}
              </p>
              <p className="font-mono text-[10px] text-muted-foreground break-all">
                {row.userEmail}
              </p>
            </div>
          </div>
        ),
      },
      {
        id: "trigger",
        header: "Pemicu Keamanan",
        render: (row) => (
          <div className="min-w-[200px] max-w-xs space-y-0.5">
            <p className="font-semibold text-xs text-foreground">
              {DRM_EVENT_TYPE_LABELS[row.eventType] ?? row.eventType}
            </p>
            <p className="text-[11px] text-muted-foreground line-clamp-2">
              {row.triggerDetail}
            </p>
          </div>
        ),
      },
      {
        id: "book",
        header: "Buku & Kode Watermark",
        render: (row) => (
          <div className="flex items-start gap-2.5 min-w-[200px]">
            <BookCover
              book={{
                title: row.bookTitle || row.bookSlug,
                author: row.userName,
                coverUrl: row.bookCoverUrl,
              }}
              className="w-7 shrink-0"
              decorative
            />
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-medium text-foreground truncate max-w-[190px]">
                {row.bookTitle || row.bookSlug}
                {row.chapterNumber ? ` · Bab ${row.chapterNumber}` : ""}
              </p>
              {canTrace ? (
                <button
                  type="button"
                  onClick={() => jumpToTraceCode(row.watermarkCode)}
                  className="inline-flex min-h-9 items-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 font-mono text-[11px] font-semibold text-foreground hover:border-[var(--color-accent)] cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                  title="Lacak sesi watermark ini di panel forensik"
                >
                  {row.watermarkCode}
                </button>
              ) : (
                <span className="font-mono text-[11px] text-muted-foreground">
                  {row.watermarkCode}
                </span>
              )}
            </div>
          </div>
        ),
      },
      {
        id: "meta",
        header: "Perangkat & Waktu",
        render: (row) => (
          <div className="space-y-0.5 whitespace-nowrap">
            <p className="font-mono text-[11px] uppercase text-foreground">
              {row.clientOs}
            </p>
            <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {formatDateTimeId(row.createdAt)}
            </p>
          </div>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) =>
          canManage && row.riskLevel === "high" ? (
            <button
              type="button"
              onClick={() => {
                setDialogError(null);
                setFreezeReason("");
                setFreezeTarget({
                  userId: row.userId,
                  userName: row.userName,
                  userEmail: row.userEmail,
                  bookSlug: row.bookSlug,
                });
              }}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold hover:opacity-85 cursor-pointer whitespace-nowrap ${adminBadgeToneClass("danger")}`}
            >
              <Lock className="size-3.5" aria-hidden="true" />
              <span>Bekukan</span>
            </button>
          ) : null,
      },
    ],
    [canManage, canTrace, jumpToTraceCode],
  );

  const isRefreshing = eventsQuery.isFetching || suspensionsQuery.isFetching;
  const hasEventFilters = Boolean(
    appliedEventSearch || riskFilter !== "all" || eventTypeFilter !== "all",
  );

  return (
    <div className="space-y-6">
      {/* Intro & Refresh Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Pantau pelanggaran DRM di E-Reader berdasarkan prioritas risiko, lacak
          sidik jari watermark sesi, ekspor bukti forensik, dan tinjau pembekuan
          akses pembaca.
        </p>
        <button
          type="button"
          onClick={() => {
            void eventsQuery.refetch();
            void suspensionsQuery.refetch();
            if (canTrace && activeTraceCode) void traceQuery.refetch();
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

      {/* 4 Sentence-Case Interactive KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onSearchChange({ riskLevel: "high", offset: 0 })}
          className={`text-left rounded-2xl border p-4 space-y-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
            riskFilter === "high"
              ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50"
              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-foreground/30"
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <ShieldAlert
              className="size-3.5 text-[var(--color-error)]"
              aria-hidden="true"
            />
            <span>Risiko Tinggi (24 Jam)</span>
          </span>
          <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {summary.last24hHighRiskCount}
          </p>
          <p className="text-xs text-muted-foreground">
            Total risiko tinggi: {summary.highRiskCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSearchChange({ riskLevel: "medium", offset: 0 })}
          className={`text-left rounded-2xl border p-4 space-y-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
            riskFilter === "medium"
              ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50"
              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-foreground/30"
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <AlertTriangle
              className="size-3.5 text-[var(--color-accent)]"
              aria-hidden="true"
            />
            <span>Risiko Sedang</span>
          </span>
          <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {summary.mediumRiskCount}
          </p>
          <p className="text-xs text-muted-foreground">
            Klik kanan &amp; seret konten
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSearchChange({ riskLevel: "low", offset: 0 })}
          className={`text-left rounded-2xl border p-4 space-y-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
            riskFilter === "low"
              ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50"
              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-foreground/30"
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Eye className="size-3.5" aria-hidden="true" />
            <span>Risiko Rendah</span>
          </span>
          <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {summary.lowRiskCount}
          </p>
          <p className="text-xs text-muted-foreground">
            Pindah tab &amp; fokus jendela
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSearchChange({ riskLevel: "all", offset: 0 })}
          className="text-left rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-1.5 transition-colors hover:border-foreground/30 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <ShieldCheck
              className="size-3.5 text-[var(--color-green)]"
              aria-hidden="true"
            />
            <span>Akun Risiko Tinggi Unik</span>
          </span>
          <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {summary.uniqueFlaggedUsersCount}
          </p>
          <p className="text-xs text-muted-foreground">
            Dari {summary.totalEvents} total insiden
          </p>
        </button>
      </div>

      {/* Collapsible Risk Breakdown Chart */}
      <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] overflow-hidden">
        <button
          type="button"
          aria-expanded={chartOpen}
          onClick={() => setChartOpen((prev) => !prev)}
          className="flex min-h-11 w-full items-center justify-between gap-2 px-4 py-3 text-left text-xs font-semibold text-foreground hover:bg-muted/40 cursor-pointer"
        >
          <span>Ringkasan Sebaran Tingkat Risiko Insiden DRM</span>
          {chartOpen ? (
            <ChevronUp
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          ) : (
            <ChevronDown
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          )}
        </button>

        {chartOpen && (
          <div className="border-t border-[var(--color-rule)] p-4">
            <ChartContainer config={drmRiskChartConfig} className="h-48 w-full">
              <BarChart
                data={riskChartData}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  fontSize={12}
                />
                <YAxis
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  fontSize={12}
                />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar
                  dataKey="count"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={64}
                  isAnimationActive={!reducedMotion}
                >
                  {riskChartData.map((entry) => (
                    <Cell key={entry.key} fill={RISK_BAR_COLORS[entry.key]} />
                  ))}
                </Bar>
              </BarChart>
            </ChartContainer>
          </div>
        )}
      </section>

      {feedback && (
        <div
          role={feedback.tone === "danger" ? "alert" : "status"}
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm ${adminBadgeToneClass(feedback.tone)}`}
        >
          <span>{feedback.text}</span>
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

      {/* Forensic Watermark Tracer & Steganography Extractor */}
      <section
        ref={traceSectionRef}
        className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-5"
      >
        <div className="space-y-1">
          <h2 className="font-serif text-base font-bold text-foreground">
            Pelacakan Sesi Watermark &amp; Ekstraktor Steganografi
          </h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Masukkan kode sesi watermark (contoh:{" "}
            <code className="font-mono text-foreground">ANZ-A1B2C3D4E5F6</code>)
            atau tempel teks salinan bocoran naskah untuk mengidentifikasi akun
            pembaca dan mengunduh paket bukti forensik.
          </p>
        </div>

        {!canTrace ? (
          <div className="rounded-xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper)] p-4 text-xs text-muted-foreground">
            Pelacakan identitas pembaca melalui kode watermark dan ekspor bukti
            forensik dibatasi khusus untuk tim Trust &amp; Safety serta
            Administrator.
          </div>
        ) : (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const normalized = traceInput.trim().toUpperCase();
                if (!normalized) return;
                onSearchChange({ trace: normalized });
              }}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <input
                type="text"
                value={traceInput}
                onChange={(e) => setTraceInput(e.target.value)}
                placeholder="Masukkan kode watermark (misalnya ANZ-7F3A9C21B401)"
                aria-label="ID Sesi Watermark"
                className="min-h-11 flex-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 font-mono text-sm text-foreground placeholder:font-sans placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
              />
              <button
                type="submit"
                disabled={!traceInput.trim() || traceQuery.isFetching}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring cursor-pointer disabled:opacity-50"
              >
                <Search className="size-4" aria-hidden="true" />
                <span>Lacak Sesi</span>
              </button>
            </form>

            {traceQuery.isFetching && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-1">
                <LoaderCircle
                  className="size-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
                <span>Menelusuri sesi watermark...</span>
              </div>
            )}

            {traceQuery.isError && activeTraceCode && (
              <p
                role="alert"
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${adminBadgeToneClass("danger")}`}
              >
                {getOperationsErrorMessage(
                  traceQuery.error,
                  "Kode sesi watermark tidak ditemukan.",
                )}
              </p>
            )}

            {traceQuery.data && (
              <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-4 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <EntityAvatar
                      src={traceQuery.data.userAvatarUrl}
                      name={traceQuery.data.userName}
                      size="md"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-foreground">
                          {traceQuery.data.watermarkCode}
                        </span>
                        {traceQuery.data.activeSuspensionStatus && (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${adminBadgeToneClass(
                              formatDrmSuspensionStatus(
                                traceQuery.data.activeSuspensionStatus,
                              ).tone,
                            )}`}
                          >
                            {
                              formatDrmSuspensionStatus(
                                traceQuery.data.activeSuspensionStatus,
                              ).label
                            }
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-foreground font-semibold">
                        {traceQuery.data.userName}
                        {traceQuery.data.username
                          ? ` (@${traceQuery.data.username})`
                          : ""}
                      </p>
                      <p className="font-mono text-xs text-muted-foreground break-all">
                        {traceQuery.data.userEmail}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={exportingFormat !== null}
                      onClick={() =>
                        void handleExportForensic(
                          traceQuery.data.watermarkCode,
                          "json",
                        )
                      }
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
                    >
                      <Download className="size-3.5" aria-hidden="true" />
                      <span>
                        {exportingFormat === "json"
                          ? "Mengunduh..."
                          : "Bukti JSON"}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={exportingFormat !== null}
                      onClick={() =>
                        void handleExportForensic(
                          traceQuery.data.watermarkCode,
                          "csv",
                        )
                      }
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
                    >
                      <Download className="size-3.5" aria-hidden="true" />
                      <span>
                        {exportingFormat === "csv"
                          ? "Mengunduh..."
                          : "Bukti CSV"}
                      </span>
                    </button>

                    {canManage &&
                      traceQuery.data.activeSuspensionStatus !== "suspended" &&
                      traceQuery.data.activeSuspensionStatus !==
                        "appeal_pending" && (
                        <button
                          type="button"
                          onClick={() => {
                            setDialogError(null);
                            setFreezeReason("");
                            setFreezeTarget({
                              userId: traceQuery.data.userId,
                              userName: traceQuery.data.userName,
                              userEmail: traceQuery.data.userEmail,
                              bookSlug: traceQuery.data.bookSlug,
                            });
                          }}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--color-error)] px-3.5 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
                        >
                          <Lock className="size-3.5" aria-hidden="true" />
                          <span>Bekukan Akses E-Reader</span>
                        </button>
                      )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-rule)] pt-3 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <BookCover
                      book={{
                        title: traceQuery.data.bookTitle,
                        author: traceQuery.data.userName,
                        coverUrl: traceQuery.data.bookCoverUrl,
                      }}
                      className="w-8 shrink-0"
                      decorative
                    />
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground truncate">
                        {traceQuery.data.bookTitle}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        /{traceQuery.data.bookSlug}
                      </p>
                    </div>
                  </div>
                  <div className="text-right font-mono text-[11px] text-muted-foreground tabular-nums">
                    <p>
                      Total insiden sesi:{" "}
                      <strong className="text-foreground">
                        {traceQuery.data.recentEvents.length}
                      </strong>
                    </p>
                    <p>
                      Terakhir aktif:{" "}
                      {formatDateTimeId(traceQuery.data.lastSeenAt)}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Steganography Extractor */}
            <div className="border-t border-[var(--color-rule)] pt-4 space-y-3">
              <div>
                <h3 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <FileSearch className="size-4" aria-hidden="true" />
                  <span>Ekstraktor Sidik Jari Teks Tersembunyi</span>
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Tempel cuplikan teks bocoran naskah pembaca untuk mengungkap
                  sidik jari tersembunyi dan langsung melacak sesi
                  watermark-nya.
                </p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const extracted = decodeZeroWidthFingerprint(stegoInput);
                  if (!extracted) {
                    setStegoStatus(
                      "Tidak ditemukan sidik jari tersembunyi pada teks tersebut.",
                    );
                    return;
                  }
                  setStegoStatus(`Sidik jari terungkap: ${extracted}`);
                  setTraceInput(extracted);
                  onSearchChange({ trace: extracted });
                }}
                className="space-y-2.5"
              >
                <textarea
                  value={stegoInput}
                  onChange={(e) => setStegoInput(e.target.value)}
                  aria-label="Tempel Teks Bocoran Steganografi"
                  rows={2}
                  placeholder="Tempel teks naskah bocoran yang mengandung karakter sidik jari tersembunyi..."
                  className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {stegoStatus ? (
                    <p
                      role="status"
                      className="font-mono text-xs font-semibold text-foreground"
                    >
                      {stegoStatus}
                    </p>
                  ) : (
                    <span />
                  )}
                  <button
                    type="submit"
                    disabled={!stegoInput}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer disabled:opacity-50"
                  >
                    <FileSearch className="size-4" aria-hidden="true" />
                    <span>Ekstrak ID Watermark</span>
                  </button>
                </div>
              </form>
            </div>
          </>
        )}
      </section>

      {/* Suspensions & Appeals Queue */}
      <section className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-serif text-base font-bold text-foreground flex items-center gap-2">
              <UserX
                className="size-4 text-[var(--color-error)]"
                aria-hidden="true"
              />
              <span>Pembekuan E-Reader &amp; Tinjauan Banding</span>
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Akun yang mencapai 7 pemicu risiko tinggi dibekukan otomatis atau
              dapat dibekukan manual dari hasil lacak watermark.
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <label htmlFor={suspensionSearchId} className="sr-only">
              Cari akun dalam antrean pembekuan
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              id={suspensionSearchId}
              type="text"
              value={suspensionSearchInput}
              onChange={(e) => setSuspensionSearchInput(e.target.value)}
              placeholder="Cari nama, @username, email..."
              className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] pl-9 pr-9 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
            />
            {suspensionSearchInput && (
              <button
                type="button"
                onClick={() => {
                  setSuspensionSearchInput("");
                  onSearchChange({
                    suspensionSearch: undefined,
                    suspensionOffset: 0,
                  });
                }}
                aria-label="Hapus pencarian pembekuan"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Filter status pembekuan E-Reader"
          className="flex flex-nowrap items-center gap-6 overflow-x-auto border-b border-[var(--color-rule)]"
        >
          {SUSPENSION_TABS.map((item, idx) => {
            const active = suspensionStatus === item.id;
            const count =
              item.id === "appeal_pending"
                ? suspensionSummary.appealPendingCount
                : item.id === "suspended"
                  ? suspensionSummary.activeSuspendedCount
                  : item.id === "reinstated"
                    ? suspensionSummary.reinstatedCount
                    : item.id === "rejected"
                      ? suspensionSummary.rejectedCount
                      : suspensionSummary.activeSuspendedCount +
                        suspensionSummary.appealPendingCount +
                        suspensionSummary.reinstatedCount +
                        suspensionSummary.rejectedCount;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  suspTabRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onKeyDown={(e) => handleSuspensionTabKeyDown(e, idx)}
                onClick={() =>
                  onSearchChange({
                    suspensionStatus: item.id,
                    suspensionOffset: 0,
                  })
                }
                className={`relative inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap px-1 pb-2.5 text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                  active
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span>{item.label}</span>
                <span
                  className={`rounded-full border px-2 py-0.5 font-mono text-[11px] tabular-nums ${adminBadgeToneClass(
                    item.id === "appeal_pending" && count > 0
                      ? "warning"
                      : item.id === "suspended" && count > 0
                        ? "danger"
                        : "neutral",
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

        <AdminDataTable
          caption="Daftar pembekuan dan banding E-Reader"
          columns={suspensionColumns}
          rows={suspensionsQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={suspensionsQuery.isLoading}
          isError={suspensionsQuery.isError}
          errorMessage={
            suspensionsQuery.error
              ? getOperationsErrorMessage(
                  suspensionsQuery.error,
                  "Gagal memuat daftar pembekuan E-Reader.",
                )
              : undefined
          }
          onRetry={() => void suspensionsQuery.refetch()}
          emptyTitle="Tidak ada akun pada filter pembekuan ini"
          emptyDescription="Antrean pembekuan bersih atau coba ubah filter status."
          pagination={
            suspensionsQuery.data
              ? {
                  total: suspensionsQuery.data.meta.total,
                  limit: suspensionsQuery.data.meta.limit,
                  offset: suspensionsQuery.data.meta.offset,
                  onOffsetChange: (nextOffset) =>
                    onSearchChange({ suspensionOffset: nextOffset }),
                }
              : undefined
          }
        />
      </section>

      {/* Security Events Log Section */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-serif text-base font-bold text-foreground">
            Log Insiden Keamanan E-Reader
          </h2>
          <p className="text-xs text-muted-foreground">
            Klik kode watermark pada baris insiden untuk langsung melacak sesi
            di panel forensik.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="group"
            aria-label="Filter tingkat risiko insiden"
            className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0"
          >
            {RISK_FILTERS.map((item) => {
              const active = riskFilter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onSearchChange({ riskLevel: item.id, offset: 0 })
                  }
                  className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl border px-3.5 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                    active
                      ? "border-foreground bg-foreground text-background"
                      : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={eventTypeFilter}
              onChange={(e) =>
                onSearchChange({
                  eventType: e.target.value as "all" | DrmSecurityEventType,
                  offset: 0,
                })
              }
              aria-label="Filter jenis pemicu DRM"
              className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium text-foreground"
            >
              <option value="all">Semua Jenis Pemicu</option>
              {(
                Object.entries(DRM_EVENT_TYPE_LABELS) as Array<
                  [DrmSecurityEventType, string]
                >
              ).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>

            <div className="relative">
              <label htmlFor={eventSearchId} className="sr-only">
                Cari log keamanan DRM
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                id={eventSearchId}
                type="text"
                value={eventSearchInput}
                onChange={(e) => setEventSearchInput(e.target.value)}
                placeholder="Cari pembaca, ANZ-..., buku..."
                className="min-h-11 w-56 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] pl-9 pr-8 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
              />
              {eventSearchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setEventSearchInput("");
                    onSearchChange({ q: undefined, offset: 0 });
                  }}
                  aria-label="Hapus pencarian log DRM"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {hasEventFilters && (
              <button
                type="button"
                onClick={() => {
                  setEventSearchInput("");
                  onSearchChange({
                    riskLevel: "all",
                    eventType: "all",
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

        <AdminDataTable
          caption="Log insiden keamanan DRM E-Reader"
          columns={eventColumns}
          rows={eventsQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={eventsQuery.isLoading}
          isError={eventsQuery.isError}
          errorMessage={
            eventsQuery.error
              ? getOperationsErrorMessage(
                  eventsQuery.error,
                  "Gagal memuat log keamanan DRM.",
                )
              : undefined
          }
          onRetry={() => void eventsQuery.refetch()}
          emptyTitle="Belum ada insiden DRM pada filter ini"
          emptyDescription="Coba ganti tingkat risiko, jenis pemicu, atau kata kunci pencarian."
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
      </section>

      {/* Native Dialog for Manual Freeze & Suspension Appeal Review */}
      <dialog
        ref={dialogRef}
        aria-labelledby={dialogTitleId}
        onCancel={(e) => {
          e.preventDefault();
          closeDialog();
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) closeDialog();
        }}
        className="m-auto w-[min(92vw,480px)] max-h-[90vh] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-2xl backdrop:bg-black/55"
      >
        {dialogOpen && (
          <form onSubmit={handleDialogSubmit} className="p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <h2
                id={dialogTitleId}
                className="font-serif text-lg font-bold text-foreground"
              >
                {freezeTarget
                  ? "Bekukan Akses E-Reader"
                  : reviewTarget?.action === "approve"
                    ? "Pulihkan Akses E-Reader"
                    : "Tolak Banding Pembekuan"}
              </h2>
              <p className="text-xs text-muted-foreground">
                {freezeTarget
                  ? `Target akun: ${freezeTarget.userName} (${freezeTarget.userEmail})${freezeTarget.bookSlug ? ` · Buku: /${freezeTarget.bookSlug}` : ""}`
                  : reviewTarget
                    ? `Akun: ${reviewTarget.suspension.userName} (${reviewTarget.suspension.userEmail})`
                    : ""}
              </p>
            </div>

            {freezeTarget ? (
              <div className="space-y-1.5">
                <label
                  htmlFor={dialogTextareaId}
                  className="block text-xs font-semibold text-foreground"
                >
                  Alasan pembekuan manual (wajib, minimal 5 karakter)
                </label>
                <textarea
                  id={dialogTextareaId}
                  rows={3}
                  required
                  minLength={5}
                  value={freezeReason}
                  onChange={(e) => setFreezeReason(e.target.value)}
                  placeholder="Contoh: Terbukti menyebarkan naskah berwatermark ke grup eksternal..."
                  className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm text-foreground"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <label
                  htmlFor={dialogTextareaId}
                  className="block text-xs font-semibold text-foreground"
                >
                  {reviewTarget
                    ? `Catatan tinjauan untuk ${reviewTarget.suspension.userEmail}`
                    : "Catatan tinjauan"}
                </label>
                <textarea
                  id={dialogTextareaId}
                  rows={3}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Tuliskan catatan keputusan peninjauan untuk pembaca dan log audit (opsional)..."
                  className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm text-foreground"
                />
              </div>
            )}

            {dialogError && (
              <p
                role="alert"
                className={`rounded-xl border px-3 py-2 text-xs font-medium ${adminBadgeToneClass("danger")}`}
              >
                {dialogError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                ref={dialogCancelRef}
                type="button"
                disabled={isDialogSubmitting}
                onClick={closeDialog}
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isDialogSubmitting}
                className={`min-h-11 rounded-xl px-4 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                  freezeTarget || reviewTarget?.action === "reject"
                    ? "bg-[var(--color-error)] text-white hover:opacity-90"
                    : "bg-foreground text-background hover:opacity-90"
                }`}
              >
                {isDialogSubmitting
                  ? "Memproses..."
                  : freezeTarget
                    ? "Bekukan Akses"
                    : reviewTarget?.action === "approve"
                      ? "Pulihkan Akses Baca"
                      : "Tolak Banding"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
