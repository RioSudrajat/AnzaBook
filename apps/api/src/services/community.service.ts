import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { countContentWords } from "@starter/shared/reading-progress";
import { db } from "../db";
import {
  books,
  bookChapters,
  bookReviews,
  paragraphComments,
  userShelves,
  user,
  bookClaimCodes,
  readingProgress,
  readingSessions,
  publishers,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import {
  getPreviewParagraphCount,
  previewText,
  toBookSummary,
} from "./books.service";
import type {
  CreateParagraphCommentInput,
  CreateReviewInput,
  UpsertShelfInput,
} from "@starter/shared/validators/community";
import type {
  BookReviewDto,
  ParagraphCommentDto,
  ShelfItemDto,
  ShelfStatus,
} from "@starter/shared/types";

export async function upsertShelf(
  userId: string,
  input: UpsertShelfInput,
): Promise<ShelfItemDto> {
  const [row] = await db
    .select({
      book: books,
      publisher: {
        name: publishers.name,
        slug: publishers.slug,
        logoUrl: publishers.logoUrl,
      },
      authorUserImage: user.image,
      authorUsername: user.username,
    })
    .from(books)
    .leftJoin(publishers, eq(books.publisherId, publishers.id))
    .leftJoin(user, eq(books.authorUserId, user.id))
    .where(and(eq(books.id, input.bookId), eq(books.isArchived, false)))
    .limit(1);

  if (!row) throw new HttpError(404, "BOOK_NOT_FOUND", "Buku tidak ditemukan.");
  const { book, publisher, authorUserImage, authorUsername } = row;

  const progressPercent = input.shelfStatus === "finished" ? 100 : 0;
  const [shelfRow] = await db
    .insert(userShelves)
    .values({
      userId,
      bookId: input.bookId,
      shelfStatus: input.shelfStatus,
      favorite: input.favorite ?? false,
      progressPercent,
    })
    .onConflictDoUpdate({
      target: [userShelves.userId, userShelves.bookId],
      set: {
        shelfStatus:
          input.shelfStatus === "want_to_read"
            ? sql`case when ${userShelves.shelfStatus} in ('reading', 'finished') then ${userShelves.shelfStatus} else 'want_to_read' end`
            : input.shelfStatus,
        favorite: input.favorite,
        progressPercent: sql`greatest(${userShelves.progressPercent}, ${progressPercent})`,
      },
    })
    .returning();

  return {
    id: shelfRow.id,
    bookId: shelfRow.bookId,
    book: toBookSummary(book, publisher, authorUserImage, authorUsername),
    shelfStatus: shelfRow.shelfStatus as ShelfStatus,
    favorite: shelfRow.favorite,
    progressPercent: shelfRow.progressPercent,
    updatedAt: shelfRow.updatedAt.toISOString(),
  };
}

export async function removeShelfItem(
  userId: string,
  bookId: string,
): Promise<{ removed: boolean; favorite: boolean }> {
  const [existing] = await db
    .select()
    .from(userShelves)
    .where(and(eq(userShelves.userId, userId), eq(userShelves.bookId, bookId)))
    .limit(1);

  if (!existing) {
    return { removed: false, favorite: false };
  }

  // Keep reading history intact when un-bookmarking a started or finished book.
  if (
    existing.shelfStatus === "reading" ||
    existing.shelfStatus === "finished" ||
    existing.progressPercent > 0
  ) {
    await db
      .update(userShelves)
      .set({ favorite: false })
      .where(
        and(eq(userShelves.userId, userId), eq(userShelves.bookId, bookId)),
      );
    return { removed: false, favorite: false };
  }

  await db
    .delete(userShelves)
    .where(and(eq(userShelves.userId, userId), eq(userShelves.bookId, bookId)));
  return { removed: true, favorite: false };
}

export async function getUserShelves(userId: string): Promise<ShelfItemDto[]> {
  const activity = sql`coalesce(
    (select max(${readingProgress.capturedAt}) from ${readingProgress}
      where ${readingProgress.userId} = ${userShelves.userId} and ${readingProgress.bookId} = ${userShelves.bookId}),
    (select max(${readingSessions.createdAt}) from ${readingSessions}
      where ${readingSessions.userId} = ${userShelves.userId} and ${readingSessions.bookId} = ${userShelves.bookId}),
    ${userShelves.updatedAt}
  )`;
  const previewProgressPercent = sql<number | null>`(
    select case when ${readingProgress.scope} = 'preview'
      then ${readingProgress.lastScrollPercent} end
    from ${readingProgress}
    where ${readingProgress.userId} = ${userShelves.userId}
      and ${readingProgress.bookId} = ${userShelves.bookId}
    order by ${readingProgress.capturedAt} desc, ${readingProgress.scope}
    limit 1
  )`;
  const rows = await db
    .select({
      shelf: userShelves,
      book: books,
      publisher: {
        name: publishers.name,
        slug: publishers.slug,
        logoUrl: publishers.logoUrl,
      },
      authorUserImage: user.image,
      authorUsername: user.username,
      previewProgressPercent,
    })
    .from(userShelves)
    .innerJoin(books, eq(userShelves.bookId, books.id))
    .leftJoin(publishers, eq(books.publisherId, publishers.id))
    .leftJoin(user, eq(books.authorUserId, user.id))
    .where(eq(userShelves.userId, userId))
    .orderBy(desc(activity), userShelves.id);

  const previewBookIds = Array.from(
    new Set(
      rows
        .filter((r) => r.previewProgressPercent != null)
        .map((r) => r.shelf.bookId),
    ),
  );
  const previewWordRatioByBook = new Map<string, number>();
  if (previewBookIds.length > 0) {
    const chaps = await db
      .select({
        bookId: bookChapters.bookId,
        chapterNumber: bookChapters.chapterNumber,
        contentId: bookChapters.contentId,
      })
      .from(bookChapters)
      .where(inArray(bookChapters.bookId, previewBookIds));

    const stats = new Map<
      string,
      { previewWords: number; totalWords: number }
    >();
    for (const ch of chaps) {
      const entry = stats.get(ch.bookId) ?? {
        previewWords: 0,
        totalWords: 0,
      };
      entry.totalWords += countContentWords(ch.contentId);
      if (ch.chapterNumber === 1) {
        const snippet = previewText(
          ch.contentId,
          getPreviewParagraphCount(ch.contentId),
        );
        entry.previewWords = countContentWords(snippet);
      }
      stats.set(ch.bookId, entry);
    }
    for (const [id, entry] of stats) {
      previewWordRatioByBook.set(
        id,
        entry.totalWords > 0
          ? Math.min(1, entry.previewWords / entry.totalWords)
          : 1,
      );
    }
  }

  return rows.map(
    ({
      shelf,
      book,
      publisher,
      authorUserImage,
      authorUsername,
      previewProgressPercent,
    }) => {
      const previewBookPercent =
        previewProgressPercent == null
          ? null
          : Math.round(
              Math.min(100, Math.max(0, previewProgressPercent)) *
                (previewWordRatioByBook.get(shelf.bookId) ?? 1) *
                10,
            ) / 10;

      return {
        id: shelf.id,
        bookId: shelf.bookId,
        book: toBookSummary(book, publisher, authorUserImage, authorUsername),
        shelfStatus: shelf.shelfStatus as ShelfStatus,
        favorite: shelf.favorite,
        progressPercent: shelf.progressPercent,
        previewProgressPercent,
        previewBookPercent,
        updatedAt: shelf.updatedAt.toISOString(),
      };
    },
  );
}

type BookRatingExecutor = Pick<typeof db, "select" | "update">;

/**
 * Recomputes a book's ratingAvg (rounded to 1 decimal) and ratingCount atomically.
 * Callers must hold a row lock on `books` inside the enclosing transaction.
 */
export async function recalculateBookRating(
  tx: BookRatingExecutor,
  bookId: string,
): Promise<{ ratingAvg: number; ratingCount: number }> {
  const [agg] = await tx
    .select({
      count: sql<number>`COUNT(*)::int`,
      avgHalf: sql<number>`COALESCE(AVG(${bookReviews.ratingHalfSteps}), 0)::real`,
    })
    .from(bookReviews)
    .where(eq(bookReviews.bookId, bookId));

  const ratingCount = agg?.count ?? 0;
  const ratingAvg =
    ratingCount > 0 ? Math.round(((agg?.avgHalf ?? 0) / 2) * 10) / 10 : 0;

  await tx
    .update(books)
    .set({ ratingAvg, ratingCount })
    .where(eq(books.id, bookId));

  return { ratingAvg, ratingCount };
}

export async function createReview(
  userId: string,
  userName: string,
  _userRole: string,
  input: CreateReviewInput,
): Promise<BookReviewDto> {
  const ratingHalfSteps = Math.round(input.rating * 2);

  const review = await db.transaction(async (tx) => {
    const [lockedBook] = await tx
      .select({ id: books.id })
      .from(books)
      .where(eq(books.id, input.bookId))
      .for("update")
      .limit(1);

    if (!lockedBook) {
      throw new HttpError(404, "BOOK_NOT_FOUND", "Buku tidak ditemukan.");
    }

    const [shelf] = await tx
      .select({ progressPercent: userShelves.progressPercent })
      .from(userShelves)
      .where(
        and(
          eq(userShelves.userId, userId),
          eq(userShelves.bookId, input.bookId),
        ),
      )
      .limit(1);

    const [claim] = await tx
      .select({ id: bookClaimCodes.id })
      .from(bookClaimCodes)
      .where(
        and(
          eq(bookClaimCodes.bookId, input.bookId),
          eq(bookClaimCodes.claimedByUserId, userId),
        ),
      )
      .limit(1);

    const isVerifiedReader = (shelf?.progressPercent ?? 0) >= 70 || !!claim;

    const [inserted] = await tx
      .insert(bookReviews)
      .values({
        userId,
        bookId: input.bookId,
        ratingHalfSteps,
        content: input.content,
        editionTierReviewed: input.editionTierReviewed,
        isVerifiedReader,
      })
      .returning();

    await recalculateBookRating(tx, input.bookId);
    return inserted!;
  });

  return {
    id: review.id,
    bookId: review.bookId,
    userName,
    userRole: "user",
    rating: review.ratingHalfSteps / 2,
    content: review.content,
    editionTierReviewed: review.editionTierReviewed,
    createdAt: review.createdAt.toISOString(),
  };
}

export async function listReviews(bookId: string): Promise<BookReviewDto[]> {
  const rows = await db
    .select({
      id: bookReviews.id,
      bookId: bookReviews.bookId,
      userName: user.name,
      ratingHalfSteps: bookReviews.ratingHalfSteps,
      content: bookReviews.content,
      editionTierReviewed: bookReviews.editionTierReviewed,
      createdAt: bookReviews.createdAt,
    })
    .from(bookReviews)
    .innerJoin(user, eq(bookReviews.userId, user.id))
    .where(eq(bookReviews.bookId, bookId))
    .orderBy(desc(bookReviews.createdAt));

  return rows.map((r) => ({
    id: r.id,
    bookId: r.bookId,
    userName: r.userName,
    userRole: "user",
    rating: r.ratingHalfSteps / 2,
    content: r.content,
    editionTierReviewed: r.editionTierReviewed,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function createComment(
  userId: string,
  userName: string,
  input: CreateParagraphCommentInput,
): Promise<ParagraphCommentDto> {
  const [comment] = await db
    .insert(paragraphComments)
    .values({
      userId,
      chapterId: input.chapterId,
      paragraphIndex: input.paragraphIndex,
      content: input.content,
    })
    .returning();

  return {
    id: comment.id,
    chapterId: comment.chapterId,
    paragraphIndex: comment.paragraphIndex,
    userName,
    content: comment.content,
    createdAt: comment.createdAt.toISOString(),
  };
}

export async function listComments(
  chapterId: string,
  paragraphCount: number,
): Promise<ParagraphCommentDto[]> {
  const rows = await db
    .select({
      id: paragraphComments.id,
      chapterId: paragraphComments.chapterId,
      paragraphIndex: paragraphComments.paragraphIndex,
      userName: user.name,
      content: paragraphComments.content,
      createdAt: paragraphComments.createdAt,
    })
    .from(paragraphComments)
    .innerJoin(user, eq(paragraphComments.userId, user.id))
    .where(
      and(
        eq(paragraphComments.chapterId, chapterId),
        lt(paragraphComments.paragraphIndex, paragraphCount),
      ),
    )
    .orderBy(
      paragraphComments.paragraphIndex,
      desc(paragraphComments.createdAt),
    );

  return rows.map((r) => ({
    id: r.id,
    chapterId: r.chapterId,
    paragraphIndex: r.paragraphIndex,
    userName: r.userName,
    content: r.content,
    createdAt: r.createdAt.toISOString(),
  }));
}
