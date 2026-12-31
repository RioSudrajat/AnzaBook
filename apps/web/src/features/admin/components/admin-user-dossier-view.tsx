import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Gift,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  Mail,
  MailCheck,
  Quote,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Star,
  UserX,
  Wallet,
  X,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  formatStaffRolesSummary,
  hasStaffAccess,
  isSuperAdminRole,
  roleHasPermission,
} from "@starter/shared/permissions";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { VerifiedBadge } from "@/components/profile/verified-badge";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { ApiError } from "@/lib/api/client";
import {
  formatAuditActionLabel,
  formatAuthProviderLabel,
  formatAuthorStatusLabel,
  formatAxisShortDate,
  formatDrmEventTypeLabel,
  formatDrmRiskLabel,
  formatDrmSuspensionStatusLabel,
  formatIdDateTime,
  formatMembershipPlanLabel,
  formatPartnerRoleLabel,
  formatPaymentStatusLabel,
  formatShortIdDate,
  parseUserAgentSummary,
  safeExternalHref,
} from "../admin-user-formatters";
import {
  useAdminUserDossier,
  useBanAdminUser,
  useChangeAdminUserEmail,
  useMutateAdminUserNakama,
  useRevokeAdminUserSessions,
  useSendAdminUserPasswordReset,
  useUnbanAdminUser,
  useVerifyAdminUserEmail,
} from "../hooks";

export type DossierSubTab =
  "profile" | "orders" | "reading" | "sessions" | "security";

type ModalMode =
  | null
  | "verify_email"
  | "change_email"
  | "send_password_reset"
  | "nakama"
  | "ban"
  | "unban"
  | "revoke_session"
  | "revoke_all_sessions";

const SUB_TABS: ReadonlyArray<{ id: DossierSubTab; label: string }> = [
  { id: "profile", label: "Profil & Peran" },
  { id: "orders", label: "Langganan & Order" },
  { id: "reading", label: "Aktivitas Baca & Rak" },
  { id: "sessions", label: "Sesi Perangkat" },
  { id: "security", label: "Keamanan & Audit" },
];

const READING_CHART_CONFIG = {
  validMinutes: {
    label: "Menit Valid Royalti",
    color: "var(--admin-chart-ink)",
  },
  invalidMinutes: {
    label: "Menit Non-Valid",
    color: "var(--admin-chart-sand)",
  },
} satisfies ChartConfig;

function formatIdr(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} dtk`;
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} mnt`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hours} jam ${rem} mnt` : `${hours} jam`;
}

function getErrorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Terjadi kesalahan saat memproses permintaan.";
}

function remainingDaysFromIso(iso: string | null): number {
  if (!iso) return 0;
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return 0;
  return Math.ceil(diff / (24 * 60 * 60 * 1000));
}

function generateRequestUuid(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function RedactedPermissionNotice({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 flex items-start gap-3">
      <div className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] text-muted-foreground">
        <Lock className="size-4" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        <p className="text-xs text-muted-foreground leading-relaxed">
          {description}
        </p>
      </div>
    </div>
  );
}

type AdminUserDossierViewProps = {
  userId: string;
  activeSubTab: DossierSubTab;
  currentUserId: string;
  currentUserRole: string | null | undefined;
};

export function AdminUserDossierView({
  userId,
  activeSubTab,
  currentUserId,
  currentUserRole,
}: AdminUserDossierViewProps) {
  const navigate = useNavigate();
  const isActorSuperAdmin = isSuperAdminRole(currentUserRole);
  const canVerifyEmail = roleHasPermission(currentUserRole, {
    users: ["verify-email"],
  });
  const canChangeEmail = roleHasPermission(currentUserRole, {
    users: ["change-email"],
  });
  const canSendPasswordReset = roleHasPermission(currentUserRole, {
    users: ["send-password-reset"],
  });
  const canGrantMembership = roleHasPermission(currentUserRole, {
    users: ["grant-membership"],
  });
  const canBan = roleHasPermission(currentUserRole, { users: ["ban"] });
  const canRevokeSession = roleHasPermission(currentUserRole, {
    users: ["revoke-session"],
  });

  const dossierQuery = useAdminUserDossier(userId);

  const verifyEmailMutation = useVerifyAdminUserEmail();
  const changeEmailMutation = useChangeAdminUserEmail();
  const sendResetMutation = useSendAdminUserPasswordReset();
  const nakamaMutation = useMutateAdminUserNakama();
  const banMutation = useBanAdminUser();
  const unbanMutation = useUnbanAdminUser();
  const revokeSessionsMutation = useRevokeAdminUserSessions();

  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [targetSessionId, setTargetSessionId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [verifyNewEmail, setVerifyNewEmail] = useState(true);
  const [revokeSessionsOnEmailChange, setRevokeSessionsOnEmailChange] =
    useState(true);
  const [nakamaAction, setNakamaAction] = useState<"grant_extend" | "revoke">(
    "grant_extend",
  );
  const [nakamaDays, setNakamaDays] = useState("30");
  const [nakamaRequestId, setNakamaRequestId] = useState("");
  const [banDays, setBanDays] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyStatusText, setCopyStatusText] = useState("");
  const copyTimerRef = useRef<number | null>(null);
  const copyAnnounceCountRef = useRef(0);

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (modalMode) {
      if (!dialog.open) dialog.showModal();
      requestAnimationFrame(() => {
        cancelBtnRef.current?.focus();
      });
    } else if (dialog.open) {
      dialog.close();
    }
  }, [modalMode]);

  const handleSubTabChange = (next: DossierSubTab) => {
    void navigate({
      to: "/admin/users/$userId",
      params: { userId },
      search: next === "profile" ? {} : { subtab: next },
      replace: true,
      resetScroll: false,
    });
  };

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    const len = SUB_TABS.length;
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % len;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + len) % len;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = len - 1;

    if (nextIdx === null) return;
    e.preventDefault();
    const targetTab = SUB_TABS[nextIdx];
    const targetBtn = tabRefs.current[nextIdx];
    if (targetTab) handleSubTabChange(targetTab.id);
    targetBtn?.focus();
    targetBtn?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  const openModal = (
    mode: Exclude<ModalMode, null>,
    options?: { sessionId?: string },
  ) => {
    setActionError(null);
    setReason("");
    setBanDays("");
    setTargetSessionId(options?.sessionId ?? null);
    if (mode === "nakama") {
      setNakamaAction("grant_extend");
      setNakamaDays("30");
      setNakamaRequestId(generateRequestUuid());
    } else if (mode === "change_email") {
      setNewEmail(dossierQuery.data?.profile.email ?? "");
      setVerifyNewEmail(true);
      setRevokeSessionsOnEmailChange(true);
    }
    setModalMode(mode);
  };

  const closeModal = () => {
    setModalMode(null);
    setTargetSessionId(null);
    setActionError(null);
  };

  const handleCopyText = async (id: string, label = "ID") => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyAnnounceCountRef.current += 1;
    const suffix = copyAnnounceCountRef.current % 2 === 0 ? "\u00A0" : "";
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      setCopyStatusText(`${label} disalin.${suffix}`);
    } catch {
      setCopiedId(null);
      setCopyStatusText(`Gagal menyalin ${label}.${suffix}`);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedId(null);
      setCopyStatusText("");
      copyTimerRef.current = null;
    }, 1800);
  };

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);

    const trimmedReason = reason.trim();
    if (trimmedReason.length < 5) {
      setActionError("Alasan tindakan wajib diisi minimal 5 karakter.");
      return;
    }

    try {
      if (modalMode === "verify_email") {
        const res = await verifyEmailMutation.mutateAsync({
          userId,
          input: { reason: trimmedReason },
        });
        setFeedbackMessage(
          res.alreadyVerified
            ? "Email akun ini sudah berstatus terverifikasi."
            : "Email pengguna berhasil diverifikasi secara manual.",
        );
      } else if (modalMode === "change_email") {
        const trimmedEmail = newEmail.trim().toLowerCase();
        if (!trimmedEmail || !trimmedEmail.includes("@")) {
          setActionError("Masukkan alamat email baru yang valid.");
          return;
        }
        const res = await changeEmailMutation.mutateAsync({
          userId,
          input: {
            newEmail: trimmedEmail,
            verifyEmail: verifyNewEmail,
            revokeSessions: revokeSessionsOnEmailChange,
            reason: trimmedReason,
          },
        });
        setFeedbackMessage(
          `Alamat email diperbarui menjadi ${res.email}${
            res.revokedSessions > 0
              ? ` dan ${res.revokedSessions} sesi aktif dicabut.`
              : "."
          }`,
        );
      } else if (modalMode === "send_password_reset") {
        const res = await sendResetMutation.mutateAsync({
          userId,
          input: { reason: trimmedReason },
        });
        setFeedbackMessage(
          res.deliveryMode === "email"
            ? `Tautan atur ulang kata sandi telah dikirim ke ${res.email}.`
            : `Tautan atur ulang kata sandi untuk ${res.email} dicatat pada log pengembangan (tanpa provider email produksi).`,
        );
      } else if (modalMode === "nakama") {
        const parsedDays = Number.parseInt(nakamaDays, 10);
        if (
          nakamaAction === "grant_extend" &&
          (!Number.isFinite(parsedDays) || parsedDays < 1 || parsedDays > 730)
        ) {
          setActionError("Jumlah hari harus antara 1 sampai 730 hari.");
          return;
        }
        const res = await nakamaMutation.mutateAsync({
          userId,
          input:
            nakamaAction === "grant_extend"
              ? {
                  action: "grant_extend",
                  days: parsedDays,
                  requestId: nakamaRequestId || undefined,
                  reason: trimmedReason,
                }
              : { action: "revoke", reason: trimmedReason },
        });
        setFeedbackMessage(
          nakamaAction === "grant_extend"
            ? `Keanggotaan Nakama komplementer diperpanjang ${parsedDays} hari.`
            : res.paidExpiresAt
              ? `Hari komplementer dicabut. Langganan berbayar pelanggan tetap aman hingga ${formatShortIdDate(res.paidExpiresAt)}.`
              : "Akses Nakama komplementer pengguna telah dicabut.",
        );
      } else if (modalMode === "ban") {
        const parsedBanDays = banDays.trim()
          ? Number.parseInt(banDays, 10)
          : null;
        if (
          parsedBanDays !== null &&
          (!Number.isFinite(parsedBanDays) ||
            parsedBanDays < 1 ||
            parsedBanDays > 3650)
        ) {
          setActionError("Durasi pembatasan harus antara 1 sampai 3650 hari.");
          return;
        }
        await banMutation.mutateAsync({
          userId,
          input: {
            reason: trimmedReason,
            expiresInDays: parsedBanDays,
          },
        });
        setFeedbackMessage(
          "Akun pengguna dibatasi dan seluruh sesi aktif langsung dicabut.",
        );
      } else if (modalMode === "unban") {
        const res = await unbanMutation.mutateAsync({
          userId,
          input: { reason: trimmedReason },
        });
        setFeedbackMessage(
          res.alreadyUnbanned
            ? "Akun ini memang tidak sedang dalam status pembatasan."
            : "Pembatasan akun pengguna berhasil dicabut.",
        );
      } else if (modalMode === "revoke_session" && targetSessionId) {
        await revokeSessionsMutation.mutateAsync({
          userId,
          sessionId: targetSessionId,
          input: { reason: trimmedReason },
        });
        setFeedbackMessage("Sesi perangkat terpilih berhasil dicabut.");
      } else if (modalMode === "revoke_all_sessions") {
        const res = await revokeSessionsMutation.mutateAsync({
          userId,
          input: { reason: trimmedReason },
        });
        setFeedbackMessage(
          `${res.revokedCount} sesi perangkat aktif berhasil dicabut.`,
        );
      }
      closeModal();
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  };

  if (dossierQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-5 w-44 animate-pulse motion-reduce:animate-none rounded bg-muted" />
        <div className="h-40 animate-pulse motion-reduce:animate-none rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]" />
        <div className="h-64 animate-pulse motion-reduce:animate-none rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]" />
      </div>
    );
  }

  if (dossierQuery.isError || !dossierQuery.data) {
    const isNotFound =
      dossierQuery.error instanceof ApiError &&
      dossierQuery.error.status === 404;
    return (
      <div className="space-y-4">
        <Link
          to="/admin/users"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Kembali ke Direktori Pengguna
        </Link>
        <div className="rounded-2xl border border-[var(--color-rule)] border-l-[3px] border-l-[var(--admin-chart-danger)] bg-[var(--color-paper-2)] p-6 text-sm text-foreground space-y-3">
          <p className="font-semibold">
            {isNotFound
              ? "Pengguna tidak ditemukan."
              : "Gagal memuat profil pengguna dari server."}
          </p>
          {!isNotFound && (
            <button
              type="button"
              onClick={() => void dossierQuery.refetch()}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Coba Lagi
            </button>
          )}
        </div>
      </div>
    );
  }

  const {
    access,
    profile,
    orders,
    reading,
    sessions,
    totalActiveSessions,
    security,
  } = dossierQuery.data;

  const isSelf = profile.id === currentUserId;
  const isTargetSuperAdmin = isSuperAdminRole(profile.role);
  const isTargetStaff = hasStaffAccess(profile.role);
  const canModerateTarget =
    !isSelf && !isTargetSuperAdmin && (!isTargetStaff || isActorSuperAdmin);
  const canModerateTargetSessions =
    isSelf || (!isTargetSuperAdmin && (!isTargetStaff || isActorSuperAdmin));

  const canBanTarget = canBan && canModerateTarget;
  const canVerifyTarget =
    canVerifyEmail &&
    !profile.emailVerified &&
    (canModerateTarget || (isSelf && isActorSuperAdmin));
  const canChangeTargetEmail = canChangeEmail && !isSelf && !isTargetSuperAdmin;
  const canResetTargetPassword =
    canSendPasswordReset &&
    (canModerateTarget || (isSelf && isActorSuperAdmin));

  const hasAnyHeaderAction =
    canVerifyTarget ||
    canChangeTargetEmail ||
    canResetTargetPassword ||
    canGrantMembership ||
    canBan;

  const isSubmitting =
    verifyEmailMutation.isPending ||
    changeEmailMutation.isPending ||
    sendResetMutation.isPending ||
    nakamaMutation.isPending ||
    banMutation.isPending ||
    unbanMutation.isPending ||
    revokeSessionsMutation.isPending;

  const nakamaRemainingDays = profile.isNakamaActive
    ? remainingDaysFromIso(profile.nakamaExpiresAt)
    : 0;
  const paidRemainingDays = remainingDaysFromIso(profile.paidNakamaExpiresAt);

  const validSessionPercent =
    reading.totalSessionCount > 0
      ? Math.round(
          (reading.validRoyaltySessionCount / reading.totalSessionCount) * 100,
        )
      : 0;

  const shelfTotal = Math.max(
    1,
    reading.shelfBreakdown.wantToRead +
      reading.shelfBreakdown.reading +
      reading.shelfBreakdown.finished,
  );

  const socialEntries = [
    {
      label: "Instagram",
      href: safeExternalHref(profile.socialLinks?.instagram, "instagram"),
      raw: profile.socialLinks?.instagram,
    },
    {
      label: "X / Twitter",
      href: safeExternalHref(profile.socialLinks?.twitter, "twitter"),
      raw: profile.socialLinks?.twitter,
    },
    {
      label: "Situs Web",
      href: safeExternalHref(profile.socialLinks?.website, "website"),
      raw: profile.socialLinks?.website,
    },
    {
      label: "Goodreads",
      href: safeExternalHref(profile.socialLinks?.goodreads, "goodreads"),
      raw: profile.socialLinks?.goodreads,
    },
    {
      label: "LinkedIn",
      href: safeExternalHref(profile.socialLinks?.linkedin, "linkedin"),
      raw: profile.socialLinks?.linkedin,
    },
  ].filter((item): item is { label: string; href: string; raw: string } =>
    Boolean(item.href && item.raw),
  );

  const modalTitle =
    modalMode === "verify_email"
      ? "Verifikasi Email Manual"
      : modalMode === "change_email"
        ? "Ganti Alamat Email Manual"
        : modalMode === "send_password_reset"
          ? "Kirim Tautan Reset Sandi"
          : modalMode === "nakama"
            ? "Atur Keanggotaan Nakama"
            : modalMode === "ban"
              ? "Batasi Akun Pengguna"
              : modalMode === "unban"
                ? "Cabut Pembatasan Akun"
                : modalMode === "revoke_session"
                  ? "Cabut Sesi Perangkat"
                  : modalMode === "revoke_all_sessions"
                    ? "Paksa Keluar Semua Perangkat"
                    : "";

  const isDestructiveModal =
    modalMode === "ban" ||
    modalMode === "revoke_session" ||
    modalMode === "revoke_all_sessions" ||
    (modalMode === "nakama" && nakamaAction === "revoke");

  const securityAlertsCount =
    (access.canViewDrm ? security.recentDrmEventsTotal : 0) +
    (access.canViewAudit ? security.auditLogsTotal : 0);

  return (
    <div className="space-y-5">
      {/* Live region for copy-button confirmations (MWG copy-button: sibling outside button) */}
      <span role="status" className="sr-only">
        {copyStatusText}
      </span>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/admin/users"
          className="inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring rounded-lg px-1"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          Kembali ke Direktori Pengguna
        </Link>

        {profile.username && (
          <Link
            to="/u/$username"
            params={{ username: profile.username }}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 text-xs font-semibold text-foreground hover:bg-[var(--color-paper-3)] focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span>Lihat Profil Publik</span>
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>

      {feedbackMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-[var(--color-rule)] border-l-[3px] border-l-foreground bg-[var(--color-paper-2)] px-4 py-2 text-sm text-foreground"
        >
          <span>{feedbackMessage}</span>
          <button
            type="button"
            onClick={() => setFeedbackMessage(null)}
            aria-label="Tutup pemberitahuan"
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg hover:bg-[var(--color-paper-3)] cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {actionError && !modalMode && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-[var(--color-rule)] border-l-[3px] border-l-[var(--admin-chart-danger)] bg-[var(--color-paper-2)] px-4 py-2 text-sm text-foreground"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Tutup peringatan"
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg hover:bg-[var(--color-paper-3)] cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Unified Identity Header + Executive KPI Strip */}
      <section className="overflow-hidden rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
        <div className="p-5 sm:p-6 flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex items-start gap-4 min-w-0">
            <EntityAvatar
              src={profile.image}
              name={profile.name}
              size="xl"
              shape="circle"
            />
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-serif text-2xl font-bold tracking-tight text-foreground truncate">
                  {profile.name}
                </h1>
                {profile.authorStatus === "verified" && (
                  <VerifiedBadge entityType="author" size="sm" />
                )}
                {profile.banned && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--admin-chart-danger)] px-2 py-0.5 text-[11px] font-semibold text-white">
                    <UserX className="size-3" aria-hidden="true" />
                    Akun Dibatasi
                  </span>
                )}
                {profile.isDrmSuspended && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--admin-chart-tangerine)] px-2 py-0.5 text-[11px] font-semibold text-[#151311]">
                    <ShieldAlert className="size-3" aria-hidden="true" />
                    Beku DRM
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-muted-foreground">
                {profile.username && (
                  <span className="font-semibold text-foreground">
                    @{profile.username}
                  </span>
                )}
                {profile.username && (
                  <span aria-hidden="true" className="text-[var(--color-rule)]">
                    ·
                  </span>
                )}
                <span className="break-all">{profile.email}</span>
                <span aria-hidden="true" className="text-[var(--color-rule)]">
                  ·
                </span>
                {profile.emailVerified ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-foreground">
                    <MailCheck className="size-3.5" aria-hidden="true" />
                    Terverifikasi
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-md border border-[var(--color-rule)] bg-[var(--color-paper-3)] px-1.5 py-0.5 text-[11px] font-medium text-foreground">
                    Belum Verifikasi
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {profile.isNakamaActive ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--admin-chart-tangerine)] px-2.5 py-0.5 text-[11px] font-semibold text-[#151311]">
                    <Crown className="size-3" aria-hidden="true" />
                    Nakama s.d. {formatShortIdDate(profile.nakamaExpiresAt)}
                    {profile.complimentaryDaysBalance > 0 && (
                      <span className="tabular-nums opacity-85">
                        (+{profile.complimentaryDaysBalance}h komp.)
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                    Akun Reguler
                  </span>
                )}

                {hasStaffAccess(profile.role) && (
                  <span className="inline-flex items-center rounded-md bg-foreground px-2.5 py-0.5 text-[11px] font-semibold text-background">
                    {formatStaffRolesSummary(profile.role)}
                  </span>
                )}

                {profile.authorStatus === "verified" && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--admin-badge-verified)] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                    Penulis Resmi
                  </span>
                )}

                {profile.authProviders.length > 0 ? (
                  profile.authProviders.map((prov) => (
                    <span
                      key={prov}
                      className="inline-flex items-center rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 text-[11px] text-muted-foreground"
                    >
                      {formatAuthProviderLabel(prov)}
                    </span>
                  ))
                ) : (
                  <span className="inline-flex items-center rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 text-[11px] text-muted-foreground">
                    Email OTP
                  </span>
                )}
              </div>
            </div>
          </div>

          {hasAnyHeaderAction && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {canVerifyTarget && (
                <button
                  type="button"
                  onClick={() => openModal("verify_email")}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-[var(--color-paper-3)] focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
                >
                  <MailCheck className="size-3.5" aria-hidden="true" />
                  Verifikasi Email
                </button>
              )}

              {canChangeTargetEmail && (
                <button
                  type="button"
                  onClick={() => openModal("change_email")}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-[var(--color-paper-3)] focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
                >
                  <Mail className="size-3.5" aria-hidden="true" />
                  Ganti Email
                </button>
              )}

              {canResetTargetPassword && (
                <button
                  type="button"
                  onClick={() => openModal("send_password_reset")}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-[var(--color-paper-3)] focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
                >
                  <KeyRound className="size-3.5" aria-hidden="true" />
                  Reset Sandi
                </button>
              )}

              {canGrantMembership && (
                <button
                  type="button"
                  onClick={() => openModal("nakama")}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-[var(--color-paper-3)] focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
                >
                  <Crown className="size-3.5" aria-hidden="true" />
                  Atur Nakama
                </button>
              )}

              {canBan &&
                (profile.banned ? (
                  <button
                    type="button"
                    disabled={!canBanTarget}
                    onClick={() => openModal("unban")}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-foreground px-3.5 text-xs font-semibold text-background hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <ShieldCheck className="size-3.5" aria-hidden="true" />
                    Cabut Pembatasan
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canBanTarget}
                    title={
                      isSelf
                        ? "Tidak dapat membatasi akun sendiri"
                        : isTargetSuperAdmin
                          ? "Akun Super Admin tidak dapat dibatasi"
                          : isTargetStaff && !isActorSuperAdmin
                            ? "Hanya Super Admin yang dapat membatasi akun staf internal"
                            : undefined
                    }
                    onClick={() => openModal("ban")}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--admin-chart-danger)] px-3.5 text-xs font-semibold text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <UserX className="size-3.5" aria-hidden="true" />
                    Batasi Akun
                  </button>
                ))}
            </div>
          )}
        </div>

        {profile.banned && (
          <div className="mx-5 sm:mx-6 mb-5 rounded-xl border border-[var(--color-rule)] border-l-[3px] border-l-[var(--admin-chart-danger)] bg-[var(--color-paper)] p-3.5 text-xs text-foreground space-y-1">
            <p className="font-semibold">Alasan pembatasan akun:</p>
            <p>{profile.banReason || "Tidak ada catatan."}</p>
            <p className="font-sans tabular-nums text-muted-foreground">
              {profile.banExpires
                ? `Berakhir pada: ${formatIdDateTime(profile.banExpires)} WIB`
                : "Pembatasan permanen"}
            </p>
          </div>
        )}

        {/* Unified 4-Column Display KPI Strip (Non-selectable) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px border-t border-[var(--color-rule)] bg-[var(--color-rule)]">
          <div className="bg-[var(--color-paper)] px-4 py-3.5 sm:px-5 space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Keanggotaan
            </p>
            <p className="font-sans text-lg font-bold tabular-nums tracking-tight text-foreground">
              {profile.isNakamaActive
                ? `${nakamaRemainingDays} hari`
                : "Reguler"}
            </p>
            <p className="text-[11px] text-muted-foreground truncate">
              {profile.isNakamaActive
                ? `Aktif s.d. ${formatShortIdDate(profile.nakamaExpiresAt)}`
                : "Tanpa paket Nakama"}
            </p>
          </div>

          <div className="bg-[var(--color-paper)] px-4 py-3.5 sm:px-5 space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Total Belanja (LTV)
            </p>
            <p className="font-sans text-lg font-bold tabular-nums tracking-tight text-foreground">
              {access.canViewOrders ? formatIdr(orders.ltvNetIdr) : "Terbatas"}
            </p>
            <p className="text-[11px] text-muted-foreground truncate">
              {access.canViewOrders
                ? `${orders.paidOrderCount.toLocaleString("id-ID")} order lunas`
                : "Butuh izin keuangan"}
            </p>
          </div>

          <div className="bg-[var(--color-paper)] px-4 py-3.5 sm:px-5 space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Aktivitas Baca
            </p>
            <p className="font-sans text-lg font-bold tabular-nums tracking-tight text-foreground">
              {reading.totalSessionCount.toLocaleString("id-ID")} sesi
            </p>
            <p className="text-[11px] text-muted-foreground truncate">
              Valid {validSessionPercent}% · {reading.shelfCount} buku di rak
            </p>
          </div>

          <div className="bg-[var(--color-paper)] px-4 py-3.5 sm:px-5 space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Sesi &amp; Keamanan
            </p>
            <p className="font-sans text-lg font-bold tabular-nums tracking-tight text-foreground">
              {access.canViewSessions
                ? `${totalActiveSessions} sesi aktif`
                : "Terbatas"}
            </p>
            <p className="text-[11px] text-muted-foreground truncate">
              {access.canViewDrm
                ? `${security.recentDrmEventsTotal} insiden DRM`
                : "Akses DRM terbatas"}
              {access.canViewAudit ? ` · ${security.auditLogsTotal} audit` : ""}
            </p>
          </div>
        </div>
      </section>

      {/* 5 Sub-Tabs Dossier (MWG Tabs with Anchor-Positioned Underline + Fallback) */}
      <div className="border-b border-[var(--color-rule)]">
        <div
          role="tablist"
          aria-label="Bagian detail pengguna"
          className="admin-tablist items-center gap-1"
        >
          {SUB_TABS.map((tab, idx) => {
            const active = activeSubTab === tab.id;
            const badgeCount =
              tab.id === "orders" && access.canViewOrders
                ? orders.paidOrderCount
                : tab.id === "sessions" && access.canViewSessions
                  ? totalActiveSessions
                  : tab.id === "security"
                    ? securityAlertsCount
                    : 0;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={`dossier-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onClick={() => handleSubTabChange(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap px-4 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring cursor-pointer ${
                  active
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span>{tab.label}</span>
                {badgeCount > 0 && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-sans text-[11px] font-semibold tabular-nums ${
                      active
                        ? "bg-foreground text-background"
                        : "bg-[var(--color-paper-3)] text-muted-foreground"
                    }`}
                  >
                    {badgeCount.toLocaleString("id-ID")}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sub-Tab 1: Profil & Peran */}
      {activeSubTab === "profile" && (
        <div
          id="dossier-panel-profile"
          role="tabpanel"
          aria-labelledby="dossier-tab-profile"
          className="grid gap-4 lg:grid-cols-2"
        >
          <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-4">
            <h2 className="font-serif text-base font-bold text-foreground">
              Informasi Profil &amp; Metode Masuk
            </h2>
            <dl className="divide-y divide-[var(--color-rule)] text-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3">
                <dt className="text-xs font-medium text-muted-foreground shrink-0">
                  ID Pengguna
                </dt>
                <dd className="flex items-center gap-1.5 min-w-0 max-w-full">
                  <code className="rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 py-1 font-mono text-[11.5px] text-foreground truncate max-w-[260px] sm:max-w-[320px]">
                    {profile.id}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(profile.id, "ID Pengguna")
                    }
                    aria-label="Salin ID pengguna"
                    title={
                      copiedId === profile.id ? "Tersalin" : "Salin ID pengguna"
                    }
                    className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] text-muted-foreground hover:bg-[var(--color-paper-3)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
                  >
                    {copiedId === profile.id ? (
                      <Check
                        className="size-3.5 text-foreground"
                        aria-hidden="true"
                      />
                    ) : (
                      <Copy className="size-3.5" aria-hidden="true" />
                    )}
                  </button>
                </dd>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  Bergabung
                </dt>
                <dd className="font-sans text-xs font-medium text-foreground tabular-nums">
                  {formatIdDateTime(profile.createdAt)} WIB
                </dd>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  Status Penulis
                </dt>
                <dd className="text-xs font-semibold text-foreground">
                  {formatAuthorStatusLabel(profile.authorStatus)}
                </dd>
              </div>

              {profile.locationCity && (
                <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <dt className="text-xs font-medium text-muted-foreground">
                    Domisili Tercatat
                  </dt>
                  <dd className="text-xs font-medium text-foreground">
                    {profile.locationCity}
                  </dd>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3">
                <dt className="text-xs font-medium text-muted-foreground shrink-0">
                  Metode Autentikasi
                </dt>
                <dd className="flex flex-wrap sm:justify-end gap-1.5 text-[11px]">
                  {profile.hasPasswordAccount && (
                    <span className="rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 font-medium text-foreground">
                      Email + Kata Sandi
                    </span>
                  )}
                  {profile.authProviders
                    .filter((p) => p !== "credential")
                    .map((p) => (
                      <span
                        key={p}
                        className="rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 font-medium text-foreground"
                      >
                        {formatAuthProviderLabel(p)}
                      </span>
                    ))}
                  <span className="rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 text-muted-foreground">
                    Email OTP
                  </span>
                </dd>
              </div>

              <div className="pt-3 space-y-1.5">
                <dt className="text-xs font-medium text-muted-foreground">
                  Bio
                </dt>
                <dd className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 py-2.5 text-xs leading-relaxed text-foreground whitespace-pre-line">
                  {profile.bio || "Belum mengisi bio."}
                </dd>
              </div>

              {socialEntries.length > 0 && (
                <div className="pt-3 space-y-2">
                  <dt className="text-xs font-medium text-muted-foreground">
                    Tautan Sosial
                  </dt>
                  <dd className="flex flex-wrap gap-2">
                    {socialEntries.map((item) => (
                      <a
                        key={item.label}
                        href={item.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium text-foreground hover:bg-[var(--color-paper-3)]"
                      >
                        <span>{item.label}</span>
                        <ExternalLink
                          className="size-3 text-muted-foreground"
                          aria-hidden="true"
                        />
                      </a>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-5">
            <h2 className="font-serif text-base font-bold text-foreground">
              Keterlibatan Mitra Ekosistem
            </h2>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <p className="font-semibold text-foreground">
                  Penerbit yang Dikelola
                </p>
                <span className="rounded-md bg-[var(--color-paper-3)] px-1.5 py-0.5 font-sans text-[11px] font-semibold tabular-nums text-foreground">
                  {profile.managedPublishers.length}
                </span>
              </div>
              {profile.managedPublishers.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 py-3 text-xs text-muted-foreground">
                  Tidak terhubung ke penerbit mana pun.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--color-rule)] rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5">
                  {profile.managedPublishers.map((pub) => (
                    <li
                      key={pub.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <Link
                        to="/p/$slug"
                        params={{ slug: pub.slug }}
                        className="inline-flex min-h-9 items-center gap-1.5 font-semibold text-foreground hover:underline"
                      >
                        <span>{pub.name}</span>
                        <ExternalLink
                          className="size-3 text-muted-foreground"
                          aria-hidden="true"
                        />
                      </Link>
                      <span className="rounded-md bg-[var(--color-paper-3)] px-2 py-0.5 text-[11px] font-medium text-foreground">
                        {formatPartnerRoleLabel(pub.role)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <p className="font-semibold text-foreground">
                  Komunitas yang Dikelola
                </p>
                <span className="rounded-md bg-[var(--color-paper-3)] px-1.5 py-0.5 font-sans text-[11px] font-semibold tabular-nums text-foreground">
                  {profile.managedCommunities.length}
                </span>
              </div>
              {profile.managedCommunities.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 py-3 text-xs text-muted-foreground">
                  Tidak terhubung sebagai pengurus komunitas literasi mana pun.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--color-rule)] rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5">
                  {profile.managedCommunities.map((com) => (
                    <li
                      key={com.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <Link
                        to="/c/$slug"
                        params={{ slug: com.slug }}
                        className="inline-flex min-h-9 items-center gap-1.5 font-semibold text-foreground hover:underline"
                      >
                        <span>{com.name}</span>
                        <ExternalLink
                          className="size-3 text-muted-foreground"
                          aria-hidden="true"
                        />
                      </Link>
                      <span className="rounded-md bg-[var(--color-paper-3)] px-2 py-0.5 text-[11px] font-medium text-foreground">
                        {formatPartnerRoleLabel(com.role)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Sub-Tab 2: Langganan & Order */}
      {activeSubTab === "orders" && (
        <div
          id="dossier-panel-orders"
          role="tabpanel"
          aria-labelledby="dossier-tab-orders"
          className="space-y-4"
        >
          {!access.canViewOrders ? (
            <RedactedPermissionNotice
              title="Data Keuangan & Riwayat Transaksi Terbatas"
              description="Peran akun staf Anda tidak memiliki izin finance:read-orders untuk melihat rincian nominal pembelian dan riwayat pesanan pelanggan."
            />
          ) : (
            <>
              {/* Strip 3 Kartu Nilai Pelanggan (Unified Hairline Strip) */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-px overflow-hidden rounded-2xl border border-[var(--color-rule)] bg-[var(--color-rule)]">
                <div className="bg-[var(--color-paper-2)] p-4 space-y-1">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Status &amp; Sisa Masa Aktif Nakama</span>
                    <Crown
                      className="size-4 text-[var(--color-accent-text)]"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="font-sans text-xl font-bold tabular-nums tracking-tight text-foreground">
                    {profile.isNakamaActive
                      ? `${nakamaRemainingDays} hari tersisa`
                      : "Tidak Aktif"}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {profile.paidNakamaExpiresAt
                      ? `Berbayar s.d. ${formatShortIdDate(profile.paidNakamaExpiresAt)} (${paidRemainingDays}h)`
                      : "Tanpa paket berbayar aktif"}
                    {profile.complimentaryDaysBalance > 0
                      ? ` · +${profile.complimentaryDaysBalance}h komplementer`
                      : ""}
                  </p>
                </div>

                <div className="bg-[var(--color-paper-2)] p-4 space-y-1">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Akumulasi Belanja Bersih (LTV)</span>
                    <Wallet
                      className="size-4 text-foreground"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="font-sans text-xl font-bold tabular-nums tracking-tight text-foreground">
                    {formatIdr(orders.ltvNetIdr)}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {orders.paidOrderCount.toLocaleString("id-ID")} transaksi
                    lunas
                  </p>
                </div>

                <div className="bg-[var(--color-paper-2)] p-4 space-y-1">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Aktivitas Hadiah Nakama</span>
                    <Gift
                      className="size-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="font-sans text-xl font-bold tabular-nums tracking-tight text-foreground">
                    {orders.giftsSentCount} dikirim ·{" "}
                    {orders.giftsReceivedCount} diterima
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Hadiah paket Nakama antar pengguna
                  </p>
                </div>
              </div>

              {/* Tabel Order Langganan Nakama */}
              <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    Riwayat Order Langganan Nakama (
                    {orders.membershipOrdersTotal >
                    orders.membershipOrders.length
                      ? `Menampilkan ${orders.membershipOrders.length} dari ${orders.membershipOrdersTotal}`
                      : orders.membershipOrdersTotal}
                    )
                  </h3>
                  <Link
                    to="/admin/transactions"
                    className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-[var(--color-accent-text)] hover:underline"
                  >
                    <span>Kelola Refund di Transaksi</span>
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>

                {orders.membershipOrders.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Belum ada riwayat order keanggotaan.
                  </p>
                ) : (
                  <div
                    role="region"
                    aria-label="Tabel riwayat order langganan Nakama"
                    tabIndex={0}
                    className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <table className="w-full text-left text-xs border-collapse">
                      <caption className="sr-only">
                        Riwayat order langganan Nakama milik {profile.name}
                      </caption>
                      <thead className="border-b border-[var(--color-rule)] text-muted-foreground">
                        <tr>
                          <th scope="col" className="py-2.5 pr-3">
                            ID Order
                          </th>
                          <th scope="col" className="py-2.5 pr-3">
                            Paket &amp; Keterangan
                          </th>
                          <th scope="col" className="py-2.5 pr-3">
                            Status
                          </th>
                          <th scope="col" className="py-2.5 pr-3 text-right">
                            Nominal Bersih
                          </th>
                          <th scope="col" className="py-2.5 text-right">
                            Tanggal (WIB)
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-rule)]">
                        {orders.membershipOrders.map((ord) => (
                          <tr key={ord.id}>
                            <td className="py-2.5 pr-3 font-mono whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyText(ord.id, "ID Order")
                                }
                                aria-label={`Salin ID Order ${ord.id.slice(0, 8)}`}
                                title={`Salin ID Order ${ord.id}`}
                                className="inline-flex min-h-11 items-center gap-1.5 text-muted-foreground hover:text-foreground cursor-pointer"
                              >
                                <span>{ord.id.slice(0, 8)}</span>
                                {copiedId === ord.id ? (
                                  <Check
                                    className="size-3.5 text-foreground"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Copy className="size-3" aria-hidden="true" />
                                )}
                              </button>
                            </td>
                            <td className="py-2.5 pr-3 font-medium text-foreground">
                              <div>
                                {formatMembershipPlanLabel(
                                  ord.planName,
                                  ord.months,
                                )}
                              </div>
                              {ord.giftDirection === "sent" && (
                                <span className="mt-0.5 inline-flex items-center gap-1 rounded-md bg-[var(--admin-chart-charcoal)] px-1.5 py-0.5 text-[11px] font-medium text-[#faf7f0]">
                                  Hadiah untuk{" "}
                                  {ord.beneficiaryUsername
                                    ? `@${ord.beneficiaryUsername}`
                                    : (ord.beneficiaryName ?? "pengguna lain")}
                                </span>
                              )}
                              {ord.giftDirection === "received" && (
                                <span className="mt-0.5 inline-flex items-center gap-1 rounded-md bg-[var(--admin-chart-tangerine)] px-1.5 py-0.5 text-[11px] font-semibold text-[#151311]">
                                  Hadiah dari{" "}
                                  {ord.buyerUsername
                                    ? `@${ord.buyerUsername}`
                                    : (ord.buyerName ?? "pengguna lain")}
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 pr-3 whitespace-nowrap">
                              {formatPaymentStatusLabel(ord.status)}
                            </td>
                            <td className="py-2.5 pr-3 text-right font-mono tabular-nums whitespace-nowrap">
                              {formatIdr(ord.subtotalIdr ?? ord.priceIdr)}
                            </td>
                            <td className="py-2.5 text-right font-mono tabular-nums text-muted-foreground whitespace-nowrap">
                              {formatIdDateTime(ord.paidAt ?? ord.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Tabel Pembelian Buku Satuan */}
              <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
                <h3 className="text-sm font-semibold text-foreground">
                  Pembelian Buku Satuan (
                  {orders.bookPurchasesTotal > orders.bookPurchases.length
                    ? `Menampilkan ${orders.bookPurchases.length} dari ${orders.bookPurchasesTotal}`
                    : orders.bookPurchasesTotal}
                  )
                </h3>
                {orders.bookPurchases.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Belum ada pembelian buku satuan.
                  </p>
                ) : (
                  <div
                    role="region"
                    aria-label="Tabel pembelian buku satuan"
                    tabIndex={0}
                    className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <table className="w-full text-left text-xs border-collapse">
                      <caption className="sr-only">
                        Riwayat pembelian buku satuan milik {profile.name}
                      </caption>
                      <thead className="border-b border-[var(--color-rule)] text-muted-foreground">
                        <tr>
                          <th scope="col" className="py-2.5 pr-3">
                            Judul Buku
                          </th>
                          <th scope="col" className="py-2.5 pr-3">
                            Status
                          </th>
                          <th scope="col" className="py-2.5 pr-3 text-right">
                            Harga
                          </th>
                          <th scope="col" className="py-2.5 text-right">
                            Tanggal (WIB)
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-rule)]">
                        {orders.bookPurchases.map((bp) => (
                          <tr key={bp.id}>
                            <td className="py-2.5 pr-3 font-medium text-foreground">
                              <Link
                                to="/books/$slug"
                                params={{ slug: bp.bookSlug }}
                                className="inline-flex min-h-11 items-center hover:underline"
                              >
                                {bp.bookTitle}
                              </Link>
                            </td>
                            <td className="py-2.5 pr-3 whitespace-nowrap">
                              {formatPaymentStatusLabel(bp.status)}
                            </td>
                            <td className="py-2.5 pr-3 text-right font-mono tabular-nums whitespace-nowrap">
                              {formatIdr(bp.priceIdr)}
                            </td>
                            <td className="py-2.5 text-right font-mono tabular-nums text-muted-foreground whitespace-nowrap">
                              {formatIdDateTime(bp.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* Sub-Tab 3: Aktivitas Baca & Rak */}
      {activeSubTab === "reading" && (
        <div
          id="dossier-panel-reading"
          role="tabpanel"
          aria-labelledby="dossier-tab-reading"
          className="space-y-4"
        >
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-px overflow-hidden rounded-2xl border border-[var(--color-rule)] bg-[var(--color-rule)]">
            <div className="bg-[var(--color-paper-2)] p-4">
              <p className="text-xs text-muted-foreground">Buku di Rak</p>
              <p className="mt-1 font-sans text-2xl font-bold tabular-nums tracking-tight text-foreground">
                {reading.shelfCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                {reading.shelfBreakdown.reading} baca ·{" "}
                {reading.shelfBreakdown.finished} tamat
              </p>
            </div>
            <div className="bg-[var(--color-paper-2)] p-4">
              <p className="text-xs text-muted-foreground">Validitas Royalti</p>
              <p className="mt-1 font-sans text-2xl font-bold tabular-nums tracking-tight text-foreground">
                {validSessionPercent}%
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                {reading.validRoyaltySessionCount}/{reading.totalSessionCount}{" "}
                sesi valid
              </p>
            </div>
            <div className="bg-[var(--color-paper-2)] p-4">
              <p className="text-xs text-muted-foreground">Kecepatan Baca</p>
              <p className="mt-1 font-sans text-2xl font-bold tabular-nums tracking-tight text-foreground">
                {reading.avgWpm ? `${reading.avgWpm} WPM` : "—"}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Batas normal 80–600 WPM
              </p>
            </div>
            <div className="bg-[var(--color-paper-2)] p-4">
              <p className="text-xs text-muted-foreground">
                Kutipan &amp; Ulasan
              </p>
              <p className="mt-1 font-sans text-2xl font-bold tabular-nums tracking-tight text-foreground">
                {reading.highlightCount + reading.reviewCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                {reading.highlightCount} kutipan · {reading.reviewCount} ulasan
              </p>
            </div>
            <div className="bg-[var(--color-paper-2)] p-4 col-span-2 lg:col-span-1">
              <p className="text-xs text-muted-foreground">Tulisan Kreator</p>
              <p className="mt-1 font-sans text-2xl font-bold tabular-nums tracking-tight text-foreground">
                {reading.creatorPostCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                {reading.publishedPostCount} terbit · {reading.draftPostCount}{" "}
                draf
              </p>
            </div>
          </div>

          {/* Komposisi Rak Baca */}
          <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <h3 className="text-sm font-semibold text-foreground">
                Komposisi Rak Baca
              </h3>
              <span className="font-mono tabular-nums text-muted-foreground">
                Ingin Dibaca: {reading.shelfBreakdown.wantToRead} · Sedang
                Dibaca: {reading.shelfBreakdown.reading} · Selesai:{" "}
                {reading.shelfBreakdown.finished}
              </span>
            </div>
            <div
              className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--color-paper-3)]"
              role="img"
              aria-label={`Komposisi rak: ${reading.shelfBreakdown.wantToRead} ingin dibaca, ${reading.shelfBreakdown.reading} sedang dibaca, ${reading.shelfBreakdown.finished} selesai`}
            >
              <div
                style={{
                  width: `${(reading.shelfBreakdown.wantToRead / shelfTotal) * 100}%`,
                  backgroundColor: "var(--admin-chart-sand)",
                }}
              />
              <div
                style={{
                  width: `${(reading.shelfBreakdown.reading / shelfTotal) * 100}%`,
                  backgroundColor: "var(--admin-chart-tangerine)",
                }}
              />
              <div
                style={{
                  width: `${(reading.shelfBreakdown.finished / shelfTotal) * 100}%`,
                  backgroundColor: "var(--admin-chart-ink)",
                }}
              />
            </div>
          </section>

          {/* Chart U3: Ritme Baca & Validitas Sesi Royalti 30 Hari */}
          <figure
            aria-label="Grafik ritme baca harian 30 hari memisahkan menit valid royalti dan non-valid"
            className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <figcaption className="text-sm font-semibold text-foreground">
                  Ritme Baca &amp; Validitas Royalti 30 Hari
                </figcaption>
                <p className="text-xs text-muted-foreground">
                  Membedakan durasi baca organik valid royalti (80–600 WPM, ≥ 2
                  menit) dari sesi non-valid atau anomali.
                </p>
              </div>
              <div className="flex items-center gap-4 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="size-2.5 rounded-xs"
                    style={{ backgroundColor: "var(--admin-chart-ink)" }}
                  />
                  Valid Royalti
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="size-2.5 rounded-xs"
                    style={{ backgroundColor: "var(--admin-chart-sand)" }}
                  />
                  Non-Valid
                </span>
              </div>
            </div>

            <ChartContainer
              config={READING_CHART_CONFIG}
              className="h-56 w-full aspect-auto"
            >
              <BarChart
                data={reading.dailyReadingSeries}
                margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={formatAxisShortDate}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={24}
                  fontSize={11}
                />
                <YAxis
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      labelFormatter={(value, payload) => {
                        const row = payload?.[0]?.payload as
                          { avgWpm?: number | null } | undefined;
                        const dateStr =
                          typeof value === "string"
                            ? `${formatAxisShortDate(value)} (WIB)`
                            : String(value ?? "");
                        return row?.avgWpm
                          ? `${dateStr} · Rata-rata ${row.avgWpm} WPM`
                          : dateStr;
                      }}
                    />
                  }
                />
                <Bar
                  dataKey="validMinutes"
                  stackId="reading"
                  fill="var(--color-validMinutes)"
                  radius={[0, 0, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="invalidMinutes"
                  stackId="reading"
                  fill="var(--color-invalidMinutes)"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ChartContainer>
          </figure>

          {/* Sesi Membaca Terbaru */}
          <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
            <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
              <BookOpen className="size-4" aria-hidden="true" />
              Sesi Membaca Terbaru (
              {reading.totalSessionCount > reading.recentSessions.length
                ? `Menampilkan ${reading.recentSessions.length} dari ${reading.totalSessionCount}`
                : reading.totalSessionCount}
              )
            </h3>
            {reading.recentSessions.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Belum ada sesi membaca yang tercatat.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--color-rule)]">
                {reading.recentSessions.map((ses) => (
                  <li
                    key={ses.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to="/books/$slug"
                          params={{ slug: ses.bookSlug }}
                          className="font-semibold text-foreground hover:underline"
                        >
                          {ses.bookTitle}
                        </Link>
                        {ses.isValidForRoyalty ? (
                          <span className="rounded-md bg-foreground px-1.5 py-0.5 text-[11px] font-semibold text-background">
                            Valid Royalti
                          </span>
                        ) : (
                          <span className="rounded-md border border-[var(--color-rule)] bg-[var(--color-paper-3)] px-1.5 py-0.5 text-[11px] font-medium text-foreground">
                            Non-Valid
                          </span>
                        )}
                      </div>
                      <p className="text-muted-foreground font-mono tabular-nums">
                        {formatDuration(ses.durationSeconds)} · {ses.pagesRead}{" "}
                        halaman · {ses.avgWpm} WPM
                      </p>
                    </div>
                    <span className="font-mono tabular-nums text-muted-foreground">
                      {formatIdDateTime(ses.createdAt)} WIB
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Cuplikan Kutipan & Ulasan Terbaru */}
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
              <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
                <Quote className="size-4" aria-hidden="true" />
                Kutipan Terbaru ({reading.recentHighlights.length})
              </h3>
              {reading.recentHighlights.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Belum ada kutipan yang disimpan.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--color-rule)]">
                  {reading.recentHighlights.map((hl) => (
                    <li key={hl.id} className="py-2.5 text-xs space-y-1">
                      <p className="font-semibold text-foreground">
                        {hl.bookTitle}
                      </p>
                      <blockquote className="border-l-2 border-[var(--color-accent)] pl-2.5 text-foreground/90 line-clamp-3">
                        “{hl.selectedText}”
                      </blockquote>
                      {hl.note && (
                        <p className="text-muted-foreground">{hl.note}</p>
                      )}
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {formatIdDateTime(hl.createdAt)} WIB
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
              <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
                <Star className="size-4" aria-hidden="true" />
                Ulasan Buku Terbaru ({reading.recentReviews.length})
              </h3>
              {reading.recentReviews.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Belum ada ulasan buku yang ditulis.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--color-rule)]">
                  {reading.recentReviews.map((rev) => (
                    <li key={rev.id} className="py-2.5 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">
                          {rev.bookTitle}
                        </span>
                        <span className="font-mono tabular-nums text-[var(--color-accent-text)] font-semibold">
                          {(rev.ratingHalfSteps / 2).toFixed(1)} / 5
                        </span>
                      </div>
                      <p className="text-foreground/90 line-clamp-3">
                        {rev.content}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {formatIdDateTime(rev.createdAt)} WIB
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      {/* Sub-Tab 4: Sesi Perangkat */}
      {activeSubTab === "sessions" && (
        <div
          id="dossier-panel-sessions"
          role="tabpanel"
          aria-labelledby="dossier-tab-sessions"
        >
          {!access.canViewSessions ? (
            <RedactedPermissionNotice
              title="Daftar Sesi Perangkat & Alamat IP Terbatas"
              description="Peran akun staf Anda tidak memiliki izin users:revoke-session untuk melihat atau mencabut sesi perangkat aktif pelanggan."
            />
          ) : (
            <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Sesi Perangkat Aktif (
                    {totalActiveSessions > sessions.length
                      ? `Menampilkan ${sessions.length} dari ${totalActiveSessions}`
                      : totalActiveSessions}
                    )
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Cabut sesi tertentu atau paksa keluar semua perangkat jika
                    akun diduga digunakan pihak lain.
                  </p>
                </div>
                {canRevokeSession &&
                  canModerateTargetSessions &&
                  sessions.length > 0 && (
                    <button
                      type="button"
                      disabled={revokeSessionsMutation.isPending}
                      onClick={() => openModal("revoke_all_sessions")}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--admin-chart-danger)] px-3.5 text-xs font-semibold text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring cursor-pointer disabled:opacity-50"
                    >
                      <LogOut className="size-4" aria-hidden="true" />
                      Paksa Keluar Semua Perangkat
                    </button>
                  )}
              </div>

              {sessions.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Tidak ada sesi perangkat aktif saat ini.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--color-rule)]">
                  {sessions.map((ses) => (
                    <li
                      key={ses.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 text-xs"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <Laptop
                          className="size-4 text-muted-foreground mt-0.5 shrink-0"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-foreground">
                              {parseUserAgentSummary(ses.userAgent)}
                            </p>
                            {ses.impersonatedBy && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[var(--admin-chart-danger)] px-2 py-0.5 text-[11px] font-semibold text-white">
                                <AlertTriangle
                                  className="size-3"
                                  aria-hidden="true"
                                />
                                Sesi Impersonasi (
                                {ses.impersonatedByName ?? ses.impersonatedBy})
                              </span>
                            )}
                          </div>
                          {ses.userAgent && (
                            <p className="text-[11px] text-muted-foreground break-all line-clamp-2">
                              {ses.userAgent}
                            </p>
                          )}
                          <p className="text-muted-foreground font-mono tabular-nums">
                            IP: {ses.ipAddress || "-"} · Masuk:{" "}
                            {formatIdDateTime(ses.createdAt)} · Kedaluwarsa:{" "}
                            {formatIdDateTime(ses.expiresAt)} WIB
                          </p>
                        </div>
                      </div>
                      {canRevokeSession && canModerateTargetSessions && (
                        <button
                          type="button"
                          disabled={revokeSessionsMutation.isPending}
                          onClick={() =>
                            openModal("revoke_session", { sessionId: ses.id })
                          }
                          className="min-h-11 shrink-0 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer disabled:opacity-50"
                        >
                          Cabut Sesi
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      )}

      {/* Sub-Tab 5: Keamanan & Audit */}
      {activeSubTab === "security" && (
        <div
          id="dossier-panel-security"
          role="tabpanel"
          aria-labelledby="dossier-tab-security"
          className="space-y-4"
        >
          {access.canViewDrm && security.activeDrmSuspension && (
            <section className="rounded-2xl border border-[var(--color-rule)] border-l-[3px] border-l-[var(--admin-chart-danger)] bg-[var(--color-paper-2)] p-5 space-y-2 text-sm text-foreground">
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                <ShieldAlert
                  className="size-4 text-[var(--color-error)]"
                  aria-hidden="true"
                />
                <span>
                  Pembekuan Pembaca DRM Aktif (Siklus #
                  {security.activeDrmSuspension.cycleNumber} ·{" "}
                  {formatDrmSuspensionStatusLabel(
                    security.activeDrmSuspension.status,
                  )}
                  )
                </span>
              </div>
              <p className="text-xs">
                Pemicu terakhir:{" "}
                {formatDrmEventTypeLabel(security.activeDrmSuspension.reason)} ·{" "}
                <span className="font-mono tabular-nums">
                  {security.activeDrmSuspension.triggerCount} pelanggaran
                </span>{" "}
                · Dibekukan{" "}
                <span className="font-mono tabular-nums">
                  {formatIdDateTime(security.activeDrmSuspension.suspendedAt)}{" "}
                  WIB
                </span>
              </p>
              {security.activeDrmSuspension.appealMessage && (
                <p className="text-xs">
                  Pesan banding: {security.activeDrmSuspension.appealMessage}
                </p>
              )}
              {security.activeDrmSuspension.reviewNote && (
                <p className="text-xs text-muted-foreground">
                  Catatan peninjau: {security.activeDrmSuspension.reviewNote}
                </p>
              )}
            </section>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            {/* DRM Events & Cycle History */}
            {!access.canViewDrm ? (
              <RedactedPermissionNotice
                title="Catatan Keamanan DRM Terbatas"
                description="Peran akun staf Anda tidak memiliki izin drm:read untuk melihat riwayat pelanggaran maupun pembekuan E-Reader."
              />
            ) : (
              <div className="space-y-4">
                <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-foreground">
                    Catatan Keamanan DRM (
                    {security.recentDrmEventsTotal >
                    security.recentDrmEvents.length
                      ? `Menampilkan ${security.recentDrmEvents.length} dari ${security.recentDrmEventsTotal}`
                      : security.recentDrmEventsTotal}
                    )
                  </h3>
                  {security.recentDrmEvents.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Tidak ada catatan pelanggaran DRM.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--color-rule)]">
                      {security.recentDrmEvents.map((ev) => (
                        <li
                          key={ev.id}
                          className="flex items-center justify-between gap-2 py-2.5 text-xs"
                        >
                          <div>
                            <p className="font-medium text-foreground">
                              {formatDrmEventTypeLabel(ev.eventType)}
                            </p>
                            <p className="text-muted-foreground">
                              Risiko: {formatDrmRiskLabel(ev.severity)}
                            </p>
                          </div>
                          <span className="font-mono tabular-nums text-muted-foreground">
                            {formatIdDateTime(ev.createdAt)} WIB
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-foreground">
                    Riwayat Siklus Pembekuan DRM (
                    {security.drmSuspensionHistory.length})
                  </h3>
                  {security.drmSuspensionHistory.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Belum pernah mengalami pembekuan E-Reader.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--color-rule)]">
                      {security.drmSuspensionHistory.map((item) => (
                        <li key={item.id} className="py-2.5 text-xs space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-foreground">
                              Siklus #{item.cycleNumber} ·{" "}
                              {formatDrmSuspensionStatusLabel(item.status)}
                            </span>
                            <span className="font-mono tabular-nums text-muted-foreground">
                              {formatIdDateTime(item.suspendedAt)} WIB
                            </span>
                          </div>
                          <p className="text-muted-foreground">
                            Pemicu: {formatDrmEventTypeLabel(item.reason)} (
                            {item.triggerCount}x)
                          </p>
                          {item.appealMessage && (
                            <p className="text-foreground/90">
                              Banding: {item.appealMessage}
                            </p>
                          )}
                          {item.reviewNote && (
                            <p className="text-muted-foreground">
                              Catatan: {item.reviewNote}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            )}

            {/* Audit Logs & Ban History */}
            {!access.canViewAudit ? (
              <RedactedPermissionNotice
                title="Riwayat Log Audit Staf Terbatas"
                description="Peran akun staf Anda tidak memiliki izin audit:read untuk melihat riwayat tindakan internal terhadap akun ini."
              />
            ) : (
              <div className="space-y-4">
                {security.banHistory.length > 0 && (
                  <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-foreground">
                      Riwayat Pembatasan Akun ({security.banHistory.length})
                    </h3>
                    <ul className="divide-y divide-[var(--color-rule)]">
                      {security.banHistory.map((item) => (
                        <li key={item.id} className="py-2.5 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-foreground">
                              {formatAuditActionLabel(item.action)}
                            </span>
                            <span className="font-mono tabular-nums text-muted-foreground">
                              {formatIdDateTime(item.createdAt)} WIB
                            </span>
                          </div>
                          <p className="text-muted-foreground">
                            Oleh {item.actorName || "Staf Internal"}
                            {item.banExpires
                              ? ` · Durasi: ${
                                  item.banExpires === "permanent"
                                    ? "Permanen"
                                    : `s.d. ${formatShortIdDate(item.banExpires)}`
                                }`
                              : ""}
                          </p>
                          {item.reason && (
                            <p className="text-foreground/90">{item.reason}</p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-foreground">
                    Riwayat Tindakan Admin (
                    {security.auditLogsTotal > security.auditLogs.length
                      ? `Menampilkan ${security.auditLogs.length} dari ${security.auditLogsTotal}`
                      : security.auditLogsTotal}
                    )
                  </h3>
                  {security.auditLogs.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Belum ada tindakan admin tercatat untuk akun ini.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--color-rule)]">
                      {security.auditLogs.map((log) => (
                        <li key={log.id} className="py-2.5 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-foreground">
                              {formatAuditActionLabel(log.action)}
                            </span>
                            <span className="font-mono tabular-nums text-muted-foreground">
                              {formatIdDateTime(log.createdAt)} WIB
                            </span>
                          </div>
                          <p className="text-muted-foreground">
                            Oleh{" "}
                            {log.actorName ||
                              log.actorEmail ||
                              log.actorUserId ||
                              "Staf Internal"}
                          </p>
                          {log.reason && (
                            <p className="text-foreground/90">{log.reason}</p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Native Dialog Modal untuk Tindakan Mutasi (MWG Hardened) */}
      <dialog
        ref={dialogRef}
        aria-labelledby="dossier-modal-title"
        onCancel={(e) => {
          e.preventDefault();
          closeModal();
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) closeModal();
        }}
        className="m-auto w-[min(92vw,480px)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-xl overscroll-contain backdrop:bg-black/50"
      >
        {modalMode && (
          <form onSubmit={handleModalSubmit} className="p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="dossier-modal-title"
                  className="font-serif text-lg font-bold text-foreground"
                >
                  {modalTitle}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Tindakan ini akan dicatat otomatis ke Log Audit.
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Tutup dialog"
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            {modalMode === "change_email" && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="change-email-input"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Alamat email baru
                  </label>
                  <input
                    id="change-email-input"
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="nama@domain.com"
                    className="w-full min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                  />
                </div>
                <label className="flex min-h-11 items-center gap-2.5 text-xs text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={verifyNewEmail}
                    onChange={(e) => setVerifyNewEmail(e.target.checked)}
                    className="size-4 rounded border-[var(--color-rule)]"
                  />
                  <span>Tandai alamat email baru langsung terverifikasi</span>
                </label>
                <label className="flex min-h-11 items-center gap-2.5 text-xs text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={revokeSessionsOnEmailChange}
                    onChange={(e) =>
                      setRevokeSessionsOnEmailChange(e.target.checked)
                    }
                    className="size-4 rounded border-[var(--color-rule)]"
                  />
                  <span>
                    Cabut seluruh sesi perangkat aktif setelah email diganti
                  </span>
                </label>
              </div>
            )}

            {modalMode === "send_password_reset" && (
              <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 text-xs space-y-1.5">
                <p className="text-foreground">
                  Tautan reset kata sandi (berlaku 1 jam) akan dikirim ke{" "}
                  <span className="font-semibold">{profile.email}</span>.
                </p>
                {!profile.hasPasswordAccount && (
                  <p className="text-[var(--color-accent-text)]">
                    Catatan: akun ini sebelumnya login menggunakan{" "}
                    {profile.authProviders.length > 0
                      ? profile.authProviders
                          .map(formatAuthProviderLabel)
                          .join(" / ")
                      : "Email OTP"}{" "}
                    tanpa kata sandi lokal. Tautan ini memungkinkan pengguna
                    membuat kata sandi baru.
                  </p>
                )}
              </div>
            )}

            {modalMode === "nakama" && (
              <div className="space-y-3">
                <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-xs space-y-1">
                  <p className="font-semibold text-foreground">
                    Batas Perlindungan Langganan Berbayar
                  </p>
                  <p className="text-muted-foreground">
                    {profile.paidNakamaExpiresAt
                      ? `Langganan berbayar aktif hingga ${formatShortIdDate(profile.paidNakamaExpiresAt)}. Pencabutan di sini hanya memotong hari komplementer tambahan (+${profile.complimentaryDaysBalance} hari).`
                      : "Akun ini tidak memiliki paket berbayar aktif saat ini."}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={nakamaAction === "grant_extend"}
                    onClick={() => setNakamaAction("grant_extend")}
                    className={`min-h-11 rounded-xl border text-xs font-semibold focus-visible:outline-2 focus-visible:outline-ring cursor-pointer ${
                      nakamaAction === "grant_extend"
                        ? "border-foreground bg-foreground text-background"
                        : "border-[var(--color-rule)] bg-[var(--color-paper)] text-foreground"
                    }`}
                  >
                    Beri / Perpanjang
                  </button>
                  <button
                    type="button"
                    aria-pressed={nakamaAction === "revoke"}
                    onClick={() => setNakamaAction("revoke")}
                    className={`min-h-11 rounded-xl border text-xs font-semibold focus-visible:outline-2 focus-visible:outline-ring cursor-pointer ${
                      nakamaAction === "revoke"
                        ? "border-[var(--color-error)] bg-[var(--color-error)] text-white"
                        : "border-[var(--color-rule)] bg-[var(--color-paper)] text-foreground"
                    }`}
                  >
                    Cabut Komplementer
                  </button>
                </div>

                {nakamaAction === "grant_extend" && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="nakama-days"
                      className="block text-xs font-semibold text-foreground"
                    >
                      Durasi komplementer tambahan (hari)
                    </label>
                    <input
                      id="nakama-days"
                      type="number"
                      min={1}
                      max={730}
                      required
                      value={nakamaDays}
                      onChange={(e) => setNakamaDays(e.target.value)}
                      className="w-full min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm font-mono tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                    />
                  </div>
                )}

                {nakamaAction === "revoke" &&
                  profile.paidNakamaExpiresAt &&
                  !profile.hasActiveComplimentaryNakama && (
                    <div className="rounded-xl border border-[var(--color-rule)] border-l-[3px] border-l-[var(--admin-chart-tangerine)] bg-[var(--color-paper)] p-3 text-xs text-foreground space-y-1">
                      <p className="font-semibold">
                        Tidak ada hari komplementer untuk dicabut.
                      </p>
                      <p>
                        Untuk membatalkan langganan berbayar pelanggan, proses
                        Refund &amp; Revoke melalui{" "}
                        <Link
                          to="/admin/transactions"
                          onClick={closeModal}
                          className="underline font-semibold"
                        >
                          menu Transaksi &amp; Order
                        </Link>
                        .
                      </p>
                    </div>
                  )}
              </div>
            )}

            {modalMode === "ban" && (
              <div className="space-y-1.5">
                <label
                  htmlFor="ban-days"
                  className="block text-xs font-semibold text-foreground"
                >
                  Durasi pembatasan (hari, kosongkan untuk permanen)
                </label>
                <input
                  id="ban-days"
                  type="number"
                  min={1}
                  max={3650}
                  value={banDays}
                  onChange={(e) => setBanDays(e.target.value)}
                  placeholder="Contoh: 7 atau biarkan kosong"
                  className="w-full min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm font-mono tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                />
              </div>
            )}

            {(modalMode === "revoke_session" ||
              modalMode === "revoke_all_sessions") && (
              <p className="rounded-xl border border-[var(--color-rule)] border-l-[3px] border-l-[var(--admin-chart-danger)] bg-[var(--color-paper)] p-3 text-xs text-foreground">
                {modalMode === "revoke_session"
                  ? "Perangkat terpilih akan langsung keluar dari akun AnzaBook dan harus masuk ulang."
                  : `Seluruh ${totalActiveSessions} sesi perangkat aktif milik ${profile.name} akan langsung dihentikan.`}
              </p>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="audit-reason"
                className="block text-xs font-semibold text-foreground"
              >
                Alasan tindakan (wajib, minimal 5 karakter)
              </label>
              <textarea
                id="audit-reason"
                rows={3}
                required
                minLength={5}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Tuliskan konteks tiket bantuan atau dasar keputusan…"
                className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>

            {actionError && (
              <p
                role="alert"
                className="rounded-xl border border-[var(--color-rule)] border-l-[3px] border-l-[var(--admin-chart-danger)] bg-[var(--color-paper)] px-3 py-2 text-xs text-foreground"
              >
                {actionError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                ref={cancelBtnRef}
                type="button"
                onClick={closeModal}
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className={`min-h-11 rounded-xl px-4 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-ring cursor-pointer disabled:opacity-50 ${
                  isDestructiveModal
                    ? "bg-[var(--color-error)] text-white hover:opacity-90"
                    : "bg-foreground text-background hover:opacity-90"
                }`}
              >
                {isSubmitting ? "Memproses…" : "Simpan Tindakan"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
