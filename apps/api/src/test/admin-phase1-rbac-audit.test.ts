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
  await db
    .update(user)
    .set({ role, emailVerified: true })
    .where(eq(user.id, row.id));
  return row.id;
}

describe("Phase 1: 6-Role RBAC, Executive Dashboard, Team Management & Audit Logs", () => {
  it("enforces 6-role RBAC boundaries, Better Auth ADMIN_ROLES isolation, and anti-self-lockout", async () => {
    const regularClient = agent(app);
    await signUp(regularClient, "Regular Reader");
    const regularDashboard = await regularClient.get("/api/admin/dashboard");
    expect(regularDashboard.status).toBe(403);

    const superClient = agent(app);
    const superEmail = await signUp(superClient, "Super Admin Tester");
    const superId = await setUserRoleByEmail(superEmail, "super_admin");

    const candidateClient = agent(app);
    const candidateEmail = await signUp(candidateClient, "Finance Candidate");
    const candidateId = await setUserRoleByEmail(candidateEmail, "user");

    // Super admin can view full executive dashboard (including finance & audit).
    const superDash = await superClient.get("/api/admin/dashboard?period=30d");
    expect(superDash.status).toBe(200);
    expect(superDash.body.data.northStar.totalUsers).toBeGreaterThanOrEqual(3);
    expect(superDash.body.data.finance).not.toBeNull();
    expect(Array.isArray(superDash.body.data.slaQueues)).toBe(true);

    // Super admin cannot lock themselves out.
    const selfLockout = await superClient
      .patch(`/api/admin/team/${encodeURIComponent(superId)}/roles`)
      .set(originHeader)
      .send({
        roles: ["support_viewer"],
        reason: "Mencoba menurunkan peran sendiri",
      });
    expect(selfLockout.status).toBe(400);
    expect(selfLockout.body.error.code).toBe("SELF_LOCKOUT_PREVENTED");

    // Super admin grants finance_ops to candidate & audit log is recorded.
    const assignRes = await superClient
      .patch(`/api/admin/team/${encodeURIComponent(candidateId)}/roles`)
      .set(originHeader)
      .send({
        roles: ["finance_ops"],
        reason: "Penugasan staf keuangan periode Q4",
      });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.roles).toContain("finance_ops");

    // Finance ops can read dashboard + audit logs, but CANNOT manage team or call Better Auth set-role.
    const finDash = await candidateClient.get("/api/admin/dashboard");
    expect(finDash.status).toBe(200);
    expect(finDash.body.data.finance).not.toBeNull();

    const finAudit = await candidateClient.get(
      "/api/admin/audit-logs?limit=10",
    );
    expect(finAudit.status).toBe(200);
    // Privacy policy: non-super_admin (finance_ops) cannot view team.* actions.
    expect(
      finAudit.body.data.some((log: { action: string }) =>
        log.action.startsWith("team."),
      ),
    ).toBe(false);

    // Super admin sees the recorded team.roles.update audit entry.
    const superAudit = await superClient.get("/api/admin/audit-logs?limit=10");
    expect(superAudit.status).toBe(200);
    expect(
      superAudit.body.data.some(
        (log: { action: string; targetId: string | null }) =>
          log.action === "team.roles.update" && log.targetId === candidateId,
      ),
    ).toBe(true);

    const finTeamDenied = await candidateClient.get("/api/admin/team");
    expect(finTeamDenied.status).toBe(403);

    const betterAuthEscalation = await candidateClient
      .post("/api/auth/admin/set-role")
      .set(originHeader)
      .send({ userId: candidateId, role: "super_admin" });
    expect(betterAuthEscalation.status).toBeGreaterThanOrEqual(400);
    expect(betterAuthEscalation.status).toBeLessThan(500);

    // Editorial boundary remains intact: /api/admin/manuscripts stays 404.
    const manuscriptsBoundary = await superClient.get("/api/admin/manuscripts");
    expect(manuscriptsBoundary.status).toBe(404);
  });
});
