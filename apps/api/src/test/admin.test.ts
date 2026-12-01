import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { agent, originHeader, setRole, signUp } from "./helpers";

const app = createApp();

describe("Role-based access", () => {
  it("answers 401 without a session, not 403", async () => {
    for (const [method, url] of [
      ["get", "/api/admin/overview"],
      ["patch", `/api/admin/publishers/${randomUUID()}/verify`],
    ] as const) {
      const response = await agent(app)[method](url).set(originHeader);
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe("UNAUTHORIZED");
    }
  });

  it("keeps the default role out of admin endpoints", async () => {
    const client = agent(app);
    await signUp(client);
    for (const [method, url] of [
      ["get", "/api/admin/overview"],
      ["get", "/api/admin/spots"],
    ] as const) {
      const response = await client[method](url).set(originHeader);
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe("FORBIDDEN");
    }
  });

  it("grants admin access until the role is revoked and still enforces trusted Origin", async () => {
    const admin = agent(app);
    const adminEmail = await signUp(admin, "Admin");
    await setRole(adminEmail, "admin");

    const overview = await admin.get("/api/admin/overview");
    expect(overview.status).toBe(200);
    expect(overview.body.data).toBeTruthy();

    // The Origin check still applies to a permitted role on mutations.
    expect(
      (
        await admin
          .patch(`/api/admin/publishers/${randomUUID()}/verify`)
          .set({ Origin: "https://untrusted.example" })
          .send({ verificationStatus: "verified" })
      ).status,
    ).toBe(403);

    await setRole(adminEmail, null);
    expect((await admin.get("/api/admin/overview")).status).toBe(403);
  });
});
