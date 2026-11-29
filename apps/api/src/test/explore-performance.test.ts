import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { pool, db } from "../db";
import {
  bookHighlights,
  bookReviews,
  books,
  communityCalendarFollowers,
  communityCalendars,
  readingSessions,
  user,
  userFollows,
  userShelves,
} from "../db/schema";
import {
  getBookBySlug,
  listAuthors,
  listCategories,
  listCollections,
} from "../services/books.service";
import { listCalendars } from "../services/events.service";
import {
  exploreAuthors,
  exploreReaders,
  unifiedExplore,
} from "../services/social.service";

async function countPoolQueries<T>(fn: () => Promise<T>): Promise<{
  result: T;
  queryCount: number;
}> {
  let queryCount = 0;
  const spy = vi
    .spyOn(pool, "query")
    .mockImplementation((...args: unknown[]) => {
      queryCount += 1;
      // Call original Pool.prototype.query bound to pool
      return (
        Object.getPrototypeOf(pool).query as (...a: unknown[]) => unknown
      ).apply(pool, args) as ReturnType<typeof pool.query>;
    });

  try {
    const result = await fn();
    return { result, queryCount };
  } finally {
    spy.mockRestore();
  }
}

describe("Explore, directory & catalog query efficiency", () => {
  it("avoids N+1 queries in unifiedExplore, exploreAuthors, exploreReaders, and listCalendars", async () => {
    const prefix = randomUUID().slice(0, 8);
    const viewerId = `viewer-${prefix}`;
    const userIds: string[] = [];

    await db.insert(user).values({
      id: viewerId,
      name: `Viewer ${prefix}`,
      username: `viewer_${prefix}`,
      email: `viewer-${prefix}@example.com`,
      emailVerified: true,
    });

    for (let i = 0; i < 6; i++) {
      const uid = `author-${prefix}-${i}`;
      userIds.push(uid);
      await db.insert(user).values({
        id: uid,
        name: `Author ${prefix} ${i}`,
        username: `author_${prefix}_${i}`,
        email: `author-${prefix}-${i}@example.com`,
        emailVerified: true,
        authorStatus: "verified",
      });
    }

    // Seed a book, shelf, follow, highlight, session, review, and calendars
    const [book] = await db
      .insert(books)
      .values({
        slug: `perf-book-${prefix}`,
        title: `Perf Book ${prefix}`,
        author: `Author ${prefix} 0`,
        authorUserId: userIds[0],
        coverUrl: "/icon.svg",
        synopsis: "Synopsis for performance test.",
        pageCount: 120,
        categories: ["Filsafat"],
        genres: ["Esai"],
        collectionName: `Koleksi ${prefix}`,
      })
      .returning();

    await db.insert(userFollows).values([
      { followerUserId: viewerId, followingUserId: userIds[0] },
      { followerUserId: userIds[1], followingUserId: userIds[0] },
    ]);

    await db.insert(userShelves).values({
      userId: userIds[0],
      bookId: book.id,
      shelfStatus: "finished",
      progressPercent: 100,
    });

    await db.insert(bookReviews).values({
      userId: userIds[0],
      bookId: book.id,
      ratingHalfSteps: 9,
      content: `Review perf ${prefix}`,
    });

    await db.insert(bookHighlights).values({
      userId: userIds[0],
      bookId: book.id,
      selectedText: `Quote perf ${prefix}`,
      isPosted: true,
      postedAt: new Date(),
    });

    await db.insert(readingSessions).values({
      userId: userIds[0],
      bookId: book.id,
      pagesRead: 12,
      durationSeconds: 300,
      avgWpm: 200,
      isPosted: true,
      postedAt: new Date(),
    });

    for (let i = 0; i < 4; i++) {
      const [cal] = await db
        .insert(communityCalendars)
        .values({
          slug: `cal-${prefix}-${i}`,
          name: `Calendar ${prefix} ${i}`,
          createdByUserId: userIds[0],
          verificationStatus: "verified",
        })
        .returning();
      await db.insert(communityCalendarFollowers).values({
        calendarId: cal.id,
        userId: viewerId,
      });
    }

    const exploreRun = await countPoolQueries(() =>
      unifiedExplore(viewerId, { q: prefix, sort: "top" }),
    );
    const matchedAuthor = exploreRun.result.users.find(
      (u) => u.id === userIds[0],
    );
    expect(matchedAuthor).toBeDefined();
    expect(matchedAuthor?.followerCount).toBe(2);
    expect(matchedAuthor?.bookCount).toBe(1);
    expect(matchedAuthor?.booksReadCount).toBe(1);
    expect(matchedAuthor?.isFollowing).toBe(true);
    expect(exploreRun.result.posts.length).toBeGreaterThanOrEqual(3);
    // Must stay constant O(1), never 3 * N user queries
    expect(exploreRun.queryCount).toBeLessThanOrEqual(16);

    const authorsRun = await countPoolQueries(() =>
      exploreAuthors(viewerId, prefix),
    );
    expect(authorsRun.result.length).toBe(6);
    expect(authorsRun.queryCount).toBeLessThanOrEqual(6);

    const readersRun = await countPoolQueries(() =>
      exploreReaders(viewerId, prefix),
    );
    expect(readersRun.result.length).toBe(7);
    expect(readersRun.queryCount).toBeLessThanOrEqual(6);

    const calendarsRun = await countPoolQueries(() => listCalendars(viewerId));
    expect(calendarsRun.result.length).toBeGreaterThanOrEqual(4);
    expect(calendarsRun.queryCount).toBeLessThanOrEqual(5);

    const bookDetailRun = await countPoolQueries(() =>
      getBookBySlug(book.slug, viewerId),
    );
    expect(bookDetailRun.result?.totalShelved).toBe(1);
    expect(bookDetailRun.queryCount).toBeLessThanOrEqual(10);

    const [authorsMeta, collectionsMeta, categoriesMeta] = await Promise.all([
      listAuthors(),
      listCollections(),
      listCategories(),
    ]);
    expect(authorsMeta.some((a) => a.name === `Author ${prefix} 0`)).toBe(true);
    expect(collectionsMeta.some((c) => c.name === `Koleksi ${prefix}`)).toBe(
      true,
    );
    expect(categoriesMeta.some((c) => c.name === "Filsafat")).toBe(true);
  });
});
