import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { ExploreOverviewQuery } from "@starter/shared/validators/discovery";
import {
  getExploreOverviewApi,
  getFollowingActivityApi,
  getSearchSuggestionsApi,
  getTrendingTopicsApi,
} from "./api";

export const discoveryKeys = {
  all: ["discovery"] as const,
  followingActivity: (limit = 12) =>
    [...discoveryKeys.all, "following-activity", limit] as const,
  followingActivityRoot: () =>
    [...discoveryKeys.all, "following-activity"] as const,
  searchSuggest: (q: string) =>
    [...discoveryKeys.all, "search-suggest", q.trim().toLowerCase()] as const,
  trendingTopics: (limit = 6) =>
    [...discoveryKeys.all, "trending-topics", limit] as const,
  exploreOverview: (params?: Partial<ExploreOverviewQuery>) =>
    [
      ...discoveryKeys.all,
      "explore-overview",
      params?.category ?? "",
      params?.language ?? "",
      params?.accessTier ?? "all",
    ] as const,
};

export const followingActivityQuery = (limit = 12) =>
  queryOptions({
    queryKey: discoveryKeys.followingActivity(limit),
    queryFn: ({ signal }) => getFollowingActivityApi(limit, signal),
    staleTime: 30_000,
  });

export const searchSuggestQuery = (q: string) =>
  queryOptions({
    queryKey: discoveryKeys.searchSuggest(q),
    queryFn: ({ signal }) => getSearchSuggestionsApi(q.trim(), signal),
    placeholderData: keepPreviousData,
    staleTime: 20_000,
  });

export const trendingTopicsQuery = (limit = 6) =>
  queryOptions({
    queryKey: discoveryKeys.trendingTopics(limit),
    queryFn: ({ signal }) => getTrendingTopicsApi(limit, signal),
    staleTime: 60_000,
  });

export const exploreOverviewQuery = (params?: Partial<ExploreOverviewQuery>) =>
  queryOptions({
    queryKey: discoveryKeys.exploreOverview(params),
    queryFn: ({ signal }) => getExploreOverviewApi(params, signal),
    placeholderData: keepPreviousData,
    staleTime: 45_000,
  });
