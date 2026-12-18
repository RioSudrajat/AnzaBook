import { useEffect, useId, useRef } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Lock, LogIn, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export type AuthGateDialogProps = {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  returnTo?: string;
};

/**
 * Contextual authentication modal for Guest visitors interacting with protected actions
 * (highlights, shelving, reviews, purchases, Nakama subscription, spot reviews/bookmarks).
 * Preserves the exact destination deep link via `redirect` query param.
 */
export function AuthGateDialog({
  isOpen,
  onClose,
  title = "Masuk untuk melanjutkan",
  description = "Buat akun atau masuk ke AnzaBook untuk menyimpan pilihanmu dan membuka akses penuh.",
  returnTo,
}: AuthGateDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const currentLocation = useRouterState({
    select: (state) =>
      `${state.location.pathname}${state.location.searchStr ?? ""}`,
  });

  const resolvedReturnTo = returnTo ?? currentLocation ?? "/";
  const safeRedirect =
    resolvedReturnTo.startsWith("/") && !resolvedReturnTo.startsWith("//")
      ? resolvedReturnTo
      : "/";

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      data-lenis-prevent=""
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-[min(440px,calc(100vw-24px))] overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-xs"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Lock className="size-5" aria-hidden="true" />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup dialog masuk"
          className="inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <h2
        id={titleId}
        className="mt-4 font-serif text-xl font-semibold tracking-tight text-foreground"
      >
        {title}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        {description}
      </p>

      <div className="mt-6 flex flex-col gap-2.5">
        <Button asChild size="lg" className="min-h-11 w-full gap-2">
          <Link to="/sign-in" search={{ redirect: safeRedirect }}>
            <LogIn className="size-4" aria-hidden="true" />
            <span>Masuk ke AnzaBook</span>
          </Link>
        </Button>
        <Button
          asChild
          variant="outline"
          size="lg"
          className="min-h-11 w-full gap-2"
        >
          <Link to="/sign-up" search={{ redirect: safeRedirect }}>
            <UserPlus className="size-4" aria-hidden="true" />
            <span>Daftar Gratis</span>
          </Link>
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={onClose}
          className="min-h-11 w-full text-sm text-muted-foreground"
        >
          Nanti saja
        </Button>
      </div>
    </dialog>
  );
}
