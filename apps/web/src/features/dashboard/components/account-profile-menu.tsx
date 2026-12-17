import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import {
  Bell,
  Building2,
  Coins,
  Gift,
  LogIn,
  LogOut,
  Moon,
  PenTool,
  Sailboat,
  Settings,
  Shield,
  ShoppingCart,
  Sun,
  Users,
} from "lucide-react";
import { hasStaffAccess } from "@starter/shared/permissions";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { useMySocialProfile } from "@/features/social/hooks";
import { performSignOut } from "@/lib/sign-out";

export type AccountProfileMenuUser = {
  id?: string;
  name: string;
  email: string;
  role?: string | null;
  image?: string | null;
};

export type AccountProfileMobileActions = {
  unreadCount: number;
  cartCount: number;
  isDark: boolean;
  onOpenNotifications: () => void;
  onOpenCart: () => void;
  onOpenVoucher: () => void;
  onToggleTheme: () => void;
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

export function AccountProfileMenuContent({
  user,
  redirectTarget,
  onClose,
  onOpenProfile,
  onOpenSettings,
  mobileActions,
}: {
  user: AccountProfileMenuUser | null;
  redirectTarget: string;
  onClose: () => void;
  onOpenProfile: () => void;
  onOpenSettings?: () => void;
  mobileActions?: AccountProfileMobileActions;
}) {
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const queryClient = useQueryClient();
  const router = useRouter();
  const navigate = useNavigate();

  const safeRedirect =
    redirectTarget.startsWith("/") && !redirectTarget.startsWith("//")
      ? redirectTarget
      : "/app";

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    setSignOutError(false);
    try {
      onClose();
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

  const itemClass =
    "flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-foreground/90 transition-colors hover:bg-muted/70 hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring";

  return (
    <>
      {user ? (
        <Link
          to="/app"
          search={{ tab: "profile" }}
          role="menuitem"
          onClick={() => {
            onClose();
            onOpenProfile();
          }}
          className="flex items-center gap-3 rounded-lg px-2.5 py-2.5 text-left transition-colors hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-ring"
        >
          <EntityAvatar
            src={user.image}
            name={user.name}
            size="md"
            shape="circle"
          />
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
          onClick={onClose}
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

      {mobileActions && (
        <>
          <hr className="my-1.5 border-border/80" />
          {user && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  mobileActions.onOpenNotifications();
                }}
                className={itemClass}
              >
                <Bell
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="truncate flex-1">Notifikasi</span>
                {mobileActions.unreadCount > 0 && (
                  <span className="rounded-full bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none text-white tabular-nums">
                    {mobileActions.unreadCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  mobileActions.onOpenCart();
                }}
                className={itemClass}
              >
                <ShoppingCart
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="truncate flex-1">Keranjang Belanja</span>
                {mobileActions.cartCount > 0 && (
                  <span className="rounded-full bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none text-white tabular-nums">
                    {mobileActions.cartCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  mobileActions.onOpenVoucher();
                }}
                className={itemClass}
              >
                <Gift
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="truncate flex-1">Hadiahkan Voucher</span>
              </button>
            </>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              mobileActions.onToggleTheme();
            }}
            className={itemClass}
          >
            {mobileActions.isDark ? (
              <Sun
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            ) : (
              <Moon
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            )}
            <span className="truncate flex-1">
              {mobileActions.isDark ? "Mode Terang" : "Mode Gelap"}
            </span>
          </button>
          <hr className="my-1.5 border-border/80" />
        </>
      )}

      <Link
        to="/membership"
        search={{}}
        role="menuitem"
        onClick={onClose}
        className="flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <Sailboat
          className="size-4 shrink-0 text-[var(--color-accent-text)]"
          aria-hidden="true"
        />
        <span className="truncate">Langganan Nakama</span>
      </Link>

      {user && (
        <AccountStudioSwitcher
          userRole={user.role}
          showAdminLink={Boolean(mobileActions)}
          onNavigate={onClose}
        />
      )}

      <hr className="my-1.5 border-border/80" />

      <Link
        to="/app"
        search={{ tab: "settings" }}
        role="menuitem"
        onClick={() => {
          onClose();
          onOpenSettings?.();
        }}
        className={itemClass}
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
        onClick={onClose}
        className={itemClass}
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
            <p role="alert" className="px-2.5 pb-1 text-xs text-destructive">
              Gagal keluar akun. Coba lagi.
            </p>
          )}
        </>
      )}
    </>
  );
}

function AccountStudioSwitcher({
  userRole,
  showAdminLink,
  onNavigate,
}: {
  userRole?: string | null;
  showAdminLink: boolean;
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

      {showAdminLink && isStaff && (
        <Link
          to="/admin"
          role="menuitem"
          onClick={onNavigate}
          className="flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-red-700 dark:text-red-400 transition-colors hover:bg-red-500/10 focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Shield className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate flex-1">Panel Admin</span>
        </Link>
      )}
    </>
  );
}
