import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
} from "@tanstack/react-query";
import type { DiscussionTargetType } from "@starter/shared/types";
import type {
  HomeFeedQuery,
  ListMyCreatorPostsQuery,
  StudioAnalyticsQuery,
} from "@starter/shared/validators/creator";
import {
  getBlockedUsersApi,
  getCreatorPostDetailApi,
  getDiscussionDetailApi,
  getHomeFeedApi,
  getHomeRecommendationsApi,
  getStudioAnalyticsApi,
  listMyCreatorPostsApi,
} from "./api";

export const creatorKeys = {
  all: ["creator"] as const,
  feeds: () => [...creatorKeys.all, "feed"] as const,
  feed: (query: Partial<HomeFeedQuery> = {}) =>
    [...creatorKeys.feeds(), query] as const,
  feedInfinite: (limit = 12) =>
    [...creatorKeys.feeds(), "infinite", limit] as const,
  postDetail: (id: string, replyId?: string | null) =>
    [...creatorKeys.all, "post-detail", id, replyId ?? "root"] as const,
  discussion: (
    targetType: DiscussionTargetType,
    id: string,
    replyId?: string | null,
    replyLimit?: number,
  ) =>
    [
      ...creatorKeys.all,
      "discussion",
      targetType,
      id,
      replyId ?? "root",
      replyLimit ?? 20,
    ] as const,
  recommendations: () => [...creatorKeys.all, "recommendations"] as const,
  myPosts: (query: Partial<ListMyCreatorPostsQuery> = {}) =>
    [...creatorKeys.all, "my-posts", query] as const,
  analytics: (query: Partial<StudioAnalyticsQuery>) =>
    [...creatorKeys.all, "analytics", query] as const,
  blocks: () => [...creatorKeys.all, "blocks"] as const,
};

export const blockedUsersQuery = () =>
  queryOptions({
    queryKey: creatorKeys.blocks(),
    queryFn: ({ signal }) => getBlockedUsersApi(signal),
    staleTime: 30_000,
  });

export const homeFeedQuery = (query: Partial<HomeFeedQuery> = {}) =>
  queryOptions({
    queryKey: creatorKeys.feed(query),
    queryFn: ({ signal }) => getHomeFeedApi(query, signal),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

export const homeFeedInfiniteQuery = (limit = 12) =>
  infiniteQueryOptions({
    queryKey: creatorKeys.feedInfinite(limit),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      getHomeFeedApi({ limit, cursor: pageParam }, signal),
    getNextPageParam: (lastPage) =>
      lastPage.hasMore ? (lastPage.nextCursor ?? undefined) : undefined,
    staleTime: 30_000,
  });

export const homeRecommendationsQuery = () =>
  queryOptions({
    queryKey: creatorKeys.recommendations(),
    queryFn: ({ signal }) => getHomeRecommendationsApi(signal),
    staleTime: 60_000,
  });

export const myCreatorPostsQuery = (
  query: Partial<ListMyCreatorPostsQuery> = {},
) =>
  queryOptions({
    queryKey: creatorKeys.myPosts(query),
    queryFn: ({ signal }) => listMyCreatorPostsApi(query, signal),
    placeholderData: keepPreviousData,
    staleTime: 20_000,
  });

export const studioAnalyticsQuery = (query: Partial<StudioAnalyticsQuery>) =>
  queryOptions({
    queryKey: creatorKeys.analytics(query),
    queryFn: ({ signal }) => getStudioAnalyticsApi(query, signal),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

export const creatorPostDetailQuery = (id: string, replyId?: string | null) =>
  queryOptions({
    queryKey: creatorKeys.postDetail(id, replyId),
    queryFn: ({ signal }) => getCreatorPostDetailApi(id, replyId, signal),
    staleTime: 15_000,
  });

export const discussionDetailQuery = (
  targetType: DiscussionTargetType,
  id: string,
  replyId?: string | null,
  replyLimit = 20,
) =>
  queryOptions({
    queryKey: creatorKeys.discussion(targetType, id, replyId, replyLimit),
    queryFn: ({ signal }) =>
      getDiscussionDetailApi(targetType, id, replyId, { replyLimit, signal }),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
