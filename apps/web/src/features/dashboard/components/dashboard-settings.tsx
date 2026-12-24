import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  BookOpen,
  CheckCircle2,
  Crown,
  ExternalLink,
  KeyRound,
  LogOut,
  Mail,
  QrCode,
} from "lucide-react";
import { membershipUsernameSchema } from "@starter/shared/validators/membership";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMyBookPurchases } from "@/features/books/hooks";
import {
  useBlockedUsers,
  useUnblockUserAccount,
} from "@/features/creator/hooks";
import {
  useCancelMembership,
  useMembershipOrders,
  useMembershipSummary,
  useSaveMembershipReminders,
  useSaveMembershipUsername,
} from "@/features/membership/hooks";
import {
  formatMembershipDate,
  formatRupiah,
  orderStatusLabel,
} from "@/features/membership/presentation";
import { apiFetch, ApiError } from "@/lib/api/client";
import { authClient } from "@/lib/auth-client";
import { performSignOut } from "@/lib/sign-out";
import { QrProfileDialog } from "./qr-profile-dialog";

const membershipStatusLabel = {
  inactive: "Belum menjadi Nakama",
  active: "Nakama aktif",
  expired: "Nakama berakhir",
  canceled: "Nakama dibatalkan",
};

type DashboardSettingsProps = {
  userName: string;
  userEmail: string;
  userRole?: string;
  userImage?: string | null;
  memberSince?: string;
  emailVerified?: boolean;
  linkError?: string;
};

export function DashboardSettings({
  userName,
  userEmail,
  userImage,
  memberSince,
  emailVerified = false,
  linkError,
}: DashboardSettingsProps) {
  const [activeSubTab, setActiveSubTab] = useState<
    "account" | "gifts" | "reading_pref" | "notifications" | "transactions"
  >("account");
  const [txTypeFilter, setTxTypeFilter] = useState<
    "all" | "membership" | "book"
  >("all");

  const [isQrOpen, setIsQrOpen] = useState(false);
  const [defaultLayout, setDefaultLayout] = useState<"scroll" | "slide">(
    "scroll",
  );
  const [defaultTheme, setDefaultTheme] = useState<
    "manila" | "sepia" | "night"
  >("manila");
  const [readingPrefSaved, setReadingPrefSaved] = useState(false);
  const [username, setUsername] = useState("");
  const [usernameError, setUsernameError] = useState<string>();
  const [cancelExpiry, setCancelExpiry] = useState<string | null>(null);
  const cancelTrigger = useRef<HTMLButtonElement>(null);
  const [logoutPending, setLogoutPending] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const [verification, setVerification] = useState<
    "idle" | "pending" | "sent" | "error"
  >("idle");
  const [googleLinkState, setGoogleLinkState] = useState<
    "idle" | "pending" | "error"
  >(() => (linkError ? "error" : "idle"));
  const [linkedProviders, setLinkedProviders] = useState<string[] | null>(null);

  // Password management state (Set Password for OTP/OAuth users, Change Password for credential users)
  const [passwordPanelOpen, setPasswordPanelOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordPending, setPasswordPending] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  // Email change via 2-step OTP state
  const [emailPanelOpen, setEmailPanelOpen] = useState(false);
  const [emailStep, setEmailStep] = useState<
    "request_current" | "verify_current" | "verify_new" | "done"
  >("request_current");
  const [currentEmailOtp, setCurrentEmailOtp] = useState("");
  const [newEmailInput, setNewEmailInput] = useState("");
  const [newEmailOtp, setNewEmailOtp] = useState("");
  const [emailPending, setEmailPending] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailStatus, setEmailStatus] = useState<string | null>(null);

  const hasCredential = linkedProviders?.includes("credential") ?? false;
  const hasGoogle = linkedProviders?.includes("google") ?? false;

  const refreshLinkedAccounts = async () => {
    try {
      const result = await authClient.listAccounts();
      if (result.data) {
        setLinkedProviders(result.data.map((acc) => acc.providerId));
      }
    } catch {
      // Keep null fallback without blocking Settings page.
    }
  };

  useEffect(() => {
    let active = true;
    void authClient
      .listAccounts()
      .then((result) => {
        if (active && result.data) {
          setLinkedProviders(result.data.map((acc) => acc.providerId));
        }
      })
      .catch(() => {
        // Keep null fallback without blocking Settings page.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (googleLinkState !== "pending") return;
    const handleWindowReturn = () => {
      setGoogleLinkState("idle");
      void refreshLinkedAccounts();
    };
    window.addEventListener("focus", handleWindowReturn);
    window.addEventListener("pageshow", handleWindowReturn);
    return () => {
      window.removeEventListener("focus", handleWindowReturn);
      window.removeEventListener("pageshow", handleWindowReturn);
    };
  }, [googleLinkState]);

  const handleSavePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (newPassword.length < 8) {
      setPasswordError("Kata sandi baru minimal 8 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Konfirmasi kata sandi tidak cocok.");
      return;
    }

    setPasswordPending(true);
    try {
      if (hasCredential) {
        if (!currentPassword) {
          setPasswordError("Masukkan kata sandi saat ini.");
          return;
        }
        const { error } = await authClient.changePassword({
          currentPassword,
          newPassword,
          revokeOtherSessions: true,
        });
        if (error) {
          setPasswordError(
            error.message?.toLowerCase().includes("invalid")
              ? "Kata sandi saat ini tidak cocok."
              : error.message || "Gagal memperbarui kata sandi.",
          );
          return;
        }
        setPasswordSuccess(
          "Kata sandi berhasil diperbarui. Sesi perangkat lain telah dikeluarkan.",
        );
      } else {
        await apiFetch("/api/social/me/set-password", {
          method: "POST",
          body: { newPassword },
        });
        await refreshLinkedAccounts();
        setPasswordSuccess(
          "Kata sandi berhasil diatur. Anda kini bisa masuk menggunakan email dan kata sandi.",
        );
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setPasswordError(
        err instanceof ApiError
          ? err.message
          : "Gagal menyimpan kata sandi. Coba lagi.",
      );
    } finally {
      setPasswordPending(false);
    }
  };

  const handleSendCurrentEmailOtp = async () => {
    setEmailPending(true);
    setEmailError(null);
    setEmailStatus(null);
    try {
      const { error } = await authClient.emailOtp.sendVerificationOtp({
        email: userEmail,
        type: "email-verification",
      });
      if (error) {
        setEmailError(
          error.message || "Gagal mengirim kode OTP ke email saat ini.",
        );
        return;
      }
      setEmailStep("verify_current");
      setEmailStatus(
        `Kode 6 digit dikirim ke ${userEmail}. Masukkan kode tersebut beserta alamat email baru Anda.`,
      );
    } catch {
      setEmailError("Gagal menghubungi server. Coba lagi.");
    } finally {
      setEmailPending(false);
    }
  };

  const handleRequestEmailChange = async (
    event: FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    const cleanedOtp = currentEmailOtp.replace(/\D/g, "").slice(0, 6);
    const trimmedNewEmail = newEmailInput.trim().toLowerCase();
    if (cleanedOtp.length !== 6) {
      setEmailError("Masukkan 6 digit kode OTP dari email saat ini.");
      return;
    }
    if (!trimmedNewEmail || trimmedNewEmail === userEmail.toLowerCase()) {
      setEmailError(
        "Masukkan alamat email baru yang berbeda dari email saat ini.",
      );
      return;
    }
    setEmailPending(true);
    setEmailError(null);
    setEmailStatus(null);
    try {
      const { error } = await authClient.emailOtp.requestEmailChange({
        newEmail: trimmedNewEmail,
        otp: cleanedOtp,
      });
      if (error) {
        setEmailError(
          error.message ||
            "Kode OTP email saat ini tidak valid atau sudah kedaluwarsa.",
        );
        return;
      }
      setNewEmailInput(trimmedNewEmail);
      setEmailStep("verify_new");
      setEmailStatus(
        `Kode verifikasi baru dikirim ke ${trimmedNewEmail}. Masukkan 6 digit kode untuk menyelesaikan perubahan email.`,
      );
    } catch {
      setEmailError("Gagal memproses permintaan ganti email. Coba lagi.");
    } finally {
      setEmailPending(false);
    }
  };

  const handleConfirmNewEmail = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanedOtp = newEmailOtp.replace(/\D/g, "").slice(0, 6);
    if (cleanedOtp.length !== 6) {
      setEmailError("Masukkan 6 digit kode OTP dari email baru Anda.");
      return;
    }
    setEmailPending(true);
    setEmailError(null);
    try {
      const { error } = await authClient.emailOtp.changeEmail({
        newEmail: newEmailInput.trim().toLowerCase(),
        otp: cleanedOtp,
      });
      if (error) {
        setEmailError(
          error.message ||
            "Kode OTP tidak valid, kedaluwarsa, atau email sudah digunakan.",
        );
        return;
      }
      setEmailStep("done");
      setEmailStatus("Alamat email utama berhasil diperbarui.");
      setCurrentEmailOtp("");
      setNewEmailOtp("");
      await router.invalidate();
    } catch {
      setEmailError("Gagal menyelesaikan perubahan email. Coba lagi.");
    } finally {
      setEmailPending(false);
    }
  };
  const membership = useMembershipSummary();
  const cancelNakama = useCancelMembership();
  const orders = useMembershipOrders(activeSubTab === "transactions");
  const bookPurchases = useMyBookPurchases(activeSubTab === "transactions");
  const saveUsername = useSaveMembershipUsername();
  const saveReminders = useSaveMembershipReminders();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const router = useRouter();
  const since = memberSince ? formatMembershipDate(memberSince) : undefined;

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const savedLayout = window.localStorage.getItem(
          "anzabook_reader_default_layout",
        );
        if (savedLayout === "scroll" || savedLayout === "slide") {
          setDefaultLayout(savedLayout);
        }
        const savedTheme = window.localStorage.getItem(
          "anzabook_reader_default_theme",
        );
        if (
          savedTheme === "manila" ||
          savedTheme === "sepia" ||
          savedTheme === "night"
        ) {
          setDefaultTheme(savedTheme);
        }
      } catch {
        // Ignore storage access errors in restricted environments.
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleReadingPrefChange = (key: "layout" | "theme", value: string) => {
    try {
      if (key === "layout" && (value === "scroll" || value === "slide")) {
        setDefaultLayout(value);
        window.localStorage.setItem("anzabook_reader_default_layout", value);
      }
      if (
        key === "theme" &&
        (value === "manila" || value === "sepia" || value === "night")
      ) {
        setDefaultTheme(value);
        window.localStorage.setItem("anzabook_reader_default_theme", value);
      }
      setReadingPrefSaved(true);
    } catch {
      setReadingPrefSaved(false);
    }
  };

  const handleLogout = async () => {
    setLogoutPending(true);
    setLogoutError(false);
    try {
      await performSignOut({
        queryClient,
        router,
        navigate,
        redirectTo: "/",
      });
    } catch {
      setLogoutError(true);
      setLogoutPending(false);
    }
  };

  function handleUsername(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = membershipUsernameSchema.safeParse({ username });
    setUsernameError(
      result.success ? undefined : result.error.issues[0]?.message,
    );
    if (result.success) saveUsername.mutate(result.data.username);
  }

  async function sendVerification() {
    setVerification("pending");
    try {
      const { error } = await authClient.sendVerificationEmail({
        email: userEmail,
        callbackURL: new URL("/app?tab=settings", window.location.origin).href,
      });
      setVerification(error ? "error" : "sent");
    } catch {
      setVerification("error");
    }
  }

  const subTabs = [
    { id: "account" as const, label: "Akun" },
    { id: "gifts" as const, label: "Hadiah" },
    { id: "reading_pref" as const, label: "Preferensi Membaca" },
    { id: "notifications" as const, label: "Notifikasi" },
    { id: "transactions" as const, label: "Riwayat Transaksi" },
  ];

  const unifiedTransactions = useMemo(() => {
    const items = [
      ...(orders.data ?? []).map((order) => ({
        key: `mem-${order.id}`,
        kind: "membership" as const,
        createdAt: order.createdAt,
        title: `Nakama ${order.months} bulan`,
        subtitle: order.recipientUsername
          ? `Hadiah untuk @${order.recipientUsername}`
          : "Iuran keanggotaan",
        priceIdr: order.priceIdr,
        statusLabel: orderStatusLabel[order.status],
        status: order.status,
        to: "membership" as const,
        orderId: order.id,
        bookSlug: null as string | null,
      })),
      ...(bookPurchases.data ?? []).map((purchase) => ({
        key: `book-${purchase.id}`,
        kind: "book" as const,
        createdAt: purchase.createdAt,
        title: purchase.bookTitle,
        subtitle: "Pembelian buku digital",
        priceIdr: purchase.priceIdr,
        statusLabel:
          purchase.status === "refunded"
            ? "Dana dikembalikan"
            : orderStatusLabel[purchase.status],
        status: purchase.status,
        to: "book" as const,
        orderId: purchase.id,
        bookSlug: purchase.bookSlug,
      })),
    ];
    items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return items;
  }, [bookPurchases.data, orders.data]);

  const filteredTransactions = useMemo(
    () =>
      txTypeFilter === "all"
        ? unifiedTransactions
        : unifiedTransactions.filter((item) => item.kind === txTypeFilter),
    [txTypeFilter, unifiedTransactions],
  );

  const txMembershipCount = unifiedTransactions.filter(
    (item) => item.kind === "membership",
  ).length;
  const txBookCount = unifiedTransactions.filter(
    (item) => item.kind === "book",
  ).length;
  const isTxLoading = orders.isPending || bookPurchases.isPending;
  const isTxError = orders.isError && bookPurchases.isError;

  return (
    <div className="space-y-8 pb-16">
      {/* Header Subtitle */}
      <div className="pb-3 border-b border-border">
        <p className="text-xs text-muted-foreground font-sans">
          Kelola akun, hadiah, preferensi membaca, dan riwayat transaksi.
        </p>
      </div>

      {/* Horizontal Sub-Tabs */}
      <div className="border-b border-border overflow-x-auto scrollbar-none">
        <nav
          className="flex space-x-8 text-xs font-mono pb-px"
          aria-label="Sub-tab Pengaturan"
        >
          {subTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id)}
              aria-current={activeSubTab === tab.id ? "page" : undefined}
              className={`min-h-11 pb-3 border-b-2 font-medium transition-colors shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${
                activeSubTab === tab.id
                  ? "border-[var(--color-accent)] text-foreground font-bold"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Sub-Tab 1: Akun */}
      {activeSubTab === "account" && (
        <div className="space-y-8 max-w-2xl text-xs font-mono animate-in fade-in duration-100">
          <div className="space-y-6">
            {/* Nama */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-center">
              <span className="sm:col-span-3 text-muted-foreground">Nama</span>
              <div className="sm:col-span-9 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="size-9 rounded-full overflow-hidden border border-border shrink-0 bg-muted flex items-center justify-center font-bold text-xs text-muted-foreground">
                    {userImage ? (
                      <img
                        src={userImage}
                        alt={userName}
                        className="size-full object-cover"
                      />
                    ) : (
                      <span>{userName.slice(0, 1).toUpperCase()}</span>
                    )}
                  </div>
                  <span className="font-semibold text-foreground text-sm font-sans">
                    {userName}
                  </span>
                </div>
                <Link
                  to="/profile/edit"
                  className="inline-flex min-h-9 items-center text-[11px] font-sans font-medium text-[var(--color-accent-text)] hover:underline"
                >
                  Sunting profil &amp; foto &rarr;
                </Link>
              </div>
            </div>

            {/* Email & Ganti Email OTP */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start">
              <span className="sm:col-span-3 text-muted-foreground sm:pt-1">
                Email Utama
              </span>
              <div className="sm:col-span-9 space-y-3 font-sans">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm text-foreground">{userEmail}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-10 cursor-pointer gap-1.5"
                    aria-expanded={emailPanelOpen}
                    onClick={() => {
                      setEmailPanelOpen((prev) => !prev);
                      setEmailError(null);
                      if (!emailPanelOpen && emailStep === "done") {
                        setEmailStep("request_current");
                        setEmailStatus(null);
                      }
                    }}
                  >
                    <Mail className="size-3.5" aria-hidden="true" />
                    <span>
                      {emailPanelOpen ? "Tutup" : "Ganti Alamat Email"}
                    </span>
                  </Button>
                </div>

                {emailPanelOpen && (
                  <div className="rounded-xl border border-border bg-card p-4 space-y-3 text-xs">
                    {emailStatus && (
                      <p
                        role="status"
                        className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-emerald-700 dark:text-emerald-300"
                      >
                        {emailStatus}
                      </p>
                    )}
                    {emailError && (
                      <p
                        role="alert"
                        className="rounded-lg border border-destructive/30 bg-destructive/5 p-2.5 text-destructive"
                      >
                        {emailError}
                      </p>
                    )}

                    {emailStep === "request_current" && (
                      <div className="space-y-3">
                        <p className="text-muted-foreground leading-relaxed">
                          Untuk keamanan akun, perubahan email memerlukan kode
                          verifikasi 6 digit ke email Anda saat ini (
                          <strong>{userEmail}</strong>) lalu ke alamat email
                          baru.
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          disabled={emailPending}
                          onClick={() => void handleSendCurrentEmailOtp()}
                          className="min-h-10"
                        >
                          {emailPending
                            ? "Mengirim kode..."
                            : "Kirim Kode OTP ke Email Saat Ini"}
                        </Button>
                      </div>
                    )}

                    {emailStep === "verify_current" && (
                      <form
                        onSubmit={(e) => void handleRequestEmailChange(e)}
                        className="space-y-3"
                      >
                        <div className="space-y-1.5">
                          <Label htmlFor="settings-current-email-otp">
                            Kode OTP Email Saat Ini (6 Digit)
                          </Label>
                          <Input
                            id="settings-current-email-otp"
                            inputMode="numeric"
                            maxLength={6}
                            value={currentEmailOtp}
                            onChange={(e) =>
                              setCurrentEmailOtp(
                                e.target.value.replace(/\D/g, "").slice(0, 6),
                              )
                            }
                            placeholder="123456"
                            required
                            className="h-10 font-mono tracking-widest"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="settings-new-email">
                            Alamat Email Baru
                          </Label>
                          <Input
                            id="settings-new-email"
                            type="email"
                            value={newEmailInput}
                            onChange={(e) => setNewEmailInput(e.target.value)}
                            placeholder="nama.baru@email.com"
                            autoComplete="email"
                            required
                            className="h-10"
                          />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="submit"
                            size="sm"
                            disabled={emailPending}
                            className="min-h-10"
                          >
                            {emailPending
                              ? "Memproses..."
                              : "Kirim OTP ke Email Baru"}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={emailPending}
                            onClick={() => void handleSendCurrentEmailOtp()}
                            className="min-h-10"
                          >
                            Kirim Ulang OTP
                          </Button>
                        </div>
                      </form>
                    )}

                    {emailStep === "verify_new" && (
                      <form
                        onSubmit={(e) => void handleConfirmNewEmail(e)}
                        className="space-y-3"
                      >
                        <div className="space-y-1.5">
                          <Label htmlFor="settings-new-email-otp">
                            Kode OTP dari {newEmailInput}
                          </Label>
                          <Input
                            id="settings-new-email-otp"
                            inputMode="numeric"
                            maxLength={6}
                            value={newEmailOtp}
                            onChange={(e) =>
                              setNewEmailOtp(
                                e.target.value.replace(/\D/g, "").slice(0, 6),
                              )
                            }
                            placeholder="123456"
                            required
                            className="h-10 font-mono tracking-widest"
                          />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="submit"
                            size="sm"
                            disabled={emailPending}
                            className="min-h-10"
                          >
                            {emailPending
                              ? "Memverifikasi..."
                              : "Konfirmasi Email Baru"}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setEmailStep("request_current")}
                            className="min-h-10"
                          >
                            Ulangi
                          </Button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Atur / Ubah Kata Sandi */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start">
              <span className="sm:col-span-3 text-muted-foreground sm:pt-1">
                Kata Sandi
              </span>
              <div className="sm:col-span-9 space-y-3 font-sans">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    {linkedProviders === null
                      ? "Memeriksa metode masuk..."
                      : hasCredential
                        ? "Kata sandi aktif untuk akun ini."
                        : "Belum ada kata sandi. Atur kata sandi sebagai metode masuk cadangan selain OTP/Google."}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-10 cursor-pointer gap-1.5"
                    aria-expanded={passwordPanelOpen}
                    onClick={() => {
                      setPasswordPanelOpen((prev) => !prev);
                      setPasswordError(null);
                      setPasswordSuccess(null);
                    }}
                  >
                    <KeyRound className="size-3.5" aria-hidden="true" />
                    <span>
                      {passwordPanelOpen
                        ? "Tutup"
                        : hasCredential
                          ? "Ubah Kata Sandi"
                          : "Atur Kata Sandi"}
                    </span>
                  </Button>
                </div>

                {passwordPanelOpen && (
                  <form
                    onSubmit={(e) => void handleSavePassword(e)}
                    className="rounded-xl border border-border bg-card p-4 space-y-3 text-xs"
                  >
                    {hasCredential && (
                      <div className="space-y-1.5">
                        <Label htmlFor="settings-current-password">
                          Kata Sandi Saat Ini
                        </Label>
                        <Input
                          id="settings-current-password"
                          type="password"
                          autoComplete="current-password"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          required
                          className="h-10"
                        />
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <Label htmlFor="settings-new-password">
                        Kata Sandi Baru
                      </Label>
                      <Input
                        id="settings-new-password"
                        type="password"
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={128}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Minimal 8 karakter"
                        required
                        className="h-10"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="settings-confirm-password">
                        Konfirmasi Kata Sandi Baru
                      </Label>
                      <Input
                        id="settings-confirm-password"
                        type="password"
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={128}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                        className="h-10"
                      />
                    </div>
                    {passwordError && (
                      <p role="alert" className="text-destructive">
                        {passwordError}
                      </p>
                    )}
                    {passwordSuccess && (
                      <p
                        role="status"
                        className="text-emerald-700 dark:text-emerald-300"
                      >
                        {passwordSuccess}
                      </p>
                    )}
                    <Button
                      type="submit"
                      size="sm"
                      disabled={passwordPending}
                      className="min-h-10"
                    >
                      {passwordPending
                        ? "Menyimpan..."
                        : hasCredential
                          ? "Simpan Kata Sandi Baru"
                          : "Aktifkan Kata Sandi"}
                    </Button>
                  </form>
                )}
              </div>
            </div>

            {/* Tautan Akun Google */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-center">
              <span className="sm:col-span-3 text-muted-foreground">
                Akun Google
              </span>
              <div className="sm:col-span-9 flex flex-wrap items-center gap-3 font-sans">
                {hasGoogle ? (
                  <span
                    role="status"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                  >
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                    Akun Google sudah tertaut
                  </span>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-10 cursor-pointer"
                      disabled={googleLinkState === "pending"}
                      onClick={async () => {
                        setGoogleLinkState("pending");
                        try {
                          const result = await authClient.linkSocial({
                            provider: "google",
                            callbackURL: new URL(
                              "/app?tab=settings",
                              window.location.origin,
                            ).href,
                            errorCallbackURL: new URL(
                              "/app?tab=settings&linkError=google",
                              window.location.origin,
                            ).href,
                          });
                          if (result.error) {
                            setGoogleLinkState("error");
                          }
                        } catch {
                          setGoogleLinkState("error");
                        }
                      }}
                    >
                      {googleLinkState === "pending"
                        ? "Menghubungkan…"
                        : "Tautkan Akun Google"}
                    </Button>
                    <span className="text-xs text-muted-foreground">
                      Hubungkan akun Google agar bisa masuk 1-klik tanpa
                      mengganti riwayat bacaan Anda.
                    </span>
                    {googleLinkState === "error" && (
                      <p
                        role="alert"
                        className="w-full text-xs text-destructive"
                      >
                        {linkError === "access_denied"
                          ? "Penautan akun Google dibatalkan. Coba lagi jika ingin menghubungkannya."
                          : "Gagal menautkan akun Google. Pastikan login Google aktif dan akun Anda memenuhi syarat penautan, lalu coba lagi."}
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Status Keanggotaan */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-center">
              <span className="sm:col-span-3 text-muted-foreground">
                Status Keanggotaan
              </span>
              <div className="sm:col-span-9 flex flex-wrap items-center gap-2">
                {membership.data ? (
                  <>
                    <span
                      role="status"
                      className="rounded bg-muted px-2 py-1 text-muted-foreground"
                    >
                      {membershipStatusLabel[membership.data.status]}
                    </span>
                    {membership.data.expiresAt && (
                      <span className="text-muted-foreground">
                        {membership.data.status === "active"
                          ? "Aktif hingga "
                          : membership.data.status === "canceled"
                            ? "Dibatalkan pada "
                            : "Berakhir "}
                        {formatMembershipDate(membership.data.expiresAt)}
                      </span>
                    )}
                    <Button asChild variant="link" className="min-h-11">
                      <Link to="/membership" search={{}}>
                        {membership.data.status === "inactive"
                          ? "Jadi Nakama"
                          : membership.data.status === "canceled"
                            ? "Gabung kembali"
                            : "Perpanjang Nakama"}
                      </Link>
                    </Button>
                    {membership.data.status === "active" &&
                      membership.data.expiresAt && (
                        <Button
                          ref={cancelTrigger}
                          type="button"
                          variant="ghost"
                          className="min-h-11 text-destructive hover:text-destructive"
                          aria-expanded={cancelExpiry !== null}
                          aria-controls="nakama-cancellation"
                          disabled={cancelNakama.isPending}
                          onClick={() => {
                            cancelNakama.reset();
                            setCancelExpiry(
                              cancelExpiry === null
                                ? (membership.data?.expiresAt ?? null)
                                : null,
                            );
                          }}
                        >
                          Batalkan keanggotaan
                        </Button>
                      )}
                    {membership.data.status === "active" &&
                      cancelExpiry !== null && (
                        <fieldset
                          id="nakama-cancellation"
                          className="mt-2 w-full min-w-0 space-y-3 rounded-md border border-border p-4"
                        >
                          <legend className="px-1 font-semibold">
                            Konfirmasi pembatalan Nakama
                          </legend>
                          <p className="font-sans text-muted-foreground">
                            Akses Premium langsung dihentikan dan sisa masa
                            aktif berakhir. Pengembalian dana ditangani
                            terpisah.
                          </p>
                          {cancelNakama.isError && (
                            <p role="alert" className="text-destructive">
                              {cancelNakama.error instanceof ApiError
                                ? cancelNakama.error.message
                                : "Pembatalan gagal. Coba lagi."}
                            </p>
                          )}
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              className="min-h-11"
                              disabled={cancelNakama.isPending}
                              onClick={() => {
                                setCancelExpiry(null);
                                cancelTrigger.current?.focus();
                              }}
                            >
                              Tetap jadi Nakama
                            </Button>
                            <Button
                              type="button"
                              variant="destructive"
                              className="min-h-11"
                              disabled={cancelNakama.isPending}
                              onClick={() =>
                                cancelNakama.mutate(
                                  { confirm: true, expiresAt: cancelExpiry },
                                  {
                                    onSuccess: () => setCancelExpiry(null),
                                  },
                                )
                              }
                            >
                              {cancelNakama.isPending
                                ? "Membatalkan…"
                                : "Ya, batalkan keanggotaan"}
                            </Button>
                          </div>
                        </fieldset>
                      )}
                  </>
                ) : membership.isError ? (
                  <Button
                    variant="link"
                    className="min-h-11"
                    onClick={() => void membership.refetch()}
                  >
                    Muat ulang status
                  </Button>
                ) : (
                  <span role="status">Memuat status…</span>
                )}
              </div>
            </div>

            {/* Bergabung sejak */}
            {since && (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-center">
                <span className="sm:col-span-3 text-muted-foreground">
                  Bergabung sejak
                </span>
                <div className="sm:col-span-9 text-foreground">{since}</div>
              </div>
            )}

            {/* QR Profile */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-center">
              <span className="sm:col-span-3 text-muted-foreground">
                QR Profile
              </span>
              <div className="sm:col-span-9">
                <Button
                  onClick={() => setIsQrOpen(true)}
                  variant="outline"
                  size="sm"
                  className="min-h-11 font-mono text-xs gap-1.5"
                >
                  <QrCode className="size-3.5" />
                  <span>Tampilkan QR</span>
                </Button>
              </div>
            </div>

            {/* Akun Diblokir */}
            <BlockedUsersSettingsRow />

            {/* Partner Program */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start pt-2 border-t border-border/40">
              <span className="sm:col-span-3 text-muted-foreground pt-1">
                Partner Program
              </span>
              <div className="sm:col-span-9 space-y-1.5">
                <Link
                  to="/partner-program"
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-muted/40 hover:bg-muted border border-border/80 text-xs font-mono font-medium text-foreground transition-colors cursor-pointer group"
                >
                  <BookOpen className="size-3.5 text-foreground shrink-0" />
                  <span className="group-hover:underline">
                    AnzaBook Partner Program
                  </span>
                  <ExternalLink className="size-3 text-muted-foreground ml-1" />
                </Link>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Jembatan kemitraan dan bagi hasil royalti untuk Penulis Resmi,
                  Penerbit Mitra, dan Komunitas Literasi.
                </p>
              </div>
            </div>
          </div>

          {/* Logout Action */}
          <div className="pt-6 border-t border-border">
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={logoutPending}
              className="flex min-h-11 items-center gap-1.5 rounded-sm font-mono text-xs text-destructive focus-visible:outline-2 focus-visible:outline-ring"
            >
              <LogOut className="size-4" />
              <span>{logoutPending ? "Keluar…" : "Keluar"}</span>
            </button>
            {logoutError && (
              <p role="alert" className="text-destructive">
                Belum berhasil keluar. Coba lagi.
              </p>
            )}
          </div>
        </div>
      )}

      {activeSubTab === "gifts" && (
        <div className="max-w-md space-y-5 text-sm">
          <div className="space-y-1">
            <h2 className="font-serif text-xl font-bold">Hadiah Nakama</h2>
            <p className="text-muted-foreground">
              Gunakan username AnzaBook temanmu untuk membelikan paket. Bagikan
              username-mu agar teman bisa mengirim hadiah ke akunmu.
            </p>
          </div>
          {membership.data?.username ? (
            <p>
              Username kamu <strong>@{membership.data.username}</strong>
            </p>
          ) : membership.data ? (
            <form onSubmit={handleUsername} className="space-y-2">
              <Label htmlFor="gift-username">Username kamu</Label>
              <p id="username-hint" className="text-muted-foreground">
                Gunakan 3–24 huruf, angka, atau garis bawah. Username dapat
                ditetapkan sekali.
              </p>
              <Input
                id="gift-username"
                className="h-11"
                aria-describedby="username-hint"
                autoCapitalize="none"
                autoComplete="username"
                spellCheck={false}
                required
                maxLength={24}
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value);
                  setUsernameError(undefined);
                  saveUsername.reset();
                }}
              />
              {(usernameError || saveUsername.error) && (
                <p role="alert" className="text-destructive">
                  {usernameError ??
                    (saveUsername.error instanceof ApiError
                      ? saveUsername.error.message
                      : "Username belum tersimpan. Coba lagi.")}
                </p>
              )}
              <Button
                type="submit"
                variant="outline"
                className="min-h-11"
                disabled={saveUsername.isPending}
              >
                {saveUsername.isPending ? "Menyimpan…" : "Simpan username"}
              </Button>
            </form>
          ) : membership.isError ? (
            <Button
              type="button"
              variant="link"
              className="min-h-11"
              onClick={() => void membership.refetch()}
            >
              Muat ulang username
            </Button>
          ) : (
            <p role="status" className="text-muted-foreground">
              Memuat username…
            </p>
          )}
          <Button asChild className="min-h-11">
            <Link to="/membership" search={{}}>
              Lihat paket hadiah
            </Link>
          </Button>
          <p className="border-t border-border pt-4 text-muted-foreground">
            Kode buku cetak bisa diklaim dari halaman detail buku.
          </p>
        </div>
      )}

      {/* Sub-Tab 3: Preferensi Membaca */}
      {activeSubTab === "reading_pref" && (
        <div className="max-w-md space-y-4 font-mono text-xs animate-in fade-in duration-100">
          <h3 className="font-serif text-base font-bold text-foreground font-sans">
            Konfigurasi Pembacaan Default
          </h3>

          <div className="space-y-3">
            <div>
              <label
                htmlFor="settings-default-layout"
                className="block text-muted-foreground mb-1"
              >
                Tata Letak Membaca Default:
              </label>
              <select
                id="settings-default-layout"
                name="defaultLayout"
                value={defaultLayout}
                onChange={(e) =>
                  handleReadingPrefChange("layout", e.target.value)
                }
                className="w-full bg-card border border-border rounded-[6px] p-2 text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <option value="scroll">Scroll Vertikal Berkelanjutan</option>
                <option value="slide">Slide Horizontal Per Halaman</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="settings-default-theme"
                className="block text-muted-foreground mb-1"
              >
                Tema Kertas Default:
              </label>
              <select
                id="settings-default-theme"
                name="defaultTheme"
                value={defaultTheme}
                onChange={(e) =>
                  handleReadingPrefChange("theme", e.target.value)
                }
                className="w-full bg-card border border-border rounded-[6px] p-2 text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <option value="manila">Kertas Manila Hangat (Newsprint)</option>
                <option value="sepia">Sepia Nostalgia</option>
                <option value="night">Mode Gelap (Malam)</option>
              </select>
            </div>

            {readingPrefSaved && (
              <p
                role="status"
                className="text-xs text-emerald-700 dark:text-emerald-400 font-medium"
              >
                Preferensi pembacaan default tersimpan untuk sesi baca baru di
                perangkat ini.
              </p>
            )}
          </div>
        </div>
      )}

      {activeSubTab === "notifications" && (
        <div className="max-w-md space-y-4 text-sm">
          <h2 className="font-serif text-xl font-bold">Pengingat Nakama</h2>
          {membership.data ? (
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                className="size-4 rounded accent-primary focus-visible:outline-2 focus-visible:outline-ring"
                checked={membership.data.reminderEmailsEnabled}
                disabled={saveReminders.isPending}
                onChange={(event) => saveReminders.mutate(event.target.checked)}
              />
              <span>Kirim pengingat masa aktif Nakama lewat email</span>
            </label>
          ) : membership.isError ? (
            <Button
              variant="link"
              className="min-h-11"
              onClick={() => void membership.refetch()}
            >
              Muat ulang preferensi
            </Button>
          ) : (
            <p role="status" className="text-muted-foreground">
              Memuat preferensi…
            </p>
          )}
          {saveReminders.isError && (
            <p role="alert" className="text-destructive">
              Preferensi belum tersimpan. Coba lagi.
            </p>
          )}
          {!emailVerified && (
            <div className="space-y-2 border-t border-border pt-4">
              <p className="text-muted-foreground">
                Verifikasi email untuk menerima pengingat Nakama.
              </p>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={verification === "pending" || verification === "sent"}
                onClick={() => void sendVerification()}
              >
                {verification === "pending"
                  ? "Mengirim…"
                  : "Kirim email verifikasi"}
              </Button>
              {verification === "sent" && (
                <p role="status">Tautan verifikasi dikirim ke {userEmail}.</p>
              )}
              {verification === "error" && (
                <p role="alert" className="text-destructive">
                  Email verifikasi belum terkirim. Coba lagi.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {activeSubTab === "transactions" && (
        <div className="max-w-2xl space-y-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-serif text-xl font-bold">Riwayat Transaksi</h2>

            <div
              role="group"
              aria-label="Filter tipe transaksi"
              className="inline-flex items-center rounded-xl border border-border bg-card p-1 text-xs"
            >
              {(
                [
                  {
                    id: "all",
                    label: "Semua",
                    count: unifiedTransactions.length,
                  },
                  {
                    id: "membership",
                    label: "Iuran",
                    count: txMembershipCount,
                  },
                  {
                    id: "book",
                    label: "Buku",
                    count: txBookCount,
                  },
                ] as const
              ).map((opt) => {
                const active = txTypeFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTxTypeFilter(opt.id)}
                    className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-ring ${
                      active
                        ? "bg-foreground text-background"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span className="font-mono text-[11px] tabular-nums opacity-75">
                      {opt.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {(orders.isError || bookPurchases.isError) && !isTxError && (
            <p role="alert" className="text-xs text-muted-foreground">
              Sebagian riwayat belum termuat.{" "}
              <button
                type="button"
                onClick={() => {
                  void orders.refetch();
                  void bookPurchases.refetch();
                }}
                className="underline text-foreground cursor-pointer"
              >
                Muat ulang
              </button>
            </p>
          )}

          {isTxLoading ? (
            <p role="status" className="text-xs text-muted-foreground">
              Memuat riwayat transaksi…
            </p>
          ) : isTxError ? (
            <div
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-center space-y-2.5"
            >
              <p className="text-xs text-foreground">
                Gagal memuat riwayat transaksi.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-10 cursor-pointer"
                onClick={() => {
                  void orders.refetch();
                  void bookPurchases.refetch();
                }}
              >
                Muat ulang riwayat
              </Button>
            </div>
          ) : filteredTransactions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-xs text-muted-foreground">
              {txTypeFilter === "membership"
                ? "Belum ada pembayaran iuran keanggotaan."
                : txTypeFilter === "book"
                  ? "Belum ada transaksi pembelian buku."
                  : "Belum ada transaksi tercatat."}
            </div>
          ) : (
            <ul className="divide-y divide-border rounded-xl border border-border bg-card overflow-hidden">
              {filteredTransactions.map((tx) => {
                const statusColor =
                  tx.status === "paid"
                    ? "text-[var(--color-green)]"
                    : tx.status === "pending"
                      ? "text-[var(--color-accent-text)]"
                      : "text-muted-foreground";
                const rowContent = (
                  <>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground">
                          {tx.kind === "membership" ? (
                            <>
                              <Crown className="size-3" aria-hidden="true" />
                              Iuran Nakama
                            </>
                          ) : (
                            <>
                              <BookOpen className="size-3" aria-hidden="true" />
                              Pembelian Buku
                            </>
                          )}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                          {formatMembershipDate(tx.createdAt)}
                        </span>
                      </div>
                      <p className="font-semibold text-foreground truncate">
                        {tx.title}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {tx.subtitle}
                      </p>
                    </div>
                    <div className="shrink-0 text-right space-y-0.5">
                      <p className="font-mono font-bold tabular-nums text-foreground">
                        {formatRupiah(tx.priceIdr)}
                      </p>
                      <p className={`text-[11px] font-medium ${statusColor}`}>
                        {tx.statusLabel}
                      </p>
                    </div>
                  </>
                );

                return (
                  <li key={tx.key}>
                    {tx.to === "membership" ? (
                      <Link
                        to="/membership/checkout/$orderId"
                        params={{ orderId: tx.orderId }}
                        className="flex min-h-11 items-start justify-between gap-4 p-4 hover:bg-muted/60 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                      >
                        {rowContent}
                      </Link>
                    ) : (
                      <Link
                        to="/books/$slug/checkout/$purchaseId"
                        params={{
                          slug: tx.bookSlug!,
                          purchaseId: tx.orderId,
                        }}
                        className="flex min-h-11 items-start justify-between gap-4 p-4 hover:bg-muted/60 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                      >
                        {rowContent}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* QR Profile Dialog Modal */}
      <QrProfileDialog
        isOpen={isQrOpen}
        onClose={() => setIsQrOpen(false)}
        userName={userName}
        userEmail={userEmail}
        memberSince={since ?? "-"}
      />
    </div>
  );
}

function BlockedUsersSettingsRow() {
  const [open, setOpen] = useState(false);
  const blockedQuery = useBlockedUsers(open);
  const unblockMutation = useUnblockUserAccount();
  const [unblockingId, setUnblockingId] = useState<string | null>(null);

  const handleUnblock = async (userId: string) => {
    setUnblockingId(userId);
    try {
      await unblockMutation.mutateAsync(userId);
    } finally {
      setUnblockingId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start pt-2 border-t border-border/40">
      <span className="sm:col-span-3 text-muted-foreground sm:pt-1">
        Akun Diblokir
      </span>
      <div className="sm:col-span-9 space-y-3 font-sans">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            Kelola daftar pengguna yang Anda blokir dari beranda dan kolom
            diskusi.
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={open}
            onClick={() => setOpen((prev) => !prev)}
            className="min-h-10 cursor-pointer gap-1.5"
          >
            <Ban className="size-3.5" aria-hidden="true" />
            <span>{open ? "Tutup Daftar" : "Kelola Akun Diblokir"}</span>
          </Button>
        </div>

        {open && (
          <div className="rounded-xl border border-border bg-card p-3.5 space-y-2 text-xs">
            {blockedQuery.isLoading ? (
              <p className="py-3 text-center text-muted-foreground">
                Memuat daftar akun diblokir…
              </p>
            ) : blockedQuery.isError ? (
              <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-destructive">
                <span>Gagal memuat daftar akun diblokir.</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void blockedQuery.refetch()}
                >
                  Coba Lagi
                </Button>
              </div>
            ) : (blockedQuery.data ?? []).length === 0 ? (
              <p className="py-3 text-center text-muted-foreground">
                Belum ada akun yang Anda blokir.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {(blockedQuery.data ?? []).map((item) => (
                  <li
                    key={item.userId}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground truncate">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {item.username
                          ? `@${item.username}`
                          : "Pembaca AnzaBook"}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={unblockingId === item.userId}
                      onClick={() => void handleUnblock(item.userId)}
                      className="min-h-9 shrink-0 cursor-pointer"
                    >
                      {unblockingId === item.userId
                        ? "Membuka…"
                        : "Buka Blokir"}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
