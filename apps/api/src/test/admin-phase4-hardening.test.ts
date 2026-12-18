import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { db } from "../db";
import {
  adminAuditLogs,
  bookChapters,
  books,
  communityCalendarFollowers,
  communityCalendarMembers,
  communityCalendars,
  communityEvents,
  publisherMembers,
  publishers,
  user,
} from "../db/schema";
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

describe("Catalog, Weekly Bulletin & Partner Ecosystem Hardening", () => {
  it("fixes 0/0 partner count bug, enforces 6-role RBAC & trust_safety allowlist, and keeps /api/admin/manuscripts 404", async () => {
    const superClient = agent(app);
    const superEmail = await signUp(superClient, "Super Admin P4H");
    await setUserRoleByEmail(superEmail, "super_admin");

    const editorialClient = agent(app);
    const editorialEmail = await signUp(editorialClient, "Editorial P4H");
    await setUserRoleByEmail(editorialEmail, "editorial_lead");

    const curatorClient = agent(app);
    const curatorEmail = await signUp(curatorClient, "Curator P4H");
    const curatorId = await setUserRoleByEmail(
      curatorEmail,
      "community_curator",
    );

    const trustClient = agent(app);
    const trustEmail = await signUp(trustClient, "Trust Safety P4H");
    await setUserRoleByEmail(trustEmail, "trust_safety");

    const financeClient = agent(app);
    const financeEmail = await signUp(financeClient, "Finance P4H");
    await setUserRoleByEmail(financeEmail, "finance_ops");

    const supportClient = agent(app);
    const supportEmail = await signUp(supportClient, "Support P4H");
    await setUserRoleByEmail(supportEmail, "support_viewer");

    const regularClient = agent(app);
    const regularEmail = await signUp(regularClient, "Regular Owner P4H");
    const regularId = await getUserIdByEmail(regularEmail);

    // Seed a publisher with 2 books (1 active, 1 archived) and 1 owner
    const pubSlug = `pub-counts-${randomUUID().slice(0, 8)}`;
    const [pub] = await db
      .insert(publishers)
      .values({
        slug: pubSlug,
        name: "Penerbit Hitung Akurat",
        countryCode: "ID",
        registrationType: "association_member",
        registrationNumber: "IKAPI-9901",
        verificationStatus: "verified",
        verifiedAt: new Date("2026-01-15T00:00:00Z"),
      })
      .returning();

    await db.insert(publisherMembers).values({
      publisherId: pub.id,
      userId: regularId,
      role: "owner",
    });

    const [activeBook] = await db
      .insert(books)
      .values({
        slug: `book-active-${randomUUID().slice(0, 8)}`,
        title: "Buku Aktif Uji",
        author: "Penulis Uji",
        coverUrl: "https://example.com/cover.jpg",
        synopsis: "Sinopsis lengkap buku aktif uji untuk hardening katalog.",
        pageCount: 120,
        publisherId: pub.id,
        digitalPolicy: "nakama_subscription",
        accessTier: "premium",
        isWeeklyBulletin: true,
        isArchived: false,
      })
      .returning();

    await db.insert(bookChapters).values({
      bookId: activeBook.id,
      chapterNumber: 1,
      titleId: "Bab Pertama",
      titleEn: "Chapter One",
      contentId:
        "Isi naskah mentah rahasia yang tidak boleh muncul di inspector.",
      audioUrl: "https://example.com/ch1.mp3",
      audioDurationSec: 320,
      wordCount: 850,
    });

    await db.insert(books).values({
      slug: `book-arch-${randomUUID().slice(0, 8)}`,
      title: "Buku Terarsip Uji",
      author: "Penulis Uji",
      coverUrl: "https://example.com/cover2.jpg",
      synopsis: "Sinopsis buku terarsip uji.",
      pageCount: 90,
      publisherId: pub.id,
      digitalPolicy: "free_open",
      accessTier: "free",
      isArchived: true,
    });

    // Seed a community with 1 event, 1 follower, 1 owner
    const calSlug = `cal-counts-${randomUUID().slice(0, 8)}`;
    const [cal] = await db
      .insert(communityCalendars)
      .values({
        slug: calSlug,
        name: "Komunitas Hitung Akurat",
        type: "community",
        city: "Bandung",
        verificationStatus: "pending",
        createdByUserId: regularId,
      })
      .returning();

    await db.insert(communityCalendarMembers).values({
      calendarId: cal.id,
      userId: regularId,
      role: "owner",
    });
    await db.insert(communityCalendarFollowers).values({
      calendarId: cal.id,
      userId: curatorId,
    });
    await db.insert(communityEvents).values({
      slug: `ev-counts-${randomUUID().slice(0, 8)}`,
      calendarId: cal.id,
      title: "Diskusi Buku Akurat",
      description: "Diskusi komunitas literasi.",
      coverUrl: "https://example.com/ev.jpg",
      format: "online",
      startsAt: new Date(Date.now() + 86_400_000),
      endsAt: new Date(Date.now() + 90_000_000),
      status: "published",
    });

    // 1. Regression test for 0/0 bug: real counts MUST be returned (not 0/0)!
    const pubListRes = await supportClient.get(
      `/api/admin/partners/publishers?search=${encodeURIComponent(pubSlug)}`,
    );
    expect(pubListRes.status).toBe(200);
    expect(pubListRes.body.data).toHaveLength(1);
    expect(pubListRes.body.data[0].booksCount).toBe(2);
    expect(pubListRes.body.data[0].activeBooksCount).toBe(1);
    expect(pubListRes.body.data[0].membersCount).toBe(1);

    const comListRes = await supportClient.get(
      `/api/admin/partners/communities?search=${encodeURIComponent(calSlug)}`,
    );
    expect(comListRes.status).toBe(200);
    expect(comListRes.body.data).toHaveLength(1);
    expect(comListRes.body.data[0].eventsCount).toBe(1);
    expect(comListRes.body.data[0].followersCount).toBe(1);
    expect(comListRes.body.data[0].membersCount).toBe(1);

    // 2. Book detail inspector returns read-only chapters summary without raw contentId
    const detailRes = await supportClient.get(
      `/api/admin/catalog/books/${encodeURIComponent(activeBook.id)}`,
    );
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.chapters).toHaveLength(1);
    expect(detailRes.body.data.chapters[0].hasAudio).toBe(true);
    expect(detailRes.body.data.chapters[0].audioDurationSec).toBe(320);
    expect(detailRes.body.data.chapters[0]).not.toHaveProperty("contentId");

    // 3. finance_ops blocked from catalog & partners
    expect((await financeClient.get("/api/admin/catalog/summary")).status).toBe(
      403,
    );
    expect(
      (await financeClient.get("/api/admin/partners/summary")).status,
    ).toBe(403);

    // 4. Guardrail: /api/admin/manuscripts stays 404
    expect((await superClient.get("/api/admin/manuscripts")).status).toBe(404);

    // 5. trust_safety strict allowlist on catalog:
    // Cannot edit digitalPolicy or bulletin or unarchive, CAN archive (takedown)
    const tsDeniedPolicy = await trustClient
      .patch(`/api/admin/catalog/books/${encodeURIComponent(activeBook.id)}`)
      .set(originHeader)
      .send({
        digitalPolicy: "free_open",
        reason: "Trust safety mencoba ubah skema",
      });
    expect(tsDeniedPolicy.status).toBe(403);

    const tsNoOp = await trustClient
      .patch(`/api/admin/catalog/books/${encodeURIComponent(activeBook.id)}`)
      .set(originHeader)
      .send({ reason: "Payload kosong tanpa mutasi" });
    expect([400, 422]).toContain(tsNoOp.status);

    const tsTakedown = await trustClient
      .patch(`/api/admin/catalog/books/${encodeURIComponent(activeBook.id)}`)
      .set(originHeader)
      .send({
        isArchived: true,
        reason: "Takedown laporan pelanggaran hak cipta",
      });
    expect(tsTakedown.status).toBe(200);
    expect(tsTakedown.body.data.isArchived).toBe(true);
    // Archiving automatically clears isWeeklyBulletin
    expect(tsTakedown.body.data.isWeeklyBulletin).toBe(false);

    // trust_safety CANNOT restore/unarchive
    const tsRestoreDenied = await trustClient
      .patch(`/api/admin/catalog/books/${encodeURIComponent(activeBook.id)}`)
      .set(originHeader)
      .send({
        isArchived: false,
        reason: "Trust safety mencoba memulihkan",
      });
    expect(tsRestoreDenied.status).toBe(403);

    // 6. Archived book isolation across public/auth endpoints
    expect(
      (await regularClient.get(`/api/books/${activeBook.slug}/stock`)).status,
    ).toBe(404);
    expect(
      (
        await regularClient
          .post(`/api/books/${activeBook.slug}/claim-code`)
          .set(originHeader)
          .send({ code: "ANZ-DUMMY" })
      ).status,
    ).toBe(404);
    expect(
      (
        await regularClient.post("/api/reading").set(originHeader).send({
          bookId: activeBook.id,
          durationSeconds: 180,
          avgWpm: 220,
          pagesRead: 4,
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await regularClient
          .post("/api/shelves")
          .set(originHeader)
          .send({ bookId: activeBook.id, shelfStatus: "reading" })
      ).status,
    ).toBe(404);

    // 7. editorial_lead restores book, tests single_purchase price check & accessTier sync
    const restoreRes = await editorialClient
      .patch(`/api/admin/catalog/books/${encodeURIComponent(activeBook.id)}`)
      .set(originHeader)
      .send({
        isArchived: false,
        reason: "Hak cipta sudah diklarifikasi resmi",
      });
    expect(restoreRes.status).toBe(200);

    const invalidPriceRes = await editorialClient
      .patch(`/api/admin/catalog/books/${encodeURIComponent(activeBook.id)}`)
      .set(originHeader)
      .send({
        digitalPolicy: "single_purchase",
        digitalPriceIdr: 0,
        reason: "Harga nol tidak valid",
      });
    expect([400, 422]).toContain(invalidPriceRes.status);

    const validSingleRes = await editorialClient
      .patch(`/api/admin/catalog/books/${encodeURIComponent(activeBook.id)}`)
      .set(originHeader)
      .send({
        digitalPolicy: "single_purchase",
        digitalPriceIdr: 79_000,
        reason: "Ubah ke beli putus satuan",
      });
    expect(validSingleRes.status).toBe(200);
    expect(validSingleRes.body.data.accessTier).toBe("premium");
    expect(validSingleRes.body.data.digitalPriceIdr).toBe(79_000);

    const backFreeRes = await editorialClient
      .patch(`/api/admin/catalog/books/${encodeURIComponent(activeBook.id)}`)
      .set(originHeader)
      .send({
        digitalPolicy: "free_open",
        reason: "Buka gratis untuk program literasi",
      });
    expect(backFreeRes.status).toBe(200);
    expect(backFreeRes.body.data.accessTier).toBe("free");
    expect(backFreeRes.body.data.digitalPriceIdr).toBeNull();

    // 8. trust_safety CAN verify community via audited route & legacy route (both write audit logs),
    //    and CANNOT mutate publishers.
    const tsPubDenied = await trustClient
      .patch(`/api/admin/publishers/${encodeURIComponent(pub.id)}/verify`)
      .set(originHeader)
      .send({ verificationStatus: "verified" });
    expect(tsPubDenied.status).toBe(403);

    const legacyVerifyRes = await trustClient
      .patch(`/api/events/calendars/${encodeURIComponent(calSlug)}/verify`)
      .set(originHeader)
      .send({ status: "verified" });
    expect(legacyVerifyRes.status).toBe(200);
    expect(legacyVerifyRes.body.data.verificationStatus).toBe("verified");

    const [calAudit] = await db
      .select()
      .from(adminAuditLogs)
      .where(
        and(
          eq(adminAuditLogs.targetType, "community_calendar"),
          eq(adminAuditLogs.targetId, cal.id),
        ),
      )
      .orderBy(desc(adminAuditLogs.createdAt))
      .limit(1);
    expect(calAudit).toBeDefined();
    expect(calAudit.action).toBe("partners.calendar.verify");

    // 9. Removed legacy "trusted" status MUST be rejected with 422
    const invalidTrustedStatus = await curatorClient
      .patch(`/api/admin/calendars/${encodeURIComponent(cal.id)}/verify`)
      .set(originHeader)
      .send({ verificationStatus: "trusted" });
    expect(invalidTrustedStatus.status).toBe(422);
  });

  it("enforces LAST_OWNER_REQUIRED, concurrent member upsert safety, banned user block, author claim anti-hijack, Q2 revoke, and pending partner isolation", async () => {
    const editorialClient = agent(app);
    const editorialEmail = await signUp(editorialClient, "Editorial P4H2");
    await setUserRoleByEmail(editorialEmail, "editorial_lead");

    const curatorClient = agent(app);
    const curatorEmail = await signUp(curatorClient, "Curator P4H2");
    await setUserRoleByEmail(curatorEmail, "community_curator");

    const ownerClient = agent(app);
    const ownerEmail = await signUp(ownerClient, "Sole Owner P4H2");
    const ownerId = await getUserIdByEmail(ownerEmail);

    const secondClient = agent(app);
    const secondEmail = await signUp(secondClient, "Second Member P4H2");

    const bannedClient = agent(app);
    const bannedEmail = await signUp(bannedClient, "Banned Candidate P4H2");
    const bannedId = await getUserIdByEmail(bannedEmail);
    await db
      .update(user)
      .set({ banned: true, banReason: "Pelanggaran berat" })
      .where(eq(user.id, bannedId));

    const outsiderClient = agent(app);
    await signUp(outsiderClient, "Public Outsider P4H2");

    // Create pending publisher & pending community with 1 sole owner
    const pubSlug = `pub-pending-${randomUUID().slice(0, 8)}`;
    const [pub] = await db
      .insert(publishers)
      .values({
        slug: pubSlug,
        name: "Penerbit Menunggu Uji",
        countryCode: "ID",
        verificationStatus: "pending",
      })
      .returning();
    const [solePubOwner] = await db
      .insert(publisherMembers)
      .values({ publisherId: pub.id, userId: ownerId, role: "owner" })
      .returning();

    const calSlug = `cal-pending-${randomUUID().slice(0, 8)}`;
    const [cal] = await db
      .insert(communityCalendars)
      .values({
        slug: calSlug,
        name: "Komunitas Menunggu Uji",
        type: "community",
        verificationStatus: "pending",
        createdByUserId: ownerId,
      })
      .returning();
    const [soleCalOwner] = await db
      .insert(communityCalendarMembers)
      .values({ calendarId: cal.id, userId: ownerId, role: "owner" })
      .returning();

    // 1. Pending partner isolation vs staff preview
    expect((await outsiderClient.get(`/api/publisher/${pubSlug}`)).status).toBe(
      404,
    );
    expect(
      (await editorialClient.get(`/api/publisher/${pubSlug}`)).status,
    ).toBe(200);

    expect(
      (await outsiderClient.get(`/api/events/calendars/${calSlug}`)).status,
    ).toBe(404);
    expect(
      (await outsiderClient.get(`/api/events/calendars/${calSlug}/members`))
        .status,
    ).toBe(404);
    expect(
      (
        await outsiderClient
          .post(`/api/events/calendars/${calSlug}/follow`)
          .set(originHeader)
      ).status,
    ).toBe(404);
    expect(
      (
        await outsiderClient
          .post(`/api/events/calendars/${calSlug}/join`)
          .set(originHeader)
      ).status,
    ).toBe(404);
    expect(
      (await curatorClient.get(`/api/events/calendars/${calSlug}`)).status,
    ).toBe(200);

    // 2. LAST_OWNER_REQUIRED protection on publisher & community (delete AND demote)
    const delSolePub = await editorialClient
      .delete(
        `/api/admin/partners/publishers/${encodeURIComponent(pub.id)}/members/${encodeURIComponent(solePubOwner.id)}`,
      )
      .set(originHeader)
      .send({ reason: "Mencoba menghapus owner tunggal penerbit" });
    expect(delSolePub.status).toBe(400);
    expect(delSolePub.body.error.code).toBe("LAST_OWNER_REQUIRED");

    const demoteSolePub = await editorialClient
      .patch(
        `/api/admin/partners/publishers/${encodeURIComponent(pub.id)}/members/${encodeURIComponent(solePubOwner.id)}`,
      )
      .set(originHeader)
      .send({
        role: "editor",
        reason: "Mencoba mendemosi owner tunggal penerbit",
      });
    expect(demoteSolePub.status).toBe(400);
    expect(demoteSolePub.body.error.code).toBe("LAST_OWNER_REQUIRED");

    const delSoleCal = await curatorClient
      .delete(
        `/api/admin/partners/communities/${encodeURIComponent(cal.id)}/members/${encodeURIComponent(soleCalOwner.id)}`,
      )
      .set(originHeader)
      .send({ reason: "Mencoba menghapus owner tunggal komunitas" });
    expect(delSoleCal.status).toBe(400);
    expect(delSoleCal.body.error.code).toBe("LAST_OWNER_REQUIRED");

    // 3. Banned user cannot be added as member
    const bannedPubAdd = await editorialClient
      .post(
        `/api/admin/partners/publishers/${encodeURIComponent(pub.id)}/members`,
      )
      .set(originHeader)
      .send({
        email: bannedEmail,
        role: "editor",
        reason: "Mencoba tambah user terblokir",
      });
    expect(bannedPubAdd.status).toBe(409);
    expect(bannedPubAdd.body.error.code).toBe("USER_BANNED");

    // 4. Concurrent member upsert never throws 500
    const [r1, r2] = await Promise.all([
      editorialClient
        .post(
          `/api/admin/partners/publishers/${encodeURIComponent(pub.id)}/members`,
        )
        .set(originHeader)
        .send({
          email: secondEmail,
          role: "editor",
          reason: "Penugasan serentak editor 1",
        }),
      editorialClient
        .post(
          `/api/admin/partners/publishers/${encodeURIComponent(pub.id)}/members`,
        )
        .set(originHeader)
        .send({
          email: secondEmail,
          role: "editor",
          reason: "Penugasan serentak editor 2",
        }),
    ]);
    expect([200, 201]).toContain(r1.status);
    expect([200, 201]).toContain(r2.status);

    // 5. Publisher verification preserves verifiedAt on re-verify & requires reason on reject
    const emptyRejectPub = await editorialClient
      .patch(`/api/admin/publishers/${encodeURIComponent(pub.id)}/verify`)
      .set(originHeader)
      .send({ verificationStatus: "rejected", rejectionReason: "   " });
    expect([400, 422]).toContain(emptyRejectPub.status);

    const firstVerify = await editorialClient
      .patch(`/api/admin/publishers/${encodeURIComponent(pub.id)}/verify`)
      .set(originHeader)
      .send({ verificationStatus: "verified" });
    expect(firstVerify.status).toBe(200);
    const originalVerifiedAt = firstVerify.body.data.verifiedAt;
    expect(originalVerifiedAt).toBeTruthy();

    const secondVerify = await editorialClient
      .patch(`/api/admin/publishers/${encodeURIComponent(pub.id)}/verify`)
      .set(originHeader)
      .send({ verificationStatus: "verified" });
    expect(secondVerify.status).toBe(200);
    expect(secondVerify.body.data.verifiedAt).toBe(originalVerifiedAt);

    // 6. Author application: anti-hijack claimedBookId + paginated /partners/authors + Q2 revoke
    const [ownedBook] = await db
      .insert(books)
      .values({
        slug: `owned-book-${randomUUID().slice(0, 8)}`,
        title: "Karya Milik Penulis Sah",
        author: "Penulis Sah",
        authorUserId: ownerId,
        coverUrl: "https://example.com/owned.jpg",
        synopsis: "Buku ini sudah memiliki penulis sah.",
        pageCount: 150,
        digitalPolicy: "free_open",
      })
      .returning();

    const hijackApply = await secondClient
      .post("/api/social/author-applications")
      .set(originHeader)
      .send({
        displayName: "Pembajak Buku",
        bio: "Mencoba mengklaim buku milik penulis lain secara sepihak.",
        claimedBookId: ownedBook.id,
      });
    expect(hijackApply.status).toBe(409);
    expect(hijackApply.body.error.code).toBe("BOOK_ALREADY_CLAIMED");

    // Legitimate author application with staged avatarUrl, locationCity, socialLinks
    const [unclaimedBook] = await db
      .insert(books)
      .values({
        slug: `free-claim-${randomUUID().slice(0, 8)}`,
        title: "Buku Siap Diklaim",
        author: "Pena Resmi Uji",
        coverUrl: "https://example.com/free.jpg",
        synopsis: "Buku yatim penulis untuk uji klaim dan pencabutan.",
        pageCount: 140,
        digitalPolicy: "free_open",
      })
      .returning();

    const legitApply = await secondClient
      .post("/api/social/author-applications")
      .set(originHeader)
      .send({
        displayName: "Pena Resmi Uji",
        bio: "Penulis sastra Indonesia dengan dua antologi cerpen terbit.",
        avatarImage: "https://example.com/author-avatar.png",
        locationCity: "Semarang",
        socialLinks: { website: "https://pena-uji.example.com" },
        claimedBookId: unclaimedBook.id,
      });
    expect(legitApply.status).toBe(201);
    const appId = legitApply.body.data.id as string;

    // Paginated /api/admin/partners/authors exposes staged avatarUrl, locationCity, socialLinks
    const authorsRes = await editorialClient.get(
      "/api/admin/partners/authors?search=Pena%20Resmi%20Uji",
    );
    expect(authorsRes.status).toBe(200);
    expect(authorsRes.body.meta).toBeDefined();
    expect(authorsRes.body.data[0].avatarUrl).toBe(
      "https://example.com/author-avatar.png",
    );
    expect(authorsRes.body.data[0].locationCity).toBe("Semarang");
    expect(authorsRes.body.data[0].socialLinks?.website).toBe(
      "https://pena-uji.example.com",
    );

    // Approve author -> book linked
    const approveAuthorRes = await editorialClient
      .patch(
        `/api/admin/author-applications/${encodeURIComponent(appId)}/review`,
      )
      .set(originHeader)
      .send({ status: "verified", reviewNotes: "Identitas dan karya valid" });
    expect(approveAuthorRes.status).toBe(200);

    const [bookAfterApprove] = await db
      .select({ authorUserId: books.authorUserId })
      .from(books)
      .where(eq(books.id, unclaimedBook.id));
    const secondId = await getUserIdByEmail(secondEmail);
    expect(bookAfterApprove.authorUserId).toBe(secondId);

    // Q2 Opsi A: Revoke WITHOUT unlinkBooks sets authorStatus = rejected & exits public explore, keeps book link
    const revokeKeepBooks = await editorialClient
      .patch(
        `/api/admin/author-applications/${encodeURIComponent(appId)}/review`,
      )
      .set(originHeader)
      .send({
        status: "rejected",
        rejectionReason: "Evaluasi administratif profil penulis",
        unlinkBooks: false,
      });
    expect(revokeKeepBooks.status).toBe(200);

    const [userAfterRevoke] = await db
      .select({
        authorStatus: user.authorStatus,
      })
      .from(user)
      .where(eq(user.id, secondId));
    expect(userAfterRevoke.authorStatus).toBe("rejected");

    const exploreAfterRevoke = await editorialClient.get(
      "/api/social/explore/authors?q=Pena%20Resmi%20Uji",
    );
    expect(exploreAfterRevoke.status).toBe(200);
    expect(
      exploreAfterRevoke.body.data.some(
        (a: { id: string }) => a.id === secondId,
      ),
    ).toBe(false);

    const [bookStillLinked] = await db
      .select({ authorUserId: books.authorUserId })
      .from(books)
      .where(eq(books.id, unclaimedBook.id));
    expect(bookStillLinked.authorUserId).toBe(secondId);

    // Q2 Opsi A: Revoke WITH unlinkBooks: true unlinks books.authorUserId
    const revokeUnlink = await editorialClient
      .patch(
        `/api/admin/author-applications/${encodeURIComponent(appId)}/review`,
      )
      .set(originHeader)
      .send({
        status: "rejected",
        rejectionReason: "Sengketa hak cipta terbukti valid",
        unlinkBooks: true,
      });
    expect(revokeUnlink.status).toBe(200);

    const [bookUnlinked] = await db
      .select({ authorUserId: books.authorUserId })
      .from(books)
      .where(eq(books.id, unclaimedBook.id));
    expect(bookUnlinked.authorUserId).toBeNull();

    // 7. Direct-verified official authors (user.authorStatus = 'verified' without author_applications row)
    // MUST appear in /api/admin/partners/summary, /api/admin/partners/authors, and Dossier!
    const directAuthorClient = agent();
    const directAuthorEmail = await signUp(
      directAuthorClient,
      "Penulis Langsung Terverifikasi",
    );
    const directAuthorId = await getUserIdByEmail(directAuthorEmail);
    await db
      .update(user)
      .set({
        authorStatus: "verified",
        name: "Penulis Langsung Uji",
        locationCity: "Malang",
      })
      .where(eq(user.id, directAuthorId));

    const directSummaryRes = await editorialClient.get(
      "/api/admin/partners/summary",
    );
    expect(directSummaryRes.status).toBe(200);
    expect(directSummaryRes.body.data.authors.verified).toBeGreaterThanOrEqual(
      1,
    );

    const directListRes = await editorialClient.get(
      "/api/admin/partners/authors?search=Penulis%20Langsung%20Uji",
    );
    expect(directListRes.status).toBe(200);
    expect(directListRes.body.data).toHaveLength(1);
    expect(directListRes.body.data[0].id).toBe(directAuthorId);
    expect(directListRes.body.data[0].status).toBe("verified");
    expect(directListRes.body.data[0].locationCity).toBe("Malang");

    const directDossierRes = await editorialClient.get(
      `/api/admin/partners/authors/${encodeURIComponent(directAuthorId)}`,
    );
    expect(directDossierRes.status).toBe(200);
    expect(directDossierRes.body.data.displayName).toBe("Penulis Langsung Uji");
  });
});
