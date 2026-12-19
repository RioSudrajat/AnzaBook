import { useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  LoaderCircle,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { z } from "zod";
import { AuthAlert, AuthCard, IconInput } from "@/components/auth-card";
import { Button } from "@/components/ui/button";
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
    <AuthCard
      icon={<ShieldCheck className="size-6" aria-hidden="true" />}
      title="Atur ulang kata sandi"
      description="Buat kata sandi baru minimal 8 karakter untuk akun AnzaBook Anda."
      footer={
        <Link
          className="rounded-sm font-semibold text-[var(--color-ink)] underline underline-offset-4 transition-colors hover:text-[var(--color-accent-text)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
          to="/sign-in"
          search={{ redirect: search.redirect }}
        >
          Kembali ke halaman masuk
        </Link>
      }
    >
      {hasInvalidToken ? (
        <div className="space-y-4">
          <AuthAlert tone="error" icon={<AlertCircle className="size-4" />}>
            <p className="font-semibold">
              Tautan reset tidak valid atau kedaluwarsa
            </p>
            <p className="mt-1 text-[var(--color-ink-2)]">
              Tautan pemulihan hanya berlaku satu kali selama 1 jam. Silakan
              ajukan permintaan tautan reset yang baru.
            </p>
          </AuthAlert>
          <Button
            asChild
            className="h-12 w-full rounded-[10px] bg-[var(--color-ink)] text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
            size="lg"
          >
            <Link to="/forgot-password" search={{ redirect: search.redirect }}>
              Minta tautan baru
            </Link>
          </Button>
        </div>
      ) : (
        <form
          onSubmit={onSubmit}
          className="space-y-4"
          aria-busy={pending}
          aria-describedby={error ? "reset-password-error" : undefined}
        >
          <fieldset disabled={pending} className="space-y-4">
            <legend className="sr-only">Formulir kata sandi baru</legend>

            <div className="space-y-1.5">
              <Label
                htmlFor="new-password"
                className="text-sm font-medium text-[var(--color-ink)]"
              >
                Kata sandi baru
              </Label>
              <IconInput
                id="new-password"
                name="newPassword"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                enterKeyHint="next"
                placeholder="Minimal 8 karakter"
                leadingIcon={<Lock className="size-4" />}
                trailing={
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-pressed={showPassword}
                    aria-label={
                      showPassword
                        ? "Sembunyikan kata sandi"
                        : "Tampilkan kata sandi"
                    }
                    className="absolute right-0.5 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </button>
                }
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (error) setError("");
                }}
                required
                minLength={8}
                maxLength={128}
              />
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="confirm-password"
                className="text-sm font-medium text-[var(--color-ink)]"
              >
                Konfirmasi kata sandi
              </Label>
              <IconInput
                id="confirm-password"
                name="confirmPassword"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                enterKeyHint="done"
                placeholder="Ulangi kata sandi baru"
                leadingIcon={<Lock className="size-4" />}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError("");
                }}
                required
                minLength={8}
                maxLength={128}
              />
            </div>

            {error && (
              <AuthAlert
                id="reset-password-error"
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
              {pending ? "Menyimpan…" : "Simpan kata sandi baru"}
              {!pending && <ArrowRight aria-hidden="true" />}
            </Button>
          </fieldset>
        </form>
      )}
    </AuthCard>
  );
}
