import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Clock,
  Download,
  RefreshCw,
  Server,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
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
import {
  adminBadgeToneClass,
  buildCsvBlob,
  triggerFileDownload,
} from "../admin-finance-formatters";
import {
  formatAuditActionLabel,
  formatAuditTargetLabel,
} from "../admin-user-formatters";
import { useAdminDashboard } from "../hooks";
import { AdminRetentionPanel } from "./admin-retention-panel";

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

const TRAFFIC_CHART_CONFIG = {
  guestVisitors: {
    label: "Pengunjung Tamu",
    color: "var(--admin-chart-tangerine)",
  },
  signedInActive: {
    label: "Akun Terdaftar",
    color: "var(--admin-chart-ink)",
  },
  guestConversions: {
    label: "Jadi Akun",
    color: "var(--admin-chart-charcoal)",
  },
  prevTotalVisitors: {
    label: "Periode Lalu",
    color: "var(--admin-chart-prev)",
  },
} satisfies ChartConfig;

const READING_CHART_CONFIG = {
  activeReaders: {
    label: "Pembaca E-Reader",
    color: "var(--admin-chart-tangerine)",
  },
  validSessions: {
    label: "Sesi Valid",
    color: "var(--admin-chart-ink)",
  },
  newUsers: {
    label: "Pengguna Baru",
    color: "var(--admin-chart-stone)",
  },
  prevActiveReaders: {
    label: "Periode Lalu",
    color: "var(--admin-chart-prev)",
  },
} satisfies ChartConfig;

const REVENUE_CHART_CONFIG = {
  creatorPoolIdr: {
    label: "Creator Pool",
    color: "var(--admin-chart-ink)",
  },
  nakamaNetIdr: {
    label: "Nakama",
    color: "var(--admin-chart-tangerine)",
  },
  singlePurchaseNetIdr: {
    label: "Buku Satuan",
    color: "var(--admin-chart-stone)",
  },
  communityLedgerIdr: {
    label: "Kas Komunitas",
    color: "var(--admin-chart-sand)",
  },
} satisfies ChartConfig;

const FUNNEL_CHART_CONFIG = {
  count: {
    label: "Jumlah Pengguna",
    color: "var(--admin-chart-ink)",
  },
} satisfies ChartConfig;

const FUNNEL_STEP_COLORS = [
  "var(--admin-chart-ink)",
  "var(--admin-chart-charcoal)",
  "var(--admin-chart-stone)",
  "var(--admin-chart-burnt)",
  "var(--admin-chart-tangerine)",
] as const;

const CATALOG_CHART_CONFIG = {
  free_open: {
    label: "Gratis Terbuka",
    color: "var(--admin-chart-ink)",
  },
  nakama_subscription: {
    label: "Langganan Nakama",
    color: "var(--admin-chart-tangerine)",
  },
  single_purchase: {
    label: "Beli Putus Satuan",
    color: "var(--admin-chart-stone)",
  },
} satisfies ChartConfig;

const SLA_AGE_CHART_CONFIG = {
  under24h: {
    label: "< 24 jam",
    color: "var(--admin-chart-stone)",
  },
  h24To72h: {
    label: "24–72 jam",
    color: "var(--admin-chart-tangerine)",
  },
  over72h: {
    label: "> 72 jam",
    color: "var(--admin-chart-danger)",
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

  const [trendMode, setTrendMode] = useState<"traffic" | "reading">("traffic");
  const [visibleTrafficSeries, setVisibleTrafficSeries] = useState({
    guestVisitors: true,
    signedInActive: true,
    guestConversions: true,
    prevTotalVisitors: true,
  });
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

  const serviceHealthItems = data?.serviceHealth ?? [];
  const healthyServicesCount = serviceHealthItems.filter(
    (svc) => svc.status === "healthy",
  ).length;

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
      [
        "Pengunjung Tamu App (Periode)",
        String(data.appTraffic.guestVisitorsInPeriod),
      ],
      [
        "Tamu Baru di Periode",
        String(data.appTraffic.newGuestVisitorsInPeriod),
      ],
      [
        "Tamu Kembali di Periode",
        String(data.appTraffic.returningGuestVisitorsInPeriod),
      ],
      [
        "Pengguna Terdaftar Aktif App (Periode)",
        String(data.appTraffic.signedInActiveInPeriod),
      ],
      [
        "Total Pengunjung Unik App (Periode)",
        String(data.appTraffic.totalAppVisitorsInPeriod),
      ],
      [
        "Konversi Tamu ke Akun (Periode)",
        String(data.appTraffic.guestToAccountConversionsInPeriod),
      ],
      ["Total Pengguna Terdaftar", String(data.northStar.totalUsers)],
      ["Pengguna Baru di Periode", String(data.northStar.newUsersInPeriod)],
      [
        "Pembaca E-Reader Aktif (Periode)",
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

  const trafficSpark = useMemo(
    () => (data?.series.appTraffic ?? []).slice(-14),
    [data?.series.appTraffic],
  );
  const readingSpark = useMemo(
    () => (data?.series.readingGrowth ?? []).slice(-14),
    [data?.series.readingGrowth],
  );

  const guestVisitorsDelta = data
    ? computeDeltaPercent(
        data.appTraffic.guestVisitorsInPeriod,
        data.appTraffic.prevGuestVisitorsInPeriod,
      )
    : null;
  const signedInActiveDelta = data
    ? computeDeltaPercent(
        data.appTraffic.signedInActiveInPeriod,
        data.appTraffic.prevSignedInActiveInPeriod,
      )
    : null;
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

  const hasRevenueSeriesData = useMemo(
    () =>
      (data?.series.revenue ?? []).some(
        (pt) =>
          pt.nakamaNetIdr > 0 ||
          pt.creatorPoolIdr > 0 ||
          pt.singlePurchaseNetIdr > 0 ||
          pt.communityLedgerIdr > 0,
      ),
    [data?.series.revenue],
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Page Header & Period Controls */}
      <header className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <h1 className="font-serif text-2xl sm:text-[26px] font-bold tracking-tight text-foreground leading-tight">
              Dashboard
            </h1>
            <p className="hidden sm:block text-xs text-muted-foreground">
              Kunjungan area app, retensi, pendapatan bersih, dan kesehatan
              layanan · Staf dikecualikan.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Desktop inline period switcher */}
            <div
              role="tablist"
              aria-label="Rentang waktu metrik dashboard"
              className="hidden xl:inline-flex gap-0.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-1"
            >
              {PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={period === opt.value}
                  onClick={() => setPeriod(opt.value)}
                  className={`h-8 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    period === opt.value
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!data}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-foreground px-3.5 text-xs font-semibold text-background hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              <Download
                className="hidden sm:inline-block size-3.5"
                aria-hidden="true"
              />
              <span>Ekspor CSV</span>
            </button>
          </div>
        </div>

        {/* Mobile & Tablet full-width 5-column period bar */}
        <div
          role="tablist"
          aria-label="Rentang waktu metrik dashboard"
          className="grid grid-cols-5 gap-0.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-1 xl:hidden"
        >
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={period === opt.value}
              onClick={() => setPeriod(opt.value)}
              className={`min-h-10 rounded-lg px-1 text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                period === opt.value
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </header>

      {dashboardQuery.isError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--color-rule)] border-l-[3px] border-l-[var(--admin-chart-danger)] bg-[var(--color-paper-2)] px-4 py-3 text-xs text-foreground"
        >
          <div className="flex items-center gap-2">
            <AlertCircle
              className="size-4 shrink-0 text-[var(--admin-chart-danger)]"
              aria-hidden="true"
            />
            <span>
              Gagal memuat ringkasan dashboard. Periksa koneksi server lalu coba
              lagi.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void dashboardQuery.refetch()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-foreground px-3 font-semibold text-background hover:opacity-90 cursor-pointer"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>Coba Lagi</span>
          </button>
        </div>
      )}

      {/* Row 1: Unified Primary 4-Column Growth & Traffic Strip + 3-Column Operational Strip */}
      <section aria-label="Metrik Utama Pertumbuhan" className="space-y-3">
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-px rounded-2xl border border-[var(--color-rule)] bg-[var(--color-rule)]">
          <MetricCell
            className="rounded-tl-[15px] xl:rounded-l-[15px]"
            label="Pengunjung Tamu App"
            mobileLabel="Tamu App"
            value={
              data
                ? data.appTraffic.guestVisitorsInPeriod.toLocaleString("id-ID")
                : "…"
            }
            sub={
              data
                ? `${data.appTraffic.returningGuestVisitorsInPeriod.toLocaleString("id-ID")} kembali · ${data.appTraffic.guestToAccountConversionsInPeriod.toLocaleString("id-ID")} jadi akun`
                : undefined
            }
            deltaPercent={guestVisitorsDelta}
            deltaAccent
            sparkPoints={trafficSpark.map((d) => ({
              date: d.date,
              value: d.guestVisitors,
            }))}
            sparkUnit="tamu"
            sparkColor="var(--admin-chart-tangerine)"
          />
          <MetricCell
            className="rounded-tr-[15px] xl:rounded-none"
            label="Pengguna Aktif App"
            mobileLabel="Aktif App"
            value={
              data
                ? data.appTraffic.signedInActiveInPeriod.toLocaleString("id-ID")
                : "…"
            }
            sub="Akun terdaftar buka app"
            deltaPercent={signedInActiveDelta}
            sparkPoints={trafficSpark.map((d) => ({
              date: d.date,
              value: d.signedInActive,
            }))}
            sparkUnit="akun terdaftar"
            sparkColor="var(--admin-chart-ink)"
          />
          <MetricCell
            className="rounded-bl-[15px] xl:rounded-none"
            label="Total Pengguna"
            mobileLabel="Pengguna"
            value={
              data ? data.northStar.totalUsers.toLocaleString("id-ID") : "…"
            }
            sub={
              data
                ? `+${data.northStar.newUsersInPeriod.toLocaleString("id-ID")} baru di periode ini`
                : undefined
            }
            deltaPercent={newUsersDelta}
            sparkPoints={readingSpark.map((d) => ({
              date: d.date,
              value: d.newUsers,
            }))}
            sparkUnit="pengguna baru"
            sparkColor="var(--admin-chart-charcoal)"
          />
          <MetricCell
            className="rounded-br-[15px] xl:rounded-r-[15px]"
            label="Pembaca E-Reader"
            mobileLabel="Pembaca Reader"
            value={
              data
                ? data.northStar.activeReadersInPeriod.toLocaleString("id-ID")
                : "…"
            }
            sub={
              data
                ? `Valid ${data.northStar.validFirstReadRatePercent}% (≥ 2 mnt)`
                : undefined
            }
            deltaPercent={activeReadersDelta}
            sparkPoints={readingSpark.map((d) => ({
              date: d.date,
              value: d.activeReaders,
            }))}
            sparkUnit="pembaca"
            sparkColor="var(--admin-chart-burnt)"
          />
        </div>

        {/* Unified 3-Column Operational Strip (stays 3-column row on mobile too!) */}
        <div className="grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-[var(--color-rule)] bg-[var(--color-rule)]">
          <MetricCell
            label="Member Nakama Aktif"
            mobileLabel="Nakama Aktif"
            value={
              data
                ? data.northStar.activeNakamaMembers.toLocaleString("id-ID")
                : "…"
            }
            sub="Langganan berjalan"
            compact
            hideSubOnMobile
          />
          <MetricCell
            label="Katalog Buku Tayang"
            mobileLabel="Katalog Tayang"
            value={
              data
                ? data.northStar.publishedBooksCount.toLocaleString("id-ID")
                : "…"
            }
            sub="Judul aktif publik"
            compact
            hideSubOnMobile
          />
          <MetricCell
            label="Antrean SLA Divisi"
            mobileLabel="Antrean SLA"
            value={data ? totalPermittedSla.toLocaleString("id-ID") : "…"}
            sub={
              totalPermittedSla > 0
                ? "Menunggu tindakan staf"
                : "Seluruh antrean bersih"
            }
            compact
            hideSubOnMobile
          />
        </div>
      </section>

      {/* Row 2: Dual Charts — App Traffic/Reading Trend + Solid Revenue Composition */}
      <div
        className={`grid grid-cols-1 gap-5 sm:gap-6 ${
          data?.finance ? "xl:grid-cols-2" : ""
        }`}
      >
        <figure className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5">
            <div className="min-w-0 space-y-0.5">
              <figcaption className="font-serif text-base font-bold text-foreground">
                <span className="sm:hidden">Tren Kunjungan App</span>
                <span className="hidden sm:inline">
                  Tren Kunjungan &amp; Aktivitas Baca
                </span>
              </figcaption>
              <p className="hidden sm:block text-xs text-muted-foreground">
                {trendMode === "traffic"
                  ? "Pengunjung unik harian di area app (WIB) dipisah antara tamu dan akun terdaftar."
                  : "Pembaca E-Reader, sesi valid (≥ 2 menit), dan pendaftaran baru terhadap periode lalu."}
              </p>
            </div>
            <div
              role="group"
              aria-label="Pilih mode tren"
              className="grid grid-cols-2 sm:inline-flex shrink-0 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] p-0.5 text-[11.5px]"
            >
              <button
                type="button"
                aria-pressed={trendMode === "traffic"}
                onClick={() => setTrendMode("traffic")}
                className={`min-h-9 sm:min-h-0 rounded-md px-2.5 py-1 font-semibold whitespace-nowrap cursor-pointer ${
                  trendMode === "traffic"
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Kunjungan App
              </button>
              <button
                type="button"
                aria-pressed={trendMode === "reading"}
                onClick={() => setTrendMode("reading")}
                className={`min-h-9 sm:min-h-0 rounded-md px-2.5 py-1 font-semibold whitespace-nowrap cursor-pointer ${
                  trendMode === "reading"
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Aktivitas Baca
              </button>
            </div>
          </div>

          {/* Clean inline legend toggles (zero colorful pill borders) */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px]">
            {trendMode === "traffic"
              ? (
                  [
                    [
                      "guestVisitors",
                      "Pengunjung Tamu",
                      "Tamu",
                      "var(--admin-chart-tangerine)",
                      false,
                    ],
                    [
                      "signedInActive",
                      "Akun Terdaftar",
                      "Terdaftar",
                      "var(--admin-chart-ink)",
                      false,
                    ],
                    [
                      "guestConversions",
                      "Jadi Akun",
                      "Jadi Akun",
                      "var(--admin-chart-charcoal)",
                      false,
                    ],
                    [
                      "prevTotalVisitors",
                      "Periode Lalu",
                      "Periode Lalu",
                      "var(--admin-chart-prev)",
                      true,
                    ],
                  ] as const
                ).map(([key, label, shortLabel, swatch, dashed]) => {
                  const active = visibleTrafficSeries[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setVisibleTrafficSeries((prev) => ({
                          ...prev,
                          [key]: !prev[key],
                        }))
                      }
                      className={`inline-flex items-center gap-1.5 font-medium transition-opacity cursor-pointer ${
                        active
                          ? "text-foreground"
                          : "text-muted-foreground opacity-45 line-through"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={
                          dashed
                            ? "w-3.5 border-t-2 border-dashed"
                            : "h-[3px] w-3.5 rounded-full"
                        }
                        style={
                          dashed
                            ? { borderColor: swatch }
                            : { backgroundColor: swatch }
                        }
                      />
                      <span className="sm:hidden">{shortLabel}</span>
                      <span className="hidden sm:inline">{label}</span>
                    </button>
                  );
                })
              : (
                  [
                    [
                      "activeReaders",
                      "Pembaca E-Reader",
                      "Pembaca",
                      "var(--admin-chart-tangerine)",
                      false,
                    ],
                    [
                      "validSessions",
                      "Sesi Valid",
                      "Sesi Valid",
                      "var(--admin-chart-ink)",
                      false,
                    ],
                    [
                      "newUsers",
                      "Pengguna Baru",
                      "Baru",
                      "var(--admin-chart-stone)",
                      false,
                    ],
                    [
                      "prevActiveReaders",
                      "Periode Lalu",
                      "Periode Lalu",
                      "var(--admin-chart-prev)",
                      true,
                    ],
                  ] as const
                ).map(([key, label, shortLabel, swatch, dashed]) => {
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
                      className={`inline-flex items-center gap-1.5 font-medium transition-opacity cursor-pointer ${
                        active
                          ? "text-foreground"
                          : "text-muted-foreground opacity-45 line-through"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={
                          dashed
                            ? "w-3.5 border-t-2 border-dashed"
                            : "h-[3px] w-3.5 rounded-full"
                        }
                        style={
                          dashed
                            ? { borderColor: swatch }
                            : { backgroundColor: swatch }
                        }
                      />
                      <span className="sm:hidden">{shortLabel}</span>
                      <span className="hidden sm:inline">{label}</span>
                    </button>
                  );
                })}
          </div>

          {trendMode === "traffic" ? (
            <ChartContainer
              config={TRAFFIC_CHART_CONFIG}
              className="h-56 sm:h-60 w-full aspect-auto"
            >
              <LineChart
                data={data?.series.appTraffic ?? []}
                margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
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
                  allowDecimals={false}
                  domain={[0, (max: number) => Math.max(max, 4)]}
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
                {visibleTrafficSeries.guestVisitors && (
                  <Line
                    type="monotone"
                    dataKey="guestVisitors"
                    stroke="var(--color-guestVisitors)"
                    strokeWidth={2.25}
                    dot={false}
                    isAnimationActive={!reducedMotion}
                  />
                )}
                {visibleTrafficSeries.signedInActive && (
                  <Line
                    type="monotone"
                    dataKey="signedInActive"
                    stroke="var(--color-signedInActive)"
                    strokeWidth={2.25}
                    dot={false}
                    isAnimationActive={!reducedMotion}
                  />
                )}
                {visibleTrafficSeries.guestConversions && (
                  <Line
                    type="monotone"
                    dataKey="guestConversions"
                    stroke="var(--color-guestConversions)"
                    strokeWidth={1.75}
                    dot={false}
                    isAnimationActive={!reducedMotion}
                  />
                )}
                {visibleTrafficSeries.prevTotalVisitors && (
                  <Line
                    type="monotone"
                    dataKey="prevTotalVisitors"
                    stroke="var(--color-prevTotalVisitors)"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    dot={false}
                    isAnimationActive={!reducedMotion}
                  />
                )}
              </LineChart>
            </ChartContainer>
          ) : (
            <ChartContainer
              config={READING_CHART_CONFIG}
              className="h-56 sm:h-60 w-full aspect-auto"
            >
              <LineChart
                data={data?.series.readingGrowth ?? []}
                margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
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
                  allowDecimals={false}
                  domain={[0, (max: number) => Math.max(max, 4)]}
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
                  <Line
                    type="monotone"
                    dataKey="activeReaders"
                    stroke="var(--color-activeReaders)"
                    strokeWidth={2.25}
                    dot={false}
                    isAnimationActive={!reducedMotion}
                  />
                )}
                {visibleReadingSeries.validSessions && (
                  <Line
                    type="monotone"
                    dataKey="validSessions"
                    stroke="var(--color-validSessions)"
                    strokeWidth={2.25}
                    dot={false}
                    isAnimationActive={!reducedMotion}
                  />
                )}
                {visibleReadingSeries.newUsers && (
                  <Line
                    type="monotone"
                    dataKey="newUsers"
                    stroke="var(--color-newUsers)"
                    strokeWidth={1.75}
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
              </LineChart>
            </ChartContainer>
          )}
        </figure>

        {data?.finance && data.series.revenue && (
          <figure className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5 space-y-3.5">
            <div className="space-y-0.5">
              <figcaption className="font-serif text-base font-bold text-foreground">
                Komposisi Pendapatan Bersih (Di Luar PPN)
              </figcaption>
              <p className="text-xs text-muted-foreground">
                Arus pendapatan bersih Nakama, alokasi Creator Pool (
                {data.finance.creatorPoolRatePercent}%), buku satuan, dan kas
                komunitas.
              </p>
            </div>

            {/* Single compact control + inline legend row matching approved plan */}
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div
                role="group"
                aria-label="Mode tampilan grafik keuangan"
                className="inline-flex gap-0.5 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] p-0.5 text-[11px]"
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

              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11.5px] text-foreground">
                {revenueMode === "nakama_pool" ? (
                  <>
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <span
                        className="h-[3px] w-3 rounded-full"
                        style={{
                          backgroundColor: "var(--admin-chart-tangerine)",
                        }}
                        aria-hidden="true"
                      />
                      Nakama
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <span
                        className="h-[3px] w-3 rounded-full"
                        style={{ backgroundColor: "var(--admin-chart-ink)" }}
                        aria-hidden="true"
                      />
                      Creator Pool
                    </span>
                  </>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <span
                        className="h-[3px] w-3 rounded-full"
                        style={{
                          backgroundColor: "var(--admin-chart-tangerine)",
                        }}
                        aria-hidden="true"
                      />
                      Nakama
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <span
                        className="h-[3px] w-3 rounded-full"
                        style={{ backgroundColor: "var(--admin-chart-stone)" }}
                        aria-hidden="true"
                      />
                      Satuan
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <span
                        className="h-[3px] w-3 rounded-full"
                        style={{ backgroundColor: "var(--admin-chart-sand)" }}
                        aria-hidden="true"
                      />
                      Komunitas
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="relative">
              <ChartContainer
                config={REVENUE_CHART_CONFIG}
                className="h-56 sm:h-60 w-full aspect-auto"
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
                    domain={hasRevenueSeriesData ? [0, "auto"] : [0, 1_000_000]}
                    ticks={
                      hasRevenueSeriesData
                        ? undefined
                        : [0, 250_000, 500_000, 750_000, 1_000_000]
                    }
                    tickFormatter={(val) => formatCompactIdr(Number(val))}
                    tickLine={false}
                    axisLine={false}
                    width={48}
                  />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        labelFormatter={(value) =>
                          formatAxisDate(String(value))
                        }
                        formatter={(value, name) => (
                          <div className="flex w-full items-center justify-between gap-4">
                            <span className="text-muted-foreground">
                              {REVENUE_CHART_CONFIG[
                                name as keyof typeof REVENUE_CHART_CONFIG
                              ]?.label ?? String(name)}
                            </span>
                            <span className="font-sans font-semibold tabular-nums text-foreground">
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
              {!hasRevenueSeriesData && (
                <p className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-xs text-muted-foreground">
                  Belum ada pendapatan tercatat pada periode ini.
                </p>
              )}
            </div>
          </figure>
        )}
      </div>

      {/* Row 3: User & Guest Retention Cohorts */}
      <AdminRetentionPanel />

      {/* Row 4: Unified 4-Column Net Finance Strip (2x2 on mobile, 4x1 on desktop) */}
      {data?.finance && (
        <section aria-label="Ringkasan Keuangan Bersih" className="space-y-2">
          <h2 className="text-xs font-semibold text-muted-foreground">
            Ringkasan Keuangan Bersih (Di Luar PPN)
          </h2>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-px overflow-hidden rounded-2xl border border-[var(--color-rule)] bg-[var(--color-rule)]">
            <MetricCell
              label="Omzet Bersih Nakama"
              mobileLabel="Omzet Nakama"
              value={formatIdr(data.finance.netNakamaRevenueIdr)}
              sub={`${data.finance.paidOrdersCount} transaksi lunas`}
              deltaPercent={nakamaRevDelta}
              compact
            />
            <MetricCell
              label={`Alokasi Creator Pool (${data.finance.creatorPoolRatePercent}%)`}
              mobileLabel="Creator Pool"
              value={formatIdr(data.finance.creatorPoolIdr)}
              sub={`Alokasi ${data.finance.creatorPoolRatePercent}%`}
              compact
            />
            <MetricCell
              label="Penjualan Buku Satuan"
              mobileLabel="Buku Satuan"
              value={formatIdr(data.finance.singlePurchaseNetRevenueIdr)}
              sub="Beli putus digital"
              deltaPercent={singleRevDelta}
              compact
            />
            <MetricCell
              label="Kas Komunitas Tertahan"
              mobileLabel="Kas Komunitas"
              value={formatIdr(data.finance.unpaidCommunityLedgerIdr)}
              sub="Menunggu kliring / WD"
              compact
            />
          </div>
        </section>
      )}

      {/* Row 5: Activation Funnel + Catalog Distribution */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-5 sm:gap-6">
        <figure className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5 space-y-4">
          <div className="space-y-0.5">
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
            className="h-52 sm:h-56 w-full aspect-auto"
          >
            <BarChart
              data={data?.funnel ?? []}
              layout="vertical"
              margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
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
                width={108}
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    formatter={(value, _name, item) => (
                      <div className="flex w-full items-center justify-between gap-4">
                        <span className="text-muted-foreground">
                          {item.payload?.label}
                        </span>
                        <span className="font-sans font-semibold tabular-nums text-foreground">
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
                radius={[0, 6, 6, 0]}
                barSize={22}
                isAnimationActive={!reducedMotion}
              >
                {(data?.funnel ?? []).map((entry, idx) => (
                  <Cell
                    key={entry.step}
                    fill={
                      FUNNEL_STEP_COLORS[idx] ?? "var(--admin-chart-tangerine)"
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ChartContainer>

          <ul className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[var(--color-rule)] border-t border-[var(--color-rule)] pt-3 text-[11px]">
            {(data?.funnel ?? []).map((step) => (
              <li
                key={step.step}
                className="py-1.5 sm:py-0 sm:px-2.5 first:sm:pl-0 last:sm:pr-0"
              >
                <p className="text-muted-foreground truncate">{step.label}</p>
                <p className="font-sans font-bold text-foreground tabular-nums">
                  {step.count.toLocaleString("id-ID")}{" "}
                  <span className="font-normal text-muted-foreground">
                    ({step.conversionPercent}%)
                  </span>
                </p>
              </li>
            ))}
          </ul>
        </figure>

        <figure className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-0.5">
              <figcaption className="font-serif text-base font-bold text-foreground">
                <span className="sm:hidden">Distribusi Katalog</span>
                <span className="hidden sm:inline">
                  Distribusi Katalog per Skema Akses
                </span>
              </figcaption>
              <p className="hidden sm:block text-xs text-muted-foreground">
                Sebaran judul aktif dan menit baca valid (≥ 2 menit) pada
                periode terpilih.
              </p>
            </div>
            <div
              role="group"
              aria-label="Pilih metrik katalog"
              className="flex gap-0.5 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] p-0.5 text-[11px]"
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

          {/* Side-by-side Donut + Legend on BOTH mobile & desktop */}
          <div className="grid grid-cols-[128px_minmax(0,1fr)] sm:grid-cols-[184px_minmax(0,1fr)] items-center gap-3 sm:gap-5">
            {catalogTotal > 0 ? (
              <ChartContainer
                config={CATALOG_CHART_CONFIG}
                className="h-36 sm:h-48 w-full aspect-auto"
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
                            <span className="font-sans font-semibold tabular-nums text-foreground">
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
                    innerRadius="54%"
                    outerRadius="86%"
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
              <div className="flex h-36 sm:h-48 items-center justify-center rounded-xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-center text-xs text-muted-foreground">
                Belum ada data.
              </div>
            )}

            <ul className="divide-y divide-[var(--color-rule)]">
              {(data?.catalogBreakdown ?? []).map((row) => {
                const val = row[catalogMetric];
                const pct =
                  catalogTotal > 0 ? Math.round((val / catalogTotal) * 100) : 0;
                const dotColor =
                  CATALOG_CHART_CONFIG[row.policy]?.color ??
                  "var(--admin-chart-tangerine)";
                return (
                  <li
                    key={row.policy}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 sm:gap-3 py-2 text-xs"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="size-2.5 rounded-[3px] shrink-0"
                        style={{ backgroundColor: dotColor }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-foreground truncate">
                        {row.label}
                      </span>
                    </span>
                    <span className="pl-4.5 sm:pl-0 font-sans tabular-nums sm:text-right shrink-0 text-[11.5px]">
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

      {/* Row 6: Balanced 2-Column Operations — Left: SLA + Recent Audit | Right: 8-Service Health */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-5 sm:gap-6 items-stretch">
        <div className="flex flex-col gap-5 sm:gap-6">
          <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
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
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="size-2.5 rounded-[2px]"
                      style={{ backgroundColor: "var(--admin-chart-stone)" }}
                      aria-hidden="true"
                    />
                    &lt; 24j
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="size-2.5 rounded-[2px]"
                      style={{
                        backgroundColor: "var(--admin-chart-tangerine)",
                      }}
                      aria-hidden="true"
                    />
                    24–72j
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="size-2.5 rounded-[2px]"
                      style={{ backgroundColor: "var(--admin-chart-danger)" }}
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
                  style={{
                    height: Math.max(110, slaChartData.length * 36 + 24),
                  }}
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
                      className="flex items-center justify-between gap-3 py-3 hover:bg-[var(--color-paper-3)]/60 -mx-2 px-2 rounded-xl transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">
                          {item.label}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatQueueAge(item.oldestCreatedAt)}
                          {item.ageBuckets.over72h > 0 && (
                            <span className="ml-2 font-semibold text-[var(--admin-chart-danger)]">
                              · {item.ageBuckets.over72h} lewat 72 jam
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="inline-flex min-w-8 items-center justify-center rounded-md bg-[var(--admin-chart-tangerine)] px-2 py-0.5 font-sans text-xs font-bold tabular-nums text-[#151311]">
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
                        className="flex items-center justify-between gap-3 py-2.5 hover:bg-[var(--color-paper-3)]/60 -mx-2 px-2 rounded-xl transition-colors"
                      >
                        <span className="text-xs font-medium text-muted-foreground truncate">
                          {item.label}
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-sans text-xs tabular-nums text-muted-foreground shrink-0">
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

          {canReadAudit && (
            <section className="flex-1 flex flex-col rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5 space-y-3">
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
                        className="flex items-start gap-2.5 py-2.5 -mx-2 px-2 rounded-xl hover:bg-[var(--color-paper-3)]/60 transition-colors min-h-11 text-xs"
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
                            <span className="text-[11px] text-muted-foreground font-sans tabular-nums shrink-0">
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
                <div className="flex-1 flex items-center justify-center py-6 text-center text-xs text-muted-foreground">
                  Belum ada catatan aktivitas audit pada periode ini.
                </div>
              )}
            </section>
          )}
        </div>

        {/* Right Column: 8-Service Real Runtime Health */}
        <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-base font-bold text-foreground flex items-center gap-2">
              <Server
                className="size-4 text-[var(--color-accent-text)]"
                aria-hidden="true"
              />
              <span>Kesehatan Layanan</span>
            </h2>
            {serviceHealthItems.length > 0 && (
              <span className="font-sans text-xs font-semibold tabular-nums text-muted-foreground whitespace-nowrap">
                {healthyServicesCount}/{serviceHealthItems.length} layanan sehat
              </span>
            )}
          </div>
          <ul className="divide-y divide-[var(--color-rule)]">
            {serviceHealthItems.map((svc) => (
              <li
                key={svc.key}
                className="flex items-center justify-between gap-3 py-3 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold text-foreground">{svc.label}</p>
                  <p className="text-muted-foreground truncate">{svc.detail}</p>
                </div>
                <ServiceHealthBadge status={svc.status} />
              </li>
            ))}
          </ul>
        </section>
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
        className={`inline-flex min-w-[78px] shrink-0 items-center justify-center rounded-md border px-2.5 py-1.5 text-[11px] font-semibold leading-none ${adminBadgeToneClass("success")}`}
      >
        Sehat
      </span>
    );
  }
  if (status === "degraded") {
    return (
      <span
        className={`inline-flex min-w-[78px] shrink-0 items-center justify-center rounded-md border px-2.5 py-1.5 text-[11px] font-semibold leading-none ${adminBadgeToneClass("danger")}`}
      >
        Terganggu
      </span>
    );
  }
  return (
    <span
      className={`inline-flex min-w-[78px] shrink-0 items-center justify-center rounded-md border px-2.5 py-1.5 text-[11px] font-semibold leading-none whitespace-nowrap ${adminBadgeToneClass("neutral")}`}
    >
      {status === "unconfigured" ? "Belum Set" : "Mode Lokal"}
    </span>
  );
}

type SparkPoint = {
  date: string;
  value: number;
};

function MetricCell({
  className = "",
  label,
  mobileLabel,
  value,
  sub,
  deltaPercent,
  deltaAccent = false,
  sparkPoints,
  sparkUnit = "",
  sparkColor = "var(--admin-chart-tangerine)",
  compact = false,
  hideSubOnMobile = false,
}: {
  className?: string;
  label: string;
  mobileLabel?: string;
  value: string;
  sub?: string;
  deltaPercent?: number | null;
  deltaAccent?: boolean;
  sparkPoints?: ReadonlyArray<SparkPoint>;
  sparkUnit?: string;
  sparkColor?: string;
  compact?: boolean;
  hideSubOnMobile?: boolean;
}) {
  const hasDelta = deltaPercent !== undefined && deltaPercent !== null;
  const numericDelta = deltaPercent ?? 0;

  const sparkRows = useMemo(
    () => (sparkPoints ? [...sparkPoints] : []),
    [sparkPoints],
  );

  return (
    <div
      className={`relative flex flex-col justify-between gap-2 bg-[var(--color-paper-2)] ${
        compact ? "px-3.5 py-3 sm:px-4 sm:py-3.5" : "p-3.5 sm:p-4"
      } ${className}`}
    >
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-1.5">
          <p
            className={`font-semibold text-muted-foreground truncate ${
              compact
                ? "text-[11px] sm:uppercase sm:tracking-wide"
                : "text-[10.5px] sm:text-[11px] uppercase tracking-wide"
            }`}
          >
            {mobileLabel ? (
              <>
                <span className="sm:hidden">{mobileLabel}</span>
                <span className="hidden sm:inline">{label}</span>
              </>
            ) : (
              label
            )}
          </p>
          {hasDelta && (
            <span
              className={`font-sans text-[11px] font-bold tabular-nums shrink-0 ${
                numericDelta < 0
                  ? "text-[var(--admin-chart-danger)]"
                  : deltaAccent && numericDelta > 0
                    ? "text-[var(--color-accent-text)]"
                    : numericDelta > 0
                      ? "text-foreground"
                      : "text-muted-foreground"
              }`}
            >
              {numericDelta > 0 ? `+${numericDelta}%` : `${numericDelta}%`}
            </span>
          )}
        </div>
        <p
          className={`font-sans font-bold text-foreground tabular-nums tracking-tight truncate ${
            compact ? "text-base sm:text-xl" : "text-2xl sm:text-[26px]"
          }`}
        >
          {value}
        </p>
        {sub && (
          <p
            className={`text-[11px] text-muted-foreground truncate ${
              hideSubOnMobile ? "hidden sm:block" : ""
            }`}
          >
            {sub}
          </p>
        )}
      </div>

      {!compact && sparkRows.length >= 2 && (
        <div
          className="h-7 sm:h-8 w-full cursor-crosshair"
          role="img"
          aria-label={`Grafik tren ${label}`}
        >
          <ResponsiveContainer
            width="100%"
            height="100%"
            initialDimension={{ width: 160, height: 32 }}
          >
            <LineChart
              data={sparkRows}
              margin={{ top: 4, right: 4, bottom: 4, left: 4 }}
            >
              <Tooltip
                cursor={{
                  stroke: "var(--color-rule)",
                  strokeWidth: 1,
                  strokeDasharray: "2 2",
                }}
                allowEscapeViewBox={{ x: false, y: true }}
                wrapperStyle={{ zIndex: 40, pointerEvents: "none" }}
                offset={10}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const point = payload[0]?.payload as SparkPoint | undefined;
                  if (!point) return null;
                  return (
                    <div className="rounded-lg border border-[var(--admin-rail-rule)] bg-[var(--admin-rail-bg)] px-2.5 py-1.5 text-[11px] text-[var(--admin-rail-ink)] shadow-lg whitespace-nowrap">
                      <p className="text-[10px] text-[var(--admin-rail-muted)] leading-tight">
                        {formatAxisDate(point.date)} WIB
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 font-sans font-bold tabular-nums leading-tight">
                        <span
                          aria-hidden="true"
                          className="size-2 rounded-full shrink-0"
                          style={{ backgroundColor: sparkColor }}
                        />
                        <span>
                          {point.value.toLocaleString("id-ID")}
                          {sparkUnit ? ` ${sparkUnit}` : ""}
                        </span>
                      </p>
                    </div>
                  );
                }}
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke={sparkColor}
                strokeWidth={1.85}
                dot={false}
                activeDot={{
                  r: 3.5,
                  fill: sparkColor,
                  stroke: "var(--color-paper-2)",
                  strokeWidth: 2,
                }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
