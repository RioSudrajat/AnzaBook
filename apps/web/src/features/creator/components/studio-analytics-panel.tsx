import { useState } from "react";
import { Link } from "@tanstack/react-router";
import type { AnalyticsEntityType } from "@starter/shared/types";
import {
  BarChart3,
  Bookmark,
  BookOpen,
  CalendarCheck,
  Clock,
  Coins,
  Eye,
  FileText,
  Heart,
  MessageCircle,
  Star,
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
import { formatCompactMetric } from "@/features/books/book-metrics";
import { BookAccessBadge } from "@/features/books/components/book-access-badge";
import { BookCover } from "@/features/books/components/book-cover";
import { useStudioAnalytics } from "../hooks";

type StudioAnalyticsPanelProps = {
  entityType: AnalyticsEntityType;
  entityId?: string;
  heading?: string;
};

const DAY_OPTIONS = [7, 30, 90] as const;

const ANALYTICS_CHART_CONFIG: ChartConfig = {
  views: {
    label: "Kunjungan & Sesi",
    color: "var(--color-accent)",
  },
  readingMinutes: {
    label: "Menit Baca",
    color: "var(--color-green)",
  },
  validReadMinutes: {
    label: "Menit Royalti Nakama",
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

function formatPublishDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

const idrFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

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
      <div className="space-y-6">
        <div className="flex items-center justify-between border-b border-[var(--color-rule)] pb-4">
          <div className="space-y-2">
            <div className="h-6 w-48 rounded bg-muted animate-pulse motion-reduce:animate-none" />
            <div className="h-3.5 w-64 rounded bg-muted/70 animate-pulse motion-reduce:animate-none" />
          </div>
          <div className="h-9 w-36 rounded-xl bg-muted/70 animate-pulse motion-reduce:animate-none" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-24 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] animate-pulse motion-reduce:animate-none"
            />
          ))}
        </div>
        <div className="h-56 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] animate-pulse motion-reduce:animate-none" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-center space-y-3"
      >
        <p className="text-sm font-medium text-foreground">
          Gagal memuat data analitik saat ini.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void refetch()}
          className="min-h-10 cursor-pointer"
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
  const breakdown = data.breakdown;
  const articleEngagementTotal = breakdown
    ? breakdown.articleLikes +
      breakdown.articleComments +
      breakdown.articleBookmarks
    : 0;
  const isCreatorMode = entityType === "author" || entityType === "user";

  const cards =
    entityType === "community"
      ? [
          {
            label: "Pengikut Komunitas",
            value: data.totals.followers.toLocaleString("id-ID"),
            sub: `${netFollowersInPeriod >= 0 ? "+" : ""}${netFollowersInPeriod.toLocaleString("id-ID")} dalam ${days} hari`,
            icon: <Users className="size-4" aria-hidden="true" />,
          },
          {
            label: "RSVP Hadir",
            value: data.totals.rsvps.toLocaleString("id-ID"),
            sub: `${days} hari terakhir`,
            icon: <CalendarCheck className="size-4" aria-hidden="true" />,
          },
          {
            label: "Check-in Aktual",
            value: data.totals.checkins.toLocaleString("id-ID"),
            sub:
              data.totals.rsvps > 0
                ? `${Math.round((data.totals.checkins / data.totals.rsvps) * 100)}% hadir dari RSVP`
                : "Belum ada RSVP",
            icon: <Eye className="size-4" aria-hidden="true" />,
          },
          {
            label: "Kas & Afiliasi",
            value: idrFormatter.format(data.totals.revenueNetIdr),
            sub: `${days} hari terakhir`,
            icon: <Coins className="size-4" aria-hidden="true" />,
          },
        ]
      : entityType === "publisher"
        ? [
            {
              label: "Pengikut Penerbit",
              value: data.totals.followers.toLocaleString("id-ID"),
              sub: `${netFollowersInPeriod >= 0 ? "+" : ""}${netFollowersInPeriod.toLocaleString("id-ID")} dalam ${days} hari`,
              icon: <Users className="size-4" aria-hidden="true" />,
            },
            {
              label: "Buku Terbit",
              value: data.totals.publishedBooks.toLocaleString("id-ID"),
              sub: "Judul aktif katalog",
              icon: <BookOpen className="size-4" aria-hidden="true" />,
            },
            {
              label: "Menit Royalti Nakama",
              value: data.totals.validReadMinutes.toLocaleString("id-ID"),
              sub: `${data.totals.uniqueReaders.toLocaleString("id-ID")} pembaca unik`,
              icon: <BarChart3 className="size-4" aria-hidden="true" />,
            },
            {
              label: "Estimasi Hak Bersih",
              value: idrFormatter.format(data.totals.revenueNetIdr),
              sub: `${days} hari terakhir`,
              icon: <Coins className="size-4" aria-hidden="true" />,
            },
          ]
        : entityType === "author" && breakdown
          ? [
              {
                label: "Pengikut",
                value: data.totals.followers.toLocaleString("id-ID"),
                sub: `${netFollowersInPeriod >= 0 ? "+" : ""}${netFollowersInPeriod.toLocaleString("id-ID")} dalam ${days} hari`,
                icon: <Users className="size-4" aria-hidden="true" />,
              },
              {
                label: "Total Dibaca Buku",
                value: breakdown.totalBookReads.toLocaleString("id-ID"),
                sub:
                  breakdown.bookRatingsCount > 0
                    ? `${breakdown.booksCount} buku · ★ ${breakdown.bookRatingsAvg.toFixed(1)} (${breakdown.bookRatingsCount} ulasan)`
                    : `${breakdown.booksCount} buku terbit`,
                icon: <BookOpen className="size-4" aria-hidden="true" />,
              },
              {
                label: "Tayangan Artikel",
                value: breakdown.articleViews.toLocaleString("id-ID"),
                sub: `${breakdown.articlesCount} artikel · ${breakdown.articleLikes} suka · ${breakdown.articleComments} balasan`,
                icon: <Eye className="size-4" aria-hidden="true" />,
              },
              {
                label: `Menit Baca (${days}H)`,
                value:
                  breakdown.totalReadingMinutesInPeriod.toLocaleString("id-ID"),
                sub: `${breakdown.totalUniqueReadersInPeriod} pembaca · ${breakdown.royaltyValidMinutesInPeriod} mnt royalti`,
                icon: <Clock className="size-4" aria-hidden="true" />,
              },
            ]
          : [
              {
                label: "Pengikut",
                value: data.totals.followers.toLocaleString("id-ID"),
                sub: `${netFollowersInPeriod >= 0 ? "+" : ""}${netFollowersInPeriod.toLocaleString("id-ID")} dalam ${days} hari`,
                icon: <Users className="size-4" aria-hidden="true" />,
              },
              {
                label: "Tayangan Artikel",
                value: (breakdown?.articleViews ?? 0).toLocaleString("id-ID"),
                sub: `${(breakdown?.articlesCount ?? data.totals.publishedPosts).toLocaleString("id-ID")} artikel terbit`,
                icon: <Eye className="size-4" aria-hidden="true" />,
              },
              {
                label: "Tayangan Cerita",
                value: (breakdown?.noteViews ?? 0).toLocaleString("id-ID"),
                sub: `${(breakdown?.notesCount ?? 0).toLocaleString("id-ID")} cerita terbit`,
                icon: <MessageCircle className="size-4" aria-hidden="true" />,
              },
              {
                label: "Interaksi Artikel",
                value: (breakdown?.articleLikes !== undefined
                  ? articleEngagementTotal
                  : data.totals.uniqueReaders
                ).toLocaleString("id-ID"),
                sub: breakdown
                  ? `${breakdown.articleLikes} suka · ${breakdown.articleComments} balasan · ${breakdown.articleBookmarks} simpan`
                  : "Suka dan balasan",
                icon: <Heart className="size-4" aria-hidden="true" />,
              },
            ];

  const primarySeriesKey =
    entityType === "community"
      ? "rsvps"
      : entityType === "author"
        ? "readingMinutes"
        : entityType === "publisher"
          ? "validReadMinutes"
          : "views";
  const secondarySeriesKey = entityType === "community" ? "checkins" : "views";

  const chartSeries = data.series.map((point) => ({
    ...point,
    readingMinutes: point.readingMinutes ?? point.validReadMinutes,
    label: formatShortDate(point.date),
  }));

  const primarySeriesLabel =
    primarySeriesKey === "rsvps"
      ? "RSVP Acara"
      : primarySeriesKey === "readingMinutes"
        ? "Menit Baca"
        : primarySeriesKey === "validReadMinutes"
          ? "Menit Royalti Nakama"
          : "Kunjungan & Sesi";
  const secondarySeriesLabel =
    secondarySeriesKey === "checkins" ? "Check-in Aktual" : "Kunjungan & Sesi";

  const totalReadingMinutesDisplay =
    entityType === "author" && breakdown
      ? breakdown.totalReadingMinutesInPeriod
      : data.totals.validReadMinutes;

  const topBooks = data.topBooks ?? [];
  const topArticles = data.topArticles ?? [];
  const topNotes = data.topNotes ?? [];

  return (
    <section aria-label={heading} className="space-y-6">
      {/* Header row with period switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--color-rule)] pb-4">
        <div className="space-y-1">
          <h2 className="font-serif text-xl font-bold text-[var(--color-ink)]">
            {heading}
          </h2>
          <p className="text-xs text-[var(--color-muted)]">
            Ringkasan performa {data.entityName} dalam {days} hari terakhir.
          </p>
        </div>

        <div
          role="group"
          aria-label="Rentang waktu analitik"
          className="inline-flex self-start sm:self-auto rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-1"
        >
          {DAY_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={days === option}
              onClick={() => setDays(option)}
              className={`min-h-9 rounded-lg px-3.5 text-xs font-mono font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                days === option
                  ? "bg-[var(--color-ink)] text-[var(--color-paper)]"
                  : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
              }`}
            >
              {option}H
            </button>
          ))}
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {cards.map((card) => (
          <div
            key={card.label}
            className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4"
          >
            <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-muted)]">
              <span>{card.label}</span>
              {card.icon}
            </div>
            <div className="space-y-1">
              <p className="font-serif text-2xl font-bold tabular-nums text-[var(--color-ink)]">
                {card.value}
              </p>
              <p className="text-[11px] leading-snug text-[var(--color-muted)]">
                {card.sub}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Trend Chart */}
      <figure className="space-y-3 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5">
        <figcaption className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="font-serif text-base font-bold text-[var(--color-ink)]">
              {entityType === "community"
                ? `Tren RSVP & Kehadiran (${days} hari)`
                : `Tren Aktivitas Harian (${days} hari)`}
            </h3>
            <p className="text-[11px] font-mono tabular-nums text-[var(--color-muted)]">
              {entityType === "community"
                ? `${data.totals.rsvps.toLocaleString("id-ID")} RSVP · ${data.totals.checkins.toLocaleString("id-ID")} check-in`
                : `${data.totals.views.toLocaleString("id-ID")} kunjungan & sesi · ${totalReadingMinutesDisplay.toLocaleString("id-ID")} menit baca`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--color-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="size-2.5 rounded-full"
                style={{
                  backgroundColor:
                    ANALYTICS_CHART_CONFIG[primarySeriesKey]?.color,
                }}
              />
              {primarySeriesLabel}
            </span>
            {secondarySeriesKey !== primarySeriesKey && (
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-2.5 rounded-full"
                  style={{
                    backgroundColor:
                      ANALYTICS_CHART_CONFIG[secondarySeriesKey]?.color,
                  }}
                />
                {secondarySeriesLabel}
              </span>
            )}
          </div>
        </figcaption>

        <ChartContainer
          config={ANALYTICS_CHART_CONFIG}
          className="h-52 w-full aspect-auto"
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
              fillOpacity={0.18}
              strokeWidth={2}
              isAnimationActive={false}
            />
            {secondarySeriesKey !== primarySeriesKey && (
              <Area
                type="monotone"
                dataKey={secondarySeriesKey}
                stroke={`var(--color-${secondarySeriesKey})`}
                fill={`var(--color-${secondarySeriesKey})`}
                fillOpacity={0.08}
                strokeWidth={1.75}
                isAnimationActive={false}
              />
            )}
          </AreaChart>
        </ChartContainer>

        {entityType === "author" &&
          breakdown &&
          breakdown.totalReadingMinutesInPeriod === 0 && (
            <p className="border-t border-[var(--color-rule)] pt-3 text-[11px] text-[var(--color-muted)] leading-relaxed">
              Belum ada sesi baca tercatat dalam {days} hari terakhir. Menit
              royalti Nakama mulai terhitung saat pelanggan Nakama membaca buku
              Anda minimal 2 menit dengan kecepatan baca wajar.
            </p>
          )}
      </figure>

      {/* Per-Work Breakdown (Authors & Users) */}
      {isCreatorMode && (
        <div
          className={`grid gap-6 items-start ${
            entityType === "author" ? "lg:grid-cols-2" : ""
          }`}
        >
          {entityType === "author" && (
            <section className="space-y-3">
              <div className="flex min-h-8 items-center justify-between gap-2">
                <h3 className="font-serif text-base font-bold text-[var(--color-ink)] inline-flex items-center gap-2">
                  <BookOpen
                    className="size-4 text-[var(--color-accent)]"
                    aria-hidden="true"
                  />
                  <span>Performa Buku ({topBooks.length})</span>
                </h3>
                <span className="font-mono text-[11px] text-[var(--color-muted)]">
                  Dibaca · Menit ({days}H)
                </span>
              </div>

              {topBooks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 text-center text-xs text-[var(--color-muted)]">
                  Belum ada buku terbit yang tercatat di akun Anda.
                </div>
              ) : (
                <ul className="divide-y divide-[var(--color-rule)] rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
                  {topBooks.map((book) => (
                    <li key={book.id}>
                      <Link
                        to="/books/$slug"
                        params={{ slug: book.slug }}
                        className="flex items-center justify-between gap-3 p-3.5 hover:bg-[var(--color-paper-3)]/50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--color-focus)]"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <BookCover
                            book={{
                              title: book.title,
                              author: data.entityName,
                              coverUrl: book.coverUrl,
                              coverColor: book.coverColor,
                            }}
                            className="w-9 shrink-0"
                            decorative
                          />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-serif text-sm font-bold text-[var(--color-ink)]">
                                {book.title}
                              </span>
                              <BookAccessBadge
                                book={{
                                  digitalPolicy: book.digitalPolicy,
                                  accessTier:
                                    book.digitalPolicy === "free_open"
                                      ? "free"
                                      : "premium",
                                  digitalPriceIdr: null,
                                }}
                                className="size-4"
                              />
                            </div>
                            <p className="text-[11px] font-mono tabular-nums text-[var(--color-muted)] inline-flex items-center gap-1.5">
                              <span>{book.readCount} dibaca</span>
                              {book.ratingCount > 0 && (
                                <span className="inline-flex items-center gap-0.5">
                                  ·
                                  <Star
                                    className="size-3 fill-amber-500 text-amber-500"
                                    aria-hidden="true"
                                  />
                                  {book.ratingAvg.toFixed(1)}
                                </span>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0 text-right font-mono tabular-nums">
                          <p className="text-sm font-bold text-[var(--color-ink)]">
                            {book.sessionMinutesInPeriod} mnt
                          </p>
                          <p className="text-[10px] text-[var(--color-muted)]">
                            {book.royaltyMinutesInPeriod} royalti
                          </p>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <section className="space-y-3">
            <div className="flex min-h-8 items-center justify-between gap-2">
              <h3 className="font-serif text-base font-bold text-[var(--color-ink)] inline-flex items-center gap-2">
                <FileText
                  className="size-4 text-[var(--color-accent)]"
                  aria-hidden="true"
                />
                <span>Performa Artikel ({topArticles.length})</span>
              </h3>
              <span className="font-mono text-[11px] text-[var(--color-muted)]">
                Tayangan · Interaksi
              </span>
            </div>

            {topArticles.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 text-center text-xs text-[var(--color-muted)]">
                Belum ada artikel terbit. Mulai tulis artikel dari tab Tulisan.
              </div>
            ) : (
              <ul className="divide-y divide-[var(--color-rule)] rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
                {topArticles.map((art) => (
                  <li key={art.id}>
                    <Link
                      to="/articles/$id"
                      params={{ id: art.id }}
                      className="flex items-center justify-between gap-3 p-3.5 hover:bg-[var(--color-paper-3)]/50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--color-focus)]"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="truncate font-serif text-sm font-bold text-[var(--color-ink)]">
                          {art.title}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-[var(--color-muted)]">
                          {art.publishedAt
                            ? formatPublishDate(art.publishedAt)
                            : "Terbit"}
                          {art.wordCount > 0 ? ` · ${art.wordCount} kata` : ""}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-3 font-mono text-xs tabular-nums text-[var(--color-muted)]">
                        <span
                          className="inline-flex items-center gap-1 text-[var(--color-ink)]"
                          title={`${art.viewCount.toLocaleString("id-ID")} tayangan`}
                          aria-label={`${art.viewCount.toLocaleString("id-ID")} tayangan`}
                        >
                          <Eye className="size-3.5" aria-hidden="true" />
                          {formatCompactMetric(art.viewCount)}
                        </span>
                        <span
                          className="inline-flex items-center gap-1"
                          title="Suka"
                        >
                          <Heart className="size-3.5" aria-hidden="true" />
                          {art.likeCount}
                        </span>
                        <span
                          className="inline-flex items-center gap-1"
                          title="Balasan"
                        >
                          <MessageCircle
                            className="size-3.5"
                            aria-hidden="true"
                          />
                          {art.commentCount}
                        </span>
                        <span
                          className="inline-flex items-center gap-1"
                          title="Disimpan"
                        >
                          <Bookmark className="size-3.5" aria-hidden="true" />
                          {art.bookmarkCount}
                        </span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {isCreatorMode && (
        <section className="space-y-3">
          <div className="flex min-h-8 items-center justify-between gap-2">
            <h3 className="font-serif text-base font-bold text-[var(--color-ink)] inline-flex items-center gap-2">
              <MessageCircle
                className="size-4 text-[var(--color-accent)]"
                aria-hidden="true"
              />
              <span>Performa Cerita ({topNotes.length})</span>
            </h3>
            <span className="font-mono text-[11px] tabular-nums text-[var(--color-muted)]">
              {(breakdown?.noteViews ?? 0).toLocaleString("id-ID")} total
              tayangan
            </span>
          </div>

          {topNotes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 text-center text-xs text-[var(--color-muted)]">
              Belum ada cerita terbit. Bagikan cerita singkat dari beranda untuk
              memantau tayangannya di sini.
            </div>
          ) : (
            <ul className="divide-y divide-[var(--color-rule)] rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
              {topNotes.map((note) => (
                <li key={note.id}>
                  <Link
                    to="/notes/$id"
                    params={{ id: note.id }}
                    className="flex items-center justify-between gap-3 p-3.5 hover:bg-[var(--color-paper-3)]/50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--color-focus)]"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="truncate text-sm font-medium text-[var(--color-ink)]">
                        {note.excerpt}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-[var(--color-muted)]">
                        {note.publishedAt
                          ? formatPublishDate(note.publishedAt)
                          : "Terbit"}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-3 font-mono text-xs tabular-nums text-[var(--color-muted)]">
                      <span
                        className="inline-flex items-center gap-1 text-[var(--color-ink)]"
                        title={`${note.viewCount.toLocaleString("id-ID")} tayangan`}
                        aria-label={`${note.viewCount.toLocaleString("id-ID")} tayangan`}
                      >
                        <Eye className="size-3.5" aria-hidden="true" />
                        {formatCompactMetric(note.viewCount)}
                      </span>
                      <span
                        className="inline-flex items-center gap-1"
                        title="Suka"
                      >
                        <Heart className="size-3.5" aria-hidden="true" />
                        {note.likeCount}
                      </span>
                      <span
                        className="inline-flex items-center gap-1"
                        title="Balasan"
                      >
                        <MessageCircle
                          className="size-3.5"
                          aria-hidden="true"
                        />
                        {note.commentCount}
                      </span>
                      <span
                        className="inline-flex items-center gap-1"
                        title="Disimpan"
                      >
                        <Bookmark className="size-3.5" aria-hidden="true" />
                        {note.bookmarkCount}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Compact Content Inventory & Earnings Summary */}
      {isCreatorMode && breakdown && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-rule)] pt-4 text-xs text-[var(--color-muted)]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
            {entityType === "author" && (
              <span>{breakdown.booksCount} buku terbit</span>
            )}
            <span>{breakdown.articlesCount} artikel terbit</span>
            <span>
              {breakdown.notesCount} cerita (
              {breakdown.noteViews.toLocaleString("id-ID")} tayangan)
            </span>
          </div>
          {entityType === "author" &&
            breakdown.royaltyRevenueInPeriodIdr > 0 && (
              <span className="font-mono font-semibold tabular-nums text-[var(--color-ink)]">
                Pendapatan {days}H:{" "}
                {idrFormatter.format(breakdown.royaltyRevenueInPeriodIdr)}
              </span>
            )}
        </div>
      )}
    </section>
  );
}
