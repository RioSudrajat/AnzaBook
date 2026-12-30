import { useState } from "react";
import { AlertCircle, ArrowRight, Download, RefreshCw } from "lucide-react";
import type { AdminRetentionSummaryMetricDto } from "@starter/shared/types";
import type {
  AdminRetentionGranularity,
  AdminRetentionSegment,
} from "@starter/shared/validators/admin";
import { buildCsvBlob, triggerFileDownload } from "../admin-finance-formatters";
import { useAdminRetention } from "../hooks";

const SEGMENT_OPTIONS: ReadonlyArray<{
  value: AdminRetentionSegment;
  label: string;
}> = [
  { value: "all", label: "Semua" },
  { value: "signed_in", label: "Akun Terdaftar" },
  { value: "guest", label: "Tamu" },
];

const GRANULARITY_OPTIONS: ReadonlyArray<{
  value: AdminRetentionGranularity;
  label: string;
}> = [
  { value: "weekly", label: "Mingguan" },
  { value: "daily", label: "Harian" },
];

const shortStartDateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  timeZone: "UTC",
});

function formatCompactCohortStart(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  return Number.isNaN(d.getTime())
    ? isoDate
    : shortStartDateFormatter.format(d);
}

function heatmapCellStyle(ratePercent: number): {
  backgroundColor: string;
  color: string;
} {
  if (ratePercent >= 60) {
    return {
      backgroundColor: "var(--admin-heat-5-bg)",
      color: "var(--admin-heat-5-ink)",
    };
  }
  if (ratePercent >= 40) {
    return {
      backgroundColor: "var(--admin-heat-4-bg)",
      color: "var(--admin-heat-4-ink)",
    };
  }
  if (ratePercent >= 25) {
    return {
      backgroundColor: "var(--admin-heat-3-bg)",
      color: "var(--admin-heat-3-ink)",
    };
  }
  if (ratePercent >= 10) {
    return {
      backgroundColor: "var(--admin-heat-2-bg)",
      color: "var(--admin-heat-2-ink)",
    };
  }
  return {
    backgroundColor: "var(--admin-heat-1-bg)",
    color: "var(--admin-heat-1-ink)",
  };
}

function RetentionSummaryCell({
  title,
  metric,
  waitDaysLabel,
}: {
  title: string;
  metric: AdminRetentionSummaryMetricDto | undefined;
  waitDaysLabel: string;
}) {
  const rate = metric?.ratePercent ?? null;
  const prev = metric?.previousRatePercent ?? null;
  const deltaPp = rate !== null && prev !== null ? rate - prev : null;

  return (
    <div className="bg-[var(--color-paper)] p-3.5 sm:p-4 space-y-1">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10.5px] sm:text-[11px] font-semibold tracking-wide uppercase text-muted-foreground">
          {title}
        </p>
        {deltaPp !== null && (
          <span
            className={`hidden sm:inline font-sans text-[11px] font-bold tabular-nums ${
              deltaPp > 0
                ? "text-foreground"
                : deltaPp < 0
                  ? "text-[var(--admin-chart-danger)]"
                  : "text-muted-foreground"
            }`}
          >
            {deltaPp > 0 ? `+${deltaPp} pp` : `${deltaPp} pp`}
          </span>
        )}
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-sans text-xl sm:text-2xl font-bold tabular-nums tracking-tight text-foreground">
          {rate !== null ? `${rate}%` : "—"}
        </p>
        {deltaPp !== null && (
          <span
            className={`sm:hidden font-sans text-[11px] font-bold tabular-nums ${
              deltaPp > 0
                ? "text-foreground"
                : deltaPp < 0
                  ? "text-[var(--admin-chart-danger)]"
                  : "text-muted-foreground"
            }`}
          >
            {deltaPp > 0 ? `+${deltaPp} pp` : `${deltaPp} pp`}
          </span>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground truncate">
        {metric && metric.eligibleCount > 0
          ? `${metric.retainedCount.toLocaleString("id-ID")}/${metric.eligibleCount.toLocaleString("id-ID")} matang`
          : `Menunggu ${waitDaysLabel}`}
      </p>
    </div>
  );
}

export function AdminRetentionPanel() {
  const [segment, setSegment] = useState<AdminRetentionSegment>("all");
  const [granularity, setGranularity] =
    useState<AdminRetentionGranularity>("weekly");

  const retentionQuery = useAdminRetention({
    segment,
    granularity,
    lookback: granularity === "weekly" ? 8 : 14,
  });
  const data = retentionQuery.data;

  const handleExportCsv = () => {
    if (!data) return;
    const rows: string[][] = [
      ["Kohort", "Tanggal Mulai", "Ukuran", ...data.bucketLabels],
      ...data.cohorts.map((row) => [
        row.cohortLabel,
        row.cohortStartDate,
        String(row.cohortSize),
        ...row.buckets.map((b) =>
          b.ratePercent === null
            ? "-"
            : `${b.ratePercent}% (${b.retainedCount})`,
        ),
      ]),
    ];
    const blob = buildCsvBlob(rows);
    triggerFileDownload(
      blob,
      `anzabook-retensi-${data.segment}-${data.granularity}.csv`,
    );
  };

  const guestFlow = data?.summary.guestConversion;

  return (
    <section
      aria-labelledby="admin-retention-heading"
      className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5 space-y-4"
    >
      {/* Header & Controls — single row on xl desktop, crisp 2-row full-width on mobile */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h2
            id="admin-retention-heading"
            className="font-serif text-base font-bold text-foreground"
          >
            Retensi Pengguna &amp; Tamu
          </h2>
          <p className="text-xs text-muted-foreground">
            <span className="sm:hidden">
              Aktivitas staf dikecualikan (WIB).
            </span>
            <span className="hidden sm:inline">
              Persentase pengunjung unik yang kembali ke area app setelah
              kunjungan pertama (WIB).
            </span>
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Segmen retensi"
            className="grid grid-cols-3 sm:inline-flex rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] p-0.5 text-xs"
          >
            {SEGMENT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={segment === opt.value}
                onClick={() => setSegment(opt.value)}
                className={`min-h-9 sm:min-h-0 sm:h-8 rounded-md px-2.5 font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  segment === opt.value
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Granularitas kohort"
              className="flex-1 grid grid-cols-2 sm:flex-none sm:inline-flex rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] p-0.5 text-xs"
            >
              {GRANULARITY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={granularity === opt.value}
                  onClick={() => setGranularity(opt.value)}
                  className={`min-h-9 sm:min-h-0 sm:h-8 rounded-md px-2.5 font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    granularity === opt.value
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
              disabled={!data || data.cohorts.length === 0}
              className="inline-flex min-h-10 sm:min-h-0 sm:h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-[var(--color-paper-3)] cursor-pointer disabled:opacity-50"
            >
              <Download
                className="hidden sm:inline-block size-3.5"
                aria-hidden="true"
              />
              <span>Ekspor CSV</span>
            </button>
          </div>
        </div>
      </div>

      {retentionQuery.isError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-rule)] border-l-[3px] border-l-[var(--admin-chart-danger)] bg-[var(--color-paper)] px-4 py-3 text-xs text-foreground"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle
              className="size-4 text-[var(--admin-chart-danger)] shrink-0"
              aria-hidden="true"
            />
            <span>Gagal memuat data retensi kohort.</span>
          </span>
          <button
            type="button"
            onClick={() => void retentionQuery.refetch()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-foreground px-3 font-semibold text-background hover:opacity-90 cursor-pointer"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>Coba Lagi</span>
          </button>
        </div>
      )}

      {/* Unified 4-Column Summary Strip (2x2 on mobile, 4x1 on lg+) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-[var(--color-rule)] bg-[var(--color-rule)]">
        <RetentionSummaryCell
          title="Retensi D1"
          metric={data?.summary.d1}
          waitDaysLabel="1 hari"
        />
        <RetentionSummaryCell
          title="Retensi D7"
          metric={data?.summary.d7}
          waitDaysLabel="7 hari"
        />
        <RetentionSummaryCell
          title="Retensi D30"
          metric={data?.summary.d30}
          waitDaysLabel="30 hari"
        />
        <div className="bg-[var(--color-paper)] p-3.5 sm:p-4 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10.5px] sm:text-[11px] font-semibold tracking-wide uppercase text-muted-foreground truncate">
              <span className="sm:hidden inline-flex items-center gap-0.5">
                Tamu
                <ArrowRight className="size-2.5 shrink-0" aria-hidden="true" />
                Akun
              </span>
              <span className="hidden sm:inline-flex items-center gap-1">
                Konversi Tamu
                <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
                Akun
              </span>
            </p>
            {guestFlow && guestFlow.returningRatePercent !== null && (
              <span className="hidden sm:inline font-sans text-[11px] font-bold tabular-nums text-[var(--color-accent-text)] shrink-0">
                {guestFlow.returningRatePercent}% balik
              </span>
            )}
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-sans text-xl sm:text-2xl font-bold tabular-nums tracking-tight text-foreground">
              {guestFlow && guestFlow.conversionRatePercent !== null
                ? `${guestFlow.conversionRatePercent}%`
                : "—"}
            </p>
            {guestFlow && guestFlow.returningRatePercent !== null && (
              <span className="sm:hidden font-sans text-[11px] font-bold tabular-nums text-[var(--color-accent-text)] shrink-0">
                {guestFlow.returningRatePercent}% balik
              </span>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground truncate">
            {guestFlow && guestFlow.newGuestsCount > 0
              ? `${guestFlow.convertedCount.toLocaleString("id-ID")}/${guestFlow.newGuestsCount.toLocaleString("id-ID")} tamu baru`
              : "Belum ada tamu 30 hr"}
          </p>
        </div>
      </div>

      {/* Semantic Accessible Cohort Matrix Table */}
      {data && data.cohorts.length > 0 ? (
        <div className="space-y-1.5">
          <p className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground sm:hidden">
            <span>
              Matriks Kohort {granularity === "weekly" ? "Mingguan" : "Harian"}{" "}
              (geser kanan
            </span>
            <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
            <span>)</span>
          </p>
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="admin-retention-table-caption"
            className="overflow-x-auto rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] focus-visible:outline-2 focus-visible:outline-ring"
          >
            <table className="w-full min-w-[440px] sm:min-w-[680px] border-separate border-spacing-0 text-[11px] sm:text-xs">
              <caption id="admin-retention-table-caption" className="sr-only">
                Matriks retensi kohort{" "}
                {granularity === "weekly" ? "mingguan" : "harian"} segmen{" "}
                {segment}
              </caption>
              <thead>
                <tr className="bg-[var(--color-paper-3)] text-[10.5px] sm:text-[11px] font-semibold text-muted-foreground">
                  <th
                    scope="col"
                    className="sticky left-0 z-20 border-b border-r md:border-r-0 border-[var(--color-rule)] bg-[var(--color-paper-3)] px-2 sm:px-4 py-2.5 text-left whitespace-nowrap"
                  >
                    <span className="sm:hidden">Kohort</span>
                    <span className="hidden sm:inline">
                      {granularity === "weekly"
                        ? "Kohort (Minggu WIB)"
                        : "Kohort (Tanggal WIB)"}
                    </span>
                  </th>
                  <th
                    scope="col"
                    className="border-b border-[var(--color-rule)] px-1.5 sm:px-3 py-2.5 text-center sm:text-right whitespace-nowrap"
                  >
                    <span className="sm:hidden">N</span>
                    <span className="hidden sm:inline">Ukuran</span>
                  </th>
                  {data.bucketLabels.map((label) => (
                    <th
                      key={label}
                      scope="col"
                      className="border-b border-[var(--color-rule)] px-0.5 sm:px-2 py-2.5 text-center font-sans whitespace-nowrap"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.cohorts.map((row) => (
                  <tr
                    key={row.cohortStartDate}
                    className="hover:bg-[var(--color-paper)]/70"
                  >
                    <th
                      scope="row"
                      className="sticky left-0 z-10 border-b border-r md:border-r-0 border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2 sm:px-4 py-2 sm:py-2.5 text-left font-medium text-foreground whitespace-nowrap"
                    >
                      <span className="sm:hidden">
                        {formatCompactCohortStart(row.cohortStartDate)}
                      </span>
                      <span className="hidden sm:inline">
                        {row.cohortLabel}
                      </span>
                    </th>
                    <td className="border-b border-[var(--color-rule)] px-1.5 sm:px-3 py-2 sm:py-2.5 text-center sm:text-right font-sans font-semibold tabular-nums text-foreground whitespace-nowrap">
                      {row.cohortSize.toLocaleString("id-ID")}
                    </td>
                    {row.buckets.map((bucket) => (
                      <td
                        key={bucket.label}
                        className="border-b border-[var(--color-rule)] px-0.5 sm:px-1.5 py-1.5 sm:py-2 text-center"
                      >
                        {bucket.ratePercent === null ? (
                          <span
                            aria-label={`${bucket.label}: belum matang`}
                            className="font-sans text-muted-foreground/70"
                          >
                            —
                          </span>
                        ) : (
                          <span
                            title={`${bucket.retainedCount ?? 0} dari ${row.cohortSize} kembali (${bucket.ratePercent}%)`}
                            style={heatmapCellStyle(bucket.ratePercent)}
                            className="inline-flex min-w-[40px] sm:min-w-[68px] items-center justify-center rounded-md px-1.5 sm:px-2 py-1.5 font-sans text-[10.5px] sm:text-[11px] font-bold tabular-nums leading-none"
                          >
                            {bucket.ratePercent}%
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper)] px-4 py-8 text-center text-xs text-muted-foreground">
          {retentionQuery.isLoading
            ? "Memuat matriks retensi kohort…"
            : "Belum ada data kohort non-staf pada rentang ini. Matriks akan terisi otomatis saat pengunjung tamu atau pembaca masuk ke area aplikasi."}
        </div>
      )}

      {/* Heatmap Legend & Methodology Note */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-muted-foreground">
        <p>
          Sel &ldquo;—&rdquo; menandakan kohort belum melewati usia periode
          (tidak dihitung 0%). Tamu yang kemudian daftar tetap dihitung kembali.
        </p>
        <div
          className="inline-flex items-center gap-1.5 shrink-0"
          aria-label="Skala intensitas retensi dari rendah ke tinggi"
        >
          <span>Rendah</span>
          {[
            "var(--admin-heat-1-bg)",
            "var(--admin-heat-2-bg)",
            "var(--admin-heat-3-bg)",
            "var(--admin-heat-4-bg)",
            "var(--admin-heat-5-bg)",
          ].map((bg) => (
            <span
              key={bg}
              className="size-3 rounded-[3px] border border-[var(--color-rule)]/60"
              style={{ backgroundColor: bg }}
              aria-hidden="true"
            />
          ))}
          <span>Tinggi</span>
        </div>
      </div>

      {/* Guest Conversion Flow Strip — compact single line on mobile, 4-col divided on desktop */}
      {guestFlow && (
        <>
          <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 py-2.5 space-y-1 sm:hidden">
            <p className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
              Alur Tamu (30 Hari)
            </p>
            <p className="flex flex-wrap items-center gap-1.5 font-sans text-xs font-bold tabular-nums text-foreground">
              <span>
                {guestFlow.newGuestsCount.toLocaleString("id-ID")} unik
              </span>
              <ArrowRight
                className="size-3 text-muted-foreground shrink-0"
                aria-hidden="true"
              />
              <span>
                {guestFlow.returningGuestsCount.toLocaleString("id-ID")} kembali
              </span>
              <ArrowRight
                className="size-3 text-muted-foreground shrink-0"
                aria-hidden="true"
              />
              <span className="text-[var(--color-accent-text)]">
                {guestFlow.convertedCount.toLocaleString("id-ID")} daftar
              </span>
            </p>
          </div>

          <div className="hidden sm:grid sm:grid-cols-4 gap-px overflow-hidden rounded-xl border border-[var(--color-rule)] bg-[var(--color-rule)]">
            <div className="bg-[var(--color-paper)] px-4 py-3 space-y-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Alur Konversi Tamu (30 Hr)
              </p>
              <p className="text-[11px] text-muted-foreground">
                Tamu baru non-staf di area app
              </p>
            </div>
            <div className="bg-[var(--color-paper)] px-4 py-3 space-y-0.5">
              <p className="text-[11px] text-muted-foreground">
                1. Tamu Baru Unik
              </p>
              <p className="font-sans text-sm font-bold tabular-nums text-foreground">
                {guestFlow.newGuestsCount.toLocaleString("id-ID")}{" "}
                <span className="font-normal text-muted-foreground">
                  (100%)
                </span>
              </p>
            </div>
            <div className="bg-[var(--color-paper)] px-4 py-3 space-y-0.5">
              <p className="text-[11px] text-muted-foreground">
                2. Kembali ≥ 2 Hari
              </p>
              <p className="font-sans text-sm font-bold tabular-nums text-foreground">
                {guestFlow.returningGuestsCount.toLocaleString("id-ID")}{" "}
                <span className="font-normal text-muted-foreground">
                  (
                  {guestFlow.returningRatePercent !== null
                    ? `${guestFlow.returningRatePercent}%`
                    : "—"}
                  )
                </span>
              </p>
            </div>
            <div className="bg-[var(--color-paper)] px-4 py-3 space-y-0.5">
              <p className="text-[11px] text-muted-foreground">
                3. Konversi Jadi Akun
              </p>
              <p className="font-sans text-sm font-bold tabular-nums text-[var(--color-accent-text)]">
                {guestFlow.convertedCount.toLocaleString("id-ID")}{" "}
                <span className="font-normal">
                  (
                  {guestFlow.conversionRatePercent !== null
                    ? `${guestFlow.conversionRatePercent}%`
                    : "—"}
                  )
                </span>
              </p>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
