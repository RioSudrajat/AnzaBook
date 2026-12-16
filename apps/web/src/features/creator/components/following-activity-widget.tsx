import { useState } from "react";
import { Link } from "@tanstack/react-router";
import type { FollowingActivityItemDto } from "@starter/shared/types";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import {
  followingActivityToEntityIdentity,
  getEntityProfileHref,
} from "@/components/profile/entity-identity";
import {
  useFollowingActivity,
  useMarkFollowingSeen,
} from "@/features/discovery/hooks";
import { SocialRelationsDialog } from "@/features/social/components/social-relations-dialog";
import { useMySocialProfile } from "@/features/social/hooks";

type FollowingActivityWidgetProps = {
  isSignedIn: boolean;
  variant?: "card" | "strip";
  limit?: number;
};

function activityLabel(item: FollowingActivityItemDto): string {
  if (!item.hasUnreadUpdate) return item.name;
  switch (item.latestActivityKind) {
    case "book":
      return `${item.name} · Buku baru terbit`;
    case "article":
      return `${item.name} · Artikel baru`;
    case "event":
      return `${item.name} · Agenda baru`;
    case "quote":
      return `${item.name} · Kutipan baru`;
    case "session":
      return `${item.name} · Sesi baca baru`;
    default:
      return `${item.name} · Ada pembaruan baru`;
  }
}

function FollowingTile({
  item,
  compact,
  onSelect,
}: {
  item: FollowingActivityItemDto;
  compact: boolean;
  onSelect: (item: FollowingActivityItemDto) => void;
}) {
  const entity = followingActivityToEntityIdentity(item);
  const href = getEntityProfileHref(entity.kind, entity.handle);
  const label = activityLabel(item);

  return (
    <Link
      to={href}
      title={label}
      onClick={() => onSelect(item)}
      className={`group flex flex-col items-center gap-1.5 rounded-xl p-1 text-center transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
        compact ? "w-16 shrink-0 snap-start" : "min-w-0"
      }`}
    >
      <span className="relative inline-flex">
        <EntityAvatar
          src={entity.avatarUrl}
          name={entity.name}
          size="lg"
          shape={entity.kind === "user" ? "circle" : "rounded"}
          fit={entity.kind === "publisher" ? "contain" : "cover"}
        />
        {item.hasUnreadUpdate && (
          <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-[var(--color-green)] ring-2 ring-[var(--color-paper-2)]">
            <span className="sr-only">Ada pembaruan baru</span>
          </span>
        )}
      </span>
      <span className="w-full truncate text-[11px] font-medium leading-tight text-muted-foreground group-hover:text-foreground">
        {entity.name}
      </span>
    </Link>
  );
}

export function FollowingActivityWidget({
  isSignedIn,
  variant = "card",
  limit = 12,
}: FollowingActivityWidgetProps) {
  const [isRelationsOpen, setIsRelationsOpen] = useState(false);
  const {
    data: items = [],
    isLoading,
    isError,
    refetch,
  } = useFollowingActivity(isSignedIn, limit);
  const { data: myProfile } = useMySocialProfile(isSignedIn);
  const markSeen = useMarkFollowingSeen();

  if (!isSignedIn) return null;

  const handleSelect = (item: FollowingActivityItemDto) => {
    if (item.hasUnreadUpdate) {
      markSeen.mutate({ entityType: item.entityType, entityId: item.id });
    }
  };

  const unreadCount = items.filter((item) => item.hasUnreadUpdate).length;
  const profileHandle = myProfile?.username || myProfile?.id || "";

  if (variant === "strip") {
    if (isLoading || isError || items.length === 0) return null;

    return (
      <section
        aria-label="Akun yang Anda ikuti"
        className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3 space-y-2"
      >
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <h2 className="font-serif text-sm font-bold text-foreground">
              Mengikuti
            </h2>
            {unreadCount > 0 && (
              <span className="font-mono text-[11px] font-semibold text-[var(--color-green)] tabular-nums">
                {unreadCount} baru
              </span>
            )}
          </div>
          {profileHandle && (
            <button
              type="button"
              onClick={() => setIsRelationsOpen(true)}
              className="text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Lihat semua
            </button>
          )}
        </div>

        <div className="flex gap-2.5 overflow-x-auto pb-1 scrollbar-none snap-x snap-mandatory">
          {items.map((item) => (
            <FollowingTile
              key={`${item.entityType}:${item.id}`}
              item={item}
              compact
              onSelect={handleSelect}
            />
          ))}
        </div>

        {profileHandle && (
          <SocialRelationsDialog
            isOpen={isRelationsOpen}
            onClose={() => setIsRelationsOpen(false)}
            targetUsername={profileHandle}
            initialTab="following"
            currentUserId={myProfile?.id}
          />
        )}
      </section>
    );
  }

  return (
    <section
      aria-label="Mengikuti"
      className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="font-serif text-base font-bold text-foreground truncate">
            Mengikuti
          </h2>
          {unreadCount > 0 && (
            <span className="font-mono text-[11px] font-semibold text-[var(--color-green)] tabular-nums shrink-0">
              {unreadCount} baru
            </span>
          )}
        </div>
        {profileHandle && items.length > 0 && (
          <button
            type="button"
            onClick={() => setIsRelationsOpen(true)}
            className="text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
          >
            Lihat semua
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-4 gap-2.5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="flex flex-col items-center gap-1.5">
              <div className="size-12 rounded-xl bg-muted animate-pulse motion-reduce:animate-none" />
              <div className="h-2.5 w-11 rounded bg-muted/70 animate-pulse motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      ) : isError ? (
        <div role="alert" className="space-y-1.5 text-xs text-muted-foreground">
          <p>Gagal memuat daftar mengikuti.</p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="font-semibold text-foreground underline underline-offset-4 cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      ) : items.length === 0 ? (
        <p className="text-xs leading-relaxed text-muted-foreground">
          Ikuti penulis, penerbit, atau komunitas di bawah agar pembaruan mereka
          muncul di sini.
        </p>
      ) : (
        <div className="grid grid-cols-4 gap-2">
          {items.slice(0, 8).map((item) => (
            <FollowingTile
              key={`${item.entityType}:${item.id}`}
              item={item}
              compact={false}
              onSelect={handleSelect}
            />
          ))}
        </div>
      )}

      {profileHandle && (
        <SocialRelationsDialog
          isOpen={isRelationsOpen}
          onClose={() => setIsRelationsOpen(false)}
          targetUsername={profileHandle}
          initialTab="following"
          currentUserId={myProfile?.id}
        />
      )}
    </section>
  );
}
