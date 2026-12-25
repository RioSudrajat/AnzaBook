import { useState, type MouseEvent } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { BookOpen, Menu, User as UserIcon, X } from "lucide-react";
import { Brand } from "@/components/brand";
import { useSmoothScroll } from "@/components/motion/lenis-gsap-provider";
import { Button } from "@/components/ui/button";
import type { Session } from "@/lib/session";

type SiteHeaderProps = {
  session?: Session | null;
};

const NAV_ITEMS = [
  { hash: "ekosistem", label: "Ekosistem" },
  { hash: "katalog", label: "Katalog" },
  { hash: "peran", label: "Peran & Nakama" },
  { hash: "sudut-baca", label: "Sudut Baca" },
] as const;

export function SiteHeader({ session }: SiteHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { getLenis } = useSmoothScroll();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });

  const handleAnchorClick = (
    event: MouseEvent<HTMLAnchorElement>,
    hash: string,
  ) => {
    setMobileMenuOpen(false);
    if (pathname !== "/") return;
    const target = document.getElementById(hash);
    if (!target) return;
    const lenis = getLenis();
    if (lenis) {
      event.preventDefault();
      lenis.scrollTo(target, { offset: -72 });
      window.history.replaceState(null, "", `#${hash}`);
    }
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/70 bg-[var(--color-paper)]/95 backdrop-blur-md transition-colors">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Brand />

        <nav
          className="hidden lg:flex items-center gap-7 text-sm font-medium text-foreground/80"
          aria-label="Navigasi Utama"
        >
          {NAV_ITEMS.map((item) => (
            <a
              key={item.hash}
              href={`/#${item.hash}`}
              onClick={(event) => handleAnchorClick(event, item.hash)}
              className="hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] rounded-[4px]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          {session ? (
            <Button
              asChild
              size="sm"
              className="min-h-11 px-3.5 text-xs sm:text-sm"
            >
              <Link to="/app">
                <BookOpen className="size-4 mr-1.5" aria-hidden="true" />
                <span>Ruang Baca</span>
                <span className="hidden sm:inline">&nbsp;Saya</span>
              </Link>
            </Button>
          ) : (
            <>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="min-h-11 px-3.5 text-xs sm:text-sm lg:border-transparent lg:bg-transparent lg:shadow-none lg:hover:bg-muted"
              >
                <Link to="/sign-in">
                  <UserIcon className="size-4 mr-1.5" aria-hidden="true" />
                  Masuk
                </Link>
              </Button>
              <Button
                asChild
                size="sm"
                className="hidden lg:inline-flex min-h-11 px-4 text-sm"
              >
                <Link to="/app">
                  <BookOpen className="size-4 mr-1.5" aria-hidden="true" />
                  <span>Buka Aplikasi</span>
                </Link>
              </Button>
            </>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-site-menu"
            aria-label={mobileMenuOpen ? "Tutup menu" : "Buka menu navigasi"}
            className="lg:hidden inline-flex items-center justify-center size-11 rounded-[6px] text-foreground/85 hover:text-foreground hover:bg-muted/70 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
          >
            {mobileMenuOpen ? (
              <X className="size-5" aria-hidden="true" />
            ) : (
              <Menu className="size-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav
          id="mobile-site-menu"
          aria-label="Navigasi Menu Mobile"
          className="lg:hidden border-t border-border/70 bg-[var(--color-paper)] px-4 py-3 space-y-1 shadow-lg"
        >
          <Link
            to="/app"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center min-h-11 px-3 py-2 rounded-[6px] text-sm font-semibold text-[var(--color-accent-text)] hover:bg-muted/60 transition-colors"
          >
            <BookOpen className="size-4 mr-2" aria-hidden="true" />
            {session ? "Buka Ruang Baca Saya" : "Buka Aplikasi AnzaBook"}
          </Link>
          {NAV_ITEMS.map((item) => (
            <a
              key={item.hash}
              href={`/#${item.hash}`}
              onClick={(event) => handleAnchorClick(event, item.hash)}
              className="flex items-center min-h-11 px-3 py-2 rounded-[6px] text-sm font-medium text-foreground hover:bg-muted/60 transition-colors"
            >
              {item.label}
            </a>
          ))}
          <Link
            to="/membership"
            search={{}}
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center min-h-11 px-3 py-2 rounded-[6px] text-sm font-medium text-foreground hover:bg-muted/60 transition-colors"
          >
            Keanggotaan Nakama
          </Link>
          <Link
            to="/about"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center min-h-11 px-3 py-2 rounded-[6px] text-sm font-medium text-foreground hover:bg-muted/60 transition-colors"
          >
            Tentang Kami
          </Link>
        </nav>
      )}
    </header>
  );
}
