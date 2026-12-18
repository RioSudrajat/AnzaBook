import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";
import type { FollowingActivityItemDto } from "@starter/shared/types";
import { createApp } from "../app";
import { db } from "../db";
import {
  books,
  communityCalendarFollowers,
  communityCalendars,
  communityEvents,
  creatorPosts,
  publisherFollowers,
  publishers,
  user,
  userFollows,
} from "../db/schema";
import { agent, originHeader, signUp } from "./helpers";

const app = createApp();

describe("Discovery following activity & seen tracking", () => {
  it("rejects unauthenticated requests to following activity and seen endpoints", async () => {
    const resList = await request(app).get("/api/social/following/activity");
    expect(resList.status).toBe(401);

    const resSeen = await request(app)
      .post("/api/social/following/seen")
      .set(originHeader)
      .send({ entityType: "user", entityId: "any-id" });
    expect(resSeen.status).toBe(401);
  });

  it("tracks unread updates accurately without false unread, respects visibility/moderation/blocks, and clears on markSeen", async () => {
    const suffix = randomUUID().slice(0, 8);
    const viewerClient = agent(app);
    const viewerEmail = await signUp(viewerClient, `Viewer ${suffix}`);
    const [viewerRow] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, viewerEmail))
      .limit(1);
    const viewerId = viewerRow!.id;

    // Seed author with an OLD post (created 2 hours ago)
    const authorId = `author-follow-${suffix}`;
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await db.insert(user).values({
      id: authorId,
      name: `Penulis ${suffix}`,
      username: `penulis_${suffix}`,
      email: `penulis-${suffix}@example.com`,
      emailVerified: true,
      authorStatus: "verified",
    });

    await db.insert(creatorPosts).values({
      authorUserId: authorId,
      postType: "note",
      status: "published",
      bodyText: "Catatan lama sebelum diikuti",
      publishedAt: twoHoursAgo,
      createdAt: twoHoursAgo,
    });

    // Seed verified publisher & verified community
    const [pub] = await db
      .insert(publishers)
      .values({
        slug: `pub-act-${suffix}`,
        name: `Penerbit ${suffix}`,
        verificationStatus: "verified",
        city: "Bandung",
      })
      .returning();

    const [comm] = await db
      .insert(communityCalendars)
      .values({
        slug: `comm-act-${suffix}`,
        name: `Komunitas ${suffix}`,
        verificationStatus: "verified",
        city: "Bandung",
        createdByUserId: authorId,
      })
      .returning();

    // Viewer follows all 3 NOW (after the old post)
    const followTime = new Date(Date.now() - 10_000);
    await db.insert(userFollows).values({
      followerUserId: viewerId,
      followingUserId: authorId,
      createdAt: followTime,
    });
    await db.insert(publisherFollowers).values({
      publisherId: pub!.id,
      userId: viewerId,
      createdAt: followTime,
    });
    await db.insert(communityCalendarFollowers).values({
      calendarId: comm!.id,
      userId: viewerId,
      createdAt: followTime,
    });

    // 1. False unread guard: author's old post must NOT trigger green dot
    const initialRes = await viewerClient.get("/api/social/following/activity");
    expect(initialRes.status).toBe(200);
    expect(initialRes.headers["cache-control"]).toContain("no-store");
    const initialItems = initialRes.body.data as FollowingActivityItemDto[];
    expect(initialItems).toHaveLength(3);
    for (const item of initialItems) {
      expect(item.hasUnreadUpdate).toBe(false);
      expect(item.followerCount).toBeGreaterThanOrEqual(1);
      expect(item.isFollowing).toBe(true);
    }

    // 2. Private-link community event must NOT trigger green dot
    const startsAt = new Date(Date.now() + 86_400_000);
    const endsAt = new Date(Date.now() + 90_000_000);
    await db.insert(communityEvents).values({
      slug: `priv-evt-${suffix}`,
      calendarId: comm!.id,
      title: `Agenda Privat ${suffix}`,
      description: "Khusus undangan",
      coverUrl: "/icon.svg",
      visibility: "private_link",
      status: "published",
      startsAt,
      endsAt,
      createdAt: new Date(Date.now() - 6000),
    });

    const afterPrivateEvt = await viewerClient.get(
      "/api/social/following/activity",
    );
    const commAfterPrivate = (
      afterPrivateEvt.body.data as FollowingActivityItemDto[]
    ).find((i) => i.id === comm!.id);
    expect(commAfterPrivate?.hasUnreadUpdate).toBe(false);

    // 3. Public event, new publisher book, and new author note trigger unread updates
    await db.insert(communityEvents).values({
      slug: `pub-evt-${suffix}`,
      calendarId: comm!.id,
      title: `Agenda Publik ${suffix}`,
      description: "Terbuka untuk pembaca",
      coverUrl: "/icon.svg",
      visibility: "public",
      status: "published",
      startsAt,
      endsAt,
      createdAt: new Date(Date.now() - 5000),
    });

    await db.insert(books).values({
      slug: `pub-book-${suffix}`,
      title: `Buku Baru ${suffix}`,
      author: `Penulis ${suffix}`,
      publisherId: pub!.id,
      coverUrl: "/icon.svg",
      synopsis: "Sinopsis buku baru",
      pageCount: 140,
      createdAt: new Date(Date.now() - 4000),
    });

    const [newNote] = await db
      .insert(creatorPosts)
      .values({
        authorUserId: authorId,
        postType: "note",
        status: "published",
        bodyText: "Catatan baru sesudah diikuti",
        publishedAt: new Date(Date.now() - 3000),
        createdAt: new Date(Date.now() - 3000),
      })
      .returning();

    const updatedRes = await viewerClient.get("/api/social/following/activity");
    expect(updatedRes.status).toBe(200);
    const updatedItems = updatedRes.body.data as FollowingActivityItemDto[];
    // Most recent unread item (author's new note) floats to front
    expect(updatedItems[0]?.id).toBe(authorId);
    expect(updatedItems[0]?.hasUnreadUpdate).toBe(true);
    expect(updatedItems[0]?.latestActivityKind).toBe("note");

    const pubItem = updatedItems.find((i) => i.id === pub!.id);
    expect(pubItem?.hasUnreadUpdate).toBe(true);
    expect(pubItem?.latestActivityKind).toBe("book");

    const commItem = updatedItems.find((i) => i.id === comm!.id);
    expect(commItem?.hasUnreadUpdate).toBe(true);
    expect(commItem?.latestActivityKind).toBe("event");

    // 4. Invalid publisher UUID returns 422 from Zod validation (never 500)
    const badSeen = await viewerClient
      .post("/api/social/following/seen")
      .set(originHeader)
      .send({ entityType: "publisher", entityId: "not-a-uuid" });
    expect(badSeen.status).toBe(422);

    // 5. Mark publisher seen -> clears publisher dot immediately (idempotent)
    const markPub = await viewerClient
      .post("/api/social/following/seen")
      .set(originHeader)
      .send({ entityType: "publisher", entityId: pub!.id });
    expect(markPub.status).toBe(200);
    expect(typeof markPub.body.data.lastSeenAt).toBe("string");

    const afterSeenRes = await viewerClient.get(
      "/api/social/following/activity",
    );
    const pubAfterSeen = (
      afterSeenRes.body.data as FollowingActivityItemDto[]
    ).find((i) => i.id === pub!.id);
    expect(pubAfterSeen?.hasUnreadUpdate).toBe(false);

    // 6. Moderating the author's new note turns off unread dot without needing markSeen
    await db
      .update(creatorPosts)
      .set({ moderatedAt: new Date() })
      .where(eq(creatorPosts.id, newNote!.id));

    const afterModRes = await viewerClient.get(
      "/api/social/following/activity",
    );
    const authorAfterMod = (
      afterModRes.body.data as FollowingActivityItemDto[]
    ).find((i) => i.id === authorId);
    expect(authorAfterMod?.hasUnreadUpdate).toBe(false);

    // 7. Blocking author removes them from following activity
    const blockRes = await viewerClient
      .post(`/api/creator/users/${encodeURIComponent(authorId)}/block`)
      .set(originHeader);
    expect(blockRes.status).toBe(201);

    const afterBlockRes = await viewerClient.get(
      "/api/social/following/activity",
    );
    expect(
      (afterBlockRes.body.data as FollowingActivityItemDto[]).some(
        (i) => i.id === authorId,
      ),
    ).toBe(false);
  });
});
