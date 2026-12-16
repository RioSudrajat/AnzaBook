import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import type { EntityKind } from "@starter/shared/types";
import { discoveryKeys } from "@/features/discovery/queries";
import { toggleFollowCalendar } from "@/features/events/api";
import { eventsKeys } from "@/features/events/queries";
import {
  followPublisher,
  followUser,
  unfollowPublisher,
  unfollowUser,
} from "@/features/social/api";
import { publisherKeys, socialKeys } from "@/features/social/queries";
import { cn } from "@/lib/utils";

/**
 * Unified follow/unfollow mutation across all 3 followable entity types
 * (user/author, publisher, community) with consistent cache invalidation.
 */
export function useEntityFollowMutation({
  kind,
  id,
  handle,
  onSuccess,
}: {
  kind: EntityKind;
  id: string;
  handle: string;
  onSuccess?: () => void;
}) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (currentlyFollowing: boolean) => {
      if (kind === "user") {
        return currentlyFollowing ? unfollowUser(id) : followUser(id);
      }
      if (kind === "publisher") {
        return currentlyFollowing
          ? unfollowPublisher(handle)
          : followPublisher(handle);
      }
      return toggleFollowCalendar(handle);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: socialKeys.all });
      void queryClient.invalidateQueries({ queryKey: publisherKeys.all });
      void queryClient.invalidateQueries({ queryKey: eventsKeys.all });
      void queryClient.invalidateQueries({
        queryKey: ["creator", "recommendations"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["creator", "discussion"],
      });
      void queryClient.invalidateQueries({
        queryKey: discoveryKeys.followingActivityRoot(),
      });
      void queryClient.invalidateQueries({
        queryKey: [...discoveryKeys.all, "explore-overview"],
      });
      onSuccess?.();
    },
  });
}

export function EntityFollowButton({
  kind,
  id,
  handle,
  isFollowing,
  isSignedIn,
  redirectTo = "/app",
  size = "md",
  followLabel = "Ikuti",
  followingLabel = "Mengikuti",
  onSuccess,
  className,
}: {
  kind: EntityKind;
  id: string;
  handle: string;
  isFollowing: boolean;
  isSignedIn: boolean;
  redirectTo?: string;
  size?: "sm" | "md";
  followLabel?: string;
  followingLabel?: string;
  onSuccess?: () => void;
  className?: string;
}) {
  const mutation = useEntityFollowMutation({ kind, id, handle, onSuccess });

  const sizeClass =
    size === "sm"
      ? "min-h-8 px-2.5 text-[11px] rounded-lg"
      : "min-h-10 px-4 text-xs rounded-xl";

  if (!isSignedIn) {
    return (
      <Link
        to="/sign-in"
        search={{ redirect: redirectTo }}
        className={cn(
          "inline-flex items-center justify-center gap-1 font-semibold bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95 transition-colors shrink-0",
          sizeClass,
          className,
        )}
      >
        <span>{followLabel}</span>
      </Link>
    );
  }

  return (
    <button
      type="button"
      disabled={mutation.isPending}
      onClick={() => mutation.mutate(isFollowing)}
      className={cn(
        "inline-flex items-center justify-center gap-1 font-semibold transition-colors disabled:opacity-50 cursor-pointer shrink-0",
        sizeClass,
        isFollowing
          ? "border border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink)] hover:bg-[var(--color-paper-3)] font-medium"
          : "bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95",
        className,
      )}
    >
      {isFollowing && <Check className="size-3 shrink-0" aria-hidden="true" />}
      <span>{isFollowing ? followingLabel : followLabel}</span>
    </button>
  );
}
