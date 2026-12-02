import { useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Bell,
  Calendar,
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
import { AnzaLogoMark } from "@/components/brand";
import { SiteFooter } from "@/components/site-footer";
import { useLocalStorageFlag } from "@/lib/use-local-storage-flag";
import { AppDownloadDialog } from "@/features/dashboard/components/app-download-dialog";
import {
  AppSidebar,
  type AppTab as SidebarTab,
} from "@/features/dashboard/components/app-sidebar";
import { CartDialog } from "@/features/dashboard/components/cart-dialog";
import { GiftVoucherDialog } from "@/features/dashboard/components/gift-voucher-dialog";
import { NotificationsDialog } from "@/features/dashboard/components/notifications-dialog";
import { useMembershipSummary } from "@/features/membership/hooks";
import { prefetchAppTab } from "@/features/dashboard/prefetch";

type ShellUser = {
  name: string;
  email: string;
  role?: string | null;
  image?: string | null;
};

type AppShellProps = {
  user: ShellUser | null;
  activeTab: SidebarTab | null;
  title: string;
  children: ReactNode;
  /** Page content width; detail pages read better a bit narrower. */
  wide?: boolean;
  /** Disables container padding and footer for fullscreen workspace views like /spots. */
  fullBleed?: boolean;
  /** Temporarily collapses the left nav rail on wide screens (e.g., /spots) without persisting to localStorage. */
  autoCollapseSidebar?: boolean;
};

const MOBILE_TABS: { tab: SidebarTab; label: string; icon: typeof Home }[] = [
  { tab: "home", label: "Home", icon: Home },
  { tab: "explore", label: "Explore", icon: Search },
  { tab: "events", label: "Agenda", icon: Calendar },
  { tab: "library", label: "Library", icon: Library },
  { tab: "profile", label: "Profile", icon: User },
];

export function AppShell({
  user,
  activeTab,
  title,
  children,
  wide = false,
  fullBleed = false,
}: AppShellProps) {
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

  const [isDark, setIsDark] = useLocalStorageFlag("anzabook-theme", "dark");
  const [isSidebarExpanded, setIsSidebarExpanded] = useState(false);

  const [isVoucherOpen, setIsVoucherOpen] = useState(false);
  const [appDownloadPlatform, setAppDownloadPlatform] = useState<
    "android" | "ios" | null
  >(null);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(5);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const cartCount = 0;

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
  }, [isDark]);

  const handleToggleTheme = () => {
    setIsDark((prev) => !prev);
  };

  const handleTabChange = (tab: SidebarTab) => {
    void navigate({ to: "/app", search: { tab } });
  };

  const handleTabPrefetch = (tab: SidebarTab) => {
    void prefetchAppTab(queryClient, tab, undefined, isSignedIn);
  };

  const membershipTier =
    membership?.status === "active" ? "Nakama Member" : "Free User";

  const iconButton =
    "p-2 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring";

  return (
    <div
      className={`${
        fullBleed ? "h-dvh overflow-hidden" : "min-h-screen overflow-x-clip"
      } bg-background text-foreground flex flex-col md:grid md:transition-[grid-template-columns] md:duration-200 md:ease-out motion-reduce:transition-none ${
        isSidebarExpanded
          ? "md:grid-cols-[245px_minmax(0,1fr)]"
          : "md:grid-cols-[72px_minmax(0,1fr)]"
      }`}
    >
      <AppSidebar
        activeTab={activeTab}
        isExpanded={isSidebarExpanded}
        onExpandedChange={setIsSidebarExpanded}
        onTabChange={handleTabChange}
        onTabPrefetch={handleTabPrefetch}
        user={user}
        redirectTarget={redirectTarget}
        membershipTier={membershipTier}
        onOpenVoucher={() => {
          if (!user) {
            void navigate({
              to: "/sign-in",
              search: { redirect: redirectTarget },
            });
            return;
          }
          setIsVoucherOpen(true);
        }}
        onOpenAppDownload={(platform) => setAppDownloadPlatform(platform)}
        onOpenProfile={() => handleTabChange("profile")}
        onOpenSettings={() => handleTabChange("settings")}
      />

      <div
        className={`flex-1 flex flex-col min-w-0 ${fullBleed ? "min-h-0" : ""}`}
      >
        <header className="sticky top-0 z-30 border-b border-border/80 bg-background/95 backdrop-blur-md px-4 sm:px-6 py-3.5 flex items-center justify-between gap-2 select-none shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <Link
              to="/"
              aria-label="Beranda AnzaBook"
              className="inline-flex min-h-11 items-center gap-2 text-foreground md:hidden shrink-0"
            >
              <AnzaLogoMark className="size-6" />
            </Link>
            <h1 className="font-serif text-lg sm:text-2xl font-bold truncate">
              {title}
            </h1>
          </div>

          <div className="flex items-center gap-1 sm:gap-2">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => setIsVoucherOpen(true)}
                  className={iconButton}
                  title="Klaim Voucher Hadiah"
                  aria-label="Klaim Voucher Hadiah"
                >
                  <Gift className="size-5" />
                </button>

                <button
                  type="button"
                  onClick={() => setIsNotificationsOpen(true)}
                  className={`relative ${iconButton}`}
                  title="Notifikasi"
                  aria-label={`Notifikasi (${unreadCount} belum dibaca)`}
                >
                  <Bell className="size-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1 right-1 size-4 rounded-full bg-red-600 text-white text-[9px] font-bold font-mono flex items-center justify-center ring-2 ring-background">
                      {unreadCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setIsCartOpen(true)}
                  className={`relative ${iconButton}`}
                  title="Keranjang Belanja"
                  aria-label={`Keranjang belanja (${cartCount} item)`}
                >
                  <ShoppingCart className="size-5" />
                  <span className="absolute top-1 right-1 size-4 rounded-full bg-red-600 text-white text-[9px] font-bold font-mono flex items-center justify-center ring-2 ring-background">
                    {cartCount}
                  </span>
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/sign-in"
                  search={{ redirect: redirectTarget }}
                  className="inline-flex min-h-10 items-center rounded-lg border border-border px-3 text-xs sm:text-sm font-medium text-foreground hover:bg-muted transition-colors"
                >
                  Masuk
                </Link>
                <Link
                  to="/sign-up"
                  search={{ redirect: redirectTarget }}
                  className="inline-flex min-h-10 items-center rounded-lg bg-[var(--color-accent)] px-3 text-xs sm:text-sm font-semibold text-[var(--color-accent-ink)] hover:brightness-95 transition-[filter]"
                >
                  Daftar
                </Link>
              </>
            )}

            <button
              type="button"
              onClick={handleToggleTheme}
              className={iconButton}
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

        <main
          id="main-content"
          className={
            fullBleed
              ? "flex-1 min-h-0 w-full flex flex-col pb-[61px] md:pb-0"
              : `flex-1 w-full mx-auto px-4 sm:px-8 pt-6 pb-24 md:pb-8 ${
                  wide ? "max-w-6xl" : "max-w-5xl"
                }`
          }
        >
          {children}
        </main>

        {!fullBleed && (
          <div className="pb-20 md:pb-0">
            <SiteFooter />
          </div>
        )}
      </div>

      <nav
        aria-label="Navigasi Bawah Mobile"
        className="md:hidden fixed bottom-0 inset-x-0 bg-background/95 backdrop-blur-md border-t border-border z-40 flex items-center justify-around py-1.5 px-3 shadow-lg"
      >
        {MOBILE_TABS.map(({ tab, label, icon: Icon }) => {
          if (!user && tab === "profile") {
            return (
              <Link
                key="guest-login"
                to="/sign-in"
                search={{ redirect: redirectTarget }}
                className="flex flex-col items-center justify-center min-h-[48px] min-w-[56px] px-2 py-1 text-[11px] font-mono rounded-lg text-[var(--color-accent-text)] font-semibold hover:bg-muted/40 transition-colors focus-visible:outline-2 focus-visible:outline-ring"
              >
                <LogIn className="size-5" />
                <span>Masuk</span>
              </Link>
            );
          }
          return (
            <button
              key={tab}
              type="button"
              onClick={() => handleTabChange(tab)}
              onMouseEnter={() => handleTabPrefetch(tab)}
              onFocus={() => handleTabPrefetch(tab)}
              aria-current={activeTab === tab ? "page" : undefined}
              className={`flex flex-col items-center justify-center min-h-[48px] min-w-[56px] px-2 py-1 text-[11px] font-mono cursor-pointer rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                activeTab === tab
                  ? "text-[var(--color-accent)] font-bold bg-muted/40"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="size-5" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <AppDownloadDialog
        isOpen={appDownloadPlatform !== null}
        platform={appDownloadPlatform}
        onClose={() => setAppDownloadPlatform(null)}
      />

      {user ? (
        <>
          <GiftVoucherDialog
            isOpen={isVoucherOpen}
            onClose={() => setIsVoucherOpen(false)}
            userName={user.name}
          />
          <NotificationsDialog
            isOpen={isNotificationsOpen}
            onClose={() => setIsNotificationsOpen(false)}
            unreadCount={unreadCount}
            onMarkAllRead={() => setUnreadCount(0)}
          />
          <CartDialog
            isOpen={isCartOpen}
            onClose={() => setIsCartOpen(false)}
            cartCount={cartCount}
            onExplore={() => handleTabChange("explore")}
          />
        </>
      ) : null}
    </div>
  );
}
