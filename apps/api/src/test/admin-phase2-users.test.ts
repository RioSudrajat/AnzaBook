import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createApp } from "../app";
import { db } from "../db";
import { user } from "../db/schema";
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

describe("Phase 2: Users Directory & 360° Customer Dossier", () => {
  it("enforces read-only support_viewer vs trust_safety mutations, session kill on ban, and super_admin protection", async () => {
    const superClient = agent(app);
    const superEmail = await signUp(superClient, "Super Admin Phase2");
    const superId = await setUserRoleByEmail(superEmail, "super_admin");

    const supportClient = agent(app);
    const supportEmail = await signUp(supportClient, "Support Viewer Phase2");
    await setUserRoleByEmail(supportEmail, "support_viewer");

    const trustClient = agent(app);
    const trustEmail = await signUp(trustClient, "Trust Safety Phase2");
    const trustId = await setUserRoleByEmail(trustEmail, "trust_safety");

    const targetClient = agent(app);
    const targetEmail = await signUp(targetClient, "Target Reader Phase2");
    const targetId = await setUserRoleByEmail(targetEmail, "user");

    // 1. support_viewer can read list & dossier, but CANNOT mutate.
    const listRes = await supportClient.get(
      `/api/admin/users?search=${encodeURIComponent(targetEmail)}`,
    );
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBeGreaterThanOrEqual(1);
    expect(listRes.body.data[0].id).toBe(targetId);

    const dossierReadRes = await supportClient.get(
      `/api/admin/users/${encodeURIComponent(targetId)}`,
    );
    expect(dossierReadRes.status).toBe(200);
    expect(dossierReadRes.body.data.profile.id).toBe(targetId);
    // support_viewer lacks users:revoke-session, so raw session IPs are redacted.
    expect(dossierReadRes.body.data.sessions).toEqual([]);

    const trustDossierRes = await trustClient.get(
      `/api/admin/users/${encodeURIComponent(targetId)}`,
    );
    expect(trustDossierRes.status).toBe(200);
    expect(trustDossierRes.body.data.sessions.length).toBeGreaterThanOrEqual(1);

    const deniedVerify = await supportClient
      .patch(`/api/admin/users/${encodeURIComponent(targetId)}/verify-email`)
      .set(originHeader)
      .send({ reason: "Tiket CS verifikasi manual" });
    expect(deniedVerify.status).toBe(403);

    const deniedNakama = await supportClient
      .post(`/api/admin/users/${encodeURIComponent(targetId)}/nakama`)
      .set(originHeader)
      .send({
        action: "grant_extend",
        days: 14,
        reason: "Kompensasi gangguan layanan",
      });
    expect(deniedNakama.status).toBe(403);

    const deniedBan = await supportClient
      .post(`/api/admin/users/${encodeURIComponent(targetId)}/ban`)
      .set(originHeader)
      .send({ reason: "Pelanggaran komunitas berat" });
    expect(deniedBan.status).toBe(403);

    const deniedSessionKill = await supportClient
      .delete(`/api/admin/users/${encodeURIComponent(targetId)}/sessions`)
      .set(originHeader);
    expect(deniedSessionKill.status).toBe(403);

    // 2. trust_safety cannot ban self or super_admin.
    const selfBan = await trustClient
      .post(`/api/admin/users/${encodeURIComponent(trustId)}/ban`)
      .set(originHeader)
      .send({ reason: "Mencoba membatasi akun sendiri" });
    expect(selfBan.status).toBe(400);
    expect(selfBan.body.error.code).toBe("CANNOT_BAN_SELF");

    const superBan = await trustClient
      .post(`/api/admin/users/${encodeURIComponent(superId)}/ban`)
      .set(originHeader)
      .send({ reason: "Mencoba membatasi super admin" });
    expect(superBan.status).toBe(403);
    expect(superBan.body.error.code).toBe("CANNOT_BAN_SUPER_ADMIN");

    // 3. trust_safety verifies email manually.
    const verifyRes = await trustClient
      .patch(`/api/admin/users/${encodeURIComponent(targetId)}/verify-email`)
      .set(originHeader)
      .send({ reason: "Tiket CS #201 verifikasi email manual" });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.emailVerified).toBe(true);

    // 4. trust_safety cannot grant Nakama (finance_ops / super_admin only).
    const trustGrantDenied = await trustClient
      .post(`/api/admin/users/${encodeURIComponent(targetId)}/nakama`)
      .set(originHeader)
      .send({
        action: "grant_extend",
        days: 30,
        reason: "Trust & Safety tidak boleh memberi Nakama",
      });
    expect(trustGrantDenied.status).toBe(403);

    // super_admin grants Nakama 30 days -> visible in nakama_active filter, then revokes.
    const grantNakama = await superClient
      .post(`/api/admin/users/${encodeURIComponent(targetId)}/nakama`)
      .set(originHeader)
      .send({
        action: "grant_extend",
        days: 30,
        reason: "Kompensasi promo literasi #202",
      });
    expect(grantNakama.status).toBe(200);
    expect(grantNakama.body.data.isNakamaActive).toBe(true);

    const nakamaList = await trustClient.get(
      `/api/admin/users?filter=nakama_active&search=${encodeURIComponent(targetEmail)}`,
    );
    expect(nakamaList.status).toBe(200);
    expect(
      nakamaList.body.data.some((u: { id: string }) => u.id === targetId),
    ).toBe(true);

    const revokeNakama = await superClient
      .post(`/api/admin/users/${encodeURIComponent(targetId)}/nakama`)
      .set(originHeader)
      .send({
        action: "revoke",
        reason: "Koreksi pemberian komplementer #203",
      });
    expect(revokeNakama.status).toBe(200);
    expect(revokeNakama.body.data.isNakamaActive).toBe(false);

    // 5. trust_safety bans target -> sessions killed immediately, visible in banned filter, then unbans.
    const banRes = await trustClient
      .post(`/api/admin/users/${encodeURIComponent(targetId)}/ban`)
      .set(originHeader)
      .send({
        reason: "Spam berulang di komentar diskusi",
        expiresInDays: 7,
      });
    expect(banRes.status).toBe(200);
    expect(banRes.body.data.banned).toBe(true);

    const afterBanDossier = await trustClient.get(
      `/api/admin/users/${encodeURIComponent(targetId)}`,
    );
    expect(afterBanDossier.status).toBe(200);
    expect(afterBanDossier.body.data.profile.banned).toBe(true);
    expect(afterBanDossier.body.data.sessions).toHaveLength(0);

    const unbanRes = await trustClient
      .post(`/api/admin/users/${encodeURIComponent(targetId)}/unban`)
      .set(originHeader)
      .send({ reason: "Banding diterima setelah klarifikasi" });
    expect(unbanRes.status).toBe(200);
    expect(unbanRes.body.data.banned).toBe(false);

    // 6. All actions appear in dossier auditLogs.
    const finalDossier = await trustClient.get(
      `/api/admin/users/${encodeURIComponent(targetId)}`,
    );
    expect(finalDossier.status).toBe(200);
    const actions = finalDossier.body.data.security.auditLogs.map(
      (l: { action: string }) => l.action,
    );
    expect(actions).toEqual(
      expect.arrayContaining([
        "user.email.verify_manual",
        "user.nakama.grant_extend",
        "user.nakama.revoke",
        "user.ban",
        "user.unban",
      ]),
    );
  });
});
