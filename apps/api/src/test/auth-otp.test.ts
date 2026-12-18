import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { desc, eq, like } from "drizzle-orm";
import { createApp } from "../app";
import { db } from "../db";
import { user, verification } from "../db/schema";
import { getLastTestOtp } from "../lib/auth";
import { agent, originHeader, signUp } from "./helpers";

const app = createApp();

describe("Hybrid Email OTP authentication", () => {
  it("registers and signs in a new user via 6-digit email OTP with derived name and username", async () => {
    const client = agent(app);
    const email = `pembaca.otp.${randomUUID().slice(0, 8)}@example.com`;

    const sendRes = await client
      .post("/api/auth/email-otp/send-verification-otp")
      .set(originHeader)
      .send({ email, type: "sign-in" });

    expect(sendRes.status).toBe(200);

    const [row] = await db
      .select()
      .from(verification)
      .where(like(verification.identifier, `%${email}%`))
      .orderBy(desc(verification.createdAt))
      .limit(1);

    expect(row).toBeDefined();
    const otp = getLastTestOtp(email);
    expect(otp).toMatch(/^\d{6}$/);
    // Security invariant: stored OTP in DB must be hashed, never plaintext.
    expect(row.value).not.toContain(otp!);

    const badVerify = await client
      .post("/api/auth/sign-in/email-otp")
      .set(originHeader)
      .send({ email, otp: "000000" });
    expect(badVerify.status).toBe(400);

    const verifyRes = await client
      .post("/api/auth/sign-in/email-otp")
      .set(originHeader)
      .send({ email, otp });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.user?.email).toBe(email);
    expect(verifyRes.body.user?.emailVerified).toBe(true);

    const [createdUser] = await db
      .select()
      .from(user)
      .where(eq(user.email, email))
      .limit(1);
    expect(createdUser).toBeDefined();
    expect(createdUser.name.trim().length).toBeGreaterThan(0);
    expect(createdUser.username).toBeTruthy();
    expect(createdUser.emailVerified).toBe(true);
  });

  it("allows legacy email+password accounts to sign in with OTP without duplicating users", async () => {
    const legacyClient = agent(app);
    const email = await signUp(legacyClient, "Akun Legacy");

    const [beforeUser] = await db
      .select()
      .from(user)
      .where(eq(user.email, email))
      .limit(1);
    expect(beforeUser).toBeDefined();
    expect(beforeUser.emailVerified).toBe(false);

    const otpClient = agent(app);
    const sendRes = await otpClient
      .post("/api/auth/email-otp/send-verification-otp")
      .set(originHeader)
      .send({ email, type: "sign-in" });
    expect(sendRes.status).toBe(200);

    const [row] = await db
      .select()
      .from(verification)
      .where(like(verification.identifier, `%${email}%`))
      .orderBy(desc(verification.createdAt))
      .limit(1);
    expect(row).toBeDefined();

    const otp = getLastTestOtp(email);
    expect(otp).toMatch(/^\d{6}$/);
    expect(row.value).not.toContain(otp!);
    const verifyRes = await otpClient
      .post("/api/auth/sign-in/email-otp")
      .set(originHeader)
      .send({ email, otp });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.user?.id).toBe(beforeUser.id);

    const [afterUser] = await db
      .select()
      .from(user)
      .where(eq(user.id, beforeUser.id))
      .limit(1);
    expect(afterUser.emailVerified).toBe(true);
  });
});
