import { ApiError } from "@/lib/api/client";
import type {
  AdminFeedModerationPostType,
  DrmSecurityEventType,
  DrmSecurityRiskLevel,
  DrmSuspensionSource,
  DrmSuspensionStatus,
  SpotStatus,
  SpotVerifiedBadge,
} from "@starter/shared/types";
import { type AdminBadgeTone } from "./admin-finance-formatters";

export function getOperationsErrorMessage(
  err: unknown,
  fallback: string,
): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export function formatEventStatus(status: string): {
  label: string;
  tone: AdminBadgeTone;
} {
  switch (status) {
    case "published":
      return { label: "Tayang", tone: "success" };
    case "pending_review":
      return { label: "Menunggu Kurasi", tone: "warning" };
    case "draft":
      return { label: "Draf", tone: "neutral" };
    case "canceled":
      return { label: "Dibatalkan", tone: "danger" };
    case "completed":
      return { label: "Selesai", tone: "info" };
    default:
      return { label: status, tone: "neutral" };
  }
}

export function formatEventFormatLabel(format: string): string {
  switch (format) {
    case "offline":
      return "Luring";
    case "online":
      return "Daring";
    case "hybrid":
      return "Hibrida";
    default:
      return format;
  }
}

export function formatReportStatus(status: string): {
  label: string;
  tone: AdminBadgeTone;
} {
  switch (status) {
    case "open":
      return { label: "Terbuka", tone: "danger" };
    case "resolved":
      return { label: "Diselesaikan", tone: "success" };
    case "dismissed":
      return { label: "Diabaikan", tone: "neutral" };
    default:
      return { label: status, tone: "neutral" };
  }
}

export function formatSpotStatusBadge(status: SpotStatus): {
  label: string;
  tone: AdminBadgeTone;
} {
  switch (status) {
    case "published":
      return { label: "Tayang", tone: "success" };
    case "pending_review":
      return { label: "Menunggu Kurasi", tone: "warning" };
    case "rejected":
      return { label: "Ditolak", tone: "danger" };
    case "closed":
      return { label: "Tutup", tone: "neutral" };
  }
}

export const SPOT_VERIFIED_BADGE_OPTIONS: ReadonlyArray<{
  value: SpotVerifiedBadge;
  label: string;
}> = [
  { value: "none", label: "Komunitas (Tanpa Lencana)" },
  { value: "curated", label: "Terkurasi AnzaBook" },
  { value: "partner", label: "Mitra Resmi AnzaBook" },
];

export function formatSpotVerifiedBadgeTone(badge: SpotVerifiedBadge): {
  label: string;
  tone: AdminBadgeTone;
} | null {
  if (badge === "partner") {
    return { label: "Mitra AnzaBook", tone: "verified" };
  }
  if (badge === "curated") {
    return { label: "Terkurasi", tone: "info" };
  }
  return null;
}

/**
 * Deduplicates repeated administrative segments (e.g. "Batu, Batu, Batu")
 * while keeping the original casing and order of unique parts.
 */
export function formatDeduplicatedSpotAddress(spot: {
  address: string;
  district?: string | null;
  city?: string | null;
  province?: string | null;
}): string {
  const seen = new Set<string>();
  const parts: string[] = [];

  const pushSegment = (raw: string | null | undefined) => {
    const cleaned = (raw ?? "").trim();
    if (!cleaned) return;
    for (const chunk of cleaned.split(",")) {
      const segment = chunk.trim();
      if (!segment) continue;
      const key = segment.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      parts.push(segment);
    }
  };

  pushSegment(spot.address);
  pushSegment(spot.district);
  pushSegment(spot.city);
  pushSegment(spot.province);

  return parts.join(", ");
}

export function formatContentReportTargetType(targetType: string): {
  label: string;
  tone: AdminBadgeTone;
} {
  switch (targetType) {
    case "post":
      return { label: "Postingan", tone: "info" };
    case "reply":
      return { label: "Balasan", tone: "neutral" };
    case "quote":
      return { label: "Kutipan Buku", tone: "warning" };
    case "session":
      return { label: "Sesi Baca", tone: "success" };
    default:
      return { label: targetType, tone: "neutral" };
  }
}

export function formatContentReportReason(reason: string): string {
  switch (reason) {
    case "spam":
      return "Spam / Promosi Mengganggu";
    case "harassment":
      return "Pelecehan / Perundungan";
    case "hate_speech":
      return "Ujaran Kebencian";
    case "copyright":
      return "Pelanggaran Hak Cipta";
    case "misinformation":
      return "Informasi Menyesatkan";
    case "spoiler":
      return "Spoiler Tanpa Peringatan";
    case "nsfw":
      return "Konten Tidak Pantas";
    case "other":
      return "Alasan Lainnya";
    default:
      return reason;
  }
}

export function formatFeedPostType(postType: AdminFeedModerationPostType): {
  label: string;
  tone: AdminBadgeTone;
} {
  switch (postType) {
    case "article":
      return { label: "Artikel", tone: "info" };
    case "note":
      return { label: "Catatan", tone: "neutral" };
    case "quote":
      return { label: "Kutipan", tone: "warning" };
    case "session":
      return { label: "Sesi Baca", tone: "success" };
  }
}

export function formatEditionTierLabel(
  tier: string | null | undefined,
): string {
  switch (tier) {
    case "free":
      return "Gratis Terbuka";
    case "nakama":
      return "Langganan Nakama";
    case "single_purchase":
      return "Beli Putus";
    case "print_claim":
      return "Klaim Cetak";
    default:
      return "Edisi Digital";
  }
}

export const DRM_EVENT_TYPE_LABELS: Record<DrmSecurityEventType, string> = {
  screenshot_shortcut: "Pintasan Screenshot",
  clipboard_copy: "Salin / Potong Teks",
  devtools_attempt: "Buka DevTools / Kode Sumber",
  dom_tampering: "Manipulasi Lapisan Watermark",
  print_save_attempt: "Cetak / Simpan Halaman",
  api_scrape_anomaly: "Anomali Ambil Bab Otomatis",
  context_menu: "Klik Kanan",
  drag_attempt: "Seret Konten",
  visibility_hidden: "Pindah Tab / Sembunyikan Jendela",
  window_blur: "Jendela Hilang Fokus",
  multi_touch: "Sentuhan Multi-Jari",
};

export function formatDrmRiskLevel(risk: DrmSecurityRiskLevel): {
  label: string;
  priorityNote: string;
  tone: AdminBadgeTone;
} {
  switch (risk) {
    case "high":
      return {
        label: "Risiko Tinggi",
        priorityNote: "Prioritas investigasi",
        tone: "danger",
      };
    case "medium":
      return {
        label: "Risiko Sedang",
        priorityNote: "Pantau pola",
        tone: "warning",
      };
    default:
      return {
        label: "Risiko Rendah",
        priorityNote: "Aktivitas fokus",
        tone: "neutral",
      };
  }
}

export function formatDrmSuspensionStatus(status: DrmSuspensionStatus): {
  label: string;
  tone: AdminBadgeTone;
} {
  switch (status) {
    case "suspended":
      return { label: "Dibekukan", tone: "danger" };
    case "appeal_pending":
      return { label: "Menunggu Tinjauan", tone: "warning" };
    case "reinstated":
      return { label: "Dipulihkan", tone: "success" };
    case "rejected":
      return { label: "Banding Ditolak", tone: "neutral" };
  }
}

export function formatDrmSuspensionSource(
  source: DrmSuspensionSource | null | undefined,
): { label: string; tone: AdminBadgeTone } {
  if (source === "manual") {
    return { label: "Manual Admin", tone: "info" };
  }
  return { label: "Otomatis (7 Pemicu)", tone: "neutral" };
}
