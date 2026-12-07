import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createApp } from "../app";
import { db } from "../db";
import { memberships, user } from "../db/schema";
import { agent, originHeader, signUp } from "./helpers";

const app = createApp();

async function getUserIdByEmail(email: string): Promise<string> {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  if (!row) throw new Error(`User not found: ${email}`);
  return row.id;
}

describe("Wave 3: Keyset Cursor Feed Pagination, Real likedByMe, Reply Pagination & Admin Offset Caps", () => {
  it("supports keyset cursor pagination on /api/creator/feed and returns real likedByMe on note & article cards", async () => {
    const author = agent(app);
    await signUp(author, "Cursor Author W3");

    const createdIds: string[] = [];
    for (let i = 1; i <= 5; i++) {
      const res = await author
        .post("/api/creator/posts")
        .set(originHeader)
        .send({
          postType: i % 2 === 0 ? "article" : "note",
          status: "published",
          accessTier: "free",
          title: i % 2 === 0 ? `Artikel Cursor ${i}` : undefined,
          bodyText: `Konten uji cursor halaman #${i} untuk Wave 3.`,
        });
      expect(res.status).toBe(201);
      createdIds.push(res.body.data.id as string);
    }

    // Like the latest note and the latest article.
    const latestNoteId = createdIds[4]!;
    const latestArticleId = createdIds[3]!;
    await author
      .post(
        `/api/creator/discussions/note/${encodeURIComponent(latestNoteId)}/like`,
      )
      .set(originHeader);
    await author
      .post(
        `/api/creator/discussions/article/${encodeURIComponent(latestArticleId)}/like`,
      )
      .set(originHeader);

    // Page 1 with limit=2 -> must return nextCursor and real likedByMe flags.
    const page1 = await author.get("/api/creator/feed?limit=2");
    expect(page1.status).toBe(200);
    expect(page1.body.data.items.length).toBe(2);
    expect(typeof page1.body.data.nextCursor).toBe("string");

    const noteItem = page1.body.data.items.find(
      (i: { id: string }) => i.id === latestNoteId,
    );
    const articleItem = page1.body.data.items.find(
      (i: { id: string }) => i.id === latestArticleId,
    );
    expect(noteItem?.likedByMe).toBe(true);
    expect(articleItem?.likedByMe).toBe(true);

    // Page 2 using nextCursor -> must NOT overlap with Page 1!
    const page2 = await author.get(
      `/api/creator/feed?limit=2&cursor=${encodeURIComponent(page1.body.data.nextCursor)}`,
    );
    expect(page2.status).toBe(200);
    expect(page2.body.data.items.length).toBe(2);
    const page1Ids = new Set(
      page1.body.data.items.map((i: { id: string }) => i.id),
    );
    for (const item of page2.body.data.items) {
      expect(page1Ids.has(item.id)).toBe(false);
    }

    // Excessive offset rejected with 422 (DoS protection).
    const hugeOffset = await author.get(
      "/api/creator/feed?limit=15&offset=500000",
    );
    expect(hugeOffset.status).toBe(422);
  });

  it("paginates discussion replies and caps admin list offsets while preserving SQL EXISTS filters", async () => {
    const client = agent(app);
    const email = await signUp(client, "Reply Page Author W3");
    const userId = await getUserIdByEmail(email);

    const postRes = await client
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "note",
        status: "published",
        accessTier: "free",
        bodyText: "Catatan dengan banyak balasan untuk paginasi Wave 3.",
      });
    const postId = postRes.body.data.id as string;

    for (let i = 1; i <= 4; i++) {
      await client
        .post(
          `/api/creator/discussions/note/${encodeURIComponent(postId)}/replies`,
        )
        .set(originHeader)
        .send({ bodyText: `Balasan uji ke-${i}` });
    }

    const rPage1 = await client.get(
      `/api/creator/discussions/note/${encodeURIComponent(postId)}?replyLimit=2&replyOffset=0`,
    );
    expect(rPage1.status).toBe(200);
    expect(rPage1.body.data.replies.length).toBe(2);
    expect(rPage1.body.data.hasMoreReplies).toBe(true);

    // Promote user to super_admin and check admin offset cap + SQL EXISTS filter.
    await db
      .update(user)
      .set({ role: "super_admin" })
      .where(eq(user.id, userId));
    await db
      .insert(memberships)
      .values({
        userId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        canceledAt: null,
      })
      .onConflictDoNothing();

    const hugeAdminOffset = await client.get("/api/admin/users?offset=500000");
    expect(hugeAdminOffset.status).toBe(422);

    const nakamaFilter = await client.get(
      `/api/admin/users?filter=nakama_active&search=${encodeURIComponent(email)}`,
    );
    expect(nakamaFilter.status).toBe(200);
    expect(
      nakamaFilter.body.data.some((u: { id: string }) => u.id === userId),
    ).toBe(true);
  });
});
