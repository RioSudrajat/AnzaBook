import type {
  ArticleHighlightDto,
  BlockedUserItemDto,
  CreatorBookmarkToggleDto,
  CreatorBookmarksResponseDto,
  CreatorPostDetailDto,
  CreatorPostDto,
  CreatorPostReplyDto,
  DiscussionDetailDto,
  DiscussionTargetType,
  FeedPreferencesDto,
  FeedRuleDto,
  FeedTopicsDirectoryDto,
  HomeFeedResponseDto,
  HomeRecommendationsDto,
  MutedUserItemDto,
  MyCreatorPostsResponseDto,
  PinnedTimelineDto,
  StudioAnalyticsSummaryDto,
} from "@starter/shared/types";
import type {
  CreateArticleHighlightInput,
  CreateCreatorPostInput,
  CreateCreatorPostReplyInput,
  CreateCreatorReportInput,
  CreateFeedRuleInput,
  CreateUserReportInput,
  HomeFeedQuery,
  ListMyBookmarksQuery,
  ListMyCreatorPostsQuery,
  ListStudioPostsQuery,
  PinFeedTopicInput,
  ReorderFeedPinsInput,
  StudioAnalyticsQuery,
  UpdateArticleHighlightInput,
  UpdateCreatorPostInput,
} from "@starter/shared/validators/creator";
import { apiFetch } from "@/lib/api/client";

export async function getHomeFeedApi(
  query: Partial<HomeFeedQuery> = {},
  signal?: AbortSignal,
): Promise<HomeFeedResponseDto> {
  const params = new URLSearchParams();
  if (query.mode) params.set("mode", query.mode);
  if (query.topic) params.set("topic", query.topic);
  if (query.asOf) params.set("asOf", query.asOf);
  if (query.limit) params.set("limit", String(query.limit));
  if (query.cursor) {
    params.set("cursor", query.cursor);
  } else if (query.offset) {
    params.set("offset", String(query.offset));
  }
  const qs = params.toString();
  const res = await apiFetch<{ data: HomeFeedResponseDto }>(
    `/api/creator/feed${qs ? `?${qs}` : ""}`,
    { signal },
  );
  return res.data;
}

export async function getFeedPreferencesApi(
  signal?: AbortSignal,
): Promise<FeedPreferencesDto> {
  const res = await apiFetch<{ data: FeedPreferencesDto }>(
    "/api/creator/feed/preferences",
    { signal },
  );
  return res.data;
}

export async function getFeedTopicsApi(
  q?: string,
  signal?: AbortSignal,
): Promise<FeedTopicsDirectoryDto> {
  const params = new URLSearchParams();
  if (q && q.trim().length > 0) {
    params.set("q", q.trim());
  }
  const qs = params.toString();
  const res = await apiFetch<{ data: FeedTopicsDirectoryDto }>(
    `/api/creator/feed/topics${qs ? `?${qs}` : ""}`,
    { signal },
  );
  return res.data;
}

export async function pinFeedTopicApi(
  input: PinFeedTopicInput,
): Promise<PinnedTimelineDto> {
  const res = await apiFetch<{ data: PinnedTimelineDto }>(
    "/api/creator/feed/pins",
    {
      method: "POST",
      body: input,
    },
  );
  return res.data;
}

export async function unpinFeedTopicApi(topicSlug: string): Promise<void> {
  await apiFetch<void>(
    `/api/creator/feed/pins/${encodeURIComponent(topicSlug)}`,
    { method: "DELETE" },
  );
}

export async function reorderFeedPinsApi(
  input: ReorderFeedPinsInput,
): Promise<PinnedTimelineDto[]> {
  const res = await apiFetch<{ data: PinnedTimelineDto[] }>(
    "/api/creator/feed/pins/reorder",
    {
      method: "PATCH",
      body: input,
    },
  );
  return res.data;
}

export async function createFeedRuleApi(
  input: CreateFeedRuleInput,
): Promise<FeedRuleDto> {
  const res = await apiFetch<{ data: FeedRuleDto }>("/api/creator/feed/rules", {
    method: "POST",
    body: input,
  });
  return res.data;
}

export async function deleteFeedRuleApi(id: string): Promise<void> {
  await apiFetch<void>(`/api/creator/feed/rules/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function getHomeRecommendationsApi(
  signal?: AbortSignal,
): Promise<HomeRecommendationsDto> {
  const res = await apiFetch<{ data: HomeRecommendationsDto }>(
    "/api/creator/recommendations",
    { signal },
  );
  return res.data;
}

export async function listMyCreatorPostsApi(
  query: Partial<ListMyCreatorPostsQuery> = {},
  signal?: AbortSignal,
): Promise<CreatorPostDto[]> {
  const params = new URLSearchParams();
  if (query.status) params.set("status", query.status);
  if (query.postType) params.set("postType", query.postType);
  if (query.limit) params.set("limit", String(query.limit));
  if (query.offset) params.set("offset", String(query.offset));
  const qs = params.toString();
  const res = await apiFetch<{ data: CreatorPostDto[] }>(
    `/api/creator/posts/mine${qs ? `?${qs}` : ""}`,
    { signal },
  );
  return res.data;
}

export async function listStudioCreatorPostsApi(
  query: Partial<ListStudioPostsQuery> = {},
  signal?: AbortSignal,
): Promise<MyCreatorPostsResponseDto> {
  const params = new URLSearchParams();
  if (query.status) params.set("status", query.status);
  if (query.postType) params.set("postType", query.postType);
  if (query.accessTier) params.set("accessTier", query.accessTier);
  if (query.q && query.q.trim().length > 0) params.set("q", query.q.trim());
  if (query.sort) params.set("sort", query.sort);
  if (query.limit) params.set("limit", String(query.limit));
  if (query.offset) params.set("offset", String(query.offset));
  const qs = params.toString();
  const res = await apiFetch<{ data: MyCreatorPostsResponseDto }>(
    `/api/creator/studio/posts${qs ? `?${qs}` : ""}`,
    { signal },
  );
  return res.data;
}

export async function getEditableArticleApi(
  id: string,
  signal?: AbortSignal,
): Promise<CreatorPostDto> {
  const res = await apiFetch<{ data: CreatorPostDto }>(
    `/api/creator/posts/${encodeURIComponent(id)}/edit`,
    { signal },
  );
  return res.data;
}

export async function toggleCreatorPostBookmarkApi(
  id: string,
): Promise<CreatorBookmarkToggleDto> {
  const res = await apiFetch<{ data: CreatorBookmarkToggleDto }>(
    `/api/creator/posts/${encodeURIComponent(id)}/bookmark`,
    { method: "POST" },
  );
  return res.data;
}

export async function listMyBookmarkedPostsApi(
  query: Partial<ListMyBookmarksQuery> = {},
  signal?: AbortSignal,
): Promise<CreatorBookmarksResponseDto> {
  const params = new URLSearchParams();
  if (query.limit) params.set("limit", String(query.limit));
  if (query.offset) params.set("offset", String(query.offset));
  const qs = params.toString();
  const res = await apiFetch<{ data: CreatorBookmarksResponseDto }>(
    `/api/creator/bookmarks${qs ? `?${qs}` : ""}`,
    { signal },
  );
  return res.data;
}

export async function createCreatorPostApi(
  input: CreateCreatorPostInput,
): Promise<CreatorPostDto> {
  const res = await apiFetch<{ data: CreatorPostDto }>("/api/creator/posts", {
    method: "POST",
    body: input,
  });
  return res.data;
}

export async function updateCreatorPostApi(
  id: string,
  input: UpdateCreatorPostInput,
): Promise<CreatorPostDto> {
  const res = await apiFetch<{ data: CreatorPostDto }>(
    `/api/creator/posts/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return res.data;
}

export async function deleteCreatorPostApi(id: string): Promise<void> {
  await apiFetch<void>(`/api/creator/posts/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function getCreatorPostDetailApi(
  id: string,
  replyId?: string | null,
  signal?: AbortSignal,
): Promise<CreatorPostDetailDto> {
  const qs = replyId ? `?replyId=${encodeURIComponent(replyId)}` : "";
  const res = await apiFetch<{ data: CreatorPostDetailDto }>(
    `/api/creator/posts/${encodeURIComponent(id)}${qs}`,
    { signal },
  );
  return res.data;
}

export async function toggleCreatorPostLikeApi(
  id: string,
): Promise<{ liked: boolean; likeCount: number }> {
  const res = await apiFetch<{ data: { liked: boolean; likeCount: number } }>(
    `/api/creator/posts/${encodeURIComponent(id)}/like`,
    { method: "POST" },
  );
  return res.data;
}

export async function createCreatorPostReplyApi(
  id: string,
  input: CreateCreatorPostReplyInput,
): Promise<CreatorPostReplyDto> {
  const res = await apiFetch<{ data: CreatorPostReplyDto }>(
    `/api/creator/posts/${encodeURIComponent(id)}/replies`,
    {
      method: "POST",
      body: input,
    },
  );
  return res.data;
}

export async function toggleCreatorPostReplyLikeApi(
  replyId: string,
): Promise<{ liked: boolean; likeCount: number }> {
  const res = await apiFetch<{ data: { liked: boolean; likeCount: number } }>(
    `/api/creator/replies/${encodeURIComponent(replyId)}/like`,
    { method: "POST" },
  );
  return res.data;
}

export async function deleteCreatorPostReplyApi(
  replyId: string,
): Promise<void> {
  await apiFetch<void>(`/api/creator/replies/${encodeURIComponent(replyId)}`, {
    method: "DELETE",
  });
}

export async function getBlockedUsersApi(
  signal?: AbortSignal,
): Promise<BlockedUserItemDto[]> {
  const res = await apiFetch<{ data: BlockedUserItemDto[] }>(
    "/api/creator/blocks",
    { signal },
  );
  return res.data;
}

export async function blockUserAccountApi(
  userId: string,
): Promise<{ blocked: boolean }> {
  const res = await apiFetch<{ data: { blocked: boolean } }>(
    `/api/creator/users/${encodeURIComponent(userId)}/block`,
    { method: "POST" },
  );
  return res.data;
}

export async function unblockUserAccountApi(
  userId: string,
): Promise<{ unblocked: boolean }> {
  const res = await apiFetch<{ data: { unblocked: boolean } }>(
    `/api/creator/users/${encodeURIComponent(userId)}/block`,
    { method: "DELETE" },
  );
  return res.data;
}

export async function getMutedUsersApi(
  signal?: AbortSignal,
): Promise<MutedUserItemDto[]> {
  const res = await apiFetch<{ data: MutedUserItemDto[] }>(
    "/api/creator/mutes",
    { signal },
  );
  return res.data;
}

export async function muteUserAccountApi(
  userId: string,
): Promise<{ muted: boolean }> {
  const res = await apiFetch<{ data: { muted: boolean } }>(
    `/api/creator/users/${encodeURIComponent(userId)}/mute`,
    { method: "POST" },
  );
  return res.data;
}

export async function unmuteUserAccountApi(
  userId: string,
): Promise<{ unmuted: boolean }> {
  const res = await apiFetch<{ data: { unmuted: boolean } }>(
    `/api/creator/users/${encodeURIComponent(userId)}/mute`,
    { method: "DELETE" },
  );
  return res.data;
}

export async function createUserReportApi(
  userId: string,
  input: CreateUserReportInput,
): Promise<{ id: string }> {
  const res = await apiFetch<{ data: { id: string } }>(
    `/api/creator/users/${encodeURIComponent(userId)}/report`,
    {
      method: "POST",
      body: input,
    },
  );
  return res.data;
}

export async function createCreatorReportApi(
  input: CreateCreatorReportInput,
): Promise<{ id: string }> {
  const res = await apiFetch<{ data: { id: string } }>("/api/creator/reports", {
    method: "POST",
    body: input,
  });
  return res.data;
}

export async function getDiscussionDetailApi(
  targetType: DiscussionTargetType,
  id: string,
  replyId?: string | null,
  options?: { replyLimit?: number; replyOffset?: number; signal?: AbortSignal },
): Promise<DiscussionDetailDto> {
  const params = new URLSearchParams();
  if (replyId) params.set("replyId", replyId);
  if (options?.replyLimit) params.set("replyLimit", String(options.replyLimit));
  if (options?.replyOffset) {
    params.set("replyOffset", String(options.replyOffset));
  }
  const qs = params.toString();
  const res = await apiFetch<{ data: DiscussionDetailDto }>(
    `/api/creator/discussions/${encodeURIComponent(targetType)}/${encodeURIComponent(id)}${qs ? `?${qs}` : ""}`,
    { signal: options?.signal },
  );
  return res.data;
}

export async function toggleDiscussionLikeApi(
  targetType: DiscussionTargetType,
  id: string,
): Promise<{ liked: boolean; likeCount: number }> {
  const res = await apiFetch<{ data: { liked: boolean; likeCount: number } }>(
    `/api/creator/discussions/${encodeURIComponent(targetType)}/${encodeURIComponent(id)}/like`,
    { method: "POST" },
  );
  return res.data;
}

export async function createDiscussionReplyApi(
  targetType: DiscussionTargetType,
  id: string,
  input: CreateCreatorPostReplyInput,
): Promise<CreatorPostReplyDto> {
  const res = await apiFetch<{ data: CreatorPostReplyDto }>(
    `/api/creator/discussions/${encodeURIComponent(targetType)}/${encodeURIComponent(id)}/replies`,
    {
      method: "POST",
      body: input,
    },
  );
  return res.data;
}

export async function deleteDiscussionTargetApi(
  targetType: DiscussionTargetType,
  id: string,
): Promise<void> {
  await apiFetch<void>(
    `/api/creator/discussions/${encodeURIComponent(targetType)}/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

export async function getStudioAnalyticsApi(
  query: Partial<StudioAnalyticsQuery>,
  signal?: AbortSignal,
): Promise<StudioAnalyticsSummaryDto> {
  const params = new URLSearchParams();
  if (query.entityType) params.set("entityType", query.entityType);
  if (query.entityId) params.set("entityId", query.entityId);
  if (query.days) params.set("days", String(query.days));
  const qs = params.toString();
  const res = await apiFetch<{ data: StudioAnalyticsSummaryDto }>(
    `/api/creator/analytics${qs ? `?${qs}` : ""}`,
    { signal },
  );
  return res.data;
}

export async function listArticleHighlightsApi(
  postId: string,
  signal?: AbortSignal,
): Promise<ArticleHighlightDto[]> {
  const res = await apiFetch<{ data: ArticleHighlightDto[] }>(
    `/api/creator/posts/${encodeURIComponent(postId)}/highlights`,
    { signal },
  );
  return res.data;
}

export async function createArticleHighlightApi(
  postId: string,
  input: CreateArticleHighlightInput,
): Promise<ArticleHighlightDto> {
  const res = await apiFetch<{ data: ArticleHighlightDto }>(
    `/api/creator/posts/${encodeURIComponent(postId)}/highlights`,
    {
      method: "POST",
      body: input,
    },
  );
  return res.data;
}

export async function updateArticleHighlightApi(
  highlightId: string,
  input: UpdateArticleHighlightInput,
): Promise<ArticleHighlightDto> {
  const res = await apiFetch<{ data: ArticleHighlightDto }>(
    `/api/creator/highlights/${encodeURIComponent(highlightId)}`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return res.data;
}

export async function deleteArticleHighlightApi(
  highlightId: string,
): Promise<void> {
  await apiFetch<void>(
    `/api/creator/highlights/${encodeURIComponent(highlightId)}`,
    { method: "DELETE" },
  );
}
