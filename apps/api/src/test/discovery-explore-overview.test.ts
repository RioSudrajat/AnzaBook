import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";
import type { ExploreOverviewDto } from "@starter/shared/types";
import { createApp } from "../app";
import { db } from "../db";
import {
  bookHighlights,
  books,
  communityCalendars,
  communityEvents,
  creatorPostLikes,
  creatorPosts,
  readingSessions,
  user,
  userBlocks,
  userFollows,
} from "../db/schema";
import { agent, signUp } from "./helpers";

const app = createApp();

describe("GET /api/social/explore/overview", () => {
  it("returns category shelves (max 3 previews), language/accessTier filters, moderated/block-filtered streams, public-only events, real top books/creators, and no-store header", async () => {
    const suffix = randomUUID().slice(0, 8);
    const catName = `KategoriUji_${suffix}`;

    const viewerClient = agent(app);
    const viewerEmail = await signUp(viewerClient, `Viewer Overview ${suffix}`);
    const [viewerRow] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, viewerEmail))
      .limit(1);
    const viewerId = viewerRow!.id;

    const visibleAuthorId = `ov-author-${suffix}`;
    const blockedAuthorId = `ov-blocked-${suffix}`;
    await db.insert(user).values([
      {
        id: visibleAuthorId,
        name: `Penulis Overview ${suffix}`,
        username: `ov_author_${suffix}`,
        email: `ov-author-${suffix}@example.com`,
        emailVerified: true,
        authorStatus: "verified",
      },
      {
        id: blockedAuthorId,
        name: `Penulis Blokir ${suffix}`,
        username: `ov_blocked_${suffix}`,
        email: `ov-blocked-${suffix}@example.com`,
        emailVerified: true,
        authorStatus: "verified",
      },
    ]);

    await db.insert(userBlocks).values({
      blockerUserId: viewerId,
      blockedUserId: blockedAuthorId,
    });

    // Seed 4 active books + 1 archived book in the same category (with padding whitespace on one)
    // plus varied language and accessTier so we can verify filtering and cap at 3 previewBooks.
    const bookRows = await db
      .insert(books)
      .values([
        {
          slug: `ov-book-1-${suffix}`,
          title: `Buku Uji Satu ${suffix}`,
          author: "Penulis Satu",
          synopsis: "Sinopsis uji 1",
          coverUrl: "",
          coverColor: "#2c3e50",
          publishedYear: 2025,
          pageCount: 220,
          totalChapters: 5,
          readingMinutes: 120,
          accessTier: "free",
          digitalPolicy: "free_open",
          availableLanguages: ["id"],
          categories: [`  ${catName}  `],
          genres: [catName],
          readCount: 98000,
          ratingAvg: 49,
          ratingCount: 20,
          isArchived: false,
        },
        {
          slug: `ov-book-2-${suffix}`,
          title: `Buku Uji Dua ${suffix}`,
          author: "Penulis Dua",
          synopsis: "Sinopsis uji 2",
          coverUrl: "",
          coverColor: "#34495e",
          publishedYear: 2025,
          pageCount: 180,
          totalChapters: 4,
          readingMinutes: 90,
          accessTier: "premium",
          digitalPolicy: "nakama_subscription",
          availableLanguages: ["en"],
          categories: [catName],
          genres: [catName],
          readCount: 97000,
          ratingAvg: 48,
          ratingCount: 15,
          isArchived: false,
        },
        {
          slug: `ov-book-3-${suffix}`,
          title: `Buku Uji Tiga ${suffix}`,
          author: "Penulis Tiga",
          synopsis: "Sinopsis uji 3",
          coverUrl: "",
          coverColor: "#1e3a5f",
          publishedYear: 2025,
          pageCount: 200,
          totalChapters: 4,
          readingMinutes: 100,
          accessTier: "free",
          digitalPolicy: "free_open",
          availableLanguages: ["id"],
          categories: [catName],
          genres: [catName],
          readCount: 1500,
          ratingAvg: 47,
          ratingCount: 10,
          isArchived: false,
        },
        {
          slug: `ov-book-4-${suffix}`,
          title: `Buku Uji Empat ${suffix}`,
          author: "Penulis Empat",
          synopsis: "Sinopsis uji 4",
          coverUrl: "",
          coverColor: "#5b3256",
          publishedYear: 2025,
          pageCount: 240,
          totalChapters: 6,
          readingMinutes: 130,
          accessTier: "free",
          digitalPolicy: "free_open",
          availableLanguages: ["id"],
          categories: [catName],
          genres: [catName],
          readCount: 1200,
          ratingAvg: 45,
          ratingCount: 8,
          isArchived: false,
        },
        {
          slug: `ov-book-archived-${suffix}`,
          title: `Buku Arsip ${suffix}`,
          author: "Penulis Arsip",
          synopsis: "Tidak boleh muncul",
          coverUrl: "",
          coverColor: "#333333",
          publishedYear: 2024,
          pageCount: 100,
          totalChapters: 2,
          readingMinutes: 50,
          accessTier: "free",
          digitalPolicy: "free_open",
          availableLanguages: ["id"],
          categories: [catName],
          genres: [catName],
          readCount: 999999,
          ratingAvg: 50,
          ratingCount: 50,
          isArchived: true,
        },
      ])
      .returning({ id: books.id, slug: books.slug });

    const firstBookId = bookRows[0]!.id;

    // Seed notes (visible, blocked, moderated) + published article + draft article
    // Plus 40 older (14d) trend notes so TopikOV & #TagTrend deterministically clear global Top-6 across 70 parallel test files
    // without displacing visibleNote from featuredNotes (rn <= 4) or interfering with concurrent recent-feed tests.
    const now = new Date();
    const olderTrendAt = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
    const insertedCreatorPosts = await db
      .insert(creatorPosts)
      .values([
        {
          authorUserId: visibleAuthorId,
          postType: "note",
          status: "published",
          bodyText: `Utasan utama overview ${suffix} #TagTrend${suffix}`,
          topicTag: `TopikOV${suffix}`,
          publishedAt: now,
        },
        {
          authorUserId: blockedAuthorId,
          postType: "note",
          status: "published",
          bodyText: `Utasan dari penulis terblokir ${suffix}`,
          publishedAt: now,
        },
        {
          authorUserId: visibleAuthorId,
          postType: "note",
          status: "published",
          bodyText: `Utasan dimoderasi ${suffix}`,
          publishedAt: now,
          moderatedAt: now,
        },
        {
          authorUserId: visibleAuthorId,
          postType: "article",
          status: "published",
          title: `Esai Literasi ${suffix}`,
          excerpt: `Cuplikan esai ${suffix}`,
          bodyText: `Isi panjang esai literasi untuk overview ${suffix}`,
          publishedAt: now,
        },
        {
          authorUserId: visibleAuthorId,
          postType: "article",
          status: "draft",
          title: `Draf Esai ${suffix}`,
          bodyText: "Belum terbit",
        },
        ...Array.from({ length: 40 }, (_, idx) => ({
          authorUserId: visibleAuthorId,
          postType: "note" as const,
          status: "published" as const,
          bodyText: `Utasan penguat tren ${idx} ${suffix} #TagTrend${suffix}`,
          topicTag: `TopikOV${suffix}`,
          publishedAt: olderTrendAt,
        })),
      ])
      .returning({ id: creatorPosts.id });
    const [visibleNote, blockedNote, moderatedNote, publishedArticle] =
      insertedCreatorPosts;
    const createdPostIds = insertedCreatorPosts.map((p) => p.id);

    // Seed social posts: visible quote, moderated quote, plus 40 older (14d) trend quotes so #KutipanTren & catName clear Top-6
    const insertedHighlights = await db
      .insert(bookHighlights)
      .values([
        {
          userId: visibleAuthorId,
          bookId: firstBookId,
          chapterNumber: 1,
          selectedText: `Kutipan publik overview ${suffix}`,
          postCaption: `Renungan kutipan #KutipanTren${suffix}`,
          isPosted: true,
          postedAt: now,
        },
        {
          userId: visibleAuthorId,
          bookId: firstBookId,
          chapterNumber: 1,
          selectedText: `Kutipan dimoderasi overview ${suffix}`,
          postCaption: `Moderasi #Terlarang${suffix}`,
          isPosted: true,
          postedAt: now,
          moderatedAt: now,
        },
        ...Array.from({ length: 40 }, (_, idx) => ({
          userId: visibleAuthorId,
          bookId: firstBookId,
          chapterNumber: 1,
          selectedText: `Kutipan penguat tren ${idx} ${suffix}`,
          postCaption: `Diskusi kutipan #KutipanTren${suffix}`,
          isPosted: true,
          postedAt: olderTrendAt,
        })),
      ])
      .returning({ id: bookHighlights.id });
    const [visibleQuote, moderatedQuote] = insertedHighlights;
    const createdHighlightIds = insertedHighlights.map((h) => h.id);

    const [blockedSession] = await db
      .insert(readingSessions)
      .values({
        userId: blockedAuthorId,
        bookId: firstBookId,
        durationSeconds: 900,
        pagesRead: 12,
        avgWpm: 210,
        isPosted: true,
        postedAt: now,
      })
      .returning({ id: readingSessions.id });

    // Seed verified community calendar + a pending calendar with 6 earlier events (must not starve verified events)
    const [calendar, pendingCalendar] = await db
      .insert(communityCalendars)
      .values([
        {
          slug: `ov-comm-${suffix}`,
          name: `Komunitas Overview ${suffix}`,
          description: "Komunitas diskusi buku",
          verificationStatus: "verified",
        },
        {
          slug: `ov-pending-comm-${suffix}`,
          name: `Komunitas Pending ${suffix}`,
          description: "Belum terverifikasi",
          verificationStatus: "pending",
        },
      ])
      .returning({ id: communityCalendars.id });

    const pendingStart = new Date(now.getTime() + 10 * 60 * 1000);
    const pendingEnd = new Date(pendingStart.getTime() + 60 * 60 * 1000);
    const pendingEventRows = await db
      .insert(communityEvents)
      .values(
        Array.from({ length: 6 }, (_, idx) => ({
          calendarId: pendingCalendar!.id,
          slug: `ov-pending-event-${idx}-${suffix}`,
          title: `Agenda Pending ${idx} ${suffix}`,
          description: "Tidak boleh menggeser agenda terverifikasi",
          coverUrl: "",
          status: "published" as const,
          visibility: "public" as const,
          format: "online" as const,
          startsAt: pendingStart,
          endsAt: pendingEnd,
        })),
      )
      .returning({ id: communityEvents.id });

    // Viewer likes the visible note & article, and follows visibleAuthorId (who should still appear in topCreators with isFollowing: true)
    await db.insert(creatorPostLikes).values([
      {
        userId: viewerId,
        targetType: "note",
        postId: visibleNote!.id,
      },
      {
        userId: viewerId,
        targetType: "article",
        postId: publishedArticle!.id,
      },
    ]);

    const extraFollowers = Array.from({ length: 8 }, (_, idx) => ({
      id: `ov-fan-${idx}-${suffix}`,
      name: `Fan ${idx} ${suffix}`,
      username: `ov_fan_${idx}_${suffix}`,
      email: `ov-fan-${idx}-${suffix}@example.com`,
      emailVerified: true,
    }));
    await db.insert(user).values(extraFollowers);
    await db.insert(userFollows).values([
      { followerUserId: viewerId, followingUserId: visibleAuthorId },
      ...extraFollowers.map((fan) => ({
        followerUserId: fan.id,
        followingUserId: visibleAuthorId,
      })),
    ]);

    const futureStart = new Date(now.getTime() + 20 * 60 * 1000);
    const futureEnd = new Date(futureStart.getTime() + 2 * 60 * 60 * 1000);
    const [publicEvent, privateEvent] = await db
      .insert(communityEvents)
      .values([
        {
          calendarId: calendar!.id,
          slug: `ov-public-event-${suffix}`,
          title: `Diskusi Publik ${suffix}`,
          description: "Terbuka untuk semua",
          coverUrl: "",
          status: "published",
          visibility: "public",
          format: "offline",
          city: "Bandung",
          startsAt: futureStart,
          endsAt: futureEnd,
        },
        {
          calendarId: calendar!.id,
          slug: `ov-private-event-${suffix}`,
          title: `Diskusi Privat ${suffix}`,
          description: "Khusus tautan undangan",
          coverUrl: "",
          status: "published",
          visibility: "private_link",
          format: "online",
          startsAt: futureStart,
          endsAt: futureEnd,
        },
      ])
      .returning({ id: communityEvents.id });

    const createdEventIds = [
      ...pendingEventRows.map((e) => e.id),
      publicEvent!.id,
      privateEvent!.id,
    ];

    try {
      // 1. Authenticated viewer request
      const res = await viewerClient.get("/api/social/explore/overview");
      expect(res.status).toBe(200);
      expect(res.headers["cache-control"]).toContain("no-store");

      const overview = res.body.data as ExploreOverviewDto;
      expect(overview.spotlight).not.toBeNull();

      // Category shelves: our test category has 4 active books (archived excluded), max 3 previews
      const shelf = overview.categoryShelves.find((s) => s.name === catName);
      expect(shelf).toBeDefined();
      expect(shelf!.bookCount).toBe(4);
      expect(shelf!.previewBooks).toHaveLength(3);
      expect(
        shelf!.previewBooks.some(
          (b) => b.slug === `ov-book-archived-${suffix}`,
        ),
      ).toBe(false);

      // Top books ordered by readCount DESC (non-archived)
      expect(overview.topBooks[0]?.slug).toBe(`ov-book-1-${suffix}`);
      expect(
        overview.topBooks.some((b) => b.slug === `ov-book-archived-${suffix}`),
      ).toBe(false);

      // Featured notes exclude blocked and moderated, and hydrate viewer likedByMe
      const foundVisibleNote = overview.featuredNotes.find(
        (n) => n.id === visibleNote!.id,
      );
      expect(foundVisibleNote).toBeDefined();
      expect(foundVisibleNote?.likedByMe).toBe(true);
      expect(overview.featuredNotes.some((n) => n.id === blockedNote!.id)).toBe(
        false,
      );
      expect(
        overview.featuredNotes.some((n) => n.id === moderatedNote!.id),
      ).toBe(false);

      // Featured articles include published article only, with likedByMe hydrated
      const foundPublishedArticle = overview.featuredArticles.find(
        (a) => a.id === publishedArticle!.id,
      );
      expect(foundPublishedArticle).toBeDefined();
      expect(foundPublishedArticle?.likedByMe).toBe(true);
      expect(
        overview.featuredArticles.some(
          (a) => a.title === `Draf Esai ${suffix}`,
        ),
      ).toBe(false);

      // Featured social posts exclude blocked & moderated
      expect(
        overview.featuredSocialPosts.some((p) => p.id === visibleQuote!.id),
      ).toBe(true);
      expect(
        overview.featuredSocialPosts.some((p) => p.id === moderatedQuote!.id),
      ).toBe(false);
      expect(
        overview.featuredSocialPosts.some((p) => p.id === blockedSession!.id),
      ).toBe(false);

      // Upcoming events exclude private_link AND are not starved by 6 earlier pending-calendar events
      expect(
        overview.upcomingEvents.some((e) => e.id === publicEvent!.id),
      ).toBe(true);
      expect(
        overview.upcomingEvents.some((e) => e.id === privateEvent!.id),
      ).toBe(false);
      expect(
        overview.upcomingEvents.every((e) => e.visibility === "public"),
      ).toBe(true);

      // Trending topics aggregate all published post types (notes, articles, quotes, sessions, reviews, events, books)
      // while excluding blocked & moderated posts
      expect(
        overview.trendingTopics.some((t) => t.slug === `topikov${suffix}`),
      ).toBe(true);
      expect(
        overview.trendingTopics.some((t) => t.slug === `tagtrend${suffix}`),
      ).toBe(true);
      expect(
        overview.trendingTopics.some((t) => t.slug === `kutipantren${suffix}`),
      ).toBe(true);
      expect(
        overview.trendingTopics.some((t) => t.slug === `terlarang${suffix}`),
      ).toBe(false);
      const catTopic = overview.trendingTopics.find(
        (t) => t.slug === catName.toLowerCase(),
      );
      expect(catTopic).toBeDefined();
      expect(catTopic!.postCount).toBeGreaterThanOrEqual(1);
      expect(catTopic!.bookCount).toBe(4);

      // Top creators rank globally by real follower count and include already-followed creators with isFollowing: true
      const rankedVisibleAuthor = overview.topCreators.find(
        (c) => c.entityType === "user" && c.id === visibleAuthorId,
      );
      expect(rankedVisibleAuthor).toBeDefined();
      expect(rankedVisibleAuthor?.isFollowing).toBe(true);
      expect(rankedVisibleAuthor?.followerCount).toBeGreaterThanOrEqual(9);
      for (const creator of overview.topCreators) {
        expect(typeof creator.followerCount).toBe("number");
        expect(typeof creator.isFollowing).toBe("boolean");
      }

      // 2. Language + accessTier filters on anonymous request
      const filteredRes = await request(app).get(
        "/api/social/explore/overview?language=en&accessTier=premium",
      );
      expect(filteredRes.status).toBe(200);
      expect(filteredRes.headers["cache-control"]).toContain("no-store");

      const filtered = filteredRes.body.data as ExploreOverviewDto;
      const filteredShelf = filtered.categoryShelves.find(
        (s) => s.name === catName,
      );
      expect(filteredShelf).toBeDefined();
      expect(filteredShelf!.bookCount).toBe(1);
      expect(filteredShelf!.previewBooks).toHaveLength(1);
      expect(filteredShelf!.previewBooks[0]?.slug).toBe(`ov-book-2-${suffix}`);
      expect(
        filtered.topBooks.every(
          (b) =>
            b.accessTier === "premium" && b.availableLanguages.includes("en"),
        ),
      ).toBe(true);

      expect(publicEvent!.id).toBeTruthy();
    } finally {
      await db
        .delete(creatorPostLikes)
        .where(inArray(creatorPostLikes.postId, createdPostIds));
      await db
        .delete(creatorPosts)
        .where(inArray(creatorPosts.id, createdPostIds));
      await db
        .delete(bookHighlights)
        .where(inArray(bookHighlights.id, createdHighlightIds));
      if (blockedSession) {
        await db
          .delete(readingSessions)
          .where(eq(readingSessions.id, blockedSession.id));
      }
      await db
        .delete(communityEvents)
        .where(inArray(communityEvents.id, createdEventIds));
      await db
        .delete(communityCalendars)
        .where(
          inArray(communityCalendars.id, [calendar!.id, pendingCalendar!.id]),
        );
      await db.delete(books).where(
        inArray(
          books.id,
          bookRows.map((b) => b.id),
        ),
      );
      await db
        .delete(userFollows)
        .where(eq(userFollows.followingUserId, visibleAuthorId));
      await db.delete(userBlocks).where(eq(userBlocks.blockerUserId, viewerId));
    }
  });
});
