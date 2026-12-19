import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { MotionConfig } from "motion/react";
import { Brand } from "@/components/brand";
import { siteConfig } from "@/config/site";
import { authSearchSchema } from "@/lib/auth-destination";

// Pathless layout: /sign-in, /sign-up, /forgot-password, and /reset-password.
export const Route = createFileRoute("/_auth")({
  validateSearch: authSearchSchema,
  beforeLoad: ({ context, search }) => {
    if (context.session)
      throw redirect({ href: search.redirect ?? siteConfig.homePath });
  },
  component: AuthLayout,
});

function AuthLayout() {
  return (
    <MotionConfig reducedMotion="user">
      <div className="relative flex min-h-svh flex-col overflow-x-clip bg-[var(--color-paper)] text-[var(--color-ink)] selection:bg-[var(--color-accent)] selection:text-[var(--color-accent-ink)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <img
            src="/auth-backdrop.webp"
            alt=""
            width={1344}
            height={756}
            decoding="async"
            fetchPriority="high"
            className="size-full object-cover object-center opacity-90 dark:opacity-18 dark:saturate-50"
          />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_58%_62%_at_50%_46%,color-mix(in_oklch,var(--color-paper)_88%,transparent)_0%,color-mix(in_oklch,var(--color-paper)_30%,transparent)_62%,transparent_100%)]" />
          <svg
            viewBox="0 0 1200 800"
            fill="none"
            preserveAspectRatio="xMidYMid slice"
            className="absolute inset-0 size-full text-[var(--color-ink)] opacity-[0.065] dark:opacity-[0.09]"
          >
            <circle
              cx="600"
              cy="400"
              r="290"
              stroke="currentColor"
              strokeWidth="1"
            />
            <circle
              cx="600"
              cy="400"
              r="430"
              stroke="currentColor"
              strokeWidth="1"
            />
            <circle
              cx="600"
              cy="400"
              r="570"
              stroke="currentColor"
              strokeWidth="1"
            />
          </svg>
        </div>

        <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4 sm:px-8 sm:py-6">
          <Brand />
          <Link
            to="/"
            aria-label="Kembali ke beranda"
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-[var(--color-ink-2)] transition-colors hover:bg-[var(--color-paper-2)]/80 hover:text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] sm:px-3"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Beranda</span>
          </Link>
        </header>

        <main
          id="main-content"
          className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-4 py-4 sm:px-6 sm:py-10"
        >
          <Outlet />
        </main>

        <footer className="relative z-10 mx-auto flex w-full max-w-6xl flex-wrap items-center justify-center gap-x-3 gap-y-2 px-4 py-4 text-xs text-[var(--color-muted)] sm:px-8 sm:py-6">
          <Link
            to="/privacy"
            className="rounded-sm underline-offset-4 transition-colors hover:text-[var(--color-ink)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
          >
            Kebijakan Privasi
          </Link>
          <span aria-hidden="true" className="text-[var(--color-muted)]/60">
            &middot;
          </span>
          <Link
            to="/terms"
            className="rounded-sm underline-offset-4 transition-colors hover:text-[var(--color-ink)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
          >
            Ketentuan Penggunaan
          </Link>
          <span aria-hidden="true" className="text-[var(--color-muted)]/60">
            &middot;
          </span>
          <span className="font-mono text-[11px] tabular-nums">
            &copy; {new Date().getFullYear()} {siteConfig.name}
          </span>
        </footer>
      </div>
    </MotionConfig>
  );
}
