import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import {
  Link,
  useNavigate,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Calendar,
  Check,
  ChevronRight,
  ChevronsUpDown,
  CreditCard,
  Flag,
  Handshake,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Percent,
  Search,
  Shield,
  ShieldCheck,
  Sun,
  Users,
  Wallet,
  X,
} from "lucide-react";
import {
  canViewSlaQueueKey,
  formatStaffRolesSummary,
  roleHasPermission,
  type Permissions,
} from "@starter/shared/permissions";
import { AnzaLogoMark } from "@/components/brand";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import {
  useAdminDashboard,
  useAdminUserDossier,
  useAdminUsers,
} from "@/features/admin/hooks";
import { adminKeys } from "@/features/admin/queries";
import { useMySocialProfile } from "@/features/social/hooks";
import { performSignOut } from "@/lib/sign-out";
import { useLocalStorageFlag } from "@/lib/use-local-storage-flag";

type AdminNavItem = {
  id: string;
  label: string;
  to: string;
  icon: typeof LayoutDashboard;
  requiredPermission?: Permissions;
  requiredAnyPermissions?: readonly Permissions[];
};

type AdminNavGroup = {
  label: string;
  items: ReadonlyArray<AdminNavItem>;
};

export const ADMIN_NAV_GROUPS: ReadonlyArray<AdminNavGroup> = [
  {
    label: "Utama & Pengguna",
    items: [
      {
        id: "dashboard",
        label: "Dashboard",
        to: "/admin",
        icon: LayoutDashboard,
        requiredPermission: { dashboard: ["read"] },
      },
      {
        id: "users",
        label: "Pengguna & Pelanggan",
        to: "/admin/users",
        icon: Users,
        requiredPermission: { users: ["read"] },
      },
    ],
  },
  {
    label: "Pustaka & Mitra Digital",
    items: [
      {
        id: "catalog",
        label: "Katalog Buku & Buletin",
        to: "/admin/catalog",
        icon: BookOpen,
        requiredPermission: { catalog: ["read"] },
      },
      {
        id: "partners",
        label: "Mitra Ekosistem",
        to: "/admin/partners",
        icon: Handshake,
        requiredPermission: { partners: ["read"] },
      },
    ],
  },
  {
    label: "Ekonomi, Transaksi & Escrow",
    items: [
      {
        id: "economics",
        label: "Ekonomi & Afiliasi",
        to: "/admin/economics",
        icon: Percent,
        requiredPermission: { economics: ["read"] },
      },
      {
        id: "transactions",
        label: "Transaksi & Order",
        to: "/admin/transactions",
        icon: CreditCard,
        requiredPermission: { finance: ["read-orders"] },
      },
      {
        id: "payouts",
        label: "Escrow, Royalti & WD",
        to: "/admin/payouts",
        icon: Wallet,
        requiredPermission: { finance: ["read-summary"] },
      },
    ],
  },
  {
    label: "Acara, Moderasi & Keamanan",
    items: [
      {
        id: "events",
        label: "Agenda & Laporan Acara",
        to: "/admin/events",
        icon: Calendar,
        requiredPermission: { events: ["read"] },
      },
      {
        id: "spots",
        label: "Sudut Baca",
        to: "/admin/spots",
        icon: MapPin,
        requiredPermission: { spots: ["read"] },
      },
      {
        id: "moderation",
        label: "Moderasi Konten",
        to: "/admin/moderation",
        icon: Flag,
        requiredPermission: { moderation: ["read"] },
      },
      {
        id: "drm",
        label: "Keamanan DRM",
        to: "/admin/drm",
        icon: ShieldCheck,
        requiredPermission: { drm: ["read"] },
      },
    ],
  },
  {
    label: "Internal & Sistem",
    items: [
      {
        id: "system",
        label: "Tim Internal & Audit",
        to: "/admin/system",
        icon: Shield,
        requiredAnyPermissions: [{ audit: ["read"] }, { team: ["read"] }],
      },
    ],
  },
];

type AdminWorkstationShellProps = {
  user: {
    id: string;
    name: string;
    email: string;
    role?: string | null;
    image?: string | null;
  };
  children: ReactNode;
};

const subscribeNoop = () => () => {};
const getShortcutLabelClient = () =>
  /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)
    ? "⌘K"
    : "Ctrl K";
const getShortcutLabelServer = () => "Ctrl K";

function hidePopoverById(id: string) {
  const el = document.getElementById(id) as
    (HTMLElement & { hidePopover?: () => void }) | null;
  try {
    el?.hidePopover?.();
  } catch {
    // Ignore when popover is already closed or unsupported
  }
}

export function AdminWorkstationShell({
  user,
  children,
}: AdminWorkstationShellProps) {
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });

  const [isDark, setIsDark] = useLocalStorageFlag("anzabook-theme", "dark");
  const [railCollapsed, setRailCollapsed] = useLocalStorageFlag(
    "anzabook-admin-rail-collapsed",
    "1",
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const [isSigningOut, setIsSigningOut] = useState(false);
  const shortcutLabel = useSyncExternalStore(
    subscribeNoop,
    getShortcutLabelClient,
    getShortcutLabelServer,
  );

  const desktopNavRef = useRef<HTMLElement>(null);
  const mobileDialogRef = useRef<HTMLDialogElement>(null);

  const profileQuery = useMySocialProfile(true);
  const managedPublisher = profileQuery.data?.managedPublishers?.[0] ?? null;

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
  }, [isDark]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    const dialog = mobileDialogRef.current;
    if (!dialog) return;
    if (mobileNavOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [mobileNavOpen]);

  useEffect(() => {
    const activeLink = desktopNavRef.current?.querySelector<HTMLElement>(
      '[aria-current="page"]',
    );
    activeLink?.scrollIntoView({ block: "nearest" });
  }, [pathname]);

  // Cross-tab live sync: broadcast successful mutations so other open admin tabs update immediately
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof BroadcastChannel === "undefined"
    )
      return;
    const channel = new BroadcastChannel("anzabook-admin-live");
    channel.onmessage = (event) => {
      if (event.data?.type === "admin:mutated") {
        void queryClient.invalidateQueries({ queryKey: adminKeys.all });
      }
    };
    const unsubscribe = queryClient.getMutationCache().subscribe((event) => {
      if (
        event.type === "updated" &&
        event.mutation.state.status === "success"
      ) {
        channel.postMessage({ type: "admin:mutated" });
      }
    });
    return () => {
      unsubscribe();
      channel.close();
    };
  }, [queryClient]);

  const isLiveSyncing = useIsFetching({ queryKey: adminKeys.all }) > 0;

  const canManageTeam = roleHasPermission(user.role, { team: ["read"] });
  const canReadCatalog = roleHasPermission(user.role, { catalog: ["read"] });
  const canReadOrders = roleHasPermission(user.role, {
    finance: ["read-orders"],
  });
  const canReadAudit = roleHasPermission(user.role, { audit: ["read"] });
  const canReadUsers = roleHasPermission(user.role, { users: ["read"] });
  const canTraceDrm = roleHasPermission(user.role, { drm: ["trace"] });
  const canReadDashboard = roleHasPermission(user.role, {
    dashboard: ["read"],
  });

  const visibleGroups = ADMIN_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items
      .filter((item) => {
        if (item.requiredAnyPermissions?.length) {
          return item.requiredAnyPermissions.some((perm) =>
            roleHasPermission(user.role, perm),
          );
        }
        return (
          !item.requiredPermission ||
          roleHasPermission(user.role, item.requiredPermission)
        );
      })
      .map((item) =>
        item.id === "system" && !canManageTeam
          ? { ...item, label: "Log Audit Sistem" }
          : item,
      ),
  })).filter((group) => group.items.length > 0);

  const flatItems = visibleGroups.flatMap((g) => g.items);
  const activeItem =
    flatItems.find((item) =>
      item.to === "/admin"
        ? pathname === "/admin" || pathname === "/admin/"
        : pathname.startsWith(item.to),
    ) ?? flatItems[0];

  const isDashboardHome = pathname === "/admin" || pathname === "/admin/";
  const isNestedUserDossier =
    pathname.startsWith("/admin/users/") && pathname !== "/admin/users/";
  const nestedUserId = isNestedUserDossier
    ? decodeURIComponent(
        pathname.slice("/admin/users/".length).split("/")[0] ?? "",
      )
    : "";
  const formattedRole = formatStaffRolesSummary(user.role);

  const slaDashboardQuery = useAdminDashboard("30d", canReadDashboard);
  const dashboardSnap = slaDashboardQuery.data;
  const slaQueues = canReadDashboard
    ? (dashboardSnap?.slaQueues ?? []).filter((queue) =>
        canViewSlaQueueKey(user.role, queue.key),
      )
    : [];

  const badgeCountByNavId: Record<string, number> = {};
  let totalSlaPending = 0;
  for (const queue of slaQueues) {
    totalSlaPending += queue.pendingCount;
    if (
      queue.key === "publishers" ||
      queue.key === "authors" ||
      queue.key === "calendars"
    ) {
      badgeCountByNavId.partners =
        (badgeCountByNavId.partners ?? 0) + queue.pendingCount;
    } else if (queue.key === "spots") {
      badgeCountByNavId.spots =
        (badgeCountByNavId.spots ?? 0) + queue.pendingCount;
    } else if (queue.key === "event_reports") {
      badgeCountByNavId.events =
        (badgeCountByNavId.events ?? 0) + queue.pendingCount;
    } else if (queue.key === "content_reports") {
      badgeCountByNavId.moderation =
        (badgeCountByNavId.moderation ?? 0) + queue.pendingCount;
    } else if (queue.key === "drm_appeals") {
      badgeCountByNavId.drm = (badgeCountByNavId.drm ?? 0) + queue.pendingCount;
    } else if (
      queue.key === "payout_banks" ||
      queue.key === "payout_disbursements"
    ) {
      badgeCountByNavId.payouts =
        (badgeCountByNavId.payouts ?? 0) + queue.pendingCount;
    }
  }

  const serviceHealthItems = dashboardSnap?.serviceHealth ?? [];
  const totalServicesCount = serviceHealthItems.length;
  const healthyServicesCount = serviceHealthItems.filter(
    (svc) => svc.status === "healthy",
  ).length;
  const hasDegradedService = serviceHealthItems.some(
    (svc) => svc.status === "degraded",
  );

  const canAccessEditorialStudioShortcut =
    Boolean(managedPublisher) ||
    roleHasPermission(user.role, { catalog: ["read"] }) ||
    roleHasPermission(user.role, { partners: ["verify-publisher-author"] });
  const studioShortcutSlug = managedPublisher?.slug ?? "anzabook";
  const studioShortcutLabel = managedPublisher
    ? `Studio · ${managedPublisher.name}`
    : "Studio Redaksi";

  const nestedDossierQuery = useAdminUserDossier(
    isNestedUserDossier && canReadUsers ? nestedUserId : "",
  );
  const dossierBreadcrumbLabel = nestedDossierQuery.data?.profile.username
    ? `@${nestedDossierQuery.data.profile.username}`
    : (nestedDossierQuery.data?.profile.name ?? "Detail Pengguna");
  const dossierHeaderTitle =
    nestedDossierQuery.data?.profile.name ?? "Profil Pengguna 360°";

  const handleSignOut = async () => {
    setIsSigningOut(true);
    try {
      await performSignOut({
        queryClient,
        router,
        navigate,
        redirectTo: "/sign-in",
      });
    } finally {
      setIsSigningOut(false);
    }
  };

  const renderSidebarNav = (
    onSelect?: () => void,
    navRef?: React.RefObject<HTMLElement | null>,
    isMobileDrawer = false,
    isCollapsed = false,
  ) => (
    <nav
      ref={navRef}
      aria-label="Navigasi Konsol Admin"
      className={`flex-1 min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
        isMobileDrawer
          ? "px-3 py-3 space-y-3.5"
          : isCollapsed
            ? "px-2 py-2.5 space-y-2.5"
            : "px-3 py-2.5 space-y-3"
      }`}
    >
      {visibleGroups.map((group) => (
        <div key={group.label} className="space-y-1">
          {!isCollapsed && (
            <p className="px-2.5 pb-0.5 text-[11px] font-medium text-[var(--admin-rail-muted)] truncate">
              {group.label}
            </p>
          )}
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.to === "/admin"
                  ? pathname === "/admin" || pathname === "/admin/"
                  : pathname.startsWith(item.to);
              const queueBadge = badgeCountByNavId[item.id] ?? 0;
              return (
                <li key={item.id}>
                  <Link
                    to={item.to as "/admin"}
                    onClick={onSelect}
                    title={isCollapsed ? item.label : undefined}
                    aria-label={isCollapsed ? item.label : undefined}
                    aria-current={isActive ? "page" : undefined}
                    className={`relative flex items-center rounded-lg font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[var(--admin-chart-tangerine)] ${
                      isMobileDrawer
                        ? "min-h-11 justify-between gap-2.5 px-3 py-2 text-xs rounded-xl"
                        : isCollapsed
                          ? "h-10 justify-center px-0"
                          : "h-9 justify-between gap-2 px-2.5 text-[12.5px]"
                    } ${
                      isActive
                        ? "bg-[var(--admin-rail-active)] text-[var(--admin-rail-ink)] font-semibold"
                        : "text-[var(--admin-rail-muted)] hover:bg-[var(--admin-rail-surface)] hover:text-[var(--admin-rail-ink)]"
                    }`}
                  >
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[var(--admin-chart-tangerine)]"
                      />
                    )}
                    <span
                      className={`flex items-center min-w-0 ${
                        isCollapsed ? "justify-center" : "gap-2.5"
                      }`}
                    >
                      <Icon
                        className={`shrink-0 ${
                          isMobileDrawer ? "size-4" : "size-4"
                        } ${
                          isActive
                            ? "text-[var(--admin-chart-tangerine)]"
                            : "text-[var(--admin-rail-muted)]"
                        }`}
                        aria-hidden="true"
                      />
                      {!isCollapsed && (
                        <span className="truncate">{item.label}</span>
                      )}
                    </span>
                    {queueBadge > 0 &&
                      (isCollapsed ? (
                        <span
                          aria-label={`${queueBadge} antrean`}
                          className="absolute top-1.5 right-1.5 size-2 rounded-full bg-[var(--admin-chart-tangerine)]"
                        />
                      ) : (
                        <span className="inline-flex min-w-5 items-center justify-center rounded-md bg-[var(--admin-chart-tangerine)] px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums leading-none text-[#151311] shrink-0">
                          {queueBadge > 99 ? "99+" : queueBadge}
                        </span>
                      ))}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  const renderSidebarFooter = (
    onSelect?: () => void,
    isMobileDrawer = false,
    isCollapsed = false,
  ) => {
    const popoverId = isMobileDrawer
      ? "admin-workspace-switcher-mobile"
      : "admin-workspace-switcher-desktop";
    const anchorName = isMobileDrawer
      ? "--admin-ws-mobile"
      : "--admin-ws-desktop";
    const closeAll = () => {
      hidePopoverById(popoverId);
      onSelect?.();
    };

    return (
      <div
        className={`mt-auto border-t border-[var(--admin-rail-rule)] bg-[var(--admin-rail-bg)] shrink-0 ${
          isCollapsed ? "p-2" : "p-3"
        }`}
      >
        <button
          type="button"
          popoverTarget={popoverId}
          style={{ anchorName } as CSSProperties}
          title={isCollapsed ? "Ganti ruang kerja" : undefined}
          aria-label="Ganti ruang kerja AnzaBook"
          className={`flex w-full items-center rounded-xl border border-[var(--admin-rail-rule)] bg-[var(--admin-rail-surface)] text-left hover:border-[var(--admin-rail-muted)]/50 transition-colors cursor-pointer ${
            isCollapsed
              ? "h-11 justify-center p-1"
              : "justify-between gap-2.5 px-2.5 py-2"
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-[var(--admin-chart-tangerine)] text-[#151311]">
              <LayoutDashboard className="size-4" aria-hidden="true" />
            </span>
            {!isCollapsed && (
              <span className="min-w-0 leading-tight">
                <span className="block text-xs font-semibold text-[var(--admin-rail-ink)] truncate">
                  Konsol Admin
                </span>
                <span className="block text-[10.5px] text-[var(--admin-rail-muted)] truncate">
                  Operasional · Studio · App
                </span>
              </span>
            )}
          </span>
          {!isCollapsed && (
            <ChevronsUpDown
              className="size-3.5 shrink-0 text-[var(--admin-rail-muted)]"
              aria-hidden="true"
            />
          )}
        </button>

        <div
          id={popoverId}
          popover="auto"
          style={{ positionAnchor: anchorName } as CSSProperties}
          className="admin-workspace-popover admin-obsidian-rail w-60 rounded-xl border border-[var(--admin-rail-rule)] bg-[var(--admin-rail-surface)] p-1.5 shadow-2xl"
        >
          <p className="px-2.5 py-1.5 text-[10.5px] font-semibold text-[var(--admin-rail-muted)]">
            Ruang Kerja
          </p>
          <Link
            to="/admin"
            onClick={closeAll}
            className="flex min-h-10 items-center justify-between gap-2 rounded-lg bg-[var(--admin-rail-active)] px-2.5 py-1.5 text-xs font-semibold text-[var(--admin-rail-ink)]"
          >
            <span className="flex items-center gap-2 min-w-0">
              <LayoutDashboard
                className="size-3.5 text-[var(--admin-chart-tangerine)] shrink-0"
                aria-hidden="true"
              />
              <span className="truncate">Konsol Admin</span>
            </span>
            <Check
              className="size-3.5 text-[var(--admin-chart-tangerine)] shrink-0"
              aria-hidden="true"
            />
          </Link>
          {canAccessEditorialStudioShortcut && (
            <Link
              to="/p/$slug/studio"
              params={{ slug: studioShortcutSlug }}
              onClick={closeAll}
              className="mt-0.5 flex min-h-10 items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--admin-rail-muted)] hover:bg-[var(--admin-rail-active)] hover:text-[var(--admin-rail-ink)]"
            >
              <span className="flex items-center gap-2 min-w-0">
                <BookOpen className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{studioShortcutLabel}</span>
              </span>
              <ArrowUpRight className="size-3 shrink-0" aria-hidden="true" />
            </Link>
          )}
          <Link
            to="/app"
            search={{ tab: "home" }}
            onClick={closeAll}
            className="mt-0.5 flex min-h-10 items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--admin-rail-muted)] hover:bg-[var(--admin-rail-active)] hover:text-[var(--admin-rail-ink)]"
          >
            <span className="flex items-center gap-2 min-w-0">
              <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Kembali ke App</span>
            </span>
          </Link>
        </div>
      </div>
    );
  };

  const renderLivePulse = (compact = false) => {
    if (!canReadDashboard) {
      return (
        <span className="text-xs text-muted-foreground truncate">
          {formattedRole}
        </span>
      );
    }
    const guests = dashboardSnap?.appTraffic?.guestVisitorsInPeriod ?? 0;
    const activeUsers = dashboardSnap?.appTraffic?.signedInActiveInPeriod ?? 0;
    return (
      <div
        className={`flex items-center flex-wrap gap-x-2.5 gap-y-0.5 text-muted-foreground ${
          compact ? "text-[11.5px]" : "text-xs"
        }`}
      >
        <span
          title="Pembaruan otomatis aktif saat tab terbuka"
          className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-semibold text-foreground"
        >
          <span
            aria-hidden="true"
            className={`size-2 rounded-full bg-[var(--admin-chart-tangerine)] ${
              isLiveSyncing ? "animate-pulse motion-reduce:animate-none" : ""
            }`}
          />
          {!compact && <span>Live</span>}
        </span>
        <span aria-hidden="true" className="text-[var(--color-rule)]">
          ·
        </span>
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <strong className="font-sans font-bold tabular-nums text-foreground">
            {dashboardSnap ? guests.toLocaleString("id-ID") : "…"}
          </strong>
          <span>{compact ? "tamu" : "tamu app"}</span>
        </span>
        <span aria-hidden="true" className="text-[var(--color-rule)]">
          ·
        </span>
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <strong className="font-sans font-bold tabular-nums text-foreground">
            {dashboardSnap ? activeUsers.toLocaleString("id-ID") : "…"}
          </strong>
          <span>{compact ? "akun" : "akun aktif"}</span>
        </span>
        <span aria-hidden="true" className="text-[var(--color-rule)]">
          ·
        </span>
        <Link
          to="/admin"
          className="inline-flex items-center gap-1 whitespace-nowrap hover:text-foreground transition-colors"
        >
          <strong
            className={`font-sans font-bold tabular-nums ${
              totalSlaPending > 0
                ? "text-[var(--color-accent-text)]"
                : "text-foreground"
            }`}
          >
            {dashboardSnap ? totalSlaPending.toLocaleString("id-ID") : "…"}
          </strong>
          <span>{compact ? "SLA" : "antrean SLA"}</span>
        </Link>
        {totalServicesCount > 0 && (
          <>
            <span aria-hidden="true" className="text-[var(--color-rule)]">
              ·
            </span>
            <Link
              to="/admin"
              className="inline-flex items-center gap-1 whitespace-nowrap hover:text-foreground transition-colors"
            >
              <strong
                className={`font-sans font-bold tabular-nums ${
                  hasDegradedService
                    ? "text-[var(--color-accent-text)]"
                    : "text-foreground"
                }`}
              >
                {healthyServicesCount}/{totalServicesCount}
              </strong>
              <span>{compact ? "sehat" : "layanan sehat"}</span>
            </Link>
          </>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[var(--admin-rail-bg)] text-[var(--color-ink)] flex flex-col md:flex-row">
      {/* Desktop Obsidian Left Rail */}
      <aside
        className={`admin-obsidian-rail hidden md:flex sticky top-0 h-dvh flex-col shrink-0 select-none overscroll-contain ${
          railCollapsed ? "w-[72px]" : "w-[248px]"
        }`}
      >
        <div
          className={`flex h-14 items-center shrink-0 ${
            railCollapsed ? "justify-center px-2" : "justify-between gap-2 px-4"
          }`}
        >
          {!railCollapsed && (
            <Link to="/admin" className="flex items-center gap-2.5 min-w-0">
              <AnzaLogoMark className="size-6 shrink-0" />
              <span className="font-serif text-[15px] font-bold tracking-tight text-[var(--admin-rail-ink)] truncate">
                AnzaBook
              </span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setRailCollapsed((prev) => !prev)}
            aria-label={
              railCollapsed ? "Perluas sidebar admin" : "Lipat sidebar admin"
            }
            aria-expanded={!railCollapsed}
            title={railCollapsed ? "Perluas sidebar" : "Lipat sidebar"}
            className="inline-flex size-8 items-center justify-center rounded-lg border border-[var(--admin-rail-rule)] bg-[var(--admin-rail-surface)] text-[var(--admin-rail-muted)] hover:text-[var(--admin-rail-ink)] cursor-pointer shrink-0"
          >
            {railCollapsed ? (
              <PanelLeftOpen className="size-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {renderSidebarNav(undefined, desktopNavRef, false, railCollapsed)}
        {renderSidebarFooter(undefined, false, railCollapsed)}
      </aside>

      {/* Mobile Obsidian Top Bar */}
      <header className="admin-obsidian-rail sticky top-0 z-30 flex h-14 items-center justify-between gap-2 px-3 md:hidden shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Buka menu navigasi admin"
            className="inline-flex size-10 items-center justify-center rounded-xl border border-[var(--admin-rail-rule)] bg-[var(--admin-rail-surface)] text-[var(--admin-rail-ink)] cursor-pointer shrink-0"
          >
            <Menu className="size-5" aria-hidden="true" />
          </button>
          <Link to="/admin" className="flex items-center gap-2 min-w-0">
            <AnzaLogoMark className="size-5 shrink-0" />
            <span className="font-serif text-[15px] font-bold text-[var(--admin-rail-ink)] truncate">
              {isNestedUserDossier
                ? dossierHeaderTitle
                : isDashboardHome
                  ? "AnzaBook Admin"
                  : (activeItem?.label ?? "AnzaBook Admin")}
            </span>
          </Link>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            aria-label="Cari modul admin"
            className="inline-flex size-10 items-center justify-center rounded-full border border-[var(--admin-rail-rule)] bg-[var(--admin-rail-surface)] text-[var(--admin-rail-muted)] hover:text-[var(--admin-rail-ink)] cursor-pointer"
          >
            <Search className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            popoverTarget="admin-account-popover"
            aria-label="Buka menu akun staf"
            className="inline-flex size-10 items-center justify-center rounded-full bg-[var(--admin-chart-tangerine)] text-[#151311] font-sans text-xs font-bold cursor-pointer overflow-hidden"
          >
            {user.image ? (
              <EntityAvatar
                name={user.name || "Admin"}
                src={user.image}
                size="sm"
              />
            ) : (
              <span>{(user.name || "A").trim().charAt(0).toUpperCase()}</span>
            )}
          </button>
        </div>
      </header>

      {/* Inset Warm Manila Content Sheet */}
      <div className="flex min-w-0 flex-1 flex-col md:p-2.5 md:pl-0">
        <div className="flex min-w-0 flex-1 flex-col rounded-t-2xl md:rounded-2xl bg-[var(--color-paper)] text-[var(--color-ink)] md:border md:border-[var(--admin-rail-rule)] overflow-x-clip">
          {/* Mobile Slim Operational Pulse Strip */}
          {canReadDashboard && (
            <div className="flex items-center justify-between gap-2 rounded-t-2xl border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-2.5 md:hidden">
              {renderLivePulse(true)}
            </div>
          )}

          {/* Desktop Slim Top Utility Bar */}
          <header className="hidden md:flex sticky top-0 z-20 h-[52px] items-center justify-between gap-4 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)]/95 backdrop-blur-md px-6 md:rounded-t-2xl shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              {!isDashboardHome && (
                <>
                  <nav
                    aria-label="Breadcrumb"
                    className="flex items-center gap-1.5 text-xs text-muted-foreground shrink-0"
                  >
                    <Link
                      to="/admin"
                      className="hover:text-foreground transition-colors"
                    >
                      Admin
                    </Link>
                    {activeItem && (
                      <>
                        <ChevronRight
                          className="size-3.5 text-muted-foreground/60 shrink-0"
                          aria-hidden="true"
                        />
                        {isNestedUserDossier ? (
                          <>
                            <Link
                              to="/admin/users"
                              className="hover:text-foreground transition-colors"
                            >
                              {activeItem.label}
                            </Link>
                            <ChevronRight
                              className="size-3.5 text-muted-foreground/60 shrink-0"
                              aria-hidden="true"
                            />
                            <span className="font-semibold text-foreground truncate max-w-44">
                              {dossierBreadcrumbLabel}
                            </span>
                          </>
                        ) : (
                          <span className="font-semibold text-foreground truncate max-w-52">
                            {activeItem.label}
                          </span>
                        )}
                      </>
                    )}
                  </nav>
                  <span
                    aria-hidden="true"
                    className="h-3.5 w-px bg-[var(--color-rule)] shrink-0"
                  />
                </>
              )}
              <div className="min-w-0 overflow-hidden">{renderLivePulse()}</div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                aria-label="Cari atau lompat ke modul admin"
                className="inline-flex h-8.5 w-48 items-center justify-between gap-2 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-xs text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Search className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">Cari…</span>
                </span>
                <kbd className="inline-flex items-center rounded border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-1.5 py-0.5 font-mono text-[10px] leading-none text-muted-foreground">
                  {shortcutLabel}
                </kbd>
              </button>

              <button
                type="button"
                onClick={() => setIsDark((prev) => !prev)}
                aria-label={
                  isDark ? "Ganti ke Mode Terang" : "Ganti ke Mode Gelap"
                }
                title={isDark ? "Mode Terang" : "Mode Gelap"}
                className="inline-flex size-8.5 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors cursor-pointer"
              >
                {isDark ? (
                  <Sun className="size-4" aria-hidden="true" />
                ) : (
                  <Moon className="size-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                popoverTarget="admin-account-popover"
                aria-label={`Menu akun ${user.name}`}
                title={`${user.name} · ${formattedRole}`}
                className="inline-flex size-8.5 items-center justify-center rounded-full bg-foreground text-background font-sans text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer overflow-hidden"
              >
                {user.image ? (
                  <EntityAvatar
                    name={user.name || "Admin"}
                    src={user.image}
                    size="sm"
                  />
                ) : (
                  <span>
                    {(user.name || "A").trim().charAt(0).toUpperCase()}
                  </span>
                )}
              </button>
            </div>
          </header>

          {/* Shared Admin Account Popover (Desktop + Mobile) */}
          <div
            id="admin-account-popover"
            popover="auto"
            className="admin-account-popover w-64 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-2 text-foreground shadow-xl"
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--color-rule)] px-2 pb-2.5 pt-1">
              <EntityAvatar
                name={user.name || "Admin"}
                src={user.image}
                size="sm"
              />
              <div className="min-w-0 leading-tight">
                <p className="text-xs font-semibold text-foreground truncate">
                  {user.name}
                </p>
                <p className="text-[11px] text-muted-foreground truncate">
                  {formattedRole}
                </p>
                <p className="text-[10.5px] text-muted-foreground/80 truncate">
                  {user.email}
                </p>
              </div>
            </div>
            <div className="mt-1.5 space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setIsDark((prev) => !prev);
                  hidePopoverById("admin-account-popover");
                }}
                className="flex w-full min-h-10 items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-foreground hover:bg-[var(--color-paper-3)] cursor-pointer md:hidden"
              >
                {isDark ? (
                  <Sun className="size-3.5" aria-hidden="true" />
                ) : (
                  <Moon className="size-3.5" aria-hidden="true" />
                )}
                <span>{isDark ? "Mode Terang" : "Mode Gelap"}</span>
              </button>
              <Link
                to="/app"
                search={{ tab: "home" }}
                onClick={() => hidePopoverById("admin-account-popover")}
                className="flex w-full min-h-10 items-center gap-2 rounded-lg px-2.5 text-xs font-medium text-foreground hover:bg-[var(--color-paper-3)]"
              >
                <ArrowLeft className="size-3.5" aria-hidden="true" />
                <span>Kembali ke App</span>
              </Link>
              <button
                type="button"
                disabled={isSigningOut}
                onClick={() => {
                  hidePopoverById("admin-account-popover");
                  void handleSignOut();
                }}
                className="flex w-full min-h-10 items-center gap-2 rounded-lg px-2.5 text-left text-xs font-semibold text-[var(--admin-chart-danger)] hover:bg-[var(--color-paper-3)] cursor-pointer disabled:opacity-50"
              >
                <LogOut className="size-3.5" aria-hidden="true" />
                <span>{isSigningOut ? "Keluar…" : "Keluar"}</span>
              </button>
            </div>
          </div>

          <main
            id="main-content"
            className="flex-1 w-full px-4 sm:px-6 lg:px-7 py-5 sm:py-6 overflow-x-clip"
          >
            {!isDashboardHome && !isNestedUserDossier && (
              <header className="mb-3 flex flex-wrap items-center gap-2">
                <h1 className="font-serif text-2xl sm:text-[26px] font-bold tracking-tight text-foreground truncate">
                  {activeItem?.label ?? "Konsol Admin"}
                </h1>
              </header>
            )}
            {children}
          </main>
        </div>
      </div>

      {/* Mobile Obsidian Drawer */}
      <dialog
        ref={mobileDialogRef}
        aria-label="Menu navigasi konsol admin"
        onCancel={(e) => {
          e.preventDefault();
          setMobileNavOpen(false);
        }}
        onClick={(e) => {
          if (e.target === mobileDialogRef.current) {
            setMobileNavOpen(false);
          }
        }}
        className="admin-obsidian-rail md:hidden m-0 h-dvh max-h-dvh w-72 max-w-[85vw] border-r border-[var(--admin-rail-rule)] p-0 shadow-2xl overscroll-contain backdrop:bg-black/65"
      >
        <div className="flex h-full flex-col">
          <div className="flex h-14 items-center justify-between border-b border-[var(--admin-rail-rule)] px-4 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <AnzaLogoMark className="size-6 shrink-0" />
              <span className="font-serif text-sm font-bold text-[var(--admin-rail-ink)] truncate">
                AnzaBook Admin
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Tutup menu navigasi"
              className="inline-flex size-11 items-center justify-center rounded-lg text-[var(--admin-rail-muted)] hover:bg-[var(--admin-rail-surface)] hover:text-[var(--admin-rail-ink)] cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          {renderSidebarNav(
            () => setMobileNavOpen(false),
            undefined,
            true,
            false,
          )}
          {renderSidebarFooter(() => setMobileNavOpen(false), true, false)}
        </div>
      </dialog>

      {commandOpen && (
        <AdminCommandDialog
          items={flatItems}
          canReadUsers={canReadUsers}
          canReadCatalog={canReadCatalog}
          canReadOrders={canReadOrders}
          canReadAudit={canReadAudit}
          canTraceDrm={canTraceDrm}
          query={commandQuery}
          onQueryChange={setCommandQuery}
          onClose={() => {
            setCommandOpen(false);
            setCommandQuery("");
          }}
          onSelect={(to, search, params) => {
            setCommandOpen(false);
            setCommandQuery("");
            void navigate({
              to: to as "/admin",
              params: params as never,
              search: search as never,
            });
          }}
        />
      )}
    </div>
  );
}

type CommandEntry = {
  id: string;
  label: string;
  subtitle?: string;
  avatarSrc?: string | null;
  isUserEntity?: boolean;
  to: string;
  params?: Record<string, string>;
  search?: Record<string, string>;
  icon: typeof LayoutDashboard;
};

const UUID_LIKE_REGEX = /^[0-9a-f]{8}-[0-9a-f-]{4,}$/i;

function AdminCommandDialog({
  items,
  canReadUsers,
  canReadCatalog,
  canReadOrders,
  canReadAudit,
  canTraceDrm,
  query,
  onQueryChange,
  onClose,
  onSelect,
}: {
  items: ReadonlyArray<AdminNavItem>;
  canReadUsers: boolean;
  canReadCatalog: boolean;
  canReadOrders: boolean;
  canReadAudit: boolean;
  canTraceDrm: boolean;
  query: string;
  onQueryChange: (val: string) => void;
  onClose: () => void;
  onSelect: (
    to: string,
    search?: Record<string, string>,
    params?: Record<string, string>,
  ) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [debouncedQuery, setDebouncedQuery] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const trimmed = query.trim();
  const canSearchUsers = canReadUsers && trimmed.length >= 2;

  useEffect(() => {
    if (!canSearchUsers) return;
    const timer = window.setTimeout(() => setDebouncedQuery(trimmed), 200);
    return () => window.clearTimeout(timer);
  }, [canSearchUsers, trimmed]);

  const effectiveUserQuery = canSearchUsers ? debouncedQuery : "";
  const userPreviewQuery = useAdminUsers(
    { search: effectiveUserQuery, limit: 5, offset: 0 },
    canSearchUsers && effectiveUserQuery.length >= 2,
  );

  const matchedModules: CommandEntry[] = items
    .filter((item) => item.label.toLowerCase().includes(trimmed.toLowerCase()))
    .map((item) => ({
      id: item.id,
      label: item.label,
      to: item.to,
      icon: item.icon,
    }));

  const matchedUsers: CommandEntry[] =
    canReadUsers && effectiveUserQuery.length >= 2
      ? (userPreviewQuery.data?.data ?? []).map((u) => ({
          id: `user-${u.id}`,
          label: u.name,
          subtitle: u.username ? `@${u.username} · ${u.email}` : u.email,
          avatarSrc: u.image,
          isUserEntity: true,
          to: "/admin/users/$userId",
          params: { userId: u.id },
          icon: Users,
        }))
      : [];

  const contextualJumps: CommandEntry[] = [];
  if (canTraceDrm && /^ANZ-[A-Za-z0-9]{4,}$/i.test(trimmed)) {
    contextualJumps.push({
      id: "drm-watermark-jump",
      label: `Lacak Watermark ${trimmed.toUpperCase()}`,
      subtitle: "Buka Forensik Keamanan DRM",
      to: "/admin/drm",
      search: { trace: trimmed.toUpperCase() },
      icon: ShieldCheck,
    });
  }
  if (UUID_LIKE_REGEX.test(trimmed)) {
    if (canReadOrders) {
      contextualJumps.push({
        id: "uuid-tx-jump",
        label: `Cari ID "${trimmed.slice(0, 18)}…" di Transaksi`,
        subtitle: "Transaksi & Order",
        to: "/admin/transactions",
        search: { q: trimmed },
        icon: CreditCard,
      });
    }
    if (canReadAudit) {
      contextualJumps.push({
        id: "uuid-audit-jump",
        label: `Lacak Request / Target ID di Log Audit`,
        subtitle: "Log Audit Sistem",
        to: "/admin/system",
        search: { tab: "audit", q: trimmed },
        icon: Shield,
      });
    }
  }

  const quickSearchJumps: CommandEntry[] = [];
  if (trimmed.length >= 2) {
    if (canReadUsers) {
      quickSearchJumps.push({
        id: "search-users-jump",
        label: `Cari semua pengguna "${trimmed}"`,
        subtitle: "Pengguna & Pelanggan",
        to: "/admin/users",
        search: { q: trimmed },
        icon: Search,
      });
    }
    if (canReadCatalog) {
      quickSearchJumps.push({
        id: "search-catalog-jump",
        label: `Cari buku "${trimmed}" di Katalog`,
        subtitle: "Katalog Buku & Buletin",
        to: "/admin/catalog",
        search: { q: trimmed },
        icon: BookOpen,
      });
    }
  }

  const entries: CommandEntry[] = [
    ...contextualJumps,
    ...matchedUsers,
    ...matchedModules,
    ...quickSearchJumps,
  ];

  const clampedActiveIndex =
    entries.length > 0 ? Math.min(activeIndex, entries.length - 1) : 0;

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (entries.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % entries.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + entries.length) % entries.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = entries[clampedActiveIndex] ?? entries[0];
      if (target) onSelect(target.to, target.search, target.params);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="admin-command-dialog-title"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="m-auto w-[min(92vw,32rem)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-2xl overscroll-contain backdrop:bg-black/60"
    >
      <h2 id="admin-command-dialog-title" className="sr-only">
        Pencarian cepat konsol admin
      </h2>
      <div className="flex items-center gap-2 border-b border-[var(--color-rule)] px-4 py-2.5">
        <Search className="size-4 text-muted-foreground" aria-hidden="true" />
        <input
          id="admin-command-search-input"
          name="adminCommandSearch"
          autoFocus
          value={query}
          onChange={(e) => {
            onQueryChange(e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={handleInputKeyDown}
          aria-label="Cari modul admin, pengguna, buku, ID transaksi, atau kode watermark"
          placeholder="Cari modul, @username, buku, ID, atau ANZ-…"
          className="min-h-11 w-full bg-transparent text-sm focus-visible:outline-none placeholder:text-muted-foreground"
        />
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup pencarian cepat"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted cursor-pointer"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div className="max-h-80 overflow-y-auto overscroll-contain p-2">
        {entries.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            Modul atau pengguna tidak ditemukan.
          </p>
        ) : (
          <div
            role="listbox"
            aria-label="Hasil pencarian cepat"
            className="space-y-0.5"
          >
            {entries.map((entry, idx) => {
              const Icon = entry.icon;
              const isSelected = idx === clampedActiveIndex;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => onSelect(entry.to, entry.search, entry.params)}
                  className={`flex w-full min-h-11 items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-sm cursor-pointer transition-colors ${
                    isSelected
                      ? "bg-foreground text-background"
                      : "hover:bg-[var(--color-paper-3)] text-foreground"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {entry.isUserEntity ? (
                      <EntityAvatar
                        name={entry.label}
                        src={entry.avatarSrc}
                        size="xs"
                      />
                    ) : (
                      <Icon
                        className={`size-4 shrink-0 ${
                          isSelected
                            ? "text-background/80"
                            : "text-muted-foreground"
                        }`}
                        aria-hidden="true"
                      />
                    )}
                    <span className="font-medium truncate">{entry.label}</span>
                  </span>
                  {entry.subtitle && (
                    <span
                      className={`text-[11px] shrink-0 truncate max-w-[190px] ${
                        isSelected
                          ? "text-background/80"
                          : "text-muted-foreground"
                      }`}
                    >
                      {entry.subtitle}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-[var(--color-rule)] bg-[var(--color-paper)] px-4 py-2 text-[11px] text-muted-foreground">
        <span>↑↓ navigasi · Enter buka · Esc tutup</span>
        {canReadUsers && (
          <span>Ketik min. 2 huruf untuk langsung ke profil</span>
        )}
      </div>
    </dialog>
  );
}
