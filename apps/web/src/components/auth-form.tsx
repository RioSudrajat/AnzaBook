import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowRight, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { siteConfig } from "@/config/site";

export function AuthForm({
  mode,
  redirectTo,
  socialError,
  resetSuccess,
}: {
  mode: "sign-in" | "sign-up";
  redirectTo?: string;
  socialError?: boolean;
  resetSuccess?: boolean;
}) {
  const signingUp = mode === "sign-up";
  const router = useRouter();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(
    socialError ? "Login Google gagal. Coba lagi atau masuk dengan email." : "",
  );

  async function signInWithGoogle() {
    setPending(true);
    setError("");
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
      setError(
        "Login Google belum tersedia atau gagal. Coba masuk dengan email.",
      );
      setPending(false);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError("");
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
          signingUp
            ? result.error.message ||
                "We couldn't create your account. Please try again."
            : "We couldn't sign you in. Check your email and password and try again.",
        );
        return;
      }
      queryClient.clear();
      await router.invalidate();
      await navigate({
        href: redirectTo ?? siteConfig.homePath,
        replace: true,
      });
    } catch {
      setError(
        "We couldn't reach the server. Check your connection and try again.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="w-full max-w-sm">
      <p className="mb-3 text-sm font-medium text-primary">
        {signingUp ? "A place to begin" : "Good to see you"}
      </p>
      <h1 className="text-3xl font-semibold tracking-tight">
        {signingUp ? "Create your account" : "Welcome back"}
      </h1>
      <p className="mt-3 text-base leading-7 text-muted-foreground">
        {signingUp
          ? "One small step. Then make this app your own."
          : "Sign in to pick up where you left off."}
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
      <form
        onSubmit={onSubmit}
        className="mt-8 space-y-5"
        aria-busy={pending}
        aria-describedby={error ? "auth-error" : undefined}
      >
        <fieldset disabled={pending} className="space-y-5">
          <legend className="sr-only">
            {signingUp ? "Account details" : "Sign in details"}
          </legend>
          {signingUp && (
            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                name="name"
                autoComplete="name"
                enterKeyHint="next"
                placeholder="Your name"
                required
                minLength={1}
                maxLength={100}
                pattern=".*\S.*"
                className="h-11"
              />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              spellCheck={false}
              enterKeyHint="next"
              placeholder="you@example.com"
              required
              maxLength={254}
              className="h-11"
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="password">Password</Label>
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
              <p id="password-hint" className="text-sm text-muted-foreground">
                Use at least 8 characters.
              </p>
            )}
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
          <Button className="w-full" type="submit" size="lg" disabled={pending}>
            {pending ? (
              <LoaderCircle
                className="animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : null}
            {pending
              ? "Please wait…"
              : signingUp
                ? "Create account"
                : "Sign in"}
            {!pending && <ArrowRight aria-hidden="true" />}
          </Button>
        </fieldset>
      </form>
      <Button
        type="button"
        variant="outline"
        size="lg"
        disabled={pending}
        onClick={signInWithGoogle}
        className="mt-3 w-full"
      >
        Lanjut dengan Google
      </Button>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        {signingUp ? "Already have an account?" : "New here?"}{" "}
        <Link
          className="rounded-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          to={signingUp ? "/sign-in" : "/sign-up"}
          search={{ redirect: redirectTo }}
        >
          {signingUp ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </div>
  );
}
