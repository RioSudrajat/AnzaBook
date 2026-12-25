import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Globe, MessageCircle } from "lucide-react";
import { safeSocialHref } from "@/lib/safe-url";
import { cn } from "@/lib/utils";

export function InstagramIcon({
  className = "size-4",
}: {
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

export function XTwitterIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

export function LinkedInIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 8.76a1.64 1.64 0 1 0 0-3.28 1.64 1.64 0 0 0 0 3.28m1.39 9.74v-8.37H5.07v8.37h2.78z" />
    </svg>
  );
}

export type ProfileSocialLinksData = {
  instagram?: string | null;
  twitter?: string | null;
  linkedin?: string | null;
  website?: string | null;
  whatsapp?: string | null;
};

export type ProfileIconLinkItem = {
  id: string;
  label: string;
  sublabel?: string;
  href: string;
  external?: boolean;
  icon: ReactNode;
};

const MAX_VISIBLE_ICON_LINKS = 3;

function formatHandleLabel(raw: string, prefix: string) {
  if (raw.startsWith("http")) {
    const seg = raw.split("/").filter(Boolean).pop();
    return seg ? `@${seg.replace(/^@/, "")}` : raw;
  }
  return `${prefix}${raw.replace(/^@/, "")}`;
}

function buildSocialItems(
  links?: ProfileSocialLinksData | null,
): ProfileIconLinkItem[] {
  if (!links) return [];
  const items: ProfileIconLinkItem[] = [];
  const { instagram, twitter, linkedin, website, whatsapp } = links;

  const instagramHref = safeSocialHref(instagram, "instagram");
  if (instagramHref && instagram) {
    items.push({
      id: "social-instagram",
      label: "Instagram",
      sublabel: formatHandleLabel(instagram, "@"),
      href: instagramHref,
      external: true,
      icon: <InstagramIcon className="size-4" />,
    });
  }

  const twitterHref = safeSocialHref(twitter, "twitter");
  if (twitterHref && twitter) {
    items.push({
      id: "social-twitter",
      label: "X / Twitter",
      sublabel: formatHandleLabel(twitter, "@"),
      href: twitterHref,
      external: true,
      icon: <XTwitterIcon className="size-4" />,
    });
  }

  const linkedinHref = safeSocialHref(linkedin, "linkedin");
  if (linkedinHref) {
    items.push({
      id: "social-linkedin",
      label: "LinkedIn",
      href: linkedinHref,
      external: true,
      icon: <LinkedInIcon className="size-4" />,
    });
  }

  const whatsappHref = safeSocialHref(whatsapp, "whatsapp");
  if (whatsappHref) {
    items.push({
      id: "social-whatsapp",
      label: "WhatsApp",
      href: whatsappHref,
      external: true,
      icon: <MessageCircle className="size-4" aria-hidden="true" />,
    });
  }

  const websiteHref = safeSocialHref(website, "website");
  if (websiteHref && website) {
    items.push({
      id: "social-website",
      label: website.replace(/^https?:\/\//, "").replace(/\/$/, ""),
      href: websiteHref,
      external: true,
      icon: <Globe className="size-4" aria-hidden="true" />,
    });
  }

  return items;
}

export function ProfileSocialLinks({
  links,
  extraItems = [],
  ariaLabel = "Tautan media sosial dan afiliasi",
}: {
  links?: ProfileSocialLinksData | null;
  extraItems?: ProfileIconLinkItem[];
  ariaLabel?: string;
}) {
  const [overflowOpen, setOverflowOpen] = useState(false);
  const overflowRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!overflowOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        overflowRef.current &&
        target &&
        !overflowRef.current.contains(target)
      ) {
        setOverflowOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOverflowOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [overflowOpen]);

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const focusables = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    if (focusables.length === 0) return;
    event.preventDefault();
    const current = focusables.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? focusables.length - 1
          : ((current < 0 ? 0 : current) +
              (event.key === "ArrowUp" ? -1 : 1) +
              focusables.length) %
            focusables.length;
    focusables[next]?.focus();
  };

  const allItems = [...buildSocialItems(links), ...extraItems];
  if (allItems.length === 0) return null;

  const hasOverflow = allItems.length > MAX_VISIBLE_ICON_LINKS;
  const visibleItems = hasOverflow
    ? allItems.slice(0, MAX_VISIBLE_ICON_LINKS)
    : allItems;
  const hiddenItems = hasOverflow ? allItems.slice(MAX_VISIBLE_ICON_LINKS) : [];

  const iconButtonClass =
    "inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink-2)] hover:border-[var(--color-ink)] hover:text-[var(--color-ink)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]";

  const menuItemClass =
    "flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--color-ink)] hover:bg-[var(--color-paper-3)] focus-visible:bg-[var(--color-paper-3)] focus-visible:outline-none";

  return (
    <div
      className="relative flex flex-wrap items-center gap-2 pt-1"
      aria-label={ariaLabel}
    >
      {visibleItems.map((item) => {
        const accessibleLabel = item.sublabel
          ? `${item.label} (${item.sublabel})`
          : item.label;

        if (item.external) {
          return (
            <a
              key={item.id}
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              className={iconButtonClass}
              title={accessibleLabel}
              aria-label={accessibleLabel}
            >
              {item.icon}
            </a>
          );
        }

        return (
          <Link
            key={item.id}
            to={item.href}
            className={iconButtonClass}
            title={accessibleLabel}
            aria-label={accessibleLabel}
          >
            {item.icon}
          </Link>
        );
      })}

      {hasOverflow && (
        <div ref={overflowRef} className="relative shrink-0">
          <button
            ref={triggerRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={overflowOpen}
            aria-label={`Lihat ${hiddenItems.length} tautan lainnya`}
            title={`+${hiddenItems.length} tautan lainnya`}
            onClick={() => setOverflowOpen((prev) => !prev)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setOverflowOpen(true);
                requestAnimationFrame(() => {
                  menuRef.current
                    ?.querySelector<HTMLElement>('[role="menuitem"]')
                    ?.focus();
                });
              }
            }}
            className={cn(
              iconButtonClass,
              "font-mono text-xs font-semibold text-[var(--color-ink)] cursor-pointer",
              overflowOpen && "bg-[var(--color-paper-3)]",
            )}
          >
            +{hiddenItems.length}
          </button>

          {overflowOpen && (
            <div
              ref={menuRef}
              role="menu"
              aria-label="Tautan lainnya"
              onKeyDown={handleMenuKeyDown}
              className="absolute left-0 top-full z-40 mt-1.5 w-60 max-w-[calc(100vw-3rem)] rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-1 text-[var(--color-ink)] shadow-lg"
            >
              {hiddenItems.map((item) => {
                const content = (
                  <>
                    <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-[var(--color-ink-2)]">
                      {item.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {item.label}
                      </span>
                      {item.sublabel && (
                        <span className="block truncate font-mono text-[11px] text-[var(--color-muted)]">
                          {item.sublabel}
                        </span>
                      )}
                    </span>
                  </>
                );

                if (item.external) {
                  return (
                    <a
                      key={item.id}
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      role="menuitem"
                      onClick={() => setOverflowOpen(false)}
                      className={menuItemClass}
                    >
                      {content}
                    </a>
                  );
                }

                return (
                  <Link
                    key={item.id}
                    to={item.href}
                    role="menuitem"
                    onClick={() => setOverflowOpen(false)}
                    className={menuItemClass}
                  >
                    {content}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
