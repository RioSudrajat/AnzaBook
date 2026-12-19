import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  Lock,
  LogIn,
  Mail,
  MailCheck,
  RotateCw,
  User,
  X,
} from "lucide-react";
import type { AuthCapabilitiesDto } from "@starter/shared/types";
import { apiFetch } from "@/lib/api/client";
import { authClient } from "@/lib/auth-client";
import {
  AuthAlert,
  AuthCard,
  GoogleBrandIcon,
  IconInput,
} from "@/components/auth-card";
import { OtpInput } from "@/components/otp-input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { siteConfig } from "@/config/site";

// Mirrors apps/api/src/lib/auth.ts emailOTP({ expiresIn: 300 }).
const OTP_EXPIRY_MS = 5 * 60_000;
const OTP_RESEND_COOLDOWN_MS = 45_000;
const STEP_EASE = [0.22, 1, 0.36, 1] as const;

function formatMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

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

function translateAuthError(
  raw?: string | null,
  code?: string | null,
  fallback?: string,
): string {
  const fallbackMsg =
    fallback ?? "Terjadi kendala saat memproses permintaan. Coba lagi.";
  const upperCode = (code ?? "").toUpperCase();
  if (upperCode === "TOO_MANY_ATTEMPTS") {
    return "Percobaan kode sudah melampaui batas. Kode ini dibatalkan, silakan minta kode baru.";
  }
  if (upperCode === "OTP_EXPIRED") {
    return "Kode verifikasi sudah kedaluwarsa. Silakan minta kode baru.";
  }
  if (upperCode === "INVALID_OTP") {
    return "Kode verifikasi belum cocok. Periksa kembali 6 digit di email Anda.";
  }
  if (!raw) return fallbackMsg;
  const lower = raw.toLowerCase();
  if (lower.includes("too many attempts")) {
    return "Percobaan kode sudah melampaui batas. Kode ini dibatalkan, silakan minta kode baru.";
  }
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
    return "Format alamat email belum valid. Contoh: nama@contoh.id.";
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
  const [otpExpiresAt, setOtpExpiresAt] = useState<number | null>(null);
  const [resendAvailableAt, setResendAvailableAt] = useState<number | null>(
    null,
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [otpInvalidated, setOtpInvalidated] = useState(false);
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [legalDialog, setLegalDialog] = useState<"terms" | "privacy" | null>(
    null,
  );
  const legalDialogRef = useRef<HTMLDialogElement>(null);
  const otpInputRef = useRef<HTMLInputElement>(null);
  const oauthPendingRef = useRef(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [error, setError] = useState(() =>
    translateSocialAuthError(socialError),
  );

  const onOtpVerifyStep = authMethod === "otp" && otpStep === "verify";
  const expirySecondsLeft =
    otpExpiresAt !== null
      ? Math.max(0, Math.ceil((otpExpiresAt - nowMs) / 1000))
      : 0;
  const resendSecondsLeft =
    resendAvailableAt !== null
      ? Math.max(0, Math.ceil((resendAvailableAt - nowMs) / 1000))
      : 0;
  const otpExpired =
    onOtpVerifyStep && otpExpiresAt !== null && expirySecondsLeft <= 0;
  const otpExpiringSoon =
    onOtpVerifyStep &&
    !otpExpired &&
    expirySecondsLeft > 0 &&
    expirySecondsLeft <= 60;

  // Wall-clock tick keeps countdowns accurate across mobile/desktop tab switches.
  useEffect(() => {
    if (!onOtpVerifyStep) return;
    const syncNow = () => setNowMs(Date.now());
    syncNow();
    const timer = window.setInterval(syncNow, 500);
    window.addEventListener("focus", syncNow);
    document.addEventListener("visibilitychange", syncNow);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", syncNow);
      document.removeEventListener("visibilitychange", syncNow);
    };
  }, [onOtpVerifyStep, otpExpiresAt, resendAvailableAt]);

  useEffect(() => {
    if (!onOtpVerifyStep) return;
    const frame = window.requestAnimationFrame(() => {
      otpInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [onOtpVerifyStep]);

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
        const errCode = (result.error as { code?: string }).code;
        setError(
          translateAuthError(
            result.error.message,
            errCode,
            "Gagal mengirim kode verifikasi. Periksa alamat email Anda lalu coba lagi.",
          ),
        );
        return;
      }
      const sentAt = Date.now();
      setEmail(trimmed);
      setOtpCode("");
      setOtpInvalidated(false);
      setOtpStep("verify");
      setNowMs(sentAt);
      setOtpExpiresAt(sentAt + OTP_EXPIRY_MS);
      setResendAvailableAt(sentAt + OTP_RESEND_COOLDOWN_MS);
      setStatusMessage(
        "Kode 6 digit baru telah dikirim. Periksa kotak masuk atau folder spam.",
      );
      window.requestAnimationFrame(() => otpInputRef.current?.focus());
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
    if (otpExpired || otpInvalidated) {
      setError("Kode verifikasi sudah tidak berlaku. Kirim ulang kode baru.");
      return;
    }
    const cleanedOtp = otpCode.replace(/\D/g, "").slice(0, 6);
    if (cleanedOtp.length !== 6) {
      setError("Masukkan 6 digit kode verifikasi dari email Anda.");
      otpInputRef.current?.focus();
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
        const errCode = (
          (result.error as { code?: string }).code ?? ""
        ).toUpperCase();
        const rawMessage = (result.error.message ?? "").toLowerCase();
        if (
          errCode === "TOO_MANY_ATTEMPTS" ||
          errCode === "OTP_EXPIRED" ||
          rawMessage.includes("too many attempts") ||
          rawMessage.includes("expired")
        ) {
          setOtpInvalidated(true);
        }
        setError(
          translateAuthError(
            result.error.message,
            errCode,
            "Kode verifikasi tidak valid atau sudah kedaluwarsa. Minta kode baru lalu coba lagi.",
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
        const errCode = (result.error as { code?: string }).code;
        setError(
          translateAuthError(
            result.error.message,
            errCode,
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

  const cardIcon = onOtpVerifyStep ? (
    <MailCheck className="size-6" aria-hidden="true" />
  ) : signingUp ? (
    <BookOpen className="size-6" aria-hidden="true" />
  ) : (
    <LogIn className="size-6" aria-hidden="true" />
  );

  const cardTitle = onOtpVerifyStep
    ? "Masukkan kode verifikasi"
    : signingUp
      ? "Buat akun Anda"
      : "Masuk ke AnzaBook";

  const cardDescription = onOtpVerifyStep ? (
    <>
      Kode 6 digit dikirim ke{" "}
      <span className="font-medium text-[var(--color-ink)]">{email}</span>.
      Periksa kotak masuk atau folder spam.
    </>
  ) : signingUp ? (
    "Simpan bacaan, buat catatan tepi, dan ikut diskusi komunitas pembaca."
  ) : (
    "Lanjutkan bacaan, sorotan, dan koleksi buku pribadi Anda."
  );

  const termsCheckbox = (checkboxId: string) => (
    <div className="flex items-start gap-2.5 text-xs leading-5 text-[var(--color-muted)]">
      <input
        id={checkboxId}
        type="checkbox"
        checked={acceptedTerms}
        onChange={(e) => {
          setAcceptedTerms(e.target.checked);
          if (error) setError("");
        }}
        className="mt-0.5 size-4 shrink-0 cursor-pointer rounded border-[var(--color-rule)] accent-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
        required
      />
      <label htmlFor={checkboxId} className="cursor-pointer">
        Saya menyetujui{" "}
        <button
          type="button"
          onClick={() => setLegalDialog("terms")}
          className="cursor-pointer rounded-sm font-medium text-[var(--color-ink)] underline underline-offset-4 hover:text-[var(--color-accent-text)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
        >
          Ketentuan Penggunaan
        </button>{" "}
        dan{" "}
        <button
          type="button"
          onClick={() => setLegalDialog("privacy")}
          className="cursor-pointer rounded-sm font-medium text-[var(--color-ink)] underline underline-offset-4 hover:text-[var(--color-accent-text)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
        >
          Kebijakan Privasi
        </button>{" "}
        AnzaBook.
      </label>
    </div>
  );

  const markTouched = (field: string) =>
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));

  const emailInvalid =
    Boolean(touched.email) &&
    email.trim().length > 0 &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const cardFooter = onOtpVerifyStep ? undefined : (
    <>
      {signingUp ? "Sudah punya akun?" : "Belum punya akun?"}{" "}
      <Link
        className="rounded-sm font-semibold text-[var(--color-ink)] underline underline-offset-4 transition-colors hover:text-[var(--color-accent-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
        to={signingUp ? "/sign-in" : "/sign-up"}
        search={{ redirect: redirectTo }}
      >
        {signingUp ? "Masuk" : "Buat akun"}
      </Link>
    </>
  );

  return (
    <AuthCard
      icon={cardIcon}
      title={cardTitle}
      description={cardDescription}
      footer={cardFooter}
    >
      <div className="space-y-4">
        {!signingUp && resetSuccess && !onOtpVerifyStep && (
          <AuthAlert tone="success" icon={<CheckCircle2 className="size-4" />}>
            Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru
            Anda.
          </AuthAlert>
        )}

        {statusMessage && !onOtpVerifyStep && (
          <AuthAlert tone="info" icon={<MailCheck className="size-4" />}>
            {statusMessage}
          </AuthAlert>
        )}

        <AnimatePresence mode="wait" initial={false}>
          {authMethod === "otp" && otpStep === "email" && (
            <motion.form
              key="otp-email"
              initial={{ opacity: 0.85, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: STEP_EASE }}
              onSubmit={onSubmitOtpEmail}
              className="space-y-4"
              aria-busy={pending}
              aria-describedby={error ? "auth-error" : undefined}
            >
              <fieldset disabled={pending} className="space-y-4">
                <legend className="sr-only">
                  {signingUp
                    ? "Daftar dengan kode OTP email"
                    : "Masuk dengan kode OTP email"}
                </legend>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label
                      htmlFor="email"
                      className="text-sm font-medium text-[var(--color-ink)]"
                    >
                      Email Anda
                    </Label>
                    <span
                      id="email-hint"
                      className="text-xs text-[var(--color-muted)]"
                    >
                      Kode berlaku 5 menit
                    </span>
                  </div>
                  <IconInput
                    id="email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError("");
                    }}
                    onBlur={() => markTouched("email")}
                    autoComplete="email"
                    spellCheck={false}
                    autoCorrect="off"
                    autoCapitalize="none"
                    enterKeyHint="done"
                    placeholder="nama@contoh.id"
                    aria-invalid={emailInvalid ? "true" : "false"}
                    aria-describedby={
                      emailInvalid
                        ? "email-hint email-format-error"
                        : "email-hint"
                    }
                    leadingIcon={<Mail className="size-4" />}
                    required
                    maxLength={254}
                  />
                  {emailInvalid && (
                    <p
                      id="email-format-error"
                      className="text-xs font-medium text-destructive"
                    >
                      Gunakan format email yang valid, misalnya nama@contoh.id.
                    </p>
                  )}
                </div>

                {signingUp && termsCheckbox("auth-terms-otp")}

                {error && (
                  <AuthAlert
                    id="auth-error"
                    tone="error"
                    icon={<AlertCircle className="size-4" />}
                  >
                    {error}
                  </AuthAlert>
                )}

                <Button
                  className="h-12 w-full rounded-[10px] bg-[var(--color-ink)] text-[var(--color-paper)] shadow-[0_8px_18px_-10px_oklch(18%_0.006_60/0.45)] hover:bg-[var(--color-ink-2)]"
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
                  {pending
                    ? "Mengirim kode…"
                    : signingUp
                      ? "Kirim kode verifikasi"
                      : "Kirim kode masuk"}
                  {!pending && <ArrowRight aria-hidden="true" />}
                </Button>
              </fieldset>
            </motion.form>
          )}

          {authMethod === "otp" && otpStep === "verify" && (
            <motion.form
              key="otp-verify"
              initial={{ opacity: 0.85, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: STEP_EASE }}
              onSubmit={onSubmitOtpVerify}
              className="space-y-4"
              aria-busy={pending}
              aria-describedby={error ? "auth-error" : undefined}
            >
              <fieldset disabled={pending} className="space-y-4">
                <legend className="sr-only">Verifikasi kode OTP 6 digit</legend>

                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label
                      htmlFor="otp-code"
                      className="text-sm font-medium text-[var(--color-ink)]"
                    >
                      Kode Verifikasi 6 Digit
                    </Label>
                    {otpExpiresAt !== null && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums ${
                          otpExpired || otpInvalidated
                            ? "border-destructive/30 bg-destructive/8 text-destructive"
                            : otpExpiringSoon
                              ? "border-[var(--color-accent)]/45 bg-[var(--color-accent-soft)] text-[var(--color-accent-text)]"
                              : "border-[var(--color-rule)] bg-[var(--color-paper-3)]/60 text-[var(--color-ink-2)]"
                        }`}
                      >
                        <Clock className="size-3" aria-hidden="true" />
                        {otpInvalidated
                          ? "Dibatalkan"
                          : otpExpired
                            ? "Kedaluwarsa"
                            : `Berlaku ${formatMmSs(expirySecondsLeft)}`}
                      </span>
                    )}
                  </div>

                  <p
                    id="otp-format-hint"
                    className="text-xs leading-5 text-[var(--color-muted)]"
                  >
                    Ketik atau tempel 6 angka dari email Anda.
                  </p>

                  <OtpInput
                    id="otp-code"
                    value={otpCode}
                    onChange={(next) => {
                      setOtpCode(next);
                      if (error) setError("");
                    }}
                    invalid={Boolean(error) || otpExpired || otpInvalidated}
                    disabled={pending || otpExpired || otpInvalidated}
                    describedBy={
                      error ? "otp-format-hint auth-error" : "otp-format-hint"
                    }
                    inputRef={otpInputRef}
                  />
                </div>

                {(otpExpired || otpInvalidated) && !error && (
                  <AuthAlert tone="warning" icon={<Clock className="size-4" />}>
                    Kode ini sudah kedaluwarsa. Klik{" "}
                    <strong className="font-semibold">Kirim ulang kode</strong>{" "}
                    untuk mendapatkan kode baru.
                  </AuthAlert>
                )}

                {error && (
                  <AuthAlert
                    id="auth-error"
                    tone="error"
                    icon={<AlertCircle className="size-4" />}
                  >
                    {error}
                  </AuthAlert>
                )}

                <Button
                  className="h-12 w-full rounded-[10px] bg-[var(--color-ink)] text-[var(--color-paper)] shadow-[0_8px_18px_-10px_oklch(18%_0.006_60/0.45)] hover:bg-[var(--color-ink-2)]"
                  type="submit"
                  size="lg"
                  disabled={pending || otpExpired || otpInvalidated}
                >
                  {pending ? (
                    <LoaderCircle
                      className="animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                  ) : null}
                  {pending
                    ? "Memverifikasi…"
                    : otpExpired || otpInvalidated
                      ? "Kode tidak berlaku"
                      : "Verifikasi & Masuk"}
                  {!pending && !otpExpired && !otpInvalidated && (
                    <ArrowRight aria-hidden="true" />
                  )}
                </Button>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setOtpStep("email");
                      setOtpCode("");
                      setOtpExpiresAt(null);
                      setOtpInvalidated(false);
                      setError("");
                      setStatusMessage("");
                    }}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-1 font-medium text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] cursor-pointer"
                  >
                    <ArrowLeft className="size-3.5" aria-hidden="true" />
                    Ganti email
                  </button>
                  <button
                    type="button"
                    disabled={resendSecondsLeft > 0 || pending}
                    onClick={() => void requestOtp(email)}
                    className={`inline-flex min-h-11 items-center gap-1.5 rounded-md px-1 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer ${
                      otpExpired || otpInvalidated
                        ? "text-[var(--color-accent-text)] underline underline-offset-4"
                        : "text-[var(--color-ink)] underline underline-offset-4 disabled:no-underline"
                    }`}
                  >
                    <RotateCw className="size-3.5" aria-hidden="true" />
                    {resendSecondsLeft > 0
                      ? `Kirim ulang (${resendSecondsLeft}d)`
                      : "Kirim ulang kode"}
                  </button>
                </div>
              </fieldset>
            </motion.form>
          )}

          {authMethod === "password" && (
            <motion.form
              key="password-form"
              initial={{ opacity: 0.85, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: STEP_EASE }}
              onSubmit={onSubmitPassword}
              className="space-y-4"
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
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="name"
                      className="text-sm font-medium text-[var(--color-ink)]"
                    >
                      Nama
                    </Label>
                    <IconInput
                      id="name"
                      name="name"
                      autoComplete="name"
                      enterKeyHint="next"
                      placeholder="Contoh: Raka Pratama"
                      leadingIcon={<User className="size-4" />}
                      required
                      minLength={1}
                      maxLength={100}
                      pattern=".*\S.*"
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label
                    htmlFor="email-password"
                    className="text-sm font-medium text-[var(--color-ink)]"
                  >
                    Email
                  </Label>
                  <IconInput
                    id="email-password"
                    name="email"
                    type="email"
                    defaultValue={email}
                    autoComplete="username"
                    spellCheck={false}
                    autoCorrect="off"
                    autoCapitalize="none"
                    enterKeyHint="next"
                    placeholder="nama@contoh.id"
                    leadingIcon={<Mail className="size-4" />}
                    required
                    maxLength={254}
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label
                      htmlFor="password"
                      className="text-sm font-medium text-[var(--color-ink)]"
                    >
                      Kata sandi
                    </Label>
                    {!signingUp && (
                      <Link
                        to="/forgot-password"
                        search={{ redirect: redirectTo }}
                        className="rounded-sm py-0.5 text-xs font-medium text-[var(--color-muted)] underline underline-offset-4 transition-colors hover:text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
                      >
                        Lupa kata sandi?
                      </Link>
                    )}
                  </div>
                  <IconInput
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={
                      signingUp ? "new-password" : "current-password"
                    }
                    enterKeyHint="done"
                    placeholder={
                      signingUp
                        ? "Minimal 8 karakter"
                        : "Masukkan kata sandi Anda"
                    }
                    leadingIcon={<Lock className="size-4" />}
                    trailing={
                      <>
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
                          className="absolute right-0.5 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
                        >
                          {showPassword ? (
                            <EyeOff className="size-4" aria-hidden="true" />
                          ) : (
                            <Eye className="size-4" aria-hidden="true" />
                          )}
                        </button>
                        <span id="password-toggle-warning" className="sr-only">
                          Peringatan: tombol ini menampilkan kata sandi di
                          layar.
                        </span>
                      </>
                    }
                    required
                    minLength={8}
                    maxLength={128}
                    aria-describedby={signingUp ? "password-hint" : undefined}
                  />
                  {signingUp && (
                    <p
                      id="password-hint"
                      className="text-xs text-[var(--color-muted)]"
                    >
                      Gunakan minimal 8 karakter. Anda boleh menempel dari
                      pengelola sandi.
                    </p>
                  )}
                </div>

                {signingUp && termsCheckbox("auth-terms-password")}

                {error && (
                  <AuthAlert
                    id="auth-error"
                    tone="error"
                    icon={<AlertCircle className="size-4" />}
                  >
                    {error}
                  </AuthAlert>
                )}

                <Button
                  className="h-12 w-full rounded-[10px] bg-[var(--color-ink)] text-[var(--color-paper)] shadow-[0_8px_18px_-10px_oklch(18%_0.006_60/0.45)] hover:bg-[var(--color-ink-2)]"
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
            </motion.form>
          )}
        </AnimatePresence>

        {!onOtpVerifyStep && (googleEnabled || passwordEnabled) && (
          <>
            <div className="flex items-center gap-3 pt-1 text-xs text-[var(--color-muted)]">
              <span
                className="h-px flex-1 border-b border-dotted border-[var(--color-rule)]"
                aria-hidden="true"
              />
              <span>
                {signingUp ? "atau daftar dengan" : "atau masuk dengan"}
              </span>
              <span
                className="h-px flex-1 border-b border-dotted border-[var(--color-rule)]"
                aria-hidden="true"
              />
            </div>

            <div className="space-y-2.5">
              {googleEnabled && (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  disabled={pending}
                  onClick={signInWithGoogle}
                  className="h-12 w-full rounded-[10px] border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink)] shadow-[0_1px_2px_oklch(18%_0.006_60/0.05)] hover:bg-[var(--color-paper-3)]/60"
                >
                  <GoogleBrandIcon className="size-[18px]" />
                  <span>Lanjutkan dengan Google</span>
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
                    setOtpExpiresAt(null);
                    setOtpInvalidated(false);
                    setError("");
                    setStatusMessage("");
                  }}
                  className="h-11 w-full rounded-[10px] text-sm font-medium text-[var(--color-muted)] hover:bg-[var(--color-paper-3)]/60 hover:text-[var(--color-ink)]"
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
      </div>

      <dialog
        ref={legalDialogRef}
        aria-labelledby="auth-legal-dialog-title"
        onCancel={() => setLegalDialog(null)}
        onClick={(event) => {
          if (event.target === legalDialogRef.current) setLegalDialog(null);
        }}
        className="m-auto w-[min(92vw,480px)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 text-[var(--color-ink)] shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-xs"
      >
        {legalDialog && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h2
                id="auth-legal-dialog-title"
                className="font-serif text-xl font-semibold"
              >
                {legalDialog === "terms"
                  ? "Ketentuan Penggunaan"
                  : "Kebijakan Privasi Pembaca"}
              </h2>
              <button
                type="button"
                onClick={() => setLegalDialog(null)}
                aria-label="Tutup"
                className="inline-flex size-10 cursor-pointer items-center justify-center rounded-lg text-[var(--color-muted)] transition-colors hover:bg-[var(--color-paper-3)] hover:text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            {legalDialog === "terms" ? (
              <div className="space-y-2.5 text-sm leading-relaxed text-[var(--color-muted)]">
                <p>
                  <strong className="text-[var(--color-ink)]">
                    1. Lisensi Bacaan Personal:
                  </strong>{" "}
                  Naskah digital disediakan untuk penggunaan pribadi dan kajian
                  pendidikan. Penggandaan massal tanpa izin tidak diperkenankan.
                </p>
                <p>
                  <strong className="text-[var(--color-ink)]">
                    2. Etika Diskusi &amp; Komunitas:
                  </strong>{" "}
                  Setiap anggota wajib menjaga ruang diskusi literasi tetap
                  konstruktif, bebas pelecehan, dan menghargai hak cipta.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 text-sm leading-relaxed text-[var(--color-muted)]">
                <p>
                  <strong className="text-[var(--color-ink)]">
                    1. Privasi Data Pembaca:
                  </strong>{" "}
                  Kami tidak menjual data pribadi atau riwayat membaca Anda ke
                  jaringan iklan pihak ketiga.
                </p>
                <p>
                  <strong className="text-[var(--color-ink)]">
                    2. Sorotan &amp; Catatan Pribadi:
                  </strong>{" "}
                  Sorotan buku dan catatan tepi bersifat privat kecuali Anda
                  memilih membagikannya secara publik.
                </p>
              </div>
            )}
            <div className="flex items-center justify-between gap-3 pt-2">
              <Link
                to={legalDialog === "terms" ? "/terms" : "/privacy"}
                className="text-xs font-medium text-[var(--color-accent-text)] underline underline-offset-4"
              >
                Baca selengkapnya
              </Link>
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
    </AuthCard>
  );
}
