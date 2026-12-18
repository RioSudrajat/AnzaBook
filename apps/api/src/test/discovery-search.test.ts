import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import type {
  BookSummaryDto,
  SearchSuggestResponseDto,
  TrendingTopicDto,
  UnifiedExploreResultDto,
} from "@starter/shared/types";
import { createApp } from "../app";
import { db, pool } from "../db";
import {
  bookHighlights,
  books,
  communityCalendars,
  creatorPostLikes,
  creatorPosts,
  publisherFollowers,
  publishers,
  user,
  userFollows,
} from "../db/schema";
import { agent, originHeader, signUp } from "./helpers";

const app = createApp();

describe("Discovery search engine, autocomplete suggestions & trending topics", () => {
  it("validates bounds, escapes SQL wildcards, and enforces no-store on suggest & trending endpoints", async () => {
    const tooLongExplore = await request(app).get(
      `/api/social/explore?q=${"a".repeat(121)}`,
    );
    expect(tooLongExplore.status).toBe(422);

    const tooLongSuggest = await request(app).get(
      `/api/social/search/suggest?q=${"a".repeat(81)}`,
    );
    expect(tooLongSuggest.status).toBe(422);

    const emptySuggest = await request(app).get(
      "/api/social/search/suggest?q=%20%20",
    );
    expect(emptySuggest.status).toBe(422);

    // Wildcards "%" and "__" must be escaped and not match arbitrary rows
    const wildcardSuggest = await request(app).get(
      "/api/social/search/suggest?q=%25%25%25",
    );
    expect(wildcardSuggest.status).toBe(200);
    expect(wildcardSuggest.headers["cache-control"]).toContain("no-store");
    const suggestData = wildcardSuggest.body.data as SearchSuggestResponseDto;
    expect(suggestData.books).toHaveLength(0);
    expect(suggestData.people).toHaveLength(0);

    const trendingRes = await request(app).get("/api/social/trending-topics");
    expect(trendingRes.status).toBe(200);
    expect(trendingRes.headers["cache-control"]).toContain("no-store");
    expect(Array.isArray(trendingRes.body.data)).toBe(true);
  });

  it("searches notes, articles, books, topics, authors, publishers, communities while enforcing blocks, bans, moderation, and anti-paywall-oracle", async () => {
    const suffix = randomUUID().slice(0, 8);
    const token = `kedaulatan${suffix}`;
    const secretPaidWord = `rahasia${suffix}paywall`;
    const topicLabel = `Topik${suffix}`;

    const viewerClient = agent(app);
    const viewerEmail = await signUp(viewerClient, `Viewer Search ${suffix}`);
    const [viewerRow] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, viewerEmail))
      .limit(1);
    const viewerId = viewerRow!.id;

    // Seed visible author, blocked author, and banned author
    const authorId = `author-srch-${suffix}`;
    const blockedId = `blocked-srch-${suffix}`;
    const bannedId = `banned-srch-${suffix}`;
    await db.insert(user).values([
      {
        id: authorId,
        name: `Penulis ${token}`,
        username: `penulis_${suffix}`,
        email: `penulis-srch-${suffix}@example.com`,
        emailVerified: true,
        authorStatus: "verified",
      },
      {
        id: blockedId,
        name: `Terblokir ${token}`,
        username: `blocked_${suffix}`,
        email: `blocked-srch-${suffix}@example.com`,
        emailVerified: true,
      },
      {
        id: bannedId,
        name: `Dibanned ${token}`,
        username: `banned_${suffix}`,
        email: `banned-srch-${suffix}@example.com`,
        emailVerified: true,
        banned: true,
      },
    ]);

    const [pub] = await db
      .insert(publishers)
      .values({
        slug: `pub-srch-${suffix}`,
        name: `Penerbit ${token}`,
        verificationStatus: "verified",
        city: "Bandung",
        topics: [topicLabel],
      })
      .returning();

    const [comm] = await db
      .insert(communityCalendars)
      .values({
        slug: `comm-srch-${suffix}`,
        name: `Komunitas ${token}`,
        verificationStatus: "verified",
        city: "Bandung",
        createdByUserId: authorId,
      })
      .returning();

    const [book] = await db
      .insert(books)
      .values({
        slug: `book-srch-${suffix}`,
        title: `Buku ${token}`,
        author: `Penulis ${token}`,
        authorUserId: authorId,
        publisherId: pub!.id,
        coverUrl: "/icon.svg",
        synopsis: `Sinopsis tentang ${token}`,
        pageCount: 160,
        categories: [topicLabel],
      })
      .returning();

    // Viewer follows author & publisher, and blocks blockedId
    await db.insert(userFollows).values({
      followerUserId: viewerId,
      followingUserId: authorId,
    });
    await db.insert(publisherFollowers).values({
      publisherId: pub!.id,
      userId: viewerId,
    });
    await viewerClient
      .post(`/api/creator/users/${encodeURIComponent(blockedId)}/block`)
      .set(originHeader);

    // Seed creator posts: public note, free article, paid article, moderated note, blocked note
    const now = new Date();
    await db.insert(creatorPosts).values([
      {
        authorUserId: authorId,
        postType: "note",
        status: "published",
        accessTier: "free",
        bodyText: `Utasan penting soal ${token}`,
        topicTag: topicLabel,
        quotedBookId: book!.id,
        publishedAt: now,
      },
      {
        authorUserId: authorId,
        postType: "article",
        status: "published",
        accessTier: "free",
        title: `Artikel Publik ${token}`,
        excerpt: `Ringkasan artikel ${token}`,
        bodyText: `Isi panjang artikel gratis tentang ${token}`,
        topicTag: topicLabel,
        publishedAt: now,
      },
      {
        authorUserId: authorId,
        postType: "article",
        status: "published",
        accessTier: "paid",
        title: `Artikel Eksklusif ${token}`,
        excerpt: `Pratinjau berbayar ${token}`,
        bodyText: `Konten terkunci dengan kata ${secretPaidWord}`,
        topicTag: topicLabel,
        publishedAt: now,
      },
      {
        authorUserId: authorId,
        postType: "note",
        status: "published",
        accessTier: "free",
        bodyText: `Utasan termoderasi ${token}`,
        moderatedAt: now,
        publishedAt: now,
      },
      {
        authorUserId: blockedId,
        postType: "note",
        status: "published",
        accessTier: "free",
        bodyText: `Utasan dari akun terblokir ${token}`,
        topicTag: `BlockedTopic${suffix}`,
        publishedAt: now,
      },
    ]);

    // Seed moderated quote (must be excluded)
    await db.insert(bookHighlights).values({
      userId: authorId,
      bookId: book!.id,
      selectedText: `Kutipan termoderasi ${token}`,
      isPosted: true,
      postedAt: now,
      moderatedAt: now,
    });

    // 1. Unified explore matches all visible entity/content types and excludes blocked/banned/moderated
    const exploreRes = await viewerClient.get(
      `/api/social/explore?q=${encodeURIComponent(token)}`,
    );
    expect(exploreRes.status).toBe(200);
    const explore = exploreRes.body.data as UnifiedExploreResultDto;

    expect(explore.users.some((u) => u.id === authorId)).toBe(true);
    expect(explore.users.some((u) => u.id === blockedId)).toBe(false);
    expect(explore.users.some((u) => u.id === bannedId)).toBe(false);
    const matchedAuthor = explore.users.find((u) => u.id === authorId);
    expect(matchedAuthor?.isFollowing).toBe(true);
    expect(matchedAuthor?.followerCount).toBeGreaterThanOrEqual(1);

    expect(
      explore.publishers.some((p) => p.id === pub!.id && p.isFollowing),
    ).toBe(true);
    expect(explore.communities.some((c) => c.id === comm!.id)).toBe(true);
    expect(explore.books.some((b) => b.id === book!.id)).toBe(true);

    // Creator posts & articles returned; moderated & blocked excluded
    const creatorPostsList = explore.creatorPosts ?? [];
    expect(
      creatorPostsList.some((p) =>
        p.bodyText.includes(`Utasan penting soal ${token}`),
      ),
    ).toBe(true);
    expect(
      creatorPostsList.some((p) => p.bodyText.includes("termoderasi")),
    ).toBe(false);
    expect(creatorPostsList.some((p) => p.authorUserId === blockedId)).toBe(
      false,
    );

    const articlesList = explore.articles ?? [];
    expect(
      articlesList.some((a) => a.title === `Artikel Publik ${token}`),
    ).toBe(true);
    const paidArticle = articlesList.find(
      (a) => a.title === `Artikel Eksklusif ${token}`,
    );
    expect(paidArticle).toBeDefined();
    expect(paidArticle?.isPaywalled).toBe(true);
    expect(paidArticle?.bodyText).toBe("");

    // Moderated quote excluded
    expect(
      explore.posts.some((p) => p.content.includes("Kutipan termoderasi")),
    ).toBe(false);

    // 2. Anti Paywall Content-Oracle: non-paid viewer searching secret word in paid bodyText gets 0 article hits
    const oracleRes = await viewerClient.get(
      `/api/social/explore?q=${encodeURIComponent(secretPaidWord)}`,
    );
    expect(oracleRes.status).toBe(200);
    const oracleData = oracleRes.body.data as UnifiedExploreResultDto;
    expect(oracleData.articles ?? []).toHaveLength(0);
    expect(oracleData.creatorPosts ?? []).toHaveLength(0);

    // 3. Topic filter matches creatorPosts.topicTag and book categories
    const topicRes = await viewerClient.get(
      `/api/social/explore?topic=${encodeURIComponent(topicLabel.toLowerCase())}`,
    );
    expect(topicRes.status).toBe(200);
    const topicData = topicRes.body.data as UnifiedExploreResultDto;
    expect(
      (topicData.creatorPosts ?? []).some(
        (p) => p.topicTag?.toLowerCase() === topicLabel.toLowerCase(),
      ),
    ).toBe(true);
    expect(topicData.books.some((b) => b.id === book!.id)).toBe(true);

    // 4. Autocomplete /search/suggest returns grouped matches with followerCount & isFollowing
    const suggestRes = await viewerClient.get(
      `/api/social/search/suggest?q=${encodeURIComponent(token)}`,
    );
    expect(suggestRes.status).toBe(200);
    expect(suggestRes.headers["cache-control"]).toContain("no-store");
    const suggest = suggestRes.body.data as SearchSuggestResponseDto;
    expect(suggest.people.some((u) => u.id === authorId && u.isFollowing)).toBe(
      true,
    );
    expect(suggest.people.some((u) => u.id === blockedId)).toBe(false);
    expect(suggest.people.some((u) => u.id === bannedId)).toBe(false);
    expect(
      suggest.publishers.some(
        (p) => p.id === pub!.id && p.isFollowing && (p.followerCount ?? 0) >= 1,
      ),
    ).toBe(true);
    expect(suggest.communities.some((c) => c.id === comm!.id)).toBe(true);
    expect(suggest.books.some((b) => b.id === book!.id)).toBe(true);

    // Guest gets isFollowing === false on suggest
    const guestSuggest = await request(app).get(
      `/api/social/search/suggest?q=${encodeURIComponent(token)}`,
    );
    expect(guestSuggest.status).toBe(200);
    expect(
      (guestSuggest.body.data as SearchSuggestResponseDto).people.every(
        (u) => u.isFollowing === false,
      ),
    ).toBe(true);

    // 5. Trending topics excludes blocked user's exclusive topic
    const viewerTrending = await viewerClient.get(
      "/api/social/trending-topics?limit=12",
    );
    expect(viewerTrending.status).toBe(200);
    const trendingItems = viewerTrending.body.data as TrendingTopicDto[];
    expect(
      trendingItems.some(
        (t) => t.label.toLowerCase() === `blockedtopic${suffix}`,
      ),
    ).toBe(false);

    // 6. Category/topic browse without q must NOT leak unrelated users, communities, publishers, or unrelated-book quotes
    const catOnlyRes = await viewerClient.get(
      `/api/social/explore?category=${encodeURIComponent(topicLabel)}&scope=top`,
    );
    expect(catOnlyRes.status).toBe(200);
    const catOnly = catOnlyRes.body.data as UnifiedExploreResultDto;
    expect(catOnly.books.some((b) => b.id === book!.id)).toBe(true);
    expect(catOnly.users).toHaveLength(0);
    expect(catOnly.communities).toHaveLength(0);
    expect(catOnly.posts.every((p) => p.book.id === book!.id)).toBe(true);

    // 7. GET /api/books?topic=... matches book categories/genres even when topic is not in title/author
    const booksTopicRes = await request(app).get(
      `/api/books?topic=${encodeURIComponent(topicLabel)}`,
    );
    expect(booksTopicRes.status).toBe(200);
    const topicBooks = booksTopicRes.body.data as BookSummaryDto[];
    expect(topicBooks.some((b) => b.id === book!.id)).toBe(true);

    // 8. likedByMe hydrated on creatorPosts & articles in unifiedExplore, and worst-case query budget <= 16 even when publisher matches
    const noteToLike = (explore.creatorPosts ?? []).find(
      (p) => p.postType === "note",
    );
    expect(noteToLike).toBeDefined();
    await db.insert(creatorPostLikes).values({
      userId: viewerId,
      targetType: "note",
      postId: noteToLike!.id,
    });

    let queryCount = 0;
    const spy = vi
      .spyOn(pool, "query")
      .mockImplementation((...args: unknown[]) => {
        queryCount += 1;
        return (
          Object.getPrototypeOf(pool).query as (...a: unknown[]) => unknown
        ).apply(pool, args) as ReturnType<typeof pool.query>;
      });
    try {
      const likedRes = await viewerClient.get(
        `/api/social/explore?q=${encodeURIComponent(token)}`,
      );
      expect(likedRes.status).toBe(200);
      const likedExplore = likedRes.body.data as UnifiedExploreResultDto;
      expect(likedExplore.publishers.length).toBeGreaterThan(0);
      expect(likedExplore.users.length).toBeGreaterThan(0);
      expect(likedExplore.communities.length).toBeGreaterThan(0);
      const likedNote = (likedExplore.creatorPosts ?? []).find(
        (p) => p.id === noteToLike!.id,
      );
      expect(likedNote?.likedByMe).toBe(true);
    } finally {
      spy.mockRestore();
    }
    expect(queryCount).toBeLessThanOrEqual(16);
  });

  it("ranks entity search strictly by username/slug match -> name match -> bio/description match", async () => {
    const suffix = randomUUID().slice(0, 6);
    const term = `ranktok${suffix}`;
    const older = new Date(Date.now() - 60_000);
    const middle = new Date(Date.now() - 30_000);
    const newest = new Date(Date.now() - 5_000);

    const exactUserId = `rank-exact-${suffix}`;
    const nameUserId = `rank-name-${suffix}`;
    const bioUserId = `rank-bio-${suffix}`;

    await db.insert(user).values([
      {
        id: exactUserId,
        name: `Akun Resmi ${suffix}`,
        username: term,
        email: `rank-exact-${suffix}@example.com`,
        emailVerified: true,
        authorStatus: "none",
        createdAt: older,
      },
      {
        id: nameUserId,
        name: `${term} Penulis`,
        username: `other_name_${suffix}`,
        email: `rank-name-${suffix}@example.com`,
        emailVerified: true,
        authorStatus: "verified",
        createdAt: middle,
      },
      {
        id: bioUserId,
        name: `Oke Bio ${suffix}`,
        username: `other_bio_${suffix}`,
        bio: `Penulis fiksi horor di ${term}.`,
        email: `rank-bio-${suffix}@example.com`,
        emailVerified: true,
        authorStatus: "verified",
        createdAt: newest,
      },
    ]);

    const res = await request(app).get(
      `/api/social/explore?q=${encodeURIComponent(term)}`,
    );
    expect(res.status).toBe(200);
    const data = res.body.data as UnifiedExploreResultDto;
    const ids = data.users.map((u) => u.id);
    expect(ids.indexOf(exactUserId)).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(nameUserId)).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(bioUserId)).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(exactUserId)).toBeLessThan(ids.indexOf(nameUserId));
    expect(ids.indexOf(nameUserId)).toBeLessThan(ids.indexOf(bioUserId));

    const suggestRes = await request(app).get(
      `/api/social/search/suggest?q=${encodeURIComponent(term)}`,
    );
    expect(suggestRes.status).toBe(200);
    const suggest = suggestRes.body.data as SearchSuggestResponseDto;
    const suggestIds = suggest.people.map((u) => u.id);
    expect(suggestIds[0]).toBe(exactUserId);

    // Unified "Orang" tab (scope=people) returns users, publishers, and communities together
    const peopleScopeRes = await request(app).get(
      `/api/social/explore?q=${encodeURIComponent(term)}&scope=people`,
    );
    expect(peopleScopeRes.status).toBe(200);
    const peopleScopeData = peopleScopeRes.body.data as UnifiedExploreResultDto;
    expect(peopleScopeData.users.some((u) => u.id === exactUserId)).toBe(true);
    expect(Array.isArray(peopleScopeData.publishers)).toBe(true);
    expect(Array.isArray(peopleScopeData.communities)).toBe(true);
  });
});
