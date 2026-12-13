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
  // Pengguna & Keamanan Akun
  "user.email.verify_manual": "Verifikasi Email Manual",
  "user.email.change_manual": "Ganti Email Manual",
  "user.password.send_reset": "Kirim Tautan Reset Sandi",
  "user.nakama.grant_extend": "Beri / Perpanjang Nakama",
  "user.nakama.revoke": "Cabut Nakama Komplementer",
  "user.ban": "Pembatasan Akun",
  "user.unban": "Pencabutan Pembatasan Akun",
  "user.session.revoke": "Cabut Sesi Perangkat",
  "user.sessions.revoke_all": "Paksa Keluar Semua Perangkat",
  // Katalog Buku & Buletin
  "catalog.book.update": "Pembaruan Metadata Buku",
  "catalog.book.bulletin": "Kurasi Buletin Mingguan",
  "catalog.book.archive": "Takedown / Arsip Buku",
  "catalog.book.restore": "Pemulihan Buku Katalog",
  // Mitra Ekosistem (Penerbit, Penulis, Komunitas)
  "partners.publisher.verify": "Verifikasi Penerbit Mitra",
  "partners.publisher.update_legality": "Pembaruan Legalitas Penerbit",
  "partners.publisher_member.upsert": "Penambahan Anggota Penerbit",
  "partners.publisher_member.update_role": "Perubahan Peran Anggota Penerbit",
  "partners.publisher_member.remove": "Penghapusan Anggota Penerbit",
  "partners.author_application.review": "Tinjauan Pengajuan Penulis Resmi",
  "partners.author_application.revoke": "Pencabutan Status Penulis Resmi",
  "partners.author.link_book": "Penautan Buku ke Penulis",
  "partners.author.unlink_book": "Pelepasan Tautan Buku Penulis",
  "partners.calendar.verify": "Verifikasi Komunitas Literasi",
  "partners.community_member.upsert": "Penambahan Pengurus Komunitas",
  "partners.community_member.update_role": "Perubahan Peran Pengurus Komunitas",
  "partners.community_member.remove": "Penghapusan Pengurus Komunitas",
  "partner.author.review": "Tinjauan Penulis Resmi",
  // Ekonomi & Afiliasi
  "economics.config.update": "Pembaruan Tarif Ekonomi Platform",
  "economics.affiliate.create": "Pembuatan Kampanye Afiliasi",
  "economics.affiliate.update": "Pembaruan Kampanye Afiliasi",
  // Transaksi, Escrow, Royalti & Pencairan Dana
  "finance.order.reconcile": "Rekonsiliasi Status Midtrans",
  "finance.order.refund": "Refund Langganan Nakama",
  "finance.book_order.refund": "Refund Pembelian Buku Satuan",
  "finance.royalty.lock": "Penguncian Penyelesaian Royalti",
  "finance.escrow.release": "Pelepasan Saldo Escrow Matang",
  "finance.bank.verify": "Verifikasi Rekening Bank Mitra",
  "finance.bank.reject": "Penolakan Rekening Bank Mitra",
  "finance.payout.approve": "Persetujuan Pencairan Dana (Tahap 1)",
  "finance.payout.complete": "Penyelesaian Pencairan Dana (WD)",
  "finance.payout.reject": "Penolakan Pencairan Dana (WD)",
  "finance.payout.recover": "Pemulihan Pencairan Dana Gagal",
  "finance.claim_batch.create": "Pembuatan Batch Kode Klaim Fisik",
  "finance.transactions.export": "Ekspor CSV Transaksi",
  "finance.royalties.export": "Ekspor CSV Penyelesaian Royalti",
  "finance.disbursements.export": "Ekspor CSV Pencairan Dana (WD)",
  // Agenda & Laporan Acara
  "events.moderate.publish": "Publikasi Acara Komunitas",
  "events.moderate.cancel": "Pembatalan Paksa Acara",
  "events.report.resolve": "Penyelesaian Laporan Acara",
  "events.report.dismiss": "Penolakan Laporan Acara",
  "events.staff.update": "Pembaruan Acara oleh Staf",
  "events.staff.cancel": "Pembatalan Acara oleh Staf",
  "events.staff.delete": "Penghapusan Acara oleh Staf",
  // Peta Sudut Baca
  "spots.create": "Penambahan Sudut Baca Resmi",
  "spots.approve": "Persetujuan Sudut Baca",
  "spots.reject": "Penolakan Sudut Baca",
  "spots.mark_closed": "Penandaan Sudut Baca Tutup",
  "spots.reopen": "Pembukaan Kembali Sudut Baca",
  "spots.update_details": "Pembaruan Detail Sudut Baca",
  "spots.report.resolve": "Penyelesaian Laporan Lokasi",
  "spots.report.dismiss": "Penolakan Laporan Lokasi",
  "spots.review.delete": "Penghapusan Ulasan Sudut Baca",
  // Moderasi Konten
  "moderation.report.resolve": "Penyelesaian Laporan Konten",
  "moderation.report.dismiss": "Penolakan Laporan Konten",
  "moderation.review.delete": "Penghapusan Ulasan Buku",
  "moderation.comment.delete": "Penghapusan Komentar Paragraf",
  "moderation.post.unpublish": "Penurunan Postingan Feed",
  "moderation.quote.unpublish": "Penurunan Kutipan Feed",
  "moderation.session.unpublish": "Penurunan Sesi Baca Feed",
  // Keamanan DRM
  "drm.reader.manual_freeze": "Pembekuan E-Reader Manual",
  "drm.appeal.approve": "Banding DRM Disetujui",
  "drm.appeal.reject": "Banding DRM Ditolak",
  "drm.suspension.review": "Peninjauan Suspensi DRM",
  "drm.forensic.export": "Ekspor Bukti Forensik DRM",
  // Tim Internal & Audit
  "team.roles.update": "Perubahan Peran Staf Internal",
  "audit.logs.export": "Ekspor CSV Log Audit",
};

const AUDIT_TARGET_LABELS: Record<string, string> = {
  user: "Pengguna / Staf",
  book: "Buku Katalog",
  publisher: "Penerbit Mitra",
  publisher_member: "Anggota Penerbit",
  author_application: "Penulis Resmi",
  community_calendar: "Komunitas Literasi",
  community_member: "Pengurus Komunitas",
  economic_config: "Tarif Ekonomi",
  affiliate_campaign: "Kampanye Afiliasi",
  membership_order: "Order Nakama",
  book_purchase: "Pembelian Buku Satuan",
  royalty_settlement: "Penyelesaian Royalti",
  escrow: "Escrow Saldo",
  wallet_account: "Dompet Mitra",
  payout_bank_account: "Rekening Bank Mitra",
  payout_disbursement: "Pencairan Dana (WD)",
  claim_batch: "Batch Kode Klaim",
  community_event: "Agenda Acara",
  event_report: "Laporan Acara",
  reading_spot: "Sudut Baca",
  reading_spot_report: "Laporan Lokasi",
  reading_spot_review: "Ulasan Sudut Baca",
  creator_content_report: "Laporan Konten",
  book_review: "Ulasan Buku",
  paragraph_comment: "Komentar Paragraf",
  creator_post: "Postingan Feed",
  book_highlight: "Kutipan Feed",
  reading_session: "Sesi Baca Feed",
  drm_suspension: "Suspensi DRM",
  drm_watermark: "Watermark DRM",
  audit_log: "Log Audit",
};

export const AUDIT_CATEGORY_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
  superAdminOnly?: boolean;
}> = [
  { value: "", label: "Semua Kategori Aksi" },
  { value: "users", label: "Pengguna & Keamanan Akun" },
  { value: "catalog", label: "Katalog Buku & Buletin" },
  { value: "partners", label: "Mitra Ekosistem" },
  { value: "economics", label: "Ekonomi & Afiliasi" },
  { value: "finance", label: "Transaksi, Escrow & WD" },
  { value: "events", label: "Agenda & Laporan Acara" },
  { value: "spots", label: "Sudut Baca" },
  { value: "moderation", label: "Moderasi Konten" },
  { value: "drm", label: "Keamanan DRM" },
  { value: "team", label: "Tim Internal", superAdminOnly: true },
  { value: "audit", label: "Ekspor Log Audit" },
];

export const AUDIT_TARGET_TYPE_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
}> = [
  { value: "", label: "Semua Target" },
  { value: "user", label: "Pengguna / Staf" },
  { value: "book", label: "Buku Katalog" },
  { value: "publisher", label: "Penerbit Mitra" },
  { value: "author_application", label: "Penulis Resmi" },
  { value: "community_calendar", label: "Komunitas Literasi" },
  { value: "economic_config", label: "Tarif Ekonomi" },
  { value: "affiliate_campaign", label: "Kampanye Afiliasi" },
  { value: "membership_order", label: "Order Nakama" },
  { value: "book_purchase", label: "Pembelian Buku Satuan" },
  { value: "royalty_settlement", label: "Penyelesaian Royalti" },
  { value: "escrow", label: "Escrow Saldo" },
  { value: "payout_bank_account", label: "Rekening Bank Mitra" },
  { value: "payout_disbursement", label: "Pencairan Dana (WD)" },
  { value: "claim_batch", label: "Batch Kode Klaim" },
  { value: "community_event", label: "Agenda Acara" },
  { value: "event_report", label: "Laporan Acara" },
  { value: "reading_spot", label: "Sudut Baca" },
  { value: "reading_spot_report", label: "Laporan Lokasi" },
  { value: "reading_spot_review", label: "Ulasan Sudut Baca" },
  { value: "creator_content_report", label: "Laporan Konten" },
  { value: "book_review", label: "Ulasan Buku" },
  { value: "paragraph_comment", label: "Komentar Paragraf" },
  { value: "creator_post", label: "Postingan Feed" },
  { value: "book_highlight", label: "Kutipan Feed" },
  { value: "reading_session", label: "Sesi Baca Feed" },
  { value: "drm_suspension", label: "Suspensi DRM" },
  { value: "drm_watermark", label: "Watermark DRM" },
  { value: "audit_log", label: "Log Audit" },
];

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

export function formatAuditTargetLabel(targetType: string): string {
  return AUDIT_TARGET_LABELS[targetType] ?? targetType;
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
