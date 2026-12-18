import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Link,
  useNavigate,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import {
  ArrowUpRight,
  BookOpen,
  Calendar,
  ChevronRight,
  CreditCard,
  Flag,
  Handshake,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Moon,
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

  const canManageTeam = roleHasPermission(user.role, { team: ["read"] });
  const canReadCatalog = roleHasPermission(user.role, { catalog: ["read"] });
  const canReadOrders = roleHasPermission(user.role, {
    finance: ["read-orders"],
  });
  const canReadAudit = roleHasPermission(user.role, { audit: ["read"] });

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

  const isNestedUserDossier =
    pathname.startsWith("/admin/users/") && pathname !== "/admin/users/";
  const nestedUserId = isNestedUserDossier
    ? decodeURIComponent(
        pathname.slice("/admin/users/".length).split("/")[0] ?? "",
      )
    : "";
  const formattedRole = formatStaffRolesSummary(user.role);
  const canReadUsers = roleHasPermission(user.role, { users: ["read"] });
  const canTraceDrm = roleHasPermission(user.role, { drm: ["trace"] });
  const canReadDashboard = roleHasPermission(user.role, {
    dashboard: ["read"],
  });
  const slaDashboardQuery = useAdminDashboard("30d", canReadDashboard);
  const slaQueues = canReadDashboard
    ? (slaDashboardQuery.data?.slaQueues ?? []).filter((queue) =>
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
  ) => (
    <nav
      ref={navRef}
      aria-label="Navigasi Konsol Admin"
      className={`flex-1 min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
        isMobileDrawer ? "px-3 py-3 space-y-3" : "px-3 py-2.5 space-y-2.5"
      }`}
    >
      {visibleGroups.map((group) => (
        <div key={group.label} className="space-y-0.5">
          <p
            className={`px-2.5 font-semibold text-muted-foreground/80 ${
              isMobileDrawer
                ? "pb-1 text-[11px]"
                : "pb-0.5 text-[11px] tracking-normal"
            }`}
          >
            {group.label}
          </p>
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
                    aria-current={isActive ? "page" : undefined}
                    className={`flex items-center justify-between gap-2 rounded-lg px-2.5 font-medium transition-colors ${
                      isMobileDrawer
                        ? "min-h-11 py-2 text-xs rounded-xl"
                        : "h-8 text-[12.5px]"
                    } ${
                      isActive
                        ? "bg-foreground text-background font-semibold shadow-2xs"
                        : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={
                          isMobileDrawer
                            ? "size-4 shrink-0"
                            : "size-3.5 shrink-0"
                        }
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {queueBadge > 0 && (
                      <span
                        className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums leading-none shrink-0 ${
                          isActive
                            ? "bg-background/20 text-background"
                            : "bg-[var(--color-accent-soft)] text-[var(--color-accent-text)]"
                        }`}
                      >
                        {queueBadge > 99 ? "99+" : queueBadge}
                      </span>
                    )}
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
  ) => {
    return (
      <div
        className={`border-t border-[var(--color-rule)] shrink-0 ${
          isMobileDrawer ? "p-3 space-y-2" : "px-3 py-2.5"
        }`}
      >
        <div
          className={`flex items-center justify-between gap-2 px-1 ${
            isMobileDrawer ? "" : "xl:hidden pb-1.5"
          }`}
        >
          {canAccessEditorialStudioShortcut ? (
            <Link
              to="/p/$slug/studio"
              params={{ slug: studioShortcutSlug }}
              onClick={onSelect}
              className={`inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:underline truncate ${
                isMobileDrawer ? "min-h-11" : "min-h-9"
              }`}
            >
              <span>{studioShortcutLabel}</span>
              <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
            </Link>
          ) : (
            <span className="text-[11px] text-muted-foreground/70">
              Konsol Internal
            </span>
          )}
          <Link
            to="/app"
            search={{ tab: "home" }}
            onClick={onSelect}
            className={`inline-flex items-center text-xs font-medium text-muted-foreground hover:text-foreground hover:underline shrink-0 ${
              isMobileDrawer ? "min-h-11" : "min-h-9 lg:hidden"
            }`}
          >
            Kembali ke App
          </Link>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 py-1.5">
          <div className="flex items-center gap-2 min-w-0">
            <EntityAvatar
              name={user.name || "Admin"}
              src={user.image}
              size="sm"
            />
            <div className="min-w-0 leading-tight">
              <p className="text-xs font-semibold text-foreground truncate">
                {user.name}
              </p>
              <p className="text-[10.5px] text-muted-foreground truncate">
                {formattedRole}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onSelect?.();
              void handleSignOut();
            }}
            disabled={isSigningOut}
            aria-label="Keluar dari akun staf"
            title="Keluar"
            className={`inline-flex shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer disabled:opacity-50 ${
              isMobileDrawer ? "size-11" : "size-8"
            }`}
          >
            <LogOut className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[var(--color-paper)] text-[var(--color-ink)] flex flex-col md:grid md:grid-cols-[248px_minmax(0,1fr)] overflow-x-clip">
      <aside className="hidden md:flex sticky top-0 h-dvh flex-col border-r border-[var(--color-rule)] bg-[var(--color-paper-2)] select-none overscroll-contain">
        <div className="flex h-14 items-center justify-between gap-2 border-b border-[var(--color-rule)] px-4 shrink-0">
          <Link to="/admin" className="flex items-center gap-2.5 min-w-0">
            <AnzaLogoMark className="size-6 text-foreground shrink-0" />
            <div className="min-w-0 leading-tight">
              <p className="font-serif text-sm font-bold text-foreground truncate">
                AnzaBook Admin
              </p>
              <p className="text-[10.5px] text-muted-foreground truncate">
                Konsol Operasional
              </p>
            </div>
          </Link>
        </div>

        {renderSidebarNav(undefined, desktopNavRef, false)}
        {renderSidebarFooter(undefined, false)}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)]/95 backdrop-blur-md px-4 sm:px-6 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Buka menu navigasi admin"
              className="inline-flex size-11 items-center justify-center rounded-xl border border-[var(--color-rule)] text-foreground md:hidden cursor-pointer shrink-0"
            >
              <Menu className="size-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <nav
                aria-label="Breadcrumb"
                className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground shrink-0"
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
                    {isNestedUserDossier && (
                      <>
                        <Link
                          to="/admin/users"
                          className="hover:text-foreground transition-colors truncate"
                        >
                          {activeItem.label}
                        </Link>
                        <ChevronRight
                          className="size-3.5 text-muted-foreground/60 shrink-0"
                          aria-hidden="true"
                        />
                      </>
                    )}
                  </>
                )}
              </nav>
              <h1 className="font-serif text-base sm:text-[17px] font-bold text-foreground truncate leading-none">
                {isNestedUserDossier
                  ? dossierHeaderTitle
                  : (activeItem?.label ?? "Dashboard")}
              </h1>
              {isNestedUserDossier && dossierBreadcrumbLabel && (
                <span className="hidden lg:inline-flex items-center rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 font-mono text-[11px] text-muted-foreground truncate max-w-40">
                  {dossierBreadcrumbLabel}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canReadDashboard && totalSlaPending > 0 && (
              <Link
                to="/admin"
                title={`${totalSlaPending} antrean menunggu tindakan`}
                className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--color-accent)]/30 bg-[var(--color-accent-soft)] px-2.5 text-xs font-semibold text-[var(--color-accent-text)] hover:opacity-90 transition-opacity"
              >
                <span className="font-mono tabular-nums">
                  {totalSlaPending > 99 ? "99+" : totalSlaPending}
                </span>
                <span className="hidden xl:inline">Antrean</span>
              </Link>
            )}

            {canAccessEditorialStudioShortcut && (
              <Link
                to="/p/$slug/studio"
                params={{ slug: studioShortcutSlug }}
                className="hidden xl:inline-flex h-9 items-center gap-1 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-[var(--color-paper-3)] transition-colors"
              >
                <span className="truncate max-w-36">{studioShortcutLabel}</span>
                <ArrowUpRight
                  className="size-3.5 shrink-0"
                  aria-hidden="true"
                />
              </Link>
            )}

            <Link
              to="/app"
              search={{ tab: "home" }}
              className="hidden lg:inline-flex h-9 items-center rounded-lg px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors"
            >
              Kembali ke App
            </Link>

            <span
              aria-hidden="true"
              className="hidden lg:block h-4 w-px bg-[var(--color-rule)]"
            />

            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label="Cari atau lompat ke modul admin"
              className="inline-flex h-11 md:h-9 min-w-11 md:min-w-0 items-center justify-center sm:justify-between gap-3 rounded-xl md:rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs text-muted-foreground hover:text-foreground hover:border-foreground/25 transition-colors cursor-pointer sm:w-52"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search
                  className="size-4 sm:size-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span className="hidden sm:inline truncate">Cari modul…</span>
              </span>
              <kbd className="hidden sm:inline-flex items-center rounded border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-1.5 py-0.5 font-mono text-[10px] leading-none">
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
              className="inline-flex size-11 md:size-9 items-center justify-center rounded-xl md:rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] text-muted-foreground hover:text-foreground hover:border-foreground/25 transition-colors cursor-pointer"
            >
              {isDark ? (
                <Sun className="size-4" aria-hidden="true" />
              ) : (
                <Moon className="size-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        <main
          id="main-content"
          className="flex-1 w-full px-4 sm:px-6 lg:px-8 py-5"
        >
          {children}
        </main>
      </div>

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
        className="md:hidden m-0 h-dvh max-h-dvh w-72 max-w-[85vw] border-r border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-2xl overscroll-contain backdrop:bg-black/55"
      >
        <div className="flex h-full flex-col">
          <div className="flex h-14 items-center justify-between border-b border-[var(--color-rule)] px-4 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <AnzaLogoMark className="size-6 text-foreground shrink-0" />
              <span className="font-serif text-sm font-bold truncate">
                AnzaBook Admin
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Tutup menu navigasi"
              className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-muted cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          {renderSidebarNav(() => setMobileNavOpen(false), undefined, true)}
          {renderSidebarFooter(() => setMobileNavOpen(false), true)}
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
      className="m-auto w-[min(92vw,32rem)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-2xl overscroll-contain backdrop:bg-black/55"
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
                      : "hover:bg-muted/70 text-foreground"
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
