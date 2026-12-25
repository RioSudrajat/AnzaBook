import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
} from "@tanstack/react-query";
import type { DiscussionTargetType, HomeFeedMode } from "@starter/shared/types";
import type {
  HomeFeedQuery,
  ListMyBookmarksQuery,
  ListMyCreatorPostsQuery,
  ListStudioPostsQuery,
  StudioAnalyticsQuery,
} from "@starter/shared/validators/creator";
import {
  getBlockedUsersApi,
  getCreatorPostDetailApi,
  getDiscussionDetailApi,
  getEditableArticleApi,
  getFeedPreferencesApi,
  getFeedTopicsApi,
  getHomeFeedApi,
  getHomeRecommendationsApi,
  getMutedUsersApi,
  getStudioAnalyticsApi,
  listArticleHighlightsApi,
  listMyBookmarkedPostsApi,
  listMyCreatorPostsApi,
  listStudioCreatorPostsApi,
} from "./api";

export type HomeFeedInfiniteParams = {
  mode?: HomeFeedMode;
  topic?: string | null;
  limit?: number;
};

function normalizeInfiniteParams(input: number | HomeFeedInfiniteParams = 12): {
  mode: HomeFeedMode;
  topic: string | undefined;
  limit: number;
} {
  if (typeof input === "number") {
    return { mode: "for_you", topic: undefined, limit: input };
  }
  const mode = input.mode ?? "for_you";
  const cleanedTopic = input.topic?.trim() || undefined;
  return {
    mode: mode === "topic" && !cleanedTopic ? "for_you" : mode,
    topic: mode === "topic" ? cleanedTopic : undefined,
    limit: input.limit ?? 12,
  };
}

export const creatorKeys = {
  all: ["creator"] as const,
  feeds: () => [...creatorKeys.all, "feed"] as const,
  feed: (query: Partial<HomeFeedQuery> = {}) =>
    [...creatorKeys.feeds(), query] as const,
  feedInfinite: (params: number | HomeFeedInfiniteParams = 12) => {
    const normalized = normalizeInfiniteParams(params);
    return [
      ...creatorKeys.feeds(),
      "infinite",
      normalized.mode,
      normalized.topic ?? null,
      normalized.limit,
    ] as const;
  },
  feedPreferences: () => [...creatorKeys.feeds(), "preferences"] as const,
  feedTopics: (q = "") =>
    [...creatorKeys.feeds(), "topics", q.trim().toLowerCase()] as const,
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
  studioPosts: (query: Partial<ListStudioPostsQuery> = {}) =>
    [...creatorKeys.all, "studio-posts", query] as const,
  editableArticle: (id: string) =>
    [...creatorKeys.all, "editable-article", id] as const,
  articleHighlights: (postId: string) =>
    [...creatorKeys.all, "article-highlights", postId] as const,
  bookmarks: (query: Partial<ListMyBookmarksQuery> = {}) =>
    [...creatorKeys.all, "bookmarks", query] as const,
  analytics: (query: Partial<StudioAnalyticsQuery>) =>
    [...creatorKeys.all, "analytics", query] as const,
  blocks: () => [...creatorKeys.all, "blocks"] as const,
  mutes: () => [...creatorKeys.all, "mutes"] as const,
};

export const blockedUsersQuery = () =>
  queryOptions({
    queryKey: creatorKeys.blocks(),
    queryFn: ({ signal }) => getBlockedUsersApi(signal),
    staleTime: 30_000,
  });

export const mutedUsersQuery = () =>
  queryOptions({
    queryKey: creatorKeys.mutes(),
    queryFn: ({ signal }) => getMutedUsersApi(signal),
    staleTime: 30_000,
  });

export const homeFeedQuery = (query: Partial<HomeFeedQuery> = {}) =>
  queryOptions({
    queryKey: creatorKeys.feed(query),
    queryFn: ({ signal }) => getHomeFeedApi(query, signal),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

export const homeFeedInfiniteQuery = (
  params: number | HomeFeedInfiniteParams = 12,
) => {
  const normalized = normalizeInfiniteParams(params);
  return infiniteQueryOptions({
    queryKey: creatorKeys.feedInfinite(normalized),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      getHomeFeedApi(
        {
          mode: normalized.mode,
          topic: normalized.topic,
          limit: normalized.limit,
          cursor: pageParam,
        },
        signal,
      ),
    getNextPageParam: (lastPage) =>
      lastPage.hasMore ? (lastPage.nextCursor ?? undefined) : undefined,
    staleTime: 30_000,
  });
};

export const feedPreferencesQuery = () =>
  queryOptions({
    queryKey: creatorKeys.feedPreferences(),
    queryFn: ({ signal }) => getFeedPreferencesApi(signal),
    staleTime: 60_000,
  });

export const feedTopicsQuery = (q = "") =>
  queryOptions({
    queryKey: creatorKeys.feedTopics(q),
    queryFn: ({ signal }) => getFeedTopicsApi(q, signal),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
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

export const studioCreatorPostsQuery = (
  query: Partial<ListStudioPostsQuery> = {},
) =>
  queryOptions({
    queryKey: creatorKeys.studioPosts(query),
    queryFn: ({ signal }) => listStudioCreatorPostsApi(query, signal),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });

export const editableArticleQuery = (id: string) =>
  queryOptions({
    queryKey: creatorKeys.editableArticle(id),
    queryFn: ({ signal }) => getEditableArticleApi(id, signal),
    staleTime: 10_000,
  });

export const myBookmarkedPostsQuery = (
  query: Partial<ListMyBookmarksQuery> = {},
) =>
  queryOptions({
    queryKey: creatorKeys.bookmarks(query),
    queryFn: ({ signal }) => listMyBookmarkedPostsApi(query, signal),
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

export const articleHighlightsQuery = (postId: string) =>
  queryOptions({
    queryKey: creatorKeys.articleHighlights(postId),
    queryFn: ({ signal }) => listArticleHighlightsApi(postId, signal),
    staleTime: 15_000,
  });
