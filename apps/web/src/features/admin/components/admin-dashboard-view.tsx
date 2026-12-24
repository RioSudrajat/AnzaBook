import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  Minus,
  RefreshCw,
  Server,
  XCircle,
} from "lucide-react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import {
  canViewSlaQueueKey,
  roleHasPermission,
} from "@starter/shared/permissions";
import type { AdminServiceHealthItemDto } from "@starter/shared/types";
import type { AdminDashboardPeriod } from "@starter/shared/validators/admin";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { useAdminDashboard } from "../hooks";
import {
  adminBadgeToneClass,
  buildCsvBlob,
  triggerFileDownload,
} from "../admin-finance-formatters";
import {
  formatAuditActionLabel,
  formatAuditTargetLabel,
} from "../admin-user-formatters";

const PERIOD_OPTIONS: ReadonlyArray<{
  value: AdminDashboardPeriod;
  label: string;
}> = [
  { value: "today", label: "Hari Ini" },
  { value: "7d", label: "7 Hari" },
  { value: "30d", label: "30 Hari" },
  { value: "month", label: "Bulan Ini" },
  { value: "quarter", label: "Kuartal" },
];

const READING_CHART_CONFIG = {
  activeReaders: {
    label: "Pengguna Aktif",
    color: "var(--color-accent-text)",
  },
  validSessions: {
    label: "Sesi Baca Valid",
    color: "var(--color-green)",
  },
  newUsers: {
    label: "Pengguna Baru",
    color: "var(--color-water)",
  },
  prevActiveReaders: {
    label: "Periode Sebelumnya",
    color: "var(--color-muted)",
  },
} satisfies ChartConfig;

const REVENUE_CHART_CONFIG = {
  nakamaNetIdr: {
    label: "Omzet Bersih Nakama",
    color: "var(--color-accent-text)",
  },
  creatorPoolIdr: {
    label: "Alokasi Creator Pool",
    color: "var(--color-green)",
  },
  singlePurchaseNetIdr: {
    label: "Penjualan Buku Satuan",
    color: "var(--color-water)",
  },
  communityLedgerIdr: {
    label: "Kas Komunitas",
    color: "var(--evt-accent-am)",
  },
} satisfies ChartConfig;

const FUNNEL_CHART_CONFIG = {
  count: {
    label: "Jumlah Pengguna",
    color: "var(--color-accent-text)",
  },
} satisfies ChartConfig;

const CATALOG_CHART_CONFIG = {
  free_open: {
    label: "Gratis Terbuka",
    color: "var(--color-green)",
  },
  nakama_subscription: {
    label: "Langganan Nakama",
    color: "var(--color-accent-text)",
  },
  single_purchase: {
    label: "Beli Putus Satuan",
    color: "var(--color-water)",
  },
} satisfies ChartConfig;

const SLA_AGE_CHART_CONFIG = {
  under24h: {
    label: "< 24 jam",
    color: "var(--color-green)",
  },
  h24To72h: {
    label: "24–72 jam",
    color: "var(--evt-accent-am)",
  },
  over72h: {
    label: "> 72 jam",
    color: "var(--color-error)",
  },
} satisfies ChartConfig;

function formatIdr(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatCompactIdr(amount: number): string {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)}jt`;
  if (amount >= 1_000) return `${Math.round(amount / 1_000)}rb`;
  return String(amount);
}

function formatAxisDate(raw: string): string {
  if (raw.includes(":")) return raw;
  const parts = raw.split("-");
  if (parts.length !== 3) return raw;
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "Mei",
    "Jun",
    "Jul",
    "Agu",
    "Sep",
    "Okt",
    "Nov",
    "Des",
  ];
  const monthIdx = Number(parts[1]) - 1;
  return `${Number(parts[2])} ${months[monthIdx] ?? parts[1]}`;
}

function computeDeltaPercent(current: number, previous: number): number | null {
  if (previous <= 0) {
    return current > 0 ? 100 : null;
  }
  return Math.round(((current - previous) / previous) * 100);
}

export function AdminDashboardView({
  currentUserRole,
  period: controlledPeriod,
  onPeriodChange,
}: {
  currentUserRole?: string | null;
  period?: AdminDashboardPeriod;
  onPeriodChange?: (next: AdminDashboardPeriod) => void;
}) {
  const [uncontrolledPeriod, setUncontrolledPeriod] =
    useState<AdminDashboardPeriod>("30d");
  const period = controlledPeriod ?? uncontrolledPeriod;
  const setPeriod = (next: AdminDashboardPeriod) => {
    if (onPeriodChange) {
      onPeriodChange(next);
    } else {
      setUncontrolledPeriod(next);
    }
  };
  const [visibleReadingSeries, setVisibleReadingSeries] = useState({
    activeReaders: true,
    validSessions: true,
    newUsers: true,
    prevActiveReaders: true,
  });
  const [revenueMode, setRevenueMode] = useState<"all" | "nakama_pool">("all");
  const [catalogMetric, setCatalogMetric] = useState<
    "bookCount" | "validReadMinutes"
  >("bookCount");

  const reducedMotion = usePrefersReducedMotion();
  const dashboardQuery = useAdminDashboard(period);
  const data = dashboardQuery.data;
  const nowMs = data?.generatedAt ? new Date(data.generatedAt).getTime() : null;

  const canReadAudit = currentUserRole
    ? roleHasPermission(currentUserRole, { audit: ["read"] })
    : false;

  const permittedSlaQueues = useMemo(
    () =>
      (data?.slaQueues ?? []).filter((q) =>
        canViewSlaQueueKey(currentUserRole, q.key),
      ),
    [data?.slaQueues, currentUserRole],
  );

  const activeSlaQueues = useMemo(
    () => permittedSlaQueues.filter((q) => q.pendingCount > 0),
    [permittedSlaQueues],
  );
  const cleanSlaQueues = useMemo(
    () => permittedSlaQueues.filter((q) => q.pendingCount === 0),
    [permittedSlaQueues],
  );
  const totalPermittedSla = useMemo(
    () => permittedSlaQueues.reduce((sum, q) => sum + q.pendingCount, 0),
    [permittedSlaQueues],
  );

  const slaChartData = useMemo(
    () =>
      activeSlaQueues.map((q) => ({
        name: q.label.replace(
          /^Verifikasi |^Pengajuan |^Kurasi |^Laporan |^Banding /,
          "",
        ),
        under24h: q.ageBuckets.under24h,
        h24To72h: q.ageBuckets.h24To72h,
        over72h: q.ageBuckets.over72h,
        total: q.pendingCount,
      })),
    [activeSlaQueues],
  );

  const catalogTotal = useMemo(
    () =>
      (data?.catalogBreakdown ?? []).reduce(
        (sum, row) => sum + row[catalogMetric],
        0,
      ),
    [data?.catalogBreakdown, catalogMetric],
  );

  const formatQueueAge = (iso: string | null): string => {
    if (!iso) return "Tidak ada antrean";
    if (nowMs === null) return "Memuat usia antrean…";
    const diffHours = Math.max(
      0,
      Math.floor((nowMs - new Date(iso).getTime()) / (1000 * 60 * 60)),
    );
    if (diffHours < 1) return "Tertua: < 1 jam lalu";
    if (diffHours < 24) return `Tertua: ${diffHours} jam lalu`;
    const diffDays = Math.floor(diffHours / 24);
    return `Tertua: ${diffDays} hari lalu`;
  };

  const handleExportCsv = () => {
    if (!data) return;
    const rows: string[][] = [
      ["Metrik", "Nilai"],
      ["Periode", data.period],
      ["Total Pengguna Terdaftar", String(data.northStar.totalUsers)],
      ["Pengguna Baru di Periode", String(data.northStar.newUsersInPeriod)],
      [
        "Pengguna Aktif (Membaca di Periode)",
        String(data.northStar.activeReadersInPeriod),
      ],
      [
        "Rasio Sesi Baca Valid (>= 2 mnt)",
        `${data.northStar.validFirstReadRatePercent}%`,
      ],
      ["Member Nakama Aktif", String(data.northStar.activeNakamaMembers)],
      ["Katalog Buku Tayang", String(data.northStar.publishedBooksCount)],
    ];
    if (data.finance) {
      rows.push(
        ["Omzet Bersih Nakama (IDR)", String(data.finance.netNakamaRevenueIdr)],
        [
          `Alokasi Creator Pool ${data.finance.creatorPoolRatePercent}% (IDR)`,
          String(data.finance.creatorPoolIdr),
        ],
        [
          "Omzet Beli Putus Satuan (IDR)",
          String(data.finance.singlePurchaseNetRevenueIdr),
        ],
        [
          "Kas Komunitas Tertahan (IDR)",
          String(data.finance.unpaidCommunityLedgerIdr),
        ],
      );
    }
    const blob = buildCsvBlob(rows);
    triggerFileDownload(
      blob,
      `anzabook-ringkasan-dashboard-${data.period}.csv`,
    );
  };

  const readingSpark = useMemo(
    () => (data?.series.readingGrowth ?? []).slice(-14),
    [data?.series.readingGrowth],
  );

  const newUsersDelta = data
    ? computeDeltaPercent(
        data.northStar.newUsersInPeriod,
        data.previousPeriod.newUsersInPeriod,
      )
    : null;
  const activeReadersDelta = data
    ? computeDeltaPercent(
        data.northStar.activeReadersInPeriod,
        data.previousPeriod.activeReadersInPeriod,
      )
    : null;
  const validRateDeltaPp = data
    ? data.northStar.validFirstReadRatePercent -
      data.previousPeriod.validFirstReadRatePercent
    : null;
  const nakamaRevDelta =
    data?.finance && data.previousPeriod.netNakamaRevenueIdr !== null
      ? computeDeltaPercent(
          data.finance.netNakamaRevenueIdr,
          data.previousPeriod.netNakamaRevenueIdr,
        )
      : null;
  const singleRevDelta =
    data?.finance && data.previousPeriod.singlePurchaseNetRevenueIdr !== null
      ? computeDeltaPercent(
          data.finance.singlePurchaseNetRevenueIdr,
          data.previousPeriod.singlePurchaseNetRevenueIdr,
        )
      : null;

  return (
    <div className="space-y-6">
      {/* Period Selector & Utility Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Rentang waktu metrik dashboard"
          className="flex flex-nowrap overflow-x-auto gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-1"
        >
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={period === opt.value}
              onClick={() => setPeriod(opt.value)}
              className={`min-h-11 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                period === opt.value
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {dashboardQuery.isFetching && data && (
            <span
              role="status"
              className="text-[11px] font-medium text-muted-foreground"
            >
              Memperbarui…
            </span>
          )}
          <button
            type="button"
            onClick={() => void dashboardQuery.refetch()}
            disabled={dashboardQuery.isFetching}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`size-3.5 ${dashboardQuery.isFetching ? "animate-spin motion-reduce:animate-none" : ""}`}
              aria-hidden="true"
            />
            <span>Muat Ulang</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!data}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
          >
            <Download className="size-3.5" aria-hidden="true" />
            <span>Ekspor CSV</span>
          </button>
        </div>
      </div>

      {dashboardQuery.isError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs text-destructive"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            <span>
              Gagal memuat ringkasan dashboard. Periksa koneksi server lalu coba
              lagi.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void dashboardQuery.refetch()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-destructive/30 bg-[var(--color-paper-2)] px-3 font-semibold text-foreground hover:bg-muted cursor-pointer"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>Coba Lagi</span>
          </button>
        </div>
      )}

      {/* Row 1: Growth KPI Cards with Delta & Mini Sparkline */}
      <section aria-label="Metrik Utama Pertumbuhan" className="space-y-2.5">
        <h2 className="text-xs font-semibold text-muted-foreground">
          Metrik Pertumbuhan Pengguna
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <MetricCard
            label="Total Pengguna"
            value={
              data ? data.northStar.totalUsers.toLocaleString("id-ID") : "…"
            }
            sub={
              data
                ? `+${data.northStar.newUsersInPeriod.toLocaleString("id-ID")} baru`
                : undefined
            }
            deltaPercent={newUsersDelta}
            sparkData={readingSpark.map((d) => d.newUsers)}
            sparkColor="var(--color-water)"
          />
          <MetricCard
            label="Pengguna Aktif"
            value={
              data
                ? data.northStar.activeReadersInPeriod.toLocaleString("id-ID")
                : "…"
            }
            sub="Membaca di periode ini"
            deltaPercent={activeReadersDelta}
            sparkData={readingSpark.map((d) => d.activeReaders)}
            sparkColor="var(--color-accent-text)"
          />
          <MetricCard
            label="Sesi Baca Valid"
            value={data ? `${data.northStar.validFirstReadRatePercent}%` : "…"}
            sub="Durasi ≥ 2 menit"
            deltaPoints={validRateDeltaPp}
            sparkData={readingSpark.map((d) => d.validSessions)}
            sparkColor="var(--color-green)"
          />
          <MetricCard
            label="Member Nakama Aktif"
            value={
              data
                ? data.northStar.activeNakamaMembers.toLocaleString("id-ID")
                : "…"
            }
            sub="Langganan berjalan"
          />
          <MetricCard
            label="Katalog Buku Tayang"
            value={
              data
                ? data.northStar.publishedBooksCount.toLocaleString("id-ID")
                : "…"
            }
            sub="Judul aktif publik"
          />
          <MetricCard
            label="Antrean SLA Divisi"
            value={data ? totalPermittedSla.toLocaleString("id-ID") : "…"}
            sub={
              totalPermittedSla > 0
                ? "Menunggu tindakan staf"
                : "Seluruh antrean bersih"
            }
          />
        </div>
      </section>

      {/* Row 2: Chart 1 (Reading & Growth) + Chart 2 (Revenue Composition, if finance allowed) */}
      <div
        className={`grid grid-cols-1 gap-6 ${
          data?.finance ? "xl:grid-cols-2" : ""
        }`}
      >
        <figure className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <figcaption className="font-serif text-base font-bold text-foreground">
                Tren Pertumbuhan Pengguna &amp; Aktivitas Baca
              </figcaption>
              <p className="text-xs text-muted-foreground">
                Bandingkan pengguna aktif membaca, sesi valid (≥ 2 menit), dan
                pendaftaran baru terhadap periode sebelumnya.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  [
                    "activeReaders",
                    "Pengguna Aktif",
                    "var(--color-accent-text)",
                  ],
                  ["validSessions", "Sesi Valid", "var(--color-green)"],
                  ["newUsers", "Pengguna Baru", "var(--color-water)"],
                  ["prevActiveReaders", "Periode Lalu", "var(--color-muted)"],
                ] as const
              ).map(([key, label, dotColor]) => {
                const active = visibleReadingSeries[key];
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setVisibleReadingSeries((prev) => ({
                        ...prev,
                        [key]: !prev[key],
                      }))
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? "border-foreground/30 bg-[var(--color-paper)] text-foreground"
                        : "border-[var(--color-rule)] text-muted-foreground opacity-60"
                    }`}
                  >
                    <span
                      className="size-2 rounded-full shrink-0"
                      style={{ backgroundColor: dotColor }}
                      aria-hidden="true"
                    />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <ChartContainer
            config={READING_CHART_CONFIG}
            className="h-64 w-full aspect-auto"
          >
            <ComposedChart
              data={data?.series.readingGrowth ?? []}
              margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
            >
              <defs>
                <linearGradient
                  id="dashActiveReaders"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="5%"
                    stopColor="var(--color-activeReaders)"
                    stopOpacity={0.28}
                  />
                  <stop
                    offset="95%"
                    stopColor="var(--color-activeReaders)"
                    stopOpacity={0.02}
                  />
                </linearGradient>
                <linearGradient
                  id="dashValidSessions"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="5%"
                    stopColor="var(--color-validSessions)"
                    stopOpacity={0.22}
                  />
                  <stop
                    offset="95%"
                    stopColor="var(--color-validSessions)"
                    stopOpacity={0.02}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis
                dataKey="date"
                tickFormatter={formatAxisDate}
                tickLine={false}
                axisLine={false}
                minTickGap={24}
              />
              <YAxis
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
                width={42}
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(value) => formatAxisDate(String(value))}
                  />
                }
              />
              {visibleReadingSeries.activeReaders && (
                <Area
                  type="monotone"
                  dataKey="activeReaders"
                  stroke="var(--color-activeReaders)"
                  strokeWidth={2}
                  fill="url(#dashActiveReaders)"
                  isAnimationActive={!reducedMotion}
                />
              )}
              {visibleReadingSeries.validSessions && (
                <Area
                  type="monotone"
                  dataKey="validSessions"
                  stroke="var(--color-validSessions)"
                  strokeWidth={2}
                  fill="url(#dashValidSessions)"
                  isAnimationActive={!reducedMotion}
                />
              )}
              {visibleReadingSeries.newUsers && (
                <Line
                  type="monotone"
                  dataKey="newUsers"
                  stroke="var(--color-newUsers)"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={!reducedMotion}
                />
              )}
              {visibleReadingSeries.prevActiveReaders && (
                <Line
                  type="monotone"
                  dataKey="prevActiveReaders"
                  stroke="var(--color-prevActiveReaders)"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  dot={false}
                  isAnimationActive={!reducedMotion}
                />
              )}
            </ComposedChart>
          </ChartContainer>
        </figure>

        {data?.finance && data.series.revenue && (
          <figure className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <figcaption className="font-serif text-base font-bold text-foreground">
                  Komposisi Pendapatan Bersih (Di Luar PPN)
                </figcaption>
                <p className="text-xs text-muted-foreground">
                  Arus pendapatan bersih Nakama, alokasi Creator Pool (
                  {data.finance.creatorPoolRatePercent}%), buku satuan, dan kas
                  komunitas.
                </p>
              </div>
              <div
                role="group"
                aria-label="Mode tampilan grafik keuangan"
                className="flex gap-1 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] p-0.5 text-[11px]"
              >
                <button
                  type="button"
                  aria-pressed={revenueMode === "all"}
                  onClick={() => setRevenueMode("all")}
                  className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                    revenueMode === "all"
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Semua Sumber
                </button>
                <button
                  type="button"
                  aria-pressed={revenueMode === "nakama_pool"}
                  onClick={() => setRevenueMode("nakama_pool")}
                  className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                    revenueMode === "nakama_pool"
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Nakama &amp; Pool
                </button>
              </div>
            </div>

            <ChartContainer
              config={REVENUE_CHART_CONFIG}
              className="h-64 w-full aspect-auto"
            >
              <BarChart
                data={data.series.revenue}
                margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
              >
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tickFormatter={formatAxisDate}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={24}
                />
                <YAxis
                  tickFormatter={(val) => formatCompactIdr(Number(val))}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      labelFormatter={(value) => formatAxisDate(String(value))}
                      formatter={(value, name) => (
                        <div className="flex w-full items-center justify-between gap-4">
                          <span className="text-muted-foreground">
                            {REVENUE_CHART_CONFIG[
                              name as keyof typeof REVENUE_CHART_CONFIG
                            ]?.label ?? String(name)}
                          </span>
                          <span className="font-mono font-semibold tabular-nums text-foreground">
                            {formatIdr(Number(value))}
                          </span>
                        </div>
                      )}
                    />
                  }
                />
                <Bar
                  dataKey="nakamaNetIdr"
                  stackId={revenueMode === "all" ? "rev" : undefined}
                  fill="var(--color-nakamaNetIdr)"
                  radius={revenueMode === "all" ? [0, 0, 0, 0] : [3, 3, 0, 0]}
                  isAnimationActive={!reducedMotion}
                />
                {revenueMode === "nakama_pool" ? (
                  <Bar
                    dataKey="creatorPoolIdr"
                    fill="var(--color-creatorPoolIdr)"
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={!reducedMotion}
                  />
                ) : (
                  <>
                    <Bar
                      dataKey="singlePurchaseNetIdr"
                      stackId="rev"
                      fill="var(--color-singlePurchaseNetIdr)"
                      radius={[0, 0, 0, 0]}
                      isAnimationActive={!reducedMotion}
                    />
                    <Bar
                      dataKey="communityLedgerIdr"
                      stackId="rev"
                      fill="var(--color-communityLedgerIdr)"
                      radius={[3, 3, 0, 0]}
                      isAnimationActive={!reducedMotion}
                    />
                  </>
                )}
              </BarChart>
            </ChartContainer>
          </figure>
        )}
      </div>

      {/* Finance Summary Strip (when permitted) */}
      {data?.finance && (
        <section aria-label="Ringkasan Keuangan Bersih" className="space-y-2.5">
          <h2 className="text-xs font-semibold text-muted-foreground">
            Ringkasan Keuangan Bersih (Di Luar PPN)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <MetricCard
              label="Omzet Bersih Nakama"
              value={formatIdr(data.finance.netNakamaRevenueIdr)}
              sub={`${data.finance.paidOrdersCount} transaksi lunas`}
              deltaPercent={nakamaRevDelta}
            />
            <MetricCard
              label={`Alokasi Creator Pool (${data.finance.creatorPoolRatePercent}%)`}
              value={formatIdr(data.finance.creatorPoolIdr)}
              sub="Tarif aktif dari Ekonomi & Afiliasi"
            />
            <MetricCard
              label="Penjualan Buku Satuan"
              value={formatIdr(data.finance.singlePurchaseNetRevenueIdr)}
              sub="Beli putus digital bersih"
              deltaPercent={singleRevDelta}
            />
            <MetricCard
              label="Kas Komunitas Tertahan"
              value={formatIdr(data.finance.unpaidCommunityLedgerIdr)}
              sub="Menunggu kliring / pencairan"
            />
          </div>
        </section>
      )}

      {/* Row 3: Chart 3 (Activation Funnel) + Chart 4 (Catalog Breakdown Donut) */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-6">
        <figure className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-4">
          <div>
            <figcaption className="font-serif text-base font-bold text-foreground">
              Corong Aktivasi &amp; Konversi Pengguna
            </figcaption>
            <p className="text-xs text-muted-foreground">
              Konversi keseluruhan akun terdaftar dari verifikasi email hingga
              langganan Nakama atau pembelian buku.
            </p>
          </div>

          <ChartContainer
            config={FUNNEL_CHART_CONFIG}
            className="h-56 w-full aspect-auto"
          >
            <BarChart
              data={data?.funnel ?? []}
              layout="vertical"
              margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
            >
              <CartesianGrid horizontal={false} strokeDasharray="3 3" />
              <XAxis
                type="number"
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                type="category"
                dataKey="label"
                tickLine={false}
                axisLine={false}
                width={116}
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    formatter={(value, _name, item) => (
                      <div className="flex w-full items-center justify-between gap-4">
                        <span className="text-muted-foreground">
                          {item.payload?.label}
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-foreground">
                          {Number(value).toLocaleString("id-ID")} (
                          {item.payload?.conversionPercent ?? 0}%)
                        </span>
                      </div>
                    )}
                  />
                }
              />
              <Bar
                dataKey="count"
                fill="var(--color-count)"
                radius={[0, 6, 6, 0]}
                barSize={22}
                isAnimationActive={!reducedMotion}
              />
            </BarChart>
          </ChartContainer>

          <ul className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[var(--color-rule)] border-t border-[var(--color-rule)] pt-3 text-[11px]">
            {(data?.funnel ?? []).map((step) => (
              <li
                key={step.step}
                className="py-1.5 sm:py-0 sm:px-2.5 first:sm:pl-0 last:sm:pr-0"
              >
                <p className="text-muted-foreground truncate">{step.label}</p>
                <p className="font-mono font-bold text-foreground tabular-nums">
                  {step.count.toLocaleString("id-ID")}{" "}
                  <span className="font-normal text-muted-foreground">
                    ({step.conversionPercent}%)
                  </span>
                </p>
              </li>
            ))}
          </ul>
        </figure>

        <figure className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <figcaption className="font-serif text-base font-bold text-foreground">
                Distribusi Katalog per Skema Akses
              </figcaption>
              <p className="text-xs text-muted-foreground">
                Sebaran judul aktif dan menit baca valid (≥ 2 menit) pada
                periode terpilih.
              </p>
            </div>
            <div
              role="group"
              aria-label="Pilih metrik katalog"
              className="flex gap-1 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] p-0.5 text-[11px]"
            >
              <button
                type="button"
                aria-pressed={catalogMetric === "bookCount"}
                onClick={() => setCatalogMetric("bookCount")}
                className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                  catalogMetric === "bookCount"
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Jumlah Buku
              </button>
              <button
                type="button"
                aria-pressed={catalogMetric === "validReadMinutes"}
                onClick={() => setCatalogMetric("validReadMinutes")}
                className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                  catalogMetric === "validReadMinutes"
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Menit Baca
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[190px_minmax(0,1fr)] items-center gap-4">
            {catalogTotal > 0 ? (
              <ChartContainer
                config={CATALOG_CHART_CONFIG}
                className="h-48 w-full aspect-auto"
              >
                <PieChart>
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        formatter={(value, _name, item) => (
                          <div className="flex w-full items-center justify-between gap-4">
                            <span className="text-muted-foreground">
                              {item.payload?.label}
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-foreground">
                              {Number(value).toLocaleString("id-ID")}{" "}
                              {catalogMetric === "bookCount" ? "buku" : "mnt"}
                            </span>
                          </div>
                        )}
                      />
                    }
                  />
                  <Pie
                    data={data?.catalogBreakdown ?? []}
                    dataKey={catalogMetric}
                    nameKey="label"
                    innerRadius={48}
                    outerRadius={76}
                    paddingAngle={2}
                    isAnimationActive={!reducedMotion}
                  >
                    {(data?.catalogBreakdown ?? []).map((entry) => (
                      <Cell
                        key={entry.policy}
                        fill={`var(--color-${entry.policy})`}
                      />
                    ))}
                  </Pie>
                </PieChart>
              </ChartContainer>
            ) : (
              <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-center text-xs text-muted-foreground">
                Belum ada{" "}
                {catalogMetric === "bookCount"
                  ? "judul tayang"
                  : "menit baca valid"}{" "}
                pada periode ini.
              </div>
            )}

            <ul className="divide-y divide-[var(--color-rule)]">
              {(data?.catalogBreakdown ?? []).map((row) => {
                const val = row[catalogMetric];
                const pct =
                  catalogTotal > 0 ? Math.round((val / catalogTotal) * 100) : 0;
                const dotColor =
                  CATALOG_CHART_CONFIG[row.policy]?.color ??
                  "var(--color-accent-text)";
                return (
                  <li
                    key={row.policy}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="size-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: dotColor }}
                        aria-hidden="true"
                      />
                      <span className="font-medium text-foreground truncate">
                        {row.label}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-right shrink-0">
                      <span className="font-semibold text-foreground">
                        {val.toLocaleString("id-ID")}{" "}
                        {catalogMetric === "bookCount" ? "buku" : "mnt"}
                      </span>{" "}
                      <span className="text-muted-foreground">({pct}%)</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </figure>
      </div>

      {/* Row 4: Chart 5 + SLA Queues | Service Health + Recent Audit */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-6 items-start">
        <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-base font-bold text-foreground flex items-center gap-2">
                <Clock
                  className="size-4 text-[var(--color-accent-text)]"
                  aria-hidden="true"
                />
                <span>Papan Antrean SLA Lintas Divisi</span>
              </h2>
              <p className="text-xs text-muted-foreground">
                Menampilkan antrean yang relevan dengan izin peran staf Anda.
              </p>
            </div>
            {slaChartData.length > 0 && (
              <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <span
                    className="size-2 rounded-full"
                    style={{ backgroundColor: "var(--color-green)" }}
                    aria-hidden="true"
                  />
                  &lt; 24j
                </span>
                <span className="inline-flex items-center gap-1">
                  <span
                    className="size-2 rounded-full"
                    style={{ backgroundColor: "var(--evt-accent-am)" }}
                    aria-hidden="true"
                  />
                  24–72j
                </span>
                <span className="inline-flex items-center gap-1">
                  <span
                    className="size-2 rounded-full"
                    style={{ backgroundColor: "var(--color-error)" }}
                    aria-hidden="true"
                  />
                  &gt; 72j
                </span>
              </div>
            )}
          </div>

          {slaChartData.length > 0 && (
            <figure className="space-y-1">
              <figcaption className="sr-only">
                Distribusi usia antrean SLA aktif berdasarkan kelompok jam
              </figcaption>
              <ChartContainer
                config={SLA_AGE_CHART_CONFIG}
                className="w-full aspect-auto"
                style={{ height: Math.max(110, slaChartData.length * 36 + 24) }}
              >
                <BarChart
                  data={slaChartData}
                  layout="vertical"
                  margin={{ top: 4, right: 12, left: 4, bottom: 0 }}
                >
                  <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    tickLine={false}
                    axisLine={false}
                    width={118}
                  />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar
                    dataKey="under24h"
                    stackId="sla"
                    fill="var(--color-under24h)"
                    barSize={16}
                    isAnimationActive={!reducedMotion}
                  />
                  <Bar
                    dataKey="h24To72h"
                    stackId="sla"
                    fill="var(--color-h24To72h)"
                    barSize={16}
                    isAnimationActive={!reducedMotion}
                  />
                  <Bar
                    dataKey="over72h"
                    stackId="sla"
                    fill="var(--color-over72h)"
                    radius={[0, 4, 4, 0]}
                    barSize={16}
                    isAnimationActive={!reducedMotion}
                  />
                </BarChart>
              </ChartContainer>
            </figure>
          )}

          {activeSlaQueues.length > 0 ? (
            <div className="divide-y divide-[var(--color-rule)]">
              {activeSlaQueues.map((item) => {
                const [toPath, queryString] = item.targetPath.split("?");
                const searchParams = queryString
                  ? Object.fromEntries(new URLSearchParams(queryString))
                  : undefined;
                return (
                  <Link
                    key={item.key}
                    to={toPath as "/admin"}
                    search={searchParams as never}
                    className="flex items-center justify-between gap-3 py-3 hover:bg-muted/40 -mx-2 px-2 rounded-xl transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">
                        {item.label}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatQueueAge(item.oldestCreatedAt)}
                        {item.ageBuckets.over72h > 0 && (
                          <span className="ml-2 font-semibold text-destructive">
                            · {item.ageBuckets.over72h} lewat 72 jam
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="inline-flex min-w-8 items-center justify-center rounded-full bg-[var(--color-accent-soft)] px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums text-[var(--color-accent-text)]">
                        {item.pendingCount}
                      </span>
                      <ArrowRight
                        className="size-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <p className="rounded-xl bg-[var(--color-paper)] border border-[var(--color-rule)] px-4 py-4 text-xs text-muted-foreground">
              Seluruh antrean SLA pada divisi Anda saat ini bersih (0 item
              menunggu).
            </p>
          )}

          {cleanSlaQueues.length > 0 && (
            <details className="editorial-disclosure pt-1">
              <summary className="text-xs font-medium text-muted-foreground hover:text-foreground">
                {cleanSlaQueues.length} antrean lainnya sudah bersih (0 item)
              </summary>
              <div className="mt-2 divide-y divide-[var(--color-rule)]">
                {cleanSlaQueues.map((item) => {
                  const [toPath, queryString] = item.targetPath.split("?");
                  const searchParams = queryString
                    ? Object.fromEntries(new URLSearchParams(queryString))
                    : undefined;
                  return (
                    <Link
                      key={item.key}
                      to={toPath as "/admin"}
                      search={searchParams as never}
                      className="flex items-center justify-between gap-3 py-2.5 hover:bg-muted/40 -mx-2 px-2 rounded-xl transition-colors"
                    >
                      <span className="text-xs font-medium text-muted-foreground truncate">
                        {item.label}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground shrink-0">
                        <span>0</span>
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </span>
                    </Link>
                  );
                })}
              </div>
            </details>
          )}
        </section>

        <div className="space-y-6">
          {/* Flat list inside card (zero nested cards!) with accurate 3-state health badges */}
          <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
            <h2 className="font-serif text-base font-bold text-foreground flex items-center gap-2">
              <Server
                className="size-4 text-[var(--color-accent-text)]"
                aria-hidden="true"
              />
              <span>Kesehatan Layanan</span>
            </h2>
            <ul className="divide-y divide-[var(--color-rule)]">
              {(data?.serviceHealth ?? []).map((svc) => (
                <li
                  key={svc.key}
                  className="flex items-center justify-between gap-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground">{svc.label}</p>
                    <p className="text-muted-foreground">{svc.detail}</p>
                  </div>
                  <ServiceHealthBadge status={svc.status} />
                </li>
              ))}
            </ul>
          </section>

          {canReadAudit && (
            <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-serif text-base font-bold text-foreground flex items-center gap-2">
                  <Activity
                    className="size-4 text-[var(--color-accent-text)]"
                    aria-hidden="true"
                  />
                  <span>Log Audit Terbaru</span>
                </h2>
                <Link
                  to="/admin/system"
                  search={{ tab: "audit" }}
                  className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
                >
                  Lihat semua
                </Link>
              </div>

              {data?.recentAuditLogs.length ? (
                <ul className="divide-y divide-[var(--color-rule)]">
                  {data.recentAuditLogs.map((log) => (
                    <li key={log.id}>
                      <Link
                        to="/admin/system"
                        search={{
                          tab: "audit",
                          q: log.reqId || log.targetId || log.action,
                        }}
                        className="flex items-start gap-2.5 py-2.5 -mx-2 px-2 rounded-xl hover:bg-muted/40 transition-colors min-h-11 text-xs"
                      >
                        <EntityAvatar
                          name={log.actorName}
                          src={log.actorImage}
                          size="xs"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-foreground truncate">
                              {formatAuditActionLabel(log.action)}
                            </span>
                            <span className="text-[11px] text-muted-foreground font-mono shrink-0">
                              {new Date(log.createdAt).toLocaleString("id-ID", {
                                timeZone: "Asia/Jakarta",
                                day: "2-digit",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                          <p className="text-muted-foreground truncate">
                            {log.actorName} ·{" "}
                            {log.reason ||
                              formatAuditTargetLabel(log.targetType)}
                          </p>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  Belum ada catatan aktivitas audit pada periode ini.
                </p>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function ServiceHealthBadge({
  status,
}: {
  status: AdminServiceHealthItemDto["status"];
}) {
  if (status === "healthy") {
    return (
      <span
        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold ${adminBadgeToneClass("success")}`}
      >
        <CheckCircle2 className="size-3" aria-hidden="true" />
        <span>Sehat</span>
      </span>
    );
  }
  if (status === "degraded") {
    return (
      <span
        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold ${adminBadgeToneClass("danger")}`}
      >
        <XCircle className="size-3" aria-hidden="true" />
        <span>Terganggu</span>
      </span>
    );
  }
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold ${adminBadgeToneClass("warning")}`}
    >
      <AlertTriangle className="size-3" aria-hidden="true" />
      <span>
        {status === "unconfigured" ? "Belum Dikonfigurasi" : "Mode Lokal"}
      </span>
    </span>
  );
}

function MetricCard({
  label,
  value,
  sub,
  deltaPercent,
  deltaPoints,
  sparkData,
  sparkColor = "var(--color-accent-text)",
}: {
  label: string;
  value: string;
  sub?: string;
  deltaPercent?: number | null;
  deltaPoints?: number | null;
  sparkData?: number[];
  sparkColor?: string;
}) {
  const hasDelta =
    (deltaPercent !== undefined && deltaPercent !== null) ||
    (deltaPoints !== undefined && deltaPoints !== null);
  const numericDelta =
    deltaPercent !== undefined && deltaPercent !== null
      ? deltaPercent
      : (deltaPoints ?? 0);
  const deltaSuffix =
    deltaPercent !== undefined && deltaPercent !== null ? "%" : " pp";

  const sparkRows = useMemo(
    () => (sparkData ?? []).map((v, idx) => ({ idx, v })),
    [sparkData],
  );

  return (
    <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 flex flex-col justify-between gap-2">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-1.5">
          <p className="text-xs font-medium text-muted-foreground truncate">
            {label}
          </p>
          {hasDelta && (
            <span
              className={`inline-flex items-center gap-0.5 font-mono text-[11px] font-semibold tabular-nums shrink-0 ${
                numericDelta > 0
                  ? "text-[var(--color-green)]"
                  : numericDelta < 0
                    ? "text-destructive"
                    : "text-muted-foreground"
              }`}
            >
              {numericDelta > 0 ? (
                <ArrowUpRight className="size-3" aria-hidden="true" />
              ) : numericDelta < 0 ? (
                <ArrowDownRight className="size-3" aria-hidden="true" />
              ) : (
                <Minus className="size-3" aria-hidden="true" />
              )}
              <span>
                {numericDelta > 0 ? `+${numericDelta}` : numericDelta}
                {deltaSuffix}
              </span>
            </span>
          )}
        </div>
        <p className="font-mono text-lg sm:text-xl font-bold text-foreground tabular-nums truncate">
          {value}
        </p>
        {sub && (
          <p className="text-[11px] text-muted-foreground truncate">{sub}</p>
        )}
      </div>

      {sparkRows.length >= 2 && (
        <div className="h-7 w-full" aria-hidden="true">
          <ResponsiveContainer
            width="100%"
            height="100%"
            initialDimension={{ width: 160, height: 28 }}
          >
            <LineChart data={sparkRows}>
              <Line
                type="monotone"
                dataKey="v"
                stroke={sparkColor}
                strokeWidth={1.75}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
