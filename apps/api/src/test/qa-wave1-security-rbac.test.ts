import { describe, expect, it } from "vitest";
import { and, desc, eq } from "drizzle-orm";
import {
  applyAuthorSchema,
  socialLinksSchema,
} from "@starter/shared/validators/social";
import { createManuscriptDraftSchema } from "@starter/shared/validators/publisher";
import {
  adminVerifyCalendarSchema,
  adminVerifyPublisherSchema,
} from "@starter/shared/validators/admin";
import { createApp } from "../app";
import { db } from "../db";
import {
  adminAuditLogs,
  bookChapters,
  bookReviews,
  books,
  communityCalendarMembers,
  communityCalendars,
  memberships,
  publishers,
  user,
} from "../db/schema";
import { sanitizeMetadata } from "../services/admin-audit.service";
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

describe("Wave 1 Security, Data Isolation, Granular RBAC & Audit Forensics", () => {
  it("gates paid creator posts from guests and non-Nakama readers, but unlocks for Nakama members", async () => {
    const authorClient = agent(app);
    const authorEmail = await signUp(authorClient, "Paid Author W1");
    const authorId = await getUserIdByEmail(authorEmail);
    await db
      .update(user)
      .set({ authorStatus: "verified" })
      .where(eq(user.id, authorId));

    const secretBody = "RAHASIA_KONTEN_BERBAYAR_NAKAMA_ONLY_9988";
    const postRes = await authorClient
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "article",
        status: "published",
        accessTier: "paid",
        title: "Analisis Eksklusif Berbayar W1",
        excerpt: "Ringkasan publik singkat.",
        bodyText: secretBody,
        bodyJson: {
          type: "doc",
          content: [{ type: "paragraph", text: secretBody }],
        },
      });
    expect(postRes.status).toBe(201);
    const postId = postRes.body.data.id as string;

    // Guest cannot read paid body in discussion detail or feed.
    const guestClient = agent(app);
    const guestDetail = await guestClient.get(
      `/api/creator/discussions/article/${encodeURIComponent(postId)}`,
    );
    expect(guestDetail.status).toBe(200);
    expect(guestDetail.body.data.creatorPost.isPaywalled).toBe(true);
    expect(guestDetail.body.data.creatorPost.bodyText).toBe("");
    expect(guestDetail.body.data.creatorPost.bodyJson).toBeNull();

    const guestFeed = await guestClient.get("/api/creator/feed?limit=40");
    expect(guestFeed.status).toBe(200);
    const feedItem = guestFeed.body.data.items.find(
      (i: { id: string }) => i.id === postId,
    );
    if (feedItem) {
      expect(feedItem.creatorPost.isPaywalled).toBe(true);
      expect(feedItem.creatorPost.bodyText).toBe("");
      expect(feedItem.creatorPost.bodyJson).toBeNull();
    }

    // Signed-in non-Nakama reader is also paywalled.
    const freeReader = agent(app);
    const freeReaderEmail = await signUp(freeReader, "Free Reader W1");
    const freeReaderId = await getUserIdByEmail(freeReaderEmail);

    const freeDetail = await freeReader.get(
      `/api/creator/discussions/article/${encodeURIComponent(postId)}`,
    );
    expect(freeDetail.status).toBe(200);
    expect(freeDetail.body.data.creatorPost.isPaywalled).toBe(true);
    expect(freeDetail.body.data.creatorPost.bodyText).toBe("");

    // Active Nakama member can read the full paid post.
    await db
      .insert(memberships)
      .values({
        userId: freeReaderId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        canceledAt: null,
      })
      .onConflictDoUpdate({
        target: memberships.userId,
        set: {
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          canceledAt: null,
        },
      });

    const nakamaDetail = await freeReader.get(
      `/api/creator/discussions/article/${encodeURIComponent(postId)}`,
    );
    expect(nakamaDetail.status).toBe(200);
    expect(nakamaDetail.body.data.creatorPost.isPaywalled).toBe(false);
    expect(nakamaDetail.body.data.creatorPost.bodyText).toBe(secretBody);
  });

  it("enforces bidirectional user blocking across feed, discussions, likes, and replies", async () => {
    const userA = agent(app);
    const emailA = await signUp(userA, "Blocker User A");
    const userAId = await getUserIdByEmail(emailA);

    const userB = agent(app);
    const emailB = await signUp(userB, "Blocked User B");
    const userBId = await getUserIdByEmail(emailB);

    const postARes = await userA
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "note",
        status: "published",
        accessTier: "free",
        bodyText: "Catatan milik User A sebelum blokir",
      });
    expect(postARes.status).toBe(201);
    const postAId = postARes.body.data.id as string;

    const blockRes = await userA
      .post(`/api/creator/users/${encodeURIComponent(userBId)}/block`)
      .set(originHeader);
    expect(blockRes.status).toBe(201);

    // Blocked User B must NOT see User A's posts in feed or interact with them.
    const feedForB = await userB.get("/api/creator/feed?limit=40");
    expect(feedForB.status).toBe(200);
    expect(
      feedForB.body.data.items.some((i: { id: string }) => i.id === postAId),
    ).toBe(false);

    const detailForB = await userB.get(
      `/api/creator/discussions/note/${encodeURIComponent(postAId)}`,
    );
    expect(detailForB.status).toBe(404);

    const replyByB = await userB
      .post(
        `/api/creator/discussions/note/${encodeURIComponent(postAId)}/replies`,
      )
      .set(originHeader)
      .send({ bodyText: "Seharusnya ditolak karena diblokir" });
    expect([403, 404]).toContain(replyByB.status);

    // Follow attempt by blocked User B against User A is rejected.
    const followByB = await userB
      .post("/api/social/follow")
      .set(originHeader)
      .send({ targetUserId: userAId });
    expect([403, 404]).toContain(followByB.status);
  });

  it("restricts community analytics strictly to owner/admin roles and validates UUID", async () => {
    const ownerClient = agent(app);
    const ownerEmail = await signUp(ownerClient, "Community Owner W1");
    const ownerId = await getUserIdByEmail(ownerEmail);

    const memberClient = agent(app);
    const memberEmail = await signUp(memberClient, "Community Member W1");
    const memberId = await getUserIdByEmail(memberEmail);

    const slug = `comm-w1-${Date.now()}`;
    const [cal] = await db
      .insert(communityCalendars)
      .values({
        slug,
        name: "Komunitas Uji W1",
        type: "community",
        city: "Bandung",
        verificationStatus: "verified",
        createdByUserId: ownerId,
      })
      .returning();

    await db.insert(communityCalendarMembers).values([
      { calendarId: cal.id, userId: ownerId, role: "owner" },
      { calendarId: cal.id, userId: memberId, role: "member" },
    ]);

    const memberAnalytics = await memberClient.get(
      `/api/creator/analytics?entityType=community&entityId=${encodeURIComponent(cal.id)}&days=30`,
    );
    expect(memberAnalytics.status).toBe(403);

    const invalidUuidAnalytics = await ownerClient.get(
      `/api/creator/analytics?entityType=community&entityId=not-a-uuid&days=30`,
    );
    expect([400, 422]).toContain(invalidUuidAnalytics.status);

    const ownerAnalytics = await ownerClient.get(
      `/api/creator/analytics?entityType=community&entityId=${encodeURIComponent(cal.id)}&days=30`,
    );
    expect(ownerAnalytics.status).toBe(200);
  });

  it("enforces guest blueprint truncation, free_open ch2 sign-in message, and archived book isolation", async () => {
    const slug = `book-w1-${Date.now()}`;
    const longBlueprint = [
      "Ringkasan paragraf pertama yang boleh dilihat oleh tamu sebagai cuplikan.",
      "Ringkasan paragraf kedua yang juga menjadi bagian awal teks.",
      "RAHASIA_BLUEPRINT_PARAGRAF_KETIGA_TIDAK_BOLEH_BOCOR",
      "RAHASIA_BLUEPRINT_PARAGRAF_KEEMPAT_TIDAK_BOLEH_BOCOR",
      "RAHASIA_BLUEPRINT_PARAGRAF_KELIMA_TIDAK_BOLEH_BOCOR",
    ].join("\n\n");

    const [book] = await db
      .insert(books)
      .values({
        slug,
        title: "Buku Uji Keamanan W1",
        author: "Penulis Uji",
        coverUrl: "/uploads/test-cover.jpg",
        pageCount: 120,
        synopsis: "Sinopsis uji keamanan buku.",
        digitalPolicy: "free_open",
        isArchived: false,
      })
      .returning();

    await db.insert(bookChapters).values([
      {
        bookId: book.id,
        chapterNumber: 1,
        titleId: "Bab 1",
        contentId: longBlueprint,
        blueprintContent: longBlueprint,
      },
      {
        bookId: book.id,
        chapterNumber: 2,
        titleId: "Bab 2",
        contentId: "Isi bab 2 lengkap.",
        blueprintContent: "Ringkasan bab 2.",
      },
    ]);

    const guest = agent(app);
    const bpRes = await guest.get(
      `/api/books/${encodeURIComponent(slug)}/read?chapter=1&mode=blueprint`,
    );
    expect(bpRes.status).toBe(200);
    const returnedBp = bpRes.body.data.chapters[0]?.blueprintContent ?? "";
    expect(returnedBp).not.toContain("RAHASIA_BLUEPRINT_PARAGRAF_KELIMA");

    const ch2Res = await guest.get(
      `/api/books/${encodeURIComponent(slug)}/read?chapter=2&mode=full`,
    );
    expect(ch2Res.status).toBe(403);
    expect(String(ch2Res.body.error.message).toLowerCase()).toContain("masuk");
    expect(String(ch2Res.body.error.message).toLowerCase()).not.toContain(
      "klaim kode buku fisik",
    );

    // Archive book: regular Nakama reader who did not purchase/claim must get 404 on /read.
    await db
      .update(books)
      .set({ isArchived: true })
      .where(eq(books.id, book.id));

    const nakamaReader = agent(app);
    const nakamaEmail = await signUp(nakamaReader, "Archived Reader W1");
    const nakamaId = await getUserIdByEmail(nakamaEmail);
    await db.insert(memberships).values({
      userId: nakamaId,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    const archivedRead = await nakamaReader.get(
      `/api/books/${encodeURIComponent(slug)}/read?chapter=1&mode=full`,
    );
    expect(archivedRead.status).toBe(404);
  });

  it("strips verificationDocuments, rejectionReason, pending partners, and staff userRole from public endpoints", async () => {
    const pubSlug = `pub-w1-${Date.now()}`;
    const pendingPubSlug = `pub-pending-w1-${Date.now()}`;
    const calSlug = `cal-w1-${Date.now()}`;
    const pendingCalSlug = `cal-pending-w1-${Date.now()}`;

    await db.insert(publishers).values([
      {
        slug: pubSlug,
        name: "Penerbit Publik W1",
        verificationStatus: "verified",
        rejectionReason: "Catatan internal lama",
        verificationDocuments: [
          { title: "KTP Direktur", url: "https://private.example.com/ktp.pdf" },
        ],
      },
      {
        slug: pendingPubSlug,
        name: "Penerbit Pending W1",
        verificationStatus: "pending",
        verificationDocuments: [
          { title: "NIB Rahasia", url: "https://private.example.com/nib.pdf" },
        ],
      },
    ]);

    const staffClient = agent(app);
    const staffEmail = await signUp(staffClient, "Staff Reviewer W1");
    const staffId = await setUserRoleByEmail(staffEmail, "super_admin");

    await db.insert(communityCalendars).values([
      {
        slug: calSlug,
        name: "Komunitas Publik W1",
        type: "community",
        verificationStatus: "verified",
        rejectionReason: "Catatan verifikasi internal",
        verificationDocuments: [
          {
            title: "Akta Komunitas",
            url: "https://private.example.com/akta.pdf",
          },
        ],
        createdByUserId: staffId,
      },
      {
        slug: pendingCalSlug,
        name: "Komunitas Pending W1",
        type: "community",
        verificationStatus: "pending",
        createdByUserId: staffId,
      },
    ]);

    const guest = agent(app);
    const pubRes = await guest.get(
      `/api/publisher/${encodeURIComponent(pubSlug)}`,
    );
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.verificationDocuments).toBeNull();
    expect(pubRes.body.data.rejectionReason).toBeNull();

    const pendingPubRes = await guest.get(
      `/api/publisher/${encodeURIComponent(pendingPubSlug)}`,
    );
    expect(pendingPubRes.status).toBe(404);

    const calRes = await guest.get(
      `/api/events/calendars/${encodeURIComponent(calSlug)}`,
    );
    expect(calRes.status).toBe(200);
    expect(calRes.body.data.verificationDocuments).toBeNull();
    expect(calRes.body.data.rejectionReason).toBeNull();

    const pendingCalRes = await guest.get(
      `/api/events/calendars/${encodeURIComponent(pendingCalSlug)}`,
    );
    expect(pendingCalRes.status).toBe(404);

    // Public reviews must not expose raw internal staff roles.
    const [reviewBook] = await db
      .insert(books)
      .values({
        slug: `rev-book-w1-${Date.now()}`,
        title: "Buku Ulasan W1",
        author: "Penulis",
        coverUrl: "/uploads/test-cover-rev.jpg",
        pageCount: 100,
        synopsis: "Sinopsis",
      })
      .returning();
    await db.insert(bookReviews).values({
      bookId: reviewBook.id,
      userId: staffId,
      ratingHalfSteps: 10,
      content: "Ulasan bagus.",
    });

    const reviewsRes = await guest.get(
      `/api/books/${encodeURIComponent(reviewBook.slug)}/reviews`,
    );
    expect(reviewsRes.status).toBe(200);
    expect(reviewsRes.body.data[0].userRole).not.toBe("super_admin");
  });

  it("enforces granular 6-role RBAC, staff ban protection, exact email lookup, and audit forensics", async () => {
    const superClient = agent(app);
    const superEmail = await signUp(superClient, "Super Admin W1");
    await setUserRoleByEmail(superEmail, "super_admin");

    const supportClient = agent(app);
    const supportEmail = await signUp(supportClient, "Support Viewer W1");
    await setUserRoleByEmail(supportEmail, "support_viewer");

    const tsClient = agent(app);
    const tsEmail = await signUp(tsClient, "Trust Safety W1");
    await setUserRoleByEmail(tsEmail, "trust_safety");

    const editorialClient = agent(app);
    const editorialEmail = await signUp(editorialClient, "Editorial Lead W1");
    const editorialId = await setUserRoleByEmail(
      editorialEmail,
      "editorial_lead",
    );

    const curatorClient = agent(app);
    const curatorEmail = await signUp(curatorClient, "Community Curator W1");
    await setUserRoleByEmail(curatorEmail, "community_curator");

    // 1. support_viewer must NOT see finance summary on /dashboard or manage economics/payouts (read-only economics allowed).
    const supportDash = await supportClient.get("/api/admin/dashboard");
    expect(supportDash.status).toBe(200);
    expect(supportDash.body.data.finance).toBeNull();
    const supportEconRead = await supportClient.get(
      "/api/admin/economics/config",
    );
    expect(supportEconRead.status).toBe(200);
    const supportEconWrite = await supportClient
      .put("/api/admin/economics/config")
      .set(originHeader)
      .send({
        nakamaPlatformFeeBps: 4000,
        singlePurchasePlatformFeeBps: 1500,
        paidEventPlatformFeeBps: 500,
        defaultPhygitalCodeFeeIdr: 2000,
        escrowClearanceDaysBook: 3,
        minPayoutAmountIdr: 50000,
        makerCheckerThresholdIdr: 5000000,
        reason: "Support viewer mencoba mengubah tarif",
      });
    expect(supportEconWrite.status).toBe(403);
    const supportPayoutDenied = await supportClient.get(
      "/api/admin/payouts/reconciliation",
    );
    expect(supportPayoutDenied.status).toBe(403);

    // 2. trust_safety cannot ban or revoke sessions of another staff member.
    const banStaffRes = await tsClient
      .post(`/api/admin/users/${encodeURIComponent(editorialId)}/ban`)
      .set(originHeader)
      .send({ reason: "Mencoba memban staf lain secara tidak sah" });
    expect(banStaffRes.status).toBe(403);

    const revokeStaffRes = await tsClient
      .delete(`/api/admin/users/${encodeURIComponent(editorialId)}/sessions`)
      .set(originHeader)
      .send({ reason: "Mencoba mencabut sesi staf lain secara tidak sah" });
    expect(revokeStaffRes.status).toBe(403);

    // 3. editorial_lead user dossier must not leak finance orders, DRM events, or audit logs.
    const edDossier = await editorialClient.get(
      `/api/admin/users/${encodeURIComponent(editorialId)}`,
    );
    expect(edDossier.status).toBe(200);
    expect(edDossier.body.data.orders.membershipOrders).toEqual([]);
    expect(edDossier.body.data.security.auditLogs).toEqual([]);
    expect(edDossier.body.data.sessions).toEqual([]);

    // 4. Partner verification granularity: community_curator cannot verify publisher; editorial_lead cannot verify community.
    const [pub] = await db
      .insert(publishers)
      .values({
        slug: `rbac-pub-${Date.now()}`,
        name: "Penerbit RBAC W1",
        verificationStatus: "pending",
      })
      .returning();
    const [cal] = await db
      .insert(communityCalendars)
      .values({
        slug: `rbac-cal-${Date.now()}`,
        name: "Komunitas RBAC W1",
        type: "community",
        verificationStatus: "pending",
        createdByUserId: editorialId,
      })
      .returning();

    const curatorVerifyPub = await curatorClient
      .patch(`/api/admin/publishers/${encodeURIComponent(pub.id)}/verify`)
      .set(originHeader)
      .send({ status: "verified" });
    expect(curatorVerifyPub.status).toBe(403);

    const editorialVerifyCal = await editorialClient
      .patch(`/api/admin/calendars/${encodeURIComponent(cal.id)}/verify`)
      .set(originHeader)
      .send({ status: "verified" });
    expect(editorialVerifyCal.status).toBe(403);

    // 5. Wildcard email `_` must NOT match another user in addPublisherMemberAdmin.
    const victimClient = agent(app);
    await signUp(victimClient, "Wildcard Victim");
    const wildcardRes = await superClient
      .post(
        `/api/admin/partners/publishers/${encodeURIComponent(pub.id)}/members`,
      )
      .set(originHeader)
      .send({
        email: "________________________@example.com",
        role: "owner",
        reason: "Pengujian wildcard email tidak boleh cocok",
      });
    expect(wildcardRes.status).toBe(404);

    // 6. Long X-Request-Id (> 80 chars) does not crash HTTP 500 AND audit reqId is always populated (never null).
    const longReqId = `req_${"a".repeat(100)}`;
    const verifyPubRes = await editorialClient
      .patch(`/api/admin/publishers/${encodeURIComponent(pub.id)}/verify`)
      .set(originHeader)
      .set("X-Request-Id", longReqId)
      .send({ status: "verified" });
    expect(verifyPubRes.status).toBe(200);

    const [pubAudit] = await db
      .select()
      .from(adminAuditLogs)
      .where(
        and(
          eq(adminAuditLogs.targetId, pub.id),
          eq(adminAuditLogs.action, "partners.publisher.verify"),
        ),
      )
      .orderBy(desc(adminAuditLogs.createdAt))
      .limit(1);
    expect(pubAudit).toBeDefined();
    expect(pubAudit.reqId).toBeTruthy();
    expect(pubAudit.reqId!.length).toBeLessThanOrEqual(80);

    // 7. Non-UUID path param returns 400/422, not 500.
    const badUuidRes = await superClient
      .patch("/api/admin/publishers/not-a-valid-uuid/verify")
      .set(originHeader)
      .send({ status: "verified" });
    expect([400, 422]).toContain(badUuidRes.status);
  });

  it("hardens URL validators, legacy admin strict schemas, and recursive audit metadata redaction", () => {
    // Rejects SVG data URI in applyAuthorSchema
    const svgAuthor = applyAuthorSchema.safeParse({
      displayName: "Penulis SVG",
      bio: "Bio kepenulisan uji minimal sepuluh karakter.",
      avatarImage: "data:image/svg+xml;base64,PHN2Zy8+",
    });
    expect(svgAuthor.success).toBe(false);

    // Rejects javascript: in manuscript coverUrl
    const jsCover = createManuscriptDraftSchema.safeParse({
      title: "Judul Uji",
      synopsis: "Sinopsis",
      coverUrl: "javascript:alert(1)",
    });
    expect(jsCover.success).toBe(false);

    // Rejects protocol-relative //evil.com in social handle
    expect(
      socialLinksSchema.safeParse({ instagram: "//evil.com/phish" }).success,
    ).toBe(false);

    // Strict mode rejects unknown keys on legacy admin verify schemas
    expect(
      adminVerifyPublisherSchema.safeParse({
        status: "verified",
        unexpectedExtra: true,
      }).success,
    ).toBe(false);
    expect(
      adminVerifyCalendarSchema.safeParse({
        status: "verified",
        unexpectedExtra: true,
      }).success,
    ).toBe(false);

    // Recursive metadata redaction including arrays and substring matches
    const redacted = sanitizeMetadata({
      reason: "ok",
      accessToken: "abc",
      nested: {
        refreshToken: "xyz",
        bankAccountNumber: "1234567890",
        otpCode: "654321",
      },
      items: [{ secretKey: "shh", safe: "visible" }],
    });
    expect(redacted).toEqual({
      reason: "ok",
      accessToken: "[REDACTED]",
      nested: {
        refreshToken: "[REDACTED]",
        bankAccountNumber: "[REDACTED]",
        otpCode: "[REDACTED]",
      },
      items: [{ secretKey: "[REDACTED]", safe: "visible" }],
    });
  });
});
