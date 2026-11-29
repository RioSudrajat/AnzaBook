import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  LoaderCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
    <div className="w-full max-w-sm">
      <p className="mb-3 text-sm font-medium text-primary">Pemulihan akun</p>
      <h1 className="text-3xl font-semibold tracking-tight">Lupa kata sandi</h1>
      <p className="mt-3 text-base leading-7 text-muted-foreground">
        Masukkan email akun AnzaBook Anda untuk menerima tautan pengaturan ulang
        kata sandi.
      </p>

      {submitted ? (
        <div
          role="status"
          className="mt-8 space-y-5 rounded-xl border border-border bg-card p-5"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2
              className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            <div className="space-y-1.5 text-sm leading-6">
              <p className="font-semibold text-foreground">
                Permintaan pemulihan dikirim
              </p>
              <p className="text-muted-foreground">
                Jika{" "}
                <span className="font-medium text-foreground">{email}</span>{" "}
                terdaftar di AnzaBook, tautan untuk membuat kata sandi baru
                telah dikirim ke email tersebut (berlaku 1 jam).
              </p>
            </div>
          </div>

          <Button asChild className="w-full" size="lg">
            <Link to="/sign-in" search={{ redirect: search.redirect }}>
              <ArrowLeft aria-hidden="true" />
              Kembali ke halaman masuk
            </Link>
          </Button>
        </div>
      ) : (
        <form
          onSubmit={onSubmit}
          className="mt-8 space-y-5"
          aria-busy={pending}
          aria-describedby={error ? "forgot-password-error" : undefined}
        >
          <fieldset disabled={pending} className="space-y-5">
            <legend className="sr-only">Formulir lupa kata sandi</legend>
            <div className="space-y-2">
              <Label htmlFor="forgot-email">Email</Label>
              <Input
                id="forgot-email"
                name="email"
                type="email"
                autoComplete="email"
                spellCheck={false}
                placeholder="anda@contoh.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                maxLength={254}
                className="h-11"
              />
            </div>

            {error && (
              <p
                id="forgot-password-error"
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

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Ingat kata sandi Anda?{" "}
        <Link
          className="rounded-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          to="/sign-in"
          search={{ redirect: search.redirect }}
        >
          Masuk
        </Link>
      </p>
    </div>
  );
}
