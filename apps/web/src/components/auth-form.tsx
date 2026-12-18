import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  Mail,
  X,
} from "lucide-react";
import type { AuthCapabilitiesDto } from "@starter/shared/types";
import { apiFetch } from "@/lib/api/client";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { siteConfig } from "@/config/site";

function translateSocialAuthError(code?: string): string {
  if (!code) return "";
  const normalized = code.trim().toLowerCase();
  if (normalized === "access_denied") {
    return "Proses masuk dengan Google dibatalkan. Coba lagi atau gunakan kode OTP email.";
  }
  if (normalized === "account_not_linked") {
    return "Akun email ini belum dapat ditautkan otomatis ke Google. Masuk dulu dengan kode OTP email lalu tautkan Google dari Pengaturan.";
  }
  if (normalized === "unable_to_create_user") {
    return "Akun baru belum dapat dibuat melalui Google saat ini. Coba lagi atau gunakan kode OTP email.";
  }
  if (
    normalized === "state_mismatch" ||
    normalized === "invalid_callback_request" ||
    normalized === "oauth_code_verification_failed"
  ) {
    return "Sesi verifikasi Google sudah kedaluwarsa. Silakan ulangi proses masuk.";
  }
  if (normalized === "banned") {
    return "Akun ini sedang dinonaktifkan. Hubungi tim dukungan AnzaBook.";
  }
  return "Masuk dengan Google gagal. Coba lagi atau gunakan kode OTP email.";
}

function translateAuthError(raw?: string | null, fallback?: string): string {
  const fallbackMsg =
    fallback ?? "Terjadi kendala saat memproses permintaan. Coba lagi.";
  if (!raw) return fallbackMsg;
  const lower = raw.toLowerCase();
  if (lower.includes("already exists") || lower.includes("already in use")) {
    return "Alamat email ini sudah terdaftar. Silakan masuk dengan akun Anda.";
  }
  if (
    lower.includes("invalid email or password") ||
    lower.includes("invalid password")
  ) {
    return "Email atau kata sandi belum cocok. Periksa kembali lalu coba lagi.";
  }
  if (lower.includes("invalid email")) {
    return "Format alamat email belum valid. Periksa kembali lalu coba lagi.";
  }
  if (lower.includes("too many") || lower.includes("rate limit")) {
    return "Terlalu banyak percobaan dalam waktu singkat. Tunggu sebentar lalu coba lagi.";
  }
  if (lower.includes("expired") || lower.includes("invalid otp")) {
    return "Kode verifikasi tidak valid atau sudah kedaluwarsa. Minta kode baru lalu coba lagi.";
  }
  if (lower.includes("banned")) {
    return "Akun ini sedang dinonaktifkan. Hubungi tim dukungan AnzaBook.";
  }
  if (lower.includes("password is too short")) {
    return "Kata sandi minimal 8 karakter.";
  }
  return raw;
}

export function AuthForm({
  mode,
  redirectTo,
  socialError,
  resetSuccess,
}: {
  mode: "sign-in" | "sign-up";
  redirectTo?: string;
  socialError?: string;
  resetSuccess?: boolean;
}) {
  const signingUp = mode === "sign-up";
  const router = useRouter();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: authCapabilities } = useQuery({
    queryKey: ["auth", "capabilities"],
    queryFn: async () => {
      try {
        const res = await apiFetch<{ data: AuthCapabilitiesDto }>(
          "/api/health/auth-config",
        );
        return res.data;
      } catch {
        return {
          googleEnabled: true,
          passwordEnabled: true,
          emailOtpEnabled: true,
        };
      }
    },
    staleTime: 5 * 60_000,
    retry: false,
  });
  const googleEnabled = authCapabilities?.googleEnabled ?? true;
  const passwordEnabled = authCapabilities?.passwordEnabled ?? true;

  const [authMethod, setAuthMethod] = useState<"otp" | "password">("otp");
  const [otpStep, setOtpStep] = useState<"email" | "verify">("email");
  const [email, setEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [legalDialog, setLegalDialog] = useState<"terms" | "privacy" | null>(
    null,
  );
  const legalDialogRef = useRef<HTMLDialogElement>(null);
  const oauthPendingRef = useRef(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [error, setError] = useState(() =>
    translateSocialAuthError(socialError),
  );

  const isCoolingDown = resendCooldown > 0;
  useEffect(() => {
    if (!isCoolingDown) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isCoolingDown]);

  useEffect(() => {
    const resetOAuthPending = () => {
      if (oauthPendingRef.current) {
        oauthPendingRef.current = false;
        setPending(false);
      }
    };
    window.addEventListener("focus", resetOAuthPending);
    window.addEventListener("pageshow", resetOAuthPending);
    return () => {
      window.removeEventListener("focus", resetOAuthPending);
      window.removeEventListener("pageshow", resetOAuthPending);
    };
  }, []);

  useEffect(() => {
    const dialog = legalDialogRef.current;
    if (!dialog) return;
    if (legalDialog && !dialog.open) {
      dialog.showModal();
    } else if (!legalDialog && dialog.open) {
      dialog.close();
    }
  }, [legalDialog]);

  async function completeSessionRedirect() {
    queryClient.clear();
    await router.invalidate();
    await navigate({
      href: redirectTo ?? siteConfig.homePath,
      replace: true,
    });
  }

  async function signInWithGoogle() {
    if (signingUp && !acceptedTerms) {
      setError("Centang persetujuan Ketentuan Penggunaan terlebih dahulu.");
      return;
    }
    oauthPendingRef.current = true;
    setPending(true);
    setError("");
    setStatusMessage("");
    const errorUrl = new URL(
      signingUp ? "/sign-up" : "/sign-in",
      window.location.origin,
    );
    if (redirectTo) errorUrl.searchParams.set("redirect", redirectTo);
    try {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: new URL(
          redirectTo ?? siteConfig.homePath,
          window.location.origin,
        ).href,
        errorCallbackURL: errorUrl.href,
      });
      if (result.error) throw new Error("Google sign-in unavailable");
    } catch {
      oauthPendingRef.current = false;
      setError(
        passwordEnabled
          ? "Masuk dengan Google belum tersedia atau gagal. Gunakan kode OTP email atau kata sandi."
          : "Masuk dengan Google belum tersedia atau gagal. Gunakan kode OTP email.",
      );
      setPending(false);
    }
  }

  async function requestOtp(targetEmail: string) {
    const trimmed = targetEmail.trim().toLowerCase();
    if (!trimmed) {
      setError("Masukkan alamat email terlebih dahulu.");
      return;
    }
    if (signingUp && !acceptedTerms) {
      setError("Centang persetujuan Ketentuan Penggunaan terlebih dahulu.");
      return;
    }
    setPending(true);
    setError("");
    setStatusMessage("");
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email: trimmed,
        type: "sign-in",
      });
      if (result.error) {
        setError(
          translateAuthError(
            result.error.message,
            "Gagal mengirim kode OTP. Periksa alamat email Anda lalu coba lagi.",
          ),
        );
        return;
      }
      setEmail(trimmed);
      setOtpCode("");
      setOtpStep("verify");
      setResendCooldown(45);
      setStatusMessage(
        `Kode 6 digit telah dikirim ke ${trimmed}. Periksa kotak masuk atau folder spam.`,
      );
    } catch {
      setError(
        "Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.",
      );
    } finally {
      setPending(false);
    }
  }

  async function onSubmitOtpEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    await requestOtp(email);
  }

  async function onSubmitOtpVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const cleanedOtp = otpCode.replace(/\D/g, "").slice(0, 6);
    if (cleanedOtp.length !== 6) {
      setError("Masukkan 6 digit kode verifikasi dari email Anda.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const result = await authClient.signIn.emailOtp({
        email: email.trim().toLowerCase(),
        otp: cleanedOtp,
      });
      if (result.error) {
        setError(
          "Kode verifikasi tidak valid atau sudah kedaluwarsa. Minta kode baru lalu coba lagi.",
        );
        return;
      }
      await completeSessionRedirect();
    } catch {
      setError(
        "Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.",
      );
    } finally {
      setPending(false);
    }
  }

  async function onSubmitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (signingUp && !acceptedTerms) {
      setError("Centang persetujuan Ketentuan Penggunaan terlebih dahulu.");
      return;
    }
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    setStatusMessage("");
    try {
      const credentials = {
        email: String(data.get("email")).trim(),
        password: String(data.get("password")),
      };
      const result = signingUp
        ? await authClient.signUp.email({
            ...credentials,
            name: String(data.get("name")).trim(),
          })
        : await authClient.signIn.email(credentials);
      if (result.error) {
        setError(
          translateAuthError(
            result.error.message,
            signingUp
              ? "Akun belum dapat dibuat. Periksa data Anda lalu coba lagi."
              : "Email atau kata sandi belum cocok. Periksa kembali lalu coba lagi.",
          ),
        );
        return;
      }
      await completeSessionRedirect();
    } catch {
      setError(
        "Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="w-full max-w-sm">
      <p className="mb-2 text-sm font-medium text-primary">
        {signingUp ? "Mulai membaca di AnzaBook" : "Selamat datang kembali"}
      </p>
      <h1 className="font-serif text-3xl font-semibold tracking-tight">
        {signingUp ? "Buat akun Anda" : "Masuk ke AnzaBook"}
      </h1>
      <p className="mt-2.5 text-sm leading-6 text-muted-foreground">
        {signingUp ? "Sudah punya akun?" : "Baru pertama kali di sini?"}{" "}
        <Link
          className="rounded-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          to={signingUp ? "/sign-in" : "/sign-up"}
          search={{ redirect: redirectTo }}
        >
          {signingUp ? "Masuk" : "Buat akun"}
        </Link>
      </p>

      {!signingUp && resetSuccess && (
        <p
          role="status"
          className="mt-5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm leading-6 text-emerald-700 dark:text-emerald-300"
        >
          Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru
          Anda.
        </p>
      )}

      {statusMessage && (
        <p
          role="status"
          aria-live="polite"
          className="mt-5 rounded-lg border border-border bg-muted/50 p-3 text-sm leading-6 text-foreground"
        >
          {statusMessage}
        </p>
      )}

      {authMethod === "otp" && otpStep === "email" && (
        <form
          onSubmit={onSubmitOtpEmail}
          className="mt-7 space-y-4"
          aria-busy={pending}
          aria-describedby={error ? "auth-error" : undefined}
        >
          <fieldset disabled={pending} className="space-y-4">
            <legend className="sr-only">
              {signingUp
                ? "Daftar dengan kode OTP email"
                : "Masuk dengan kode OTP email"}
            </legend>
            <div className="space-y-2">
              <Label htmlFor="email">Email Anda</Label>
              <Input
                id="email"
                name="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                spellCheck={false}
                enterKeyHint="done"
                placeholder="nama@email.com"
                required
                maxLength={254}
                className="h-11"
              />
            </div>

            {signingUp && (
              <div className="flex items-start gap-2.5 text-xs leading-5 text-muted-foreground">
                <input
                  id="auth-terms-otp"
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 size-4 rounded border-border accent-primary shrink-0 cursor-pointer"
                  required
                />
                <label htmlFor="auth-terms-otp" className="cursor-pointer">
                  Dengan membuat akun, saya menyetujui{" "}
                  <button
                    type="button"
                    onClick={() => setLegalDialog("terms")}
                    className="font-medium text-foreground underline underline-offset-4 hover:text-[var(--color-accent-text)] cursor-pointer"
                  >
                    Ketentuan Penggunaan
                  </button>{" "}
                  dan{" "}
                  <button
                    type="button"
                    onClick={() => setLegalDialog("privacy")}
                    className="font-medium text-foreground underline underline-offset-4 hover:text-[var(--color-accent-text)] cursor-pointer"
                  >
                    Kebijakan Privasi
                  </button>{" "}
                  AnzaBook.
                </label>
              </div>
            )}

            {error && (
              <p
                id="auth-error"
                role="alert"
                className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm leading-6 text-destructive"
              >
                {error}
              </p>
            )}

            <Button
              className="w-full"
              type="submit"
              size="lg"
              disabled={pending}
            >
              {pending ? (
                <LoaderCircle
                  className="animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <Mail className="size-4" aria-hidden="true" />
              )}
              {pending ? "Mengirim kode…" : "Lanjutkan"}
              {!pending && <ArrowRight aria-hidden="true" />}
            </Button>
          </fieldset>
        </form>
      )}

      {authMethod === "otp" && otpStep === "verify" && (
        <form
          onSubmit={onSubmitOtpVerify}
          className="mt-7 space-y-4"
          aria-busy={pending}
          aria-describedby={error ? "auth-error" : undefined}
        >
          <fieldset disabled={pending} className="space-y-4">
            <legend className="sr-only">Verifikasi kode OTP 6 digit</legend>
            <div className="space-y-2">
              <Label htmlFor="otp-code">Kode Verifikasi 6 Digit</Label>
              <Input
                id="otp-code"
                name="otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                value={otpCode}
                onChange={(e) =>
                  setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="123456"
                required
                className="h-12 text-center font-mono text-lg tracking-[0.35em]"
              />
            </div>

            {error && (
              <p
                id="auth-error"
                role="alert"
                className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm leading-6 text-destructive"
              >
                {error}
              </p>
            )}

            <Button
              className="w-full"
              type="submit"
              size="lg"
              disabled={pending}
            >
              {pending ? (
                <LoaderCircle
                  className="animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : null}
              {pending ? "Memverifikasi…" : "Verifikasi & Masuk"}
              {!pending && <ArrowRight aria-hidden="true" />}
            </Button>

            <div className="flex items-center justify-between gap-2 pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setOtpStep("email");
                  setOtpCode("");
                  setError("");
                  setStatusMessage("");
                }}
                className="inline-flex min-h-9 items-center gap-1 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <ArrowLeft className="size-3.5" aria-hidden="true" />
                Ganti email
              </button>
              <button
                type="button"
                disabled={resendCooldown > 0 || pending}
                onClick={() => void requestOtp(email)}
                className="min-h-9 font-medium text-foreground underline underline-offset-4 disabled:opacity-50 disabled:no-underline cursor-pointer"
              >
                {resendCooldown > 0
                  ? `Kirim ulang (${resendCooldown}d)`
                  : "Kirim ulang kode"}
              </button>
            </div>
          </fieldset>
        </form>
      )}

      {authMethod === "password" && (
        <form
          onSubmit={onSubmitPassword}
          className="mt-7 space-y-4"
          aria-busy={pending}
          aria-describedby={error ? "auth-error" : undefined}
        >
          <fieldset disabled={pending} className="space-y-4">
            <legend className="sr-only">
              {signingUp
                ? "Daftar dengan kata sandi"
                : "Masuk dengan kata sandi"}
            </legend>
            {signingUp && (
              <div className="space-y-2">
                <Label htmlFor="name">Nama</Label>
                <Input
                  id="name"
                  name="name"
                  autoComplete="name"
                  enterKeyHint="next"
                  placeholder="Nama lengkap Anda"
                  required
                  minLength={1}
                  maxLength={100}
                  pattern=".*\S.*"
                  className="h-11"
                />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="email-password">Email</Label>
              <Input
                id="email-password"
                name="email"
                type="email"
                defaultValue={email}
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                placeholder="nama@email.com"
                required
                maxLength={254}
                className="h-11"
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="password">Kata sandi</Label>
                {!signingUp && (
                  <Link
                    to="/forgot-password"
                    search={{ redirect: redirectTo }}
                    className="rounded-sm py-1 text-xs font-medium text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    Lupa kata sandi?
                  </Link>
                )}
              </div>
              <div className="relative flex items-center">
                <Input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={signingUp ? "new-password" : "current-password"}
                  enterKeyHint="done"
                  required
                  minLength={8}
                  maxLength={128}
                  aria-describedby={signingUp ? "password-hint" : undefined}
                  className="h-11 pr-12"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-pressed={showPassword}
                  aria-label={
                    showPassword
                      ? "Sembunyikan kata sandi"
                      : "Tampilkan kata sandi"
                  }
                  aria-describedby="password-toggle-warning"
                  className="absolute right-0 inline-flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
                <span id="password-toggle-warning" className="sr-only">
                  Peringatan: tombol ini menampilkan kata sandi di layar.
                </span>
              </div>
              {signingUp && (
                <p id="password-hint" className="text-xs text-muted-foreground">
                  Gunakan minimal 8 karakter.
                </p>
              )}
            </div>

            {signingUp && (
              <div className="flex items-start gap-2.5 text-xs leading-5 text-muted-foreground">
                <input
                  id="auth-terms-password"
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 size-4 rounded border-border accent-primary shrink-0 cursor-pointer"
                  required
                />
                <label htmlFor="auth-terms-password" className="cursor-pointer">
                  Dengan membuat akun, saya menyetujui{" "}
                  <button
                    type="button"
                    onClick={() => setLegalDialog("terms")}
                    className="font-medium text-foreground underline underline-offset-4 hover:text-[var(--color-accent-text)] cursor-pointer"
                  >
                    Ketentuan Penggunaan
                  </button>{" "}
                  dan{" "}
                  <button
                    type="button"
                    onClick={() => setLegalDialog("privacy")}
                    className="font-medium text-foreground underline underline-offset-4 hover:text-[var(--color-accent-text)] cursor-pointer"
                  >
                    Kebijakan Privasi
                  </button>{" "}
                  AnzaBook.
                </label>
              </div>
            )}

            {error && (
              <p
                id="auth-error"
                role="alert"
                className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm leading-6 text-destructive"
              >
                {error}
              </p>
            )}

            <Button
              className="w-full"
              type="submit"
              size="lg"
              disabled={pending}
            >
              {pending ? (
                <LoaderCircle
                  className="animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : null}
              {pending ? "Memproses…" : signingUp ? "Buat akun" : "Masuk"}
              {!pending && <ArrowRight aria-hidden="true" />}
            </Button>
          </fieldset>
        </form>
      )}

      {(googleEnabled || passwordEnabled) && (
        <>
          <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" aria-hidden="true" />
            <span>ATAU</span>
            <span className="h-px flex-1 bg-border" aria-hidden="true" />
          </div>

          <div className="space-y-2.5">
            {googleEnabled && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={pending}
                onClick={signInWithGoogle}
                className="w-full"
              >
                Lanjutkan dengan Google
              </Button>
            )}

            {passwordEnabled && (
              <Button
                type="button"
                variant="ghost"
                size="lg"
                disabled={pending}
                onClick={() => {
                  setAuthMethod((prev) =>
                    prev === "otp" ? "password" : "otp",
                  );
                  setOtpStep("email");
                  setError("");
                  setStatusMessage("");
                }}
                className="w-full text-muted-foreground hover:text-foreground"
              >
                {authMethod === "otp" ? (
                  <>
                    <KeyRound className="size-4" aria-hidden="true" />
                    {signingUp
                      ? "Daftar dengan kata sandi"
                      : "Masuk dengan kata sandi"}
                  </>
                ) : (
                  <>
                    <Mail className="size-4" aria-hidden="true" />
                    {signingUp
                      ? "Daftar dengan kode OTP email"
                      : "Masuk dengan kode OTP email"}
                  </>
                )}
              </Button>
            )}
          </div>
        </>
      )}

      <dialog
        ref={legalDialogRef}
        aria-labelledby="auth-legal-dialog-title"
        onCancel={() => setLegalDialog(null)}
        onClick={(event) => {
          if (event.target === legalDialogRef.current) setLegalDialog(null);
        }}
        className="m-auto w-[min(92vw,480px)] rounded-2xl border border-border bg-card p-6 text-foreground shadow-2xl backdrop:bg-black/70"
      >
        {legalDialog && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h2
                id="auth-legal-dialog-title"
                className="font-serif text-xl font-bold"
              >
                {legalDialog === "terms"
                  ? "Ketentuan Penggunaan"
                  : "Kebijakan Privasi Pembaca"}
              </h2>
              <button
                type="button"
                onClick={() => setLegalDialog(null)}
                aria-label="Tutup"
                className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            {legalDialog === "terms" ? (
              <div className="space-y-2.5 text-sm leading-relaxed text-muted-foreground">
                <p>
                  <strong className="text-foreground">
                    1. Lisensi Bacaan Personal:
                  </strong>{" "}
                  Naskah digital disediakan untuk penggunaan pribadi dan kajian
                  pendidikan. Penggandaan massal tanpa izin tidak diperkenankan.
                </p>
                <p>
                  <strong className="text-foreground">
                    2. Etika Diskusi &amp; Komunitas:
                  </strong>{" "}
                  Setiap anggota wajib menjaga ruang diskusi literasi tetap
                  konstruktif, bebas pelecehan, dan menghargai hak cipta.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 text-sm leading-relaxed text-muted-foreground">
                <p>
                  <strong className="text-foreground">
                    1. Privasi Data Pembaca:
                  </strong>{" "}
                  Kami tidak menjual data pribadi atau riwayat membaca Anda ke
                  jaringan iklan pihak ketiga.
                </p>
                <p>
                  <strong className="text-foreground">
                    2. Sorotan &amp; Catatan Pribadi:
                  </strong>{" "}
                  Sorotan buku dan catatan tepi bersifat privat kecuali Anda
                  memilih membagikannya secara publik.
                </p>
              </div>
            )}
            <div className="flex justify-end pt-2">
              <Button
                type="button"
                size="sm"
                onClick={() => setLegalDialog(null)}
              >
                Mengerti
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
