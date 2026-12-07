import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Crown,
  Laptop,
  LogOut,
  MailCheck,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserX,
  X,
} from "lucide-react";
import {
  formatStaffRolesSummary,
  hasStaffAccess,
  isSuperAdminRole,
  roleHasPermission,
} from "@starter/shared/permissions";
import { ApiError } from "@/lib/api/client";
import {
  useAdminUserDossier,
  useBanAdminUser,
  useMutateAdminUserNakama,
  useRevokeAdminUserSessions,
  useUnbanAdminUser,
  useVerifyAdminUserEmail,
} from "../hooks";

type DossierSubTab = "profile" | "orders" | "reading" | "sessions" | "security";

type ModalMode = null | "verify_email" | "nakama" | "ban" | "unban";

const SUB_TABS: ReadonlyArray<{ id: DossierSubTab; label: string }> = [
  { id: "profile", label: "Profil & Peran" },
  { id: "orders", label: "Langganan & Order" },
  { id: "reading", label: "Aktivitas Baca & Rak" },
  { id: "sessions", label: "Sesi Perangkat" },
  { id: "security", label: "Keamanan & Audit" },
];

function formatDateTime(iso: string | null): string {
  if (!iso) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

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

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || "U";
}

function getErrorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Terjadi kesalahan saat memproses permintaan.";
}

type AdminUserDossierViewProps = {
  userId: string;
  currentUserId: string;
  currentUserRole: string | null | undefined;
};

export function AdminUserDossierView({
  userId,
  currentUserId,
  currentUserRole,
}: AdminUserDossierViewProps) {
  const canVerifyEmail = roleHasPermission(currentUserRole, {
    users: ["verify-email"],
  });
  const canGrantMembership = roleHasPermission(currentUserRole, {
    users: ["grant-membership"],
  });
  const canBan = roleHasPermission(currentUserRole, { users: ["ban"] });
  const canRevokeSession = roleHasPermission(currentUserRole, {
    users: ["revoke-session"],
  });
  const canManage =
    canVerifyEmail || canGrantMembership || canBan || canRevokeSession;
  const dossierQuery = useAdminUserDossier(userId);

  const verifyEmailMutation = useVerifyAdminUserEmail();
  const nakamaMutation = useMutateAdminUserNakama();
  const banMutation = useBanAdminUser();
  const unbanMutation = useUnbanAdminUser();
  const revokeSessionsMutation = useRevokeAdminUserSessions();

  const [activeTab, setActiveTab] = useState<DossierSubTab>("profile");
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [reason, setReason] = useState("");
  const [nakamaAction, setNakamaAction] = useState<"grant_extend" | "revoke">(
    "grant_extend",
  );
  const [nakamaDays, setNakamaDays] = useState("30");
  const [banDays, setBanDays] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (modalMode) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [modalMode]);

  const openModal = (mode: Exclude<ModalMode, null>) => {
    setActionError(null);
    setReason("");
    setBanDays("");
    if (mode === "nakama") {
      setNakamaAction("grant_extend");
      setNakamaDays("30");
    }
    setModalMode(mode);
  };

  const closeModal = () => {
    setModalMode(null);
    setActionError(null);
  };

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
        await verifyEmailMutation.mutateAsync({
          userId,
          input: { reason: trimmedReason },
        });
        setFeedbackMessage("Email pengguna berhasil diverifikasi.");
      } else if (modalMode === "nakama") {
        const parsedDays = Number.parseInt(nakamaDays, 10);
        if (
          nakamaAction === "grant_extend" &&
          (!Number.isFinite(parsedDays) || parsedDays < 1 || parsedDays > 730)
        ) {
          setActionError("Jumlah hari harus antara 1 sampai 730 hari.");
          return;
        }
        await nakamaMutation.mutateAsync({
          userId,
          input:
            nakamaAction === "grant_extend"
              ? {
                  action: "grant_extend",
                  days: parsedDays,
                  reason: trimmedReason,
                }
              : { action: "revoke", reason: trimmedReason },
        });
        setFeedbackMessage(
          nakamaAction === "grant_extend"
            ? `Keanggotaan Nakama diperpanjang ${parsedDays} hari.`
            : "Keanggotaan Nakama pengguna telah dicabut.",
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
          "Akun pengguna dibatasi dan semua sesi aktif dicabut.",
        );
      } else if (modalMode === "unban") {
        await unbanMutation.mutateAsync({
          userId,
          input: { reason: trimmedReason },
        });
        setFeedbackMessage("Pembatasan akun pengguna berhasil dicabut.");
      }
      closeModal();
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  };

  const handleRevokeSession = async (sessionId?: string) => {
    setFeedbackMessage(null);
    setActionError(null);
    try {
      const res = await revokeSessionsMutation.mutateAsync({
        userId,
        sessionId,
      });
      setFeedbackMessage(
        sessionId
          ? "Sesi perangkat berhasil dicabut."
          : `${res.revokedCount} sesi perangkat berhasil dicabut.`,
      );
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  };

  if (dossierQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-5 w-40 animate-pulse rounded bg-muted" />
        <div className="h-36 animate-pulse rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]" />
        <div className="h-64 animate-pulse rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]" />
      </div>
    );
  }

  if (dossierQuery.isError || !dossierQuery.data) {
    return (
      <div className="space-y-4">
        <Link
          to="/admin/users"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Kembali ke Direktori Pengguna
        </Link>
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-700 dark:text-red-300">
          {dossierQuery.error instanceof ApiError &&
          dossierQuery.error.status === 404
            ? "Pengguna tidak ditemukan."
            : "Gagal memuat profil pengguna. Coba muat ulang halaman."}
        </div>
      </div>
    );
  }

  const { profile, orders, reading, sessions, security } = dossierQuery.data;
  const isSelf = profile.id === currentUserId;
  const isTargetSuperAdmin = isSuperAdminRole(profile.role);
  const canBanTarget = canBan && !isSelf && !isTargetSuperAdmin;
  const isSubmitting =
    verifyEmailMutation.isPending ||
    nakamaMutation.isPending ||
    banMutation.isPending ||
    unbanMutation.isPending;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/admin/users"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Kembali ke Direktori Pengguna
        </Link>
      </div>

      {feedbackMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200"
        >
          <span>{feedbackMessage}</span>
          <button
            type="button"
            onClick={() => setFeedbackMessage(null)}
            aria-label="Tutup pemberitahuan"
            className="p-1 rounded hover:bg-emerald-500/20 cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {actionError && !modalMode && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {actionError}
        </div>
      )}

      {/* Header Dossier 360° */}
      <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-4 min-w-0">
            {profile.image ? (
              <img
                src={profile.image}
                alt={profile.name}
                className="size-14 rounded-full object-cover border border-[var(--color-rule)] shrink-0"
              />
            ) : (
              <div className="size-14 rounded-full bg-muted border border-[var(--color-rule)] flex items-center justify-center text-base font-bold text-foreground shrink-0">
                {getInitials(profile.name)}
              </div>
            )}
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-serif text-xl font-bold text-foreground truncate">
                  {profile.name}
                </h2>
                {profile.banned && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/10 px-2.5 py-0.5 text-xs font-semibold text-red-700 dark:text-red-300">
                    <UserX className="size-3" aria-hidden="true" />
                    Akun Dibatasi
                  </span>
                )}
                {profile.isDrmSuspended && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-orange-500/30 bg-orange-500/10 px-2.5 py-0.5 text-xs font-semibold text-orange-700 dark:text-orange-300">
                    <ShieldAlert className="size-3" aria-hidden="true" />
                    Beku DRM
                  </span>
                )}
              </div>

              <p className="text-sm text-muted-foreground break-all">
                {profile.username ? `@${profile.username} · ` : ""}
                {profile.email}
                {profile.emailVerified ? (
                  <span className="ml-2 inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                    Terverifikasi
                  </span>
                ) : (
                  <span className="ml-2 inline-flex items-center rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                    Belum Verifikasi
                  </span>
                )}
              </p>

              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {profile.isNakamaActive ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                    <Crown className="size-3" aria-hidden="true" />
                    Nakama s.d. {formatDateTime(profile.nakamaExpiresAt)}
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 py-0.5 text-xs text-muted-foreground">
                    Akun Reguler
                  </span>
                )}
                {hasStaffAccess(profile.role) && (
                  <span className="inline-flex items-center rounded-full border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 py-0.5 text-xs font-semibold text-foreground">
                    {formatStaffRolesSummary(profile.role)}
                  </span>
                )}
                {profile.authorStatus === "verified" && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    <UserCheck className="size-3" aria-hidden="true" />
                    Penulis Resmi
                  </span>
                )}
              </div>
            </div>
          </div>

          {canManage && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {canVerifyEmail && !profile.emailVerified && (
                <button
                  type="button"
                  onClick={() => openModal("verify_email")}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
                >
                  <MailCheck className="size-4" aria-hidden="true" />
                  Verifikasi Email
                </button>
              )}

              {canGrantMembership && (
                <button
                  type="button"
                  onClick={() => openModal("nakama")}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
                >
                  <Crown className="size-4" aria-hidden="true" />
                  Atur Nakama
                </button>
              )}

              {canBan &&
                (profile.banned ? (
                  <button
                    type="button"
                    onClick={() => openModal("unban")}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <ShieldCheck className="size-4" aria-hidden="true" />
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
                          : undefined
                    }
                    onClick={() => openModal("ban")}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-500/20 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <UserX className="size-4" aria-hidden="true" />
                    Batasi Akun
                  </button>
                ))}
            </div>
          )}
        </div>

        {profile.banned && (
          <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-800 dark:text-red-200 space-y-1">
            <p className="font-semibold">Alasan pembatasan akun:</p>
            <p>{profile.banReason || "Tidak ada catatan."}</p>
            {profile.banExpires && (
              <p className="font-mono tabular-nums opacity-85">
                Berakhir pada: {formatDateTime(profile.banExpires)}
              </p>
            )}
          </div>
        )}
      </section>

      {/* 5 Sub-Tabs Dossier */}
      <div
        role="tablist"
        aria-label="Bagian detail pengguna"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[var(--color-rule)]"
      >
        {SUB_TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-10 shrink-0 whitespace-nowrap rounded-t-xl px-4 text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
              }`}
            >
              {tab.label}
              {tab.id === "sessions" && sessions.length > 0 && (
                <span className="ml-1.5 font-mono tabular-nums opacity-80">
                  ({sessions.length})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Profil & Peran */}
      {activeTab === "profile" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-foreground">
              Informasi Profil
            </h3>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">ID Pengguna</dt>
                <dd className="font-mono text-xs text-foreground break-all mt-0.5">
                  {profile.id}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Bergabung</dt>
                <dd className="font-mono text-xs text-foreground mt-0.5">
                  {formatDateTime(profile.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Domisili</dt>
                <dd className="text-sm text-foreground mt-0.5">
                  {profile.locationCity || "-"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">
                  Status Penulis
                </dt>
                <dd className="text-sm text-foreground mt-0.5 capitalize">
                  {profile.authorStatus}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Bio</dt>
                <dd className="text-sm text-foreground mt-0.5 whitespace-pre-line">
                  {profile.bio || "Belum mengisi bio."}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-foreground">
              Keterlibatan Mitra Ekosistem
            </h3>

            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                Penerbit yang Dikelola ({profile.managedPublishers.length})
              </p>
              {profile.managedPublishers.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Tidak terhubung ke penerbit mana pun.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {profile.managedPublishers.map((pub) => (
                    <li
                      key={pub.id}
                      className="flex items-center justify-between rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-foreground">
                        {pub.name}
                      </span>
                      <span className="text-muted-foreground capitalize">
                        {pub.role}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                Komunitas yang Dikelola ({profile.managedCommunities.length})
              </p>
              {profile.managedCommunities.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Tidak terhubung ke komunitas literasi mana pun.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {profile.managedCommunities.map((com) => (
                    <li
                      key={com.id}
                      className="flex items-center justify-between rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-foreground">
                        {com.name}
                      </span>
                      <span className="text-muted-foreground capitalize">
                        {com.role}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Langganan & Order */}
      {activeTab === "orders" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-foreground">
              Riwayat Order Langganan Nakama ({orders.membershipOrders.length})
            </h3>
            {orders.membershipOrders.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Belum ada riwayat order keanggotaan.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--color-rule)] text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-3">Paket</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3 text-right">Nominal</th>
                      <th className="py-2 text-right">Tanggal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-rule)]">
                    {orders.membershipOrders.map((ord) => (
                      <tr key={ord.id}>
                        <td className="py-2.5 pr-3 font-medium text-foreground">
                          {ord.planName}
                          {ord.isGift && (
                            <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                              Hadiah
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 capitalize">{ord.status}</td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                          {formatIdr(ord.subtotalIdr ?? ord.priceIdr)}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                          {formatDateTime(ord.paidAt ?? ord.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-foreground">
              Pembelian Buku Satuan ({orders.bookPurchases.length})
            </h3>
            {orders.bookPurchases.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Belum ada pembelian buku satuan.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--color-rule)] text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-3">Judul Buku</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3 text-right">Harga</th>
                      <th className="py-2 text-right">Tanggal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-rule)]">
                    {orders.bookPurchases.map((bp) => (
                      <tr key={bp.id}>
                        <td className="py-2.5 pr-3 font-medium text-foreground">
                          {bp.bookTitle}
                        </td>
                        <td className="py-2.5 pr-3 capitalize">{bp.status}</td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                          {formatIdr(bp.priceIdr)}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                          {formatDateTime(bp.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Aktivitas Baca & Rak */}
      {activeTab === "reading" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: "Buku di Rak", value: reading.shelfCount },
              { label: "Kutipan & Sorotan", value: reading.highlightCount },
              { label: "Ulasan Buku", value: reading.reviewCount },
              { label: "Catatan & Tulisan", value: reading.creatorPostCount },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4"
              >
                <p className="text-xs text-muted-foreground">{stat.label}</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
                  {stat.value}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
            <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
              <BookOpen className="size-4" aria-hidden="true" />
              Sesi Membaca Terbaru ({reading.recentSessions.length})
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
                    <div>
                      <p className="font-semibold text-foreground">
                        {ses.bookTitle}
                      </p>
                      <p className="text-muted-foreground font-mono tabular-nums">
                        {formatDuration(ses.durationSeconds)} · {ses.pagesRead}{" "}
                        halaman
                      </p>
                    </div>
                    <span className="font-mono tabular-nums text-muted-foreground">
                      {formatDateTime(ses.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Sesi Perangkat */}
      {activeTab === "sessions" && (
        <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Sesi Perangkat Aktif ({sessions.length})
              </h3>
              <p className="text-xs text-muted-foreground">
                Cabut sesi tertentu atau paksa keluar semua perangkat jika akun
                diduga digunakan pihak lain.
              </p>
            </div>
            {canRevokeSession && sessions.length > 0 && (
              <button
                type="button"
                disabled={revokeSessionsMutation.isPending}
                onClick={() => void handleRevokeSession()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-500/20 cursor-pointer disabled:opacity-50"
              >
                <LogOut className="size-3.5" aria-hidden="true" />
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
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-medium text-foreground break-all">
                        {ses.userAgent || "Perangkat tidak dikenali"}
                      </p>
                      <p className="text-muted-foreground font-mono tabular-nums">
                        IP: {ses.ipAddress || "-"} · Masuk:{" "}
                        {formatDateTime(ses.createdAt)} · Kedaluwarsa:{" "}
                        {formatDateTime(ses.expiresAt)}
                      </p>
                    </div>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      disabled={revokeSessionsMutation.isPending}
                      onClick={() => void handleRevokeSession(ses.id)}
                      className="min-h-8 shrink-0 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
                    >
                      Cabut Sesi
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Tab 5: Keamanan & Audit */}
      {activeTab === "security" && (
        <div className="space-y-4">
          {security.activeDrmSuspension && (
            <div className="rounded-2xl border border-orange-500/30 bg-orange-500/10 p-5 space-y-1.5 text-sm">
              <div className="flex items-center gap-2 font-semibold text-orange-800 dark:text-orange-200">
                <ShieldAlert className="size-4" aria-hidden="true" />
                Pembekuan Pembaca DRM Aktif (
                {security.activeDrmSuspension.status})
              </div>
              <p className="text-xs text-orange-900/90 dark:text-orange-100/90">
                {security.activeDrmSuspension.reason}
              </p>
              <p className="text-xs font-mono tabular-nums text-orange-800/80 dark:text-orange-200/80">
                Jumlah pemicu: {security.activeDrmSuspension.triggerCount} ·
                Dibekukan:{" "}
                {formatDateTime(security.activeDrmSuspension.suspendedAt)}
              </p>
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-foreground">
                Catatan Keamanan DRM ({security.recentDrmEvents.length})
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
                          {ev.eventType}
                        </p>
                        <p className="text-muted-foreground capitalize">
                          Risiko: {ev.severity}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-muted-foreground">
                        {formatDateTime(ev.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-foreground">
                Riwayat Tindakan Admin ({security.auditLogs.length})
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
                          {log.action}
                        </span>
                        <span className="font-mono tabular-nums text-muted-foreground">
                          {formatDateTime(log.createdAt)}
                        </span>
                      </div>
                      <p className="text-muted-foreground">
                        Oleh{" "}
                        {log.actorName || log.actorEmail || log.actorUserId}
                      </p>
                      {log.reason && (
                        <p className="text-foreground/90">{log.reason}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Native Dialog Modal untuk Tindakan Mutasi */}
      <dialog
        ref={dialogRef}
        onCancel={(e) => {
          e.preventDefault();
          closeModal();
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) closeModal();
        }}
        className="m-auto w-[min(92vw,460px)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        {modalMode && (
          <form onSubmit={handleModalSubmit} className="p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-serif text-lg font-bold text-foreground">
                  {modalMode === "verify_email" && "Verifikasi Email Manual"}
                  {modalMode === "nakama" && "Atur Keanggotaan Nakama"}
                  {modalMode === "ban" && "Batasi Akun Pengguna"}
                  {modalMode === "unban" && "Cabut Pembatasan Akun"}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Tindakan ini akan dicatat otomatis ke Log Audit.
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Tutup dialog"
                className="p-1.5 rounded-lg hover:bg-muted cursor-pointer"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            {modalMode === "nakama" && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNakamaAction("grant_extend")}
                    className={`min-h-10 rounded-xl border text-xs font-semibold cursor-pointer ${
                      nakamaAction === "grant_extend"
                        ? "border-foreground bg-foreground text-background"
                        : "border-[var(--color-rule)] bg-[var(--color-paper)] text-foreground"
                    }`}
                  >
                    Beri / Perpanjang
                  </button>
                  <button
                    type="button"
                    onClick={() => setNakamaAction("revoke")}
                    className={`min-h-10 rounded-xl border text-xs font-semibold cursor-pointer ${
                      nakamaAction === "revoke"
                        ? "border-red-600 bg-red-600 text-white"
                        : "border-[var(--color-rule)] bg-[var(--color-paper)] text-foreground"
                    }`}
                  >
                    Cabut Akses
                  </button>
                </div>

                {nakamaAction === "grant_extend" && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="nakama-days"
                      className="block text-xs font-semibold text-foreground"
                    >
                      Durasi tambahan (hari)
                    </label>
                    <input
                      id="nakama-days"
                      type="number"
                      min={1}
                      max={730}
                      required
                      value={nakamaDays}
                      onChange={(e) => setNakamaDays(e.target.value)}
                      className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm font-mono tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                    />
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
                  className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm font-mono tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                />
              </div>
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
                placeholder="Tuliskan konteks tiket bantuan atau dasar keputusan..."
                className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>

            {actionError && (
              <p
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300"
              >
                {actionError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeModal}
                className="min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className={`min-h-10 rounded-xl px-4 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                  modalMode === "ban" ||
                  (modalMode === "nakama" && nakamaAction === "revoke")
                    ? "bg-red-600 text-white hover:bg-red-700"
                    : "bg-foreground text-background hover:opacity-90"
                }`}
              >
                {isSubmitting ? "Memproses..." : "Simpan Tindakan"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
