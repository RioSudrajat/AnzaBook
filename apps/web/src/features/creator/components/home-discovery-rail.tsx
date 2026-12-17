import { memo, useCallback } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ExploreLeaderboardCard } from "@/features/explore/components/explore-leaderboard-card";
import { TrendingTopicsCard } from "@/features/explore/components/trending-topics-card";
import { useGlobalSearchActions } from "@/features/search/components/global-search-dialog";
import { GlobalSearchTrigger } from "@/features/search/components/global-search-trigger";
import { FollowingActivityWidget } from "./following-activity-widget";

type HomeDiscoveryRailProps = {
  isSignedIn: boolean;
  mode?: "discovery" | "search";
};

/**
 * Persistent memoized right rail shared across Home, Explore, and Search.
 * Rendered in a separate sibling branch from the center column so switching
 * between Home and Explore keeps the rail mounted without re-rendering.
 */
export const HomeDiscoveryRail = memo(function HomeDiscoveryRail({
  isSignedIn,
  mode = "discovery",
}: HomeDiscoveryRailProps) {
  const navigate = useNavigate();
  const searchActions = useGlobalSearchActions();

  const handleOpenSearch = useCallback(() => {
    if (searchActions) {
      searchActions.openSearch();
      return;
    }
    void navigate({ to: "/app", search: { tab: "explore" } });
  }, [navigate, searchActions]);

  return (
    <aside
      aria-label={
        mode === "search"
          ? "Topik sedang tren dan rekomendasi untukmu"
          : "Pencarian, akun diikuti, dan rekomendasi untukmu"
      }
      className="hidden lg:block lg:w-[312px] xl:w-[336px] 2xl:w-[352px] shrink-0 sticky top-20 self-start space-y-4"
    >
      {mode === "discovery" ? (
        <>
          <GlobalSearchTrigger variant="bar" onClick={handleOpenSearch} />
          <FollowingActivityWidget isSignedIn={isSignedIn} variant="card" />
        </>
      ) : (
        <TrendingTopicsCard limit={6} />
      )}
      <ExploreLeaderboardCard isSignedIn={isSignedIn} />
    </aside>
  );
});
