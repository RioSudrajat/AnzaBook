import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { db } from "../db";
import {
  analyticsDailyRollups,
  bookPurchases,
  books,
  communityCalendars,
  communityEvents,
  eventReports,
  membershipOrders,
  platformEconomicConfigs,
  readingSessions,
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

describe("Wave 4 QA: Fase 0A Staging, Fase 0B Analytics Rollups & Fase 1 Data-Driven Dashboard", () => {
  it("stages author application fields without mutating live profile until approved", async () => {
    const adminClient = agent(app);
    const adminEmail = await signUp(adminClient, "Wave4 Admin AuthorReview");
    await setUserRoleByEmail(adminEmail, "super_admin");

    const applicantClient = agent(app);
    const applicantEmail = await signUp(
      applicantClient,
      "Wave4 Author Candidate",
    );
    const [applicantBefore] = await db
      .select()
      .from(user)
      .where(eq(user.email, applicantEmail))
      .limit(1);
    expect(applicantBefore).toBeDefined();

    await db
      .update(user)
      .set({
        bio: "Bio lama pembaca sebelum verifikasi",
        locationCity: "Bandung",
      })
      .where(eq(user.id, applicantBefore!.id));

    const applyRes = await applicantClient
      .post("/api/social/author-applications")
      .set(originHeader)
      .send({
        displayName: "Penulis Terverifikasi Wave4",
        bio: "Bio baru calon penulis resmi AnzaBook yang cukup panjang untuk validasi.",
        locationCity: "Yogyakarta",
        avatarImage: "https://example.com/pena-avatar.png",
        socialLinks: { website: "https://pena.example.com" },
      });
    expect(applyRes.status).toBe(201);
    const appId = applyRes.body.data.id as string;

    // Live profile MUST remain unchanged while pending.
    const [duringPending] = await db
      .select()
      .from(user)
      .where(eq(user.id, applicantBefore!.id))
      .limit(1);
    expect(duringPending?.authorStatus).toBe("pending");
    expect(duringPending?.bio).toBe("Bio lama pembaca sebelum verifikasi");
    expect(duringPending?.locationCity).toBe("Bandung");
    expect(duringPending?.image).not.toBe(
      "https://example.com/pena-avatar.png",
    );

    // Admin approves -> staged fields synchronize into live user profile.
    const approveRes = await adminClient
      .patch(
        `/api/admin/author-applications/${encodeURIComponent(appId)}/review`,
      )
      .set(originHeader)
      .send({ status: "verified", reviewNotes: "Portofolio valid" });
    expect(approveRes.status).toBe(200);

    const [afterApproved] = await db
      .select()
      .from(user)
      .where(eq(user.id, applicantBefore!.id))
      .limit(1);
    expect(afterApproved?.authorStatus).toBe("verified");
    expect(afterApproved?.name).toBe("Penulis Terverifikasi Wave4");
    expect(afterApproved?.bio).toContain("Bio baru calon penulis resmi");
    expect(afterApproved?.locationCity).toBe("Yogyakarta");
    expect(afterApproved?.image).toBe("https://example.com/pena-avatar.png");
  });

  it("populates analytics_daily_rollups and honors days + isValidForRoyalty in studio analytics", async () => {
    const creatorClient = agent(app);
    const creatorEmail = await signUp(creatorClient, "Wave4 Creator Rollup");
    const [creatorRow] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, creatorEmail))
      .limit(1);
    expect(creatorRow).toBeDefined();
    const creatorId = creatorRow!.id;

    // Publish a note -> increments analytics_daily_rollups
    const postRes = await creatorClient
      .post("/api/creator/posts")
      .set(originHeader)
      .send({
        postType: "note",
        bodyText: "Catatan uji rollup analitik Wave 4 untuk verifikasi.",
        status: "published",
      });
    expect(postRes.status).toBe(201);

    const [bookRow] = await db
      .insert(books)
      .values({
        slug: `wave4-book-${randomUUID().slice(0, 8)}`,
        title: "Buku Uji Wave 4",
        author: "Wave4 Creator Rollup",
        authorUserId: creatorId,
        coverUrl: "https://example.com/cover.png",
        synopsis: "Sinopsis uji analitik studio.",
        pageCount: 120,
        digitalPolicy: "nakama_subscription",
      })
      .returning();

    // Insert 1 valid session (>=120s, isValidForRoyalty=true) and 1 invalid short session
    await db.insert(readingSessions).values([
      {
        userId: creatorId,
        bookId: bookRow!.id,
        pagesRead: 10,
        durationSeconds: 300,
        avgWpm: 200,
        isValidForRoyalty: true,
      },
      {
        userId: creatorId,
        bookId: bookRow!.id,
        pagesRead: 1,
        durationSeconds: 30,
        avgWpm: 150,
        isValidForRoyalty: false,
      },
    ]);

    const rollups = await db
      .select()
      .from(analyticsDailyRollups)
      .where(
        and(
          eq(analyticsDailyRollups.entityType, "user"),
          eq(analyticsDailyRollups.entityId, creatorId),
        ),
      );
    expect(rollups.length).toBeGreaterThanOrEqual(1);

    const authorAnalytics7 = await creatorClient.get(
      `/api/creator/analytics?entityType=author&entityId=${encodeURIComponent(creatorId)}&days=7`,
    );
    expect(authorAnalytics7.status).toBe(200);
    expect(authorAnalytics7.body.data.series.length).toBe(7);
    expect(authorAnalytics7.body.data.totals.validReadMinutes).toBe(5);
    expect(authorAnalytics7.body.data.totals.publishedBooks).toBe(1);
    expect(
      authorAnalytics7.body.data.totals.publishedPosts,
    ).toBeGreaterThanOrEqual(1);

    const userAnalytics30 = await creatorClient.get(
      `/api/creator/analytics?entityType=user&entityId=${encodeURIComponent(creatorId)}&days=30`,
    );
    expect(userAnalytics30.status).toBe(200);
    expect(userAnalytics30.body.data.series.length).toBe(30);
    expect(userAnalytics30.body.data.totals.publishedBooks).toBe(0);
    expect(
      userAnalytics30.body.data.totals.publishedPosts,
    ).toBeGreaterThanOrEqual(1);
  });

  it("computes accurate Fase 1 dashboard series, dynamic creator pool, net book revenue, open-only event reports & audit dailyVolume", async () => {
    const superClient = agent(app);
    const superEmail = await signUp(superClient, "Wave4 Super Dashboard");
    const superId = await setUserRoleByEmail(superEmail, "super_admin");

    const supportClient = agent(app);
    const supportEmail = await signUp(supportClient, "Wave4 Support Viewer");
    await setUserRoleByEmail(supportEmail, "support_viewer");

    const buyerClient = agent(app);
    const buyerEmail = await signUp(buyerClient, "Wave4 Buyer");
    const [buyerRow] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, buyerEmail))
      .limit(1);
    const buyerId = buyerRow!.id;

    // 1. Set active platform economic config to 40% fee -> 60% creator pool (restored in finally)
    await db.update(platformEconomicConfigs).set({ isActive: false });
    await db.insert(platformEconomicConfigs).values({
      nakamaPlatformFeeBps: 4000,
      singlePurchasePlatformFeeBps: 1500,
      paidEventPlatformFeeBps: 500,
      isActive: true,
      updatedByUserId: superId,
    });

    try {
      const beforeDashRes = await superClient.get(
        "/api/admin/dashboard?period=30d",
      );
      expect(beforeDashRes.status).toBe(200);
      const beforeSinglePurchaseNet = Number(
        beforeDashRes.body.data.finance?.singlePurchaseNetRevenueIdr ?? 0,
      );
      const beforeEventSla = beforeDashRes.body.data.slaQueues.find(
        (q: { key: string }) => q.key === "event_reports",
      );
      const beforeEventPending = Number(beforeEventSla?.pendingCount ?? 0);
      const beforeEventUnder24h = Number(
        beforeEventSla?.ageBuckets?.under24h ?? 0,
      );

      // 2. Seed a paid membership order (subtotal 100_000, tax 11_000, gross 111_000)
      await db.insert(membershipOrders).values({
        requestId: randomUUID(),
        buyerId,
        beneficiaryId: buyerId,
        planId: "quarterly",
        months: 3,
        priceIdr: 111_000,
        subtotalIdr: 100_000,
        taxIdr: 11_000,
        taxRateBps: 1100,
        status: "paid",
        paidTransactionId: `w4-mem-${randomUUID().slice(0, 8)}`,
        paidAt: new Date(),
      });

      // 3. Seed a paid book purchase (subtotal 50_000, tax 5_500, gross 55_500)
      const [paidBook] = await db
        .insert(books)
        .values({
          slug: `wave4-paid-${randomUUID().slice(0, 8)}`,
          title: "Buku Beli Putus Wave 4",
          author: "Penulis Wave 4",
          coverUrl: "https://example.com/c.png",
          synopsis: "Sinopsis buku beli putus",
          pageCount: 90,
          digitalPolicy: "single_purchase",
          digitalPriceIdr: 50_000,
        })
        .returning();

      await db.insert(bookPurchases).values({
        requestId: randomUUID(),
        userId: buyerId,
        bookId: paidBook!.id,
        priceIdr: 55_500,
        subtotalIdr: 50_000,
        taxIdr: 5_500,
        taxRateBps: 1100,
        publisherShareIdr: 42_500,
        anzabookNetIdr: 7_500,
        status: "paid",
        paidTransactionId: `w4-book-${randomUUID().slice(0, 8)}`,
        paidAt: new Date(),
      });

      // 4. Seed 1 OPEN and 1 RESOLVED event report -> SLA must ONLY count OPEN
      const [cal] = await db
        .insert(communityCalendars)
        .values({
          slug: `wave4-cal-${randomUUID().slice(0, 8)}`,
          name: "Komunitas Uji Wave 4",
          createdByUserId: superId,
          verificationStatus: "verified",
        })
        .returning();
      const [evt] = await db
        .insert(communityEvents)
        .values({
          calendarId: cal!.id,
          slug: `wave4-evt-${randomUUID().slice(0, 8)}`,
          title: "Diskusi Buku Wave 4",
          description: "Diskusi uji laporan acara Wave 4.",
          coverUrl: "https://example.com/event-cover.png",
          startsAt: new Date(Date.now() + 86_400_000),
          endsAt: new Date(Date.now() + 90_000_000),
        })
        .returning();

      await db.insert(eventReports).values([
        {
          eventId: evt!.id,
          reporterUserId: buyerId,
          reason: "Laporan terbuka uji SLA",
          status: "open",
        },
        {
          eventId: evt!.id,
          reporterUserId: superId,
          reason: "Laporan sudah selesai harus diabaikan",
          status: "resolved",
          resolvedByUserId: superId,
          resolvedAt: new Date(),
        },
      ]);

      const superDashRes = await superClient.get(
        "/api/admin/dashboard?period=30d",
      );
      expect(superDashRes.status).toBe(200);
      const dash = superDashRes.body.data;

      expect(dash.finance).not.toBeNull();
      expect(dash.finance.creatorPoolRatePercent).toBe(60);
      expect(dash.finance.creatorPoolIdr).toBe(
        Math.round(dash.finance.netNakamaRevenueIdr * 0.6),
      );
      // Book purchase revenue delta equals net subtotal (50_000), NOT gross (55_500)
      expect(
        dash.finance.singlePurchaseNetRevenueIdr - beforeSinglePurchaseNet,
      ).toBe(50_000);

      // Series, funnel & catalog breakdown present
      expect(dash.series.readingGrowth.length).toBe(30);
      expect(dash.series.revenue.length).toBe(30);
      expect(dash.funnel.length).toBe(5);
      expect(dash.catalogBreakdown.length).toBe(3);

      // Event reports queue increments by ONLY +1 (the open report, ignoring the resolved one)
      const eventReportSla = dash.slaQueues.find(
        (q: { key: string }) => q.key === "event_reports",
      );
      expect(eventReportSla).toBeDefined();
      expect(eventReportSla.pendingCount - beforeEventPending).toBe(1);
      expect(eventReportSla.ageBuckets.under24h - beforeEventUnder24h).toBe(1);

      // Service health never emits legacy "configured"
      for (const svc of dash.serviceHealth as Array<{ status: string }>) {
        expect([
          "healthy",
          "dev_fallback",
          "unconfigured",
          "degraded",
        ]).toContain(svc.status);
        expect(svc.status).not.toBe("configured");
      }

      // Today period returns 24 hourly buckets
      const todayDash = await superClient.get(
        "/api/admin/dashboard?period=today",
      );
      expect(todayDash.status).toBe(200);
      expect(todayDash.body.data.series.readingGrowth.length).toBe(24);

      // Support viewer receives zero finance & audit leaks
      const supportDash = await supportClient.get(
        "/api/admin/dashboard?period=30d",
      );
      expect(supportDash.status).toBe(200);
      expect(supportDash.body.data.finance).toBeNull();
      expect(supportDash.body.data.series.revenue).toBeNull();
      expect(
        supportDash.body.data.previousPeriod.netNakamaRevenueIdr,
      ).toBeNull();
      expect(supportDash.body.data.recentAuditLogs).toEqual([]);

      // Audit logs endpoint returns 14-day dailyVolume & supports date range filters
      const todayWib = new Date(Date.now() + 7 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      const auditRes = await superClient.get(
        `/api/admin/audit-logs?from=${todayWib}&to=${todayWib}&limit=25`,
      );
      expect(auditRes.status).toBe(200);
      expect(Array.isArray(auditRes.body.dailyVolume)).toBe(true);
      expect(auditRes.body.dailyVolume.length).toBe(14);
    } finally {
      await db.update(platformEconomicConfigs).set({ isActive: false });
      await db.insert(platformEconomicConfigs).values({
        nakamaPlatformFeeBps: 4500,
        singlePurchasePlatformFeeBps: 1500,
        paidEventPlatformFeeBps: 500,
        isActive: true,
        updatedByUserId: superId,
      });
    }
  });

  it("supports full user block, list blocked users, and unblock lifecycle", async () => {
    const aliceClient = agent(app);
    await signUp(aliceClient, "Wave5 Alice Blocker");

    const bobClient = agent(app);
    const bobEmail = await signUp(bobClient, "Wave5 Bob Target");
    const [bobRow] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, bobEmail))
      .limit(1);
    const bobId = bobRow!.id;

    const blockRes = await aliceClient
      .post(`/api/creator/users/${encodeURIComponent(bobId)}/block`)
      .set(originHeader);
    expect(blockRes.status).toBe(201);
    expect(blockRes.body.data.blocked).toBe(true);

    const listBefore = await aliceClient.get("/api/creator/blocks");
    expect(listBefore.status).toBe(200);
    expect(
      listBefore.body.data.some((u: { userId: string }) => u.userId === bobId),
    ).toBe(true);

    const unblockRes = await aliceClient
      .delete(`/api/creator/users/${encodeURIComponent(bobId)}/block`)
      .set(originHeader);
    expect(unblockRes.status).toBe(200);
    expect(unblockRes.body.data.unblocked).toBe(true);

    const listAfter = await aliceClient.get("/api/creator/blocks");
    expect(listAfter.status).toBe(200);
    expect(
      listAfter.body.data.some((u: { userId: string }) => u.userId === bobId),
    ).toBe(false);
  });
});
