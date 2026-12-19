import type { ComponentProps, ReactNode } from "react";
import { motion } from "motion/react";
import { cn } from "cn";
import { Input } from "@/components/ui/input";

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

type AuthCardProps = {
  icon: ReactNode;
  title: string;
  description: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
};

/**
 * Shared elevated Manila card for authentication views: moulded key badge,
 * Literata serif heading, concise subtitle, and subtle top warmth wash.
 */
export function AuthCard({
  icon,
  title,
  description,
  children,
  footer,
}: AuthCardProps) {
  return (
    <motion.section
      initial={{ opacity: 0.92, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.36, ease: EASE_OUT }}
      className="relative w-full max-w-[440px] overflow-hidden rounded-[20px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-6 py-6 shadow-[0_1px_2px_oklch(18%_0.006_60/0.06),0_26px_52px_-24px_oklch(18%_0.006_60/0.22)] sm:px-8 sm:py-8"
      aria-labelledby="auth-card-heading"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-[linear-gradient(180deg,color-mix(in_oklch,var(--color-accent-soft)_38%,var(--color-paper-2))_0%,transparent_100%)] dark:opacity-35"
      />

      <div className="relative flex flex-col items-center text-center">
        <div className="mb-5 flex size-[54px] items-center justify-center rounded-[14px] border border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink)] shadow-[0_1px_0_0_color-mix(in_oklch,var(--color-paper-2)_92%,transparent)_inset,0_8px_18px_-8px_oklch(18%_0.006_60/0.24)]">
          {icon}
        </div>

        <h1
          id="auth-card-heading"
          className="font-serif text-[1.75rem] leading-[1.18] font-semibold tracking-[-0.02em] text-balance text-[var(--color-ink)] sm:text-[1.875rem]"
        >
          {title}
        </h1>
        <p className="mt-2 max-w-[34ch] text-sm leading-6 text-[var(--color-muted)]">
          {description}
        </p>
      </div>

      <div className="relative mt-6">{children}</div>

      {footer && (
        <div className="relative mt-6 border-t border-dotted border-[var(--color-rule)] pt-4 text-center text-sm text-[var(--color-muted)]">
          {footer}
        </div>
      )}
    </motion.section>
  );
}

/**
 * Full-color official Google "G" mark used solely inside the Google sign-in control.
 */
export function GoogleBrandIcon({
  className = "size-4",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

type IconInputProps = ComponentProps<"input"> & {
  leadingIcon: ReactNode;
  trailing?: ReactNode;
};

/**
 * Recessed Manila input (`48px` tall, `16px` font to avoid mobile auto-zoom)
 * with leading icon slot and optional trailing action (e.g. password reveal).
 */
export function IconInput({
  leadingIcon,
  trailing,
  className,
  ...props
}: IconInputProps) {
  return (
    <div className="relative flex items-center">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-3.5 flex items-center justify-center text-[var(--color-muted)]"
      >
        {leadingIcon}
      </span>
      <Input
        className={cn(
          "h-12 rounded-[10px] border-[var(--color-rule)] bg-[var(--color-paper-3)]/55 pl-10 text-base text-[var(--color-ink)] shadow-none transition-[border-color,background-color,box-shadow] placeholder:text-[var(--color-muted)] hover:border-[var(--color-ink)]/30 focus-visible:border-[var(--color-focus)] focus-visible:bg-[var(--color-paper-2)] focus-visible:ring-[3px] focus-visible:ring-[var(--color-focus)]/20 md:text-sm dark:bg-[var(--color-paper-3)]/45",
          trailing ? "pr-12" : "pr-3.5",
          className,
        )}
        {...props}
      />
      {trailing}
    </div>
  );
}

type AuthAlertProps = {
  id?: string;
  tone: "error" | "success" | "warning" | "info";
  icon: ReactNode;
  children: ReactNode;
  role?: "alert" | "status";
};

export function AuthAlert({ id, tone, icon, children, role }: AuthAlertProps) {
  const toneClass =
    tone === "error"
      ? "border-destructive/30 bg-destructive/8 text-destructive"
      : tone === "success"
        ? "border-[var(--color-green)]/30 bg-[var(--color-green-soft)] text-[var(--color-green)]"
        : tone === "warning"
          ? "border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)]/70 text-[var(--color-ink)]"
          : "border-[var(--color-rule)] bg-[var(--color-paper-3)]/55 text-[var(--color-ink-2)]";

  return (
    <div
      id={id}
      role={role ?? (tone === "error" ? "alert" : "status")}
      aria-live={tone === "error" ? undefined : "polite"}
      className={cn(
        "flex items-start gap-2.5 rounded-[10px] border p-3 text-sm leading-5",
        toneClass,
      )}
    >
      <span className="mt-0.5 shrink-0" aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
