import { useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { siteConfig } from "@/config/site";
import { authClient } from "@/lib/auth-client";
import { authDestination } from "@/lib/auth-destination";

const resetSearchSchema = z.object({
  token: z.string().optional().catch(undefined),
  error: z.string().optional().catch(undefined),
  redirect: z.string().optional().catch(undefined).transform(authDestination),
});

export const Route = createFileRoute("/_auth/reset-password")({
  validateSearch: resetSearchSchema,
  head: () => ({
    meta: [{ title: `Atur Ulang Kata Sandi | ${siteConfig.name}` }],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const hasInvalidToken = Boolean(search.error) || !search.token;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !search.token) return;

    if (newPassword.length < 8) {
      setError("Kata sandi baru minimal harus 8 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Konfirmasi kata sandi tidak cocok.");
      return;
    }

    setPending(true);
    setError("");
    try {
      const result = await authClient.resetPassword({
        newPassword,
        token: search.token,
      });

      if (result.error) {
        setError(
          result.error.message ||
            "Tautan reset tidak valid atau sudah kedaluwarsa. Minta tautan baru.",
        );
        return;
      }

      await navigate({
        to: "/sign-in",
        search: {
          redirect: search.redirect,
          reset: "success",
        },
        replace: true,
      });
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
      <p className="mb-3 text-sm font-medium text-primary">Keamanan akun</p>
      <h1 className="text-3xl font-semibold tracking-tight">
        Atur ulang kata sandi
      </h1>
      <p className="mt-3 text-base leading-7 text-muted-foreground">
        Buat kata sandi baru minimal 8 karakter untuk akun AnzaBook Anda.
      </p>

      {hasInvalidToken ? (
        <div
          role="alert"
          className="mt-8 space-y-5 rounded-xl border border-destructive/20 bg-destructive/5 p-5"
        >
          <div className="space-y-1.5 text-sm leading-6">
            <p className="font-semibold text-destructive">
              Tautan reset tidak valid atau kedaluwarsa
            </p>
            <p className="text-muted-foreground">
              Tautan pemulihan hanya berlaku satu kali selama 1 jam. Silakan
              ajukan permintaan tautan reset yang baru.
            </p>
          </div>
          <Button asChild className="w-full" size="lg">
            <Link to="/forgot-password" search={{ redirect: search.redirect }}>
              Minta tautan baru
            </Link>
          </Button>
        </div>
      ) : (
        <form
          onSubmit={onSubmit}
          className="mt-8 space-y-5"
          aria-busy={pending}
          aria-describedby={error ? "reset-password-error" : undefined}
        >
          <fieldset disabled={pending} className="space-y-5">
            <legend className="sr-only">Formulir kata sandi baru</legend>

            <div className="space-y-2">
              <Label htmlFor="new-password">Kata sandi baru</Label>
              <div className="relative flex items-center">
                <Input
                  id="new-password"
                  name="newPassword"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={8}
                  maxLength={128}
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
                  className="absolute right-0 inline-flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirm-password">Konfirmasi kata sandi</Label>
              <Input
                id="confirm-password"
                name="confirmPassword"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={8}
                maxLength={128}
                className="h-11"
              />
            </div>

            {error && (
              <p
                id="reset-password-error"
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
              {pending ? "Menyimpan…" : "Simpan kata sandi baru"}
              {!pending && <ArrowRight aria-hidden="true" />}
            </Button>
          </fieldset>
        </form>
      )}

      <p className="mt-6 text-center text-sm text-muted-foreground">
        <Link
          className="rounded-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          to="/sign-in"
          search={{ redirect: search.redirect }}
        >
          Kembali ke halaman masuk
        </Link>
      </p>
    </div>
  );
}
