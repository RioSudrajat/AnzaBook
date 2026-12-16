import { and, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { hasStaffAccess } from "@starter/shared/permissions";
import type { CreatorPostDto } from "@starter/shared/types";
import { db } from "../db";
import {
  books,
  creatorPostLikes,
  creatorPosts,
  memberships,
  readingSpots,
  user,
  userBlocks,
} from "../db/schema";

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
  rows: Array<typeof creatorPosts.$inferSelect>,
  viewerContext?: {
    viewerUserId?: string | null;
    viewerHasPaidAccess?: boolean;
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

  const authorMap = new Map(authors.map((a) => [a.id, a]));
  const bookMap = new Map(quotedBooks.map((b) => [b.id, b]));
  const spotMap = new Map(taggedSpots.map((s) => [s.id, s]));
  const likedKeySet = new Set(
    viewerLikes.map((l) => `${l.targetType}:${l.postId}`),
  );

  return rows.map((row) => {
    const author = authorMap.get(row.authorUserId) ?? {
      id: row.authorUserId,
      name: "Pembaca AnzaBook",
      username: null,
      image: null,
      authorStatus: "none" as const,
    };
    const quotedBook = row.quotedBookId
      ? (bookMap.get(row.quotedBookId) ?? null)
      : null;
    const spot = row.spotId ? (spotMap.get(row.spotId) ?? null) : null;

    const mediaUrls =
      Array.isArray(row.mediaUrls) && row.mediaUrls.length > 0
        ? row.mediaUrls
        : row.coverUrl
          ? [row.coverUrl]
          : [];

    const isPaywalled =
      row.accessTier === "paid" &&
      viewerContext !== undefined &&
      viewerContext.viewerUserId !== row.authorUserId &&
      !viewerContext.viewerHasPaidAccess;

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
      mediaUrls: isPaywalled ? [] : mediaUrls,
      bodyText: isPaywalled ? "" : row.bodyText,
      bodyJson: isPaywalled ? null : (row.bodyJson ?? null),
      topicTag: row.topicTag ?? null,
      quoteText: row.quoteText ?? null,
      quotedBookId: row.quotedBookId ?? null,
      quotedBook,
      spotId: row.spotId ?? null,
      spot,
      hasSpoiler: row.hasSpoiler,
      likeCount: row.likeCount,
      likedByMe: viewerUserId
        ? likedKeySet.has(`${row.postType}:${row.id}`)
        : false,
      commentCount: row.commentCount,
      repostCount: row.repostCount,
      publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      author,
    };
  });
}
