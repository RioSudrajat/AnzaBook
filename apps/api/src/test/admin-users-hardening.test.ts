import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { db } from "../db";
import {
  adminAuditLogs,
  bookPurchases,
  books,
  communityCalendarMembers,
  communityCalendars,
  drmReaderSuspensions,
  membershipAdjustments,
  membershipOrders,
  memberships,
  session,
  user,
  verification,
} from "../db/schema";
import { setAccountPassword } from "../reset-password";
import { listAdminBookPurchases } from "../services/admin-finance.service";
import { manualFreezeDrmReader } from "../services/admin-moderation.service";
import { recalculateMembershipEntitlement } from "../services/membership.service";
import { agent, originHeader, signUp } from "./helpers";

const app = createApp();

async function getUserByEmail(email: string) {
  const [row] = await db
    .select({
      id: user.id,
      email: user.email,
      username: user.username,
      role: user.role,
    })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  if (!row) throw new Error(`User not found: ${email}`);
  return row;
}

async function setUserRoleByEmail(
  email: string,
  role: string,
): Promise<string> {
  const row = await getUserByEmail(email);
  await db.update(user).set({ role }).where(eq(user.id, row.id));
  return row.id;
}

describe("Admin Users Security, Concurrency, and Data Integrity", () => {
  it("blocks every Better Auth /api/auth/admin/* endpoint with 404 even for super_admin", async () => {
    const superClient = agent(app);
    const superEmail = await signUp(superClient, "Super Auth Lockout");
    const superId = await setUserRoleByEmail(superEmail, "super_admin");

    const targetClient = agent(app);
    const targetEmail = await signUp(targetClient, "Target Auth Lockout");
    const targetId = (await getUserByEmail(targetEmail)).id;

    const endpoints = [
      {
        path: "/api/auth/admin/list-user-sessions",
        body: { userId: targetId },
      },
      { path: "/api/auth/admin/ban-user", body: { userId: targetId } },
      {
        path: "/api/auth/admin/set-role",
        body: { userId: targetId, role: "super_admin" },
      },
      { path: "/api/auth/admin/remove-user", body: { userId: targetId } },
      { path: "/api/auth/admin/impersonate-user", body: { userId: superId } },
    ];

    for (const endpoint of endpoints) {
      const res = await superClient
        .post(endpoint.path)
        .set(originHeader)
        .send(endpoint.body);
      expect(res.status, `expected 404 on ${endpoint.path}`).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    }
  });

  it("rejects actively banned users with 403 BANNED_USER and recovers automatically once banExpires passes", async () => {
    const trustClient = agent(app);
    const trustEmail = await signUp(trustClient, "Trust Ban Enforcement");
    await setUserRoleByEmail(trustEmail, "trust_safety");

    const readerClient = agent(app);
    const readerEmail = await signUp(readerClient, "Reader Ban Enforcement");
    const readerId = (await getUserByEmail(readerEmail)).id;

    // Confirm reader can access an authenticated endpoint before ban.
    const beforeBan = await readerClient.get("/api/membership");
    expect(beforeBan.status).toBe(200);

    // Ban reader for 7 days via admin endpoint.
    const banRes = await trustClient
      .post(`/api/admin/users/${encodeURIComponent(readerId)}/ban`)
      .set(originHeader)
      .send({
        reason: "Pelanggaran komunitas berulang",
        expiresInDays: 7,
      });
    expect(banRes.status).toBe(200);

    // Simulate a surviving or re-created session row while ban is still active.
    const survivingToken = `tok-${randomUUID()}`;
    await db.insert(session).values({
      id: randomUUID(),
      userId: readerId,
      token: survivingToken,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Even a fresh sign-in / active cookie must be rejected when banned.
    const secondReaderClient = agent(app);
    const signInWhileBanned = await secondReaderClient
      .post("/api/auth/sign-in/email")
      .set(originHeader)
      .send({ email: readerEmail, password: "Test-password-123!" });
    if (signInWhileBanned.status === 200) {
      const blocked = await secondReaderClient.get("/api/membership");
      expect(blocked.status).toBe(403);
      expect(blocked.body.error.code).toBe("BANNED_USER");
    }

    // Also test requireAuth directly with a still-valid cookie when ban is set directly in DB.
    const directClient = agent(app);
    const directEmail = await signUp(directClient, "Direct Banned Session");
    const directId = (await getUserByEmail(directEmail)).id;
    await db
      .update(user)
      .set({
        banned: true,
        banReason: "Pembatasan langsung aktif",
        banExpires: new Date(Date.now() + 3600_000),
      })
      .where(eq(user.id, directId));

    const blockedDirect = await directClient.get("/api/membership");
    expect(blockedDirect.status).toBe(403);
    expect(blockedDirect.body.error.code).toBe("BANNED_USER");

    const remainingSessions = await db
      .select({ id: session.id })
      .from(session)
      .where(eq(session.userId, directId));
    expect(remainingSessions).toHaveLength(0);

    // Expire the ban in the past -> user recovers automatically and leaves filter=banned.
    await db
      .update(user)
      .set({
        banned: true,
        banExpires: new Date(Date.now() - 60_000),
      })
      .where(eq(user.id, directId));

    const recoveredClient = agent(app);
    const signInRecovered = await recoveredClient
      .post("/api/auth/sign-in/email")
      .set(originHeader)
      .send({ email: directEmail, password: "Test-password-123!" });
    expect(signInRecovered.status).toBe(200);

    const recoveredMe = await recoveredClient.get("/api/membership");
    expect(recoveredMe.status).toBe(200);

    const bannedListRes = await trustClient.get(
      `/api/admin/users?filter=banned&search=${encodeURIComponent(directEmail)}`,
    );
    expect(bannedListRes.status).toBe(200);
    expect(bannedListRes.body.data).toHaveLength(0);

    const recoveredDossier = await trustClient.get(
      `/api/admin/users/${encodeURIComponent(directId)}`,
    );
    expect(recoveredDossier.status).toBe(200);
    expect(recoveredDossier.body.data.profile.banned).toBe(false);
  });

  it("prevents cross-staff escalation and enforces role-scoped dossier access & redaction", async () => {
    const superClient = agent(app);
    const superEmail = await signUp(superClient, "Super Escalation Guard");
    const superId = await setUserRoleByEmail(superEmail, "super_admin");

    const trustClient = agent(app);
    const trustEmail = await signUp(trustClient, "Trust Escalation Guard");
    await setUserRoleByEmail(trustEmail, "trust_safety");

    const financeClient = agent(app);
    const financeEmail = await signUp(financeClient, "Finance Sibling");
    const financeId = await setUserRoleByEmail(financeEmail, "finance_ops");

    const supportClient = agent(app);
    const supportEmail = await signUp(supportClient, "Support Viewer Role");
    await setUserRoleByEmail(supportEmail, "support_viewer");

    const editorialClient = agent(app);
    const editorialEmail = await signUp(editorialClient, "Editorial Lead Role");
    await setUserRoleByEmail(editorialEmail, "editorial_lead");

    const readerClient = agent(app);
    const readerEmail = await signUp(readerClient, "Ordinary Reader");
    const readerId = (await getUserByEmail(readerEmail)).id;

    // Seed a team.* audit log targeting the reader and a normal audit log with actor IP.
    await db.insert(adminAuditLogs).values([
      {
        actorUserId: superId,
        actorRole: "super_admin",
        action: "team.role.change",
        targetType: "user",
        targetId: readerId,
        reason: "Internal staff audit",
        ipAddress: "203.0.113.45",
      },
      {
        actorUserId: superId,
        actorRole: "super_admin",
        action: "user.email.verify_manual",
        targetType: "user",
        targetId: readerId,
        reason: "Customer ticket verification",
        ipAddress: "203.0.113.45",
      },
    ]);

    // trust_safety cannot moderate sibling staff (finance_ops) across all sensitive endpoints.
    const banSibling = await trustClient
      .post(`/api/admin/users/${encodeURIComponent(financeId)}/ban`)
      .set(originHeader)
      .send({ reason: "Percobaan ban sesama staf" });
    expect(banSibling.status).toBe(403);
    expect(banSibling.body.error.code).toBe("CANNOT_MODERATE_STAFF");

    const unbanSibling = await trustClient
      .post(`/api/admin/users/${encodeURIComponent(financeId)}/unban`)
      .set(originHeader)
      .send({ reason: "Percobaan unban sesama staf" });
    expect(unbanSibling.status).toBe(403);
    expect(unbanSibling.body.error.code).toBe("CANNOT_MODERATE_STAFF");

    const verifySibling = await trustClient
      .patch(`/api/admin/users/${encodeURIComponent(financeId)}/verify-email`)
      .set(originHeader)
      .send({ reason: "Percobaan verifikasi sesama staf" });
    expect(verifySibling.status).toBe(403);
    expect(verifySibling.body.error.code).toBe("CANNOT_MODERATE_STAFF");

    const resetSibling = await trustClient
      .post(
        `/api/admin/users/${encodeURIComponent(financeId)}/send-password-reset`,
      )
      .set(originHeader)
      .send({ reason: "Percobaan kirim reset ke sesama staf" });
    expect(resetSibling.status).toBe(403);
    expect(resetSibling.body.error.code).toBe("CANNOT_MODERATE_STAFF");

    const revokeSibling = await trustClient
      .delete(`/api/admin/users/${encodeURIComponent(financeId)}/sessions`)
      .set(originHeader)
      .send({ reason: "Percobaan cabut sesi sesama staf" });
    expect(revokeSibling.status).toBe(403);
    expect(revokeSibling.body.error.code).toBe("CANNOT_MODERATE_STAFF");

    // Non-super_admin cannot call change-email even on regular user.
    const trustChangeEmail = await trustClient
      .patch(`/api/admin/users/${encodeURIComponent(readerId)}/email`)
      .set(originHeader)
      .send({
        newEmail: `blocked-${randomUUID()}@example.com`,
        reason: "Bukan super admin",
      });
    expect(trustChangeEmail.status).toBe(403);

    // support_viewer gets finance:read-orders + drm:read while sessions/audit stay hidden.
    const supportDossier = await supportClient.get(
      `/api/admin/users/${encodeURIComponent(readerId)}`,
    );
    expect(supportDossier.status).toBe(200);
    expect(supportDossier.body.data.access).toEqual({
      canViewOrders: true,
      canViewSessions: false,
      canViewDrm: true,
      canViewAudit: false,
    });

    // editorial_lead lacks finance/session/drm/audit permissions so all four flags stay false.
    const editorialDossier = await editorialClient.get(
      `/api/admin/users/${encodeURIComponent(readerId)}`,
    );
    expect(editorialDossier.status).toBe(200);
    expect(editorialDossier.body.data.access).toEqual({
      canViewOrders: false,
      canViewSessions: false,
      canViewDrm: false,
      canViewAudit: false,
    });

    // trust_safety gets audit logs, excludes team.* logs, and receives masked IP (not raw IP).
    const trustDossier = await trustClient.get(
      `/api/admin/users/${encodeURIComponent(readerId)}`,
    );
    expect(trustDossier.status).toBe(200);
    expect(trustDossier.body.data.access.canViewAudit).toBe(true);
    const trustActions = trustDossier.body.data.security.auditLogs.map(
      (l: { action: string }) => l.action,
    );
    expect(trustActions).toContain("user.email.verify_manual");
    expect(trustActions).not.toContain("team.role.change");
    const maskedEntry = trustDossier.body.data.security.auditLogs.find(
      (l: { action: string }) => l.action === "user.email.verify_manual",
    );
    expect(maskedEntry.ipAddress).toBe("203.0.x.x");

    // super_admin sees both team.* audit logs and raw actor IP.
    const superDossier = await superClient.get(
      `/api/admin/users/${encodeURIComponent(readerId)}`,
    );
    expect(superDossier.status).toBe(200);
    const superActions = superDossier.body.data.security.auditLogs.map(
      (l: { action: string }) => l.action,
    );
    expect(superActions).toContain("team.role.change");
    const superEntry = superDossier.body.data.security.auditLogs.find(
      (l: { action: string }) => l.action === "user.email.verify_manual",
    );
    expect(superEntry.ipAddress).toBe("203.0.113.45");
  });

  it("handles email change, verification idempotency, password reset, session revocation, unban metadata, and CLI password reset atomicity", async () => {
    const superClient = agent(app);
    const superEmail = await signUp(superClient, "Super CS Flow");
    await setUserRoleByEmail(superEmail, "super_admin");

    const existingOtherClient = agent(app);
    const existingOtherEmail = await signUp(
      existingOtherClient,
      "Existing Email Owner",
    );

    const targetClient = agent(app);
    const targetEmail = await signUp(targetClient, "CS Target User");
    const targetId = (await getUserByEmail(targetEmail)).id;

    // Seed stale verification rows for the target email.
    await db.insert(verification).values({
      id: randomUUID(),
      identifier: targetEmail,
      value: "stale-token",
      expiresAt: new Date(Date.now() + 3600_000),
    });

    // 1. Verify email manually -> cleans verification rows, second call is idempotent without duplicate audit.
    const verify1 = await superClient
      .patch(`/api/admin/users/${encodeURIComponent(targetId)}/verify-email`)
      .set(originHeader)
      .send({ reason: "Tiket CS verifikasi pertama" });
    expect(verify1.status).toBe(200);
    expect(verify1.body.data.alreadyVerified).toBe(false);

    const staleAfterVerify = await db
      .select({ id: verification.id })
      .from(verification)
      .where(eq(verification.identifier, targetEmail));
    expect(staleAfterVerify).toHaveLength(0);

    const verify2 = await superClient
      .patch(`/api/admin/users/${encodeURIComponent(targetId)}/verify-email`)
      .set(originHeader)
      .send({ reason: "Tiket CS klik ganda" });
    expect(verify2.status).toBe(200);
    expect(verify2.body.data.alreadyVerified).toBe(true);

    const verifyLogs = await db
      .select({ id: adminAuditLogs.id })
      .from(adminAuditLogs)
      .where(
        and(
          eq(adminAuditLogs.targetId, targetId),
          eq(adminAuditLogs.action, "user.email.verify_manual"),
        ),
      );
    expect(verifyLogs).toHaveLength(1);

    // 2. Change email rejects case-insensitive duplicate with 409 EMAIL_ALREADY_USED.
    const dupEmailRes = await superClient
      .patch(`/api/admin/users/${encodeURIComponent(targetId)}/email`)
      .set(originHeader)
      .send({
        newEmail: existingOtherEmail.toUpperCase(),
        reason: "Uji konflik huruf besar/kecil",
      });
    expect(dupEmailRes.status).toBe(409);
    expect(dupEmailRes.body.error.code).toBe("EMAIL_ALREADY_USED");

    // 3. Valid change email normalizes to lowercase, revokes sessions, and logs before/after email.
    const newMixedEmail = `Renamed.${randomUUID()}@EXAMPLE.COM`;
    const newLowerEmail = newMixedEmail.toLowerCase();
    const changeEmailRes = await superClient
      .patch(`/api/admin/users/${encodeURIComponent(targetId)}/email`)
      .set(originHeader)
      .send({
        newEmail: newMixedEmail,
        reason: "Pelanggan salah ketik domain saat daftar",
        verifyEmail: true,
        revokeSessions: true,
      });
    expect(changeEmailRes.status).toBe(200);
    expect(changeEmailRes.body.data.email).toBe(newLowerEmail);
    expect(changeEmailRes.body.data.emailVerified).toBe(true);
    expect(changeEmailRes.body.data.revokedSessions).toBeGreaterThanOrEqual(1);

    const sessionsAfterChange = await db
      .select({ id: session.id })
      .from(session)
      .where(eq(session.userId, targetId));
    expect(sessionsAfterChange).toHaveLength(0);

    const [emailAudit] = await db
      .select({ metadataJson: adminAuditLogs.metadataJson })
      .from(adminAuditLogs)
      .where(
        and(
          eq(adminAuditLogs.targetId, targetId),
          eq(adminAuditLogs.action, "user.email.change_manual"),
        ),
      )
      .limit(1);
    expect(emailAudit?.metadataJson).toMatchObject({
      beforeEmail: targetEmail,
      afterEmail: newLowerEmail,
    });

    // 4. Send password reset creates verification row, reports providers, and logs audit.
    const resetRes = await superClient
      .post(
        `/api/admin/users/${encodeURIComponent(targetId)}/send-password-reset`,
      )
      .set(originHeader)
      .send({ reason: "Tiket lupa sandi pelanggan" });
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.data.email).toBe(newLowerEmail);
    expect(resetRes.body.data.hasPasswordAccount).toBe(true);
    expect(resetRes.body.data.authProviders).toContain("credential");

    const resetTokens = await db
      .select({ id: verification.id })
      .from(verification)
      .where(eq(verification.value, targetId));
    expect(resetTokens.length).toBeGreaterThanOrEqual(1);

    // 5. Session revocation requires reason (422 Zod) and rejects missing sessionId with 404 without fake audit.
    const missingReason = await superClient
      .delete(`/api/admin/users/${encodeURIComponent(targetId)}/sessions`)
      .set(originHeader)
      .send({});
    expect(missingReason.status).toBe(422);

    const missingSessionId = `missing-${randomUUID()}`;
    const missingSessionRes = await superClient
      .delete(
        `/api/admin/users/${encodeURIComponent(targetId)}/sessions/${encodeURIComponent(missingSessionId)}`,
      )
      .set(originHeader)
      .send({ reason: "Mencoba cabut sesi yang tidak ada" });
    expect(missingSessionRes.status).toBe(404);
    expect(missingSessionRes.body.error.code).toBe("SESSION_NOT_FOUND");

    const revokeLogsAfter404 = await db
      .select({ id: adminAuditLogs.id })
      .from(adminAuditLogs)
      .where(
        and(
          eq(adminAuditLogs.targetId, targetId),
          eq(adminAuditLogs.action, "user.session.revoke"),
        ),
      );
    expect(revokeLogsAfter404).toHaveLength(0);

    // 6. Unban captures beforeBan* metadata and is idempotent when already unbanned.
    await superClient
      .post(`/api/admin/users/${encodeURIComponent(targetId)}/ban`)
      .set(originHeader)
      .send({ reason: "Uji metadata unban", expiresInDays: 5 });

    const unban1 = await superClient
      .post(`/api/admin/users/${encodeURIComponent(targetId)}/unban`)
      .set(originHeader)
      .send({ reason: "Banding disetujui" });
    expect(unban1.status).toBe(200);
    expect(unban1.body.data.alreadyUnbanned).toBe(false);

    const unban2 = await superClient
      .post(`/api/admin/users/${encodeURIComponent(targetId)}/unban`)
      .set(originHeader)
      .send({ reason: "Klik ulang unban" });
    expect(unban2.status).toBe(200);
    expect(unban2.body.data.alreadyUnbanned).toBe(true);

    const unbanLogs = await db
      .select({ metadataJson: adminAuditLogs.metadataJson })
      .from(adminAuditLogs)
      .where(
        and(
          eq(adminAuditLogs.targetId, targetId),
          eq(adminAuditLogs.action, "user.unban"),
        ),
      );
    expect(unbanLogs).toHaveLength(1);
    expect(unbanLogs[0]?.metadataJson).toMatchObject({
      beforeBanned: true,
      beforeBanReason: "Uji metadata unban",
    });

    // 7. setAccountPassword revokes active sessions atomically.
    const freshClient = agent(app);
    const freshSignIn = await freshClient
      .post("/api/auth/sign-in/email")
      .set(originHeader)
      .send({ email: newLowerEmail, password: "Test-password-123!" });
    expect(freshSignIn.status).toBe(200);

    await setAccountPassword(db, newLowerEmail, "New-Password-456!");
    const sessionsAfterCliReset = await db
      .select({ id: session.id })
      .from(session)
      .where(eq(session.userId, targetId));
    expect(sessionsAfterCliReset).toHaveLength(0);
  });

  it("protects paid Nakama floor on revoke, preserves complimentary days during webhook reconciliation, and handles concurrent grants & idempotency", async () => {
    const financeClient = agent(app);
    const financeEmail = await signUp(financeClient, "Finance Nakama Ops");
    await setUserRoleByEmail(financeEmail, "finance_ops");

    const paidReaderClient = agent(app);
    const paidReaderEmail = await signUp(paidReaderClient, "Paid Nakama User");
    const paidReaderId = (await getUserByEmail(paidReaderEmail)).id;

    // Seed a paid 3-month Midtrans membership order for paidReaderId.
    const paidAt = new Date();
    await db.insert(membershipOrders).values({
      requestId: randomUUID(),
      buyerId: paidReaderId,
      beneficiaryId: paidReaderId,
      planId: "quarterly",
      months: 3,
      priceIdr: 129_000,
      subtotalIdr: 116_216,
      taxIdr: 12_784,
      taxRateBps: 1100,
      currency: "IDR",
      status: "paid",
      paidTransactionId: `midtrans-${randomUUID()}`,
      paidAt,
    });
    const baseline = await db.transaction((tx) =>
      recalculateMembershipEntitlement(tx, paidReaderId),
    );
    expect(baseline.paidExpiresAt).not.toBeNull();
    const paidFloorMs = baseline.paidExpiresAt!.getTime();

    // Grant 10 complimentary days on top of paid subscription.
    const grant10 = await financeClient
      .post(`/api/admin/users/${encodeURIComponent(paidReaderId)}/nakama`)
      .set(originHeader)
      .send({
        action: "grant_extend",
        days: 10,
        reason: "Kompensasi gangguan pembaca",
      });
    expect(grant10.status).toBe(200);
    expect(grant10.body.data.complimentaryDaysBalance).toBe(10);
    expect(new Date(grant10.body.data.expiresAt).getTime()).toBeGreaterThan(
      paidFloorMs + 9 * 86_400_000,
    );

    // Simulate Midtrans webhook reconciliation: complimentary days must survive!
    const reconciled = await db.transaction((tx) =>
      recalculateMembershipEntitlement(tx, paidReaderId),
    );
    expect(reconciled.complimentaryDaysBalance).toBe(10);
    expect(reconciled.expiresAt!.getTime()).toBeGreaterThan(
      paidFloorMs + 9 * 86_400_000,
    );

    // Revoke complimentary days -> paid subscription floor stays intact!
    const revokeComp = await financeClient
      .post(`/api/admin/users/${encodeURIComponent(paidReaderId)}/nakama`)
      .set(originHeader)
      .send({
        action: "revoke",
        reason: "Koreksi kompensasi ganda",
      });
    expect(revokeComp.status).toBe(200);
    expect(revokeComp.body.data.isNakamaActive).toBe(true);
    expect(revokeComp.body.data.complimentaryDaysBalance).toBe(0);
    expect(
      Math.abs(
        new Date(revokeComp.body.data.expiresAt).getTime() - paidFloorMs,
      ),
    ).toBeLessThan(2000);

    // Second revoke when only paid floor remains -> 409 PAID_MEMBERSHIP_PROTECTED.
    const revokePaidFloor = await financeClient
      .post(`/api/admin/users/${encodeURIComponent(paidReaderId)}/nakama`)
      .set(originHeader)
      .send({
        action: "revoke",
        reason: "Mencoba cabut langganan berbayar lewat dossier",
      });
    expect(revokePaidFloor.status).toBe(409);
    expect(revokePaidFloor.body.error.code).toBe("PAID_MEMBERSHIP_PROTECTED");

    // Concurrency & idempotency on a brand-new user with NO memberships row.
    const freshUserClient = agent(app);
    const freshUserEmail = await signUp(
      freshUserClient,
      "Concurrent Nakama User",
    );
    const freshUserId = (await getUserByEmail(freshUserEmail)).id;
    const [existingRow] = await db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(eq(memberships.userId, freshUserId));
    expect(existingRow).toBeUndefined();

    const idempotentRequestId = randomUUID();
    const [parallelA, parallelB] = await Promise.all([
      financeClient
        .post(`/api/admin/users/${encodeURIComponent(freshUserId)}/nakama`)
        .set(originHeader)
        .send({
          action: "grant_extend",
          days: 7,
          reason: "Kompensasi paralel pertama",
          requestId: idempotentRequestId,
        }),
      financeClient
        .post(`/api/admin/users/${encodeURIComponent(freshUserId)}/nakama`)
        .set(originHeader)
        .send({
          action: "grant_extend",
          days: 5,
          reason: "Kompensasi paralel kedua",
          requestId: randomUUID(),
        }),
    ]);
    expect(parallelA.status).toBe(200);
    expect(parallelB.status).toBe(200);

    const activeAdjustments = await db
      .select({ days: membershipAdjustments.days })
      .from(membershipAdjustments)
      .where(eq(membershipAdjustments.userId, freshUserId));
    const totalDays = activeAdjustments.reduce((sum, row) => sum + row.days, 0);
    expect(totalDays).toBe(12);

    // Retrying with the exact same requestId must replay idempotently without adding days.
    const replayRes = await financeClient
      .post(`/api/admin/users/${encodeURIComponent(freshUserId)}/nakama`)
      .set(originHeader)
      .send({
        action: "grant_extend",
        days: 7,
        reason: "Kompensasi paralel pertama",
        requestId: idempotentRequestId,
      });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.data.idempotentReplay).toBe(true);
    expect(replayRes.body.data.complimentaryDaysBalance).toBe(12);
  });

  it("verifies @username search, DRM cycles, partner_manager filter, gift directions, 3-column sorting, and summary analytics", async () => {
    const superClient = agent(app);
    const superEmail = await signUp(superClient, "Super Directory Checks");
    const superId = await setUserRoleByEmail(superEmail, "super_admin");

    const senderClient = agent(app);
    const senderEmail = await signUp(senderClient, "Aaa Gift Sender");
    const senderId = (await getUserByEmail(senderEmail)).id;
    const senderUsername = `sender_${randomUUID().slice(0, 8)}`;
    await db
      .update(user)
      .set({ username: senderUsername })
      .where(eq(user.id, senderId));

    const recipientClient = agent(app);
    const recipientEmail = await signUp(recipientClient, "Zzz Gift Recipient");
    const recipientId = (await getUserByEmail(recipientEmail)).id;
    const recipientUsername = `rcpt_${randomUUID().slice(0, 8)}`;
    await db
      .update(user)
      .set({ username: recipientUsername })
      .where(eq(user.id, recipientId));

    const memberOnlyClient = agent(app);
    const memberOnlyEmail = await signUp(
      memberOnlyClient,
      "Community Member Only",
    );
    const memberOnlyId = (await getUserByEmail(memberOnlyEmail)).id;

    // 1. Search with leading "@" matches username cleanly.
    const atSearchRes = await superClient.get(
      `/api/admin/users?search=${encodeURIComponent(`@${senderUsername}`)}`,
    );
    expect(atSearchRes.status).toBe(200);
    expect(atSearchRes.body.data).toHaveLength(1);
    expect(atSearchRes.body.data[0].id).toBe(senderId);

    // 2. Partner manager filter includes owner/admin and excludes plain community member.
    const [cal] = await db
      .insert(communityCalendars)
      .values({
        slug: `cal-${randomUUID().slice(0, 8)}`,
        name: "Komunitas Uji Filter",
        createdByUserId: senderId,
      })
      .returning({ id: communityCalendars.id });

    await db.insert(communityCalendarMembers).values([
      { calendarId: cal!.id, userId: senderId, role: "owner" },
      { calendarId: cal!.id, userId: memberOnlyId, role: "member" },
    ]);

    const ownerPartnerRes = await superClient.get(
      `/api/admin/users?filter=partner_manager&search=${encodeURIComponent(senderEmail)}`,
    );
    expect(ownerPartnerRes.status).toBe(200);
    expect(
      ownerPartnerRes.body.data.some((u: { id: string }) => u.id === senderId),
    ).toBe(true);

    const memberPartnerRes = await superClient.get(
      `/api/admin/users?filter=partner_manager&search=${encodeURIComponent(memberOnlyEmail)}`,
    );
    expect(memberPartnerRes.status).toBe(200);
    expect(memberPartnerRes.body.data).toHaveLength(0);

    // 3. Gift orders show sent on sender dossier and received on recipient dossier.
    await db.insert(membershipOrders).values({
      requestId: randomUUID(),
      buyerId: senderId,
      beneficiaryId: recipientId,
      recipientUsername,
      planId: "quarterly",
      months: 3,
      priceIdr: 129_000,
      subtotalIdr: 116_216,
      taxIdr: 12_784,
      taxRateBps: 1100,
      currency: "IDR",
      status: "paid",
      paidTransactionId: `gift-${randomUUID()}`,
      paidAt: new Date(),
    });

    const senderDossier = await superClient.get(
      `/api/admin/users/${encodeURIComponent(senderId)}`,
    );
    expect(senderDossier.status).toBe(200);
    expect(senderDossier.body.data.orders.membershipOrders[0]).toMatchObject({
      isGift: true,
      giftDirection: "sent",
      beneficiaryUsername: recipientUsername,
    });

    const recipientDossier = await superClient.get(
      `/api/admin/users/${encodeURIComponent(recipientId)}`,
    );
    expect(recipientDossier.status).toBe(200);
    expect(recipientDossier.body.data.orders.membershipOrders[0]).toMatchObject(
      {
        isGift: true,
        giftDirection: "received",
        buyerUsername: senderUsername,
      },
    );

    // 4. DRM cycles: rejected latest cycle IS detected as drm_suspended, reinstated is NOT;
    // manualFreezeDrmReader rejects duplicate active freeze and increments cycleNumber after reinstatement.
    await db.insert(drmReaderSuspensions).values({
      userId: recipientId,
      status: "rejected",
      cycleNumber: 1,
      triggerCount: 7,
      lastEventType: "screenshot_shortcut",
      suspendedAt: new Date(),
    });

    const drmRejectedList = await superClient.get(
      `/api/admin/users?filter=drm_suspended&search=${encodeURIComponent(recipientEmail)}`,
    );
    expect(drmRejectedList.status).toBe(200);
    expect(
      drmRejectedList.body.data.some(
        (u: { id: string }) => u.id === recipientId,
      ),
    ).toBe(true);

    // Duplicate manual freeze on already-frozen user must throw 409 READER_ALREADY_SUSPENDED.
    await expect(
      manualFreezeDrmReader(
        { id: superId, role: "super_admin", ipAddress: null, reqId: null },
        { userId: recipientId, reason: "Percobaan beku ganda" },
      ),
    ).rejects.toMatchObject({
      status: 409,
      code: "READER_ALREADY_SUSPENDED",
    });

    // Mark cycle 1 reinstated -> no longer in drm_suspended filter, next manualFreeze creates cycle 2.
    await db
      .update(drmReaderSuspensions)
      .set({ status: "reinstated", reinstatedAt: new Date() })
      .where(eq(drmReaderSuspensions.userId, recipientId));

    const drmReinstatedList = await superClient.get(
      `/api/admin/users?filter=drm_suspended&search=${encodeURIComponent(recipientEmail)}`,
    );
    expect(drmReinstatedList.status).toBe(200);
    expect(drmReinstatedList.body.data).toHaveLength(0);

    await manualFreezeDrmReader(
      { id: superId, role: "super_admin", ipAddress: null, reqId: null },
      { userId: recipientId, reason: "Pelanggaran ulang siklus kedua" },
    );
    const cycles = await db
      .select({ cycleNumber: drmReaderSuspensions.cycleNumber })
      .from(drmReaderSuspensions)
      .where(eq(drmReaderSuspensions.userId, recipientId))
      .orderBy(desc(drmReaderSuspensions.cycleNumber));
    expect(cycles[0]?.cycleNumber).toBe(2);

    // 5. 3-column SQL sorting + GET /api/admin/users/summary?range=14d|30d.
    const sortedNameAsc = await superClient.get(
      "/api/admin/users?sortBy=name&sortDir=asc&limit=50",
    );
    expect(sortedNameAsc.status).toBe(200);
    const sortedNakamaDesc = await superClient.get(
      "/api/admin/users?sortBy=nakama_expires_at&sortDir=desc&limit=50",
    );
    expect(sortedNakamaDesc.status).toBe(200);

    const summary14 = await superClient.get(
      "/api/admin/users/summary?range=14d",
    );
    expect(summary14.status).toBe(200);
    expect(summary14.body.data.acquisitionSeries).toHaveLength(14);
    expect(summary14.body.data.counts.all).toBeGreaterThanOrEqual(3);

    const summary30 = await superClient.get(
      "/api/admin/users/summary?range=30d",
    );
    expect(summary30.status).toBe(200);
    expect(summary30.body.data.acquisitionSeries).toHaveLength(30);
  });

  it("preserves book_purchases and community_calendars via ON DELETE SET NULL when a user is deleted", async () => {
    const doomedClient = agent(app);
    const doomedEmail = await signUp(doomedClient, "Deleted Ledger User");
    const doomedId = (await getUserByEmail(doomedEmail)).id;

    const [testBook] = await db
      .insert(books)
      .values({
        slug: `book-fk-${randomUUID().slice(0, 8)}`,
        title: "Buku Uji Integritas Ledger",
        author: "Penulis Uji",
        coverUrl: "https://example.com/cover.jpg",
        synopsis: "Sinopsis uji integritas foreign key.",
        pageCount: 120,
      })
      .returning({ id: books.id });

    const [purchase] = await db
      .insert(bookPurchases)
      .values({
        requestId: randomUUID(),
        userId: doomedId,
        bookId: testBook!.id,
        priceIdr: 55_000,
        publisherShareIdr: 38_500,
        anzabookNetIdr: 16_500,
        status: "paid",
        paidTransactionId: `bp-${randomUUID()}`,
        paidAt: new Date(),
      })
      .returning({ id: bookPurchases.id });

    const [calendar] = await db
      .insert(communityCalendars)
      .values({
        slug: `cal-fk-${randomUUID().slice(0, 8)}`,
        name: "Komunitas Uji FK",
        createdByUserId: doomedId,
      })
      .returning({ id: communityCalendars.id });

    // Delete user directly -> ledger & calendar rows must survive with NULL owner columns.
    await db.delete(user).where(eq(user.id, doomedId));

    const [preservedPurchase] = await db
      .select({
        id: bookPurchases.id,
        userId: bookPurchases.userId,
        priceIdr: bookPurchases.priceIdr,
      })
      .from(bookPurchases)
      .where(eq(bookPurchases.id, purchase!.id));
    expect(preservedPurchase).toEqual({
      id: purchase!.id,
      userId: null,
      priceIdr: 55_000,
    });

    const [preservedCalendar] = await db
      .select({
        id: communityCalendars.id,
        createdByUserId: communityCalendars.createdByUserId,
      })
      .from(communityCalendars)
      .where(eq(communityCalendars.id, calendar!.id));
    expect(preservedCalendar).toEqual({
      id: calendar!.id,
      createdByUserId: null,
    });

    // Admin finance list must still include the purchase with fallback label.
    const purchasesList = await listAdminBookPurchases({
      status: "paid",
      search: "Buku Uji Integritas Ledger",
      limit: 10,
      offset: 0,
    });
    const matched = purchasesList.data.find((row) => row.id === purchase!.id);
    expect(matched).toBeDefined();
    expect(matched?.userId).toBeNull();
    expect(matched?.buyerName).toBe("Akun Dihapus");
  });
});
