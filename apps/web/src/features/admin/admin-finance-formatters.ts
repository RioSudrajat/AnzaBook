export type AdminBadgeTone =
  "success" | "verified" | "warning" | "danger" | "info" | "neutral";

export function adminBadgeToneClass(tone: AdminBadgeTone): string {
  switch (tone) {
    case "verified":
      return "border-[var(--color-verified)]/45 bg-[var(--color-verified-soft)] text-[var(--color-ink)]";
    case "success":
      return "border-[var(--color-green)]/45 bg-[var(--color-green-soft)] text-[var(--color-ink)]";
    case "warning":
      return "border-[var(--color-accent)]/50 bg-[var(--color-accent-soft)] text-[var(--color-ink)]";
    case "danger":
      return "border-[var(--color-error)]/45 bg-[var(--color-error-soft)] text-[var(--color-ink)]";
    case "info":
      return "border-[var(--color-water)]/45 bg-[var(--color-paper-3)] text-[var(--color-ink)]";
    default:
      return "border-[var(--color-rule)] bg-[var(--color-paper-3)] text-[var(--color-muted)]";
  }
}

const idrFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

const dateTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const shortDateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
});

export function formatIdr(value: number | null | undefined): string {
  return idrFormatter.format(Math.round(value ?? 0));
}

export function formatCompactIdr(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000_000) {
    return `${sign}Rp${(abs / 1_000_000_000).toFixed(1)}M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp${(abs / 1_000_000).toFixed(1)}jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp${Math.round(abs / 1_000)}rb`;
  }
  return `${sign}Rp${abs}`;
}

export function formatBpsPercent(bps: number | null | undefined): string {
  if (bps === null || bps === undefined) return "-";
  const pct = bps / 100;
  return `${pct % 1 === 0 ? pct.toFixed(0) : pct.toFixed(2)}%`;
}

export function formatDateTimeId(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "-" : dateTimeFormatter.format(d);
}

export function formatShortDateId(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00+07:00`);
  return Number.isNaN(d.getTime()) ? isoDate : shortDateFormatter.format(d);
}

export function currentWibPeriodMonth(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  return `${y}-${m}`;
}

export function previousWibPeriodMonth(): string {
  const [yStr, mStr] = currentWibPeriodMonth().split("-");
  let year = Number(yStr);
  let month = Number(mStr) - 1;
  if (month <= 0) {
    month = 12;
    year -= 1;
  }
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function formatPlanId(planId: string): string {
  switch (planId) {
    case "quarterly":
      return "Triwulan (3 bln)";
    case "semiannual":
      return "Semester (6 bln)";
    case "yearly":
      return "Tahunan (12 bln)";
    default:
      return planId;
  }
}

export function formatTransactionStatus(status: string): {
  label: string;
  tone: AdminBadgeTone;
} {
  switch (status) {
    case "paid":
      return { label: "Lunas", tone: "success" };
    case "pending":
      return { label: "Menunggu", tone: "warning" };
    case "failed":
      return { label: "Gagal", tone: "danger" };
    case "expired":
      return { label: "Kedaluwarsa", tone: "neutral" };
    case "canceled":
      return { label: "Dibatalkan", tone: "neutral" };
    case "refunded":
      return { label: "Dikembalikan", tone: "info" };
    default:
      return { label: status, tone: "neutral" };
  }
}

export function formatWalletOwnerType(ownerType: string): string {
  switch (ownerType) {
    case "platform":
      return "Platform AnzaBook";
    case "nakama_pool":
      return "Cadangan Nakama Pool";
    case "publisher":
      return "Penerbit";
    case "author":
      return "Penulis";
    case "community_calendar":
      return "Komunitas";
    default:
      return ownerType;
  }
}

export function formatWalletBucket(bucket: string): string {
  switch (bucket) {
    case "pending_escrow":
      return "Kliring (Escrow)";
    case "available_balance":
      return "Siap Tarik";
    case "held_for_payout":
      return "Tertahan Pencairan";
    default:
      return bucket;
  }
}

export function formatWalletEntryType(entryType: string): string {
  switch (entryType) {
    case "book_sale":
      return "Penjualan Buku";
    case "nakama_royalty":
      return "Royalti Nakama";
    case "affiliate_commission":
      return "Komisi Afiliasi";
    case "escrow_release":
      return "Kliring Selesai";
    case "payout_hold":
      return "Penahanan Pencairan";
    case "payout_complete":
      return "Pencairan Selesai";
    case "payout_reject_refund":
      return "Pengembalian Penarikan";
    case "refund_reversal":
      return "Pengembalian Dana Pembeli";
    case "manual_adjustment":
      return "Penyesuaian Saldo";
    default:
      return entryType;
  }
}

export function formatBankStatus(status: string): {
  label: string;
  tone: AdminBadgeTone;
} {
  switch (status) {
    case "verified":
      return { label: "Terverifikasi", tone: "success" };
    case "rejected":
      return { label: "Ditolak", tone: "danger" };
    default:
      return { label: "Menunggu Verifikasi", tone: "warning" };
  }
}

export function formatDisbursementStatus(status: string): {
  label: string;
  tone: AdminBadgeTone;
} {
  switch (status) {
    case "completed":
      return { label: "Selesai", tone: "success" };
    case "approved":
      return { label: "Disetujui (1/2)", tone: "info" };
    case "processing":
      return { label: "Diproses Gateway", tone: "warning" };
    case "rejected":
      return { label: "Ditolak", tone: "danger" };
    default:
      return { label: "Menunggu Review", tone: "warning" };
  }
}

export function formatExecutionMode(mode: string): string {
  switch (mode) {
    case "manual_ref":
      return "Transfer Manual";
    case "midtrans_iris":
      return "Midtrans Iris";
    case "xendit_disbursement":
      return "Xendit Disbursement";
    default:
      return mode;
  }
}

export function formatCampaignStatus(status: string): {
  label: string;
  tone: AdminBadgeTone;
} {
  switch (status) {
    case "active":
      return { label: "Aktif", tone: "success" };
    case "paused":
      return { label: "Dijeda", tone: "warning" };
    case "exhausted":
      return { label: "Kuota Habis", tone: "neutral" };
    default:
      return { label: "Kedaluwarsa", tone: "danger" };
  }
}

export function formatCampaignScope(scope: string): string {
  return scope === "nakama" ? "Langganan Nakama" : "Buku Satuan";
}

export function formatCampaignFundedBy(fundedBy: string): string {
  return fundedBy === "platform" ? "Didanai Platform" : "Didanai Studio";
}

export function neutralizeCsvCell(value: unknown): string {
  const raw =
    value === null || value === undefined
      ? ""
      : String(value).replace(/\r\n|\r|\n/g, " ");
  const safe = /^[\s]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildCsvBlob(
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
): Blob {
  const content = `\uFEFF${rows
    .map((cols) => cols.map(neutralizeCsvCell).join(","))
    .join("\r\n")}`;
  return new Blob([content], { type: "text/csv;charset=utf-8;" });
}

export function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
