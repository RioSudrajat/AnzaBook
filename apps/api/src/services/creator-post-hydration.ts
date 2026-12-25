import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import {
  estimateArticleReadingMinutes,
  truncateArticleDocForGuest,
  truncateArticleDocForPaywall,
} from "@starter/shared/article-content";
import { hasStaffAccess } from "@starter/shared/permissions";
import type { CreatorPostDto } from "@starter/shared/types";
import { db } from "../db";
import {
  books,
  creatorPostBookmarks,
  creatorPostLikes,
  creatorPosts,
  memberships,
  readingSpots,
  user,
  userBlocks,
  userMutes,
} from "../db/schema";

/**
 * Projection that avoids transferring large `body_json` and full article `body_text`
 * payloads over Hyperdrive/Neon on feed, Studio, Explore, and Bookmark list endpoints.
 */
export const CREATOR_POST_SUMMARY_SELECT = {
  id: creatorPosts.id,
  authorUserId: creatorPosts.authorUserId,
  postType: creatorPosts.postType,
  status: creatorPosts.status,
  accessTier: creatorPosts.accessTier,
  title: creatorPosts.title,
  excerpt: creatorPosts.excerpt,
  coverUrl: creatorPosts.coverUrl,
  mediaUrls: creatorPosts.mediaUrls,
  bodyText: sql<string>`CASE WHEN ${creatorPosts.postType} = 'article' THEN '' ELSE ${creatorPosts.bodyText} END`,
  bodyJson: sql<Record<string, unknown> | null>`NULL`,
  topicTag: creatorPosts.topicTag,
  quoteText: creatorPosts.quoteText,
  quotedBookId: creatorPosts.quotedBookId,
  spotId: creatorPosts.spotId,
  hasSpoiler: creatorPosts.hasSpoiler,
  wordCount: creatorPosts.wordCount,
  version: creatorPosts.version,
  likeCount: creatorPosts.likeCount,
  bookmarkCount: creatorPosts.bookmarkCount,
  commentCount: creatorPosts.commentCount,
  repostCount: creatorPosts.repostCount,
  viewCount: creatorPosts.viewCount,
  requestId: creatorPosts.requestId,
  moderatedAt: creatorPosts.moderatedAt,
  moderatedByUserId: creatorPosts.moderatedByUserId,
  publishedAt: creatorPosts.publishedAt,
  createdAt: creatorPosts.createdAt,
  updatedAt: creatorPosts.updatedAt,
};

export type CreatorPostHydrationRow = Omit<
  typeof creatorPosts.$inferSelect,
  "bodyJson"
> & {
  bodyJson: Record<string, unknown> | null;
};

export async function getBlockedUserIds(
  viewerUserId: string | null | undefined,
): Promise<Set<string>> {
  if (!viewerUserId) return new Set();
  const rows = await db
    .select({
      blockerUserId: userBlocks.blockerUserId,
      blockedUserId: userBlocks.blockedUserId,
    })
    .from(userBlocks)
    .where(
      or(
        eq(userBlocks.blockerUserId, viewerUserId),
        eq(userBlocks.blockedUserId, viewerUserId),
      ),
    );
  const blocked = new Set<string>();
  for (const row of rows) {
    if (row.blockerUserId !== viewerUserId) blocked.add(row.blockerUserId);
    if (row.blockedUserId !== viewerUserId) blocked.add(row.blockedUserId);
  }
  return blocked;
}

export async function getMutedUserIds(
  viewerUserId: string | null | undefined,
): Promise<Set<string>> {
  if (!viewerUserId) return new Set();
  const rows = await db
    .select({ mutedUserId: userMutes.mutedUserId })
    .from(userMutes)
    .where(eq(userMutes.muterUserId, viewerUserId));
  return new Set(rows.map((r) => r.mutedUserId));
}

export async function viewerHasPaidCreatorAccess(
  viewerUserId: string | null | undefined,
): Promise<boolean> {
  if (!viewerUserId) return false;
  const now = new Date();
  const [[activeMembership], [account]] = await Promise.all([
    db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(
          eq(memberships.userId, viewerUserId),
          gt(memberships.expiresAt, now),
          isNull(memberships.canceledAt),
        ),
      )
      .limit(1),
    db
      .select({ role: user.role })
      .from(user)
      .where(eq(user.id, viewerUserId))
      .limit(1),
  ]);
  return Boolean(activeMembership) || hasStaffAccess(account?.role);
}

export async function hydrateCreatorPosts(
  rows: CreatorPostHydrationRow[],
  viewerContext?: {
    viewerUserId?: string | null;
    viewerHasPaidAccess?: boolean;
    includeFullBody?: boolean;
  },
): Promise<CreatorPostDto[]> {
  if (rows.length === 0) return [];

  const authorIds = [...new Set(rows.map((r) => r.authorUserId))];
  const bookIds = [
    ...new Set(rows.map((r) => r.quotedBookId).filter(Boolean) as string[]),
  ];
  const spotIds = [
    ...new Set(rows.map((r) => r.spotId).filter(Boolean) as string[]),
  ];

  const postIds = rows.map((r) => r.id);
  const viewerUserId = viewerContext?.viewerUserId ?? null;
  const includeFullBody = viewerContext?.includeFullBody ?? false;

  // Keep parallel wave <= 4 queries so Workers pg.Pool (max: 5) never queues.
  const [authors, quotedBooks, taggedSpots, viewerLikes] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        username: user.username,
        image: user.image,
        authorStatus: user.authorStatus,
      })
      .from(user)
      .where(inArray(user.id, authorIds)),
    bookIds.length > 0
      ? db
          .select({
            id: books.id,
            slug: books.slug,
            title: books.title,
            author: books.author,
            coverUrl: books.coverUrl,
            coverColor: books.coverColor,
          })
          .from(books)
          .where(inArray(books.id, bookIds))
      : Promise.resolve([]),
    spotIds.length > 0
      ? db
          .select({
            id: readingSpots.id,
            slug: readingSpots.slug,
            name: readingSpots.name,
            city: readingSpots.city,
          })
          .from(readingSpots)
          .where(inArray(readingSpots.id, spotIds))
      : Promise.resolve([]),
    viewerUserId
      ? db
          .select({
            targetType: creatorPostLikes.targetType,
            postId: creatorPostLikes.postId,
          })
          .from(creatorPostLikes)
          .where(
            and(
              eq(creatorPostLikes.userId, viewerUserId),
              inArray(creatorPostLikes.targetType, ["note", "article"]),
              inArray(creatorPostLikes.postId, postIds),
            ),
          )
      : Promise.resolve([]),
  ]);

  const articleIds = rows
    .filter((r) => r.postType === "article")
    .map((r) => r.id);

  const viewerBookmarks =
    viewerUserId && articleIds.length > 0
      ? await db
          .select({ postId: creatorPostBookmarks.postId })
          .from(creatorPostBookmarks)
          .where(
            and(
              eq(creatorPostBookmarks.userId, viewerUserId),
              inArray(creatorPostBookmarks.postId, articleIds),
            ),
          )
      : [];

  const authorMap = new Map(authors.map((a) => [a.id, a]));
  const bookMap = new Map(quotedBooks.map((b) => [b.id, b]));
  const spotMap = new Map(taggedSpots.map((s) => [s.id, s]));
  const likedKeySet = new Set(
    viewerLikes.map((l) => `${l.targetType}:${l.postId}`),
  );
  const bookmarkedIdSet = new Set(viewerBookmarks.map((b) => b.postId));

  return rows.map((row) =>
    buildCreatorPostDto({
      row,
      author: authorMap.get(row.authorUserId) ?? {
        id: row.authorUserId,
        name: "Pembaca AnzaBook",
        username: null,
        image: null,
        authorStatus: "none" as const,
      },
      quotedBook: row.quotedBookId
        ? (bookMap.get(row.quotedBookId) ?? null)
        : null,
      spot: row.spotId ? (spotMap.get(row.spotId) ?? null) : null,
      likedByMe: viewerUserId
        ? likedKeySet.has(`${row.postType}:${row.id}`)
        : false,
      bookmarkedByMe: viewerUserId ? bookmarkedIdSet.has(row.id) : false,
      viewerContext,
      includeFullBody,
    }),
  );
}

export function buildCreatorPostDto(params: {
  row: CreatorPostHydrationRow;
  author: CreatorPostDto["author"];
  quotedBook: CreatorPostDto["quotedBook"];
  spot: CreatorPostDto["spot"];
  likedByMe: boolean;
  bookmarkedByMe: boolean;
  viewerContext?: {
    viewerUserId?: string | null;
    viewerHasPaidAccess?: boolean;
    includeFullBody?: boolean;
  };
  includeFullBody?: boolean;
}): CreatorPostDto {
  const {
    row,
    author,
    quotedBook,
    spot,
    likedByMe,
    bookmarkedByMe,
    viewerContext,
  } = params;
  const includeFullBody =
    params.includeFullBody ?? viewerContext?.includeFullBody ?? false;

  const rawMediaUrls = Array.isArray(row.mediaUrls)
    ? row.mediaUrls.filter(Boolean)
    : [];
  const noteFallbackMedia =
    row.postType === "note" && rawMediaUrls.length === 0 && row.coverUrl
      ? [row.coverUrl]
      : rawMediaUrls;

  // Fail-closed: paid content is always paywalled unless viewerContext explicitly proves owner or paid access.
  const canReadPaid =
    viewerContext !== undefined &&
    ((viewerContext.viewerUserId !== undefined &&
      viewerContext.viewerUserId !== null &&
      viewerContext.viewerUserId === row.authorUserId) ||
      viewerContext.viewerHasPaidAccess === true);
  const isPaywalled = row.accessTier === "paid" && !canReadPaid;

  // Compute reading time from full wordCount / full bodyText BEFORE paywall truncation.
  const readingTimeMinutes =
    row.postType === "article"
      ? estimateArticleReadingMinutes(
          row.wordCount > 0 ? row.wordCount : row.bodyText,
        )
      : undefined;

  let resolvedBodyText = isPaywalled ? "" : row.bodyText;
  let resolvedBodyJson: Record<string, unknown> | null = isPaywalled
    ? null
    : (row.bodyJson ?? null);
  let resolvedMediaUrls = isPaywalled ? [] : noteFallbackMedia;
  let previewTruncated = false;

  if (row.postType === "article") {
    if (!includeFullBody) {
      resolvedBodyText = "";
      resolvedBodyJson = null;
      resolvedMediaUrls = [];
      previewTruncated = isPaywalled;
    } else if (isPaywalled) {
      const truncated = truncateArticleDocForPaywall(row.bodyJson);
      resolvedBodyJson = truncated.doc;
      resolvedBodyText = truncated.text;
      resolvedMediaUrls = [];
      previewTruncated = truncated.truncated;
    } else if (!viewerContext?.viewerUserId && row.accessTier === "free") {
      const guestPreview = truncateArticleDocForGuest(
        row.bodyJson,
        row.bodyText,
      );
      resolvedBodyJson = guestPreview.doc;
      resolvedBodyText = guestPreview.text;
      resolvedMediaUrls = guestPreview.truncated ? [] : rawMediaUrls;
      previewTruncated = guestPreview.truncated;
    } else {
      resolvedBodyText = row.bodyText;
      resolvedBodyJson = row.bodyJson ?? null;
      resolvedMediaUrls = rawMediaUrls;
      previewTruncated = false;
    }
  }

  return {
    id: row.id,
    authorUserId: row.authorUserId,
    postType: row.postType,
    status: row.status,
    accessTier: row.accessTier,
    isPaywalled,
    title: row.title ?? null,
    excerpt: row.excerpt ?? null,
    coverUrl: row.coverUrl ?? null,
    mediaUrls: resolvedMediaUrls,
    bodyText: resolvedBodyText,
    bodyJson: resolvedBodyJson,
    topicTag: row.topicTag ?? null,
    quoteText: row.quoteText ?? null,
    quotedBookId: row.quotedBookId ?? null,
    quotedBook,
    spotId: row.spotId ?? null,
    spot,
    hasSpoiler: row.hasSpoiler,
    wordCount: row.wordCount,
    version: row.version,
    readingTimeMinutes,
    previewTruncated,
    likeCount: row.likeCount,
    likedByMe,
    bookmarkCount: row.bookmarkCount,
    bookmarkedByMe,
    commentCount: row.commentCount,
    repostCount: row.repostCount,
    viewCount: row.viewCount,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    author,
  };
}
