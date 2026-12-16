import type {
  ExploreOverviewDto,
  FollowingActivityItemDto,
  SearchSuggestResponseDto,
  TrendingTopicDto,
} from "@starter/shared/types";
import type {
  ExploreOverviewQuery,
  MarkFollowingSeenInput,
} from "@starter/shared/validators/discovery";
import { apiFetch } from "@/lib/api/client";

export async function getFollowingActivityApi(
  limit = 12,
  signal?: AbortSignal,
): Promise<FollowingActivityItemDto[]> {
  const res = await apiFetch<{ data: FollowingActivityItemDto[] }>(
    `/api/social/following/activity?limit=${encodeURIComponent(String(limit))}`,
    { signal },
  );
  return res.data;
}

export async function markFollowingSeenApi(
  input: MarkFollowingSeenInput,
): Promise<{
  entityType: MarkFollowingSeenInput["entityType"];
  entityId: string;
  lastSeenAt: string;
}> {
  const res = await apiFetch<{
    data: {
      entityType: MarkFollowingSeenInput["entityType"];
      entityId: string;
      lastSeenAt: string;
    };
  }>("/api/social/following/seen", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function getSearchSuggestionsApi(
  q: string,
  signal?: AbortSignal,
): Promise<SearchSuggestResponseDto> {
  const res = await apiFetch<{ data: SearchSuggestResponseDto }>(
    `/api/social/search/suggest?q=${encodeURIComponent(q)}`,
    { signal },
  );
  return res.data;
}

export async function getTrendingTopicsApi(
  limit = 6,
  signal?: AbortSignal,
): Promise<TrendingTopicDto[]> {
  const res = await apiFetch<{ data: TrendingTopicDto[] }>(
    `/api/social/trending-topics?limit=${encodeURIComponent(String(limit))}`,
    { signal },
  );
  return res.data;
}

export async function getExploreOverviewApi(
  params?: Partial<ExploreOverviewQuery>,
  signal?: AbortSignal,
): Promise<ExploreOverviewDto> {
  const qs = new URLSearchParams();
  if (params?.category) qs.set("category", params.category);
  if (params?.language) qs.set("language", params.language);
  if (params?.accessTier && params.accessTier !== "all") {
    qs.set("accessTier", params.accessTier);
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const res = await apiFetch<{ data: ExploreOverviewDto }>(
    `/api/social/explore/overview${suffix}`,
    { signal },
  );
  return res.data;
}
