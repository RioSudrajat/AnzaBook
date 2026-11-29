import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { desc, eq, like } from "drizzle-orm";
import { createApp } from "../app";
import { db } from "../db";
import { account, user, verification } from "../db/schema";
import { setAccountPassword } from "../reset-password";
import { agent, originHeader, signUp, WEB_ORIGIN } from "./helpers";

const app = createApp();

describe("Password reset flow", () => {
  it("accepts reset request without leaking token and updates password on valid token", async () => {
    const client = agent(app);
    const email = await signUp(client, "Reset Tester");
    const [createdUser] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email))
      .limit(1);
    expect(createdUser).toBeDefined();

    const unknownResponse = await agent(app)
      .post("/api/auth/request-password-reset")
      .set(originHeader)
      .send({
        email: `missing-${randomUUID()}@example.com`,
        redirectTo: `${WEB_ORIGIN}/reset-password`,
      });
    expect(unknownResponse.status).toBe(200);
    expect(unknownResponse.body.status).toBe(true);
    expect(JSON.stringify(unknownResponse.body)).not.toContain("token");

    const resetRequest = await agent(app)
      .post("/api/auth/request-password-reset")
      .set(originHeader)
      .send({
        email,
        redirectTo: `${WEB_ORIGIN}/reset-password`,
      });
    expect(resetRequest.status).toBe(200);
    expect(resetRequest.body).toEqual(unknownResponse.body);

    const [verificationRow] = await db
      .select()
      .from(verification)
      .where(like(verification.identifier, "reset-password:%"))
      .orderBy(desc(verification.createdAt))
      .limit(1);

    expect(verificationRow).toBeDefined();
    expect(verificationRow.value).toBe(createdUser!.id);
    const token = verificationRow.identifier.replace("reset-password:", "");
    expect(token.length).toBeGreaterThanOrEqual(16);

    const newPassword = "NewStrongPassword!2026";
    const resetConfirm = await agent(app)
      .post("/api/auth/reset-password")
      .set(originHeader)
      .send({
        newPassword,
        token,
      });
    expect(resetConfirm.status).toBe(200);
    expect(resetConfirm.body.status).toBe(true);

    const oldSignIn = await agent(app)
      .post("/api/auth/sign-in/email")
      .set(originHeader)
      .send({ email, password: "Test-password-123!" });
    expect(oldSignIn.status).toBe(401);

    const newSignIn = await agent(app)
      .post("/api/auth/sign-in/email")
      .set(originHeader)
      .send({ email, password: newPassword });
    expect(newSignIn.status).toBe(200);

    const reuseAttempt = await agent(app)
      .post("/api/auth/reset-password")
      .set(originHeader)
      .send({
        newPassword: "AnotherPassword!2026",
        token,
      });
    expect(reuseAttempt.status).toBeGreaterThanOrEqual(400);
  });

  it("recovers seeded or credential-less accounts via setAccountPassword by username or email", async () => {
    const userId = randomUUID();
    const username = `seeded_${randomUUID().slice(0, 8)}`;
    const email = `${username}@anzabook.id`;

    await db.insert(user).values({
      id: userId,
      name: "Seeded Author",
      username,
      email,
      emailVerified: true,
    });

    await setAccountPassword(db, username, "RecoveredPass!2026");

    const [cred] = await db
      .select({ id: account.id })
      .from(account)
      .where(eq(account.userId, userId))
      .limit(1);
    expect(cred).toBeDefined();

    const signInRes = await agent(app)
      .post("/api/auth/sign-in/email")
      .set(originHeader)
      .send({ email, password: "RecoveredPass!2026" });
    expect(signInRes.status).toBe(200);
  });
});
