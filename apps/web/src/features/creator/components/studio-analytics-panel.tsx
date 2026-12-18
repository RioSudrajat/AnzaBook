import { useState } from "react";
import type { AnalyticsEntityType } from "@starter/shared/types";
import {
  BarChart3,
  BookOpen,
  CalendarCheck,
  Coins,
  Eye,
  Heart,
  Users,
} from "lucide-react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { useStudioAnalytics } from "../hooks";

type StudioAnalyticsPanelProps = {
  entityType: AnalyticsEntityType;
  entityId?: string;
  heading?: string;
};

const DAY_OPTIONS = [7, 30, 90] as const;

const ANALYTICS_CHART_CONFIG: ChartConfig = {
  views: {
    label: "Tayangan / Interaksi",
    color: "var(--color-accent)",
  },
  validReadMinutes: {
    label: "Menit Baca Valid",
    color: "var(--color-green)",
  },
  rsvps: {
    label: "RSVP Acara",
    color: "var(--color-accent)",
  },
  checkins: {
    label: "Check-in Aktual",
    color: "var(--color-green)",
  },
};

function formatShortDate(isoDay: string): string {
  const parts = isoDay.split("-");
  if (parts.length !== 3) return isoDay;
  return `${parts[2]}/${parts[1]}`;
}

export function StudioAnalyticsPanel({
  entityType,
  entityId,
  heading = "Analitik & Performa",
}: StudioAnalyticsPanelProps) {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const { data, isLoading, isError, refetch } = useStudioAnalytics({
    entityType,
    entityId,
    days,
  });

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 space-y-4">
        <div className="h-5 w-44 rounded bg-muted animate-pulse motion-reduce:animate-none" />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-20 rounded-xl bg-muted/60 animate-pulse motion-reduce:animate-none"
            />
          ))}
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center space-y-3"
      >
        <p className="text-sm font-medium text-foreground">
          Gagal memuat data analitik saat ini.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void refetch()}
          className="min-h-10"
        >
          Coba Lagi
        </Button>
      </div>
    );
  }

  const netFollowersInPeriod = data.series.reduce(
    (sum, pt) => sum + pt.followersDelta,
    0,
  );

  const cards =
    entityType === "community"
      ? [
          {
            label: "Pengikut Komunitas",
            value: data.totals.followers.toLocaleString("id-ID"),
            icon: <Users className="size-4" aria-hidden="true" />,
          },
          {
            label: "RSVP Hadir",
            value: data.totals.rsvps.toLocaleString("id-ID"),
            icon: <CalendarCheck className="size-4" aria-hidden="true" />,
          },
          {
            label: "Check-in Aktual",
            value: data.totals.checkins.toLocaleString("id-ID"),
            icon: <Eye className="size-4" aria-hidden="true" />,
          },
          {
            label: "Kas & Afiliasi",
            value: `Rp${data.totals.revenueNetIdr.toLocaleString("id-ID")}`,
            icon: <Coins className="size-4" aria-hidden="true" />,
          },
        ]
      : entityType === "publisher"
        ? [
            {
              label: "Pengikut Penerbit",
              value: data.totals.followers.toLocaleString("id-ID"),
              icon: <Users className="size-4" aria-hidden="true" />,
            },
            {
              label: "Buku Terbit",
              value: data.totals.publishedBooks.toLocaleString("id-ID"),
              icon: <BookOpen className="size-4" aria-hidden="true" />,
            },
            {
              label: "Menit Baca Valid",
              value: data.totals.validReadMinutes.toLocaleString("id-ID"),
              icon: <BarChart3 className="size-4" aria-hidden="true" />,
            },
            {
              label: "Estimasi Hak Bersih",
              value: `Rp${data.totals.revenueNetIdr.toLocaleString("id-ID")}`,
              icon: <Coins className="size-4" aria-hidden="true" />,
            },
          ]
        : entityType === "author"
          ? [
              {
                label: "Pengikut Penulis",
                value: data.totals.followers.toLocaleString("id-ID"),
                icon: <Users className="size-4" aria-hidden="true" />,
              },
              {
                label: "Buku & Karya Terbit",
                value: (
                  data.totals.publishedPosts + data.totals.publishedBooks
                ).toLocaleString("id-ID"),
                icon: <BookOpen className="size-4" aria-hidden="true" />,
              },
              {
                label: "Pembaca Unik Valid",
                value: data.totals.uniqueReaders.toLocaleString("id-ID"),
                icon: <Eye className="size-4" aria-hidden="true" />,
              },
              {
                label: "Menit Baca Valid",
                value: data.totals.validReadMinutes.toLocaleString("id-ID"),
                icon: <BarChart3 className="size-4" aria-hidden="true" />,
              },
            ]
          : [
              {
                label: "Pengikut",
                value: data.totals.followers.toLocaleString("id-ID"),
                icon: <Users className="size-4" aria-hidden="true" />,
              },
              {
                label: "Catatan & Artikel",
                value: data.totals.publishedPosts.toLocaleString("id-ID"),
                icon: <BookOpen className="size-4" aria-hidden="true" />,
              },
              {
                label: "Interaksi Suka & Balasan",
                value: data.totals.uniqueReaders.toLocaleString("id-ID"),
                icon: <Heart className="size-4" aria-hidden="true" />,
              },
              {
                label: `Pengikut Baru (${days}H)`,
                value:
                  netFollowersInPeriod >= 0
                    ? `+${netFollowersInPeriod.toLocaleString("id-ID")}`
                    : netFollowersInPeriod.toLocaleString("id-ID"),
                icon: <BarChart3 className="size-4" aria-hidden="true" />,
              },
            ];

  const primarySeriesKey =
    entityType === "community"
      ? "rsvps"
      : entityType === "author" || entityType === "publisher"
        ? "validReadMinutes"
        : "views";
  const secondarySeriesKey = entityType === "community" ? "checkins" : "views";

  const chartSeries = data.series.map((point) => ({
    ...point,
    label: formatShortDate(point.date),
  }));

  const trendTitle =
    entityType === "community"
      ? `Tren RSVP & check-in (${days} hari terakhir)`
      : entityType === "author" || entityType === "publisher"
        ? `Tren menit baca valid & tayangan (${days} hari terakhir)`
        : `Tren aktivitas harian (${days} hari terakhir)`;

  return (
    <section
      aria-label={heading}
      className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-serif text-lg font-bold text-foreground">
            {heading}
          </h3>
          <p className="text-xs text-muted-foreground">
            Ringkasan performa {data.entityName} selama {days} hari terakhir.
          </p>
        </div>

        <div
          role="group"
          aria-label="Rentang waktu analitik"
          className="inline-flex rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-1"
        >
          {DAY_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={days === option}
              onClick={() => setDays(option)}
              className={`min-h-8 rounded-lg px-3 text-xs font-mono font-medium transition-colors cursor-pointer ${
                days === option
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {option}H
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-1.5"
          >
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{card.label}</span>
              {card.icon}
            </div>
            <p className="font-mono text-xl font-bold tabular-nums text-foreground">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      <figure className="space-y-2">
        <figcaption className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{trendTitle}</span>
          <span className="font-mono tabular-nums">
            Total {data.totals.views.toLocaleString("id-ID")} aktivitas
          </span>
        </figcaption>
        <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3">
          <ChartContainer
            config={ANALYTICS_CHART_CONFIG}
            className="h-44 w-full aspect-auto"
          >
            <AreaChart
              data={chartSeries}
              margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="var(--color-rule)"
              />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                minTickGap={days === 7 ? 8 : 24}
                tick={{ fontSize: 11 }}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
                tick={{ fontSize: 11 }}
              />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Area
                type="monotone"
                dataKey={primarySeriesKey}
                stroke={`var(--color-${primarySeriesKey})`}
                fill={`var(--color-${primarySeriesKey})`}
                fillOpacity={0.2}
                strokeWidth={2}
                isAnimationActive={false}
              />
              {secondarySeriesKey !== primarySeriesKey && (
                <Area
                  type="monotone"
                  dataKey={secondarySeriesKey}
                  stroke={`var(--color-${secondarySeriesKey})`}
                  fill={`var(--color-${secondarySeriesKey})`}
                  fillOpacity={0.1}
                  strokeWidth={1.75}
                  isAnimationActive={false}
                />
              )}
            </AreaChart>
          </ChartContainer>
        </div>
      </figure>
    </section>
  );
}
