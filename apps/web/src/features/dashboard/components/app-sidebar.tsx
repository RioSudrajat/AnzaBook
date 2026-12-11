import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import {
  Building2,
  Calendar,
  Coins,
  Home,
  Library,
  LogIn,
  LogOut,
  PenTool,
  Sailboat,
  Search,
  Settings,
  Shield,
  User,
  Users,
} from "lucide-react";
import { hasStaffAccess } from "@starter/shared/permissions";
import { AnzaLogoMark } from "@/components/brand";
import { useMySocialProfile } from "@/features/social/hooks";
import { isUsableAssetUrl } from "@/lib/media-url";
import { performSignOut } from "@/lib/sign-out";

export type AppTab =
  "home" | "explore" | "events" | "library" | "profile" | "settings";

type AppSidebarProps = {
  activeTab: AppTab | null;
  isExpanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  onTabChange: (tab: AppTab) => void;
  onTabPrefetch?: (tab: AppTab) => void;
  user: {
    name: string;
    email: string;
    role?: string | null;
    image?: string | null;
  } | null;
  redirectTarget?: string;
  membershipTier?: string;
  onOpenVoucher: () => void;
  onOpenAppDownload: (platform: "android" | "ios") => void;
  onOpenProfile: () => void;
  onOpenSettings?: () => void;
};

function maskEmailAddress(email: string): string {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf("@");
  if (atIndex <= 0) return trimmed;
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex);
  const visible = local.slice(0, Math.min(2, local.length));
  const hiddenCount = Math.max(4, Math.min(10, local.length - visible.length));
  return `${visible}${"•".repeat(hiddenCount)}${domain}`;
}

export function SidebarToggleIcon({
  className = "size-5",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <line x1="8.5" y1="3" x2="8.5" y2="21" />
      <line x1="5.5" y1="8" x2="6.5" y2="8" strokeWidth="2" />
      <line x1="5.5" y1="12" x2="6.5" y2="12" strokeWidth="2" />
      <line x1="5.5" y1="16" x2="6.5" y2="16" strokeWidth="2" />
    </svg>
  );
}

function GiftBoxIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="10" width="18" height="11" rx="2" fill="#F59E0B" />
      <rect x="2" y="6" width="20" height="4" rx="1.5" fill="#D97706" />
      <rect x="10.5" y="6" width="3" height="15" fill="#EF4444" />
      <path d="M12 6C10 4 7 3.5 7 5.5C7 7.5 11 6.5 12 6Z" fill="#DC2626" />
      <path d="M12 6C14 4 17 3.5 17 5.5C17 7.5 13 6.5 12 6Z" fill="#DC2626" />
    </svg>
  );
}

const NAV_ITEMS: ReadonlyArray<{
  tab: AppTab;
  label: string;
  icon: typeof Home;
}> = [
  { tab: "home", label: "Beranda", icon: Home },
  { tab: "explore", label: "Jelajahi", icon: Search },
  { tab: "events", label: "Agenda", icon: Calendar },
  { tab: "library", label: "Pustaka", icon: Library },
  { tab: "profile", label: "Profil Saya", icon: User },
];

export function AppSidebar({
  activeTab,
  onTabChange,
  onTabPrefetch,
  user,
  redirectTarget = "/app",
  membershipTier = "Akun Reguler",
  onOpenVoucher,
  onOpenAppDownload,
  onOpenProfile,
  onOpenSettings,
}: AppSidebarProps) {
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);

  const queryClient = useQueryClient();
  const router = useRouter();
  const navigate = useNavigate();
  const { data: myProfile } = useMySocialProfile(Boolean(user));
  const managedPublishers = myProfile?.managedPublishers ?? [];
  const primaryManagedPublisher = managedPublishers[0] ?? null;

  const asideRef = useRef<HTMLElement | null>(null);
  const profileTriggerRef = useRef<HTMLButtonElement | null>(null);
  const profilePopoverRef = useRef<HTMLDivElement | null>(null);
  const profileMenuListRef = useRef<HTMLDivElement | null>(null);

  const rawInstanceId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const profileTriggerId = `sidebar-profile-trigger-${rawInstanceId}`;
  const profileMenuId = `sidebar-profile-menu-${rawInstanceId}`;
  const profileAnchorName = `--sidebar-profile-anchor-${rawInstanceId}`;

  const positionFallbackPopover = () => {
    const popoverEl = profilePopoverRef.current;
    const triggerEl = profileTriggerRef.current;
    if (!popoverEl || !triggerEl) return;
    if (
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("position-area: block-start")
    ) {
      return;
    }
    const rect = triggerEl.getBoundingClientRect();
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - 264));
    const bottom = Math.max(12, window.innerHeight - rect.top + 8);
    popoverEl.style.left = `${left}px`;
    popoverEl.style.bottom = `${bottom}px`;
    popoverEl.style.top = "auto";
  };

  useEffect(() => {
    const popoverEl = profilePopoverRef.current;
    if (!popoverEl) return;

    const handleToggle = (event: Event) => {
      const nextOpen =
        (event as ToggleEvent).newState === "open" ||
        popoverEl.matches(":popover-open");
      setIsProfileMenuOpen(nextOpen);
      if (nextOpen) {
        positionFallbackPopover();
      } else {
        setSignOutError(false);
      }
    };

    popoverEl.addEventListener("toggle", handleToggle);
    return () => {
      popoverEl.removeEventListener("toggle", handleToggle);
    };
  }, []);

  const closeProfileMenu = () => {
    const popoverEl = profilePopoverRef.current;
    if (popoverEl && popoverEl.matches(":popover-open")) {
      popoverEl.hidePopover();
    }
  };

  const safeRedirect =
    redirectTarget.startsWith("/") && !redirectTarget.startsWith("//")
      ? redirectTarget
      : "/app";

  const handleToggleProfileMenu = () => {
    const popoverEl = profilePopoverRef.current;
    if (!popoverEl) {
      if (user) {
        onOpenProfile();
      } else {
        void navigate({ to: "/sign-in", search: { redirect: safeRedirect } });
      }
      return;
    }

    if (popoverEl.matches(":popover-open")) {
      popoverEl.hidePopover();
      return;
    }

    positionFallbackPopover();
    popoverEl.showPopover();
  };

  const handleProfileTriggerKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
  ) => {
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const popoverEl = profilePopoverRef.current;
      if (popoverEl && !popoverEl.matches(":popover-open")) {
        positionFallbackPopover();
        popoverEl.showPopover();
      }
      requestAnimationFrame(() => {
        const items = profileMenuListRef.current?.querySelectorAll<HTMLElement>(
          "a[href], button:not(:disabled)",
        );
        if (!items?.length) return;
        const target =
          event.key === "ArrowUp" ? items[items.length - 1] : items[0];
        target?.focus();
      });
    }
  };

  const handleProfileMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeProfileMenu();
      profileTriggerRef.current?.focus();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = Array.from(
      profileMenuListRef.current?.querySelectorAll<HTMLElement>(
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

  const handleSignOut = async () => {
    setIsSigningOut(true);
    setSignOutError(false);
    try {
      closeProfileMenu();
      await performSignOut({
        queryClient,
        router,
        navigate: (opts) => navigate(opts),
        redirectTo: "/",
      });
    } catch {
      setSignOutError(true);
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <aside
      ref={asideRef}
      className="hidden md:flex sticky top-0 h-dvh w-full z-40 border-r border-border/80 bg-card/95 backdrop-blur-md flex-col justify-between py-5 px-3.5 select-none overflow-hidden"
    >
      <div className="flex flex-col gap-6 w-full">
        <div className="min-h-10 flex items-center w-full">
          <Link
            to="/app"
            search={{ tab: "home" }}
            onClick={() => onTabChange("home")}
            className="flex items-center gap-2.5 group cursor-pointer focus-visible:outline-2 focus-visible:outline-ring rounded-xl min-w-0 w-full p-1"
            title="AnzaBook"
          >
            <AnzaLogoMark className="size-7 text-foreground shrink-0 transition-transform group-hover:scale-105" />
            <div className="flex flex-col items-start leading-tight min-w-0">
              <span className="font-serif font-bold tracking-tight text-base text-foreground truncate">
                AnzaBook
              </span>
              <span className="font-mono text-[9px] uppercase tracking-wider text-muted-foreground truncate">
                Pustaka Digital
              </span>
            </div>
          </Link>
        </div>

        <div className="space-y-1 w-full">
          <p className="px-3 text-xs font-medium text-muted-foreground/80 mb-2">
            Menu
          </p>

          <nav className="flex flex-col gap-1 w-full" aria-label="Menu Utama">
            {NAV_ITEMS.map(({ tab, label, icon: Icon }) => (
              <button
                key={tab}
                type="button"
                onClick={() => onTabChange(tab)}
                onMouseEnter={() => onTabPrefetch?.(tab)}
                onFocus={() => onTabPrefetch?.(tab)}
                aria-current={activeTab === tab ? "page" : undefined}
                className={`flex items-center gap-3.5 rounded-xl px-3.5 py-2.5 text-sm w-full text-left transition-colors duration-150 cursor-pointer ${
                  activeTab === tab
                    ? "bg-neutral-900 dark:bg-zinc-800 text-white font-medium shadow-xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                }`}
                title={label}
              >
                <Icon className="size-5 shrink-0" aria-hidden="true" />
                <span className="truncate whitespace-nowrap">{label}</span>
              </button>
            ))}
          </nav>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 pt-3 w-full">
        <Link
          to="/membership"
          search={{}}
          className="flex items-center gap-3 rounded-xl border border-border/70 dark:border-zinc-800/80 bg-muted/30 hover:bg-muted/70 text-foreground px-3.5 py-2.5 text-xs font-medium w-full text-left transition-colors duration-150 cursor-pointer"
          title="Iuran Keanggotaan"
        >
          <Sailboat
            className="size-4 shrink-0 text-foreground"
            aria-hidden="true"
          />
          <span className="truncate whitespace-nowrap">Iuran Keanggotaan</span>
        </Link>

        <button
          type="button"
          onClick={onOpenVoucher}
          className="flex items-center gap-3 rounded-xl border border-border/70 dark:border-zinc-800/80 bg-muted/30 hover:bg-muted/70 text-foreground px-3.5 py-2.5 text-xs font-medium w-full text-left transition-colors duration-150 cursor-pointer"
          title="Hadiahkan Voucher"
        >
          <GiftBoxIcon className="size-4 shrink-0" />
          <span className="truncate whitespace-nowrap">Hadiahkan Voucher</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenAppDownload("android")}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl bg-muted/30 hover:bg-muted/70 text-foreground text-xs font-medium transition-colors cursor-pointer border border-border/70 dark:border-zinc-800/80"
            title="Aplikasi Android (Segera Hadir)"
          >
            <svg
              className="size-3.5"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M17.523 15.3414c-.5511 0-.9993-.4486-.9993-1.0003s.4482-1.0003.9993-1.0003c.552 0 .9993.4486.9993 1.0003s-.4473 1.0003-.9993 1.0003m-11.046 0c-.5511 0-.9993-.4486-.9993-1.0003s.4482-1.0003.9993-1.0003c.5511 0 .9993.4486.9993 1.0003s-.4482 1.0003-.9993 1.0003m11.4045-6.02l1.9973-3.4592a.416.416 0 00-.1521-.5676.416.416 0 00-.5676.1521l-2.0223 3.503C15.5902 8.4116 13.8533 8.125 12 8.125c-1.854 0-3.5906.2866-5.1368.8247L4.841 5.4467a.416.416 0 00-.5676-.1521.416.416 0 00-.1521.5676l1.9973 3.4592C2.6889 10.9658.3344 14.773.3344 19.167h23.3312c0-4.394-2.3545-8.2012-5.7836-9.8456" />
            </svg>
            <span>Android</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenAppDownload("ios")}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl bg-muted/30 hover:bg-muted/70 text-foreground text-xs font-medium transition-colors cursor-pointer border border-border/70 dark:border-zinc-800/80"
            title="Aplikasi iOS (Segera Hadir)"
          >
            <svg
              className="size-3.5"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.37c.63-.77 1.06-1.84.94-2.91-.91.04-2.02.61-2.67 1.38-.58.67-1.09 1.77-.95 2.82 1.02.08 2.06-.52 2.68-1.29z" />
            </svg>
            <span>iOS</span>
          </button>
        </div>

        {managedPublishers.length === 1 && primaryManagedPublisher && (
          <Link
            to={
              primaryManagedPublisher.verificationStatus === "verified"
                ? "/p/$slug/studio"
                : "/p/$slug"
            }
            params={{ slug: primaryManagedPublisher.slug }}
            className="flex min-h-10 items-center gap-3 rounded-xl border border-[var(--color-accent)]/35 bg-[var(--color-accent-soft)]/70 hover:bg-[var(--color-accent-soft)] text-[var(--color-ink)] px-3.5 py-2 text-xs font-semibold w-full text-left transition-colors duration-150 cursor-pointer"
            title={`Studio Penerbit ${primaryManagedPublisher.name}`}
          >
            <Building2
              className="size-4 shrink-0 text-[var(--color-accent-text)]"
              aria-hidden="true"
            />
            <span className="truncate whitespace-nowrap">
              Studio · {primaryManagedPublisher.name}
            </span>
          </Link>
        )}

        {managedPublishers.length > 1 && (
          <Link
            to="/app"
            search={{ tab: "publisher" }}
            className="flex min-h-10 items-center gap-3 rounded-xl border border-[var(--color-accent)]/35 bg-[var(--color-accent-soft)]/70 hover:bg-[var(--color-accent-soft)] text-[var(--color-ink)] px-3.5 py-2 text-xs font-semibold w-full text-left transition-colors duration-150 cursor-pointer"
            title="Studio Penerbit Anda"
          >
            <Building2
              className="size-4 shrink-0 text-[var(--color-accent-text)]"
              aria-hidden="true"
            />
            <span className="truncate whitespace-nowrap">
              Studio Penerbit ({managedPublishers.length})
            </span>
          </Link>
        )}

        {hasStaffAccess(user?.role) && (
          <Link
            to="/admin"
            className="flex items-center gap-3 rounded-xl border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-red-700 dark:text-red-400 px-3.5 py-2 text-xs font-semibold w-full text-left transition-colors duration-150 cursor-pointer"
            title="Panel Admin"
          >
            <Shield className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate whitespace-nowrap">Panel Admin</span>
          </Link>
        )}

        <button
          id={profileTriggerId}
          ref={profileTriggerRef}
          type="button"
          aria-haspopup="menu"
          aria-expanded={isProfileMenuOpen}
          aria-controls={profileMenuId}
          onClick={handleToggleProfileMenu}
          onKeyDown={handleProfileTriggerKeyDown}
          style={{ anchorName: profileAnchorName } as CSSProperties}
          className={`flex items-center gap-3 rounded-xl p-2 w-full transition-colors duration-150 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-ring ${
            isProfileMenuOpen
              ? "bg-muted/80 ring-1 ring-border"
              : user
                ? "hover:bg-muted/70"
                : "border border-border/70 bg-muted/30 hover:bg-muted/70"
          }`}
          title={user ? `Menu akun ${user.name}` : "Menu akun & masuk"}
        >
          {user ? (
            <div className="size-9 rounded-full bg-muted border border-border/80 flex items-center justify-center font-bold text-xs text-foreground shrink-0 overflow-hidden ring-1 ring-border/40">
              {isUsableAssetUrl(user.image) ? (
                <img
                  src={user.image}
                  alt={user.name}
                  className="size-full object-cover"
                />
              ) : (
                <span>{user.name.slice(0, 1).toUpperCase()}</span>
              )}
            </div>
          ) : (
            <div className="size-9 rounded-full bg-[var(--color-accent)]/15 border border-[var(--color-accent)]/30 flex items-center justify-center text-[var(--color-accent-text)] shrink-0">
              <LogIn className="size-4" aria-hidden="true" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-foreground truncate whitespace-nowrap">
              {user ? user.name : "Masuk / Buat Akun"}
            </p>
            <p className="text-[11px] text-muted-foreground truncate whitespace-nowrap">
              {user ? membershipTier : "Belum masuk · Mode Tamu"}
            </p>
          </div>
        </button>

        <div
          id={profileMenuId}
          ref={profilePopoverRef}
          popover="auto"
          style={{ positionAnchor: profileAnchorName } as CSSProperties}
          className="sidebar-profile-popover"
        >
          {isProfileMenuOpen && (
            <div
              ref={profileMenuListRef}
              role="menu"
              aria-labelledby={profileTriggerId}
              onKeyDown={handleProfileMenuKeyDown}
              className="flex flex-col"
            >
              {user ? (
                <Link
                  to="/app"
                  search={{ tab: "profile" }}
                  role="menuitem"
                  onClick={() => {
                    closeProfileMenu();
                    onOpenProfile();
                  }}
                  className="flex items-center gap-3 rounded-lg px-2.5 py-2.5 text-left transition-colors hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <div className="size-10 rounded-full bg-muted border border-border/80 flex items-center justify-center font-bold text-sm text-foreground shrink-0 overflow-hidden">
                    {isUsableAssetUrl(user.image) ? (
                      <img
                        src={user.image}
                        alt={user.name}
                        className="size-full object-cover"
                      />
                    ) : (
                      <span>{user.name.slice(0, 1).toUpperCase()}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-foreground truncate">
                      {user.name}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      Lihat profil
                    </p>
                  </div>
                </Link>
              ) : (
                <Link
                  to="/sign-in"
                  search={{ redirect: safeRedirect }}
                  role="menuitem"
                  onClick={closeProfileMenu}
                  className="flex items-center gap-3 rounded-lg px-2.5 py-2.5 text-left transition-colors hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <div className="size-10 rounded-full bg-[var(--color-accent)]/15 border border-[var(--color-accent)]/30 flex items-center justify-center text-[var(--color-accent-text)] shrink-0">
                    <LogIn className="size-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-foreground truncate">
                      Masuk ke AnzaBook
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      Lihat profil &amp; simpan bacaan
                    </p>
                  </div>
                </Link>
              )}

              <Link
                to="/membership"
                search={{}}
                role="menuitem"
                onClick={closeProfileMenu}
                className="flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-ring"
              >
                <Sailboat
                  className="size-4 shrink-0 text-[var(--color-accent-text)]"
                  aria-hidden="true"
                />
                <span className="truncate">Langganan Nakama</span>
              </Link>

              {user && (
                <SidebarStudioSwitcher
                  userRole={user.role}
                  onNavigate={closeProfileMenu}
                />
              )}

              <hr className="my-1.5 border-border/80" />

              <Link
                to="/app"
                search={{ tab: "settings" }}
                role="menuitem"
                onClick={() => {
                  closeProfileMenu();
                  onOpenSettings?.();
                }}
                className="flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground/90 transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <Settings
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="truncate">Pengaturan</span>
              </Link>

              <Link
                to="/partner-program"
                role="menuitem"
                onClick={closeProfileMenu}
                className="flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground/90 transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <Coins
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="truncate">Program Mitra</span>
              </Link>

              {user && (
                <>
                  <hr className="my-1.5 border-border/80" />
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isSigningOut}
                    onClick={() => void handleSignOut()}
                    className="flex min-h-11 w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted/70 cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <LogOut
                      className="size-4 shrink-0 mt-0.5 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground leading-tight">
                        {isSigningOut ? "Keluar…" : "Keluar"}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-muted-foreground truncate">
                        {maskEmailAddress(user.email)}
                      </p>
                    </div>
                  </button>
                  {signOutError && (
                    <p
                      role="alert"
                      className="px-2.5 pb-1 text-xs text-destructive"
                    >
                      Gagal keluar akun. Coba lagi.
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

function SidebarStudioSwitcher({
  userRole,
  onNavigate,
}: {
  userRole?: string | null;
  onNavigate: () => void;
}) {
  const { data: profile, isLoading } = useMySocialProfile(true);

  if (isLoading && !profile) {
    return (
      <>
        <hr className="my-1.5 border-border/80" />
        <p className="px-2.5 py-1.5 text-[11px] text-muted-foreground">
          Memuat ruang studio…
        </p>
      </>
    );
  }

  const managedPublishers = profile?.managedPublishers ?? [];
  const managedCommunities = profile?.managedCommunities ?? [];
  const canOpenAuthorStudio =
    Boolean(profile?.canAccessAuthorStudio) ||
    profile?.authorStatus === "verified" ||
    Boolean(profile?.isApprovedWriter);
  const isStaff = hasStaffAccess(userRole);

  return (
    <>
      <hr className="my-1.5 border-border/80" />
      <p className="px-2.5 pt-1 pb-1 text-[11px] font-medium text-muted-foreground">
        Ruang Pengelola &amp; Studio
      </p>

      <Link
        to="/app"
        search={{ tab: "profile", subtab: "author_studio" }}
        role="menuitem"
        onClick={onNavigate}
        className="flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground/90 transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      >
        <PenTool
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <span className="truncate flex-1">
          {canOpenAuthorStudio
            ? "Studio Penulis & Karya"
            : "Ruang Karya & Analitik"}
        </span>
      </Link>

      {managedPublishers.map((publisher) => (
        <Link
          key={publisher.id}
          to={
            publisher.verificationStatus === "verified"
              ? "/p/$slug/studio"
              : "/p/$slug"
          }
          params={{ slug: publisher.slug }}
          role="menuitem"
          onClick={onNavigate}
          className="flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground/90 transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Building2
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span className="truncate flex-1">Studio · {publisher.name}</span>
        </Link>
      ))}

      {managedPublishers.length === 0 && isStaff && (
        <Link
          to="/p/$slug/studio"
          params={{ slug: "anzabook" }}
          role="menuitem"
          onClick={onNavigate}
          className="flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground/90 transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Building2
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span className="truncate flex-1">Studio Redaksi AnzaBook</span>
        </Link>
      )}

      {managedCommunities.map((community) => (
        <Link
          key={community.id}
          to="/c/$slug"
          params={{ slug: community.slug }}
          role="menuitem"
          onClick={onNavigate}
          className="flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground/90 transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Users
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span className="truncate flex-1">Komunitas · {community.name}</span>
        </Link>
      ))}
    </>
  );
}
