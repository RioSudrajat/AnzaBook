import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { X } from "lucide-react";
import type { HomeRecommendationItemDto } from "@starter/shared/types";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { EntityFollowButton } from "@/components/profile/entity-follow-button";
import {
  getEntityProfileHref,
  getVerifiedEntityType,
  recommendationToEntityIdentity,
} from "@/components/profile/entity-identity";
import { VerifiedBadge } from "@/components/profile/verified-badge";
import { useHomeRecommendations } from "../hooks";

type HomeRecommendationRailProps = {
  isSignedIn: boolean;
};

export function HomeRecommendationRail({
  isSignedIn,
}: HomeRecommendationRailProps) {
  const { data, isLoading, isError, refetch } = useHomeRecommendations();
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [toggledIds, setToggledIds] = useState<Record<string, boolean>>({});

  // Balanced round-robin mix of authors/users, publishers, and communities.
  const interleaved: HomeRecommendationItemDto[] = [];
  if (data) {
    const pools = [data.users, data.publishers, data.communities];
    const maxLen = Math.max(...pools.map((p) => p.length));
    for (let idx = 0; idx < maxLen; idx++) {
      for (const pool of pools) {
        const candidate = pool[idx];
        if (candidate) interleaved.push(candidate);
      }
    }
  }
  const items = interleaved.filter(
    (item) => !dismissedIds.includes(`${item.entityType}:${item.id}`),
  );

  return (
    <aside aria-label="Rekomendasi untuk Anda" className="space-y-4">
      <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-base font-bold text-foreground">
            Rekomendasi untuk Anda
          </h2>
          <Link
            to="/app"
            search={{ tab: "explore", scope: "people" }}
            className="text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            Lihat semua
          </Link>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="flex items-center gap-3">
                <div className="size-9 rounded-full bg-muted animate-pulse motion-reduce:animate-none shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3.5 w-28 rounded bg-muted animate-pulse motion-reduce:animate-none" />
                  <div className="h-3 w-36 rounded bg-muted/60 animate-pulse motion-reduce:animate-none" />
                </div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <div role="alert" className="space-y-2 text-xs text-muted-foreground">
            <p>Gagal memuat rekomendasi saat ini.</p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="font-semibold text-foreground underline underline-offset-4 cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        ) : items.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Semua rekomendasi penulis, penerbit, dan komunitas sudah Anda ikuti.
          </p>
        ) : (
          <ul className="space-y-3">
            {items.slice(0, 5).map((item) => {
              const entity = recommendationToEntityIdentity(item);
              const key = `${entity.kind}:${entity.id}`;
              const isFollowed = toggledIds[key] ?? entity.isFollowing;
              const href = getEntityProfileHref(entity.kind, entity.handle);

              return (
                <li key={key} className="flex items-center gap-2.5">
                  <Link to={href} className="shrink-0">
                    <EntityAvatar
                      src={entity.avatarUrl}
                      name={entity.name}
                      size="sm"
                      shape={entity.kind === "user" ? "circle" : "rounded"}
                      fit={entity.kind === "publisher" ? "contain" : "cover"}
                    />
                  </Link>

                  <Link to={href} className="min-w-0 flex-1 group">
                    <p className="text-xs font-semibold text-foreground group-hover:underline truncate flex items-center gap-1">
                      <span className="truncate">{entity.name}</span>
                      {entity.isVerified && (
                        <VerifiedBadge
                          entityType={getVerifiedEntityType(entity.kind)}
                          size="xs"
                        />
                      )}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {item.subtitle}
                    </p>
                  </Link>

                  <EntityFollowButton
                    kind={entity.kind}
                    id={entity.id}
                    handle={entity.handle}
                    isFollowing={isFollowed}
                    isSignedIn={isSignedIn}
                    redirectTo="/app"
                    size="sm"
                    followingLabel="Diikuti"
                    onSuccess={() =>
                      setToggledIds((prev) => ({ ...prev, [key]: !isFollowed }))
                    }
                  />

                  <button
                    type="button"
                    aria-label={`Sembunyikan rekomendasi ${entity.name}`}
                    onClick={() => setDismissedIds((prev) => [...prev, key])}
                    className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
