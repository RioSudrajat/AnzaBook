// Resets or provisions an email+password credential for an existing user
// identified by email or username:
//   pnpm password:reset <email-or-username> <new-password>
import "./load-env";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { hashPassword } from "better-auth/crypto";
import { and, eq, or, sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { databaseError, databaseUrl } from "./db/connection";
import * as schema from "./db/schema";

class PasswordResetInputError extends Error {}

export interface ResetAccountPasswordResult {
  userId: string;
  email: string;
  username: string | null;
  createdCredential: boolean;
}

/**
 * Sets or replaces the Better Auth credential password for an existing account
 * matched by email or username (case-insensitively).
 */
export async function setAccountPassword(
  db: NodePgDatabase<typeof schema>,
  identifier: string,
  newPassword: string,
): Promise<ResetAccountPasswordResult> {
  const normalized = identifier.replace(/^@/, "").trim().toLowerCase();
  if (!normalized) {
    throw new PasswordResetInputError("Email atau username wajib diisi.");
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    throw new PasswordResetInputError(
      "Kata sandi baru harus terdiri dari 8 hingga 128 karakter.",
    );
  }

  const [targetUser] = await db
    .select({
      id: schema.user.id,
      email: schema.user.email,
      username: schema.user.username,
    })
    .from(schema.user)
    .where(
      or(
        eq(sql`lower(${schema.user.email})`, normalized),
        eq(sql`lower(${schema.user.username})`, normalized),
      ),
    )
    .limit(1);

  if (!targetUser) {
    throw new PasswordResetInputError(
      `Akun "${identifier}" tidak ditemukan di database.`,
    );
  }

  const passwordHash = await hashPassword(newPassword);
  const createdCredential = await db.transaction(async (tx) => {
    const [existingCredential] = await tx
      .select({ id: schema.account.id })
      .from(schema.account)
      .where(
        and(
          eq(schema.account.userId, targetUser.id),
          eq(schema.account.providerId, "credential"),
        ),
      )
      .limit(1);

    if (existingCredential) {
      await tx
        .update(schema.account)
        .set({ password: passwordHash })
        .where(eq(schema.account.id, existingCredential.id));
    } else {
      await tx.insert(schema.account).values({
        id: randomUUID(),
        accountId: targetUser.id,
        providerId: "credential",
        userId: targetUser.id,
        password: passwordHash,
      });
    }

    // Revoke all existing sessions so stolen sessions cannot survive a password reset.
    await tx
      .delete(schema.session)
      .where(eq(schema.session.userId, targetUser.id));

    return !existingCredential;
  });

  return {
    userId: targetUser.id,
    email: targetUser.email,
    username: targetUser.username,
    createdCredential,
  };
}

async function runCli(): Promise<void> {
  const [identifier, newPassword, ...extra] = process.argv
    .slice(2)
    .filter((arg) => arg !== "--");
  if (!identifier || !newPassword || extra.length > 0) {
    console.error(
      "Usage: pnpm password:reset <email-or-username> <new-password>",
    );
    process.exitCode = 1;
    return;
  }

  let pool: Pool | undefined;
  try {
    pool = new Pool({
      connectionString: databaseUrl(),
      max: 1,
      connectionTimeoutMillis: 5000,
    });
    pool.on("error", () => {});
    const db = drizzle(pool, { schema });
    const result = await setAccountPassword(db, identifier, newPassword);
    console.log(
      `Password ${result.createdCredential ? "provisioned" : "updated"} for ${result.email}${result.username ? ` (@${result.username})` : ""}.`,
    );
  } catch (error) {
    console.error(
      error instanceof PasswordResetInputError
        ? error.message
        : databaseError(error),
    );
    process.exitCode = 1;
  } finally {
    await pool?.end();
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await runCli();
}
