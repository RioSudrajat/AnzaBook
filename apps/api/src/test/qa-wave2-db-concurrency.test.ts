import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { and, eq, or } from "drizzle-orm";
import { createApp } from "../app";
import { db } from "../db";
import {
  adminAuditLogs,
  bookChapters,
  bookHighlights,
  books,
  creatorContentReports,
  creatorPostLikes,
  creatorPostReplies,
  manuscriptChapters,
  manuscriptSubmissions,
  membershipOrders,
  memberships,
  paragraphComments,
  publisherMembers,
  publishers,
  user,
  userFollows,
} from "../db/schema";
import { publishPublisherManuscript } from "../services/publisher-publishing.service";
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

async function setUserRoleByEmail(
  email: string,
  role: string,
): Promise<string> {
  const id = await getUserIdByEmail(email);
  await db.update(user).set({ role }).where(eq(user.id, id));
  return id;
}

describe("Wave 2: Database Integrity, Non-Destructive Revisions, Concurrency & Idempotency", () => {
  it("preserves admin_audit_logs with actor snapshot when a staff user is deleted", async () => {
    const tempAdmin = agent(app);
    const tempEmail = await signUp(tempAdmin, "Deleted Staff W2");
    const tempId = await setUserRoleByEmail(tempEmail, "super_admin");

    const targetClient = agent(app);
    const targetEmail = await signUp(targetClient, "Audit Target W2");
    const targetId = await getUserIdByEmail(targetEmail);

    const verifyRes = await tempAdmin
      .patch(`/api/admin/users/${encodeURIComponent(targetId)}/verify-email`)
      .set(originHeader)
      .send({ reason: "Uji audit bertahan saat staf dihapus" });
    expect(verifyRes.status).toBe(200);

    // Delete the staff user record. Audit log MUST remain intact with actorUserId = null & snapshot!
    await db.delete(user).where(eq(user.id, tempId));

    const logs = await db
      .select()
      .from(adminAuditLogs)
      .where(
        and(
          eq(adminAuditLogs.targetId, targetId),
          eq(adminAuditLogs.action, "user.email.verify_manual"),
        ),
      );
    expect(logs.length).toBe(1);
    expect(logs[0]!.actorUserId).toBeNull();
  });

  it("preserves book_chapters UUIDs, reader highlights, and paragraph comments across catalog revision", async () => {
    const ownerClient = agent(app);
    const ownerEmail = await signUp(ownerClient, "Rev Publisher Owner W2");
    const ownerId = await getUserIdByEmail(ownerEmail);

    const readerClient = agent(app);
    const readerEmail = await signUp(readerClient, "Rev Reader W2");
    const readerId = await getUserIdByEmail(readerEmail);

    const [pub] = await db
      .insert(publishers)
      .values({
        slug: `rev-pub-w2-${Date.now()}`,
        name: "Penerbit Revisi W2",
        verificationStatus: "verified",
      })
      .returning();

    await db.insert(publisherMembers).values({
      publisherId: pub.id,
      userId: ownerId,
      role: "owner",
    });

    const [book] = await db
      .insert(books)
      .values({
        slug: `rev-book-w2-${Date.now()}`,
        title: "Buku Revisi Katalog W2",
        author: "Penulis Revisi",
        coverUrl: "/uploads/rev-cover.jpg",
        pageCount: 60,
        synopsis: "Sinopsis buku revisi katalog panjang yang valid.",
        publisherId: pub.id,
        authorUserId: ownerId,
      })
      .returning();

    const [chapter1] = await db
      .insert(bookChapters)
      .values({
        bookId: book.id,
        chapterNumber: 1,
        titleId: "Bab 1 Versi Lama",
        contentId: "Paragraf lama pertama untuk diuji sorotannya.",
      })
      .returning();

    const [highlight] = await db
      .insert(bookHighlights)
      .values({
        userId: readerId,
        bookId: book.id,
        chapterId: chapter1.id,
        chapterNumber: 1,
        selectedText: "Paragraf lama pertama",
      })
      .returning();

    const [comment] = await db
      .insert(paragraphComments)
      .values({
        userId: readerId,
        chapterId: chapter1.id,
        paragraphIndex: 0,
        content: "Komentar pembaca tidak boleh hilang saat revisi katalog.",
      })
      .returning();

    const [revisionMs] = await db
      .insert(manuscriptSubmissions)
      .values({
        authorUserId: ownerId,
        publisherId: pub.id,
        slug: `rev-ms-w2-${Date.now()}`,
        title: "Buku Revisi Katalog W2 (Edisi 2)",
        synopsis: "Sinopsis edisi revisi kedua yang diperbarui dengan lengkap.",
        proposedDigitalPolicy: "nakama_subscription",
        status: "in_editing",
        publishedBookId: book.id,
        isCatalogRevision: true,
      })
      .returning();

    await db.insert(manuscriptChapters).values({
      manuscriptId: revisionMs.id,
      chapterNumber: 1,
      titleId: "Bab 1 Edisi Revisi",
      contentId: "Paragraf edisi revisi yang telah disunting rapi oleh editor.",
      estimatedMinutes: 6,
    });

    await publishPublisherManuscript(ownerId, pub.slug, revisionMs.id);

    const [chapterAfter] = await db
      .select()
      .from(bookChapters)
      .where(
        and(
          eq(bookChapters.bookId, book.id),
          eq(bookChapters.chapterNumber, 1),
        ),
      );
    expect(chapterAfter).toBeDefined();
    expect(chapterAfter!.id).toBe(chapter1.id);
    expect(chapterAfter!.titleId).toBe("Bab 1 Edisi Revisi");
    expect(chapterAfter!.wordCount).toBeGreaterThan(0);

    const [highlightAfter] = await db
      .select()
      .from(bookHighlights)
      .where(eq(bookHighlights.id, highlight.id));
    expect(highlightAfter).toBeDefined();
    expect(highlightAfter!.chapterId).toBe(chapter1.id);

    const [commentAfter] = await db
      .select()
      .from(paragraphComments)
      .where(eq(paragraphComments.id, comment.id));
    expect(commentAfter).toBeDefined();
    expect(commentAfter!.chapterId).toBe(chapter1.id);
  });

  it("validates postType mismatch, unifies article likes, supports requestId idempotency, cleans polymorphic orphans, and removes follows on block", async () => {
    const authorClient = agent(app);
    const authorEmail = await signUp(authorClient, "Idem Author W2");
    const authorId = await getUserIdByEmail(authorEmail);

    const readerClient = agent(app);
    const readerEmail = await signUp(readerClient, "Idem Reader W2");
    const readerId = await getUserIdByEmail(readerEmail);

    const reqId = randomUUID();
    const firstCreate = await authorClient
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        requestId: reqId,
        postType: "article",
        status: "published",
        accessTier: "free",
        title: "Artikel Uji Idempotensi W2",
        bodyText: "Isi artikel untuk uji idempotensi dan targetType.",
      });
    expect(firstCreate.status).toBe(201);
    const articleId = firstCreate.body.data.id as string;

    // Duplicate requestId returns the exact same post without creating a second row.
    const dupCreate = await authorClient
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        requestId: reqId,
        postType: "article",
        status: "published",
        accessTier: "free",
        title: "Artikel Uji Idempotensi W2",
        bodyText: "Isi artikel untuk uji idempotensi dan targetType.",
      });
    expect([200, 201]).toContain(dupCreate.status);
    expect(dupCreate.body.data.id).toBe(articleId);

    // Fetching an article via /discussions/note/:id MUST return 404.
    const wrongType = await readerClient.get(
      `/api/creator/discussions/note/${encodeURIComponent(articleId)}`,
    );
    expect(wrongType.status).toBe(404);

    // Like via /posts/:id/like and then unlike via /discussions/article/:id/like must act on the SAME target_type ('article')!
    const likeViaPost = await readerClient
      .post(`/api/creator/posts/${encodeURIComponent(articleId)}/like`)
      .set(originHeader);
    expect(likeViaPost.status).toBe(200);
    expect(likeViaPost.body.data).toEqual({ liked: true, likeCount: 1 });

    const unlikeViaDiscussion = await readerClient
      .post(
        `/api/creator/discussions/article/${encodeURIComponent(articleId)}/like`,
      )
      .set(originHeader);
    expect(unlikeViaDiscussion.status).toBe(200);
    expect(unlikeViaDiscussion.body.data).toEqual({
      liked: false,
      likeCount: 0,
    });

    // Re-like, reply, and report -> then delete article -> ALL polymorphic rows cleaned up.
    await readerClient
      .post(
        `/api/creator/discussions/article/${encodeURIComponent(articleId)}/like`,
      )
      .set(originHeader);
    const replyReqId = randomUUID();
    const r1 = await readerClient
      .post(
        `/api/creator/discussions/article/${encodeURIComponent(articleId)}/replies`,
      )
      .set(originHeader)
      .send({ requestId: replyReqId, bodyText: "Balasan idempoten W2" });
    const r2 = await readerClient
      .post(
        `/api/creator/discussions/article/${encodeURIComponent(articleId)}/replies`,
      )
      .set(originHeader)
      .send({ requestId: replyReqId, bodyText: "Balasan idempoten W2" });
    expect(r1.status).toBe(201);
    expect(r2.body.data.id).toBe(r1.body.data.id);

    const rep1 = await readerClient
      .post("/api/creator/reports")
      .set(originHeader)
      .send({ targetType: "post", targetId: articleId, reason: "spam" });
    const rep2 = await readerClient
      .post("/api/creator/reports")
      .set(originHeader)
      .send({ targetType: "post", targetId: articleId, reason: "spam" });
    expect(rep1.status).toBe(201);
    expect(rep2.body.data.id).toBe(rep1.body.data.id);

    const delRes = await authorClient
      .delete(`/api/creator/posts/${encodeURIComponent(articleId)}`)
      .set(originHeader);
    expect(delRes.status).toBe(204);

    const [leftLikes, leftReplies, leftReports] = await Promise.all([
      db
        .select()
        .from(creatorPostLikes)
        .where(eq(creatorPostLikes.postId, articleId)),
      db
        .select()
        .from(creatorPostReplies)
        .where(eq(creatorPostReplies.postId, articleId)),
      db
        .select()
        .from(creatorContentReports)
        .where(eq(creatorContentReports.targetId, articleId)),
    ]);
    expect(leftLikes.length).toBe(0);
    expect(leftReplies.length).toBe(0);
    expect(leftReports.length).toBe(0);

    // Bidirectional follow removal on block.
    await readerClient
      .post("/api/social/follow")
      .set(originHeader)
      .send({ targetUserId: authorId });
    await authorClient
      .post("/api/social/follow")
      .set(originHeader)
      .send({ targetUserId: readerId });

    const blockRes = await authorClient
      .post(`/api/creator/users/${encodeURIComponent(readerId)}/block`)
      .set(originHeader);
    expect(blockRes.status).toBe(201);

    const remainingFollows = await db
      .select()
      .from(userFollows)
      .where(
        or(
          and(
            eq(userFollows.followerUserId, authorId),
            eq(userFollows.followingUserId, readerId),
          ),
          and(
            eq(userFollows.followerUserId, readerId),
            eq(userFollows.followingUserId, authorId),
          ),
        ),
      );
    expect(remainingFollows.length).toBe(0);
  });

  it("revokes active membership on paid order refund and rejects refunding non-paid orders", async () => {
    const finClient = agent(app);
    const finEmail = await signUp(finClient, "Finance Refund W2");
    await setUserRoleByEmail(finEmail, "finance_ops");

    const buyerClient = agent(app);
    const buyerEmail = await signUp(buyerClient, "Buyer Refund W2");
    const buyerId = await getUserIdByEmail(buyerEmail);

    const [pendingOrder] = await db
      .insert(membershipOrders)
      .values({
        requestId: randomUUID(),
        buyerId,
        beneficiaryId: buyerId,
        planId: "quarterly",
        months: 3,
        priceIdr: 49000,
        status: "pending",
      })
      .returning();

    const refundPending = await finClient
      .post(
        `/api/admin/transactions/memberships/${encodeURIComponent(pendingOrder.id)}/refund`,
      )
      .set(originHeader)
      .send({ reason: "Mencoba refund order belum bayar" });
    expect(refundPending.status).toBe(409);

    const [paidOrder] = await db
      .insert(membershipOrders)
      .values({
        requestId: randomUUID(),
        buyerId,
        beneficiaryId: buyerId,
        planId: "quarterly",
        months: 3,
        priceIdr: 49000,
        status: "paid",
        paidAt: new Date(),
      })
      .returning();

    const futureExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await db
      .insert(memberships)
      .values({
        userId: buyerId,
        expiresAt: futureExpiry,
        canceledAt: null,
      })
      .onConflictDoUpdate({
        target: memberships.userId,
        set: { expiresAt: futureExpiry, canceledAt: null },
      });

    const refundPaid = await finClient
      .post(
        `/api/admin/transactions/memberships/${encodeURIComponent(paidOrder.id)}/refund`,
      )
      .set(originHeader)
      .send({ reason: "Permintaan refund valid W2" });
    expect(refundPaid.status).toBe(200);

    const [membershipAfter] = await db
      .select()
      .from(memberships)
      .where(eq(memberships.userId, buyerId));
    expect(membershipAfter).toBeDefined();
    expect(membershipAfter!.canceledAt).not.toBeNull();
    expect(membershipAfter!.expiresAt.getTime()).toBeLessThanOrEqual(
      Date.now() + 5000,
    );
  });

  it("serializes concurrent super_admin demotions via advisory lock so at least one super_admin survives", async () => {
    const admin1 = agent(app);
    const email1 = await signUp(admin1, "Race Super 1");
    const id1 = await setUserRoleByEmail(email1, "super_admin");
    await db.update(user).set({ emailVerified: true }).where(eq(user.id, id1));

    const admin2 = agent(app);
    const email2 = await signUp(admin2, "Race Super 2");
    const id2 = await setUserRoleByEmail(email2, "super_admin");
    await db.update(user).set({ emailVerified: true }).where(eq(user.id, id2));

    // Demote all other seeded/previous super_admins so ONLY id1 and id2 remain.
    const allUsers = await db
      .select({ id: user.id, role: user.role })
      .from(user);
    for (const u of allUsers) {
      if (
        u.id !== id1 &&
        u.id !== id2 &&
        (u.role?.includes("super_admin") || u.role?.includes("admin"))
      ) {
        await db.update(user).set({ role: "user" }).where(eq(user.id, u.id));
      }
    }

    // Admin 1 tries to demote Admin 2 concurrently with Admin 2 trying to demote Admin 1.
    const [res1, res2] = await Promise.all([
      admin1
        .patch(`/api/admin/team/${encodeURIComponent(id2)}/roles`)
        .set(originHeader)
        .send({
          roles: ["support_viewer"],
          reason: "Uji race condition demote 1",
        }),
      admin2
        .patch(`/api/admin/team/${encodeURIComponent(id1)}/roles`)
        .set(originHeader)
        .send({
          roles: ["support_viewer"],
          reason: "Uji race condition demote 2",
        }),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses[0]).toBe(200);
    // The losing request is blocked either by stale-actor TOCTOU (403) or last-super-admin guard (400).
    expect([400, 403]).toContain(statuses[1]);

    const survivors = await db
      .select({ id: user.id, role: user.role })
      .from(user)
      .where(or(eq(user.id, id1), eq(user.id, id2)));
    const superCount = survivors.filter((u) =>
      u.role?.includes("super_admin"),
    ).length;
    expect(superCount).toBe(1);
  });
});
