import { and, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import { hasStaffAccess, isSuperAdminRole } from "@starter/shared/permissions";
import type {
  AdminBookReviewModerationRowDto,
  AdminContentReportRowDto,
  AdminCreatorPostModerationRowDto,
  AdminModerationSummaryDto,
  AdminPaginatedResponse,
  AdminParagraphCommentModerationRowDto,
} from "@starter/shared/types";
import type {
  AdminContentReportsQuery,
  AdminDrmManualFreezeInput,
  AdminModerationQuery,
  AdminModerationReasonInput,
  AdminResolveContentReportInput,
  AdminUnpublishFeedItem,
} from "@starter/shared/validators/admin";
import { db } from "../db";
import {
  bookChapters,
  bookHighlights,
  bookReviews,
  books,
  creatorContentReports,
  creatorPostReplies,
  creatorPosts,
  drmReaderSuspensions,
  paragraphComments,
  readingSessions,
  user,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import { escapeLikePattern } from "../lib/sql-utils";
import { recordAdminAudit } from "./admin-audit.service";
import type { AdminActorContext } from "./admin-economics.service";
import { recalculateBookRating } from "./community.service";

function parseDateFilter(raw?: string, endOfDay = false): Date | undefined {
  if (!raw?.trim()) return undefined;
  const trimmed = raw.trim();
  const iso =
    /^\d{4}-\d{2}-\d{2}$/.test(trimmed) && endOfDay
      ? `${trimmed}T23:59:59.999Z`
      : /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
        ? `${trimmed}T00:00:00.000Z`
        : trimmed;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export async function getAdminModerationSummary(): Promise<AdminModerationSummaryDto> {
  const [
    [openReports],
    [reviews],
    [comments],
    [publishedPosts],
    [postedQuotes],
    [postedSessions],
  ] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(creatorContentReports)
      .where(eq(creatorContentReports.status, "open")),
    db.select({ count: sql<number>`count(*)::int` }).from(bookReviews),
    db.select({ count: sql<number>`count(*)::int` }).from(paragraphComments),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(creatorPosts)
      .where(eq(creatorPosts.status, "published")),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(bookHighlights)
      .where(eq(bookHighlights.isPosted, true)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(readingSessions)
      .where(eq(readingSessions.isPosted, true)),
  ]);

  return {
    openReportsCount: Number(openReports?.count ?? 0),
    reviewsCount: Number(reviews?.count ?? 0),
    commentsCount: Number(comments?.count ?? 0),
    publishedFeedCount:
      Number(publishedPosts?.count ?? 0) +
      Number(postedQuotes?.count ?? 0) +
      Number(postedSessions?.count ?? 0),
  };
}

export async function listAdminContentReports(
  query: AdminContentReportsQuery,
): Promise<AdminPaginatedResponse<AdminContentReportRowDto>> {
  const conditions = [];
  if (query.status !== "all") {
    conditions.push(eq(creatorContentReports.status, query.status));
  }
  if (query.targetType !== "all") {
    conditions.push(eq(creatorContentReports.targetType, query.targetType));
  }
  if (query.search?.trim()) {
    const pattern = `%${escapeLikePattern(query.search.trim())}%`;
    conditions.push(
      or(
        ilike(creatorContentReports.reason, pattern),
        ilike(creatorContentReports.details, pattern),
        ilike(user.name, pattern),
        ilike(user.username, pattern),
        ilike(user.email, pattern),
      )!,
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(creatorContentReports)
      .innerJoin(user, eq(creatorContentReports.reporterUserId, user.id))
      .where(whereClause),
    db
      .select({
        report: creatorContentReports,
        reporterName: user.name,
        reporterUsername: user.username,
        reporterEmail: user.email,
        reporterAvatarUrl: user.image,
      })
      .from(creatorContentReports)
      .innerJoin(user, eq(creatorContentReports.reporterUserId, user.id))
      .where(whereClause)
      .orderBy(
        desc(creatorContentReports.createdAt),
        desc(creatorContentReports.id),
      )
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const postIds = rows
    .filter((r) => r.report.targetType === "post")
    .map((r) => r.report.targetId);
  const replyIds = rows
    .filter((r) => r.report.targetType === "reply")
    .map((r) => r.report.targetId);
  const quoteIds = rows
    .filter((r) => r.report.targetType === "quote")
    .map((r) => r.report.targetId);
  const sessionIds = rows
    .filter((r) => r.report.targetType === "session")
    .map((r) => r.report.targetId);
  const resolverIds = Array.from(
    new Set(
      rows
        .map((r) => r.report.resolvedByUserId)
        .filter((id): id is string => Boolean(id)),
    ),
  );

  type TargetSnapshot = {
    preview: string | null;
    status: string | null;
    authorUserId: string | null;
    authorName: string | null;
    authorUsername: string | null;
    authorAvatarUrl: string | null;
  };
  const targetMap = new Map<string, TargetSnapshot>();
  const resolverMap = new Map<string, string>();

  const [postRows, replyRows, quoteRows, sessionRows, resolverRows] =
    await Promise.all([
      postIds.length > 0
        ? db
            .select({
              id: creatorPosts.id,
              title: creatorPosts.title,
              excerpt: creatorPosts.excerpt,
              bodyText: creatorPosts.bodyText,
              status: creatorPosts.status,
              authorUserId: creatorPosts.authorUserId,
              authorName: user.name,
              authorUsername: user.username,
              authorAvatarUrl: user.image,
            })
            .from(creatorPosts)
            .innerJoin(user, eq(creatorPosts.authorUserId, user.id))
            .where(inArray(creatorPosts.id, postIds))
        : Promise.resolve([]),
      replyIds.length > 0
        ? db
            .select({
              id: creatorPostReplies.id,
              bodyText: creatorPostReplies.bodyText,
              authorUserId: creatorPostReplies.authorUserId,
              authorName: user.name,
              authorUsername: user.username,
              authorAvatarUrl: user.image,
            })
            .from(creatorPostReplies)
            .innerJoin(user, eq(creatorPostReplies.authorUserId, user.id))
            .where(inArray(creatorPostReplies.id, replyIds))
        : Promise.resolve([]),
      quoteIds.length > 0
        ? db
            .select({
              id: bookHighlights.id,
              selectedText: bookHighlights.selectedText,
              postCaption: bookHighlights.postCaption,
              isPosted: bookHighlights.isPosted,
              authorUserId: bookHighlights.userId,
              authorName: user.name,
              authorUsername: user.username,
              authorAvatarUrl: user.image,
            })
            .from(bookHighlights)
            .innerJoin(user, eq(bookHighlights.userId, user.id))
            .where(inArray(bookHighlights.id, quoteIds))
        : Promise.resolve([]),
      sessionIds.length > 0
        ? db
            .select({
              id: readingSessions.id,
              title: readingSessions.title,
              note: readingSessions.note,
              isPosted: readingSessions.isPosted,
              authorUserId: readingSessions.userId,
              authorName: user.name,
              authorUsername: user.username,
              authorAvatarUrl: user.image,
            })
            .from(readingSessions)
            .innerJoin(user, eq(readingSessions.userId, user.id))
            .where(inArray(readingSessions.id, sessionIds))
        : Promise.resolve([]),
      resolverIds.length > 0
        ? db
            .select({ id: user.id, name: user.name })
            .from(user)
            .where(inArray(user.id, resolverIds))
        : Promise.resolve([]),
    ]);

  for (const r of postRows) {
    targetMap.set(`post:${r.id}`, {
      preview: r.title || r.excerpt || r.bodyText?.slice(0, 220) || null,
      status: r.status,
      authorUserId: r.authorUserId,
      authorName: r.authorName,
      authorUsername: r.authorUsername ?? null,
      authorAvatarUrl: r.authorAvatarUrl ?? null,
    });
  }
  for (const r of replyRows) {
    targetMap.set(`reply:${r.id}`, {
      preview: r.bodyText.slice(0, 220),
      status: "published",
      authorUserId: r.authorUserId,
      authorName: r.authorName,
      authorUsername: r.authorUsername ?? null,
      authorAvatarUrl: r.authorAvatarUrl ?? null,
    });
  }
  for (const r of quoteRows) {
    targetMap.set(`quote:${r.id}`, {
      preview: (r.postCaption || r.selectedText).slice(0, 220),
      status: r.isPosted ? "published" : "unpublished",
      authorUserId: r.authorUserId,
      authorName: r.authorName,
      authorUsername: r.authorUsername ?? null,
      authorAvatarUrl: r.authorAvatarUrl ?? null,
    });
  }
  for (const r of sessionRows) {
    targetMap.set(`session:${r.id}`, {
      preview: (r.title || r.note || "Sesi baca dibagikan").slice(0, 220),
      status: r.isPosted ? "published" : "unpublished",
      authorUserId: r.authorUserId,
      authorName: r.authorName,
      authorUsername: r.authorUsername ?? null,
      authorAvatarUrl: r.authorAvatarUrl ?? null,
    });
  }
  for (const r of resolverRows) {
    resolverMap.set(r.id, r.name);
  }

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(
      ({
        report,
        reporterName,
        reporterUsername,
        reporterEmail,
        reporterAvatarUrl,
      }) => {
        const snap = targetMap.get(`${report.targetType}:${report.targetId}`);
        return {
          id: report.id,
          targetType:
            report.targetType as AdminContentReportRowDto["targetType"],
          targetId: report.targetId,
          targetPreview: snap?.preview ?? null,
          targetStatus: snap?.status ?? "deleted",
          targetAuthorUserId: snap?.authorUserId ?? null,
          targetAuthorName: snap?.authorName ?? null,
          targetAuthorUsername: snap?.authorUsername ?? null,
          targetAuthorAvatarUrl: snap?.authorAvatarUrl ?? null,
          reporterUserId: report.reporterUserId,
          reporterName,
          reporterUsername: reporterUsername ?? null,
          reporterEmail,
          reporterAvatarUrl: reporterAvatarUrl ?? null,
          reason: report.reason,
          details: report.details ?? null,
          status: report.status as AdminContentReportRowDto["status"],
          resolutionNote: report.resolutionNote ?? null,
          resolvedByName: report.resolvedByUserId
            ? (resolverMap.get(report.resolvedByUserId) ?? null)
            : null,
          resolvedAt: report.resolvedAt
            ? report.resolvedAt.toISOString()
            : null,
          createdAt: report.createdAt.toISOString(),
        };
      },
    ),
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + rows.length < total,
    },
  };
}

export async function resolveAdminContentReport(
  actor: AdminActorContext,
  reportId: string,
  input: AdminResolveContentReportInput,
): Promise<{ id: string; status: string; targetActionTaken: boolean }> {
  return db.transaction(async (tx) => {
    const [report] = await tx
      .select()
      .from(creatorContentReports)
      .where(eq(creatorContentReports.id, reportId))
      .for("update")
      .limit(1);

    if (!report) {
      throw new HttpError(
        404,
        "CONTENT_REPORT_NOT_FOUND",
        "Laporan konten tidak ditemukan.",
      );
    }

    if (report.status !== "open") {
      throw new HttpError(
        409,
        "REPORT_ALREADY_RESOLVED",
        "Laporan konten ini sudah diselesaikan sebelumnya.",
      );
    }

    const now = new Date();
    let targetActionTaken = false;

    if (input.status === "resolved" && input.actionOnTarget === "unpublish") {
      if (report.targetType === "post") {
        const [updatedPost] = await tx
          .update(creatorPosts)
          .set({
            status: "unpublished",
            moderatedAt: now,
            moderatedByUserId: actor.id,
            updatedAt: now,
          })
          .where(
            and(
              eq(creatorPosts.id, report.targetId),
              eq(creatorPosts.status, "published"),
            ),
          )
          .returning({ id: creatorPosts.id });
        targetActionTaken = Boolean(updatedPost);
      } else if (report.targetType === "quote") {
        const [updatedQuote] = await tx
          .update(bookHighlights)
          .set({
            isPosted: false,
            postedAt: null,
            moderatedAt: now,
            moderatedByUserId: actor.id,
          })
          .where(
            and(
              eq(bookHighlights.id, report.targetId),
              eq(bookHighlights.isPosted, true),
            ),
          )
          .returning({ id: bookHighlights.id });
        targetActionTaken = Boolean(updatedQuote);
      } else if (report.targetType === "session") {
        const [updatedSession] = await tx
          .update(readingSessions)
          .set({
            isPosted: false,
            postedAt: null,
            moderatedAt: now,
            moderatedByUserId: actor.id,
          })
          .where(
            and(
              eq(readingSessions.id, report.targetId),
              eq(readingSessions.isPosted, true),
            ),
          )
          .returning({ id: readingSessions.id });
        targetActionTaken = Boolean(updatedSession);
      } else if (report.targetType === "reply") {
        const [deletedReply] = await tx
          .delete(creatorPostReplies)
          .where(eq(creatorPostReplies.id, report.targetId))
          .returning({
            id: creatorPostReplies.id,
            postId: creatorPostReplies.postId,
            targetType: creatorPostReplies.targetType,
          });
        if (deletedReply) {
          targetActionTaken = true;
          if (
            deletedReply.targetType === "note" ||
            deletedReply.targetType === "article"
          ) {
            await tx
              .update(creatorPosts)
              .set({
                commentCount: sql`GREATEST(${creatorPosts.commentCount} - 1, 0)`,
              })
              .where(eq(creatorPosts.id, deletedReply.postId));
          }
        }
      }
    }

    await tx
      .update(creatorContentReports)
      .set({
        status: input.status,
        resolvedByUserId: actor.id,
        resolutionNote: input.resolutionNote,
        resolvedAt: now,
      })
      .where(eq(creatorContentReports.id, reportId));

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action:
          input.status === "resolved"
            ? "moderation.report.resolve"
            : "moderation.report.dismiss",
        targetType: "creator_content_report",
        targetId: reportId,
        reason: input.resolutionNote,
        metadata: {
          contentTargetType: report.targetType,
          contentTargetId: report.targetId,
          actionOnTarget: input.actionOnTarget,
          targetActionTaken,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return { id: reportId, status: input.status, targetActionTaken };
  });
}

export async function listAdminBookReviews(
  query: AdminModerationQuery,
): Promise<AdminPaginatedResponse<AdminBookReviewModerationRowDto>> {
  const conditions = [];
  if (query.search?.trim()) {
    const pattern = `%${escapeLikePattern(query.search.trim())}%`;
    conditions.push(
      or(
        ilike(bookReviews.content, pattern),
        ilike(books.title, pattern),
        ilike(user.name, pattern),
        ilike(user.username, pattern),
      )!,
    );
  }
  if (query.maxRating !== undefined) {
    conditions.push(lte(bookReviews.ratingHalfSteps, query.maxRating * 2));
  }
  const fromDate = parseDateFilter(query.from, false);
  const toDate = parseDateFilter(query.to, true);
  if (fromDate) conditions.push(gte(bookReviews.createdAt, fromDate));
  if (toDate) conditions.push(lte(bookReviews.createdAt, toDate));

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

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
        bookCoverUrl: books.coverUrl,
        userName: user.name,
        userUsername: user.username,
        userEmail: user.email,
        userAvatarUrl: user.image,
      })
      .from(bookReviews)
      .innerJoin(books, eq(bookReviews.bookId, books.id))
      .innerJoin(user, eq(bookReviews.userId, user.id))
      .where(whereClause)
      .orderBy(desc(bookReviews.createdAt), desc(bookReviews.id))
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(
      ({
        review,
        bookTitle,
        bookSlug,
        bookCoverUrl,
        userName,
        userUsername,
        userEmail,
        userAvatarUrl,
      }) => ({
        id: review.id,
        bookId: review.bookId,
        bookTitle,
        bookSlug,
        bookCoverUrl: bookCoverUrl ?? null,
        userId: review.userId,
        userName,
        userUsername: userUsername ?? null,
        userEmail,
        userAvatarUrl: userAvatarUrl ?? null,
        ratingHalfSteps: review.ratingHalfSteps,
        editionTierReviewed: review.editionTierReviewed,
        isVerifiedReader: review.isVerifiedReader,
        content: review.content,
        createdAt: review.createdAt.toISOString(),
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

export async function deleteAdminBookReview(
  actor: AdminActorContext,
  reviewId: string,
  input: AdminModerationReasonInput,
): Promise<{ deleted: boolean; bookId: string }> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        id: bookReviews.id,
        bookId: bookReviews.bookId,
      })
      .from(bookReviews)
      .where(eq(bookReviews.id, reviewId))
      .limit(1);

    if (!existing) {
      throw new HttpError(404, "REVIEW_NOT_FOUND", "Ulasan tidak ditemukan.");
    }

    // Serialize rating recalculations per book to prevent lost updates under concurrent deletes/creates.
    await tx
      .select({ id: books.id })
      .from(books)
      .where(eq(books.id, existing.bookId))
      .for("update")
      .limit(1);

    const [deleted] = await tx
      .delete(bookReviews)
      .where(eq(bookReviews.id, reviewId))
      .returning({
        id: bookReviews.id,
        bookId: bookReviews.bookId,
        userId: bookReviews.userId,
        ratingHalfSteps: bookReviews.ratingHalfSteps,
        content: bookReviews.content,
      });

    if (!deleted) {
      throw new HttpError(404, "REVIEW_NOT_FOUND", "Ulasan tidak ditemukan.");
    }

    const { ratingAvg, ratingCount } = await recalculateBookRating(
      tx,
      deleted.bookId,
    );

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "moderation.review.delete",
        targetType: "book_review",
        targetId: reviewId,
        reason: input.reason,
        metadata: {
          bookId: deleted.bookId,
          authorUserId: deleted.userId,
          deletedRatingHalfSteps: deleted.ratingHalfSteps,
          contentSnippet: deleted.content.slice(0, 140),
          recalculatedRatingAvg: ratingAvg,
          recalculatedRatingCount: ratingCount,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return { deleted: true, bookId: deleted.bookId };
  });
}

export async function listAdminParagraphComments(
  query: AdminModerationQuery,
): Promise<AdminPaginatedResponse<AdminParagraphCommentModerationRowDto>> {
  const conditions = [];
  if (query.search?.trim()) {
    const pattern = `%${escapeLikePattern(query.search.trim())}%`;
    conditions.push(
      or(
        ilike(paragraphComments.content, pattern),
        ilike(books.title, pattern),
        ilike(user.name, pattern),
        ilike(user.username, pattern),
      )!,
    );
  }
  const fromDate = parseDateFilter(query.from, false);
  const toDate = parseDateFilter(query.to, true);
  if (fromDate) conditions.push(gte(paragraphComments.createdAt, fromDate));
  if (toDate) conditions.push(lte(paragraphComments.createdAt, toDate));

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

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
        chapterNumber: bookChapters.chapterNumber,
        chapterTitle: bookChapters.titleId,
        bookId: books.id,
        bookSlug: books.slug,
        bookCoverUrl: books.coverUrl,
        bookTitle: books.title,
        userName: user.name,
        userUsername: user.username,
        userEmail: user.email,
        userAvatarUrl: user.image,
      })
      .from(paragraphComments)
      .innerJoin(bookChapters, eq(paragraphComments.chapterId, bookChapters.id))
      .innerJoin(books, eq(bookChapters.bookId, books.id))
      .innerJoin(user, eq(paragraphComments.userId, user.id))
      .where(whereClause)
      .orderBy(desc(paragraphComments.createdAt), desc(paragraphComments.id))
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(
      ({
        comment,
        chapterNumber,
        chapterTitle,
        bookId,
        bookSlug,
        bookCoverUrl,
        bookTitle,
        userName,
        userUsername,
        userEmail,
        userAvatarUrl,
      }) => ({
        id: comment.id,
        bookId,
        bookSlug,
        bookCoverUrl: bookCoverUrl ?? null,
        chapterId: comment.chapterId,
        chapterNumber,
        chapterTitle,
        bookTitle,
        paragraphIndex: comment.paragraphIndex,
        userId: comment.userId,
        userName,
        userUsername: userUsername ?? null,
        userEmail,
        userAvatarUrl: userAvatarUrl ?? null,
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
    const [deleted] = await tx
      .delete(paragraphComments)
      .where(eq(paragraphComments.id, commentId))
      .returning({
        id: paragraphComments.id,
        userId: paragraphComments.userId,
        chapterId: paragraphComments.chapterId,
        paragraphIndex: paragraphComments.paragraphIndex,
        content: paragraphComments.content,
      });

    if (!deleted) {
      throw new HttpError(
        404,
        "COMMENT_NOT_FOUND",
        "Komentar paragraf tidak ditemukan.",
      );
    }

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "moderation.comment.delete",
        targetType: "paragraph_comment",
        targetId: commentId,
        reason: input.reason,
        metadata: {
          authorUserId: deleted.userId,
          chapterId: deleted.chapterId,
          paragraphIndex: deleted.paragraphIndex,
          contentSnippet: deleted.content.slice(0, 140),
        },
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
  const postKind = query.postKind ?? "all";
  const searchTerm = query.search?.trim() || "";
  const pattern = searchTerm ? `%${escapeLikePattern(searchTerm)}%` : null;
  const fromDate = parseDateFilter(query.from, false);
  const toDate = parseDateFilter(query.to, true);

  const includeNotes = postKind === "all" || postKind === "note";
  const includeArticles = postKind === "all" || postKind === "article";
  const includeCreatorPosts = includeNotes || includeArticles;
  const includeQuotes = postKind === "all" || postKind === "quote";
  const includeSessions = postKind === "all" || postKind === "session";

  // Fetch bounded slices per source to support deterministic merged pagination without unbounded memory.
  const sliceSize = query.offset + query.limit;

  const creatorConds = [eq(creatorPosts.status, "published")];
  if (includeNotes && !includeArticles) {
    creatorConds.push(eq(creatorPosts.postType, "note"));
  } else if (includeArticles && !includeNotes) {
    creatorConds.push(eq(creatorPosts.postType, "article"));
  }
  if (pattern) {
    creatorConds.push(
      or(
        ilike(creatorPosts.title, pattern),
        ilike(creatorPosts.excerpt, pattern),
        ilike(creatorPosts.bodyText, pattern),
        ilike(user.name, pattern),
        ilike(user.username, pattern),
      )!,
    );
  }
  if (fromDate) creatorConds.push(gte(creatorPosts.createdAt, fromDate));
  if (toDate) creatorConds.push(lte(creatorPosts.createdAt, toDate));
  const creatorWhere = and(...creatorConds);

  const quoteConds = [eq(bookHighlights.isPosted, true)];
  if (pattern) {
    quoteConds.push(
      or(
        ilike(bookHighlights.selectedText, pattern),
        ilike(bookHighlights.postCaption, pattern),
        ilike(books.title, pattern),
        ilike(user.name, pattern),
        ilike(user.username, pattern),
      )!,
    );
  }
  if (fromDate) quoteConds.push(gte(bookHighlights.createdAt, fromDate));
  if (toDate) quoteConds.push(lte(bookHighlights.createdAt, toDate));
  const quoteWhere = and(...quoteConds);

  const sessionConds = [eq(readingSessions.isPosted, true)];
  if (pattern) {
    sessionConds.push(
      or(
        ilike(readingSessions.title, pattern),
        ilike(readingSessions.note, pattern),
        ilike(books.title, pattern),
        ilike(user.name, pattern),
        ilike(user.username, pattern),
      )!,
    );
  }
  if (fromDate) sessionConds.push(gte(readingSessions.createdAt, fromDate));
  if (toDate) sessionConds.push(lte(readingSessions.createdAt, toDate));
  const sessionWhere = and(...sessionConds);

  const [
    creatorCount,
    creatorRows,
    quoteCount,
    quoteRows,
    sessionCount,
    sessionRows,
  ] = await Promise.all([
    includeCreatorPosts
      ? db
          .select({ count: sql<number>`count(*)::int` })
          .from(creatorPosts)
          .innerJoin(user, eq(creatorPosts.authorUserId, user.id))
          .where(creatorWhere)
      : Promise.resolve([{ count: 0 }]),
    includeCreatorPosts
      ? db
          .select({
            post: creatorPosts,
            bookTitle: books.title,
            bookSlug: books.slug,
            bookCoverUrl: books.coverUrl,
            authorName: user.name,
            authorUsername: user.username,
            authorAvatarUrl: user.image,
            authorStatus: user.authorStatus,
          })
          .from(creatorPosts)
          .innerJoin(user, eq(creatorPosts.authorUserId, user.id))
          .leftJoin(books, eq(creatorPosts.quotedBookId, books.id))
          .where(creatorWhere)
          .orderBy(desc(creatorPosts.createdAt), desc(creatorPosts.id))
          .limit(sliceSize)
      : Promise.resolve([]),
    includeQuotes
      ? db
          .select({ count: sql<number>`count(*)::int` })
          .from(bookHighlights)
          .innerJoin(user, eq(bookHighlights.userId, user.id))
          .innerJoin(books, eq(bookHighlights.bookId, books.id))
          .where(quoteWhere)
      : Promise.resolve([{ count: 0 }]),
    includeQuotes
      ? db
          .select({
            highlight: bookHighlights,
            bookTitle: books.title,
            bookSlug: books.slug,
            bookCoverUrl: books.coverUrl,
            authorName: user.name,
            authorUsername: user.username,
            authorAvatarUrl: user.image,
            authorStatus: user.authorStatus,
          })
          .from(bookHighlights)
          .innerJoin(user, eq(bookHighlights.userId, user.id))
          .innerJoin(books, eq(bookHighlights.bookId, books.id))
          .where(quoteWhere)
          .orderBy(desc(bookHighlights.createdAt), desc(bookHighlights.id))
          .limit(sliceSize)
      : Promise.resolve([]),
    includeSessions
      ? db
          .select({ count: sql<number>`count(*)::int` })
          .from(readingSessions)
          .innerJoin(user, eq(readingSessions.userId, user.id))
          .innerJoin(books, eq(readingSessions.bookId, books.id))
          .where(sessionWhere)
      : Promise.resolve([{ count: 0 }]),
    includeSessions
      ? db
          .select({
            session: readingSessions,
            bookTitle: books.title,
            bookSlug: books.slug,
            bookCoverUrl: books.coverUrl,
            authorName: user.name,
            authorUsername: user.username,
            authorAvatarUrl: user.image,
            authorStatus: user.authorStatus,
          })
          .from(readingSessions)
          .innerJoin(user, eq(readingSessions.userId, user.id))
          .innerJoin(books, eq(readingSessions.bookId, books.id))
          .where(sessionWhere)
          .orderBy(desc(readingSessions.createdAt), desc(readingSessions.id))
          .limit(sliceSize)
      : Promise.resolve([]),
  ]);

  const merged: Array<{
    sortTs: number;
    row: AdminCreatorPostModerationRowDto;
  }> = [];

  for (const {
    post,
    bookTitle,
    bookSlug,
    bookCoverUrl,
    authorName,
    authorUsername,
    authorAvatarUrl,
    authorStatus,
  } of creatorRows) {
    merged.push({
      sortTs: post.createdAt.getTime(),
      row: {
        id: post.id,
        kind: "creator_post",
        postType: post.postType,
        status: post.status,
        title: post.title ?? null,
        excerpt: post.excerpt ?? post.bodyText?.slice(0, 260) ?? null,
        bodyText: post.bodyText ?? null,
        hasSpoiler: post.hasSpoiler,
        bookId: post.quotedBookId ?? null,
        bookTitle: bookTitle ?? null,
        bookSlug: bookSlug ?? null,
        bookCoverUrl: bookCoverUrl ?? null,
        authorUserId: post.authorUserId,
        authorName,
        authorUsername: authorUsername ?? null,
        authorAvatarUrl: authorAvatarUrl ?? null,
        authorIsVerified: authorStatus === "verified",
        createdAt: post.createdAt.toISOString(),
      },
    });
  }

  for (const {
    highlight,
    bookTitle,
    bookSlug,
    bookCoverUrl,
    authorName,
    authorUsername,
    authorAvatarUrl,
    authorStatus,
  } of quoteRows) {
    const ts = highlight.postedAt ?? highlight.createdAt;
    merged.push({
      sortTs: ts.getTime(),
      row: {
        id: highlight.id,
        kind: "quote",
        postType: "quote",
        status: "published",
        title: `Kutipan · ${bookTitle}`,
        excerpt: (highlight.postCaption || highlight.selectedText).slice(
          0,
          260,
        ),
        bodyText: highlight.postCaption
          ? `${highlight.postCaption}\n\n"${highlight.selectedText}"`
          : `"${highlight.selectedText}"`,
        hasSpoiler: false,
        bookId: highlight.bookId,
        bookTitle,
        bookSlug,
        bookCoverUrl: bookCoverUrl ?? null,
        authorUserId: highlight.userId,
        authorName,
        authorUsername: authorUsername ?? null,
        authorAvatarUrl: authorAvatarUrl ?? null,
        authorIsVerified: authorStatus === "verified",
        createdAt: ts.toISOString(),
      },
    });
  }

  for (const {
    session,
    bookTitle,
    bookSlug,
    bookCoverUrl,
    authorName,
    authorUsername,
    authorAvatarUrl,
    authorStatus,
  } of sessionRows) {
    const ts = session.postedAt ?? session.createdAt;
    const mins = Math.max(1, Math.round(session.durationSeconds / 60));
    merged.push({
      sortTs: ts.getTime(),
      row: {
        id: session.id,
        kind: "session",
        postType: "session",
        status: "published",
        title: session.title || `Sesi Baca · ${bookTitle}`,
        excerpt:
          session.note?.slice(0, 260) ??
          `Membaca ${session.pagesRead} halaman selama ${mins} menit.`,
        bodyText:
          session.note ??
          `Membaca ${session.pagesRead} halaman (${session.avgWpm} KPM) selama ${mins} menit.`,
        hasSpoiler: false,
        bookId: session.bookId,
        bookTitle,
        bookSlug,
        bookCoverUrl: bookCoverUrl ?? null,
        authorUserId: session.userId,
        authorName,
        authorUsername: authorUsername ?? null,
        authorAvatarUrl: authorAvatarUrl ?? null,
        authorIsVerified: authorStatus === "verified",
        createdAt: ts.toISOString(),
      },
    });
  }

  merged.sort((a, b) => {
    if (b.sortTs !== a.sortTs) return b.sortTs - a.sortTs;
    return b.row.id.localeCompare(a.row.id);
  });

  const total =
    Number(creatorCount[0]?.count ?? 0) +
    Number(quoteCount[0]?.count ?? 0) +
    Number(sessionCount[0]?.count ?? 0);
  const pageItems = merged
    .slice(query.offset, query.offset + query.limit)
    .map((m) => m.row);

  return {
    data: pageItems,
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + pageItems.length < total,
    },
  };
}

export async function unpublishAdminFeedItem(
  actor: AdminActorContext,
  itemId: string,
  input: AdminUnpublishFeedItem,
): Promise<{ id: string; kind: string; status: "unpublished" }> {
  return db.transaction(async (tx) => {
    const now = new Date();

    if (input.kind === "quote") {
      const [existing] = await tx
        .select({
          id: bookHighlights.id,
          userId: bookHighlights.userId,
          isPosted: bookHighlights.isPosted,
        })
        .from(bookHighlights)
        .where(eq(bookHighlights.id, itemId))
        .for("update")
        .limit(1);

      if (!existing) {
        throw new HttpError(
          404,
          "POST_NOT_FOUND",
          "Kutipan feed tidak ditemukan.",
        );
      }
      if (!existing.isPosted) {
        throw new HttpError(
          409,
          "POST_NOT_PUBLISHED",
          "Kutipan ini sudah tidak tayang di feed publik.",
        );
      }

      await tx
        .update(bookHighlights)
        .set({
          isPosted: false,
          postedAt: null,
          moderatedAt: now,
          moderatedByUserId: actor.id,
        })
        .where(eq(bookHighlights.id, itemId));

      await recordAdminAudit(
        {
          actorUserId: actor.id,
          actorName: actor.name ?? null,
          actorEmail: actor.email ?? null,
          actorRole: actor.role,
          action: "moderation.quote.unpublish",
          targetType: "book_highlight",
          targetId: itemId,
          reason: input.reason,
          metadata: { authorUserId: existing.userId },
          reqId: actor.reqId ?? null,
          ipAddress: actor.ipAddress ?? null,
        },
        tx,
      );

      return { id: itemId, kind: "quote", status: "unpublished" };
    }

    if (input.kind === "session") {
      const [existing] = await tx
        .select({
          id: readingSessions.id,
          userId: readingSessions.userId,
          isPosted: readingSessions.isPosted,
        })
        .from(readingSessions)
        .where(eq(readingSessions.id, itemId))
        .for("update")
        .limit(1);

      if (!existing) {
        throw new HttpError(
          404,
          "POST_NOT_FOUND",
          "Postingan sesi baca tidak ditemukan.",
        );
      }
      if (!existing.isPosted) {
        throw new HttpError(
          409,
          "POST_NOT_PUBLISHED",
          "Sesi baca ini sudah tidak tayang di feed publik.",
        );
      }

      await tx
        .update(readingSessions)
        .set({
          isPosted: false,
          postedAt: null,
          moderatedAt: now,
          moderatedByUserId: actor.id,
        })
        .where(eq(readingSessions.id, itemId));

      await recordAdminAudit(
        {
          actorUserId: actor.id,
          actorName: actor.name ?? null,
          actorEmail: actor.email ?? null,
          actorRole: actor.role,
          action: "moderation.session.unpublish",
          targetType: "reading_session",
          targetId: itemId,
          reason: input.reason,
          metadata: { authorUserId: existing.userId },
          reqId: actor.reqId ?? null,
          ipAddress: actor.ipAddress ?? null,
        },
        tx,
      );

      return { id: itemId, kind: "session", status: "unpublished" };
    }

    const [existing] = await tx
      .select({
        id: creatorPosts.id,
        status: creatorPosts.status,
        authorUserId: creatorPosts.authorUserId,
        postType: creatorPosts.postType,
      })
      .from(creatorPosts)
      .where(eq(creatorPosts.id, itemId))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new HttpError(404, "POST_NOT_FOUND", "Postingan tidak ditemukan.");
    }

    if (existing.status !== "published") {
      throw new HttpError(
        409,
        "POST_NOT_PUBLISHED",
        "Postingan ini tidak dalam status tayang.",
      );
    }

    await tx
      .update(creatorPosts)
      .set({
        status: "unpublished",
        moderatedAt: now,
        moderatedByUserId: actor.id,
        updatedAt: now,
      })
      .where(eq(creatorPosts.id, itemId));

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "moderation.post.unpublish",
        targetType: "creator_post",
        targetId: itemId,
        reason: input.reason,
        metadata: {
          previousStatus: existing.status,
          postType: existing.postType,
          authorUserId: existing.authorUserId,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return { id: itemId, kind: "creator_post", status: "unpublished" };
  });
}

export async function unpublishAdminCreatorPost(
  actor: AdminActorContext,
  postId: string,
  input: AdminModerationReasonInput,
): Promise<{ id: string; status: "unpublished" }> {
  const result = await unpublishAdminFeedItem(actor, postId, {
    kind: "creator_post",
    reason: input.reason,
  });
  return { id: result.id, status: result.status };
}

export async function manualFreezeDrmReader(
  actor: AdminActorContext,
  input: AdminDrmManualFreezeInput,
): Promise<{ suspensionId: string; userId: string; status: "suspended" }> {
  if (input.userId === actor.id) {
    throw new HttpError(
      400,
      "SELF_ACTION_FORBIDDEN",
      "Anda tidak dapat membekukan akses E-Reader akun Anda sendiri.",
    );
  }

  return db.transaction(async (tx) => {
    const [targetUser] = await tx
      .select({ id: user.id, role: user.role })
      .from(user)
      .where(eq(user.id, input.userId))
      .for("no key update")
      .limit(1);

    if (!targetUser) {
      throw new HttpError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
    }

    if (isSuperAdminRole(targetUser.role)) {
      throw new HttpError(
        403,
        "FORBIDDEN",
        "Akun Super Admin tidak dapat dibekukan secara manual.",
      );
    }

    if (hasStaffAccess(targetUser.role) && !isSuperAdminRole(actor.role)) {
      throw new HttpError(
        403,
        "FORBIDDEN",
        "Hanya Super Admin yang dapat membekukan akses E-Reader akun staf internal.",
      );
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

    let created: { id: string } | undefined;
    try {
      const [inserted] = await tx
        .insert(drmReaderSuspensions)
        .values({
          userId: input.userId,
          status: "suspended",
          suspensionSource: "manual",
          freezeReason: input.reason,
          cycleNumber: nextCycleNumber,
          triggerCount: 0,
          lastEventType: "api_scrape_anomaly",
          lastBookSlug: input.bookSlug ?? null,
        })
        .returning({ id: drmReaderSuspensions.id });
      created = inserted;
    } catch (err) {
      const code =
        (err as { code?: string; cause?: { code?: string } })?.code ??
        (err as { cause?: { code?: string } })?.cause?.code;
      if (code === "23505") {
        throw new HttpError(
          409,
          "READER_ALREADY_SUSPENDED",
          "Akses E-Reader pengguna ini sudah dalam status dibekukan.",
        );
      }
      throw err;
    }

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
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "drm.reader.manual_freeze",
        targetType: "drm_suspension",
        targetId: created.id,
        reason: input.reason,
        metadata: {
          targetUserId: input.userId,
          suspensionId: created.id,
          suspensionSource: "manual",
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
