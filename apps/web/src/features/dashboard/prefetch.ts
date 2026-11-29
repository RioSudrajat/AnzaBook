import type { QueryClient } from "@tanstack/react-query";
import {
  authorsQuery,
  booksListQuery,
  categoriesQuery,
  collectionsQuery,
} from "@/features/books/queries";
import {
  readingSessionsQuery,
  userShelvesQuery,
} from "@/features/community/queries";
import { calendarsQuery, eventsQuery } from "@/features/events/queries";
import { membershipSummaryQuery } from "@/features/membership/queries";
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
  options?: { category?: string; collection?: string },
) {
  const normalizedTab =
    tab === "shelves" || tab === "history" || tab === "share" ? "library" : tab;

  switch (normalizedTab) {
    case "home":
      await Promise.allSettled([
        queryClient.prefetchQuery(booksListQuery()),
        queryClient.prefetchQuery(userShelvesQuery()),
        queryClient.prefetchQuery(authorsQuery()),
        queryClient.prefetchQuery(collectionsQuery()),
        queryClient.prefetchQuery(eventsQuery({ limit: 4 })),
        queryClient.prefetchQuery(membershipSummaryQuery()),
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
      await Promise.allSettled([
        queryClient.prefetchQuery(userShelvesQuery()),
        queryClient.prefetchQuery(readingSessionsQuery()),
      ]);
      return;
    case "profile":
      await Promise.allSettled([
        queryClient.prefetchQuery(mySocialProfileQuery()),
        queryClient.prefetchQuery(userShelvesQuery()),
        queryClient.prefetchQuery(readingSessionsQuery()),
      ]);
      return;
    case "settings":
      await Promise.allSettled([
        queryClient.prefetchQuery(membershipSummaryQuery()),
      ]);
      return;
    default:
      return;
  }
}
