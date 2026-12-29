import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { BookOpen, Menu, User as UserIcon, X } from "lucide-react";
import { Brand } from "@/components/brand";
import { useSmoothScroll } from "@/components/motion/lenis-gsap-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Session } from "@/lib/session";

type SiteHeaderProps = {
  session?: Session | null;
  lang?: "id" | "en";
  defaultSurface?: "light" | "dark";
};

const SECTION_NAV_MAP: ReadonlyArray<readonly [id: string, navHash: string]> = [
  ["story", "story"],
  ["katalog", "katalog"],
  ["peran", "peran"],
  ["keanggotaan", "peran"],
  ["sudut-baca", "sudut-baca"],
];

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

export function SiteHeader({
  session,
  lang = "id",
  defaultSurface = "light",
}: SiteHeaderProps) {
  const [menuOpenPath, setMenuOpenPath] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [overDark, setOverDark] = useState(defaultSurface === "dark");
  const [activeHash, setActiveHash] = useState<string | null>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const { getLenis } = useSmoothScroll();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const copy = HEADER_COPY[lang];
  const isLanding = pathname === "/";
  const mobileMenuOpen = menuOpenPath === pathname;

  useEffect(() => {
    let rafId: number | null = null;

    const navSections = isLanding
      ? SECTION_NAV_MAP.map(([id, navHash]) => ({
          el: document.getElementById(id),
          navHash,
        })).filter(
          (entry): entry is { el: HTMLElement; navHash: string } =>
            entry.el !== null,
        )
      : [];

    const updateHeaderState = () => {
      rafId = null;
      const scrollY = window.scrollY;
      const nextScrolled = scrollY > 24;
      setScrolled((prev) => (prev === nextScrolled ? prev : nextScrolled));

      // Query top-level dark bands (including GSAP-pinned sections) so chrome flips cleanly even after remounts.
      const darkBands = Array.from(
        document.querySelectorAll<HTMLElement>(
          'main > [data-theme="night"], main > .pin-spacer > [data-theme="night"], main > [data-header-surface="dark"], footer[data-theme="night"]',
        ),
      );
      const sampleY = window.innerWidth < 1024 ? 66 : 32;
      const nextOverDark =
        scrollY <= 64 && defaultSurface === "dark"
          ? true
          : darkBands.some((band) => {
              const rect = band.getBoundingClientRect();
              return rect.top <= sampleY && rect.bottom > sampleY;
            });
      setOverDark((prev) => (prev === nextOverDark ? prev : nextOverDark));

      if (isLanding) {
        const docHeight =
          document.documentElement.scrollHeight - window.innerHeight;
        const ratio =
          docHeight > 0 ? Math.min(1, Math.max(0, scrollY / docHeight)) : 0;
        if (progressRef.current) {
          progressRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
        }

        const sectionLineY = Math.round(window.innerHeight * 0.28);
        let nextActive: string | null = null;
        for (const { el, navHash } of navSections) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= sectionLineY && rect.bottom > sectionLineY) {
            nextActive = navHash;
            break;
          }
        }
        setActiveHash((prev) => (prev === nextActive ? prev : nextActive));
      } else {
        setActiveHash(null);
      }
    };

    const scheduleUpdate = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateHeaderState);
    };

    updateHeaderState();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, [defaultSurface, isLanding, pathname]);

  const handleAnchorClick = (
    event: MouseEvent<HTMLAnchorElement>,
    hash: string,
  ) => {
    setMenuOpenPath(null);
    if (!isLanding) return;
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
    <header
      data-theme={overDark ? "night" : undefined}
      data-scrolled={scrolled ? "true" : "false"}
      data-surface={overDark ? "dark" : "light"}
      className={cn(
        "sticky top-0 z-40 w-full border-b transition-[background-color,border-color,color,box-shadow] duration-300 ease-[var(--ease-out)] motion-reduce:transition-none",
        mobileMenuOpen
          ? overDark
            ? "border-[var(--surface-obsidian-rule)] bg-[var(--surface-obsidian)]/96 backdrop-blur-lg"
            : "border-border/80 bg-[var(--color-paper)]/96 backdrop-blur-lg"
          : scrolled
            ? overDark
              ? "border-[var(--surface-obsidian-rule)] bg-[var(--surface-obsidian)]/76 backdrop-blur-md backdrop-saturate-150 shadow-[0_8px_28px_-18px_rgba(0,0,0,0.72)]"
              : "border-[var(--color-rule)]/75 bg-[var(--color-paper)]/76 backdrop-blur-md backdrop-saturate-150 shadow-[0_6px_24px_-18px_rgba(19,17,15,0.28)]"
            : defaultSurface === "dark" && overDark
              ? "border-transparent bg-[var(--surface-obsidian)]"
              : "border-transparent bg-transparent",
      )}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Brand />

        <nav
          className="hidden lg:flex items-center gap-7 text-sm font-medium text-foreground/78"
          aria-label={copy.navAria}
        >
          {copy.navItems.map((item) => {
            const isActive = activeHash === item.hash;
            return (
              <a
                key={item.hash}
                href={`/#${item.hash}`}
                aria-current={isActive ? "true" : undefined}
                onClick={(event) => handleAnchorClick(event, item.hash)}
                className={cn(
                  "relative py-1 transition-colors duration-200 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] rounded-[4px] after:pointer-events-none after:absolute after:inset-x-0 after:-bottom-0.5 after:h-[1.5px] after:origin-left after:bg-[var(--color-accent)] after:transition-transform after:duration-200 motion-reduce:transition-none motion-reduce:after:transition-none",
                  isActive
                    ? "text-foreground after:scale-x-100"
                    : "after:scale-x-0 hover:after:scale-x-100",
                )}
              >
                {item.label}
              </a>
            );
          })}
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
                className={cn(
                  "min-h-11 px-3.5 text-xs sm:text-sm shadow-none transition-colors duration-200 lg:border-transparent lg:bg-transparent",
                  overDark
                    ? "border-[var(--surface-obsidian-rule)] bg-transparent text-[var(--surface-obsidian-ink)] hover:bg-white/10 hover:text-[var(--surface-obsidian-ink)]"
                    : "border-border/80 bg-transparent text-foreground hover:bg-muted/70 hover:text-foreground",
                )}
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
            onClick={() => setMenuOpenPath(mobileMenuOpen ? null : pathname)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-site-menu"
            aria-label={mobileMenuOpen ? copy.closeMenu : copy.openMenu}
            className={cn(
              "lg:hidden inline-flex items-center justify-center size-11 rounded-[6px] text-foreground/85 hover:text-foreground transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]",
              overDark ? "hover:bg-white/10" : "hover:bg-muted/70",
            )}
          >
            {mobileMenuOpen ? (
              <X className="size-5" aria-hidden="true" />
            ) : (
              <Menu className="size-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {isLanding && (
        <div
          ref={progressRef}
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-0 h-[1.5px] origin-left bg-[var(--color-accent)] transition-opacity duration-300 motion-reduce:transition-none",
            scrolled && !mobileMenuOpen ? "opacity-90" : "opacity-0",
          )}
          style={{ transform: "scaleX(0)" }}
        />
      )}

      {mobileMenuOpen && (
        <nav
          id="mobile-site-menu"
          aria-label={copy.mobileNavAria}
          className={cn(
            "lg:hidden border-t px-4 py-3 space-y-1 shadow-lg",
            overDark
              ? "border-[var(--surface-obsidian-rule)] bg-[var(--surface-obsidian)]/96 backdrop-blur-lg"
              : "border-border/70 bg-[var(--color-paper)]/96 backdrop-blur-lg",
          )}
        >
          <Link
            to="/app"
            onClick={() => setMenuOpenPath(null)}
            className={cn(
              "flex items-center min-h-11 px-3 py-2 rounded-[6px] text-sm font-semibold text-[var(--color-accent-text)] transition-colors",
              overDark ? "hover:bg-white/10" : "hover:bg-muted/60",
            )}
          >
            <BookOpen className="size-4 mr-2" aria-hidden="true" />
            {session ? copy.readingRoomFull : copy.openAppFull}
          </Link>
          {copy.navItems.map((item) => {
            const isActive = activeHash === item.hash;
            return (
              <a
                key={item.hash}
                href={`/#${item.hash}`}
                aria-current={isActive ? "true" : undefined}
                onClick={(event) => handleAnchorClick(event, item.hash)}
                className={cn(
                  "flex items-center min-h-11 px-3 py-2 rounded-[6px] text-sm transition-colors",
                  isActive
                    ? "font-semibold text-[var(--color-accent-text)]"
                    : "font-medium text-foreground",
                  overDark ? "hover:bg-white/10" : "hover:bg-muted/60",
                )}
              >
                {item.label}
              </a>
            );
          })}
          <Link
            to="/membership"
            search={{}}
            onClick={() => setMenuOpenPath(null)}
            className={cn(
              "flex items-center min-h-11 px-3 py-2 rounded-[6px] text-sm font-medium text-foreground transition-colors",
              overDark ? "hover:bg-white/10" : "hover:bg-muted/60",
            )}
          >
            {copy.membership}
          </Link>
          <Link
            to="/about"
            onClick={() => setMenuOpenPath(null)}
            className={cn(
              "flex items-center min-h-11 px-3 py-2 rounded-[6px] text-sm font-medium text-foreground transition-colors",
              overDark ? "hover:bg-white/10" : "hover:bg-muted/60",
            )}
          >
            {copy.about}
          </Link>
        </nav>
      )}
    </header>
  );
}
