import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Bell,
  Calendar,
  ChevronDown,
  Gift,
  Home,
  Library,
  LogIn,
  Moon,
  Search,
  ShoppingCart,
  Sun,
  User,
} from "lucide-react";
import { roleHasPermission } from "@starter/shared/permissions";
import { AnzaLogoMark } from "@/components/brand";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { SiteFooter } from "@/components/site-footer";
import { useLocalStorageFlag } from "@/lib/use-local-storage-flag";
import { resolveShellDisplayUser } from "@/lib/sync-profile-session";
import {
  AccountProfileMenuContent,
  type AccountProfileMenuUser,
  type AccountProfileMobileActions,
} from "@/features/dashboard/components/account-profile-menu";
import { AppDownloadDialog } from "@/features/dashboard/components/app-download-dialog";
import {
  AppSidebar,
  type AppTab as SidebarTab,
} from "@/features/dashboard/components/app-sidebar";
import { CartDialog } from "@/features/dashboard/components/cart-dialog";
import { GiftVoucherDialog } from "@/features/dashboard/components/gift-voucher-dialog";
import { MobilePullToRefresh } from "@/features/dashboard/components/mobile-pull-to-refresh";
import { NotificationsDialog } from "@/features/dashboard/components/notifications-dialog";
import { ComposerMenu } from "@/features/creator/components/composer-menu";
import { useMembershipSummary } from "@/features/membership/hooks";
import {
  useCreateManuscriptDraft,
  useMySocialProfile,
} from "@/features/social/hooks";
import { prefetchAppTab } from "@/features/dashboard/prefetch";
import {
  GlobalSearchProvider,
  useGlobalSearchActions,
} from "@/features/search/components/global-search-dialog";
import { GlobalSearchTrigger } from "@/features/search/components/global-search-trigger";

type ShellUser = {
  id?: string;
  name: string;
  email: string;
  role?: string | null;
  image?: string | null;
};

type AppShellProps = {
  user: ShellUser | null;
  activeTab: SidebarTab | null;
  title: string;
  /** Optional interactive element replacing the visual page title in the top bar (e.g. Home timeline switcher). */
  headerLeading?: ReactNode;
  /** Optional mobile pull-to-refresh callback for the active tab. */
  onMobileRefresh?: () => Promise<void> | void;
  children: ReactNode;
  /** Page content width; detail pages read better a bit narrower. */
  wide?: boolean;
  /** Uses full available width without centering max-w cap (for 3-column fluid layouts like Home). */
  fluid?: boolean;
  /** Disables container padding and footer for fullscreen workspace views like /spots. */
  fullBleed?: boolean;
  /** Hides mobile top header, bottom nav, and floating composer on detail/form sub-pages that render their own back button. */
  hideMobileChrome?: boolean;
  /** Temporarily collapses the left nav rail on wide screens (e.g., /spots) without persisting to localStorage. */
  autoCollapseSidebar?: boolean;
};

const MOBILE_TABS: { tab: SidebarTab; label: string; icon: typeof Home }[] = [
  { tab: "home", label: "Beranda", icon: Home },
  { tab: "explore", label: "Jelajahi", icon: Search },
  { tab: "events", label: "Agenda", icon: Calendar },
  { tab: "library", label: "Pustaka", icon: Library },
  { tab: "profile", label: "Profil", icon: User },
];

export function AppShell({
  user,
  activeTab,
  title,
  headerLeading,
  onMobileRefresh,
  children,
  wide = false,
  fluid = false,
  fullBleed = false,
  hideMobileChrome = false,
}: AppShellProps) {
  const suppressMobileChrome = fullBleed || hideMobileChrome;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const currentLocation = useRouterState({
    select: (state) =>
      `${state.location.pathname}${state.location.searchStr ?? ""}`,
  });
  const redirectTarget =
    currentLocation.startsWith("/") && !currentLocation.startsWith("//")
      ? currentLocation
      : "/app";
  const isSignedIn = Boolean(user);
  const { data: membership } = useMembershipSummary(isSignedIn);
  // Reuse the social profile query already fetched by FloatingComposerButton so
  // sidebar, popover, and mobile header stay aligned with Profil Saya.
  const { data: myProfile } = useMySocialProfile(isSignedIn && !fullBleed);
  const displayUser = resolveShellDisplayUser(user, myProfile);

  const [isDark, setIsDark] = useLocalStorageFlag("anzabook-theme", "dark");

  const [isVoucherOpen, setIsVoucherOpen] = useState(false);
  const [appDownloadPlatform, setAppDownloadPlatform] = useState<
    "android" | "ios" | null
  >(null);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const cartCount = 0;

  const mountedRef = useRef(true);
  const isNavigatingTabRef = useRef(false);
  const queuedTabRef = useRef<SidebarTab | null>(null);
  const activeTabRef = useRef(activeTab);
  const currentLocationRef = useRef(currentLocation);

  useEffect(() => {
    activeTabRef.current = activeTab;
    currentLocationRef.current = currentLocation;
  }, [activeTab, currentLocation]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      isNavigatingTabRef.current = false;
      queuedTabRef.current = null;
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
  }, [isDark]);

  const handleToggleTheme = () => {
    setIsDark((prev) => !prev);
  };

  const handleTabChange = useCallback(
    (tab: SidebarTab) => {
      const dispatchTab = (targetTab: SidebarTab) => {
        const loc = currentLocationRef.current;
        const isAlreadyCleanTab =
          activeTabRef.current === targetTab &&
          (loc === `/app?tab=${targetTab}` ||
            (targetTab === "home" && loc === "/app"));

        if (isAlreadyCleanTab) {
          if (typeof window !== "undefined" && window.scrollY > 0) {
            const lenis = (
              window as Window & {
                __lenis?: { scrollTo?: (target: number) => void } | null;
              }
            ).__lenis;
            if (lenis && typeof lenis.scrollTo === "function") {
              lenis.scrollTo(0);
            } else {
              window.scrollTo({ top: 0, behavior: "smooth" });
            }
          }
          return;
        }

        // Coalesce rapid back-to-back tab clicks so intermediate stale targets
        // never pile up and replay sequentially after the user stops clicking.
        if (isNavigatingTabRef.current) {
          queuedTabRef.current = targetTab;
          return;
        }

        isNavigatingTabRef.current = true;
        void Promise.resolve(
          navigate({ to: "/app", search: { tab: targetTab } }),
        ).finally(() => {
          isNavigatingTabRef.current = false;
          if (!mountedRef.current) return;
          const nextQueued = queuedTabRef.current;
          queuedTabRef.current = null;
          if (nextQueued && nextQueued !== targetTab) {
            dispatchTab(nextQueued);
          }
        });
      };

      dispatchTab(tab);
    },
    [navigate],
  );

  const handleTabPrefetch = useCallback(
    (tab: SidebarTab) => {
      if (tab === activeTabRef.current) return;
      void prefetchAppTab(queryClient, tab, undefined, isSignedIn);
    },
    [queryClient, isSignedIn],
  );

  const handleOpenVoucher = useCallback(() => {
    if (!isSignedIn) {
      void navigate({
        to: "/sign-in",
        search: { redirect: redirectTarget },
      });
      return;
    }
    setIsVoucherOpen(true);
  }, [isSignedIn, navigate, redirectTarget]);

  const handleOpenAppDownload = useCallback((platform: "android" | "ios") => {
    setAppDownloadPlatform(platform);
  }, []);

  const handleOpenProfile = useCallback(() => {
    handleTabChange("profile");
  }, [handleTabChange]);

  const handleOpenSettings = useCallback(() => {
    handleTabChange("settings");
  }, [handleTabChange]);

  const membershipTier =
    membership?.status === "active" ? "Anggota Nakama" : "Akun Reguler";

  const iconButton =
    "inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring";

  return (
    <GlobalSearchProvider userId={user?.id} isSignedIn={isSignedIn}>
      <div
        className={`${
          fullBleed ? "h-dvh overflow-hidden" : "min-h-screen overflow-x-clip"
        } bg-background text-foreground flex flex-col md:grid md:grid-cols-[245px_minmax(0,1fr)]`}
      >
        <AppSidebar
          activeTab={activeTab}
          isExpanded
          onTabChange={handleTabChange}
          onTabPrefetch={handleTabPrefetch}
          user={displayUser}
          redirectTarget={redirectTarget}
          membershipTier={membershipTier}
          onOpenVoucher={handleOpenVoucher}
          onOpenAppDownload={handleOpenAppDownload}
          onOpenProfile={handleOpenProfile}
          onOpenSettings={handleOpenSettings}
        />

        <div
          className={`flex-1 flex flex-col min-w-0 ${fullBleed ? "min-h-0" : ""}`}
        >
          <header
            className={`${
              suppressMobileChrome ? "hidden md:flex" : "flex"
            } sticky top-0 z-30 border-b border-border/80 bg-background/95 backdrop-blur-md px-4 sm:px-6 py-3.5 items-center justify-between gap-2 select-none shrink-0`}
          >
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 min-h-11">
              <Link
                to="/"
                aria-label="Beranda AnzaBook"
                className="inline-flex min-h-11 items-center gap-2 text-foreground md:hidden shrink-0"
              >
                <AnzaLogoMark className="size-6" />
              </Link>
              {headerLeading ? (
                <>
                  <h1 className="sr-only">{title}</h1>
                  {headerLeading}
                </>
              ) : (
                <h1 className="sr-only md:not-sr-only font-serif text-lg sm:text-2xl font-bold truncate">
                  {title}
                </h1>
              )}
            </div>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <MobileHeaderSearchButton />

              {/* Mobile Profile Dropdown (mirrors desktop sidebar account menu + mobile actions) */}
              <MobileHeaderProfileMenu
                user={displayUser}
                redirectTarget={redirectTarget}
                onOpenProfile={() => handleTabChange("profile")}
                onOpenSettings={() => handleTabChange("settings")}
                mobileActions={{
                  unreadCount,
                  cartCount,
                  isDark,
                  onOpenNotifications: () => setIsNotificationsOpen(true),
                  onOpenCart: () => setIsCartOpen(true),
                  onOpenVoucher: () => setIsVoucherOpen(true),
                  onToggleTheme: handleToggleTheme,
                }}
              />

              {/* Desktop Top Bar Actions */}
              {user ? (
                <>
                  <button
                    type="button"
                    onClick={() => setIsVoucherOpen(true)}
                    className={`hidden md:inline-flex ${iconButton.replace("inline-flex ", "")}`}
                    aria-label="Klaim Voucher Hadiah"
                  >
                    <Gift className="size-5" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsNotificationsOpen(true)}
                    className={`hidden md:inline-flex relative ${iconButton.replace("inline-flex ", "")}`}
                    aria-label={
                      unreadCount > 0
                        ? `Notifikasi (${unreadCount} belum dibaca)`
                        : "Notifikasi"
                    }
                  >
                    <Bell className="size-5" aria-hidden="true" />
                    {unreadCount > 0 && (
                      <span className="absolute top-1.5 right-1.5 size-4 rounded-full bg-red-600 text-white text-[9px] font-bold font-mono flex items-center justify-center ring-2 ring-background">
                        {unreadCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsCartOpen(true)}
                    className={`hidden md:inline-flex relative ${iconButton.replace("inline-flex ", "")}`}
                    aria-label="Keranjang belanja"
                  >
                    <ShoppingCart className="size-5" aria-hidden="true" />
                    {cartCount > 0 && (
                      <span className="absolute top-1.5 right-1.5 size-4 rounded-full bg-red-600 text-white text-[9px] font-bold font-mono flex items-center justify-center ring-2 ring-background">
                        {cartCount}
                      </span>
                    )}
                  </button>
                </>
              ) : (
                <>
                  <Link
                    to="/sign-in"
                    search={{ redirect: redirectTarget }}
                    className="hidden md:inline-flex min-h-10 items-center rounded-lg border border-border px-3 text-xs sm:text-sm font-medium text-foreground hover:bg-muted transition-colors"
                  >
                    Masuk
                  </Link>
                  <Link
                    to="/sign-up"
                    search={{ redirect: redirectTarget }}
                    className="hidden md:inline-flex min-h-10 items-center rounded-lg bg-[var(--color-accent)] px-3 text-xs sm:text-sm font-semibold text-[var(--color-accent-ink)] hover:brightness-95 transition-[filter]"
                  >
                    Daftar
                  </Link>
                </>
              )}

              <button
                type="button"
                onClick={handleToggleTheme}
                className={`hidden md:inline-flex ${iconButton.replace("inline-flex ", "")}`}
                title={isDark ? "Ganti ke Mode Terang" : "Ganti ke Mode Gelap"}
                aria-label={
                  isDark ? "Ganti ke Mode Terang" : "Ganti ke Mode Gelap"
                }
              >
                {isDark ? (
                  <Sun className="size-5" />
                ) : (
                  <Moon className="size-5" />
                )}
              </button>
            </div>
          </header>

          {fullBleed ? (
            <main
              id="main-content"
              data-full-bleed="true"
              className="flex-1 min-h-0 w-full flex flex-col pb-0"
            >
              {children}
            </main>
          ) : (
            <MobilePullToRefresh
              onRefresh={onMobileRefresh}
              enabled={Boolean(onMobileRefresh)}
            >
              <main
                id="main-content"
                className={
                  fluid
                    ? `flex-1 min-h-[calc(100dvh-4.5rem)] w-full px-4 sm:px-6 lg:px-8 ${
                        hideMobileChrome
                          ? "pt-4 md:pt-6 pb-10 md:pb-8"
                          : "pt-6 pb-28 md:pb-8"
                      }`
                    : `flex-1 min-h-[calc(100dvh-4.5rem)] w-full mx-auto px-4 sm:px-8 ${
                        hideMobileChrome
                          ? "pt-4 md:pt-6 pb-10 md:pb-8"
                          : "pt-6 pb-28 md:pb-8"
                      } ${wide ? "max-w-6xl" : "max-w-5xl"}`
                }
              >
                {children}
              </main>

              <div className={hideMobileChrome ? "pb-0" : "pb-24 md:pb-0"}>
                <SiteFooter />
              </div>
            </MobilePullToRefresh>
          )}
        </div>

        {!suppressMobileChrome && (
          <nav
            aria-label="Navigasi Bawah Mobile"
            className="md:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] inset-x-3 z-40 mx-auto max-w-md flex items-center justify-between gap-0.5 rounded-2xl border border-[var(--color-rule)]/90 bg-[var(--color-paper-2)]/80 p-1.5 backdrop-blur-xl shadow-[0_10px_30px_rgba(19,17,15,0.12)] dark:bg-[var(--color-paper-2)]/75 dark:shadow-[0_12px_32px_rgba(0,0,0,0.48)]"
          >
            {MOBILE_TABS.map(({ tab, label, icon: Icon }) => {
              if (!user && tab === "profile") {
                return (
                  <Link
                    key="guest-login"
                    to="/sign-in"
                    search={{ redirect: redirectTarget }}
                    className="flex flex-1 flex-col items-center justify-center gap-0.5 min-h-12 min-w-0 px-1.5 py-1.5 text-[10px] font-sans font-semibold leading-tight rounded-xl text-[var(--color-accent-text)] hover:bg-[var(--color-ink)]/5 transition-colors focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <LogIn className="size-[19px]" strokeWidth={2} />
                    <span>Masuk</span>
                  </Link>
                );
              }
              const isActive = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => handleTabChange(tab)}
                  onMouseEnter={() => handleTabPrefetch(tab)}
                  onFocus={() => handleTabPrefetch(tab)}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex flex-1 flex-col items-center justify-center gap-0.5 min-h-12 min-w-0 px-1.5 py-1.5 text-[10px] font-sans leading-tight cursor-pointer rounded-xl transition-[background-color,color,transform] duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-ring ${
                    isActive
                      ? "bg-[var(--color-ink)] text-[var(--color-paper)] font-semibold shadow-xs"
                      : "text-[var(--color-muted)] hover:text-[var(--color-ink)] hover:bg-[var(--color-ink)]/5 font-medium"
                  }`}
                >
                  <Icon
                    className="size-[19px]"
                    strokeWidth={isActive ? 2.2 : 1.75}
                  />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </nav>
        )}

        {!suppressMobileChrome && (
          <FloatingComposerButton
            isSignedIn={isSignedIn}
            userRole={user?.role}
            redirectTarget={redirectTarget}
          />
        )}

        {appDownloadPlatform !== null && (
          <AppDownloadDialog
            isOpen
            platform={appDownloadPlatform}
            onClose={() => setAppDownloadPlatform(null)}
          />
        )}

        {user ? (
          <>
            {isVoucherOpen && (
              <GiftVoucherDialog
                isOpen
                onClose={() => setIsVoucherOpen(false)}
                userName={displayUser?.name ?? user.name}
              />
            )}
            {isNotificationsOpen && (
              <NotificationsDialog
                isOpen
                onClose={() => setIsNotificationsOpen(false)}
                unreadCount={unreadCount}
                onMarkAllRead={() => setUnreadCount(0)}
              />
            )}
            {isCartOpen && (
              <CartDialog
                isOpen
                onClose={() => setIsCartOpen(false)}
                cartCount={cartCount}
                onExplore={() => handleTabChange("explore")}
              />
            )}
          </>
        ) : null}
      </div>
    </GlobalSearchProvider>
  );
}

function MobileHeaderSearchButton() {
  const searchActions = useGlobalSearchActions();
  if (!searchActions) return null;
  return (
    <GlobalSearchTrigger
      variant="icon"
      onClick={() => searchActions.openSearch()}
      className="lg:hidden"
    />
  );
}

function MobileHeaderProfileMenu({
  user,
  redirectTarget,
  onOpenProfile,
  onOpenSettings,
  mobileActions,
}: {
  user: AccountProfileMenuUser | null;
  redirectTarget: string;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  mobileActions: AccountProfileMobileActions;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const menuListRef = useRef<HTMLDivElement | null>(null);

  const rawInstanceId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const triggerId = `header-profile-trigger-${rawInstanceId}`;
  const menuId = `header-profile-menu-${rawInstanceId}`;
  const anchorName = `--header-profile-anchor-${rawInstanceId}`;

  const positionFallbackPopover = () => {
    const popoverEl = popoverRef.current;
    const triggerEl = triggerRef.current;
    if (!popoverEl || !triggerEl) return;
    if (
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("position-area: block-end")
    ) {
      return;
    }
    const rect = triggerEl.getBoundingClientRect();
    const top = Math.min(rect.bottom + 8, window.innerHeight - 120);
    const right = Math.max(12, window.innerWidth - rect.right);
    popoverEl.style.top = `${top}px`;
    popoverEl.style.right = `${right}px`;
    popoverEl.style.left = "auto";
    popoverEl.style.bottom = "auto";
  };

  useEffect(() => {
    const popoverEl = popoverRef.current;
    if (!popoverEl) return;

    const handleToggle = (event: Event) => {
      const nextOpen =
        (event as ToggleEvent).newState === "open" ||
        popoverEl.matches(":popover-open");
      setIsOpen(nextOpen);
      if (nextOpen) {
        positionFallbackPopover();
      }
    };

    popoverEl.addEventListener("toggle", handleToggle);
    return () => {
      popoverEl.removeEventListener("toggle", handleToggle);
    };
  }, []);

  const closeMenu = () => {
    const popoverEl = popoverRef.current;
    if (popoverEl && popoverEl.matches(":popover-open")) {
      popoverEl.hidePopover();
    }
  };

  const handleToggleMenu = () => {
    const popoverEl = popoverRef.current;
    if (!popoverEl) {
      onOpenProfile();
      return;
    }
    if (popoverEl.matches(":popover-open")) {
      popoverEl.hidePopover();
      return;
    }
    positionFallbackPopover();
    popoverEl.showPopover();
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const popoverEl = popoverRef.current;
      if (popoverEl && !popoverEl.matches(":popover-open")) {
        positionFallbackPopover();
        popoverEl.showPopover();
      }
      requestAnimationFrame(() => {
        const items = menuListRef.current?.querySelectorAll<HTMLElement>(
          "a[href], button:not(:disabled)",
        );
        if (!items?.length) return;
        const target =
          event.key === "ArrowUp" ? items[items.length - 1] : items[0];
        target?.focus();
      });
    }
  };

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu();
      triggerRef.current?.focus();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = Array.from(
      menuListRef.current?.querySelectorAll<HTMLElement>(
        "a[href], button:not(:disabled)",
      ) ?? [],
    );
    if (items.length === 0) return;

    event.preventDefault();
    const currentIdx = items.indexOf(document.activeElement as HTMLElement);
    let nextIdx = 0;
    if (event.key === "Home") {
      nextIdx = 0;
    } else if (event.key === "End") {
      nextIdx = items.length - 1;
    } else if (event.key === "ArrowDown") {
      nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
    } else {
      nextIdx =
        currentIdx <= 0
          ? items.length - 1
          : (currentIdx - 1 + items.length) % items.length;
    }
    items[nextIdx]?.focus();
  };

  const badgeTotal = mobileActions.unreadCount + mobileActions.cartCount;

  return (
    <div className="md:hidden">
      <button
        id={triggerId}
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={menuId}
        aria-label={
          user ? `Menu akun ${user.name}` : "Menu akun dan masuk AnzaBook"
        }
        onClick={handleToggleMenu}
        onKeyDown={handleTriggerKeyDown}
        style={{ anchorName } as CSSProperties}
        className={`relative inline-flex size-11 items-center justify-center rounded-full transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
          isOpen ? "bg-muted/80" : "hover:bg-muted/70"
        }`}
      >
        {user ? (
          <EntityAvatar
            src={user.image}
            name={user.name}
            size="sm"
            shape="circle"
          />
        ) : (
          <span className="inline-flex size-9 items-center justify-center rounded-full border border-[var(--color-accent)]/30 bg-[var(--color-accent)]/15 text-[var(--color-accent-text)]">
            <LogIn className="size-4" aria-hidden="true" />
          </span>
        )}

        <span
          aria-hidden="true"
          className="absolute right-0 bottom-0 inline-flex size-4 items-center justify-center rounded-full border-2 border-background bg-foreground text-background"
        >
          <ChevronDown className="size-2.5" strokeWidth={2.5} />
        </span>

        {badgeTotal > 0 && (
          <span className="absolute top-1 right-0.5 size-2.5 rounded-full bg-red-600 ring-2 ring-background">
            <span className="sr-only">
              {badgeTotal} pemberitahuan belum dibaca
            </span>
          </span>
        )}
      </button>

      <div
        id={menuId}
        ref={popoverRef}
        popover="auto"
        style={{ positionAnchor: anchorName } as CSSProperties}
        className="header-profile-popover"
      >
        {isOpen && (
          <div
            ref={menuListRef}
            role="menu"
            aria-labelledby={triggerId}
            onKeyDown={handleMenuKeyDown}
            className="flex flex-col"
          >
            <AccountProfileMenuContent
              user={user}
              redirectTarget={redirectTarget}
              onClose={closeMenu}
              onOpenProfile={onOpenProfile}
              onOpenSettings={onOpenSettings}
              mobileActions={mobileActions}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function FloatingComposerButton({
  isSignedIn,
  userRole,
  redirectTarget,
}: {
  isSignedIn: boolean;
  userRole?: string | null;
  redirectTarget: string;
}) {
  const navigate = useNavigate();
  const { data: profile } = useMySocialProfile(isSignedIn);
  const createDraftMutation = useCreateManuscriptDraft();
  const canCreateBook =
    Boolean(profile?.canAccessAuthorStudio) ||
    profile?.authorStatus === "verified" ||
    Boolean(profile?.isApprovedWriter);
  const canCreateEvent =
    isSignedIn &&
    (roleHasPermission(userRole, { events: ["manage-any"] }) ||
      Boolean(
        profile?.managedCommunities?.some(
          (c) => c.verificationStatus === "verified",
        ),
      ));
  const canUsePaidTier =
    canCreateBook || Boolean(profile?.managedPublishers?.length);

  const handleStartBookManuscript = async () => {
    if (createDraftMutation.isPending) return;
    try {
      const created = await createDraftMutation.mutateAsync({
        title: "",
        synopsis: "",
        proposedDigitalPolicy: "nakama_subscription",
        chapters: [
          {
            chapterNumber: 1,
            titleId: "",
            contentId: "",
            estimatedMinutes: 5,
          },
        ],
      });
      void navigate({
        to: "/read/$slug",
        params: { slug: `manuscript-${created.id}` },
        search: {
          editorial: "edit",
          returnTo: "/studio?module=manuscripts",
        } as never,
      });
    } catch {
      void navigate({
        to: "/studio",
      });
    }
  };

  return (
    <div className="fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] md:right-6 md:bottom-6 z-40">
      <ComposerMenu
        isSignedIn={isSignedIn}
        canCreateBook={canCreateBook}
        canCreateEvent={canCreateEvent}
        canUsePaidTier={canUsePaidTier}
        floating
        onRequireSignIn={() => {
          void navigate({
            to: "/sign-in",
            search: { redirect: redirectTarget },
          });
        }}
        onStartBookManuscript={() => {
          void handleStartBookManuscript();
        }}
      />
    </div>
  );
}
