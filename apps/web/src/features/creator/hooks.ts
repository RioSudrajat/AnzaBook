import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type {
  ArticleHighlightDto,
  CreatorPostDto,
  DiscussionTargetType,
  FeedPreferencesDto,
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
import { booksKeys } from "@/features/books/queries";
import { socialKeys } from "@/features/social/queries";
import {
  blockUserAccountApi,
  unblockUserAccountApi,
  muteUserAccountApi,
  unmuteUserAccountApi,
  createUserReportApi,
  createArticleHighlightApi,
  createCreatorPostApi,
  createCreatorPostReplyApi,
  createCreatorReportApi,
  createDiscussionReplyApi,
  createFeedRuleApi,
  deleteArticleHighlightApi,
  deleteCreatorPostApi,
  deleteCreatorPostReplyApi,
  deleteDiscussionTargetApi,
  deleteFeedRuleApi,
  pinFeedTopicApi,
  reorderFeedPinsApi,
  toggleCreatorPostBookmarkApi,
  toggleCreatorPostLikeApi,
  toggleCreatorPostReplyLikeApi,
  toggleDiscussionLikeApi,
  unpinFeedTopicApi,
  updateArticleHighlightApi,
  updateCreatorPostApi,
} from "./api";
import {
  articleHighlightsQuery,
  blockedUsersQuery,
  creatorKeys,
  mutedUsersQuery,
  creatorPostDetailQuery,
  discussionDetailQuery,
  editableArticleQuery,
  feedPreferencesQuery,
  feedTopicsQuery,
  homeFeedInfiniteQuery,
  homeFeedQuery,
  homeRecommendationsQuery,
  myBookmarkedPostsQuery,
  myCreatorPostsQuery,
  studioAnalyticsQuery,
  studioCreatorPostsQuery,
  type HomeFeedInfiniteParams,
} from "./queries";

export function useHomeFeed(query: Partial<HomeFeedQuery> = {}) {
  return useQuery(homeFeedQuery(query));
}

export function useInfiniteHomeFeed(
  params: number | HomeFeedInfiniteParams = 12,
) {
  return useInfiniteQuery(homeFeedInfiniteQuery(params));
}

export function useFeedPreferences(enabled = true) {
  return useQuery({
    ...feedPreferencesQuery(),
    enabled,
  });
}

export function useFeedTopics(q = "", enabled = true) {
  return useQuery({
    ...feedTopicsQuery(q),
    enabled,
  });
}

export function usePinFeedTopic() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PinFeedTopicInput) => pinFeedTopicApi(input),
    onSuccess: (pin) => {
      queryClient.setQueryData<FeedPreferencesDto>(
        creatorKeys.feedPreferences(),
        (prev) => {
          if (!prev) return { pinnedTimelines: [pin], rules: [] };
          const exists = prev.pinnedTimelines.some(
            (p) => p.topicSlug === pin.topicSlug,
          );
          return exists
            ? prev
            : { ...prev, pinnedTimelines: [...prev.pinnedTimelines, pin] };
        },
      );
      void queryClient.invalidateQueries({
        queryKey: creatorKeys.feedPreferences(),
      });
      void queryClient.invalidateQueries({ queryKey: creatorKeys.feeds() });
    },
  });
}

export function useUnpinFeedTopic() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (topicSlug: string) => unpinFeedTopicApi(topicSlug),
    onMutate: async (topicSlug) => {
      await queryClient.cancelQueries({
        queryKey: creatorKeys.feedPreferences(),
      });
      const previous = queryClient.getQueryData<FeedPreferencesDto>(
        creatorKeys.feedPreferences(),
      );
      if (previous) {
        queryClient.setQueryData<FeedPreferencesDto>(
          creatorKeys.feedPreferences(),
          {
            ...previous,
            pinnedTimelines: previous.pinnedTimelines.filter(
              (p) => p.topicSlug !== topicSlug,
            ),
          },
        );
      }
      return { previous };
    },
    onError: (_err, _slug, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(creatorKeys.feedPreferences(), ctx.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: creatorKeys.feedPreferences(),
      });
      void queryClient.invalidateQueries({ queryKey: creatorKeys.feeds() });
    },
  });
}

export function useReorderFeedPins() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ReorderFeedPinsInput) => reorderFeedPinsApi(input),
    onMutate: async (input) => {
      await queryClient.cancelQueries({
        queryKey: creatorKeys.feedPreferences(),
      });
      const previous = queryClient.getQueryData<FeedPreferencesDto>(
        creatorKeys.feedPreferences(),
      );
      if (previous) {
        const bySlug = new Map(
          previous.pinnedTimelines.map((p) => [p.topicSlug, p]),
        );
        const reordered = input.slugs
          .map((slug, idx) => {
            const item = bySlug.get(slug);
            return item ? { ...item, position: idx } : null;
          })
          .filter((item): item is NonNullable<typeof item> => item !== null);
        if (reordered.length > 0) {
          queryClient.setQueryData<FeedPreferencesDto>(
            creatorKeys.feedPreferences(),
            { ...previous, pinnedTimelines: reordered },
          );
        }
      }
      return { previous };
    },
    onError: (_err, _input, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(creatorKeys.feedPreferences(), ctx.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: creatorKeys.feedPreferences(),
      });
    },
  });
}

export function useCreateFeedRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateFeedRuleInput) => createFeedRuleApi(input),
    onSuccess: (rule) => {
      queryClient.setQueryData<FeedPreferencesDto>(
        creatorKeys.feedPreferences(),
        (prev) =>
          prev
            ? { ...prev, rules: [rule, ...prev.rules] }
            : { pinnedTimelines: [], rules: [rule] },
      );
      void queryClient.invalidateQueries({
        queryKey: creatorKeys.feedPreferences(),
      });
      void queryClient.invalidateQueries({ queryKey: creatorKeys.feeds() });
    },
  });
}

export function useDeleteFeedRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteFeedRuleApi(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({
        queryKey: creatorKeys.feedPreferences(),
      });
      const previous = queryClient.getQueryData<FeedPreferencesDto>(
        creatorKeys.feedPreferences(),
      );
      if (previous) {
        queryClient.setQueryData<FeedPreferencesDto>(
          creatorKeys.feedPreferences(),
          {
            ...previous,
            rules: previous.rules.filter((r) => r.id !== id),
          },
        );
      }
      return { previous };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(creatorKeys.feedPreferences(), ctx.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: creatorKeys.feedPreferences(),
      });
      void queryClient.invalidateQueries({ queryKey: creatorKeys.feeds() });
    },
  });
}

export function useHomeRecommendations() {
  return useQuery(homeRecommendationsQuery());
}

export function useMyCreatorPosts(
  query: Partial<ListMyCreatorPostsQuery> = {},
  enabled = true,
) {
  return useQuery({
    ...myCreatorPostsQuery(query),
    enabled,
  });
}

export function useStudioCreatorPosts(
  query: Partial<ListStudioPostsQuery> = {},
  enabled = true,
) {
  return useQuery({
    ...studioCreatorPostsQuery(query),
    enabled,
  });
}

export function useEditableArticle(id: string, enabled = true) {
  return useQuery({
    ...editableArticleQuery(id),
    enabled: enabled && Boolean(id),
  });
}

export function useMyBookmarkedPosts(
  query: Partial<ListMyBookmarksQuery> = {},
  enabled = true,
) {
  return useQuery({
    ...myBookmarkedPostsQuery(query),
    enabled,
  });
}

export function useAutosaveArticle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: UpdateCreatorPostInput;
    }) => updateCreatorPostApi(id, input),
    onSuccess: (updated) => {
      // Update only the editable article cache so typing never triggers feed/studio refetch storms.
      queryClient.setQueryData<CreatorPostDto>(
        creatorKeys.editableArticle(updated.id),
        updated,
      );
    },
  });
}

export function useToggleCreatorPostBookmark(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => toggleCreatorPostBookmarkApi(postId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: [...creatorKeys.all, "bookmarks"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...creatorKeys.all, "discussion", "article", postId],
      });
      void queryClient.invalidateQueries({
        queryKey: [...creatorKeys.all, "post-detail", postId],
      });
      void queryClient.invalidateQueries({ queryKey: creatorKeys.feeds() });
      void queryClient.invalidateQueries({ queryKey: socialKeys.all });
    },
  });
}

export function useStudioAnalytics(
  query: Partial<StudioAnalyticsQuery>,
  enabled = true,
) {
  return useQuery({
    ...studioAnalyticsQuery(query),
    enabled,
  });
}

export function useCreateCreatorPost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCreatorPostInput) => createCreatorPostApi(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: creatorKeys.all });
    },
  });
}

export function useUpdateCreatorPost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: UpdateCreatorPostInput;
    }) => updateCreatorPostApi(id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: creatorKeys.all });
    },
  });
}

export function useDeleteCreatorPost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteCreatorPostApi(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: creatorKeys.all });
    },
  });
}

export function useCreatorPostDetail(id: string, replyId?: string | null) {
  return useQuery(creatorPostDetailQuery(id, replyId));
}

export function useToggleCreatorPostLike(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => toggleCreatorPostLikeApi(postId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: [...creatorKeys.all, "post-detail", postId],
      });
      void queryClient.invalidateQueries({ queryKey: creatorKeys.feeds() });
    },
  });
}

export function useCreateCreatorPostReply(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCreatorPostReplyInput) =>
      createCreatorPostReplyApi(postId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: [...creatorKeys.all, "post-detail", postId],
      });
      void queryClient.invalidateQueries({ queryKey: creatorKeys.feeds() });
    },
  });
}

export function useToggleCreatorPostReplyLike(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (replyId: string) => toggleCreatorPostReplyLikeApi(replyId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: [...creatorKeys.all, "post-detail", postId],
      });
    },
  });
}

export function useDeleteCreatorPostReply(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (replyId: string) => deleteCreatorPostReplyApi(replyId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: [...creatorKeys.all, "post-detail", postId],
      });
      void queryClient.invalidateQueries({ queryKey: creatorKeys.feeds() });
    },
  });
}

export function useBlockedUsers(enabled = true) {
  return useQuery({
    ...blockedUsersQuery(),
    enabled,
  });
}

export function useBlockUserAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => blockUserAccountApi(userId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: creatorKeys.all });
      void queryClient.invalidateQueries({ queryKey: socialKeys.all });
      void queryClient.invalidateQueries({ queryKey: booksKeys.all });
    },
  });
}

export function useUnblockUserAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => unblockUserAccountApi(userId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: creatorKeys.all });
      void queryClient.invalidateQueries({ queryKey: socialKeys.all });
      void queryClient.invalidateQueries({ queryKey: booksKeys.all });
    },
  });
}

export function useCreateCreatorReport() {
  return useMutation({
    mutationFn: (input: CreateCreatorReportInput) =>
      createCreatorReportApi(input),
  });
}

export function useMutedUsers(enabled = true) {
  return useQuery({
    ...mutedUsersQuery(),
    enabled,
  });
}

export function useMuteUserAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => muteUserAccountApi(userId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: creatorKeys.all });
    },
  });
}

export function useUnmuteUserAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => unmuteUserAccountApi(userId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: creatorKeys.all });
    },
  });
}

export function useCreateUserReport() {
  return useMutation({
    mutationFn: ({
      userId,
      input,
    }: {
      userId: string;
      input: CreateUserReportInput;
    }) => createUserReportApi(userId, input),
  });
}

export function useDiscussionDetail(
  targetType: DiscussionTargetType,
  id: string,
  replyId?: string | null,
  replyLimit = 20,
) {
  return useQuery(discussionDetailQuery(targetType, id, replyId, replyLimit));
}

export function useToggleDiscussionLike(
  targetType: DiscussionTargetType,
  id: string,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => toggleDiscussionLikeApi(targetType, id),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: [...creatorKeys.all, "discussion", targetType, id],
      });
      void queryClient.invalidateQueries({ queryKey: creatorKeys.feeds() });
    },
  });
}

export function useCreateDiscussionReply(
  targetType: DiscussionTargetType,
  id: string,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCreatorPostReplyInput) =>
      createDiscussionReplyApi(targetType, id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: [...creatorKeys.all, "discussion", targetType, id],
      });
      void queryClient.invalidateQueries({ queryKey: creatorKeys.feeds() });
    },
  });
}

export function useToggleDiscussionReplyLike(
  targetType: DiscussionTargetType,
  id: string,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (replyId: string) => toggleCreatorPostReplyLikeApi(replyId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: [...creatorKeys.all, "discussion", targetType, id],
      });
    },
  });
}

export function useDeleteDiscussionReply(
  targetType: DiscussionTargetType,
  id: string,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (replyId: string) => deleteCreatorPostReplyApi(replyId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: [...creatorKeys.all, "discussion", targetType, id],
      });
      void queryClient.invalidateQueries({ queryKey: creatorKeys.feeds() });
    },
  });
}

export function useDeleteDiscussionTarget() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      targetType,
      id,
    }: {
      targetType: DiscussionTargetType;
      id: string;
    }) => deleteDiscussionTargetApi(targetType, id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: creatorKeys.all });
    },
  });
}

export function useArticleHighlights(postId: string, enabled = true) {
  return useQuery({
    ...articleHighlightsQuery(postId),
    enabled: Boolean(postId) && enabled,
  });
}

export function useCreateArticleHighlight(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateArticleHighlightInput) =>
      createArticleHighlightApi(postId, input),
    onSuccess: (created) => {
      queryClient.setQueryData<ArticleHighlightDto[]>(
        creatorKeys.articleHighlights(postId),
        (prev) =>
          prev
            ? [created, ...prev.filter((item) => item.id !== created.id)]
            : [created],
      );
      void queryClient.invalidateQueries({
        queryKey: creatorKeys.articleHighlights(postId),
      });
    },
  });
}

export function useUpdateArticleHighlight(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      highlightId,
      input,
    }: {
      highlightId: string;
      input: UpdateArticleHighlightInput;
    }) => updateArticleHighlightApi(highlightId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: creatorKeys.articleHighlights(postId),
      });
    },
  });
}

export function useDeleteArticleHighlight(postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (highlightId: string) => deleteArticleHighlightApi(highlightId),
    onSuccess: (_, highlightId) => {
      queryClient.setQueryData<ArticleHighlightDto[]>(
        creatorKeys.articleHighlights(postId),
        (prev) => prev?.filter((item) => item.id !== highlightId),
      );
      void queryClient.invalidateQueries({
        queryKey: creatorKeys.articleHighlights(postId),
      });
    },
  });
}
