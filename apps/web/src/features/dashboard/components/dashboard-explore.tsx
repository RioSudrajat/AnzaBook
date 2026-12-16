import type { ListBooksInput } from "@starter/shared/validators/books";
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
  return (
    <SearchResultsView
      q={q}
      topic={topic}
      category={category}
      collection={collection}
      scope={scope}
      isSignedIn={isSignedIn}
      showBackToExplore={false}
    />
  );
}
