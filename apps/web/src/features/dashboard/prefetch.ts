import type { QueryClient } from "@tanstack/react-query";
import type { HomeFeedMode } from "@starter/shared/types";
import { booksListQuery, categoriesQuery } from "@/features/books/queries";
import {
  readingSessionsQuery,
  userShelvesQuery,
} from "@/features/community/queries";
import {
  feedPreferencesQuery,
  homeFeedInfiniteQuery,
  homeRecommendationsQuery,
  myBookmarkedPostsQuery,
} from "@/features/creator/queries";
import {
  exploreOverviewQuery,
  followingActivityQuery,
} from "@/features/discovery/queries";
import { calendarsQuery, eventsInfiniteQuery } from "@/features/events/queries";
import type { UnifiedExploreScope } from "@/features/social/api";
import {
  mySocialProfileQuery,
  unifiedExploreQuery,
  verifiedPublishersQuery,
} from "@/features/social/queries";
import { viewerRegionQuery } from "@/features/spots/queries";

export type PrefetchableAppTab =
  | "home"
  | "explore"
  | "events"
  | "library"
  | "profile"
  | "settings"
  | "shelves"
  | "history"
  | "share"
  | "publisher"
  | "community";

/**
 * Warms TanStack Query caches for a target dashboard tab during route loading
 * or navigation intent (hover/focus) without blocking secondary queries.
 */
export async function prefetchAppTab(
  queryClient: QueryClient,
  tab: PrefetchableAppTab,
  options?: {
    feed?: HomeFeedMode;
    feedTopic?: string;
    category?: string;
    topic?: string;
    collection?: string;
    q?: string;
    scope?: UnifiedExploreScope;
  },
  isSignedIn = true,
) {
  const normalizedTab =
    tab === "shelves" || tab === "history" || tab === "share" ? "library" : tab;

  switch (normalizedTab) {
    case "home":
      await Promise.allSettled([
        queryClient.prefetchInfiniteQuery(
          homeFeedInfiniteQuery({
            mode: options?.feed,
            topic: options?.feedTopic,
            limit: 12,
          }),
        ),
        queryClient.prefetchQuery(homeRecommendationsQuery()),
        queryClient.prefetchQuery(viewerRegionQuery()),
        queryClient.prefetchQuery(booksListQuery()),
        ...(isSignedIn
          ? [
              queryClient.prefetchQuery(userShelvesQuery()),
              queryClient.prefetchQuery(followingActivityQuery()),
              queryClient.prefetchQuery(feedPreferencesQuery()),
            ]
          : []),
      ]);
      return;
    case "explore": {
      const isSearchMode =
        Boolean(options?.q?.trim()) ||
        Boolean(options?.topic?.trim()) ||
        Boolean(options?.category?.trim()) ||
        Boolean(options?.collection?.trim()) ||
        Boolean(options?.scope && options.scope !== "top");

      if (!isSearchMode) {
        await Promise.allSettled([
          queryClient.prefetchQuery(exploreOverviewQuery()),
          queryClient.prefetchQuery(categoriesQuery()),
          queryClient.prefetchQuery(booksListQuery()),
          ...(isSignedIn
            ? [queryClient.prefetchQuery(followingActivityQuery())]
            : []),
        ]);
        return;
      }

      await Promise.allSettled([
        queryClient.prefetchQuery(
          unifiedExploreQuery({
            q: options?.q,
            category: options?.category,
            topic: options?.topic,
            sort: options?.scope === "latest" ? "latest" : "top",
            scope: options?.scope === "books" ? undefined : options?.scope,
          }),
        ),
        queryClient.prefetchQuery(categoriesQuery()),
        queryClient.prefetchQuery(verifiedPublishersQuery()),
      ]);
      return;
    }
    case "events":
    case "community":
      await Promise.allSettled([
        queryClient.prefetchQuery(calendarsQuery()),
        queryClient.prefetchInfiniteQuery(
          eventsInfiniteQuery({ filter: "upcoming", limit: 8 }),
        ),
      ]);
      return;
    case "library":
      if (!isSignedIn) return;
      await Promise.allSettled([
        queryClient.prefetchQuery(userShelvesQuery()),
        queryClient.prefetchQuery(readingSessionsQuery()),
        queryClient.prefetchQuery(myBookmarkedPostsQuery({ limit: 20 })),
      ]);
      return;
    case "profile":
      if (!isSignedIn) return;
      await Promise.allSettled([
        queryClient.prefetchQuery(mySocialProfileQuery()),
        queryClient.prefetchQuery(userShelvesQuery()),
        queryClient.prefetchQuery(readingSessionsQuery()),
      ]);
      return;
    case "settings":
      return;
    default:
      return;
  }
}
