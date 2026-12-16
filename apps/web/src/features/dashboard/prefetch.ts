import type { QueryClient } from "@tanstack/react-query";
import { booksListQuery, categoriesQuery } from "@/features/books/queries";
import {
  readingSessionsQuery,
  userShelvesQuery,
} from "@/features/community/queries";
import {
  homeFeedInfiniteQuery,
  homeRecommendationsQuery,
} from "@/features/creator/queries";
import { followingActivityQuery } from "@/features/discovery/queries";
import { calendarsQuery, eventsQuery } from "@/features/events/queries";
import {
  mySocialProfileQuery,
  unifiedExploreQuery,
  verifiedPublishersQuery,
} from "@/features/social/queries";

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
    category?: string;
    topic?: string;
    collection?: string;
    q?: string;
    scope?: string;
  },
  isSignedIn = true,
) {
  const normalizedTab =
    tab === "shelves" || tab === "history" || tab === "share" ? "library" : tab;

  switch (normalizedTab) {
    case "home":
      await Promise.allSettled([
        queryClient.prefetchInfiniteQuery(homeFeedInfiniteQuery(12)),
        queryClient.prefetchQuery(homeRecommendationsQuery()),
        queryClient.prefetchQuery(booksListQuery()),
        ...(isSignedIn
          ? [
              queryClient.prefetchQuery(userShelvesQuery()),
              queryClient.prefetchQuery(followingActivityQuery()),
            ]
          : []),
      ]);
      return;
    case "explore":
      await Promise.allSettled([
        queryClient.prefetchQuery(
          unifiedExploreQuery({
            category: options?.category,
            sort: "top",
          }),
        ),
        queryClient.prefetchQuery(categoriesQuery()),
        queryClient.prefetchQuery(verifiedPublishersQuery()),
      ]);
      return;
    case "events":
    case "community":
      await Promise.allSettled([
        queryClient.prefetchQuery(calendarsQuery()),
        queryClient.prefetchQuery(
          eventsQuery({ filter: "upcoming", limit: 8 }),
        ),
      ]);
      return;
    case "library":
      if (!isSignedIn) return;
      await Promise.allSettled([
        queryClient.prefetchQuery(userShelvesQuery()),
        queryClient.prefetchQuery(readingSessionsQuery()),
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
