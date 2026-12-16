import { useNavigate } from "@tanstack/react-router";
import { useGlobalSearchModal } from "@/features/search/components/global-search-dialog";
import { GlobalSearchTrigger } from "@/features/search/components/global-search-trigger";
import { FollowingActivityWidget } from "./following-activity-widget";
import { HomeRecommendationRail } from "./home-recommendation-rail";

type HomeDiscoveryRailProps = {
  isSignedIn: boolean;
  onOpenSearch?: () => void;
};

export function HomeDiscoveryRail({
  isSignedIn,
  onOpenSearch,
}: HomeDiscoveryRailProps) {
  const navigate = useNavigate();
  const searchModal = useGlobalSearchModal();

  const handleOpenSearch = () => {
    if (onOpenSearch) {
      onOpenSearch();
      return;
    }
    if (searchModal) {
      searchModal.openSearch();
      return;
    }
    void navigate({ to: "/app", search: { tab: "explore" } });
  };

  return (
    <div className="space-y-4">
      <GlobalSearchTrigger variant="bar" onClick={handleOpenSearch} />
      <FollowingActivityWidget isSignedIn={isSignedIn} variant="card" />
      <HomeRecommendationRail isSignedIn={isSignedIn} />
    </div>
  );
}
