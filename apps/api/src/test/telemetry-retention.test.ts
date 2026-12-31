import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { db } from "../db";
import { appDailyPresence, appVisitors, user } from "../db/schema";
import { agent, originHeader, signUp } from "./helpers";

const app = createApp();

function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

function wibDateOffset(daysAgo: number): string {
  const now = new Date();
  const wibMs = now.getTime() + 7 * 60 * 60 * 1000 - daysAgo * 86_400_000;
  return new Date(wibMs).toISOString().slice(0, 10);
}

async function getUserByEmail(email: string) {
  const [row] = await db
    .select({ id: user.id, email: user.email, role: user.role })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  if (!row) throw new Error(`User not found: ${email}`);
  return row;
}

describe("App Guest Presence Telemetry, Retention Cohorts, and 8-Service Health", () => {
  it("records guest presence once per WIB day, ignores bots/prefetch, links on sign-in, and excludes staff devices", async () => {
    // 1. Prefetch & bot requests must be ignored cleanly (204, no cookie, no DB row)
    const botClient = agent(app);
    const botResp = await botClient
      .post("/api/telemetry/presence")
      .set(originHeader)
      .set("User-Agent", "Mozilla/5.0 (compatible; Googlebot/2.1)")
      .send({ routeGroup: "feed" });
    expect(botResp.status).toBe(204);
    expect(botResp.headers["set-cookie"]).toBeUndefined();

    const prefetchClient = agent(app);
    const prefetchResp = await prefetchClient
      .post("/api/telemetry/presence")
      .set(originHeader)
      .set("User-Agent", "Mozilla/5.0 Chrome/131.0")
      .set("Sec-Purpose", "prefetch")
      .send({ routeGroup: "book" });
    expect(prefetchResp.status).toBe(204);
    expect(prefetchResp.headers["set-cookie"]).toBeUndefined();

    // 2. Real anonymous guest receives HttpOnly SameSite=Lax cookie and writes 1 visitor + 1 daily row
    const guestClient = agent(app);
    const firstPing = await guestClient
      .post("/api/telemetry/presence")
      .set(originHeader)
      .set("User-Agent", "Mozilla/5.0 Chrome/131.0")
      .send({ routeGroup: "feed" });
    expect(firstPing.status).toBe(204);
    const setCookies = firstPing.headers["set-cookie"];
    const cookieArr = Array.isArray(setCookies)
      ? setCookies
      : setCookies
        ? [setCookies]
        : [];
    const vidCookie = cookieArr.find((c) => c.startsWith("anzabook_vid="));
    expect(vidCookie).toBeTruthy();
    expect(vidCookie).toContain("HttpOnly");
    expect(vidCookie).toContain("SameSite=Lax");
    const rawToken = vidCookie!.split(";")[0]!.slice("anzabook_vid=".length);
    const expectedHash = hashToken(rawToken);

    // Repeat ping same day must not create duplicate daily presence rows
    const secondPing = await guestClient
      .post("/api/telemetry/presence")
      .set(originHeader)
      .set("User-Agent", "Mozilla/5.0 Chrome/131.0")
      .send({ routeGroup: "book" });
    expect(secondPing.status).toBe(204);

    const guestRows = await db
      .select()
      .from(appDailyPresence)
      .where(eq(appDailyPresence.visitorHash, expectedHash));
    expect(guestRows.length).toBe(1);
    expect(guestRows[0]!.actorType).toBe("guest");
    expect(guestRows[0]!.firstRouteGroup).toBe("feed");
    expect(guestRows[0]!.isStaff).toBe(false);

    // 3. Same browser signs up -> next presence ping links visitor to userId without double counting
    const convertedEmail = await signUp(guestClient, "Converted Guest Reader");
    const convertedUser = await getUserByEmail(convertedEmail);

    const afterSignInPing = await guestClient
      .post("/api/telemetry/presence")
      .set(originHeader)
      .set("User-Agent", "Mozilla/5.0 Chrome/131.0")
      .send({ routeGroup: "explore" });
    expect(afterSignInPing.status).toBe(204);

    const [visitorRow] = await db
      .select()
      .from(appVisitors)
      .where(eq(appVisitors.visitorHash, expectedHash))
      .limit(1);
    expect(visitorRow?.linkedUserId).toBe(convertedUser.id);
    expect(visitorRow?.linkedAt).toBeTruthy();
    expect(visitorRow?.isStaffDevice).toBe(false);

    // 4. Staff device gets marked is_staff_device = true and is_staff = true
    const staffClient = agent(app);
    const staffEmail = await signUp(staffClient, "Super Admin Telemetry");
    const staffUser = await getUserByEmail(staffEmail);
    await db
      .update(user)
      .set({ role: "super_admin" })
      .where(eq(user.id, staffUser.id));

    const staffPing = await staffClient
      .post("/api/telemetry/presence")
      .set(originHeader)
      .set("User-Agent", "Mozilla/5.0 Chrome/131.0")
      .send({ routeGroup: "feed" });
    expect(staffPing.status).toBe(204);

    const staffPresenceRows = await db
      .select()
      .from(appDailyPresence)
      .where(eq(appDailyPresence.userId, staffUser.id));
    expect(staffPresenceRows.length).toBe(1);
    expect(staffPresenceRows[0]!.isStaff).toBe(true);

    // 5. Regular user is forbidden from /api/admin/retention
    const forbiddenRes = await guestClient.get("/api/admin/retention");
    expect(forbiddenRes.status).toBe(403);

    // 6. Admin dashboard includes appTraffic summary, appTraffic series, and all 8 serviceHealth items
    const dashRes = await staffClient.get("/api/admin/dashboard?period=30d");
    expect(dashRes.status).toBe(200);
    const dash = dashRes.body.data;
    expect(dash.appTraffic).toBeDefined();
    expect(dash.appTraffic.guestVisitorsInPeriod).toBeGreaterThanOrEqual(1);
    expect(dash.appTraffic.signedInActiveInPeriod).toBeGreaterThanOrEqual(1);
    expect(
      dash.appTraffic.guestToAccountConversionsInPeriod,
    ).toBeGreaterThanOrEqual(1);
    expect(dash.appTraffic.lastPresenceAt).toBeTruthy();
    expect(Array.isArray(dash.series.appTraffic)).toBe(true);
    expect(dash.series.appTraffic.length).toBeGreaterThan(0);

    const healthKeys = dash.serviceHealth.map(
      (item: { key: string }) => item.key,
    );
    expect(healthKeys).toEqual([
      "database",
      "workers_runtime",
      "storage",
      "email",
      "oauth",
      "payment",
      "bank_crypto",
      "telemetry",
    ]);
  });

  it("computes daily and weekly cohort retention accurately, excludes immature cells, and counts converted guests as retained", async () => {
    const adminClient = agent(app);
    const adminEmail = await signUp(adminClient, "Retention Admin");
    const adminUser = await getUserByEmail(adminEmail);
    await db
      .update(user)
      .set({ role: "super_admin" })
      .where(eq(user.id, adminUser.id));

    // Create a clean regular user who was previously a guest 10 days ago and returned on D+1 and D+7 after converting
    const readerClient = agent(app);
    const readerEmail = await signUp(readerClient, "Cohort Converted Reader");
    const reader = await getUserByEmail(readerEmail);

    const d10 = wibDateOffset(10);
    const d9 = wibDateOffset(9);
    const d3 = wibDateOffset(3);
    const d0 = wibDateOffset(0);

    const vConverted = hashToken(`test-converted-${reader.id}`);
    const vChurned = hashToken(`test-churned-${reader.id}`);
    const vFreshToday = hashToken(`test-today-${reader.id}`);

    await db.insert(appVisitors).values([
      {
        visitorHash: vConverted,
        firstSeenDate: d10,
        lastSeenDate: d3,
        activeDaysCount: 3,
        linkedUserId: reader.id,
        linkedAt: new Date(Date.now() - 8 * 86_400_000),
        isStaffDevice: false,
      },
      {
        visitorHash: vChurned,
        firstSeenDate: d10,
        lastSeenDate: d10,
        activeDaysCount: 1,
        linkedUserId: null,
        isStaffDevice: false,
      },
      {
        visitorHash: vFreshToday,
        firstSeenDate: d0,
        lastSeenDate: d0,
        activeDaysCount: 1,
        linkedUserId: null,
        isStaffDevice: false,
      },
    ]);

    await db.insert(appDailyPresence).values([
      // Day -10 cohort: 2 guests enter
      {
        activityDate: d10,
        actorKey: `g:${vConverted}`,
        actorType: "guest",
        visitorHash: vConverted,
        isStaff: false,
        firstRouteGroup: "feed",
      },
      {
        activityDate: d10,
        actorKey: `g:${vChurned}`,
        actorType: "guest",
        visitorHash: vChurned,
        isStaff: false,
        firstRouteGroup: "book",
      },
      // Day -9 (D+1): vConverted returns as guest
      {
        activityDate: d9,
        actorKey: `g:${vConverted}`,
        actorType: "guest",
        visitorHash: vConverted,
        isStaff: false,
        firstRouteGroup: "article",
      },
      // Day -3 (D+7): vConverted returns AFTER converting to signed-in user
      {
        activityDate: d3,
        actorKey: `u:${reader.id}`,
        actorType: "user",
        userId: reader.id,
        visitorHash: vConverted,
        isStaff: false,
        firstRouteGroup: "reader",
      },
      // Today (immature cohort for D+1/D+7/D+30)
      {
        activityDate: d0,
        actorKey: `g:${vFreshToday}`,
        actorType: "guest",
        visitorHash: vFreshToday,
        isStaff: false,
        firstRouteGroup: "explore",
      },
    ]);

    // Check daily guest retention
    const dailyRes = await adminClient.get(
      "/api/admin/retention?segment=guest&granularity=daily&lookback=14",
    );
    expect(dailyRes.status).toBe(200);
    const daily = dailyRes.body.data;
    expect(daily.segment).toBe("guest");
    expect(daily.granularity).toBe("daily");

    const rowD10 = daily.cohorts.find(
      (c: { cohortStartDate: string }) => c.cohortStartDate === d10,
    );
    expect(rowD10).toBeTruthy();
    expect(rowD10.cohortSize).toBeGreaterThanOrEqual(2);
    const b0 = rowD10.buckets.find((b: { offset: number }) => b.offset === 0);
    const b1 = rowD10.buckets.find((b: { offset: number }) => b.offset === 1);
    const b7 = rowD10.buckets.find((b: { offset: number }) => b.offset === 7);
    const b30 = rowD10.buckets.find((b: { offset: number }) => b.offset === 30);
    expect(b0.ratePercent).toBe(100);
    expect(b1.retainedCount).toBeGreaterThanOrEqual(1);
    // Converted guest returning as user on D+7 must be counted as retained in guest cohort!
    expect(b7.retainedCount).toBeGreaterThanOrEqual(1);
    // D+30 for a 10-day-old cohort is immature -> MUST be null, never 0%
    expect(b30.ratePercent).toBeNull();
    expect(b30.retainedCount).toBeNull();

    // Today's cohort must have null for D+1
    const rowToday = daily.cohorts.find(
      (c: { cohortStartDate: string }) => c.cohortStartDate === d0,
    );
    expect(rowToday).toBeTruthy();
    const todayB1 = rowToday.buckets.find(
      (b: { offset: number }) => b.offset === 1,
    );
    expect(todayB1.ratePercent).toBeNull();

    // Check weekly all-segment retention
    const weeklyRes = await adminClient.get(
      "/api/admin/retention?segment=all&granularity=weekly&lookback=8",
    );
    expect(weeklyRes.status).toBe(200);
    expect(weeklyRes.body.data.bucketLabels).toEqual([
      "W0",
      "W1",
      "W2",
      "W3",
      "W4",
      "W6",
      "W8",
    ]);
    expect(weeklyRes.body.data.summary.d1.eligibleCount).toBeGreaterThanOrEqual(
      2,
    );

    // Cleanup explicit test visitor rows
    await db
      .delete(appVisitors)
      .where(
        sql`${appVisitors.visitorHash} IN (${vConverted}, ${vChurned}, ${vFreshToday})`,
      );
  });
});
