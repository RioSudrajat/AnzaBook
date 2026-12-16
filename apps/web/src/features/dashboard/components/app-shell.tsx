import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Bell,
  Building2,
  Calendar,
  Gift,
  Home,
  LayoutGrid,
  Library,
  LogIn,
  Moon,
  PenTool,
  Search,
  Settings,
  Shield,
  ShoppingCart,
  Sun,
  User,
  Users,
  X,
} from "lucide-react";
import { hasStaffAccess } from "@starter/shared/permissions";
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
import { ComposerMenu } from "@/features/creator/components/composer-menu";
import { useMembershipSummary } from "@/features/membership/hooks";
import {
  useCreateManuscriptDraft,
  useMySocialProfile,
} from "@/features/social/hooks";
import { prefetchAppTab } from "@/features/dashboard/prefetch";
import {
  GlobalSearchProvider,
  useGlobalSearchModal,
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
  children: ReactNode;
  /** Page content width; detail pages read better a bit narrower. */
  wide?: boolean;
  /** Uses full available width without centering max-w cap (for 3-column fluid layouts like Home). */
  fluid?: boolean;
  /** Disables container padding and footer for fullscreen workspace views like /spots. */
  fullBleed?: boolean;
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
  children,
  wide = false,
  fluid = false,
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

  const [isVoucherOpen, setIsVoucherOpen] = useState(false);
  const [appDownloadPlatform, setAppDownloadPlatform] = useState<
    "android" | "ios" | null
  >(null);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isMobileStudioOpen, setIsMobileStudioOpen] = useState(false);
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
              <MobileHeaderSearchButton />
              {user ? (
                <>
                  <button
                    type="button"
                    onClick={() => setIsMobileStudioOpen(true)}
                    className={`md:hidden ${iconButton}`}
                    aria-label="Ruang Pengelola dan Studio"
                  >
                    <LayoutGrid className="size-5" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsVoucherOpen(true)}
                    className={iconButton}
                    aria-label="Klaim Voucher Hadiah"
                  >
                    <Gift className="size-5" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsNotificationsOpen(true)}
                    className={`relative ${iconButton}`}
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
                    className={`relative ${iconButton}`}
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
                : fluid
                  ? "flex-1 w-full px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-8"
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

        {!fullBleed && (
          <FloatingComposerButton
            isSignedIn={isSignedIn}
            redirectTarget={redirectTarget}
          />
        )}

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
            {isMobileStudioOpen && (
              <MobileStudioMenuDialog
                userRole={user.role}
                onClose={() => setIsMobileStudioOpen(false)}
                onOpenSettings={() => {
                  setIsMobileStudioOpen(false);
                  handleTabChange("settings");
                }}
              />
            )}
          </>
        ) : null}
      </div>
    </GlobalSearchProvider>
  );
}

function MobileHeaderSearchButton() {
  const searchModal = useGlobalSearchModal();
  if (!searchModal) return null;
  return (
    <GlobalSearchTrigger
      variant="icon"
      onClick={() => searchModal.openSearch()}
      className="lg:hidden"
    />
  );
}

function MobileStudioMenuDialog({
  userRole,
  onClose,
  onOpenSettings,
}: {
  userRole?: string | null;
  onClose: () => void;
  onOpenSettings: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { data: profile } = useMySocialProfile(true);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const managedPublishers = profile?.managedPublishers ?? [];
  const managedCommunities = profile?.managedCommunities ?? [];
  const isStaff = hasStaffAccess(userRole);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="mobile-studio-menu-title"
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      className="m-auto w-[min(92vw,380px)] rounded-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/60"
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
        <h2
          id="mobile-studio-menu-title"
          className="font-serif text-base font-bold"
        >
          Ruang Pengelola &amp; Studio
        </h2>
        <button
          type="button"
          onClick={onClose}
          autoFocus
          aria-label="Tutup menu studio"
          className="inline-flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="Tautan Studio Mobile" className="p-3 space-y-1">
        <Link
          to="/app"
          search={{ tab: "profile", subtab: "author_studio" }}
          onClick={onClose}
          className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm text-foreground hover:bg-muted"
        >
          <PenTool
            className="size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <span>Studio Penulis</span>
        </Link>

        {managedPublishers.map((pub) => (
          <Link
            key={pub.id}
            to="/p/$slug/studio"
            params={{ slug: pub.slug }}
            onClick={onClose}
            className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm text-foreground hover:bg-muted"
          >
            <Building2
              className="size-4 text-muted-foreground shrink-0"
              aria-hidden="true"
            />
            <span className="truncate">Studio {pub.name}</span>
          </Link>
        ))}

        {managedCommunities.map((comm) => (
          <Link
            key={comm.id}
            to="/c/$slug"
            params={{ slug: comm.slug }}
            onClick={onClose}
            className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm text-foreground hover:bg-muted"
          >
            <Users
              className="size-4 text-muted-foreground shrink-0"
              aria-hidden="true"
            />
            <span className="truncate">Komunitas {comm.name}</span>
          </Link>
        ))}

        {isStaff && (
          <Link
            to="/admin"
            onClick={onClose}
            className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-[var(--color-accent-text)] hover:bg-muted"
          >
            <Shield className="size-4 shrink-0" aria-hidden="true" />
            <span>Panel Pengelola AnzaBook</span>
          </Link>
        )}

        <hr className="my-2 border-border" />

        <button
          type="button"
          onClick={onOpenSettings}
          className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-foreground hover:bg-muted cursor-pointer"
        >
          <Settings
            className="size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <span>Pengaturan Akun</span>
        </button>
      </nav>
    </dialog>
  );
}

function FloatingComposerButton({
  isSignedIn,
  redirectTarget,
}: {
  isSignedIn: boolean;
  redirectTarget: string;
}) {
  const navigate = useNavigate();
  const { data: profile } = useMySocialProfile(isSignedIn);
  const createDraftMutation = useCreateManuscriptDraft();
  const canCreateBook =
    Boolean(profile?.canAccessAuthorStudio) ||
    profile?.authorStatus === "verified" ||
    Boolean(profile?.isApprovedWriter);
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
          returnTo: "/app?tab=profile&subtab=author_studio",
        } as never,
      });
    } catch {
      void navigate({
        to: "/app",
        search: { tab: "profile", subtab: "author_studio" },
      });
    }
  };

  return (
    <div className="fixed right-4 bottom-20 md:right-6 md:bottom-6 z-40">
      <ComposerMenu
        isSignedIn={isSignedIn}
        canCreateBook={canCreateBook}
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
