import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import type {
  AdminBookReviewModerationRowDto,
  AdminCreatorPostModerationRowDto,
  AdminPaginatedResponse,
  AdminParagraphCommentModerationRowDto,
} from "@starter/shared/types";
import type {
  AdminDrmManualFreezeInput,
  AdminModerationQuery,
  AdminModerationReasonInput,
} from "@starter/shared/validators/admin";
import { db } from "../db";
import {
  bookChapters,
  bookReviews,
  books,
  creatorPosts,
  drmReaderSuspensions,
  paragraphComments,
  user,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import { recordAdminAudit } from "./admin-audit.service";
import type { AdminActorContext } from "./admin-economics.service";

export async function listAdminBookReviews(
  query: AdminModerationQuery,
): Promise<AdminPaginatedResponse<AdminBookReviewModerationRowDto>> {
  const whereClause = query.search?.trim()
    ? or(
        ilike(bookReviews.content, `%${query.search.trim()}%`),
        ilike(books.title, `%${query.search.trim()}%`),
        ilike(user.name, `%${query.search.trim()}%`),
      )
    : undefined;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(bookReviews)
      .innerJoin(books, eq(bookReviews.bookId, books.id))
      .innerJoin(user, eq(bookReviews.userId, user.id))
      .where(whereClause),
    db
      .select({
        review: bookReviews,
        bookTitle: books.title,
        bookSlug: books.slug,
        userName: user.name,
        userEmail: user.email,
      })
      .from(bookReviews)
      .innerJoin(books, eq(bookReviews.bookId, books.id))
      .innerJoin(user, eq(bookReviews.userId, user.id))
      .where(whereClause)
      .orderBy(desc(bookReviews.createdAt))
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(({ review, bookTitle, bookSlug, userName, userEmail }) => ({
      id: review.id,
      bookId: review.bookId,
      bookTitle,
      bookSlug,
      userId: review.userId,
      userName,
      userEmail,
      ratingHalfSteps: review.ratingHalfSteps,
      content: review.content,
      createdAt: review.createdAt.toISOString(),
    })),
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + rows.length < total,
    },
  };
}

export async function deleteAdminBookReview(
  actor: AdminActorContext,
  reviewId: string,
  input: AdminModerationReasonInput,
): Promise<{ deleted: boolean; bookId: string }> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: bookReviews.id, bookId: bookReviews.bookId })
      .from(bookReviews)
      .where(eq(bookReviews.id, reviewId))
      .limit(1);

    if (!existing) {
      throw new HttpError(404, "REVIEW_NOT_FOUND", "Ulasan tidak ditemukan.");
    }

    await tx.delete(bookReviews).where(eq(bookReviews.id, reviewId));

    // Atomically recalculate book ratingAvg and ratingCount.
    const [agg] = await tx
      .select({
        count: sql<number>`COUNT(*)::int`,
        avgHalf: sql<number>`COALESCE(AVG(${bookReviews.ratingHalfSteps}), 0)::real`,
      })
      .from(bookReviews)
      .where(eq(bookReviews.bookId, existing.bookId));

    const nextCount = agg?.count ?? 0;
    const nextAvg =
      nextCount > 0 ? Number(((agg?.avgHalf ?? 0) / 2).toFixed(2)) : 0;

    await tx
      .update(books)
      .set({
        ratingCount: nextCount,
        ratingAvg: nextAvg,
      })
      .where(eq(books.id, existing.bookId));

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "moderation.review.delete",
        targetType: "book_review",
        targetId: reviewId,
        reason: input.reason,
        metadata: {
          bookId: existing.bookId,
          recalculatedRatingAvg: nextAvg,
          recalculatedRatingCount: nextCount,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return { deleted: true, bookId: existing.bookId };
  });
}

export async function listAdminParagraphComments(
  query: AdminModerationQuery,
): Promise<AdminPaginatedResponse<AdminParagraphCommentModerationRowDto>> {
  const whereClause = query.search?.trim()
    ? or(
        ilike(paragraphComments.content, `%${query.search.trim()}%`),
        ilike(books.title, `%${query.search.trim()}%`),
        ilike(user.name, `%${query.search.trim()}%`),
      )
    : undefined;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(paragraphComments)
      .innerJoin(bookChapters, eq(paragraphComments.chapterId, bookChapters.id))
      .innerJoin(books, eq(bookChapters.bookId, books.id))
      .innerJoin(user, eq(paragraphComments.userId, user.id))
      .where(whereClause),
    db
      .select({
        comment: paragraphComments,
        chapterTitle: bookChapters.titleId,
        bookTitle: books.title,
        userName: user.name,
        userEmail: user.email,
      })
      .from(paragraphComments)
      .innerJoin(bookChapters, eq(paragraphComments.chapterId, bookChapters.id))
      .innerJoin(books, eq(bookChapters.bookId, books.id))
      .innerJoin(user, eq(paragraphComments.userId, user.id))
      .where(whereClause)
      .orderBy(desc(paragraphComments.createdAt))
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(
      ({ comment, chapterTitle, bookTitle, userName, userEmail }) => ({
        id: comment.id,
        chapterId: comment.chapterId,
        chapterTitle,
        bookTitle,
        paragraphIndex: comment.paragraphIndex,
        userId: comment.userId,
        userName,
        userEmail,
        content: comment.content,
        createdAt: comment.createdAt.toISOString(),
      }),
    ),
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + rows.length < total,
    },
  };
}

export async function deleteAdminParagraphComment(
  actor: AdminActorContext,
  commentId: string,
  input: AdminModerationReasonInput,
): Promise<{ deleted: boolean }> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: paragraphComments.id })
      .from(paragraphComments)
      .where(eq(paragraphComments.id, commentId))
      .limit(1);

    if (!existing) {
      throw new HttpError(
        404,
        "COMMENT_NOT_FOUND",
        "Komentar paragraf tidak ditemukan.",
      );
    }

    await tx
      .delete(paragraphComments)
      .where(eq(paragraphComments.id, commentId));

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "moderation.comment.delete",
        targetType: "paragraph_comment",
        targetId: commentId,
        reason: input.reason,
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return { deleted: true };
  });
}

export async function listAdminCreatorPosts(
  query: AdminModerationQuery,
): Promise<AdminPaginatedResponse<AdminCreatorPostModerationRowDto>> {
  const conditions = [eq(creatorPosts.status, "published")];
  if (query.search?.trim()) {
    const pattern = `%${query.search.trim()}%`;
    conditions.push(
      or(
        ilike(creatorPosts.title, pattern),
        ilike(creatorPosts.excerpt, pattern),
        ilike(user.name, pattern),
      )!,
    );
  }
  const whereClause = and(...conditions);

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(creatorPosts)
      .innerJoin(user, eq(creatorPosts.authorUserId, user.id))
      .where(whereClause),
    db
      .select({
        post: creatorPosts,
        authorName: user.name,
        authorUsername: user.username,
      })
      .from(creatorPosts)
      .innerJoin(user, eq(creatorPosts.authorUserId, user.id))
      .where(whereClause)
      .orderBy(desc(creatorPosts.createdAt))
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(({ post, authorName, authorUsername }) => ({
      id: post.id,
      postType: post.postType,
      status: post.status,
      title: post.title ?? null,
      excerpt: post.excerpt ?? null,
      authorUserId: post.authorUserId,
      authorName,
      authorUsername: authorUsername ?? null,
      createdAt: post.createdAt.toISOString(),
    })),
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + rows.length < total,
    },
  };
}

export async function unpublishAdminCreatorPost(
  actor: AdminActorContext,
  postId: string,
  input: AdminModerationReasonInput,
): Promise<{ id: string; status: "unpublished" }> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: creatorPosts.id, status: creatorPosts.status })
      .from(creatorPosts)
      .where(eq(creatorPosts.id, postId))
      .limit(1);

    if (!existing) {
      throw new HttpError(404, "POST_NOT_FOUND", "Postingan tidak ditemukan.");
    }

    await tx
      .update(creatorPosts)
      .set({
        status: "unpublished",
        moderatedAt: new Date(),
        moderatedByUserId: actor.id,
      })
      .where(eq(creatorPosts.id, postId));

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "moderation.post.unpublish",
        targetType: "creator_post",
        targetId: postId,
        reason: input.reason,
        metadata: { previousStatus: existing.status },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return { id: postId, status: "unpublished" };
  });
}

export async function manualFreezeDrmReader(
  actor: AdminActorContext,
  input: AdminDrmManualFreezeInput,
): Promise<{ suspensionId: string; userId: string; status: "suspended" }> {
  return db.transaction(async (tx) => {
    const [targetUser] = await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, input.userId))
      .for("no key update")
      .limit(1);

    if (!targetUser) {
      throw new HttpError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
    }

    const [latestSuspension] = await tx
      .select({
        id: drmReaderSuspensions.id,
        status: drmReaderSuspensions.status,
        cycleNumber: drmReaderSuspensions.cycleNumber,
      })
      .from(drmReaderSuspensions)
      .where(eq(drmReaderSuspensions.userId, input.userId))
      .orderBy(
        desc(drmReaderSuspensions.suspendedAt),
        desc(drmReaderSuspensions.cycleNumber),
      )
      .limit(1);

    if (latestSuspension && latestSuspension.status !== "reinstated") {
      throw new HttpError(
        409,
        "READER_ALREADY_SUSPENDED",
        "Akses E-Reader pengguna ini sudah dalam status dibekukan.",
      );
    }

    const nextCycleNumber = latestSuspension
      ? latestSuspension.cycleNumber + 1
      : 1;

    const [created] = await tx
      .insert(drmReaderSuspensions)
      .values({
        userId: input.userId,
        status: "suspended",
        cycleNumber: nextCycleNumber,
        triggerCount: 7,
        lastEventType: "api_scrape_anomaly",
        lastBookSlug: input.bookSlug ?? null,
        reviewNote: input.reason,
        reviewedByUserId: actor.id,
      })
      .returning({ id: drmReaderSuspensions.id });

    if (!created) {
      throw new HttpError(
        500,
        "DRM_FREEZE_FAILED",
        "Gagal membekukan akses E-Reader.",
      );
    }

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "drm.reader.manual_freeze",
        targetType: "user",
        targetId: input.userId,
        reason: input.reason,
        metadata: {
          suspensionId: created.id,
          cycleNumber: nextCycleNumber,
          bookSlug: input.bookSlug ?? null,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return {
      suspensionId: created.id,
      userId: input.userId,
      status: "suspended",
    };
  });
}
