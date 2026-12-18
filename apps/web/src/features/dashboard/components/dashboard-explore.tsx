import type { ListBooksInput } from "@starter/shared/validators/books";
import { ExploreDiscoveryView } from "@/features/explore/components/explore-discovery-view";
import { SearchResultsView } from "@/features/search/components/search-results-view";
import type { UnifiedExploreScope } from "@/features/social/api";

export type ExploreFilters = Pick<ListBooksInput, "category" | "collection"> & {
  q?: string;
  topic?: string;
  scope?: UnifiedExploreScope;
  isSignedIn?: boolean;
};

export function DashboardExplore({
  category,
  collection,
  q,
  topic,
  scope,
  isSignedIn = true,
}: ExploreFilters) {
  const isSearchMode =
    Boolean(q?.trim()) ||
    Boolean(topic?.trim()) ||
    Boolean(category?.trim()) ||
    Boolean(collection?.trim()) ||
    Boolean(scope && scope !== "top");

  if (isSearchMode) {
    return (
      <SearchResultsView
        q={q}
        topic={topic}
        category={category}
        collection={collection}
        scope={scope}
        isSignedIn={isSignedIn}
        showBackToExplore
      />
    );
  }

  return <ExploreDiscoveryView isSignedIn={isSignedIn} />;
}
