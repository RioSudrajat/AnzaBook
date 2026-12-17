import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import type {
  CreatorPostDetailDto,
  CreatorPostDto,
  CreatorPostReplyDto,
  DiscussionDetailDto,
  DiscussionTargetType,
  ExplorePostItemDto,
  HomeFeedItemDto,
  HomeFeedMode,
  HomeFeedResponseDto,
  HomeRecommendationItemDto,
  HomeRecommendationsDto,
  StudioAnalyticsDailyPointDto,
  StudioAnalyticsSummaryDto,
} from "@starter/shared/types";
import {
  NOTE_MAX_LENGTH,
  type CreateCreatorPostInput,
  type CreateCreatorPostReplyInput,
  type CreateCreatorReportInput,
  type HomeFeedQuery,
  type ListMyCreatorPostsQuery,
  type StudioAnalyticsQuery,
  type UpdateCreatorPostInput,
} from "@starter/shared/validators/creator";
import { db } from "../db";
import { incrementAnalyticsRollup } from "./analytics-rollup.service";
import {
  adminAuditLogs,
  analyticsDailyRollups,
  bookHighlights,
  bookPurchases,
  books,
  communityCalendarFollowers,
  communityCalendarMembers,
  communityCalendars,
  communityEvents,
  creatorContentReports,
  creatorPostLikes,
  creatorPostReplies,
  creatorPostReplyLikes,
  creatorPosts,
  eventRsvps,
  publisherApprovedWriters,
  publisherFollowers,
  publisherMembers,
  publishers,
  readingSessions,
  user,
  userBlocks,
  userFollows,
  walletAccounts,
  walletLedgerEntries,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import {
  normalizeFeedTopicLabel,
  normalizeFeedTopicSlug,
} from "@starter/shared/feed-topics";
import {
  applyAuthorDiversityDamping,
  buildRuleMatchProfile,
  buildTopicMatchProfile,
  extractPublicFeedText,
  getActiveFeedSignalsForUser,
  getHomeFeedItemAuthorId,
  getHomeFeedItemBookId,
  matchesExtractedFeedText,
  scoreForYouFeedItem,
  type FeedBookMeta,
} from "./feed-preferences.service";
import {
  getBlockedUserIds,
  hydrateCreatorPosts,
  viewerHasPaidCreatorAccess,
} from "./creator-post-hydration";
import {
  getPublicSocialPost,
  listPublicFeedSocialPosts,
} from "./social.service";

export { getBlockedUserIds };

async function canUsePaidCreatorTier(userId: string): Promise<boolean> {
  const [account] = await db
    .select({ authorStatus: user.authorStatus })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  if (account?.authorStatus === "verified") return true;

  const [approvedWriter, pubMember] = await Promise.all([
    db
      .select({ id: publisherApprovedWriters.id })
      .from(publisherApprovedWriters)
      .where(
        and(
          eq(publisherApprovedWriters.userId, userId),
          eq(publisherApprovedWriters.status, "active"),
        ),
      )
      .limit(1),
    db
      .select({ id: publisherMembers.id })
      .from(publisherMembers)
      .where(eq(publisherMembers.userId, userId))
      .limit(1),
  ]);

  return Boolean(approvedWriter[0] || pubMember[0]);
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function createCreatorPost(
  userId: string,
  input: CreateCreatorPostInput,
): Promise<CreatorPostDto> {
  if (input.accessTier === "paid") {
    const allowed = await canUsePaidCreatorTier(userId);
    if (!allowed) {
      throw new HttpError(
        403,
        "FORBIDDEN_CREATOR_TIER",
        "Konten berbayar hanya tersedia untuk Penulis Resmi terverifikasi atau Penerbit Mitra.",
      );
    }
  }

  const resolvedMediaUrls =
    input.mediaUrls !== undefined
      ? input.mediaUrls.filter(Boolean)
      : input.coverUrl?.trim()
        ? [input.coverUrl.trim()]
        : [];
  const resolvedCoverUrl =
    input.coverUrl?.trim() || resolvedMediaUrls[0] || null;

  if (input.requestId) {
    const [existingByReq] = await db
      .select()
      .from(creatorPosts)
      .where(
        and(
          eq(creatorPosts.authorUserId, userId),
          eq(creatorPosts.requestId, input.requestId),
        ),
      )
      .limit(1);
    if (existingByReq) {
      const [dto] = await hydrateCreatorPosts([existingByReq]);
      return dto!;
    }
  }

  const now = new Date();
  const [inserted] = await db
    .insert(creatorPosts)
    .values({
      authorUserId: userId,
      requestId: input.requestId ?? null,
      postType: input.postType,
      status: input.status,
      accessTier: input.accessTier,
      title: input.title?.trim() || null,
      excerpt:
        input.excerpt?.trim() ||
        (input.postType === "article"
          ? input.bodyText.slice(0, 180).trim()
          : null),
      coverUrl: resolvedCoverUrl,
      mediaUrls: resolvedMediaUrls,
      bodyText: input.bodyText,
      bodyJson: input.bodyJson ?? null,
      topicTag: input.topicTag?.trim() || null,
      quoteText: input.quoteText?.trim() || null,
      quotedBookId: input.quotedBookId ?? null,
      spotId: input.spotId ?? null,
      hasSpoiler: Boolean(input.hasSpoiler),
      publishedAt: input.status === "published" ? now : null,
    })
    .onConflictDoNothing()
    .returning();

  if (!inserted && input.requestId) {
    const [existingByReq] = await db
      .select()
      .from(creatorPosts)
      .where(
        and(
          eq(creatorPosts.authorUserId, userId),
          eq(creatorPosts.requestId, input.requestId),
        ),
      )
      .limit(1);
    if (existingByReq) {
      const [dto] = await hydrateCreatorPosts([existingByReq]);
      return dto!;
    }
  }

  if (inserted && inserted.status === "published") {
    await incrementAnalyticsRollup(db, {
      entityType: "user",
      entityId: userId,
      viewsCount: 1,
    });
  }

  const [dto] = await hydrateCreatorPosts([inserted!]);
  return dto!;
}

export async function updateCreatorPost(
  userId: string,
  postId: string,
  input: UpdateCreatorPostInput,
): Promise<CreatorPostDto> {
  const [existing] = await db
    .select()
    .from(creatorPosts)
    .where(
      and(eq(creatorPosts.id, postId), eq(creatorPosts.authorUserId, userId)),
    )
    .limit(1);

  if (!existing) {
    throw new HttpError(
      404,
      "CREATOR_POST_NOT_FOUND",
      "Karya tidak ditemukan.",
    );
  }

  if (input.accessTier === "paid") {
    const allowed = await canUsePaidCreatorTier(userId);
    if (!allowed) {
      throw new HttpError(
        403,
        "FORBIDDEN_CREATOR_TIER",
        "Konten berbayar hanya tersedia untuk Penulis Resmi terverifikasi atau Penerbit Mitra.",
      );
    }
  }

  if (
    existing.postType === "note" &&
    input.bodyText !== undefined &&
    input.bodyText.trim().length > NOTE_MAX_LENGTH
  ) {
    throw new HttpError(
      422,
      "NOTE_TOO_LONG",
      `Catatan maksimal ${NOTE_MAX_LENGTH} karakter.`,
    );
  }

  const attemptingPublishOrEscapeModeration =
    input.status !== undefined &&
    (input.status === "published" ||
      (existing.status === "unpublished" && input.status !== "unpublished"));

  if (attemptingPublishOrEscapeModeration) {
    if (existing.moderatedAt) {
      throw new HttpError(
        403,
        "POST_MODERATED",
        "Postingan ini telah diturunkan oleh tim moderasi dan tidak dapat dipublikasikan ulang.",
      );
    }
    const [moderated] = await db
      .select({ id: adminAuditLogs.id })
      .from(adminAuditLogs)
      .where(
        and(
          eq(adminAuditLogs.targetType, "creator_post"),
          eq(adminAuditLogs.targetId, postId),
          eq(adminAuditLogs.action, "moderation.post.unpublish"),
        ),
      )
      .limit(1);
    if (moderated) {
      throw new HttpError(
        403,
        "POST_MODERATED",
        "Postingan ini telah diturunkan oleh tim moderasi dan tidak dapat dipublikasikan ulang.",
      );
    }
  }

  const patch: Partial<typeof creatorPosts.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (input.status !== undefined) {
    patch.status = input.status;
    if (input.status === "published" && !existing.publishedAt) {
      patch.publishedAt = new Date();
    }
  }
  if (input.accessTier !== undefined) patch.accessTier = input.accessTier;
  if (input.title !== undefined) patch.title = input.title?.trim() || null;
  if (input.excerpt !== undefined)
    patch.excerpt = input.excerpt?.trim() || null;
  if (input.mediaUrls !== undefined) {
    const cleaned = input.mediaUrls.filter(Boolean);
    patch.mediaUrls = cleaned;
    if (input.coverUrl === undefined) {
      patch.coverUrl = cleaned[0] ?? null;
    }
  }
  if (input.coverUrl !== undefined) {
    patch.coverUrl = input.coverUrl?.trim() || null;
  }
  if (input.bodyText !== undefined) patch.bodyText = input.bodyText;
  if (input.bodyJson !== undefined) patch.bodyJson = input.bodyJson;
  if (input.topicTag !== undefined) {
    patch.topicTag = input.topicTag?.trim() || null;
  }
  if (input.quoteText !== undefined) {
    patch.quoteText = input.quoteText?.trim() || null;
  }
  if (input.quotedBookId !== undefined) patch.quotedBookId = input.quotedBookId;
  if (input.spotId !== undefined) patch.spotId = input.spotId;
  if (input.hasSpoiler !== undefined) patch.hasSpoiler = input.hasSpoiler;

  const [updated] = await db
    .update(creatorPosts)
    .set(patch)
    .where(
      and(eq(creatorPosts.id, postId), eq(creatorPosts.authorUserId, userId)),
    )
    .returning();

  const [dto] = await hydrateCreatorPosts([updated]);
  return dto!;
}

export async function deleteCreatorPost(
  userId: string,
  postId: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    const deleted = await tx
      .delete(creatorPosts)
      .where(
        and(eq(creatorPosts.id, postId), eq(creatorPosts.authorUserId, userId)),
      )
      .returning({ id: creatorPosts.id, postType: creatorPosts.postType });

    if (deleted.length === 0) {
      throw new HttpError(
        404,
        "CREATOR_POST_NOT_FOUND",
        "Karya tidak ditemukan.",
      );
    }

    const postType = deleted[0]!.postType;
    await tx
      .delete(creatorPostLikes)
      .where(
        and(
          eq(creatorPostLikes.postId, postId),
          inArray(creatorPostLikes.targetType, [postType, "note", "article"]),
        ),
      );
    await tx
      .delete(creatorPostReplies)
      .where(
        and(
          eq(creatorPostReplies.postId, postId),
          inArray(creatorPostReplies.targetType, [postType, "note", "article"]),
        ),
      );
    await tx
      .delete(creatorContentReports)
      .where(
        and(
          eq(creatorContentReports.targetId, postId),
          eq(creatorContentReports.targetType, "post"),
        ),
      );
  });
}

export async function getDiscussionDetail(
  targetType: DiscussionTargetType,
  targetId: string,
  viewerUserId: string | null,
  focusedReplyId?: string | null,
  pagination?: { replyLimit?: number; replyOffset?: number },
): Promise<DiscussionDetailDto> {
  let creatorPost: CreatorPostDto | null = null;
  let socialPost: ExplorePostItemDto | null = null;
  let rootAuthorUserId: string;
  let baseLikeCount = 0;
  let baseCommentCount = 0;
  let repostCount = 0;

  const blockedUserIds = await getBlockedUserIds(viewerUserId);

  if (targetType === "note" || targetType === "article") {
    const [row] = await db
      .select()
      .from(creatorPosts)
      .where(eq(creatorPosts.id, targetId))
      .limit(1);
    if (
      !row ||
      row.postType !== targetType ||
      (row.status !== "published" && row.authorUserId !== viewerUserId) ||
      blockedUserIds.has(row.authorUserId)
    ) {
      throw new HttpError(
        404,
        "CREATOR_POST_NOT_FOUND",
        "Postingan tidak ditemukan.",
      );
    }
    const hasPaidAccess =
      row.accessTier === "paid" && row.authorUserId !== viewerUserId
        ? await viewerHasPaidCreatorAccess(viewerUserId)
        : false;
    const [hydrated] = await hydrateCreatorPosts([row], {
      viewerUserId,
      viewerHasPaidAccess: hasPaidAccess,
    });
    creatorPost = hydrated!;
    rootAuthorUserId = row.authorUserId;
    baseLikeCount = row.likeCount;
    baseCommentCount = row.commentCount;
    repostCount = row.repostCount;
  } else {
    socialPost = await getPublicSocialPost(targetType, targetId);
    if (blockedUserIds.has(socialPost.author.id)) {
      throw new HttpError(
        404,
        "CREATOR_POST_NOT_FOUND",
        "Postingan tidak ditemukan.",
      );
    }
    rootAuthorUserId = socialPost.author.id;
  }

  const [likeCountRows, likeCheck, replyRows] = await Promise.all([
    targetType === "quote" || targetType === "session"
      ? db
          .select({ count: sql<number>`count(*)::int` })
          .from(creatorPostLikes)
          .where(
            and(
              eq(creatorPostLikes.targetType, targetType),
              eq(creatorPostLikes.postId, targetId),
            ),
          )
      : Promise.resolve([]),
    viewerUserId
      ? db
          .select({ id: creatorPostLikes.id })
          .from(creatorPostLikes)
          .where(
            and(
              eq(creatorPostLikes.targetType, targetType),
              eq(creatorPostLikes.postId, targetId),
              eq(creatorPostLikes.userId, viewerUserId),
            ),
          )
          .limit(1)
      : Promise.resolve([]),
    db
      .select()
      .from(creatorPostReplies)
      .where(
        and(
          eq(creatorPostReplies.targetType, targetType),
          eq(creatorPostReplies.postId, targetId),
        ),
      )
      .orderBy(asc(creatorPostReplies.createdAt)),
  ]);

  const visibleReplyRows = replyRows.filter(
    (r) => !blockedUserIds.has(r.authorUserId),
  );

  const focusedReplyRow = focusedReplyId
    ? visibleReplyRows.find((r) => r.id === focusedReplyId)
    : undefined;
  const sidebarAuthorId = focusedReplyRow?.authorUserId ?? rootAuthorUserId;

  const replyAuthorIds = [
    ...new Set(visibleReplyRows.map((r) => r.authorUserId)),
  ];
  const replyIds = visibleReplyRows.map((r) => r.id);

  const [authorRow, followersRow, followCheck, replyAuthors, myReplyLikes] =
    await Promise.all([
      db
        .select({
          id: user.id,
          name: user.name,
          username: user.username,
          image: user.image,
          bio: user.bio,
          authorStatus: user.authorStatus,
        })
        .from(user)
        .where(eq(user.id, sidebarAuthorId))
        .limit(1),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(userFollows)
        .where(eq(userFollows.followingUserId, sidebarAuthorId)),
      viewerUserId
        ? db
            .select({ id: userFollows.id })
            .from(userFollows)
            .where(
              and(
                eq(userFollows.followerUserId, viewerUserId),
                eq(userFollows.followingUserId, sidebarAuthorId),
              ),
            )
            .limit(1)
        : Promise.resolve([]),
      replyAuthorIds.length > 0
        ? db
            .select({
              id: user.id,
              name: user.name,
              username: user.username,
              image: user.image,
              authorStatus: user.authorStatus,
            })
            .from(user)
            .where(inArray(user.id, replyAuthorIds))
        : Promise.resolve([]),
      viewerUserId && replyIds.length > 0
        ? db
            .select({ replyId: creatorPostReplyLikes.replyId })
            .from(creatorPostReplyLikes)
            .where(
              and(
                eq(creatorPostReplyLikes.userId, viewerUserId),
                inArray(creatorPostReplyLikes.replyId, replyIds),
              ),
            )
        : Promise.resolve([]),
    ]);

  const replyAuthorMap = new Map(replyAuthors.map((a) => [a.id, a]));
  const likedReplyIds = new Set(myReplyLikes.map((l) => l.replyId));

  const replyDtoMap = new Map<string, CreatorPostReplyDto>();
  const topLevelReplies: CreatorPostReplyDto[] = [];

  for (const r of visibleReplyRows) {
    const dto: CreatorPostReplyDto = {
      id: r.id,
      postId: r.postId,
      parentReplyId: r.parentReplyId ?? null,
      bodyText: r.bodyText,
      likeCount: r.likeCount,
      likedByMe: likedReplyIds.has(r.id),
      createdAt: r.createdAt.toISOString(),
      author: replyAuthorMap.get(r.authorUserId) ?? {
        id: r.authorUserId,
        name: "Pembaca AnzaBook",
        username: null,
        image: null,
        authorStatus: "none",
      },
      children: [],
    };
    replyDtoMap.set(dto.id, dto);
  }

  for (const dto of replyDtoMap.values()) {
    if (dto.parentReplyId && replyDtoMap.has(dto.parentReplyId)) {
      replyDtoMap.get(dto.parentReplyId)!.children.push(dto);
    } else {
      topLevelReplies.push(dto);
    }
  }

  const authorInfo = authorRow[0] ?? {
    id: sidebarAuthorId,
    name: "Pembaca AnzaBook",
    username: null,
    image: null,
    bio: null,
    authorStatus: "none" as const,
  };

  const likeCount =
    targetType === "quote" || targetType === "session"
      ? (likeCountRows[0]?.count ?? 0)
      : baseLikeCount;
  const commentCount =
    targetType === "quote" || targetType === "session"
      ? visibleReplyRows.length
      : baseCommentCount;

  const orderedTopLevel = topLevelReplies.reverse();
  const totalTopLevelReplies = orderedTopLevel.length;
  const replyLimit = Math.min(50, Math.max(1, pagination?.replyLimit ?? 20));
  const replyOffset = Math.max(0, pagination?.replyOffset ?? 0);
  const pagedReplies = orderedTopLevel.slice(
    replyOffset,
    replyOffset + replyLimit,
  );
  // If deep-linking to a specific reply whose root thread sits outside the slice, keep it accessible.
  if (focusedReplyId && !pagedReplies.some((r) => r.id === focusedReplyId)) {
    let cursorNode = replyDtoMap.get(focusedReplyId);
    while (
      cursorNode?.parentReplyId &&
      replyDtoMap.has(cursorNode.parentReplyId)
    ) {
      cursorNode = replyDtoMap.get(cursorNode.parentReplyId);
    }
    if (cursorNode && !pagedReplies.some((r) => r.id === cursorNode!.id)) {
      pagedReplies.unshift(cursorNode);
    }
  }
  const hasMoreReplies = replyOffset + replyLimit < totalTopLevelReplies;

  return {
    targetType,
    targetId,
    creatorPost,
    socialPost,
    likeCount,
    commentCount,
    repostCount,
    likedByMe: Boolean(likeCheck[0]),
    authorProfile: {
      ...authorInfo,
      followersCount: followersRow[0]?.count ?? 0,
      isFollowing: Boolean(followCheck[0]),
    },
    replies: pagedReplies,
    hasMoreReplies,
    totalTopLevelReplies,
  };
}

export async function setDiscussionLikeState(
  userId: string,
  targetType: DiscussionTargetType,
  targetId: string,
  desiredState: "like" | "unlike" | "toggle",
): Promise<{ liked: boolean; likeCount: number }> {
  const blockedUserIds = await getBlockedUserIds(userId);
  let targetAuthorId: string;
  if (targetType === "note" || targetType === "article") {
    const [post] = await db
      .select({
        id: creatorPosts.id,
        postType: creatorPosts.postType,
        status: creatorPosts.status,
        authorUserId: creatorPosts.authorUserId,
      })
      .from(creatorPosts)
      .where(eq(creatorPosts.id, targetId))
      .limit(1);
    if (!post || post.postType !== targetType || post.status !== "published") {
      throw new HttpError(
        404,
        "CREATOR_POST_NOT_FOUND",
        "Postingan tidak ditemukan.",
      );
    }
    targetAuthorId = post.authorUserId;
  } else {
    const socialPost = await getPublicSocialPost(targetType, targetId);
    targetAuthorId = socialPost.author.id;
  }
  if (blockedUserIds.has(targetAuthorId)) {
    throw new HttpError(
      403,
      "USER_BLOCKED",
      "Anda tidak dapat berinteraksi dengan postingan ini.",
    );
  }

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: creatorPostLikes.id })
      .from(creatorPostLikes)
      .where(
        and(
          eq(creatorPostLikes.targetType, targetType),
          eq(creatorPostLikes.postId, targetId),
          eq(creatorPostLikes.userId, userId),
        ),
      )
      .limit(1);

    const shouldUnlike =
      desiredState === "unlike" ||
      (desiredState === "toggle" && Boolean(existing));

    if (shouldUnlike) {
      const removed = await tx
        .delete(creatorPostLikes)
        .where(
          and(
            eq(creatorPostLikes.targetType, targetType),
            eq(creatorPostLikes.postId, targetId),
            eq(creatorPostLikes.userId, userId),
          ),
        )
        .returning({ id: creatorPostLikes.id });

      if (targetType === "note" || targetType === "article") {
        if (removed.length > 0) {
          const [updated] = await tx
            .update(creatorPosts)
            .set({
              likeCount: sql`GREATEST(${creatorPosts.likeCount} - ${removed.length}, 0)`,
            })
            .where(eq(creatorPosts.id, targetId))
            .returning({ likeCount: creatorPosts.likeCount });
          return { liked: false, likeCount: updated?.likeCount ?? 0 };
        }
        const [current] = await tx
          .select({ likeCount: creatorPosts.likeCount })
          .from(creatorPosts)
          .where(eq(creatorPosts.id, targetId))
          .limit(1);
        return { liked: false, likeCount: current?.likeCount ?? 0 };
      }

      const [countRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(creatorPostLikes)
        .where(
          and(
            eq(creatorPostLikes.targetType, targetType),
            eq(creatorPostLikes.postId, targetId),
          ),
        );
      return { liked: false, likeCount: countRow?.count ?? 0 };
    }

    const inserted = await tx
      .insert(creatorPostLikes)
      .values({ targetType, postId: targetId, userId })
      .onConflictDoNothing()
      .returning({ id: creatorPostLikes.id });

    if (targetType === "note" || targetType === "article") {
      if (inserted.length > 0) {
        const [updated] = await tx
          .update(creatorPosts)
          .set({
            likeCount: sql`${creatorPosts.likeCount} + ${inserted.length}`,
          })
          .where(eq(creatorPosts.id, targetId))
          .returning({ likeCount: creatorPosts.likeCount });
        return { liked: true, likeCount: updated?.likeCount ?? 1 };
      }
      const [current] = await tx
        .select({ likeCount: creatorPosts.likeCount })
        .from(creatorPosts)
        .where(eq(creatorPosts.id, targetId))
        .limit(1);
      return { liked: true, likeCount: current?.likeCount ?? 1 };
    }

    const [countRow] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(creatorPostLikes)
      .where(
        and(
          eq(creatorPostLikes.targetType, targetType),
          eq(creatorPostLikes.postId, targetId),
        ),
      );
    return { liked: true, likeCount: countRow?.count ?? 1 };
  });
}

export async function toggleDiscussionLike(
  userId: string,
  targetType: DiscussionTargetType,
  targetId: string,
): Promise<{ liked: boolean; likeCount: number }> {
  return setDiscussionLikeState(userId, targetType, targetId, "toggle");
}

export async function createDiscussionReply(
  userId: string,
  targetType: DiscussionTargetType,
  targetId: string,
  input: CreateCreatorPostReplyInput,
): Promise<CreatorPostReplyDto> {
  const blockedUserIds = await getBlockedUserIds(userId);
  let targetAuthorId: string;
  if (targetType === "note" || targetType === "article") {
    const [post] = await db
      .select({
        id: creatorPosts.id,
        postType: creatorPosts.postType,
        status: creatorPosts.status,
        authorUserId: creatorPosts.authorUserId,
      })
      .from(creatorPosts)
      .where(eq(creatorPosts.id, targetId))
      .limit(1);
    if (!post || post.postType !== targetType || post.status !== "published") {
      throw new HttpError(
        404,
        "CREATOR_POST_NOT_FOUND",
        "Postingan tidak ditemukan.",
      );
    }
    targetAuthorId = post.authorUserId;
  } else {
    const socialPost = await getPublicSocialPost(targetType, targetId);
    targetAuthorId = socialPost.author.id;
  }
  if (blockedUserIds.has(targetAuthorId)) {
    throw new HttpError(
      403,
      "USER_BLOCKED",
      "Anda tidak dapat berinteraksi dengan postingan ini.",
    );
  }

  let resolvedParentId: string | null = null;
  if (input.parentReplyId) {
    const [parent] = await db
      .select({ id: creatorPostReplies.id })
      .from(creatorPostReplies)
      .where(
        and(
          eq(creatorPostReplies.id, input.parentReplyId),
          eq(creatorPostReplies.targetType, targetType),
          eq(creatorPostReplies.postId, targetId),
        ),
      )
      .limit(1);
    if (!parent) {
      throw new HttpError(
        404,
        "REPLY_NOT_FOUND",
        "Balasan yang dituju tidak ditemukan.",
      );
    }
    resolvedParentId = parent.id;
  }

  const inserted = await db.transaction(async (tx) => {
    if (input.requestId) {
      const [existing] = await tx
        .select()
        .from(creatorPostReplies)
        .where(
          and(
            eq(creatorPostReplies.authorUserId, userId),
            eq(creatorPostReplies.requestId, input.requestId),
          ),
        )
        .limit(1);
      if (existing) return existing;
    }

    const [created] = await tx
      .insert(creatorPostReplies)
      .values({
        targetType,
        postId: targetId,
        parentReplyId: resolvedParentId,
        authorUserId: userId,
        requestId: input.requestId ?? null,
        bodyText: input.bodyText.trim(),
      })
      .onConflictDoNothing()
      .returning();

    if (!created && input.requestId) {
      const [existing] = await tx
        .select()
        .from(creatorPostReplies)
        .where(
          and(
            eq(creatorPostReplies.authorUserId, userId),
            eq(creatorPostReplies.requestId, input.requestId),
          ),
        )
        .limit(1);
      if (existing) return existing;
    }

    if (created && (targetType === "note" || targetType === "article")) {
      await tx
        .update(creatorPosts)
        .set({
          commentCount: sql`${creatorPosts.commentCount} + 1`,
        })
        .where(eq(creatorPosts.id, targetId));
    }

    return created!;
  });

  const [authorRow] = await db
    .select({
      id: user.id,
      name: user.name,
      username: user.username,
      image: user.image,
      authorStatus: user.authorStatus,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  return {
    id: inserted.id,
    postId: inserted.postId,
    parentReplyId: inserted.parentReplyId ?? null,
    bodyText: inserted.bodyText,
    likeCount: inserted.likeCount,
    likedByMe: false,
    createdAt: inserted.createdAt.toISOString(),
    author: authorRow ?? {
      id: userId,
      name: "Pembaca AnzaBook",
      username: null,
      image: null,
      authorStatus: "none",
    },
    children: [],
  };
}

export async function deleteDiscussionTarget(
  userId: string,
  targetType: DiscussionTargetType,
  targetId: string,
): Promise<void> {
  if (targetType === "note" || targetType === "article") {
    await deleteCreatorPost(userId, targetId);
    return;
  }
  if (targetType === "quote") {
    const updated = await db
      .update(bookHighlights)
      .set({ isPosted: false, postedAt: null })
      .where(
        and(eq(bookHighlights.id, targetId), eq(bookHighlights.userId, userId)),
      )
      .returning({ id: bookHighlights.id });
    if (updated.length === 0) {
      throw new HttpError(404, "POST_NOT_FOUND", "Kutipan tidak ditemukan.");
    }
    return;
  }
  const updated = await db
    .update(readingSessions)
    .set({ isPosted: false, postedAt: null })
    .where(
      and(eq(readingSessions.id, targetId), eq(readingSessions.userId, userId)),
    )
    .returning({ id: readingSessions.id });
  if (updated.length === 0) {
    throw new HttpError(404, "POST_NOT_FOUND", "Sesi baca tidak ditemukan.");
  }
}

export async function getCreatorPostDetail(
  postId: string,
  viewerUserId: string | null,
  focusedReplyId?: string | null,
): Promise<CreatorPostDetailDto> {
  const [row] = await db
    .select()
    .from(creatorPosts)
    .where(eq(creatorPosts.id, postId))
    .limit(1);

  const blockedUserIds = await getBlockedUserIds(viewerUserId);
  if (
    !row ||
    (row.status !== "published" && row.authorUserId !== viewerUserId) ||
    blockedUserIds.has(row.authorUserId)
  ) {
    throw new HttpError(
      404,
      "CREATOR_POST_NOT_FOUND",
      "Catatan tidak ditemukan.",
    );
  }

  const hasPaidAccess =
    row.accessTier === "paid" && row.authorUserId !== viewerUserId
      ? await viewerHasPaidCreatorAccess(viewerUserId)
      : false;
  const [postDto] = await hydrateCreatorPosts([row], {
    viewerUserId,
    viewerHasPaidAccess: hasPaidAccess,
  });

  const [likeCheck, replyRows] = await Promise.all([
    viewerUserId
      ? db
          .select({ id: creatorPostLikes.id })
          .from(creatorPostLikes)
          .where(
            and(
              eq(creatorPostLikes.postId, postId),
              eq(creatorPostLikes.userId, viewerUserId),
            ),
          )
          .limit(1)
      : Promise.resolve([]),
    db
      .select()
      .from(creatorPostReplies)
      .where(eq(creatorPostReplies.postId, postId))
      .orderBy(asc(creatorPostReplies.createdAt)),
  ]);

  const focusedReplyRow = focusedReplyId
    ? replyRows.find((r) => r.id === focusedReplyId)
    : undefined;
  const sidebarAuthorId = focusedReplyRow?.authorUserId ?? row.authorUserId;

  const [authorRow, followersRow, followCheck] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        username: user.username,
        image: user.image,
        bio: user.bio,
        authorStatus: user.authorStatus,
      })
      .from(user)
      .where(eq(user.id, sidebarAuthorId))
      .limit(1),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(userFollows)
      .where(eq(userFollows.followingUserId, sidebarAuthorId)),
    viewerUserId
      ? db
          .select({ id: userFollows.id })
          .from(userFollows)
          .where(
            and(
              eq(userFollows.followerUserId, viewerUserId),
              eq(userFollows.followingUserId, sidebarAuthorId),
            ),
          )
          .limit(1)
      : Promise.resolve([]),
  ]);

  const visibleReplyRows = replyRows.filter(
    (r) => !blockedUserIds.has(r.authorUserId),
  );

  const replyAuthorIds = [
    ...new Set(visibleReplyRows.map((r) => r.authorUserId)),
  ];
  const replyIds = visibleReplyRows.map((r) => r.id);
  const [replyAuthors, myReplyLikes] = await Promise.all([
    replyAuthorIds.length > 0
      ? db
          .select({
            id: user.id,
            name: user.name,
            username: user.username,
            image: user.image,
            authorStatus: user.authorStatus,
          })
          .from(user)
          .where(inArray(user.id, replyAuthorIds))
      : Promise.resolve([]),
    viewerUserId && replyIds.length > 0
      ? db
          .select({ replyId: creatorPostReplyLikes.replyId })
          .from(creatorPostReplyLikes)
          .where(
            and(
              eq(creatorPostReplyLikes.userId, viewerUserId),
              inArray(creatorPostReplyLikes.replyId, replyIds),
            ),
          )
      : Promise.resolve([]),
  ]);
  const replyAuthorMap = new Map(replyAuthors.map((a) => [a.id, a]));
  const likedReplyIds = new Set(myReplyLikes.map((l) => l.replyId));

  const replyDtoMap = new Map<string, CreatorPostReplyDto>();
  const topLevelReplies: CreatorPostReplyDto[] = [];

  for (const r of visibleReplyRows) {
    const dto: CreatorPostReplyDto = {
      id: r.id,
      postId: r.postId,
      parentReplyId: r.parentReplyId ?? null,
      bodyText: r.bodyText,
      likeCount: r.likeCount,
      likedByMe: likedReplyIds.has(r.id),
      createdAt: r.createdAt.toISOString(),
      author: replyAuthorMap.get(r.authorUserId) ?? {
        id: r.authorUserId,
        name: "Pembaca AnzaBook",
        username: null,
        image: null,
        authorStatus: "none",
      },
      children: [],
    };
    replyDtoMap.set(dto.id, dto);
  }

  for (const dto of replyDtoMap.values()) {
    if (dto.parentReplyId && replyDtoMap.has(dto.parentReplyId)) {
      replyDtoMap.get(dto.parentReplyId)!.children.push(dto);
    } else {
      topLevelReplies.push(dto);
    }
  }

  const authorInfo = authorRow[0] ?? {
    id: row.authorUserId,
    name: "Pembaca AnzaBook",
    username: null,
    image: null,
    bio: null,
    authorStatus: "none" as const,
  };

  return {
    post: postDto!,
    likedByMe: Boolean(likeCheck[0]),
    authorProfile: {
      ...authorInfo,
      followersCount: followersRow[0]?.count ?? 0,
      isFollowing: Boolean(followCheck[0]),
    },
    replies: topLevelReplies.reverse(),
  };
}

export async function toggleCreatorPostLike(
  userId: string,
  postId: string,
): Promise<{ liked: boolean; likeCount: number }> {
  const [post] = await db
    .select({ id: creatorPosts.id, postType: creatorPosts.postType })
    .from(creatorPosts)
    .where(eq(creatorPosts.id, postId))
    .limit(1);
  if (!post) {
    throw new HttpError(
      404,
      "CREATOR_POST_NOT_FOUND",
      "Catatan tidak ditemukan.",
    );
  }
  return toggleDiscussionLike(userId, post.postType, postId);
}

export async function createCreatorPostReply(
  userId: string,
  postId: string,
  input: CreateCreatorPostReplyInput,
): Promise<CreatorPostReplyDto> {
  const [post] = await db
    .select({ id: creatorPosts.id, postType: creatorPosts.postType })
    .from(creatorPosts)
    .where(eq(creatorPosts.id, postId))
    .limit(1);
  if (!post) {
    throw new HttpError(
      404,
      "CREATOR_POST_NOT_FOUND",
      "Catatan tidak ditemukan.",
    );
  }
  return createDiscussionReply(userId, post.postType, postId, input);
}

export async function toggleCreatorPostReplyLike(
  userId: string,
  replyId: string,
): Promise<{ liked: boolean; likeCount: number }> {
  const [reply] = await db
    .select({ id: creatorPostReplies.id })
    .from(creatorPostReplies)
    .where(eq(creatorPostReplies.id, replyId))
    .limit(1);

  if (!reply) {
    throw new HttpError(404, "REPLY_NOT_FOUND", "Balasan tidak ditemukan.");
  }

  return db.transaction(async (tx) => {
    const removed = await tx
      .delete(creatorPostReplyLikes)
      .where(
        and(
          eq(creatorPostReplyLikes.replyId, replyId),
          eq(creatorPostReplyLikes.userId, userId),
        ),
      )
      .returning({ id: creatorPostReplyLikes.id });

    if (removed.length > 0) {
      const [updated] = await tx
        .update(creatorPostReplies)
        .set({
          likeCount: sql`GREATEST(${creatorPostReplies.likeCount} - ${removed.length}, 0)`,
        })
        .where(eq(creatorPostReplies.id, replyId))
        .returning({ likeCount: creatorPostReplies.likeCount });
      return { liked: false, likeCount: updated?.likeCount ?? 0 };
    }

    const inserted = await tx
      .insert(creatorPostReplyLikes)
      .values({ replyId, userId })
      .onConflictDoNothing()
      .returning({ id: creatorPostReplyLikes.id });

    if (inserted.length > 0) {
      const [updated] = await tx
        .update(creatorPostReplies)
        .set({
          likeCount: sql`${creatorPostReplies.likeCount} + ${inserted.length}`,
        })
        .where(eq(creatorPostReplies.id, replyId))
        .returning({ likeCount: creatorPostReplies.likeCount });
      return { liked: true, likeCount: updated?.likeCount ?? 1 };
    }

    const [current] = await tx
      .select({ likeCount: creatorPostReplies.likeCount })
      .from(creatorPostReplies)
      .where(eq(creatorPostReplies.id, replyId))
      .limit(1);
    return { liked: true, likeCount: current?.likeCount ?? 1 };
  });
}

export async function deleteCreatorPostReply(
  userId: string,
  replyId: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [target] = await tx
      .select({
        id: creatorPostReplies.id,
        targetType: creatorPostReplies.targetType,
        postId: creatorPostReplies.postId,
        authorUserId: creatorPostReplies.authorUserId,
      })
      .from(creatorPostReplies)
      .where(eq(creatorPostReplies.id, replyId))
      .limit(1);

    if (!target || target.authorUserId !== userId) {
      throw new HttpError(404, "REPLY_NOT_FOUND", "Balasan tidak ditemukan.");
    }

    const allPostReplies = await tx
      .select({
        id: creatorPostReplies.id,
        parentReplyId: creatorPostReplies.parentReplyId,
      })
      .from(creatorPostReplies)
      .where(
        and(
          eq(creatorPostReplies.targetType, target.targetType),
          eq(creatorPostReplies.postId, target.postId),
        ),
      );

    const toDelete = new Set<string>([target.id]);
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const row of allPostReplies) {
        if (
          row.parentReplyId &&
          toDelete.has(row.parentReplyId) &&
          !toDelete.has(row.id)
        ) {
          toDelete.add(row.id);
          expanded = true;
        }
      }
    }

    const ids = [...toDelete];
    const deleted = await tx
      .delete(creatorPostReplies)
      .where(inArray(creatorPostReplies.id, ids))
      .returning({ id: creatorPostReplies.id });

    await tx
      .delete(creatorContentReports)
      .where(
        and(
          eq(creatorContentReports.targetType, "reply"),
          inArray(creatorContentReports.targetId, ids),
        ),
      );

    if (
      deleted.length > 0 &&
      (target.targetType === "note" || target.targetType === "article")
    ) {
      await tx
        .update(creatorPosts)
        .set({
          commentCount: sql`GREATEST(${creatorPosts.commentCount} - ${deleted.length}, 0)`,
        })
        .where(eq(creatorPosts.id, target.postId));
    }
  });
}

export async function listBlockedUsers(blockerUserId: string): Promise<
  Array<{
    userId: string;
    name: string;
    username: string | null;
    image: string | null;
    blockedAt: string;
  }>
> {
  const rows = await db
    .select({
      userId: user.id,
      name: user.name,
      username: user.username,
      image: user.image,
      blockedAt: userBlocks.createdAt,
    })
    .from(userBlocks)
    .innerJoin(user, eq(user.id, userBlocks.blockedUserId))
    .where(eq(userBlocks.blockerUserId, blockerUserId))
    .orderBy(desc(userBlocks.createdAt));

  return rows.map((row) => ({
    userId: row.userId,
    name: row.name,
    username: row.username ?? null,
    image: row.image ?? null,
    blockedAt: row.blockedAt.toISOString(),
  }));
}

export async function unblockUserAccount(
  blockerUserId: string,
  blockedUserId: string,
): Promise<{ unblocked: boolean }> {
  await db
    .delete(userBlocks)
    .where(
      and(
        eq(userBlocks.blockerUserId, blockerUserId),
        eq(userBlocks.blockedUserId, blockedUserId),
      ),
    );
  return { unblocked: true };
}

export async function blockUserAccount(
  blockerUserId: string,
  blockedUserId: string,
): Promise<{ blocked: boolean }> {
  if (blockerUserId === blockedUserId) {
    throw new HttpError(
      400,
      "CANNOT_BLOCK_SELF",
      "Tidak dapat memblokir akun sendiri.",
    );
  }
  await db.transaction(async (tx) => {
    await tx
      .insert(userBlocks)
      .values({ blockerUserId, blockedUserId })
      .onConflictDoNothing();

    // Remove any existing follow relationship in both directions atomically.
    await tx
      .delete(userFollows)
      .where(
        or(
          and(
            eq(userFollows.followerUserId, blockerUserId),
            eq(userFollows.followingUserId, blockedUserId),
          ),
          and(
            eq(userFollows.followerUserId, blockedUserId),
            eq(userFollows.followingUserId, blockerUserId),
          ),
        ),
      );
  });
  return { blocked: true };
}

export async function createCreatorContentReport(
  reporterUserId: string,
  input: CreateCreatorReportInput,
): Promise<{ id: string }> {
  const [created] = await db
    .insert(creatorContentReports)
    .values({
      reporterUserId,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      details: input.details?.trim() || null,
    })
    .onConflictDoNothing()
    .returning({ id: creatorContentReports.id });

  if (created) {
    return { id: created.id };
  }

  const [existing] = await db
    .select({ id: creatorContentReports.id })
    .from(creatorContentReports)
    .where(
      and(
        eq(creatorContentReports.reporterUserId, reporterUserId),
        eq(creatorContentReports.targetType, input.targetType),
        eq(creatorContentReports.targetId, input.targetId),
      ),
    )
    .limit(1);
  return { id: existing!.id };
}

export async function listMyCreatorPosts(
  userId: string,
  query: ListMyCreatorPostsQuery,
): Promise<CreatorPostDto[]> {
  const conditions = [eq(creatorPosts.authorUserId, userId)];
  if (query.status !== "all") {
    conditions.push(eq(creatorPosts.status, query.status));
  }
  if (query.postType !== "all") {
    conditions.push(eq(creatorPosts.postType, query.postType));
  }

  const rows = await db
    .select()
    .from(creatorPosts)
    .where(and(...conditions))
    .orderBy(desc(creatorPosts.updatedAt))
    .limit(query.limit)
    .offset(query.offset);

  return hydrateCreatorPosts(rows);
}

function decodeFeedCursor(raw?: string): { ts: Date; id: string } | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8"),
    ) as { ts?: unknown; id?: unknown };
    if (typeof parsed.ts !== "string" || typeof parsed.id !== "string") {
      return null;
    }
    const ts = new Date(parsed.ts);
    if (Number.isNaN(ts.getTime())) return null;
    return { ts, id: parsed.id };
  } catch {
    return null;
  }
}

function encodeFeedCursor(tsIso: string, id: string): string {
  return Buffer.from(JSON.stringify({ ts: tsIso, id }), "utf8").toString(
    "base64url",
  );
}

function compareIdsDesc(a: string, b: string): number {
  if (b > a) return 1;
  if (b < a) return -1;
  return 0;
}

function decodeSnapshotCursor(
  raw: string | undefined,
  expectedKind: "fy" | "tp",
  expectedTopicSlug?: string,
): { offset: number; asOf: Date } | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8"),
    ) as { v?: unknown; offset?: unknown; asOf?: unknown; topic?: unknown };
    if (
      parsed.v !== expectedKind ||
      typeof parsed.offset !== "number" ||
      !Number.isInteger(parsed.offset) ||
      parsed.offset < 0 ||
      typeof parsed.asOf !== "string"
    ) {
      return null;
    }
    if (
      expectedKind === "tp" &&
      expectedTopicSlug &&
      parsed.topic !== expectedTopicSlug
    ) {
      return null;
    }
    const asOf = new Date(parsed.asOf);
    if (Number.isNaN(asOf.getTime())) return null;
    return { offset: parsed.offset, asOf };
  } catch {
    return null;
  }
}

function encodeSnapshotCursor(
  kind: "fy" | "tp",
  offset: number,
  asOfIso: string,
  topicSlug?: string,
): string {
  const payload =
    kind === "tp" && topicSlug
      ? { v: kind, offset, asOf: asOfIso, topic: topicSlug }
      : { v: kind, offset, asOf: asOfIso };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

const FOR_YOU_CREATOR_CANDIDATE_LIMIT = 200;
const FOR_YOU_SOCIAL_CANDIDATE_LIMIT = 100;
const TOPIC_CREATOR_CANDIDATE_LIMIT = 240;
const TOPIC_SOCIAL_CANDIDATE_LIMIT = 140;

async function hydrateFeedItemsWithStats(params: {
  creatorRows: (typeof creatorPosts.$inferSelect)[];
  socialPosts: ExplorePostItemDto[];
  viewerUserId: string | null;
  hasPaidAccess: boolean;
}): Promise<{
  items: HomeFeedItemDto[];
  bookMetaMap: Map<string, FeedBookMeta>;
}> {
  const { creatorRows, socialPosts, viewerUserId, hasPaidAccess } = params;
  const hydratedCreatorPosts = await hydrateCreatorPosts(creatorRows, {
    viewerUserId,
    viewerHasPaidAccess: hasPaidAccess,
  });

  const creatorNoteIds = hydratedCreatorPosts
    .filter((cp) => cp.postType === "note")
    .map((cp) => cp.id);
  const creatorArticleIds = hydratedCreatorPosts
    .filter((cp) => cp.postType === "article")
    .map((cp) => cp.id);

  const quoteIds = socialPosts
    .filter((p) => p.type === "quote")
    .map((p) => p.id);
  const sessionIds = socialPosts
    .filter((p) => p.type === "session")
    .map((p) => p.id);
  const socialPostIds = [...quoteIds, ...sessionIds];

  const referencedBookIds = [
    ...new Set([
      ...creatorRows
        .map((r) => r.quotedBookId)
        .filter((id): id is string => Boolean(id)),
      ...socialPosts
        .map((p) => p.book?.id)
        .filter((id): id is string => Boolean(id)),
    ]),
  ];

  // Always constrain by target_type so PostgreSQL uses (target_type, post_id) indexes cleanly.
  const [socialLikeCounts, socialReplyCounts, viewerLikes, bookMetaRows] =
    await Promise.all([
      socialPostIds.length > 0
        ? db
            .select({
              targetType: creatorPostLikes.targetType,
              postId: creatorPostLikes.postId,
              count: sql<number>`count(*)::int`,
            })
            .from(creatorPostLikes)
            .where(
              and(
                inArray(creatorPostLikes.targetType, ["quote", "session"]),
                inArray(creatorPostLikes.postId, socialPostIds),
              ),
            )
            .groupBy(creatorPostLikes.targetType, creatorPostLikes.postId)
        : Promise.resolve([]),
      socialPostIds.length > 0
        ? db
            .select({
              targetType: creatorPostReplies.targetType,
              postId: creatorPostReplies.postId,
              count: sql<number>`count(*)::int`,
            })
            .from(creatorPostReplies)
            .where(
              and(
                inArray(creatorPostReplies.targetType, ["quote", "session"]),
                inArray(creatorPostReplies.postId, socialPostIds),
              ),
            )
            .groupBy(creatorPostReplies.targetType, creatorPostReplies.postId)
        : Promise.resolve([]),
      viewerUserId &&
      (creatorNoteIds.length > 0 ||
        creatorArticleIds.length > 0 ||
        socialPostIds.length > 0)
        ? db
            .select({
              targetType: creatorPostLikes.targetType,
              postId: creatorPostLikes.postId,
            })
            .from(creatorPostLikes)
            .where(
              and(
                eq(creatorPostLikes.userId, viewerUserId),
                inArray(creatorPostLikes.targetType, [
                  "note",
                  "article",
                  "quote",
                  "session",
                ]),
                inArray(creatorPostLikes.postId, [
                  ...creatorNoteIds,
                  ...creatorArticleIds,
                  ...socialPostIds,
                ]),
              ),
            )
        : Promise.resolve([]),
      referencedBookIds.length > 0
        ? db
            .select({
              id: books.id,
              categories: books.categories,
              genres: books.genres,
              publisherId: books.publisherId,
            })
            .from(books)
            .where(inArray(books.id, referencedBookIds))
        : Promise.resolve([]),
    ]);

  const socialLikeMap = new Map(
    socialLikeCounts.map((r) => [`${r.targetType}:${r.postId}`, r.count]),
  );
  const socialReplyMap = new Map(
    socialReplyCounts.map((r) => [`${r.targetType}:${r.postId}`, r.count]),
  );
  const viewerLikedKeys = new Set(
    viewerLikes.map((r) => `${r.targetType}:${r.postId}`),
  );
  const bookMetaMap = new Map<string, FeedBookMeta>(
    bookMetaRows.map((b) => [
      b.id,
      {
        categories: b.categories ?? [],
        genres: b.genres ?? [],
        publisherId: b.publisherId ?? null,
      },
    ]),
  );

  const creatorItems: HomeFeedItemDto[] = hydratedCreatorPosts.map((cp) => ({
    kind: cp.postType,
    id: cp.id,
    publishedAt: cp.publishedAt ?? cp.createdAt,
    creatorPost: cp,
    likedByMe: viewerLikedKeys.has(`${cp.postType}:${cp.id}`),
  }));

  const socialItems: HomeFeedItemDto[] = socialPosts.flatMap<HomeFeedItemDto>(
    (post) => {
      if (post.type === "quote") {
        const key = `quote:${post.id}`;
        return [
          {
            kind: "quote" as const,
            id: post.id,
            publishedAt: post.createdAt,
            post,
            likeCount: socialLikeMap.get(key) ?? 0,
            commentCount: socialReplyMap.get(key) ?? 0,
            likedByMe: viewerLikedKeys.has(key),
          },
        ];
      }
      if (post.type === "session") {
        const key = `session:${post.id}`;
        return [
          {
            kind: "session" as const,
            id: post.id,
            publishedAt: post.createdAt,
            post,
            likeCount: socialLikeMap.get(key) ?? 0,
            commentCount: socialReplyMap.get(key) ?? 0,
            likedByMe: viewerLikedKeys.has(key),
          },
        ];
      }
      return [];
    },
  );

  return {
    items: [...creatorItems, ...socialItems],
    bookMetaMap,
  };
}

export async function getHomeFeed(
  viewerUserId: string | null,
  query: HomeFeedQuery,
): Promise<HomeFeedResponseDto> {
  const mode: HomeFeedMode = query.mode ?? "for_you";
  const activeTopic =
    mode === "topic" && query.topic
      ? normalizeFeedTopicLabel(query.topic)
      : null;

  if (mode === "following") {
    const asOfIso = new Date().toISOString();
    if (!viewerUserId) {
      return {
        items: [],
        total: 0,
        limit: query.limit,
        offset: 0,
        hasMore: false,
        nextCursor: null,
        mode: "following",
        activeTopic: null,
        asOf: asOfIso,
        requiresAuth: true,
      };
    }

    const decodedCursor = decodeFeedCursor(query.cursor);
    const fetchWindow = decodedCursor
      ? query.limit + 12
      : query.offset + query.limit + 12;

    const [followedUsers, followedPubs, blockedUserIds, hasPaidAccess] =
      await Promise.all([
        db
          .select({ id: userFollows.followingUserId })
          .from(userFollows)
          .where(eq(userFollows.followerUserId, viewerUserId)),
        db
          .select({ id: publisherFollowers.publisherId })
          .from(publisherFollowers)
          .where(eq(publisherFollowers.userId, viewerUserId)),
        getBlockedUserIds(viewerUserId),
        viewerHasPaidCreatorAccess(viewerUserId),
      ]);

    const blockedArr = [...blockedUserIds];
    const allowedAuthorIds = [
      viewerUserId,
      ...followedUsers.map((r) => r.id),
    ].filter((id) => !blockedUserIds.has(id));
    const followedPubIds = followedPubs.map((r) => r.id);

    const followedPubBookIds =
      followedPubIds.length > 0
        ? (
            await db
              .select({ id: books.id })
              .from(books)
              .where(
                and(
                  inArray(books.publisherId, followedPubIds),
                  eq(books.isArchived, false),
                ),
              )
          ).map((r) => r.id)
        : [];

    const ownershipChecks = [];
    if (allowedAuthorIds.length > 0) {
      ownershipChecks.push(
        inArray(creatorPosts.authorUserId, allowedAuthorIds),
      );
    }
    if (followedPubBookIds.length > 0) {
      ownershipChecks.push(
        inArray(creatorPosts.quotedBookId, followedPubBookIds),
      );
    }

    const creatorConditions = [
      eq(creatorPosts.status, "published"),
      isNull(creatorPosts.moderatedAt),
      or(isNull(user.banned), eq(user.banned, false)),
    ];
    if (blockedArr.length > 0) {
      creatorConditions.push(notInArray(creatorPosts.authorUserId, blockedArr));
    }
    if (ownershipChecks.length > 0) {
      creatorConditions.push(
        ownershipChecks.length === 1
          ? ownershipChecks[0]!
          : or(...ownershipChecks)!,
      );
    }
    if (decodedCursor) {
      creatorConditions.push(
        sql`COALESCE(${creatorPosts.publishedAt}, ${creatorPosts.createdAt}) <= ${decodedCursor.ts}`,
      );
    }

    const [creatorJoinRows, rawSocialPosts] = await Promise.all([
      ownershipChecks.length > 0
        ? db
            .select({ post: creatorPosts })
            .from(creatorPosts)
            .innerJoin(user, eq(creatorPosts.authorUserId, user.id))
            .where(and(...creatorConditions))
            .orderBy(
              desc(
                sql`COALESCE(${creatorPosts.publishedAt}, ${creatorPosts.createdAt})`,
              ),
              desc(creatorPosts.id),
            )
            .limit(fetchWindow)
        : Promise.resolve([]),
      listPublicFeedSocialPosts({
        limit: fetchWindow,
        cursorDate: decodedCursor?.ts ?? null,
        excludeUserIds: blockedUserIds,
        includeAuthorIds: allowedAuthorIds,
        includePublisherIds: followedPubIds,
      }),
    ]);

    const visibleCreatorRows = creatorJoinRows.map((r) => r.post);

    const { items } = await hydrateFeedItemsWithStats({
      creatorRows: visibleCreatorRows,
      socialPosts: rawSocialPosts,
      viewerUserId,
      hasPaidAccess,
    });

    let merged = items.sort((a, b) => {
      const diff =
        new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
      if (diff !== 0) return diff;
      return compareIdsDesc(a.id, b.id);
    });

    if (decodedCursor) {
      const cursorMs = decodedCursor.ts.getTime();
      merged = merged.filter((item) => {
        const itemMs = new Date(item.publishedAt).getTime();
        if (itemMs < cursorMs) return true;
        if (itemMs === cursorMs && item.id < decodedCursor.id) {
          return true;
        }
        return false;
      });
    }

    const page = decodedCursor
      ? merged.slice(0, query.limit)
      : merged.slice(query.offset, query.offset + query.limit);
    const hasMore = decodedCursor
      ? merged.length > query.limit
      : query.offset + page.length < merged.length;
    const lastItem = page[page.length - 1];
    const nextCursor =
      hasMore && lastItem
        ? encodeFeedCursor(lastItem.publishedAt, lastItem.id)
        : null;

    return {
      items: page,
      total: merged.length,
      limit: query.limit,
      offset: decodedCursor ? 0 : query.offset,
      hasMore,
      nextCursor,
      mode: "following",
      activeTopic: null,
      asOf: asOfIso,
      requiresAuth: false,
    };
  }

  // Resolve viewer blocks and paid access before querying so blocked rows never consume SQL LIMIT slots.
  const [blockedUserIds, hasPaidAccess] = await Promise.all([
    getBlockedUserIds(viewerUserId),
    viewerHasPaidCreatorAccess(viewerUserId),
  ]);
  const blockedArr = [...blockedUserIds];

  if (mode === "topic" && activeTopic) {
    const topicSlug = normalizeFeedTopicSlug(activeTopic);
    const decodedTopicCursor = decodeSnapshotCursor(
      query.cursor,
      "tp",
      topicSlug,
    );
    const asOfDate =
      decodedTopicCursor?.asOf ??
      (query.asOf ? new Date(query.asOf) : new Date());
    const asOfIso = asOfDate.toISOString();
    const effectiveOffset = decodedTopicCursor
      ? decodedTopicCursor.offset
      : query.offset;
    const profile = buildTopicMatchProfile(activeTopic);

    const baseCreatorConditions = [
      eq(creatorPosts.status, "published"),
      isNull(creatorPosts.moderatedAt),
      or(isNull(user.banned), eq(user.banned, false)),
      sql`COALESCE(${creatorPosts.publishedAt}, ${creatorPosts.createdAt}) <= ${asOfDate}`,
    ];
    if (blockedArr.length > 0) {
      baseCreatorConditions.push(
        notInArray(creatorPosts.authorUserId, blockedArr),
      );
    }

    // Constant candidate window per asOf snapshot guarantees stable, duplicate-free pagination.
    const [recentCreatorRows, exactTagCreatorRows, rawSocialPosts] =
      await Promise.all([
        db
          .select({ post: creatorPosts })
          .from(creatorPosts)
          .innerJoin(user, eq(creatorPosts.authorUserId, user.id))
          .where(and(...baseCreatorConditions))
          .orderBy(
            desc(
              sql`COALESCE(${creatorPosts.publishedAt}, ${creatorPosts.createdAt})`,
            ),
            desc(creatorPosts.id),
          )
          .limit(TOPIC_CREATOR_CANDIDATE_LIMIT),
        profile.sqlTagVariants.length > 0
          ? db
              .select({ post: creatorPosts })
              .from(creatorPosts)
              .innerJoin(user, eq(creatorPosts.authorUserId, user.id))
              .where(
                and(
                  ...baseCreatorConditions,
                  inArray(
                    sql`lower(ltrim(${creatorPosts.topicTag}, '#'))`,
                    profile.sqlTagVariants,
                  ),
                ),
              )
              .orderBy(
                desc(
                  sql`COALESCE(${creatorPosts.publishedAt}, ${creatorPosts.createdAt})`,
                ),
                desc(creatorPosts.id),
              )
              .limit(TOPIC_CREATOR_CANDIDATE_LIMIT)
          : Promise.resolve([]),
        listPublicFeedSocialPosts({
          limit: TOPIC_SOCIAL_CANDIDATE_LIMIT,
          cursorDate: asOfDate,
          excludeUserIds: blockedUserIds,
        }),
      ]);

    const creatorById = new Map<string, typeof creatorPosts.$inferSelect>();
    for (const row of [...exactTagCreatorRows, ...recentCreatorRows]) {
      creatorById.set(row.post.id, row.post);
    }

    const { items, bookMetaMap } = await hydrateFeedItemsWithStats({
      creatorRows: [...creatorById.values()],
      socialPosts: rawSocialPosts,
      viewerUserId,
      hasPaidAccess,
    });

    const matched = items
      .map((item) => {
        const bookId = getHomeFeedItemBookId(item);
        const bookMeta = bookId ? bookMetaMap.get(bookId) : undefined;
        const fields = extractPublicFeedText(item, bookMeta);
        const result = matchesExtractedFeedText(fields, profile);
        return { item, ...result };
      })
      .filter((entry) => entry.matched)
      .sort((a, b) => {
        if (a.exactTagMatch !== b.exactTagMatch) {
          return a.exactTagMatch ? -1 : 1;
        }
        const diff =
          new Date(b.item.publishedAt).getTime() -
          new Date(a.item.publishedAt).getTime();
        if (diff !== 0) return diff;
        return compareIdsDesc(a.item.id, b.item.id);
      })
      .map((entry) => entry.item);

    const page = matched.slice(effectiveOffset, effectiveOffset + query.limit);
    const hasMore = effectiveOffset + page.length < matched.length;
    const nextCursor = hasMore
      ? encodeSnapshotCursor(
          "tp",
          effectiveOffset + page.length,
          asOfIso,
          topicSlug,
        )
      : null;

    return {
      items: page,
      total: matched.length,
      limit: query.limit,
      offset: effectiveOffset,
      hasMore,
      nextCursor,
      mode: "topic",
      activeTopic,
      asOf: asOfIso,
      requiresAuth: false,
    };
  }

  // Default mode: "for_you" (deterministic ranked feed over a fixed asOf candidate snapshot)
  const decodedFyCursor = decodeSnapshotCursor(query.cursor, "fy");
  const decodedLegacyCursor = decodedFyCursor
    ? null
    : decodeFeedCursor(query.cursor);
  const asOfDate =
    decodedFyCursor?.asOf ??
    (query.asOf
      ? new Date(query.asOf)
      : (decodedLegacyCursor?.ts ?? new Date()));
  const asOfIso = asOfDate.toISOString();
  const asOfMs = asOfDate.getTime();
  const effectiveOffset = decodedFyCursor
    ? decodedFyCursor.offset
    : query.offset;

  const forYouCreatorConditions = [
    eq(creatorPosts.status, "published"),
    isNull(creatorPosts.moderatedAt),
    or(isNull(user.banned), eq(user.banned, false)),
    sql`COALESCE(${creatorPosts.publishedAt}, ${creatorPosts.createdAt}) <= ${asOfDate}`,
  ];
  if (blockedArr.length > 0) {
    forYouCreatorConditions.push(
      notInArray(creatorPosts.authorUserId, blockedArr),
    );
  }

  const [
    creatorJoinRows,
    rawSocialPosts,
    followedUsers,
    followedPubs,
    activeSignals,
  ] = await Promise.all([
    db
      .select({ post: creatorPosts })
      .from(creatorPosts)
      .innerJoin(user, eq(creatorPosts.authorUserId, user.id))
      .where(and(...forYouCreatorConditions))
      .orderBy(
        desc(
          sql`COALESCE(${creatorPosts.publishedAt}, ${creatorPosts.createdAt})`,
        ),
        desc(creatorPosts.id),
      )
      .limit(FOR_YOU_CREATOR_CANDIDATE_LIMIT),
    listPublicFeedSocialPosts({
      limit: FOR_YOU_SOCIAL_CANDIDATE_LIMIT,
      cursorDate: asOfDate,
      excludeUserIds: blockedUserIds,
    }),
    viewerUserId
      ? db
          .select({ id: userFollows.followingUserId })
          .from(userFollows)
          .where(eq(userFollows.followerUserId, viewerUserId))
      : Promise.resolve([]),
    viewerUserId
      ? db
          .select({ id: publisherFollowers.publisherId })
          .from(publisherFollowers)
          .where(eq(publisherFollowers.userId, viewerUserId))
      : Promise.resolve([]),
    viewerUserId
      ? getActiveFeedSignalsForUser(viewerUserId, asOfDate)
      : Promise.resolve({ pinnedTimelines: [], rules: [] }),
  ]);

  const visibleCreatorRows = creatorJoinRows.map((r) => r.post);

  const { items, bookMetaMap } = await hydrateFeedItemsWithStats({
    creatorRows: visibleCreatorRows,
    socialPosts: rawSocialPosts,
    viewerUserId,
    hasPaidAccess,
  });

  const followedUserIds = new Set(followedUsers.map((r) => r.id));
  if (viewerUserId) {
    // Keep the signed-in user's own fresh posts visible in For You rather than buried behind other accounts.
    followedUserIds.add(viewerUserId);
  }
  const followedPublisherIds = new Set(followedPubs.map((r) => r.id));
  const boostProfiles = activeSignals.rules
    .filter((r) => r.action === "boost")
    .map(buildRuleMatchProfile);
  const muteProfiles = activeSignals.rules
    .filter((r) => r.action === "mute")
    .map(buildRuleMatchProfile);
  const pinnedProfiles = activeSignals.pinnedTimelines.map((pin) =>
    buildTopicMatchProfile(pin.topicLabel),
  );
  const needsTextExtraction =
    boostProfiles.length > 0 ||
    muteProfiles.length > 0 ||
    pinnedProfiles.length > 0;

  const scored = items
    .map((item) => {
      const bookId = getHomeFeedItemBookId(item);
      const bookMeta = bookId ? bookMetaMap.get(bookId) : undefined;
      const extractedText = needsTextExtraction
        ? extractPublicFeedText(item, bookMeta)
        : undefined;
      const score = scoreForYouFeedItem({
        item,
        bookMeta,
        extractedText,
        asOfMs,
        followedUserIds,
        followedPublisherIds,
        boostProfiles,
        muteProfiles,
        pinnedProfiles,
      });
      return { item, score };
    })
    .sort((a, b) => {
      const scoreDiff = b.score - a.score;
      if (Math.abs(scoreDiff) > 1e-9) return scoreDiff;
      const timeDiff =
        new Date(b.item.publishedAt).getTime() -
        new Date(a.item.publishedAt).getTime();
      if (timeDiff !== 0) return timeDiff;
      return compareIdsDesc(a.item.id, b.item.id);
    });

  let diverseItems = applyAuthorDiversityDamping(
    scored,
    (entry) => getHomeFeedItemAuthorId(entry.item),
    2,
  ).map((entry) => entry.item);

  if (decodedLegacyCursor) {
    const cursorMs = decodedLegacyCursor.ts.getTime();
    diverseItems = diverseItems.filter((item) => {
      const itemMs = new Date(item.publishedAt).getTime();
      if (itemMs < cursorMs) return true;
      if (itemMs === cursorMs && item.id < decodedLegacyCursor.id) {
        return true;
      }
      return false;
    });
  }

  const page = decodedLegacyCursor
    ? diverseItems.slice(0, query.limit)
    : diverseItems.slice(effectiveOffset, effectiveOffset + query.limit);
  const hasMore = decodedLegacyCursor
    ? diverseItems.length > query.limit
    : effectiveOffset + page.length < diverseItems.length;
  const nextCursor = hasMore
    ? encodeSnapshotCursor(
        "fy",
        decodedLegacyCursor ? query.limit : effectiveOffset + page.length,
        asOfIso,
      )
    : null;

  return {
    items: page,
    total: diverseItems.length,
    limit: query.limit,
    offset: decodedLegacyCursor ? 0 : effectiveOffset,
    hasMore,
    nextCursor,
    mode: "for_you",
    activeTopic: null,
    asOf: asOfIso,
    requiresAuth: false,
  };
}

export async function getHomeRecommendations(
  viewerUserId: string | null,
): Promise<HomeRecommendationsDto> {
  const [followedUsers, followedPubs, followedCommunities, blockedUserIds] =
    viewerUserId
      ? await Promise.all([
          db
            .select({ id: userFollows.followingUserId })
            .from(userFollows)
            .where(eq(userFollows.followerUserId, viewerUserId)),
          db
            .select({ id: publisherFollowers.publisherId })
            .from(publisherFollowers)
            .where(eq(publisherFollowers.userId, viewerUserId)),
          db
            .select({ id: communityCalendarFollowers.calendarId })
            .from(communityCalendarFollowers)
            .where(eq(communityCalendarFollowers.userId, viewerUserId)),
          getBlockedUserIds(viewerUserId),
        ])
      : [[], [], [], new Set<string>()];

  const followedUserSet = new Set(followedUsers.map((r) => r.id));
  const followedPubSet = new Set(followedPubs.map((r) => r.id));
  const followedCommSet = new Set(followedCommunities.map((r) => r.id));

  const userCandidateConditions = [
    sql`${user.username} is not null`,
    or(isNull(user.banned), eq(user.banned, false)),
    or(isNull(user.role), eq(user.role, "user")),
  ];
  if (viewerUserId) {
    userCandidateConditions.push(ne(user.id, viewerUserId));
  }

  const [candidateUsers, candidatePublishers, candidateCommunities] =
    await Promise.all([
      db
        .select({
          id: user.id,
          name: user.name,
          username: user.username,
          image: user.image,
          bio: user.bio,
          authorStatus: user.authorStatus,
        })
        .from(user)
        .where(and(...userCandidateConditions))
        .orderBy(desc(user.authorStatus), desc(user.createdAt))
        .limit(20),
      db
        .select({
          id: publishers.id,
          slug: publishers.slug,
          name: publishers.name,
          logoUrl: publishers.logoUrl,
          city: publishers.city,
          verificationStatus: publishers.verificationStatus,
        })
        .from(publishers)
        .where(eq(publishers.verificationStatus, "verified"))
        .orderBy(desc(publishers.createdAt))
        .limit(8),
      db
        .select({
          id: communityCalendars.id,
          slug: communityCalendars.slug,
          name: communityCalendars.name,
          avatarUrl: communityCalendars.avatarUrl,
          city: communityCalendars.city,
          verificationStatus: communityCalendars.verificationStatus,
        })
        .from(communityCalendars)
        .where(eq(communityCalendars.verificationStatus, "verified"))
        .orderBy(desc(communityCalendars.createdAt))
        .limit(8),
    ]);

  const filteredUsers = candidateUsers
    .filter(
      (u) =>
        u.username && !followedUserSet.has(u.id) && !blockedUserIds.has(u.id),
    )
    .slice(0, 4);
  const filteredPubs = candidatePublishers
    .filter((p) => !followedPubSet.has(p.id))
    .slice(0, 3);
  const filteredComms = candidateCommunities
    .filter((c) => !followedCommSet.has(c.id))
    .slice(0, 3);

  const [userFollowerCounts, pubFollowerCounts, commFollowerCounts] =
    await Promise.all([
      filteredUsers.length > 0
        ? db
            .select({
              id: userFollows.followingUserId,
              count: sql<number>`count(*)::int`,
            })
            .from(userFollows)
            .where(
              inArray(
                userFollows.followingUserId,
                filteredUsers.map((u) => u.id),
              ),
            )
            .groupBy(userFollows.followingUserId)
        : Promise.resolve([]),
      filteredPubs.length > 0
        ? db
            .select({
              id: publisherFollowers.publisherId,
              count: sql<number>`count(*)::int`,
            })
            .from(publisherFollowers)
            .where(
              inArray(
                publisherFollowers.publisherId,
                filteredPubs.map((p) => p.id),
              ),
            )
            .groupBy(publisherFollowers.publisherId)
        : Promise.resolve([]),
      filteredComms.length > 0
        ? db
            .select({
              id: communityCalendarFollowers.calendarId,
              count: sql<number>`count(*)::int`,
            })
            .from(communityCalendarFollowers)
            .where(
              inArray(
                communityCalendarFollowers.calendarId,
                filteredComms.map((c) => c.id),
              ),
            )
            .groupBy(communityCalendarFollowers.calendarId)
        : Promise.resolve([]),
    ]);

  const userCountMap = new Map(
    userFollowerCounts.map((r) => [r.id, Number(r.count || 0)]),
  );
  const pubCountMap = new Map(
    pubFollowerCounts.map((r) => [r.id, Number(r.count || 0)]),
  );
  const commCountMap = new Map(
    commFollowerCounts.map((r) => [r.id, Number(r.count || 0)]),
  );

  const usersRecs: HomeRecommendationItemDto[] = filteredUsers.map((u) => ({
    entityType: "user",
    id: u.id,
    name: u.name,
    handleOrSlug: u.username!,
    subtitle:
      u.authorStatus === "verified"
        ? "Penulis Resmi AnzaBook"
        : u.bio?.trim() || "Pembaca AnzaBook",
    avatarUrl: u.image,
    isVerified: u.authorStatus === "verified",
    isFollowing: false,
    followerCount: userCountMap.get(u.id) ?? 0,
  }));

  const publisherRecs: HomeRecommendationItemDto[] = filteredPubs.map((p) => ({
    entityType: "publisher",
    id: p.id,
    name: p.name,
    handleOrSlug: p.slug,
    subtitle: p.city ? `Penerbit · ${p.city}` : "Penerbit Mitra",
    avatarUrl: p.logoUrl,
    isVerified: true,
    isFollowing: false,
    followerCount: pubCountMap.get(p.id) ?? 0,
  }));

  const communityRecs: HomeRecommendationItemDto[] = filteredComms.map((c) => ({
    entityType: "community",
    id: c.id,
    name: c.name,
    handleOrSlug: c.slug,
    subtitle: c.city ? `Komunitas · ${c.city}` : "Komunitas Literasi",
    avatarUrl: c.avatarUrl,
    isVerified: true,
    isFollowing: false,
    followerCount: commCountMap.get(c.id) ?? 0,
  }));

  return {
    users: usersRecs,
    publishers: publisherRecs,
    communities: communityRecs,
  };
}

function buildDateRangeKeys(days: number): string[] {
  const keys: string[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setUTCDate(today.getUTCDate() - i);
    keys.push(d.toISOString().slice(0, 10));
  }
  return keys;
}

export async function getStudioAnalytics(
  userId: string,
  query: StudioAnalyticsQuery,
): Promise<StudioAnalyticsSummaryDto> {
  const entityId = query.entityId ?? userId;
  let entityName = "Ruang Karya Anda";

  // Strict ownership verification per role context.
  if (query.entityType === "user" || query.entityType === "author") {
    if (entityId !== userId) {
      throw new HttpError(
        403,
        "FORBIDDEN_ANALYTICS",
        "Anda hanya dapat melihat analitik akun Anda sendiri.",
      );
    }
    const [u] = await db
      .select({ name: user.name })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);
    entityName = u?.name || entityName;
  } else if (query.entityType === "publisher") {
    if (!UUID_REGEX.test(entityId)) {
      throw new HttpError(400, "INVALID_ENTITY_ID", "ID penerbit tidak valid.");
    }
    const [member] = await db
      .select({ id: publisherMembers.id })
      .from(publisherMembers)
      .where(
        and(
          eq(publisherMembers.publisherId, entityId),
          eq(publisherMembers.userId, userId),
        ),
      )
      .limit(1);
    if (!member) {
      throw new HttpError(
        403,
        "FORBIDDEN_ANALYTICS",
        "Anda bukan pengurus penerbit ini.",
      );
    }
    const [pub] = await db
      .select({ name: publishers.name })
      .from(publishers)
      .where(eq(publishers.id, entityId))
      .limit(1);
    entityName = pub?.name || "Studio Penerbit";
  } else if (query.entityType === "community") {
    if (!UUID_REGEX.test(entityId)) {
      throw new HttpError(
        400,
        "INVALID_ENTITY_ID",
        "ID komunitas tidak valid.",
      );
    }
    const [member] = await db
      .select({ id: communityCalendarMembers.id })
      .from(communityCalendarMembers)
      .where(
        and(
          eq(communityCalendarMembers.calendarId, entityId),
          eq(communityCalendarMembers.userId, userId),
          inArray(communityCalendarMembers.role, ["owner", "admin"]),
        ),
      )
      .limit(1);
    if (!member) {
      throw new HttpError(
        403,
        "FORBIDDEN_ANALYTICS",
        "Hanya pemilik atau admin komunitas yang dapat melihat analitik komunitas.",
      );
    }
    const [cal] = await db
      .select({ name: communityCalendars.name })
      .from(communityCalendars)
      .where(eq(communityCalendars.id, entityId))
      .limit(1);
    entityName = cal?.name || "Studio Komunitas";
  }

  const dateKeys = buildDateRangeKeys(query.days);
  const startDate = dateKeys[0]!;
  const startTimestamp = new Date(`${startDate}T00:00:00.000Z`);

  const rollups = await db
    .select()
    .from(analyticsDailyRollups)
    .where(
      and(
        eq(analyticsDailyRollups.entityType, query.entityType),
        eq(analyticsDailyRollups.entityId, entityId),
        gte(analyticsDailyRollups.metricDate, startDate),
      ),
    );

  const rollupMap = new Map(rollups.map((r) => [r.metricDate, r]));
  const series: StudioAnalyticsDailyPointDto[] = dateKeys.map((date) => {
    const row = rollupMap.get(date);
    return {
      date,
      views: row?.viewsCount ?? 0,
      validReadMinutes: row?.validReadMinutes ?? 0,
      followersDelta: row?.followersDelta ?? 0,
      rsvps: row?.rsvpCount ?? 0,
      checkins: row?.checkinCount ?? 0,
      revenueNetIdr: row?.revenueNetIdr ?? 0,
    };
  });
  const seriesByDate = new Map(series.map((point) => [point.date, point]));

  let followers = 0;
  let publishedPosts = 0;
  let publishedBooks = 0;
  let validReadMinutes = series.reduce((acc, s) => acc + s.validReadMinutes, 0);
  let uniqueReaders = 0;
  let rsvps = series.reduce((acc, s) => acc + s.rsvps, 0);
  let checkins = series.reduce((acc, s) => acc + s.checkins, 0);
  let revenueNetIdr = series.reduce((acc, s) => acc + s.revenueNetIdr, 0);
  let views = series.reduce((acc, s) => acc + s.views, 0);

  if (query.entityType === "user" || query.entityType === "author") {
    const [followerRow, postRow, authorBooks] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(userFollows)
        .where(eq(userFollows.followingUserId, userId)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(creatorPosts)
        .where(
          and(
            eq(creatorPosts.authorUserId, userId),
            eq(creatorPosts.status, "published"),
            gte(creatorPosts.createdAt, startTimestamp),
          ),
        ),
      query.entityType === "author"
        ? db
            .select({ id: books.id })
            .from(books)
            .where(
              and(eq(books.authorUserId, userId), eq(books.isArchived, false)),
            )
        : Promise.resolve([]),
    ]);

    followers = followerRow[0]?.count ?? 0;
    publishedPosts = postRow[0]?.count ?? 0;
    publishedBooks = authorBooks.length;

    if (query.entityType === "author" && authorBooks.length > 0) {
      const bookIds = authorBooks.map((b) => b.id);
      const [sessionByDay, readersAgg] = await Promise.all([
        db
          .select({
            day: sql<string>`to_char(${readingSessions.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
            totalSec: sql<number>`coalesce(sum(${readingSessions.durationSeconds}), 0)::int`,
            sessionCount: sql<number>`count(*)::int`,
          })
          .from(readingSessions)
          .where(
            and(
              inArray(readingSessions.bookId, bookIds),
              eq(readingSessions.isValidForRoyalty, true),
              gte(readingSessions.createdAt, startTimestamp),
            ),
          )
          .groupBy(
            sql`to_char(${readingSessions.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
          ),
        db
          .select({
            count: sql<number>`count(distinct ${readingSessions.userId})::int`,
          })
          .from(readingSessions)
          .where(
            and(
              inArray(readingSessions.bookId, bookIds),
              eq(readingSessions.isValidForRoyalty, true),
              gte(readingSessions.createdAt, startTimestamp),
            ),
          ),
      ]);
      for (const bucket of sessionByDay) {
        const pt = seriesByDate.get(bucket.day);
        if (pt) {
          pt.validReadMinutes = Math.max(
            pt.validReadMinutes,
            Math.round((bucket.totalSec ?? 0) / 60),
          );
          pt.views = Math.max(pt.views, bucket.sessionCount ?? 0);
        }
      }
      validReadMinutes = series.reduce((acc, s) => acc + s.validReadMinutes, 0);
      views = series.reduce((acc, s) => acc + s.views, 0);
      uniqueReaders = readersAgg[0]?.count ?? 0;
    } else if (query.entityType === "user") {
      const [postEngagement] = await db
        .select({
          totalEngagement: sql<number>`coalesce(sum(${creatorPosts.likeCount} + ${creatorPosts.commentCount}), 0)::int`,
        })
        .from(creatorPosts)
        .where(
          and(
            eq(creatorPosts.authorUserId, userId),
            eq(creatorPosts.status, "published"),
            gte(creatorPosts.createdAt, startTimestamp),
          ),
        );
      uniqueReaders = postEngagement?.totalEngagement ?? 0;
    }
  } else if (query.entityType === "publisher") {
    const [followerRow, pubBooks] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(publisherFollowers)
        .where(eq(publisherFollowers.publisherId, entityId)),
      db
        .select({ id: books.id })
        .from(books)
        .where(
          and(eq(books.publisherId, entityId), eq(books.isArchived, false)),
        ),
    ]);
    followers = followerRow[0]?.count ?? 0;
    publishedBooks = pubBooks.length;

    if (pubBooks.length > 0) {
      const bookIds = pubBooks.map((b) => b.id);
      const [sessionByDay, readersAgg, salesByDay] = await Promise.all([
        db
          .select({
            day: sql<string>`to_char(${readingSessions.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
            totalSec: sql<number>`coalesce(sum(${readingSessions.durationSeconds}), 0)::int`,
            sessionCount: sql<number>`count(*)::int`,
          })
          .from(readingSessions)
          .where(
            and(
              inArray(readingSessions.bookId, bookIds),
              eq(readingSessions.isValidForRoyalty, true),
              gte(readingSessions.createdAt, startTimestamp),
            ),
          )
          .groupBy(
            sql`to_char(${readingSessions.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
          ),
        db
          .select({
            count: sql<number>`count(distinct ${readingSessions.userId})::int`,
          })
          .from(readingSessions)
          .where(
            and(
              inArray(readingSessions.bookId, bookIds),
              eq(readingSessions.isValidForRoyalty, true),
              gte(readingSessions.createdAt, startTimestamp),
            ),
          ),
        db
          .select({
            day: sql<string>`to_char(coalesce(${bookPurchases.paidAt}, ${bookPurchases.createdAt}) AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
            total: sql<number>`coalesce(sum(${bookPurchases.publisherShareIdr}), 0)::int`,
          })
          .from(bookPurchases)
          .where(
            and(
              inArray(bookPurchases.bookId, bookIds),
              eq(bookPurchases.status, "paid"),
              gte(
                sql`coalesce(${bookPurchases.paidAt}, ${bookPurchases.createdAt})`,
                startTimestamp,
              ),
            ),
          )
          .groupBy(
            sql`to_char(coalesce(${bookPurchases.paidAt}, ${bookPurchases.createdAt}) AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
          ),
      ]);
      for (const bucket of sessionByDay) {
        const pt = seriesByDate.get(bucket.day);
        if (pt) {
          pt.validReadMinutes = Math.max(
            pt.validReadMinutes,
            Math.round((bucket.totalSec ?? 0) / 60),
          );
          pt.views = Math.max(pt.views, bucket.sessionCount ?? 0);
        }
      }
      for (const sale of salesByDay) {
        const pt = seriesByDate.get(sale.day);
        if (pt) {
          pt.revenueNetIdr = Math.max(pt.revenueNetIdr, sale.total ?? 0);
        }
      }
      validReadMinutes = series.reduce((acc, s) => acc + s.validReadMinutes, 0);
      views = series.reduce((acc, s) => acc + s.views, 0);
      uniqueReaders = readersAgg[0]?.count ?? 0;
      revenueNetIdr = series.reduce((acc, s) => acc + s.revenueNetIdr, 0);
    }
  } else if (query.entityType === "community") {
    const [followerRow, calEvents, walletByDay] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(communityCalendarFollowers)
        .where(eq(communityCalendarFollowers.calendarId, entityId)),
      db
        .select({ id: communityEvents.id })
        .from(communityEvents)
        .where(eq(communityEvents.calendarId, entityId)),
      db
        .select({
          day: sql<string>`to_char(${walletLedgerEntries.createdAt} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')`,
          total: sql<number>`coalesce(sum(${walletLedgerEntries.amountIdr}), 0)::int`,
        })
        .from(walletLedgerEntries)
        .innerJoin(
          walletAccounts,
          eq(walletLedgerEntries.walletAccountId, walletAccounts.id),
        )
        .where(
          and(
            eq(walletAccounts.ownerType, "community_calendar"),
            eq(walletAccounts.ownerId, entityId),
            eq(walletLedgerEntries.entryType, "affiliate_commission"),
            sql`${walletLedgerEntries.amountIdr} > 0`,
            gte(walletLedgerEntries.createdAt, startTimestamp),
          ),
        )
        .groupBy(
          sql`to_char(${walletLedgerEntries.createdAt} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')`,
        ),
    ]);

    followers = followerRow[0]?.count ?? 0;
    for (const w of walletByDay) {
      const pt = seriesByDate.get(w.day);
      if (pt) pt.revenueNetIdr = Math.max(pt.revenueNetIdr, w.total ?? 0);
    }
    revenueNetIdr = series.reduce((acc, s) => acc + s.revenueNetIdr, 0);

    if (calEvents.length > 0) {
      const eventIds = calEvents.map((e) => e.id);
      const [rsvpByDay, checkinByDay] = await Promise.all([
        db
          .select({
            day: sql<string>`to_char(${eventRsvps.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
            count: sql<number>`count(*)::int`,
          })
          .from(eventRsvps)
          .where(
            and(
              inArray(eventRsvps.eventId, eventIds),
              eq(eventRsvps.status, "going"),
              gte(eventRsvps.createdAt, startTimestamp),
            ),
          )
          .groupBy(
            sql`to_char(${eventRsvps.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
          ),
        db
          .select({
            day: sql<string>`to_char(${eventRsvps.checkedInAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
            count: sql<number>`count(*)::int`,
          })
          .from(eventRsvps)
          .where(
            and(
              inArray(eventRsvps.eventId, eventIds),
              sql`${eventRsvps.checkedInAt} is not null`,
              gte(eventRsvps.checkedInAt, startTimestamp),
            ),
          )
          .groupBy(
            sql`to_char(${eventRsvps.checkedInAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
          ),
      ]);
      for (const r of rsvpByDay) {
        const pt = seriesByDate.get(r.day);
        if (pt) {
          pt.rsvps = Math.max(pt.rsvps, r.count ?? 0);
          pt.views = Math.max(pt.views, r.count ?? 0);
        }
      }
      for (const c of checkinByDay) {
        const pt = seriesByDate.get(c.day);
        if (pt) pt.checkins = Math.max(pt.checkins, c.count ?? 0);
      }
      rsvps = series.reduce((acc, s) => acc + s.rsvps, 0);
      checkins = series.reduce((acc, s) => acc + s.checkins, 0);
      views = series.reduce((acc, s) => acc + s.views, 0);
    }
  }

  return {
    entityType: query.entityType,
    entityId,
    entityName,
    days: query.days,
    totals: {
      views,
      followers,
      publishedPosts,
      publishedBooks,
      validReadMinutes,
      uniqueReaders,
      rsvps,
      checkins,
      revenueNetIdr,
    },
    series,
  };
}
