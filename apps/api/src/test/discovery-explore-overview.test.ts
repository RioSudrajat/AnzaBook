import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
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
  creatorPosts,
  readingSessions,
  user,
  userBlocks,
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
    const now = new Date();
    const [visibleNote, blockedNote, moderatedNote, publishedArticle] = await db
      .insert(creatorPosts)
      .values([
        {
          authorUserId: visibleAuthorId,
          postType: "note",
          status: "published",
          bodyText: `Utasan utama overview ${suffix}`,
          topicTag: `TopikOV${suffix}`,
          publishedAt: new Date(now.getTime() + 60_000),
        },
        {
          authorUserId: blockedAuthorId,
          postType: "note",
          status: "published",
          bodyText: `Utasan dari penulis terblokir ${suffix}`,
          publishedAt: new Date(now.getTime() + 120_000),
        },
        {
          authorUserId: visibleAuthorId,
          postType: "note",
          status: "published",
          bodyText: `Utasan dimoderasi ${suffix}`,
          publishedAt: new Date(now.getTime() + 130_000),
          moderatedAt: now,
        },
        {
          authorUserId: visibleAuthorId,
          postType: "article",
          status: "published",
          title: `Esai Literasi ${suffix}`,
          excerpt: `Cuplikan esai ${suffix}`,
          bodyText: `Isi panjang esai literasi untuk overview ${suffix}`,
          publishedAt: new Date(now.getTime() + 60_000),
        },
        {
          authorUserId: visibleAuthorId,
          postType: "article",
          status: "draft",
          title: `Draf Esai ${suffix}`,
          bodyText: "Belum terbit",
        },
      ])
      .returning({ id: creatorPosts.id });

    // Seed social posts: visible quote, blocked session, moderated quote
    const [visibleQuote, moderatedQuote] = await db
      .insert(bookHighlights)
      .values([
        {
          userId: visibleAuthorId,
          bookId: firstBookId,
          chapterNumber: 1,
          selectedText: `Kutipan publik overview ${suffix}`,
          isPosted: true,
          postedAt: new Date(now.getTime() + 60_000),
        },
        {
          userId: visibleAuthorId,
          bookId: firstBookId,
          chapterNumber: 1,
          selectedText: `Kutipan dimoderasi overview ${suffix}`,
          isPosted: true,
          postedAt: new Date(now.getTime() + 90_000),
          moderatedAt: now,
        },
      ])
      .returning({ id: bookHighlights.id });

    const [blockedSession] = await db
      .insert(readingSessions)
      .values({
        userId: blockedAuthorId,
        bookId: firstBookId,
        durationSeconds: 900,
        pagesRead: 12,
        avgWpm: 210,
        isPosted: true,
        postedAt: new Date(now.getTime() + 120_000),
      })
      .returning({ id: readingSessions.id });

    // Seed verified community calendar with 1 public upcoming event & 1 private_link event
    const [calendar] = await db
      .insert(communityCalendars)
      .values({
        slug: `ov-comm-${suffix}`,
        name: `Komunitas Overview ${suffix}`,
        description: "Komunitas diskusi buku",
        verificationStatus: "verified",
      })
      .returning({ id: communityCalendars.id });

    const futureStart = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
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
      shelf!.previewBooks.some((b) => b.slug === `ov-book-archived-${suffix}`),
    ).toBe(false);

    // Top books ordered by readCount DESC (non-archived)
    expect(overview.topBooks[0]?.slug).toBe(`ov-book-1-${suffix}`);
    expect(
      overview.topBooks.some((b) => b.slug === `ov-book-archived-${suffix}`),
    ).toBe(false);

    // Featured notes exclude blocked and moderated
    expect(overview.featuredNotes.some((n) => n.id === visibleNote!.id)).toBe(
      true,
    );
    expect(overview.featuredNotes.some((n) => n.id === blockedNote!.id)).toBe(
      false,
    );
    expect(overview.featuredNotes.some((n) => n.id === moderatedNote!.id)).toBe(
      false,
    );

    // Featured articles include published article only
    expect(
      overview.featuredArticles.some((a) => a.id === publishedArticle!.id),
    ).toBe(true);
    expect(
      overview.featuredArticles.some((a) => a.title === `Draf Esai ${suffix}`),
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

    // Upcoming events exclude private_link
    expect(overview.upcomingEvents.some((e) => e.id === privateEvent!.id)).toBe(
      false,
    );
    expect(
      overview.upcomingEvents.every((e) => e.visibility === "public"),
    ).toBe(true);

    // Top creators carry followerCount & isFollowing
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
        (b) => b.accessTier === "premium" && b.availableLanguages.includes("en"),
      ),
    ).toBe(true);

    // Unused variable guard
    expect(publicEvent!.id).toBeTruthy();
  });
});
