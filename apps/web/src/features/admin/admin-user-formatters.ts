const AUTHOR_STATUS_LABELS: Record<string, string> = {
  none: "Belum Mendaftar",
  pending: "Menunggu Verifikasi",
  verified: "Penulis Resmi",
  rejected: "Pengajuan Ditolak",
};

const PARTNER_ROLE_LABELS: Record<string, string> = {
  owner: "Pemilik",
  admin: "Pengurus",
  editor: "Editor Redaksi",
  finance: "Keuangan",
  checkin_staff: "Petugas Check-in",
  member: "Anggota",
};

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  paid: "Lunas",
  pending: "Menunggu Bayar",
  failed: "Gagal",
  expired: "Kedaluwarsa",
  canceled: "Dibatalkan",
  refunded: "Dikembalikan",
};

const PLAN_LABELS: Record<string, string> = {
  monthly: "Nakama 1 Bulan",
  quarterly: "Nakama 3 Bulan",
  semiannual: "Nakama 6 Bulan",
  yearly: "Nakama 12 Bulan",
};

const DRM_SUSPENSION_STATUS_LABELS: Record<string, string> = {
  suspended: "Dibekukan",
  appeal_pending: "Menunggu Tinjauan Banding",
  rejected: "Banding Ditolak",
  reinstated: "Dipulihkan",
};

const DRM_EVENT_TYPE_LABELS: Record<string, string> = {
  screenshot_shortcut: "Pintasan Tangkapan Layar",
  clipboard_copy: "Percobaan Salin Teks",
  devtools_attempt: "Membuka Alat Pengembang",
  dom_tampering: "Modifikasi Halaman Baca",
  print_save_attempt: "Percobaan Cetak atau Simpan",
  screen_capture_api: "Perekaman Layar Browser",
  drag_drop_attempt: "Percobaan Seret Konten",
  context_menu_attempt: "Klik Kanan Terproteksi",
  window_blur_suspicious: "Perpindahan Jendela Mencurigakan",
  api_scrape_anomaly: "Anomali Akses Otomatis",
  multi_touch: "Gestur Sentuh Terproteksi",
};

const DRM_RISK_LABELS: Record<string, string> = {
  low: "Rendah",
  medium: "Sedang",
  high: "Tinggi",
  critical: "Kritis",
};

const AUDIT_ACTION_LABELS: Record<string, string> = {
  "user.email.verify_manual": "Verifikasi Email Manual",
  "user.email.change_manual": "Ganti Email Manual",
  "user.password.send_reset": "Kirim Tautan Reset Sandi",
  "user.nakama.grant_extend": "Beri / Perpanjang Nakama",
  "user.nakama.revoke": "Cabut Nakama Komplementer",
  "user.ban": "Pembatasan Akun",
  "user.unban": "Pencabutan Pembatasan Akun",
  "user.session.revoke": "Cabut Sesi Perangkat",
  "user.sessions.revoke_all": "Paksa Keluar Semua Perangkat",
  "team.roles.update": "Perubahan Peran Staf",
  "drm.reader.manual_freeze": "Pembekuan E-Reader Manual",
  "drm.appeal.approve": "Banding DRM Disetujui",
  "drm.appeal.reject": "Banding DRM Ditolak",
  "drm.suspension.review": "Peninjauan Suspensi DRM",
  "drm.forensic.export": "Ekspor Bukti Forensik DRM",
  "events.moderate.publish": "Publikasi Acara Komunitas",
  "events.moderate.cancel": "Pembatalan Paksa Acara",
  "events.report.resolve": "Penyelesaian Laporan Acara",
  "events.report.dismiss": "Penolakan Laporan Acara",
  "spots.create": "Penambahan Sudut Baca Resmi",
  "spots.approve": "Persetujuan Sudut Baca",
  "spots.reject": "Penolakan Sudut Baca",
  "spots.mark_closed": "Penandaan Sudut Baca Tutup",
  "spots.reopen": "Pembukaan Kembali Sudut Baca",
  "spots.report.resolve": "Penyelesaian Laporan Lokasi",
  "spots.report.dismiss": "Penolakan Laporan Lokasi",
  "spots.review.delete": "Penghapusan Ulasan Sudut Baca",
  "moderation.report.resolve": "Penyelesaian Laporan Konten",
  "moderation.report.dismiss": "Penolakan Laporan Konten",
  "moderation.review.delete": "Penghapusan Ulasan Buku",
  "moderation.comment.delete": "Penghapusan Komentar Paragraf",
  "moderation.post.unpublish": "Penurunan Postingan Feed",
  "moderation.quote.unpublish": "Penurunan Kutipan Feed",
  "moderation.session.unpublish": "Penurunan Sesi Baca Feed",
  "partner.author.review": "Tinjauan Penulis Resmi",
};

const AUTH_PROVIDER_LABELS: Record<string, string> = {
  credential: "Kata Sandi",
  google: "Google",
};

export function formatAuthorStatusLabel(status: string): string {
  return AUTHOR_STATUS_LABELS[status] ?? status;
}

export function formatPartnerRoleLabel(role: string): string {
  return PARTNER_ROLE_LABELS[role] ?? role;
}

export function formatPaymentStatusLabel(status: string): string {
  return PAYMENT_STATUS_LABELS[status] ?? status;
}

export function formatMembershipPlanLabel(
  planId: string,
  months?: number,
): string {
  if (PLAN_LABELS[planId]) return PLAN_LABELS[planId];
  if (months && months > 0) return `Nakama ${months} Bulan`;
  return planId;
}

export function formatDrmSuspensionStatusLabel(status: string): string {
  return DRM_SUSPENSION_STATUS_LABELS[status] ?? status;
}

export function formatDrmEventTypeLabel(eventType: string): string {
  return DRM_EVENT_TYPE_LABELS[eventType] ?? eventType;
}

export function formatDrmRiskLabel(severity: string): string {
  return DRM_RISK_LABELS[severity] ?? severity;
}

export function formatAuditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action;
}

export function formatAuthProviderLabel(provider: string): string {
  return AUTH_PROVIDER_LABELS[provider] ?? provider;
}

export function parseUserAgentSummary(ua: string | null | undefined): string {
  if (!ua || !ua.trim()) return "Perangkat tidak dikenali";
  const lower = ua.toLowerCase();

  let browser = "Browser";
  if (lower.includes("brave")) browser = "Brave";
  else if (lower.includes("edg/")) browser = "Edge";
  else if (lower.includes("opr/") || lower.includes("opera")) browser = "Opera";
  else if (lower.includes("firefox/")) browser = "Firefox";
  else if (lower.includes("chrome/") && !lower.includes("chromium"))
    browser = "Chrome";
  else if (lower.includes("safari/") && !lower.includes("chrome/"))
    browser = "Safari";

  let os = "Perangkat Lain";
  if (lower.includes("iphone") || lower.includes("ipad")) os = "iOS";
  else if (lower.includes("android")) os = "Android";
  else if (lower.includes("windows")) os = "Windows";
  else if (lower.includes("mac os") || lower.includes("macintosh"))
    os = "macOS";
  else if (lower.includes("linux")) os = "Linux";

  return `${browser} · ${os}`;
}

export function safeExternalHref(
  raw: string | null | undefined,
  kind?: "instagram" | "twitter" | "linkedin" | "website" | "goodreads",
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("@")) {
    const handle = trimmed.replace(/^@+/, "");
    if (!handle) return null;
    if (kind === "instagram")
      return `https://instagram.com/${encodeURIComponent(handle)}`;
    if (kind === "twitter")
      return `https://x.com/${encodeURIComponent(handle)}`;
    return null;
  }

  const candidate =
    trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function formatShortIdDate(iso: string | null): string {
  if (!iso) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(new Date(iso));
}

export function formatIdDateTime(iso: string | null): string {
  if (!iso) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(new Date(iso));
}

export function formatAxisShortDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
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
