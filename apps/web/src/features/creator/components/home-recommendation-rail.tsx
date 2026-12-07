import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, CheckCircle2, X } from "lucide-react";
import type { HomeRecommendationItemDto } from "@starter/shared/types";
import { followPublisher as followPublisherApi } from "@/features/social/api";
import { useFollowUser } from "@/features/social/hooks";
import { isUsableAssetUrl } from "@/lib/media-url";
import { creatorKeys } from "../queries";
import { useHomeRecommendations } from "../hooks";

type HomeRecommendationRailProps = {
  isSignedIn: boolean;
};

export function HomeRecommendationRail({
  isSignedIn,
}: HomeRecommendationRailProps) {
  const queryClient = useQueryClient();
  const { data, isLoading, isError, refetch } = useHomeRecommendations();
  const followUser = useFollowUser();
  const followPublisher = useMutation({
    mutationFn: (slug: string) => followPublisherApi(slug),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: creatorKeys.recommendations(),
      });
    },
  });
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [followedIds, setFollowedIds] = useState<string[]>([]);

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

  const handleFollow = (item: HomeRecommendationItemDto) => {
    const key = `${item.entityType}:${item.id}`;
    if (!isSignedIn) return;
    if (item.entityType === "user") {
      followUser.mutate(
        { targetUserId: item.id },
        {
          onSuccess: () => setFollowedIds((prev) => [...prev, key]),
        },
      );
    } else if (item.entityType === "publisher") {
      followPublisher.mutate(item.handleOrSlug, {
        onSuccess: () => setFollowedIds((prev) => [...prev, key]),
      });
    }
  };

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
              const key = `${item.entityType}:${item.id}`;
              const isFollowed = followedIds.includes(key);
              const linkProps =
                item.entityType === "user"
                  ? ({
                      to: "/u/$username",
                      params: { username: item.handleOrSlug },
                    } as const)
                  : item.entityType === "publisher"
                    ? ({
                        to: "/p/$slug",
                        params: { slug: item.handleOrSlug },
                      } as const)
                    : ({
                        to: "/c/$slug",
                        params: { slug: item.handleOrSlug },
                      } as const);

              return (
                <li key={key} className="flex items-center gap-2.5">
                  <Link
                    {...linkProps}
                    className="size-9 rounded-full border border-[var(--color-accent)]/30 bg-[var(--color-accent-soft)] flex items-center justify-center overflow-hidden font-serif text-xs font-bold text-[var(--color-ink)] shrink-0"
                  >
                    {isUsableAssetUrl(item.avatarUrl) ? (
                      <img
                        src={item.avatarUrl}
                        alt={item.name}
                        className="size-full object-cover"
                      />
                    ) : (
                      <span>{item.name.slice(0, 1).toUpperCase()}</span>
                    )}
                  </Link>

                  <Link {...linkProps} className="min-w-0 flex-1 group">
                    <p className="text-xs font-semibold text-foreground group-hover:underline truncate flex items-center gap-1">
                      <span className="truncate">{item.name}</span>
                      {item.isVerified && (
                        <CheckCircle2
                          className="size-3 shrink-0 text-[var(--color-accent-text)]"
                          aria-hidden="true"
                        />
                      )}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {item.subtitle}
                    </p>
                  </Link>

                  {item.entityType === "community" ? (
                    <Link
                      to="/c/$slug"
                      params={{ slug: item.handleOrSlug }}
                      className="inline-flex min-h-8 items-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-[11px] font-semibold text-foreground hover:bg-muted shrink-0"
                    >
                      Lihat
                    </Link>
                  ) : isSignedIn ? (
                    <button
                      type="button"
                      disabled={isFollowed}
                      onClick={() => handleFollow(item)}
                      className={`inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ${
                        isFollowed
                          ? "border border-[var(--color-rule)] bg-[var(--color-paper)] text-muted-foreground"
                          : "bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:opacity-90"
                      }`}
                    >
                      {isFollowed ? (
                        <>
                          <Check className="size-3" aria-hidden="true" />
                          <span>Diikuti</span>
                        </>
                      ) : (
                        <span>Ikuti</span>
                      )}
                    </button>
                  ) : (
                    <Link
                      to="/sign-in"
                      search={{ redirect: "/app" }}
                      className="inline-flex min-h-8 items-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-[11px] font-semibold text-foreground hover:bg-muted shrink-0"
                    >
                      Ikuti
                    </Link>
                  )}

                  <button
                    type="button"
                    aria-label={`Sembunyikan rekomendasi ${item.name}`}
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
