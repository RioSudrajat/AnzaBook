import { describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import {
  decodeZeroWidthFingerprint,
  encodeZeroWidthFingerprint,
} from "@starter/shared/drm-steganography";
import { createApp } from "../app";
import { db } from "../db";
import {
  adminAuditLogs,
  bookHighlights,
  books,
  communityCalendarMembers,
  communityCalendars,
  communityEvents,
  creatorContentReports,
  creatorPosts,
  drmReaderSuspensions,
  drmWatermarkSessions,
  eventReports,
  readingSessions,
  readingSpotReports,
  readingSpotReviews,
  readingSpots,
  user,
} from "../db/schema";
import { agent, originHeader, signUp } from "./helpers";

const app = createApp();

async function setUserRoleByEmail(
  email: string,
  role: string,
): Promise<string> {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  if (!row) throw new Error(`User not found: ${email}`);
  await db.update(user).set({ role }).where(eq(user.id, row.id));
  return row.id;
}

describe("Phase 5 Hardening: Security, Concurrency, RBAC, Spots, Moderation & DRM", () => {
  it("enforces Q1 RBAC separation for spots and drm:trace/export and audits forensic exports", async () => {
    const supportClient = agent(app);
    const supportEmail = await signUp(supportClient, "Support RBAC P5H");
    await setUserRoleByEmail(supportEmail, "support_viewer");

    const trustClient = agent(app);
    const trustEmail = await signUp(trustClient, "Trust RBAC P5H");
    await setUserRoleByEmail(trustEmail, "trust_safety");

    const readerClient = agent(app);
    const readerEmail = await signUp(readerClient, "=FORMULA_READER_P5H");
    const readerId = await setUserRoleByEmail(readerEmail, "user");

    // Rename reader to formula-injection payload to test CSV neutralization
    await db
      .update(user)
      .set({ name: "=SUM(1,2) Pembaca" })
      .where(eq(user.id, readerId));

    const [book] = await db
      .select({ id: books.id, slug: books.slug })
      .from(books)
      .limit(1);
    expect(book).toBeTruthy();

    const wmCode = `ANZ-${Math.random().toString(16).slice(2, 14).toUpperCase().padEnd(12, "A")}`;
    await db.insert(drmWatermarkSessions).values({
      userId: readerId,
      bookId: book!.id,
      watermarkCode: wmCode,
    });

    // support_viewer cannot access /api/admin/spots, trace, or forensic export
    expect((await supportClient.get("/api/admin/spots")).status).toBe(403);
    expect(
      (
        await supportClient.get(
          `/api/admin/drm-events/trace/${encodeURIComponent(wmCode)}`,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await supportClient.get(
          `/api/admin/drm-events/trace/${encodeURIComponent(wmCode)}/export?format=json`,
        )
      ).status,
    ).toBe(403);

    // trust_safety CAN trace and export JSON + formula-safe CSV, audited
    const traceRes = await trustClient.get(
      `/api/admin/drm-events/trace/${encodeURIComponent(wmCode)}`,
    );
    expect(traceRes.status).toBe(200);
    expect(traceRes.body.data.watermarkCode).toBe(wmCode);

    const jsonExport = await trustClient.get(
      `/api/admin/drm-events/trace/${encodeURIComponent(wmCode)}/export?format=json`,
    );
    expect(jsonExport.status).toBe(200);
    expect(jsonExport.headers["content-disposition"]).toContain("attachment");

    const csvExport = await trustClient.get(
      `/api/admin/drm-events/trace/${encodeURIComponent(wmCode)}/export?format=csv`,
    );
    expect(csvExport.status).toBe(200);
    expect(csvExport.text).toContain("'=SUM(1,2) Pembaca");

    const [auditRow] = await db
      .select({ action: adminAuditLogs.action })
      .from(adminAuditLogs)
      .where(
        and(
          eq(adminAuditLogs.action, "drm.forensic.export"),
          eq(adminAuditLogs.targetId, wmCode),
        ),
      )
      .limit(1);
    expect(auditRow?.action).toBe("drm.forensic.export");
  });

  it("blocks 2-step creator_posts moderation bypass, resolves content reports, and moderates highlights & reading sessions", async () => {
    const trustClient = agent(app);
    const trustEmail = await signUp(trustClient, "Trust Mod P5H");
    await setUserRoleByEmail(trustEmail, "trust_safety");

    const authorClient = agent(app);
    const authorEmail = await signUp(authorClient, "Author Mod P5H");
    const authorId = await setUserRoleByEmail(authorEmail, "user");

    const reporterClient = agent(app);
    const reporterEmail = await signUp(reporterClient, "Reporter Mod P5H");
    const reporterId = await setUserRoleByEmail(reporterEmail, "user");

    const [book] = await db.select({ id: books.id }).from(books).limit(1);

    // 1. Admin unpublishes creator_post -> author cannot revert to draft or re-publish
    const [post] = await db
      .insert(creatorPosts)
      .values({
        authorUserId: authorId,
        postType: "note",
        status: "published",
        bodyText: "Catatan uji bypass moderasi fase 5.",
      })
      .returning();

    const unpubRes = await trustClient
      .post(
        `/api/admin/moderation/posts/${encodeURIComponent(post!.id)}/unpublish`,
      )
      .set(originHeader)
      .send({ reason: "Konten melanggar pedoman komunitas" });
    expect(unpubRes.status).toBe(200);

    const bypassDraft = await authorClient
      .patch(`/api/creator/posts/${encodeURIComponent(post!.id)}`)
      .set(originHeader)
      .send({ status: "draft", bodyText: "Coba ubah ke draft" });
    expect(bypassDraft.status).toBe(403);
    expect(bypassDraft.body.error.code).toBe("POST_MODERATED");

    const bypassPublish = await authorClient
      .patch(`/api/creator/posts/${encodeURIComponent(post!.id)}`)
      .set(originHeader)
      .send({ status: "published" });
    expect(bypassPublish.status).toBe(403);

    // 2. Content reports queue & atomic target unpublish
    const [post2] = await db
      .insert(creatorPosts)
      .values({
        authorUserId: authorId,
        postType: "note",
        status: "published",
        bodyText: "Catatan dilaporkan pembaca untuk uji resolusi.",
      })
      .returning();

    const [report] = await db
      .insert(creatorContentReports)
      .values({
        reporterUserId: reporterId,
        targetType: "post",
        targetId: post2!.id,
        reason: "spam",
        details: "Promosi spam berulang.",
        status: "open",
      })
      .returning();

    const listReports = await trustClient.get(
      "/api/admin/moderation/reports?status=open",
    );
    expect(listReports.status).toBe(200);
    expect(
      listReports.body.data.some((r: { id: string }) => r.id === report!.id),
    ).toBe(true);

    const resolveReport = await trustClient
      .patch(
        `/api/admin/moderation/reports/${encodeURIComponent(report!.id)}/resolve`,
      )
      .set(originHeader)
      .send({
        status: "resolved",
        actionOnTarget: "unpublish",
        resolutionNote: "Postingan terbukti spam dan langsung diturunkan.",
      });
    expect(resolveReport.status).toBe(200);

    const [post2After] = await db
      .select({ status: creatorPosts.status })
      .from(creatorPosts)
      .where(eq(creatorPosts.id, post2!.id))
      .limit(1);
    expect(post2After?.status).toBe("unpublished");

    // Repeat resolve blocked with 409
    const repeatResolve = await trustClient
      .patch(
        `/api/admin/moderation/reports/${encodeURIComponent(report!.id)}/resolve`,
      )
      .set(originHeader)
      .send({
        status: "dismissed",
        actionOnTarget: "none",
        resolutionNote: "Coba ubah ulang laporan yang sudah selesai.",
      });
    expect(repeatResolve.status).toBe(409);

    // 3. Book highlight & reading session appear in unified feed moderation and cannot be reposted after moderation
    const [hl] = await db
      .insert(bookHighlights)
      .values({
        userId: authorId,
        bookId: book!.id,
        chapterNumber: 1,
        selectedText: "Kutipan publik uji moderasi feed fase 5",
        note: "Catatan kutipan uji",
        isPosted: true,
      })
      .returning();

    const [sess] = await db
      .insert(readingSessions)
      .values({
        userId: authorId,
        bookId: book!.id,
        pagesRead: 12,
        durationSeconds: 420,
        avgWpm: 210,
        endChapterNumber: 1,
        note: "Sesi baca publik uji moderasi feed fase 5",
        isPosted: true,
      })
      .returning();

    const feedQuotes = await trustClient.get(
      "/api/admin/moderation/posts?postKind=quote",
    );
    expect(feedQuotes.status).toBe(200);
    expect(
      feedQuotes.body.data.some((row: { id: string }) => row.id === hl!.id),
    ).toBe(true);

    const unpubQuote = await trustClient
      .post(
        `/api/admin/moderation/feed/${encodeURIComponent(hl!.id)}/unpublish`,
      )
      .set(originHeader)
      .send({
        kind: "quote",
        reason: "Kutipan mengandung spoiler berat tanpa peringatan",
      });
    expect(unpubQuote.status).toBe(200);

    const unpubSession = await trustClient
      .post(
        `/api/admin/moderation/feed/${encodeURIComponent(sess!.id)}/unpublish`,
      )
      .set(originHeader)
      .send({
        kind: "session",
        reason: "Catatan sesi baca melanggar pedoman komunitas",
      });
    expect(unpubSession.status).toBe(200);

    // Author cannot repost moderated quote or reading session
    const repostQuote = await authorClient
      .post(`/api/social/highlights/${encodeURIComponent(hl!.id)}/toggle-post`)
      .set(originHeader)
      .send({ isPosted: true });
    expect(repostQuote.status).toBe(403);
    expect(repostQuote.body.error.code).toBe("POST_MODERATED");

    const repostSession = await authorClient
      .post(`/api/social/sessions/${encodeURIComponent(sess!.id)}/toggle-post`)
      .set(originHeader)
      .send({ isPosted: true });
    expect(repostSession.status).toBe(403);
    expect(repostSession.body.error.code).toBe("POST_MODERATED");
  });

  it("protects draft/canceled events, blocks duplicate reports, and soft-cancels reported events on host delete (Q3)", async () => {
    const hostClient = agent(app);
    const hostEmail = await signUp(hostClient, "Host Events P5H");
    const hostId = await setUserRoleByEmail(hostEmail, "user");

    const attendeeClient = agent(app);
    const attendeeEmail = await signUp(attendeeClient, "Attendee Events P5H");
    await setUserRoleByEmail(attendeeEmail, "user");

    const trustClient = agent(app);
    const trustEmail = await signUp(trustClient, "Trust Events P5H");
    await setUserRoleByEmail(trustEmail, "trust_safety");

    const [cal] = await db
      .insert(communityCalendars)
      .values({
        slug: `cal-p5h-${Date.now()}`,
        name: "Komunitas Hardening Acara",
        createdByUserId: hostId,
      })
      .returning();

    await db.insert(communityCalendarMembers).values({
      calendarId: cal!.id,
      userId: hostId,
      role: "owner",
    });

    const now = new Date();
    const draftSlug = `evt-draft-p5h-${Date.now()}`;
    await db.insert(communityEvents).values({
      slug: draftSlug,
      calendarId: cal!.id,
      title: "Acara Draft Rahasia",
      description: "Belum dipublikasikan.",
      coverUrl: "https://example.com/c.jpg",
      startsAt: new Date(now.getTime() + 86400_000),
      endsAt: new Date(now.getTime() + 90000_000),
      status: "draft",
      onlineMeetingUrl: "https://meet.example.com/secret-draft",
    });

    // Non-manager cannot view draft event
    expect((await attendeeClient.get(`/api/events/${draftSlug}`)).status).toBe(
      404,
    );

    // Published event reported by attendee
    const pubSlug = `evt-pub-p5h-${Date.now()}`;
    const [pubEvt] = await db
      .insert(communityEvents)
      .values({
        slug: pubSlug,
        calendarId: cal!.id,
        title: "Acara Publik Uji Q3",
        description: "Acara uji bukti laporan.",
        coverUrl: "https://example.com/c.jpg",
        startsAt: new Date(now.getTime() + 86400_000),
        endsAt: new Date(now.getTime() + 90000_000),
        status: "published",
        format: "online",
        onlineMeetingUrl: "https://meet.example.com/live-room",
      })
      .returning();

    const rep1 = await attendeeClient
      .post(`/api/events/${pubSlug}/report`)
      .set(originHeader)
      .send({
        reason: "Tautan pendaftaran mencurigakan dan berpotensi penipuan",
      });
    expect(rep1.status).toBe(201);

    // Duplicate open report blocked with 409
    const rep2 = await attendeeClient
      .post(`/api/events/${pubSlug}/report`)
      .set(originHeader)
      .send({ reason: "Laporan ulang dari pelapor yang sama" });
    expect(rep2.status).toBe(409);

    // Dismissed + cancelEvent=true rejected with 422
    const badResolve = await trustClient
      .patch(
        `/api/admin/event-reports/${encodeURIComponent(rep1.body.data.id)}/resolve`,
      )
      .set(originHeader)
      .send({
        status: "dismissed",
        cancelEvent: true,
        resolutionNote: "Kombinasi tidak valid harus ditolak",
      });
    expect(badResolve.status).toBe(422);

    // Q3: Host tries DELETE /api/events/:slug while open report exists -> soft-cancels instead of destroying evidence
    const delRes = await hostClient
      .delete(`/api/events/${pubSlug}`)
      .set(originHeader);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.softCanceled).toBe(true);

    const [evtAfter] = await db
      .select({ status: communityEvents.status })
      .from(communityEvents)
      .where(eq(communityEvents.id, pubEvt!.id))
      .limit(1);
    expect(evtAfter?.status).toBe("canceled");

    const survivingReports = await db
      .select({ id: eventReports.id })
      .from(eventReports)
      .where(eq(eventReports.eventId, pubEvt!.id));
    expect(survivingReports.length).toBe(1);

    // Canceled event hides onlineMeetingUrl, blocks RSVP (409), and blocks host edits (403)
    const canceledDetail = await attendeeClient.get(`/api/events/${pubSlug}`);
    expect(canceledDetail.status).toBe(200);
    expect(canceledDetail.body.data.onlineMeetingUrl).toBeNull();

    const rsvpCanceled = await attendeeClient
      .post(`/api/events/${pubSlug}/rsvp`)
      .set(originHeader)
      .send({});
    expect(rsvpCanceled.status).toBe(409);
    expect(rsvpCanceled.body.error.code).toBe("EVENT_NOT_OPEN");

    const hostEditCanceled = await hostClient
      .patch(`/api/events/${pubSlug}`)
      .set(originHeader)
      .send({ title: "Coba ubah acara batal" });
    expect(hostEditCanceled.status).toBe(409);
  });

  it("supports admin spot creation, coordinate updates, review moderation with rating recalculation, and DRM security hardening", async () => {
    const adminClient = agent(app);
    const adminEmail = await signUp(adminClient, "Admin Spots DRM P5H");
    const adminId = await setUserRoleByEmail(adminEmail, "admin");

    const trustClient = agent(app);
    const trustEmail = await signUp(trustClient, "Trust DRM P5H");
    const trustId = await setUserRoleByEmail(trustEmail, "trust_safety");

    const readerClient = agent(app);
    const readerEmail = await signUp(readerClient, "Reader DRM P5H");
    const readerId = await setUserRoleByEmail(readerEmail, "user");

    const attackerClient = agent(app);
    const attackerEmail = await signUp(attackerClient, "Attacker DRM P5H");
    await setUserRoleByEmail(attackerEmail, "user");

    // 1. Admin creates curated reading spot directly
    const createSpotRes = await adminClient
      .post("/api/admin/spots")
      .set(originHeader)
      .send({
        name: `Sudut Kurasi Resmi ${Date.now()}`,
        category: "book_cafe",
        verifiedBadge: "curated",
        countryCode: "JP",
        country: "Jepang",
        city: "Tokyo",
        province: "Tokyo",
        address: "1-2-3 Jinbocho, Chiyoda-ku, Tokyo",
        latitude: 35.6959,
        longitude: 139.7576,
        priceRange: "moderate",
        noiseLevel: "quiet",
        facilities: { wifi: true, quietZone: true },
      });
    expect(createSpotRes.status).toBe(201);
    const createdSpotId = createSpotRes.body.data.id as string;
    expect(createSpotRes.body.data.status).toBe("published");
    expect(createSpotRes.body.data.countryCode).toBe("JP");

    // Global country filter + pagination meta + summary
    const listJpSpots = await adminClient.get(
      "/api/admin/spots?status=published&countryCode=JP&limit=10&offset=0",
    );
    expect(listJpSpots.status).toBe(200);
    expect(listJpSpots.body.meta.total).toBeGreaterThanOrEqual(1);
    expect(listJpSpots.body.summary.publishedCount).toBeGreaterThanOrEqual(1);

    // Update coordinates & Instagram via update_details without changing status
    const updateCoords = await adminClient
      .patch(`/api/admin/spots/${encodeURIComponent(createdSpotId)}/moderate`)
      .set(originHeader)
      .send({
        action: "update_details",
        latitude: 35.6962,
        longitude: 139.7581,
        instagramHandle: "jinbocho.books",
      });
    expect(updateCoords.status).toBe(200);
    expect(updateCoords.body.data.status).toBe("published");
    expect(updateCoords.body.data.latitude).toBeCloseTo(35.6962, 4);

    // Seed spot review + open report on that review -> delete review atomically recalculates rating & resolves report
    const [spotReview] = await db
      .insert(readingSpotReviews)
      .values({
        spotId: createdSpotId,
        userId: readerId,
        rating: 2,
        content: "Ulasan spam yang harus dihapus oleh moderator.",
      })
      .returning();

    await db
      .update(readingSpots)
      .set({ ratingAvg: 2, ratingCount: 1 })
      .where(eq(readingSpots.id, createdSpotId));

    const [reviewReport] = await db
      .insert(readingSpotReports)
      .values({
        spotId: createdSpotId,
        reviewId: spotReview!.id,
        reporterUserId: trustId,
        reasonType: "spam",
        details: "Ulasan ini spam promosi.",
        status: "open",
      })
      .returning();

    const listReviewsRes = await adminClient.get(
      `/api/admin/spots/${encodeURIComponent(createdSpotId)}/reviews`,
    );
    expect(listReviewsRes.status).toBe(200);
    expect(listReviewsRes.body.data.length).toBe(1);

    const delSpotReview = await adminClient
      .post(
        `/api/admin/spots/${encodeURIComponent(createdSpotId)}/reviews/${encodeURIComponent(spotReview!.id)}/delete`,
      )
      .set(originHeader)
      .send({
        reason: "Ulasan mengandung spam tautan eksternal",
        resolveRelatedReports: true,
      });
    expect(delSpotReview.status).toBe(200);
    expect(delSpotReview.body.data.ratingAvg).toBe(0);
    expect(delSpotReview.body.data.ratingCount).toBe(0);
    expect(delSpotReview.body.data.resolvedReportsCount).toBe(1);

    const [reportAfterDel] = await db
      .select({ status: readingSpotReports.status })
      .from(readingSpotReports)
      .where(eq(readingSpotReports.id, reviewReport!.id))
      .limit(1);
    expect(reportAfterDel?.status).toBe("resolved");

    // 2. DRM invalid manuscript UUID returns 404 (not 500)
    const invalidManuscriptRes = await readerClient
      .post("/api/reading/drm-events")
      .set(originHeader)
      .send({
        bookSlug: "manuscript-not-a-valid-uuid",
        watermarkCode: "ANZ-1234567890AB",
        eventType: "window_blur",
        triggerDetail: "Uji slug tidak valid",
        clientOs: "linux",
      });
    expect(invalidManuscriptRes.status).toBe(404);

    // 3. DRM evidence poisoning blocked: attacker submitting victim's watermarkCode cannot poison victim trace
    const [book] = await db
      .select({ id: books.id, slug: books.slug })
      .from(books)
      .limit(1);
    const victimWm = `ANZ-${Math.random().toString(16).slice(2, 14).toUpperCase().padEnd(12, "B")}`;
    await db.insert(drmWatermarkSessions).values({
      userId: readerId,
      bookId: book!.id,
      watermarkCode: victimWm,
    });

    const poisonAttempt = await attackerClient
      .post("/api/reading/drm-events")
      .set(originHeader)
      .send({
        bookSlug: book!.slug,
        watermarkCode: victimWm,
        eventType: "screenshot_shortcut",
        triggerDetail: "Attacker tries to frame victim watermark",
        clientOs: "linux",
      });
    expect(poisonAttempt.status).toBe(201);

    const victimTrace = await trustClient.get(
      `/api/admin/drm-events/trace/${encodeURIComponent(victimWm)}`,
    );
    expect(victimTrace.status).toBe(200);
    expect(victimTrace.body.data.recentEvents.length).toBe(0);

    // 4. Manual DRM freeze blocks self-freeze (400), blocks staff target (403), and sets clean metadata
    const selfFreeze = await trustClient
      .post("/api/admin/drm/manual-freeze")
      .set(originHeader)
      .send({
        userId: trustId,
        reason: "Mencoba membekukan akun sendiri",
      });
    expect(selfFreeze.status).toBe(400);

    const freezeAdmin = await trustClient
      .post("/api/admin/drm/manual-freeze")
      .set(originHeader)
      .send({
        userId: adminId,
        reason: "Mencoba membekukan akun administrator",
      });
    expect(freezeAdmin.status).toBe(403);

    const manualFreezeOk = await trustClient
      .post("/api/admin/drm/manual-freeze")
      .set(originHeader)
      .send({
        userId: readerId,
        bookSlug: book!.slug,
        reason: "Terbukti membagikan tangkapan layar naskah berwatermark",
      });
    expect(manualFreezeOk.status).toBe(201);

    const [manualRow] = await db
      .select()
      .from(drmReaderSuspensions)
      .where(eq(drmReaderSuspensions.id, manualFreezeOk.body.data.suspensionId))
      .limit(1);
    expect(manualRow?.suspensionSource).toBe("manual");
    expect(manualRow?.freezeReason).toContain("tangkapan layar");
    expect(manualRow?.reviewNote).toBeNull();
    expect(manualRow?.triggerCount).toBe(0);

    // 5. Steganography decoder handles preceding decoy sentinels cleanly
    const targetCode = "ANZ-9F4C2A10B7E3";
    const noisyLeak = `\u2063decoy-garbage\u2063Paragraf asli ${encodeZeroWidthFingerprint(targetCode)} naskah novel.`;
    expect(decodeZeroWidthFingerprint(noisyLeak)).toBe(targetCode);
  });
});
