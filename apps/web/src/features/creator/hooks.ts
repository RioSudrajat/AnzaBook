import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type {
  DiscussionTargetType,
  FeedPreferencesDto,
} from "@starter/shared/types";
import type {
  CreateCreatorPostInput,
  CreateCreatorPostReplyInput,
  CreateCreatorReportInput,
  CreateFeedRuleInput,
  HomeFeedQuery,
  ListMyCreatorPostsQuery,
  PinFeedTopicInput,
  ReorderFeedPinsInput,
  StudioAnalyticsQuery,
  UpdateCreatorPostInput,
} from "@starter/shared/validators/creator";
import { booksKeys } from "@/features/books/queries";
import { socialKeys } from "@/features/social/queries";
import {
  blockUserAccountApi,
  unblockUserAccountApi,
  createCreatorPostApi,
  createCreatorPostReplyApi,
  createCreatorReportApi,
  createDiscussionReplyApi,
  createFeedRuleApi,
  deleteCreatorPostApi,
  deleteCreatorPostReplyApi,
  deleteDiscussionTargetApi,
  deleteFeedRuleApi,
  pinFeedTopicApi,
  reorderFeedPinsApi,
  toggleCreatorPostLikeApi,
  toggleCreatorPostReplyLikeApi,
  toggleDiscussionLikeApi,
  unpinFeedTopicApi,
  updateCreatorPostApi,
} from "./api";
import {
  blockedUsersQuery,
  creatorKeys,
  creatorPostDetailQuery,
  discussionDetailQuery,
  feedPreferencesQuery,
  feedTopicsQuery,
  homeFeedInfiniteQuery,
  homeFeedQuery,
  homeRecommendationsQuery,
  myCreatorPostsQuery,
  studioAnalyticsQuery,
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
