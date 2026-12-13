import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flag,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  X,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { roleHasPermission } from "@starter/shared/permissions";
import type {
  AdminSpotModerationItemDto,
  SpotCategory,
} from "@starter/shared/types";
import { spotCategoryValues } from "@starter/shared/validators/spots";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  SPOT_CATEGORY_LABELS,
  formatSpotCategory,
} from "@/features/spots/spots-helpers";
import {
  CountryFlagLabel,
  formatCountryOptionLabel,
  usePrefersReducedMotion,
} from "../admin-catalog-partners-formatters";
import {
  adminBadgeToneClass,
  formatDateTimeId,
} from "../admin-finance-formatters";
import {
  formatDeduplicatedSpotAddress,
  formatSpotStatusBadge,
  formatSpotVerifiedBadgeTone,
  getOperationsErrorMessage,
} from "../admin-operations-formatters";
import { useAdminSpots, useModerateAdminSpot } from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";
import {
  CreateCuratedSpotDialog,
  SpotManageDrawer,
} from "./admin-spots-drawer";

export type AdminSpotsFilter =
  "pending_review" | "open_reports" | "published" | "rejected" | "closed";

export type AdminSpotsSearchState = {
  filter?: AdminSpotsFilter;
  countryCode?: string;
  city?: string;
  category?: SpotCategory | "all";
  q?: string;
  offset?: number;
  spotId?: string;
};

type AdminSpotsViewProps = {
  currentUserRole: string | null | undefined;
  search: AdminSpotsSearchState;
  onSearchChange: (patch: Partial<AdminSpotsSearchState>) => void;
};

const FILTER_TABS: ReadonlyArray<{ id: AdminSpotsFilter; label: string }> = [
  { id: "pending_review", label: "Menunggu Kurasi" },
  { id: "open_reports", label: "Laporan Terbuka" },
  { id: "published", label: "Tayang" },
  { id: "rejected", label: "Ditolak" },
  { id: "closed", label: "Tutup" },
];

const spotsCategoryChartConfig = {
  count: {
    label: "Jumlah Sudut Baca",
    theme: { light: "#F06A24", dark: "#FF7A38" },
  },
} satisfies ChartConfig;

export function AdminSpotsView({
  currentUserRole,
  search,
  onSearchChange,
}: AdminSpotsViewProps) {
  const canManage = roleHasPermission(currentUserRole, {
    spots: ["manage-any"],
  });
  const reducedMotion = usePrefersReducedMotion();

  const filter: AdminSpotsFilter = search.filter ?? "pending_review";
  const countryCode = (search.countryCode ?? "").toUpperCase();
  const appliedCity = (search.city ?? "").trim();
  const category = search.category ?? "all";
  const appliedSearch = (search.q ?? "").trim();
  const offset = search.offset ?? 0;

  const rawSearchQ = search.q ?? "";
  const rawCityQ = search.city ?? "";
  const [searchDraft, setSearchDraft] = useState<{
    source: string;
    text: string;
  }>({ source: rawSearchQ, text: rawSearchQ });
  const searchInput =
    searchDraft.source === rawSearchQ ? searchDraft.text : rawSearchQ;
  const setSearchInput = (next: string) =>
    setSearchDraft({ source: rawSearchQ, text: next });

  const [cityDraft, setCityDraft] = useState<{
    source: string;
    text: string;
  }>({ source: rawCityQ, text: rawCityQ });
  const cityInput = cityDraft.source === rawCityQ ? cityDraft.text : rawCityQ;
  const setCityInput = (next: string) =>
    setCityDraft({ source: rawCityQ, text: next });
  const [chartOpen, setChartOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedSpotFallback, setSelectedSpotFallback] =
    useState<AdminSpotModerationItemDto | null>(null);
  const [banner, setBanner] = useState<{
    tone: "success" | "danger";
    text: string;
  } | null>(null);

  const searchInputId = useId();
  const cityInputId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === appliedSearch) return;
    const timer = window.setTimeout(() => {
      onSearchChange({ q: trimmed || undefined, offset: 0 });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, appliedSearch, onSearchChange]);

  useEffect(() => {
    const trimmed = cityInput.trim();
    if (trimmed === appliedCity) return;
    const timer = window.setTimeout(() => {
      onSearchChange({ city: trimmed || undefined, offset: 0 });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [cityInput, appliedCity, onSearchChange]);

  const queryParams = useMemo(
    () => ({
      ...(filter === "open_reports"
        ? { hasOpenReports: true as const }
        : { status: filter }),
      countryCode: countryCode || undefined,
      city: appliedCity || undefined,
      category: category === "all" ? undefined : category,
      q: appliedSearch || undefined,
      limit: 25,
      offset,
    }),
    [filter, countryCode, appliedCity, category, appliedSearch, offset],
  );

  const spotsQuery = useAdminSpots(queryParams);
  const moderateMutation = useModerateAdminSpot();

  const rows = useMemo(
    () => spotsQuery.data?.data ?? [],
    [spotsQuery.data?.data],
  );
  const meta = spotsQuery.data?.meta;
  const summary = spotsQuery.data?.summary ?? {
    pendingCount: 0,
    openReportsCount: 0,
    publishedCount: 0,
    rejectedCount: 0,
    closedCount: 0,
    categoryBreakdown: [],
    countryBreakdown: [],
  };

  const activeDrawerSpot = useMemo(() => {
    if (!search.spotId) return null;
    const fromRows = rows.find((item) => item.id === search.spotId);
    if (fromRows) return fromRows;
    if (selectedSpotFallback?.id === search.spotId) {
      return selectedSpotFallback;
    }
    return null;
  }, [rows, search.spotId, selectedSpotFallback]);

  const categoryChartData = useMemo(
    () =>
      spotCategoryValues.map((cat) => ({
        category: SPOT_CATEGORY_LABELS[cat],
        count:
          summary.categoryBreakdown.find((entry) => entry.category === cat)
            ?.count ?? 0,
      })),
    [summary.categoryBreakdown],
  );

  const countryFilterOptions = useMemo(() => {
    const codes = new Set<string>(
      summary.countryBreakdown.map((item) => item.countryCode.toUpperCase()),
    );
    if (countryCode) codes.add(countryCode);
    return Array.from(codes).sort();
  }, [summary.countryBreakdown, countryCode]);

  const handleQuickApprove = useCallback(
    async (spot: AdminSpotModerationItemDto) => {
      setBanner(null);
      try {
        await moderateMutation.mutateAsync({
          id: spot.id,
          input: { action: "approve" },
        });
        setBanner({
          tone: "success",
          text: `${spot.name}: Disetujui dan ditayangkan`,
        });
      } catch (err) {
        setBanner({
          tone: "danger",
          text: getOperationsErrorMessage(
            err,
            `Gagal menyetujui ${spot.name}.`,
          ),
        });
      }
    },
    [moderateMutation],
  );

  const handleTabKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    let nextIndex = idx;
    if (e.key === "ArrowRight") {
      nextIndex = (idx + 1) % FILTER_TABS.length;
    } else if (e.key === "ArrowLeft") {
      nextIndex = (idx - 1 + FILTER_TABS.length) % FILTER_TABS.length;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = FILTER_TABS.length - 1;
    } else {
      return;
    }
    e.preventDefault();
    const target = FILTER_TABS[nextIndex];
    if (target) {
      onSearchChange({ filter: target.id, offset: 0 });
      tabRefs.current[nextIndex]?.focus();
    }
  };

  const openDrawerForSpot = useCallback(
    (spot: AdminSpotModerationItemDto) => {
      setSelectedSpotFallback(spot);
      onSearchChange({ spotId: spot.id });
    },
    [onSearchChange],
  );

  const hasActiveFilters = Boolean(
    appliedSearch || countryCode || appliedCity || category !== "all",
  );

  const columns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminSpotModerationItemDto>>
  >(
    () => [
      {
        id: "spot",
        header: "Sudut Baca & Lokasi",
        render: (row) => {
          const verified = formatSpotVerifiedBadgeTone(row.verifiedBadge);
          return (
            <div className="min-w-[260px] max-w-md space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-foreground leading-snug">
                  {row.name}
                </span>
                {verified && (
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${adminBadgeToneClass(verified.tone)}`}
                  >
                    {verified.label}
                  </span>
                )}
                {row.openReportsCount > 0 && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${adminBadgeToneClass("danger")}`}
                  >
                    <Flag className="size-2.5" aria-hidden="true" />
                    <span className="font-mono tabular-nums">
                      {row.openReportsCount}
                    </span>
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                {formatDeduplicatedSpotAddress(row)}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <CountryFlagLabel code={row.countryCode} size="sm" />
                <span aria-hidden="true">·</span>
                <span>{row.city}</span>
              </div>
            </div>
          );
        },
      },
      {
        id: "category",
        header: "Kategori & Pengusul",
        render: (row) => (
          <div className="space-y-1.5 min-w-[160px]">
            <span className="inline-flex rounded-full border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 py-0.5 text-[11px] font-medium text-foreground whitespace-nowrap">
              {formatSpotCategory(row.category)}
            </span>
            {row.submitterName ? (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <EntityAvatar
                  src={row.submitterAvatarUrl}
                  name={row.submitterName}
                  size="xs"
                />
                <span className="truncate max-w-[130px]">
                  {row.submitterName}
                </span>
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                Kurasi AnzaBook
              </p>
            )}
            <p className="font-mono text-[10px] text-muted-foreground tabular-nums">
              {formatDateTimeId(row.createdAt)}
            </p>
          </div>
        ),
      },
      {
        id: "rating",
        header: "Rating & Simpan",
        align: "right",
        numeric: true,
        render: (row) => (
          <div className="text-right space-y-0.5 whitespace-nowrap">
            <p className="inline-flex items-center justify-end gap-1 font-mono text-xs font-semibold tabular-nums text-foreground">
              <Star
                className="size-3 text-[var(--color-accent)] fill-[var(--color-accent)]"
                aria-hidden="true"
              />
              <span>{row.ratingAvg.toFixed(1)}</span>
              <span className="font-normal text-muted-foreground">
                ({row.reviewsCount ?? row.ratingCount})
              </span>
            </p>
            <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
              {row.bookmarkCount} simpan
            </p>
          </div>
        ),
      },
      {
        id: "status",
        header: "Status",
        render: (row) => {
          const meta = formatSpotStatusBadge(row.status ?? "pending_review");
          return (
            <span
              className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${adminBadgeToneClass(meta.tone)}`}
            >
              {meta.label}
            </span>
          );
        },
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) => (
          <div className="inline-flex items-center justify-end gap-2">
            {canManage && row.status === "pending_review" && (
              <button
                type="button"
                disabled={moderateMutation.isPending}
                onClick={(e) => {
                  e.stopPropagation();
                  void handleQuickApprove(row);
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-foreground px-3.5 text-xs font-semibold text-background hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                <span>Setujui &amp; Tayangkan</span>
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openDrawerForSpot(row);
              }}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              <span>Kelola</span>
            </button>
          </div>
        ),
      },
    ],
    [
      canManage,
      handleQuickApprove,
      moderateMutation.isPending,
      openDrawerForSpot,
    ],
  );

  return (
    <div className="space-y-5">
      {/* Intro & Primary Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Kurasi usulan sudut baca lintas negara, perbaiki titik peta, kelola
          lencana, serta selesaikan laporan dan ulasan pembaca.
        </p>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canManage && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Tambah Sudut Baca Resmi</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void spotsQuery.refetch()}
            disabled={spotsQuery.isFetching}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`size-4 ${spotsQuery.isFetching ? "animate-spin motion-reduce:animate-none" : ""}`}
              aria-hidden="true"
            />
            <span>Muat Ulang</span>
          </button>
        </div>
      </div>

      {/* 4 Interactive KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() =>
            onSearchChange({ filter: "pending_review", offset: 0 })
          }
          className={`text-left rounded-2xl border p-4 space-y-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
            filter === "pending_review"
              ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50"
              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-foreground/30"
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <MapPin
              className="size-3.5 text-[var(--color-accent)]"
              aria-hidden="true"
            />
            <span>Menunggu Kurasi</span>
          </span>
          <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {summary.pendingCount}
          </p>
          <p className="text-xs text-muted-foreground">Usulan baru masuk</p>
        </button>

        <button
          type="button"
          onClick={() => onSearchChange({ filter: "open_reports", offset: 0 })}
          className={`text-left rounded-2xl border p-4 space-y-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
            filter === "open_reports"
              ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50"
              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-foreground/30"
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <AlertTriangle
              className="size-3.5 text-[var(--color-error)]"
              aria-hidden="true"
            />
            <span>Laporan Terbuka</span>
          </span>
          <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {summary.openReportsCount}
          </p>
          <p className="text-xs text-muted-foreground">
            Perlu verifikasi lokasi
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSearchChange({ filter: "published", offset: 0 })}
          className={`text-left rounded-2xl border p-4 space-y-1.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
            filter === "published"
              ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50"
              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-foreground/30"
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <ShieldCheck
              className="size-3.5 text-[var(--color-green)]"
              aria-hidden="true"
            />
            <span>Total Tayang</span>
          </span>
          <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {summary.publishedCount}
          </p>
          <p className="text-xs text-muted-foreground">
            Aktif di {summary.countryBreakdown.length} negara
          </p>
        </button>

        <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-1.5">
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <SlidersHorizontal className="size-3.5" aria-hidden="true" />
            <span>Hasil Filter Aktif</span>
          </span>
          <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
            {meta?.total ?? rows.length}
          </p>
          <p className="text-xs text-muted-foreground">
            {summary.rejectedCount} ditolak · {summary.closedCount} tutup
          </p>
        </div>
      </div>

      {/* Collapsible Distribution Chart & Country Pills */}
      <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] overflow-hidden">
        <button
          type="button"
          aria-expanded={chartOpen}
          onClick={() => setChartOpen((prev) => !prev)}
          className="flex min-h-11 w-full items-center justify-between gap-2 px-4 py-3 text-left text-xs font-semibold text-foreground hover:bg-muted/40 cursor-pointer"
        >
          <span>
            Distribusi Kategori &amp; Sebaran Negara Sudut Baca Tayang
          </span>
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
          <div className="border-t border-[var(--color-rule)] p-4 space-y-4">
            <ChartContainer
              config={spotsCategoryChartConfig}
              className="h-52 w-full"
            >
              <BarChart
                data={categoryChartData}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="category"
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
                  fill="var(--color-count)"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={56}
                  isAnimationActive={!reducedMotion}
                />
              </BarChart>
            </ChartContainer>

            {summary.countryBreakdown.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs font-medium text-muted-foreground">
                  Negara teratas:
                </span>
                {summary.countryBreakdown.slice(0, 8).map((entry) => {
                  const selected =
                    countryCode === entry.countryCode.toUpperCase();
                  return (
                    <button
                      key={entry.countryCode}
                      type="button"
                      onClick={() =>
                        onSearchChange({
                          filter: "published",
                          countryCode: selected ? undefined : entry.countryCode,
                          offset: 0,
                        })
                      }
                      className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-xs font-medium cursor-pointer transition-colors ${
                        selected
                          ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-foreground"
                          : "border-[var(--color-rule)] bg-[var(--color-paper)] text-foreground hover:bg-muted"
                      }`}
                    >
                      <CountryFlagLabel code={entry.countryCode} size="sm" />
                      <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                        {entry.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {banner && (
        <div
          role={banner.tone === "danger" ? "alert" : "status"}
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm ${adminBadgeToneClass(banner.tone)}`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Tutup pemberitahuan"
            className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Single-Row Underline Status Tabs */}
      <div
        role="tablist"
        aria-label="Filter status kurasi sudut baca"
        className="flex flex-nowrap items-center gap-6 overflow-x-auto border-b border-[var(--color-rule)]"
      >
        {FILTER_TABS.map((item, idx) => {
          const active = filter === item.id;
          const badgeCount =
            item.id === "pending_review"
              ? summary.pendingCount
              : item.id === "open_reports"
                ? summary.openReportsCount
                : item.id === "published"
                  ? summary.publishedCount
                  : item.id === "rejected"
                    ? summary.rejectedCount
                    : summary.closedCount;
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
              onClick={() => {
                setBanner(null);
                onSearchChange({ filter: item.id, offset: 0 });
              }}
              className={`relative inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap px-1 pb-2.5 text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                active
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span>{item.label}</span>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[11px] tabular-nums ${adminBadgeToneClass(
                  item.id === "open_reports" && badgeCount > 0
                    ? "danger"
                    : item.id === "pending_review" && badgeCount > 0
                      ? "warning"
                      : "neutral",
                )}`}
              >
                {badgeCount}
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

      {/* Global Search & Multi-Axis Filters */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-md">
          <label htmlFor={searchInputId} className="sr-only">
            Cari nama sudut baca, alamat, atau pengusul
          </label>
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id={searchInputId}
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Cari nama tempat, alamat, atau pengusul..."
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
          <select
            aria-label="Filter negara sudut baca"
            value={countryCode}
            onChange={(e) =>
              onSearchChange({
                countryCode: e.target.value || undefined,
                offset: 0,
              })
            }
            className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <option value="">Semua Negara</option>
            {countryFilterOptions.map((code) => (
              <option key={code} value={code}>
                {formatCountryOptionLabel(code)}
              </option>
            ))}
          </select>

          <div className="relative">
            <label htmlFor={cityInputId} className="sr-only">
              Filter kota
            </label>
            <input
              id={cityInputId}
              type="text"
              value={cityInput}
              onChange={(e) => setCityInput(e.target.value)}
              placeholder="Filter kota..."
              className="min-h-11 w-36 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
            />
          </div>

          <select
            aria-label="Filter kategori sudut baca"
            value={category}
            onChange={(e) =>
              onSearchChange({
                category: e.target.value as SpotCategory | "all",
                offset: 0,
              })
            }
            className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <option value="all">Semua Kategori</option>
            {spotCategoryValues.map((cat) => (
              <option key={cat} value={cat}>
                {SPOT_CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                setCityInput("");
                onSearchChange({
                  q: undefined,
                  countryCode: undefined,
                  city: undefined,
                  category: "all",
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

      {/* Paginated Spots Table */}
      <AdminDataTable
        caption="Daftar sudut baca global"
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        isLoading={spotsQuery.isLoading}
        isError={spotsQuery.isError}
        errorMessage={
          spotsQuery.error
            ? getOperationsErrorMessage(
                spotsQuery.error,
                "Gagal memuat daftar sudut baca.",
              )
            : undefined
        }
        onRetry={() => void spotsQuery.refetch()}
        onRowClick={(row) => openDrawerForSpot(row)}
        emptyTitle="Tidak ada sudut baca pada filter ini"
        emptyDescription="Antrean pada status ini bersih atau coba ubah filter negara, kota, dan kategori."
        pagination={
          meta
            ? {
                total: meta.total,
                limit: meta.limit,
                offset: meta.offset,
                onOffsetChange: (nextOffset) =>
                  onSearchChange({ offset: nextOffset }),
              }
            : undefined
        }
      />

      {/* Slide-Over Management Drawer */}
      <SpotManageDrawer
        spot={activeDrawerSpot}
        canManage={canManage}
        onClose={() => {
          setSelectedSpotFallback(null);
          onSearchChange({ spotId: undefined });
        }}
        onSuccessMessage={(text) => setBanner({ tone: "success", text })}
      />

      {/* Create Official Curated Spot Dialog */}
      {canManage && (
        <CreateCuratedSpotDialog
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          onCreated={(createdName) =>
            setBanner({
              tone: "success",
              text: `${createdName} berhasil ditambahkan dan langsung tayang di peta publik.`,
            })
          }
        />
      )}
    </div>
  );
}
