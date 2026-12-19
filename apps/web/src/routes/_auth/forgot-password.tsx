import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  LoaderCircle,
  Mail,
} from "lucide-react";
import { AuthAlert, AuthCard, IconInput } from "@/components/auth-card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { siteConfig } from "@/config/site";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/_auth/forgot-password")({
  head: () => ({ meta: [{ title: `Lupa Kata Sandi | ${siteConfig.name}` }] }),
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const search = Route.useSearch();
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail) return;

    setPending(true);
    setError("");

    try {
      const redirectUrl = new URL("/reset-password", window.location.origin);
      if (search.redirect) {
        redirectUrl.searchParams.set("redirect", search.redirect);
      }

      const result = await authClient.requestPasswordReset({
        email: trimmedEmail,
        redirectTo: redirectUrl.href,
      });

      if (result.error) {
        const code = (result.error as { code?: string }).code;
        if (code === "RESET_PASSWORD_DISABLED") {
          setError(
            "Layanan email pemulihan kata sandi belum diaktifkan di server. Hubungi pengelola atau masuk dengan Google.",
          );
        } else {
          setError(
            result.error.message ||
              "Permintaan reset kata sandi gagal diproses. Coba lagi sebentar.",
          );
        }
        return;
      }

      setSubmitted(true);
    } catch {
      setError(
        "Tidak dapat terhubung ke server. Periksa koneksi internet Anda dan coba lagi.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthCard
      icon={<KeyRound className="size-6" aria-hidden="true" />}
      title="Lupa kata sandi"
      description="Masukkan email akun AnzaBook Anda untuk menerima tautan pengaturan ulang kata sandi."
      footer={
        <>
          Ingat kata sandi Anda?{" "}
          <Link
            className="rounded-sm font-semibold text-[var(--color-ink)] underline underline-offset-4 transition-colors hover:text-[var(--color-accent-text)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
            to="/sign-in"
            search={{ redirect: search.redirect }}
          >
            Masuk
          </Link>
        </>
      }
    >
      {submitted ? (
        <div className="space-y-4">
          <AuthAlert tone="success" icon={<CheckCircle2 className="size-4" />}>
            <p className="font-semibold">Permintaan pemulihan dikirim</p>
            <p className="mt-1 text-[var(--color-ink-2)]">
              Jika{" "}
              <span className="font-medium text-[var(--color-ink)]">
                {email}
              </span>{" "}
              terdaftar di AnzaBook, tautan untuk membuat kata sandi baru telah
              dikirim ke email tersebut (berlaku 1 jam).
            </p>
          </AuthAlert>

          <Button
            asChild
            className="h-12 w-full rounded-[10px] bg-[var(--color-ink)] text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
            size="lg"
          >
            <Link to="/sign-in" search={{ redirect: search.redirect }}>
              <ArrowLeft aria-hidden="true" />
              Kembali ke halaman masuk
            </Link>
          </Button>
        </div>
      ) : (
        <form
          onSubmit={onSubmit}
          className="space-y-4"
          aria-busy={pending}
          aria-describedby={error ? "forgot-password-error" : undefined}
        >
          <fieldset disabled={pending} className="space-y-4">
            <legend className="sr-only">Formulir lupa kata sandi</legend>
            <div className="space-y-1.5">
              <Label
                htmlFor="forgot-email"
                className="text-sm font-medium text-[var(--color-ink)]"
              >
                Email
              </Label>
              <IconInput
                id="forgot-email"
                name="email"
                type="email"
                autoComplete="email"
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="none"
                enterKeyHint="done"
                placeholder="nama@contoh.id"
                leadingIcon={<Mail className="size-4" />}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError("");
                }}
                required
                maxLength={254}
              />
            </div>

            {error && (
              <AuthAlert
                id="forgot-password-error"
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
              {pending && (
                <LoaderCircle
                  className="animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              )}
              {pending ? "Mengirim tautan…" : "Kirim tautan reset"}
              {!pending && <ArrowRight aria-hidden="true" />}
            </Button>
          </fieldset>
        </form>
      )}
    </AuthCard>
  );
}
