import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { MoreVertical, Share2 } from "lucide-react";
import { AnzaLogoMark } from "@/components/brand";
import {
  ProfileShareDialog,
  type ProfileShareEntityType,
} from "@/components/profile/profile-share-dialog";
import { VerifiedBadge } from "@/components/profile/verified-badge";
import { isUsableAssetUrl } from "@/lib/media-url";
import { cn } from "@/lib/utils";
import {
  ProfileSocialLinks,
  type ProfileIconLinkItem,
  type ProfileSocialLinksData,
} from "./social-icons";

export type EntityProfileBadge = {
  label: string;
  tone?: "neutral" | "accent" | "success" | "warning" | "error";
  icon?: ReactNode;
};

export type EntityProfileMetric = {
  label: string;
  value: string | number;
  unit?: string;
  icon?: ReactNode;
  onClick?: () => void;
  title?: string;
};

export type EntityProfileInlineStat = {
  label: string;
  value: string | number;
  onClick?: () => void;
  title?: string;
};

export type EntityProfileShareConfig = {
  entityType: ProfileShareEntityType;
  name: string;
  handle: string;
  avatarUrl?: string | null;
  sharePath: string;
  affiliateSlug?: string | null;
};

export type EntityProfileMenuItem = {
  id: string;
  label: string;
  icon?: ReactNode;
  tone?: "default" | "destructive";
  dividerBefore?: boolean;
  onSelect: () => void;
};

export type EntityProfileHeaderProps = {
  kind: "user" | "publisher" | "community";
  name: string;
  headingId?: string;
  headingLevel?: "h1" | "h2";
  handleOrSlug?: string | null;
  handleHref?: string;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  logoFit?: "cover" | "contain";
  isVerified?: boolean;
  verifiedEntityType?: "author" | "publisher" | "community";
  badges?: EntityProfileBadge[];
  metaItems?: Array<{ icon?: ReactNode; label: string }>;
  bio?: string | null;
  topics?: string[];
  socialLinks?: ProfileSocialLinksData | null;
  iconLinks?: ProfileIconLinkItem[];
  affiliations?: ReactNode;
  actions?: ReactNode;
  modeSwitcher?: ReactNode;
  inlineStats?: EntityProfileInlineStat[];
  metrics?: EntityProfileMetric[];
  shareConfig?: EntityProfileShareConfig;
  menuItems?: EntityProfileMenuItem[];
  ariaLabel?: string;
};

const BADGE_TONE_CLASS: Record<
  NonNullable<EntityProfileBadge["tone"]>,
  string
> = {
  neutral:
    "border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink-2)]",
  accent:
    "border-[var(--color-accent)]/50 bg-[var(--color-accent-soft)] text-[var(--color-ink)]",
  success:
    "border-[var(--color-green)]/40 bg-[var(--color-green-soft)] text-[var(--color-ink)]",
  warning:
    "border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)] text-[var(--color-ink)]",
  error:
    "border-[var(--color-error)]/40 bg-[var(--color-error-soft)] text-[var(--color-ink)]",
};

const VERIFIED_PILL_LABELS = new Set([
  "terverifikasi ikapi",
  "komunitas terverifikasi",
  "penulis resmi",
  "verified",
]);

function isSuppressedProfileBadge(badge: EntityProfileBadge): boolean {
  const lower = badge.label.trim().toLowerCase();
  if (VERIFIED_PILL_LABELS.has(lower)) return true;
  if (
    lower === "anggota nakama" ||
    lower === "pemilik komunitas" ||
    lower === "pengurus" ||
    lower === "anggota" ||
    lower.startsWith("peran anda:") ||
    lower.includes("menunggu verifikasi") ||
    lower === "pending" ||
    lower === "rejected" ||
    lower === "ditolak"
  ) {
    return true;
  }
  return false;
}

function formatNormalizedHandle(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/^\/?[pcu]\//i, "").replace(/^@+/, "");
  return cleaned ? `@${cleaned}` : null;
}

export function EntityProfileHeader({
  kind,
  name,
  headingId,
  headingLevel = "h1",
  handleOrSlug,
  handleHref,
  avatarUrl,
  bannerUrl,
  logoFit,
  isVerified,
  verifiedEntityType,
  badges = [],
  metaItems = [],
  bio,
  topics = [],
  socialLinks,
  iconLinks = [],
  affiliations,
  actions,
  modeSwitcher,
  inlineStats = [],
  metrics = [],
  shareConfig,
  menuItems = [],
  ariaLabel,
}: EntityProfileHeaderProps) {
  const [failedBannerUrl, setFailedBannerUrl] = useState<string | null>(null);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const [bioExpanded, setBioExpanded] = useState(false);
  const [topicsExpanded, setTopicsExpanded] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const menuListRef = useRef<HTMLDivElement | null>(null);

  const hasDropdownMenu = menuItems.length > 0;

  useEffect(() => {
    if (!isMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        menuContainerRef.current &&
        target &&
        !menuContainerRef.current.contains(target)
      ) {
        setIsMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsMenuOpen(false);
        menuTriggerRef.current?.focus();
      }
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMenuOpen]);

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = Array.from(
      menuListRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ??
        [],
    );
    if (items.length === 0) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? items.length - 1
          : ((current < 0 ? 0 : current) +
              (event.key === "ArrowUp" ? -1 : 1) +
              items.length) %
            items.length;
    items[next]?.focus();
  };

  const showBanner =
    isUsableAssetUrl(bannerUrl) && failedBannerUrl !== bannerUrl;
  const showAvatar =
    isUsableAssetUrl(avatarUrl) && failedAvatarUrl !== avatarUrl;

  const effectiveLogoFit =
    logoFit ?? (kind === "publisher" ? "contain" : "cover");
  const isCircular = kind === "user";
  const initial = (name || "A").slice(0, 1).toUpperCase();
  const HeadingTag = headingLevel;

  const badgeIndicatesVerified = badges.some((badge) =>
    VERIFIED_PILL_LABELS.has(badge.label.trim().toLowerCase()),
  );
  const showVerifiedBadge = Boolean(isVerified || badgeIndicatesVerified);
  const effectiveVerifiedEntityType =
    verifiedEntityType ??
    (kind === "publisher"
      ? "publisher"
      : kind === "community"
        ? "community"
        : "author");

  const visibleBadges = badges.filter(
    (badge) => !isSuppressedProfileBadge(badge),
  );
  const normalizedHandle = formatNormalizedHandle(handleOrSlug);

  const trimmedBio = bio?.trim() || "";
  const isLongBio = trimmedBio.length > 320;
  const displayedBio =
    isLongBio && !bioExpanded
      ? `${trimmedBio.slice(0, 320).trimEnd()}…`
      : trimmedBio;

  const hasExtraTopics = topics.length > 3;
  const displayedTopics =
    hasExtraTopics && !topicsExpanded ? topics.slice(0, 3) : topics;

  return (
    <section
      aria-label={ariaLabel}
      aria-labelledby={ariaLabel ? undefined : headingId}
      className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink)]"
    >
      {/* 3:1 Editorial Banner */}
      <div className="relative z-0 h-28 sm:h-44 w-full overflow-hidden rounded-t-[15px] border-b border-[var(--color-rule)] bg-[var(--color-paper-3)]">
        {showBanner ? (
          <img
            src={bannerUrl!}
            alt={`Banner ${name}`}
            onError={() => setFailedBannerUrl(bannerUrl ?? null)}
            className="size-full object-cover"
          />
        ) : (
          <div
            aria-hidden="true"
            className="relative flex size-full items-center justify-center overflow-hidden bg-[var(--color-paper-3)] select-none"
          >
            <div
              className="pointer-events-none absolute inset-0 opacity-45"
              style={{
                backgroundImage:
                  "linear-gradient(var(--color-rule) 1px, transparent 1px), linear-gradient(90deg, var(--color-rule) 1px, transparent 1px)",
                backgroundSize: "24px 24px",
              }}
            />
            <div className="relative z-10 flex items-center gap-2 text-[var(--color-muted)]">
              <AnzaLogoMark variant="badge" className="size-5 opacity-75" />
              <span className="font-serif text-xs sm:text-sm italic text-[var(--color-ink-2)]">
                AnzaBook Pustaka Rakyat
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Main Content Body */}
      <div className="px-4 pb-5 sm:px-8 sm:pb-6">
        {/* Top Overlap Row: Avatar/Logo + Mode Switcher & Actions */}
        <div className="relative z-10 mb-3 flex flex-wrap items-start justify-between gap-2 sm:gap-4">
          <div
            className={cn(
              "relative -mt-10 sm:-mt-14 flex size-20 sm:size-28 shrink-0 items-center justify-center overflow-hidden border-4 border-[var(--color-paper-2)] bg-[var(--color-paper)] font-serif text-2xl sm:text-3xl font-bold text-[var(--color-ink)] shadow-sm",
              isCircular ? "rounded-full" : "rounded-2xl",
            )}
          >
            {showAvatar ? (
              <img
                src={avatarUrl!}
                alt={name}
                onError={() => setFailedAvatarUrl(avatarUrl ?? null)}
                className={cn(
                  "size-full",
                  effectiveLogoFit === "contain"
                    ? "object-contain p-2"
                    : "object-cover",
                )}
              />
            ) : (
              <span>{initial}</span>
            )}
          </div>

          {(modeSwitcher || actions || shareConfig || hasDropdownMenu) && (
            <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 pt-2.5 sm:pt-3">
              {modeSwitcher}
              {actions}
              {(hasDropdownMenu || shareConfig) && (
                <div ref={menuContainerRef} className="relative shrink-0">
                  <button
                    ref={menuTriggerRef}
                    type="button"
                    aria-haspopup={hasDropdownMenu ? "menu" : undefined}
                    aria-expanded={hasDropdownMenu ? isMenuOpen : undefined}
                    aria-label={
                      hasDropdownMenu
                        ? `Opsi profil ${name}`
                        : `Bagikan profil ${shareConfig!.name}`
                    }
                    title={hasDropdownMenu ? "Opsi profil" : "Bagikan profil"}
                    onClick={() => {
                      if (hasDropdownMenu) {
                        setIsMenuOpen((prev) => !prev);
                        return;
                      }
                      setIsShareOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (hasDropdownMenu && e.key === "ArrowDown") {
                        e.preventDefault();
                        setIsMenuOpen(true);
                        requestAnimationFrame(() => {
                          menuListRef.current
                            ?.querySelector<HTMLElement>('[role="menuitem"]')
                            ?.focus();
                        });
                      }
                    }}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink)] hover:bg-[var(--color-paper-3)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
                  >
                    <MoreVertical className="size-4" aria-hidden="true" />
                  </button>

                  {hasDropdownMenu && isMenuOpen && (
                    <div
                      ref={menuListRef}
                      role="menu"
                      aria-label={`Opsi profil ${name}`}
                      onKeyDown={handleMenuKeyDown}
                      className="absolute right-0 top-full z-40 mt-1.5 w-48 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-1 text-[var(--color-ink)] shadow-lg"
                    >
                      {menuItems.map((item) => (
                        <div key={item.id}>
                          {item.dividerBefore && (
                            <hr
                              aria-hidden="true"
                              className="my-1 border-[var(--color-rule)]"
                            />
                          )}
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setIsMenuOpen(false);
                              item.onSelect();
                            }}
                            className={cn(
                              "flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs font-medium focus-visible:outline-none cursor-pointer",
                              item.tone === "destructive"
                                ? "text-destructive hover:bg-destructive/10 focus-visible:bg-destructive/10"
                                : "text-[var(--color-ink)] hover:bg-[var(--color-paper-3)] focus-visible:bg-[var(--color-paper-3)]",
                            )}
                          >
                            {item.icon}
                            <span className="truncate">{item.label}</span>
                          </button>
                        </div>
                      ))}
                      {shareConfig && (
                        <>
                          <hr
                            aria-hidden="true"
                            className="my-1 border-[var(--color-rule)]"
                          />
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setIsMenuOpen(false);
                              setIsShareOpen(true);
                            }}
                            className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-paper-3)] focus-visible:bg-[var(--color-paper-3)] focus-visible:outline-none cursor-pointer"
                          >
                            <Share2
                              className="size-4 shrink-0 text-[var(--color-muted)]"
                              aria-hidden="true"
                            />
                            <span>Bagikan Profil</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Identity, Verified Badge, Meta, Bio, Topics, Social */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap items-center gap-1.5">
              <HeadingTag
                id={headingId}
                className="font-serif text-2xl sm:text-3xl font-bold tracking-tight text-[var(--color-ink)] break-words"
              >
                {name}
              </HeadingTag>
              {showVerifiedBadge && (
                <VerifiedBadge
                  entityType={effectiveVerifiedEntityType}
                  size="md"
                />
              )}
            </div>

            {visibleBadges.map((badge) => (
              <span
                key={badge.label}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 font-mono text-xs font-semibold",
                  BADGE_TONE_CLASS[badge.tone ?? "neutral"],
                )}
              >
                {badge.icon}
                <span>{badge.label}</span>
              </span>
            ))}
          </div>

          {(normalizedHandle || metaItems.length > 0) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-xs text-[var(--color-muted)]">
              {normalizedHandle &&
                (handleHref ? (
                  <Link
                    to={handleHref}
                    className="font-semibold text-[var(--color-ink)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] rounded-sm"
                  >
                    {normalizedHandle}
                  </Link>
                ) : (
                  <span className="font-semibold text-[var(--color-ink)]">
                    {normalizedHandle}
                  </span>
                ))}

              {metaItems.map((item, idx) => (
                <span
                  key={`${item.label}-${idx}`}
                  className="inline-flex items-center gap-1.5"
                >
                  {item.icon}
                  <span>{item.label}</span>
                </span>
              ))}
            </div>
          )}

          {inlineStats.length > 0 && (
            <div
              className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-[var(--color-ink-2)]"
              aria-label="Statistik sosial"
            >
              {inlineStats.map((stat, idx) => {
                const inner = (
                  <>
                    <span className="font-semibold tabular-nums text-[var(--color-ink)]">
                      {stat.value}
                    </span>
                    <span>{stat.label}</span>
                  </>
                );
                return (
                  <span key={stat.label} className="inline-flex items-center">
                    {idx > 0 && (
                      <span
                        aria-hidden="true"
                        className="mr-2 text-[var(--color-muted)]"
                      >
                        ·
                      </span>
                    )}
                    {stat.onClick ? (
                      <button
                        type="button"
                        onClick={stat.onClick}
                        title={stat.title}
                        className="-my-1.5 inline-flex min-h-11 items-center gap-1 rounded-sm px-0.5 transition-colors hover:text-[var(--color-ink)] hover:underline cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
                      >
                        {inner}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        {inner}
                      </span>
                    )}
                  </span>
                );
              })}
            </div>
          )}

          {trimmedBio && (
            <div className="max-w-2xl space-y-1 pt-0.5">
              <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--color-ink-2)]">
                {displayedBio}
              </p>
              {isLongBio && (
                <button
                  type="button"
                  aria-expanded={bioExpanded}
                  onClick={() => setBioExpanded((prev) => !prev)}
                  className="inline-flex min-h-9 items-center text-xs font-semibold text-[var(--color-accent)] hover:underline cursor-pointer"
                >
                  {bioExpanded ? "Ringkas" : "Lihat selengkapnya"}
                </button>
              )}
            </div>
          )}

          {topics.length > 0 && (
            <ul
              className="flex flex-wrap items-center gap-2 pt-1"
              aria-label="Topik kurasi"
            >
              {displayedTopics.map((topic) => (
                <li
                  key={topic}
                  className="rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 py-1 text-xs font-medium text-[var(--color-ink-2)]"
                >
                  {topic}
                </li>
              ))}
              {hasExtraTopics && (
                <li>
                  <button
                    type="button"
                    aria-expanded={topicsExpanded}
                    onClick={() => setTopicsExpanded((prev) => !prev)}
                    className="rounded-md border border-[var(--color-rule)] bg-[var(--color-paper-3)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--color-ink)] hover:border-[var(--color-ink)]/40 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
                  >
                    {topicsExpanded ? "Ringkas" : `+${topics.length - 3}`}
                  </button>
                </li>
              )}
            </ul>
          )}

          <ProfileSocialLinks links={socialLinks} extraItems={iconLinks} />
          {affiliations}
        </div>

        {/* Consistent 4-Column Metric Strip */}
        {metrics.length > 0 && (
          <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-[var(--color-rule)] pt-5 sm:grid-cols-4">
            {metrics.map((metric) => {
              const content = (
                <>
                  <dt className="flex items-center gap-1.5 font-mono text-[11px] text-[var(--color-muted)]">
                    {metric.icon}
                    <span>{metric.label}</span>
                  </dt>
                  <dd className="mt-1 font-serif text-xl sm:text-2xl font-bold text-[var(--color-ink)]">
                    {metric.value}
                    {metric.unit ? (
                      <span className="ml-1 font-mono text-xs font-normal text-[var(--color-muted)]">
                        {metric.unit}
                      </span>
                    ) : null}
                  </dd>
                </>
              );

              if (metric.onClick) {
                return (
                  <button
                    key={metric.label}
                    type="button"
                    onClick={metric.onClick}
                    title={metric.title}
                    className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 text-left hover:border-[var(--color-ink)]/40 hover:bg-[var(--color-paper-3)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
                  >
                    {content}
                  </button>
                );
              }

              return (
                <div
                  key={metric.label}
                  className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5"
                >
                  {content}
                </div>
              );
            })}
          </dl>
        )}
      </div>

      {shareConfig && (
        <ProfileShareDialog
          open={isShareOpen}
          onClose={() => setIsShareOpen(false)}
          entityType={shareConfig.entityType}
          name={shareConfig.name}
          handle={shareConfig.handle}
          avatarUrl={shareConfig.avatarUrl}
          sharePath={shareConfig.sharePath}
          affiliateSlug={shareConfig.affiliateSlug}
        />
      )}
    </section>
  );
}
