import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { DiscussionTargetType } from "@starter/shared/types";
import type {
  CreateCreatorPostInput,
  CreateCreatorPostReplyInput,
  CreateCreatorReportInput,
  HomeFeedQuery,
  ListMyCreatorPostsQuery,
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
  deleteCreatorPostApi,
  deleteCreatorPostReplyApi,
  deleteDiscussionTargetApi,
  toggleCreatorPostLikeApi,
  toggleCreatorPostReplyLikeApi,
  toggleDiscussionLikeApi,
  updateCreatorPostApi,
} from "./api";
import {
  blockedUsersQuery,
  creatorKeys,
  creatorPostDetailQuery,
  discussionDetailQuery,
  homeFeedInfiniteQuery,
  homeFeedQuery,
  homeRecommendationsQuery,
  myCreatorPostsQuery,
  studioAnalyticsQuery,
} from "./queries";

export function useHomeFeed(query: Partial<HomeFeedQuery> = {}) {
  return useQuery(homeFeedQuery(query));
}

export function useInfiniteHomeFeed(limit = 12) {
  return useInfiniteQuery(homeFeedInfiniteQuery(limit));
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
