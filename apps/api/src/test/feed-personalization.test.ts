import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";
import type {
  FeedPreferencesDto,
  FeedTopicsDirectoryDto,
  HomeFeedResponseDto,
} from "@starter/shared/types";
import { createApp } from "../app";
import { db } from "../db";
import {
  books,
  creatorPosts,
  publisherFollowers,
  publishers,
  user,
  userFeedRules,
  userFollows,
} from "../db/schema";
import { agent, originHeader, signUp } from "./helpers";

const app = createApp();

async function getUserIdByEmail(email: string): Promise<string> {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  if (!row) throw new Error(`User not found for email ${email}`);
  return row.id;
}

describe("Feed personalization preferences, topics directory, and multi-mode ranking", () => {
  it("enforces authentication and trusted-origin checks on feed preference mutations", async () => {
    const anonPrefs = await request(app).get("/api/creator/feed/preferences");
    expect(anonPrefs.status).toBe(401);

    const anonPin = await request(app)
      .post("/api/creator/feed/pins")
      .set(originHeader)
      .send({ label: "Teknologi" });
    expect(anonPin.status).toBe(401);

    const anonRule = await request(app)
      .post("/api/creator/feed/rules")
      .set(originHeader)
      .send({ action: "boost", topicText: "Filsafat", durationDays: 7 });
    expect(anonRule.status).toBe(401);

    const client = agent(app);
    await signUp(client, `Origin Guard ${randomUUID().slice(0, 6)}`);

    const missingOriginPin = await client
      .post("/api/creator/feed/pins")
      .send({ label: "Teknologi" });
    expect(missingOriginPin.status).toBe(403);

    const missingOriginRule = await client
      .post("/api/creator/feed/rules")
      .send({ action: "boost", topicText: "Filsafat", durationDays: 7 });
    expect(missingOriginRule.status).toBe(403);
  });

  it("supports idempotent topic pinning, reordering, max 12 cap, and cross-user isolation", async () => {
    const suffix = randomUUID().slice(0, 6);
    const userA = agent(app);
    await signUp(userA, `Pin User A ${suffix}`);
    const userB = agent(app);
    await signUp(userB, `Pin User B ${suffix}`);

    const pinTech = await userA
      .post("/api/creator/feed/pins")
      .set(originHeader)
      .send({ label: "Teknologi" });
    expect(pinTech.status).toBe(201);
    expect(pinTech.body.data.topicSlug).toBe("teknologi");
    expect(pinTech.body.data.iconKey).toBe("cpu");

    const pinTechAgain = await userA
      .post("/api/creator/feed/pins")
      .set(originHeader)
      .send({ label: "#Teknologi  " });
    expect(pinTechAgain.status).toBe(200);
    expect(pinTechAgain.body.data.id).toBe(pinTech.body.data.id);

    const pinCustom = await userA
      .post("/api/creator/feed/pins")
      .set(originHeader)
      .send({ label: "Startup" });
    expect(pinCustom.status).toBe(201);
    expect(pinCustom.body.data.topicSlug).toBe("startup");
    expect(pinCustom.body.data.topicLabel).toBe("Startup");

    const reorderRes = await userA
      .patch("/api/creator/feed/pins/reorder")
      .set(originHeader)
      .send({ slugs: ["startup", "teknologi"] });
    expect(reorderRes.status).toBe(200);
    expect(
      reorderRes.body.data.map((p: { topicSlug: string }) => p.topicSlug),
    ).toEqual(["startup", "teknologi"]);

    // User B cannot delete User A's pin
    const crossDelete = await userB
      .delete("/api/creator/feed/pins/startup")
      .set(originHeader);
    expect(crossDelete.status).toBe(404);

    // Fill up to 12 pins, then 13th must fail with 400
    for (let i = 1; i <= 10; i++) {
      const res = await userA
        .post("/api/creator/feed/pins")
        .set(originHeader)
        .send({ label: `Topik Uji ${i}` });
      expect(res.status).toBe(201);
    }

    const overflow = await userA
      .post("/api/creator/feed/pins")
      .set(originHeader)
      .send({ label: "Topik Ketiga Belas" });
    expect(overflow.status).toBe(400);
    expect(overflow.body.error.code).toBe("FEED_PIN_LIMIT_REACHED");

    const unpinRes = await userA
      .delete("/api/creator/feed/pins/startup")
      .set(originHeader);
    expect(unpinRes.status).toBe(204);

    const prefsRes = await userA.get("/api/creator/feed/preferences");
    expect(prefsRes.status).toBe(200);
    const prefs = prefsRes.body.data as FeedPreferencesDto;
    expect(prefs.pinnedTimelines).toHaveLength(11);
    expect(prefs.pinnedTimelines.some((p) => p.topicSlug === "startup")).toBe(
      false,
    );
  });

  it("manages boost/mute rules with durations, hides expired rules, enforces max 20 cap, and isolates users", async () => {
    const suffix = randomUUID().slice(0, 6);
    const userA = agent(app);
    const emailA = await signUp(userA, `Rule User A ${suffix}`);
    const userAId = await getUserIdByEmail(emailA);

    const userB = agent(app);
    await signUp(userB, `Rule User B ${suffix}`);

    const r1 = await userA
      .post("/api/creator/feed/rules")
      .set(originHeader)
      .send({ action: "boost", topicText: "Teknologi AI", durationDays: 7 });
    expect(r1.status).toBe(201);
    expect(r1.body.data.durationDays).toBe(7);
    expect(r1.body.data.expiresAt).toBeTruthy();

    const r2 = await userA
      .post("/api/creator/feed/rules")
      .set(originHeader)
      .send({ action: "mute", topicText: "Spoiler Novel", durationDays: null });
    expect(r2.status).toBe(201);
    expect(r2.body.data.durationDays).toBeNull();
    expect(r2.body.data.expiresAt).toBeNull();

    // Insert expired rule directly into DB; must be excluded from active preferences
    const expiredDate = new Date(Date.now() - 60_000);
    const [expiredRow] = await db
      .insert(userFeedRules)
      .values({
        userId: userAId,
        action: "boost",
        topicText: "Topik Kedaluwarsa",
        normalizedTerms: ["topik", "kedaluwarsa"],
        durationDays: 7,
        expiresAt: expiredDate,
      })
      .returning();

    const prefsRes = await userA.get("/api/creator/feed/preferences");
    expect(prefsRes.status).toBe(200);
    const prefs = prefsRes.body.data as FeedPreferencesDto;
    expect(prefs.rules).toHaveLength(2);
    expect(prefs.rules.some((r) => r.id === expiredRow!.id)).toBe(false);

    // User B cannot delete User A's rule
    const crossDelete = await userB
      .delete(`/api/creator/feed/rules/${encodeURIComponent(r1.body.data.id)}`)
      .set(originHeader);
    expect(crossDelete.status).toBe(404);

    // Add 18 more active rules (total 20 active; expired rule must NOT count toward active cap)
    for (let i = 1; i <= 18; i++) {
      const res = await userA
        .post("/api/creator/feed/rules")
        .set(originHeader)
        .send({
          action: "boost",
          topicText: `Minat Aktif ${i}`,
          durationDays: 30,
        });
      expect(res.status).toBe(201);
    }

    const overflow = await userA
      .post("/api/creator/feed/rules")
      .set(originHeader)
      .send({
        action: "mute",
        topicText: "Aturan Kedua Puluh Satu",
        durationDays: 7,
      });
    expect(overflow.status).toBe(400);
    expect(overflow.body.error.code).toBe("FEED_RULE_LIMIT_REACHED");

    const delRes = await userA
      .delete(`/api/creator/feed/rules/${encodeURIComponent(r1.body.data.id)}`)
      .set(originHeader);
    expect(delRes.status).toBe(204);
  });

  it("returns curated and live feed topics and resolves English/Indonesian search synonyms", async () => {
    const suffix = randomUUID().slice(0, 6);
    const authorId = `topic-dir-author-${suffix}`;
    await db.insert(user).values({
      id: authorId,
      name: `Penulis Topik ${suffix}`,
      username: `penulis_topik_${suffix}`,
      email: `penulis-topik-${suffix}@example.com`,
      emailVerified: true,
    });

    const uniqueTopic = `Sastra Jepang ${suffix}`;
    await db.insert(creatorPosts).values({
      authorUserId: authorId,
      postType: "note",
      status: "published",
      accessTier: "free",
      bodyText: "Membahas novel klasik Jepang modern.",
      topicTag: uniqueTopic,
      publishedAt: new Date(),
    });

    const techSearch = await request(app).get(
      "/api/creator/feed/topics?q=tech",
    );
    expect(techSearch.status).toBe(200);
    const techDir = techSearch.body.data as FeedTopicsDirectoryDto;
    expect(techDir.curatedTopics.some((t) => t.slug === "teknologi")).toBe(
      true,
    );

    const ideaSearch = await request(app).get(
      "/api/creator/feed/topics?q=idea",
    );
    expect(ideaSearch.status).toBe(200);
    const ideaDir = ideaSearch.body.data as FeedTopicsDirectoryDto;
    expect(ideaDir.curatedTopics.some((t) => t.slug === "gagasan-esai")).toBe(
      true,
    );

    const liveSearch = await request(app).get(
      `/api/creator/feed/topics?q=${encodeURIComponent(`Jepang ${suffix}`)}`,
    );
    expect(liveSearch.status).toBe(200);
    const liveDir = liveSearch.body.data as FeedTopicsDirectoryDto;
    expect(
      liveDir.liveTopics.some(
        (t) => t.label === uniqueTopic && t.postCount >= 1,
      ),
    ).toBe(true);
  });

  it("filters mode=following strictly to followed users, followed publishers, and self (and signals requiresAuth to guests)", async () => {
    const guestRes = await request(app).get("/api/creator/feed?mode=following");
    expect(guestRes.status).toBe(200);
    const guestBody = guestRes.body.data as HomeFeedResponseDto;
    expect(guestBody.mode).toBe("following");
    expect(guestBody.requiresAuth).toBe(true);
    expect(guestBody.items).toEqual([]);

    const suffix = randomUUID().slice(0, 6);
    const viewer = agent(app);
    const viewerEmail = await signUp(viewer, `Following Viewer ${suffix}`);
    const viewerId = await getUserIdByEmail(viewerEmail);

    const followedAuthorId = `followed-auth-${suffix}`;
    const unfollowedAuthorId = `unfollowed-auth-${suffix}`;
    const pubAuthorId = `pub-auth-${suffix}`;
    await db.insert(user).values([
      {
        id: followedAuthorId,
        name: `Followed ${suffix}`,
        username: `followed_${suffix}`,
        email: `followed-${suffix}@example.com`,
        emailVerified: true,
      },
      {
        id: unfollowedAuthorId,
        name: `Unfollowed ${suffix}`,
        username: `unfollowed_${suffix}`,
        email: `unfollowed-${suffix}@example.com`,
        emailVerified: true,
      },
      {
        id: pubAuthorId,
        name: `PubReader ${suffix}`,
        username: `pubreader_${suffix}`,
        email: `pubreader-${suffix}@example.com`,
        emailVerified: true,
      },
    ]);

    const [pub] = await db
      .insert(publishers)
      .values({
        slug: `pub-feed-${suffix}`,
        name: `Penerbit Feed ${suffix}`,
        verificationStatus: "verified",
        city: "Jakarta",
      })
      .returning();

    const [pubBook] = await db
      .insert(books)
      .values({
        slug: `book-pub-feed-${suffix}`,
        title: `Buku Penerbit Diikuti ${suffix}`,
        author: "Penulis Buku",
        coverUrl: "https://example.com/cover.jpg",
        synopsis: "Sinopsis uji penerbit diikuti.",
        pageCount: 120,
        publisherId: pub!.id,
      })
      .returning();

    await db.insert(userFollows).values({
      followerUserId: viewerId,
      followingUserId: followedAuthorId,
    });
    await db.insert(publisherFollowers).values({
      publisherId: pub!.id,
      userId: viewerId,
    });

    const now = Date.now();
    const [followedPost, unfollowedPost, pubBookPost, selfPost] = await db
      .insert(creatorPosts)
      .values([
        {
          authorUserId: followedAuthorId,
          postType: "note",
          status: "published",
          accessTier: "free",
          bodyText: "Catatan dari akun yang diikuti.",
          publishedAt: new Date(now - 30_000),
        },
        {
          authorUserId: unfollowedAuthorId,
          postType: "note",
          status: "published",
          accessTier: "free",
          bodyText: "Catatan dari akun yang TIDAK diikuti.",
          publishedAt: new Date(now - 10_000),
        },
        {
          authorUserId: pubAuthorId,
          postType: "note",
          status: "published",
          accessTier: "free",
          bodyText: "Catatan menautkan buku dari penerbit diikuti.",
          quotedBookId: pubBook!.id,
          publishedAt: new Date(now - 20_000),
        },
        {
          authorUserId: viewerId,
          postType: "note",
          status: "published",
          accessTier: "free",
          bodyText: "Catatan milik sendiri.",
          publishedAt: new Date(now - 5_000),
        },
      ])
      .returning();

    const followingRes = await viewer.get(
      "/api/creator/feed?mode=following&limit=20",
    );
    expect(followingRes.status).toBe(200);
    const body = followingRes.body.data as HomeFeedResponseDto;
    expect(body.mode).toBe("following");
    expect(body.requiresAuth).toBe(false);
    const ids = body.items.map((item) => item.id);
    expect(ids).toContain(selfPost!.id);
    expect(ids).toContain(pubBookPost!.id);
    expect(ids).toContain(followedPost!.id);
    expect(ids).not.toContain(unfollowedPost!.id);
    // Strict chronological order: self (-5s) -> pubBook (-20s) -> followed (-30s)
    expect(ids.indexOf(selfPost!.id)).toBeLessThan(
      ids.indexOf(pubBookPost!.id),
    );
    expect(ids.indexOf(pubBookPost!.id)).toBeLessThan(
      ids.indexOf(followedPost!.id),
    );
  });

  it("matches topic feeds safely and prevents paid-body paywall oracle leakage", async () => {
    const suffix = randomUUID().slice(0, 6);
    const secretKeyword = `rahasiaoracle${suffix}`;
    const publicTopic = `quantumspec${suffix}`;

    const authorId = `topic-auth-${suffix}`;
    await db.insert(user).values({
      id: authorId,
      name: `Penulis Oracle ${suffix}`,
      username: `oracle_${suffix}`,
      email: `oracle-${suffix}@example.com`,
      emailVerified: true,
      authorStatus: "verified",
    });

    const [freeMatchPost, paidSecretPost] = await db
      .insert(creatorPosts)
      .values([
        {
          authorUserId: authorId,
          postType: "note",
          status: "published",
          accessTier: "free",
          topicTag: publicTopic,
          bodyText: `Catatan terbuka membahas #${publicTopic} dan ${secretKeyword}.`,
          publishedAt: new Date(),
        },
        {
          authorUserId: authorId,
          postType: "article",
          status: "published",
          accessTier: "paid",
          title: "Esai Umum Tanpa Kata Kunci",
          excerpt: "Ringkasan umum untuk pembaca luas.",
          topicTag: "Umum",
          bodyText: `Paragraf berbayar mengandung ${secretKeyword} yang tidak boleh bocor.`,
          publishedAt: new Date(),
        },
      ])
      .returning();

    const viewer = agent(app);
    await signUp(viewer, `Free Viewer ${suffix}`);

    // Searching by secret keyword must return the free note, NEVER the paid article
    const oracleRes = await viewer.get(
      `/api/creator/feed?mode=topic&topic=${encodeURIComponent(secretKeyword)}`,
    );
    expect(oracleRes.status).toBe(200);
    const oracleBody = oracleRes.body.data as HomeFeedResponseDto;
    expect(oracleBody.mode).toBe("topic");
    expect(oracleBody.items.map((i) => i.id)).toContain(freeMatchPost!.id);
    expect(oracleBody.items.map((i) => i.id)).not.toContain(paidSecretPost!.id);

    // Wildcard metacharacters must not act as SQL wildcards matching everything
    const wildcardRes = await viewer.get(
      `/api/creator/feed?mode=topic&topic=${encodeURIComponent("%%__nomatch")}`,
    );
    expect(wildcardRes.status).toBe(200);
    expect(wildcardRes.body.data.items).toEqual([]);
  });

  it("ranks mode=for_you with boost/mute rules, ignores expired rules, damps author streaks, and paginates stably via asOf", async () => {
    const suffix = randomUUID().slice(0, 6);
    const boostToken = `boosttok${suffix}`;
    const muteToken = `mutetok${suffix}`;
    const expiredToken = `exptok${suffix}`;

    const viewer = agent(app);
    const viewerEmail = await signUp(viewer, `Ranking Viewer ${suffix}`);
    const viewerId = await getUserIdByEmail(viewerEmail);

    const author1 = `rank-a1-${suffix}`;
    const author2 = `rank-a2-${suffix}`;
    await db.insert(user).values([
      {
        id: author1,
        name: `Rank Author 1 ${suffix}`,
        username: `rank_a1_${suffix}`,
        email: `rank-a1-${suffix}@example.com`,
        emailVerified: true,
      },
      {
        id: author2,
        name: `Rank Author 2 ${suffix}`,
        username: `rank_a2_${suffix}`,
        email: `rank-a2-${suffix}@example.com`,
        emailVerified: true,
      },
    ]);

    // Configure active boost + mute + expired boost rules
    await viewer
      .post("/api/creator/feed/rules")
      .set(originHeader)
      .send({ action: "boost", topicText: boostToken, durationDays: 7 });
    await viewer
      .post("/api/creator/feed/rules")
      .set(originHeader)
      .send({ action: "mute", topicText: muteToken, durationDays: 7 });
    await db.insert(userFeedRules).values({
      userId: viewerId,
      action: "boost",
      topicText: expiredToken,
      normalizedTerms: [expiredToken],
      durationDays: 7,
      expiresAt: new Date(Date.now() - 120_000),
    });

    // Use current/past timestamps only (never future) and clean up in finally so parallel tests stay isolated
    const baseMs = Date.now() - 2_000;
    const insertedPosts = await db
      .insert(creatorPosts)
      .values([
        {
          authorUserId: author2,
          postType: "note",
          status: "published",
          accessTier: "free",
          topicTag: boostToken,
          bodyText: `Diskusi mendalam tentang ${boostToken}.`,
          publishedAt: new Date(baseMs - 4 * 3_600_000),
        },
        {
          authorUserId: author2,
          postType: "note",
          status: "published",
          accessTier: "free",
          bodyText: "Catatan netral yang baru terbit.",
          publishedAt: new Date(baseMs - 10_000),
        },
        {
          authorUserId: author2,
          postType: "note",
          status: "published",
          accessTier: "free",
          topicTag: muteToken,
          bodyText: `Topik yang dikurangi ${muteToken}.`,
          publishedAt: new Date(baseMs - 1_000),
        },
        {
          authorUserId: author2,
          postType: "note",
          status: "published",
          accessTier: "free",
          topicTag: expiredToken,
          bodyText: `Topik aturan kedaluwarsa ${expiredToken}.`,
          publishedAt: new Date(baseMs - 30_000),
        },
        {
          authorUserId: author1,
          postType: "note",
          status: "published",
          accessTier: "free",
          bodyText: "Kiriman beruntun 1 oleh penulis 1.",
          publishedAt: new Date(baseMs - 2_000),
        },
        {
          authorUserId: author1,
          postType: "note",
          status: "published",
          accessTier: "free",
          bodyText: "Kiriman beruntun 2 oleh penulis 1.",
          publishedAt: new Date(baseMs - 3_000),
        },
        {
          authorUserId: author1,
          postType: "note",
          status: "published",
          accessTier: "free",
          bodyText: "Kiriman beruntun 3 oleh penulis 1.",
          publishedAt: new Date(baseMs - 4_000),
        },
      ])
      .returning();

    const [
      boostedOlder,
      neutralNewer,
      mutedNewest,
      expiredOlder,
      streak1,
      streak2,
      streak3,
    ] = insertedPosts;
    const cleanupPostIds = insertedPosts.map((p) => p.id);

    try {
      const asOfIso = new Date(baseMs).toISOString();
      const resFull = await viewer.get(
        `/api/creator/feed?mode=for_you&limit=40&asOf=${encodeURIComponent(asOfIso)}`,
      );
      expect(resFull.status).toBe(200);
      const bodyFull = resFull.body.data as HomeFeedResponseDto;
      const rankedIds = bodyFull.items.map((item) => item.id);

      // Boosted older post must outrank newer neutral post and expired-rule post
      expect(rankedIds.indexOf(boostedOlder!.id)).toBeGreaterThanOrEqual(0);
      expect(rankedIds.indexOf(neutralNewer!.id)).toBeGreaterThanOrEqual(0);
      expect(rankedIds.indexOf(expiredOlder!.id)).toBeGreaterThanOrEqual(0);
      expect(rankedIds.indexOf(boostedOlder!.id)).toBeLessThan(
        rankedIds.indexOf(neutralNewer!.id),
      );
      expect(rankedIds.indexOf(expiredOlder!.id)).toBeGreaterThan(
        rankedIds.indexOf(neutralNewer!.id),
      );

      // Muted post must rank below neutral post
      const mutedIdx = rankedIds.indexOf(mutedNewest!.id);
      if (mutedIdx !== -1) {
        expect(mutedIdx).toBeGreaterThan(rankedIds.indexOf(neutralNewer!.id));
      }

      // Author diversity: 3 consecutive posts by author1 must not appear back-to-back
      const streakIds = new Set([streak1!.id, streak2!.id, streak3!.id]);
      const streakPositions = rankedIds
        .map((id, idx) => (streakIds.has(id) ? idx : -1))
        .filter((idx) => idx >= 0);
      expect(streakPositions).toHaveLength(3);
      const hasTripleAdjacent =
        streakPositions[1] === streakPositions[0]! + 1 &&
        streakPositions[2] === streakPositions[1]! + 1;
      expect(hasTripleAdjacent).toBe(false);

      // Stable pagination via nextCursor with frozen asOf: no duplicates across page 1 & page 2
      const page1Res = await viewer.get(
        `/api/creator/feed?mode=for_you&limit=3&asOf=${encodeURIComponent(asOfIso)}`,
      );
      expect(page1Res.status).toBe(200);
      const page1 = page1Res.body.data as HomeFeedResponseDto;
      expect(page1.items).toHaveLength(3);
      expect(page1.nextCursor).toBeTruthy();

      // Insert a brand-new post AFTER asOfIso between page 1 and page 2
      const [afterAsOfPost] = await db
        .insert(creatorPosts)
        .values({
          authorUserId: author2,
          postType: "note",
          status: "published",
          accessTier: "free",
          bodyText:
            "Postingan baru setelah asOf tidak boleh menggeser halaman 2.",
          publishedAt: new Date(baseMs + 500),
        })
        .returning({ id: creatorPosts.id });
      if (afterAsOfPost) cleanupPostIds.push(afterAsOfPost.id);

      const page2Res = await viewer.get(
        `/api/creator/feed?mode=for_you&limit=3&cursor=${encodeURIComponent(page1.nextCursor!)}`,
      );
      expect(page2Res.status).toBe(200);
      const page2 = page2Res.body.data as HomeFeedResponseDto;
      expect(page2.items).toHaveLength(3);
      const page1Ids = new Set(page1.items.map((i) => i.id));
      for (const item of page2.items) {
        expect(page1Ids.has(item.id)).toBe(false);
      }
    } finally {
      await db
        .delete(creatorPosts)
        .where(inArray(creatorPosts.id, cleanupPostIds));
    }
  });

  it("matches multi-word custom topics and rules using AND semantics rather than single-token OR", async () => {
    const suffix = randomUUID().slice(0, 6);
    const wordA = `spoil${suffix}`;
    const wordB = `nov${suffix}`;
    const multiPhrase = `${wordA} ${wordB}`;

    const viewer = agent(app);
    await signUp(viewer, `MultiWord Viewer ${suffix}`);

    const authorId = `mw-auth-${suffix}`;
    await db.insert(user).values({
      id: authorId,
      name: `MW Author ${suffix}`,
      username: `mw_${suffix}`,
      email: `mw-${suffix}@example.com`,
      emailVerified: true,
    });

    await viewer
      .post("/api/creator/feed/rules")
      .set(originHeader)
      .send({ action: "mute", topicText: multiPhrase, durationDays: 7 });

    const now = Date.now() - 2_000;
    const inserted = await db
      .insert(creatorPosts)
      .values([
        {
          authorUserId: authorId,
          postType: "note",
          status: "published",
          accessTier: "free",
          bodyText: `Hati-hati ${wordA} besar untuk ${wordB} terbaru.`,
          publishedAt: new Date(now - 1_000),
        },
        {
          authorUserId: authorId,
          postType: "note",
          status: "published",
          accessTier: "free",
          bodyText: `Rekomendasi ${wordB} klasik untuk akhir pekan.`,
          publishedAt: new Date(now - 5_000),
        },
      ])
      .returning();
    const [bothWordsPost, onlyWordBPost] = inserted;

    try {
      // Custom multi-word topic must match post containing both tokens, NOT post with only wordB
      const topicRes = await viewer.get(
        `/api/creator/feed?mode=topic&topic=${encodeURIComponent(multiPhrase)}`,
      );
      expect(topicRes.status).toBe(200);
      const topicIds = (topicRes.body.data as HomeFeedResponseDto).items.map(
        (i) => i.id,
      );
      expect(topicIds).toContain(bothWordsPost!.id);
      expect(topicIds).not.toContain(onlyWordBPost!.id);

      // Muting multiPhrase must demote bothWordsPost below onlyWordBPost (not mute onlyWordBPost)
      const fyRes = await viewer.get(
        `/api/creator/feed?mode=for_you&limit=40&asOf=${encodeURIComponent(new Date(now).toISOString())}`,
      );
      expect(fyRes.status).toBe(200);
      const fyIds = (fyRes.body.data as HomeFeedResponseDto).items.map(
        (i) => i.id,
      );
      const onlyBIdx = fyIds.indexOf(onlyWordBPost!.id);
      const bothIdx = fyIds.indexOf(bothWordsPost!.id);
      expect(onlyBIdx).toBeGreaterThanOrEqual(0);
      if (bothIdx !== -1) {
        expect(onlyBIdx).toBeLessThan(bothIdx);
      }
    } finally {
      await db.delete(creatorPosts).where(
        inArray(
          creatorPosts.id,
          inserted.map((p) => p.id),
        ),
      );
    }
  });
});
