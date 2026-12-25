import { useState, type MouseEvent } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { BookOpen, Menu, User as UserIcon, X } from "lucide-react";
import { Brand } from "@/components/brand";
import { useSmoothScroll } from "@/components/motion/lenis-gsap-provider";
import { Button } from "@/components/ui/button";
import type { Session } from "@/lib/session";

type SiteHeaderProps = {
  session?: Session | null;
  lang?: "id" | "en";
};

const HEADER_COPY = {
  id: {
    navAria: "Navigasi Utama",
    mobileNavAria: "Navigasi Menu Mobile",
    navItems: [
      { hash: "story", label: "Cerita" },
      { hash: "katalog", label: "Katalog" },
      { hash: "peran", label: "Peran & Nakama" },
      { hash: "sudut-baca", label: "Sudut Baca" },
    ],
    readingRoom: "Ruang Baca",
    readingRoomSuffix: " Saya",
    readingRoomFull: "Buka Ruang Baca Saya",
    signIn: "Masuk",
    openApp: "Buka Aplikasi",
    openAppFull: "Buka Aplikasi AnzaBook",
    closeMenu: "Tutup menu",
    openMenu: "Buka menu navigasi",
    membership: "Keanggotaan Nakama",
    about: "Tentang Kami",
  },
  en: {
    navAria: "Primary navigation",
    mobileNavAria: "Mobile navigation",
    navItems: [
      { hash: "story", label: "The Book" },
      { hash: "katalog", label: "Catalog" },
      { hash: "peran", label: "Roles & Nakama" },
      { hash: "sudut-baca", label: "Reading Spots" },
    ],
    readingRoom: "My Space",
    readingRoomSuffix: "",
    readingRoomFull: "Open My Reading Space",
    signIn: "Sign in",
    openApp: "Launch App",
    openAppFull: "Launch AnzaBook",
    closeMenu: "Close menu",
    openMenu: "Open navigation menu",
    membership: "Nakama Membership",
    about: "About",
  },
} as const;

export function SiteHeader({ session, lang = "id" }: SiteHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { getLenis } = useSmoothScroll();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const copy = HEADER_COPY[lang];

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
          aria-label={copy.navAria}
        >
          {copy.navItems.map((item) => (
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
                <span>{copy.readingRoom}</span>
                {copy.readingRoomSuffix && (
                  <span className="hidden sm:inline">
                    {copy.readingRoomSuffix}
                  </span>
                )}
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
                  {copy.signIn}
                </Link>
              </Button>
              <Button
                asChild
                size="sm"
                className="hidden lg:inline-flex min-h-11 px-4 text-sm"
              >
                <Link to="/app">
                  <BookOpen className="size-4 mr-1.5" aria-hidden="true" />
                  <span>{copy.openApp}</span>
                </Link>
              </Button>
            </>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-site-menu"
            aria-label={mobileMenuOpen ? copy.closeMenu : copy.openMenu}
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
          aria-label={copy.mobileNavAria}
          className="lg:hidden border-t border-border/70 bg-[var(--color-paper)] px-4 py-3 space-y-1 shadow-lg"
        >
          <Link
            to="/app"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center min-h-11 px-3 py-2 rounded-[6px] text-sm font-semibold text-[var(--color-accent-text)] hover:bg-muted/60 transition-colors"
          >
            <BookOpen className="size-4 mr-2" aria-hidden="true" />
            {session ? copy.readingRoomFull : copy.openAppFull}
          </Link>
          {copy.navItems.map((item) => (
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
            {copy.membership}
          </Link>
          <Link
            to="/about"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center min-h-11 px-3 py-2 rounded-[6px] text-sm font-medium text-foreground hover:bg-muted/60 transition-colors"
          >
            {copy.about}
          </Link>
        </nav>
      )}
    </header>
  );
}
