// Verifies an existing author account by email:
// pnpm author:verify <email> [pen-name]
import "./load-env";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { databaseError, databaseUrl } from "./db/connection";
import * as schema from "./db/schema";

const USAGE_MESSAGE = "Usage: pnpm author:verify <email> [pen-name]";

async function runCli(): Promise<void> {
  const [emailArg, penNameArg] = process.argv
    .slice(2)
    .filter((arg) => arg !== "--");

  const email = emailArg?.trim().toLowerCase();
  if (!email) {
    console.error(USAGE_MESSAGE);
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

    const [existing] = await db
      .select({
        id: schema.user.id,
        email: schema.user.email,
        name: schema.user.name,
        authorPenName: schema.user.authorPenName,
      })
      .from(schema.user)
      .where(eq(sql`lower(${schema.user.email})`, email))
      .limit(1);

    if (!existing) {
      console.error(
        `No account found for ${email}. Sign up first, then retry.`,
      );
      process.exitCode = 1;
      return;
    }

    const nextPenName =
      penNameArg?.trim() || existing.authorPenName || existing.name;

    await db
      .update(schema.user)
      .set({
        authorStatus: "verified",
        authorPenName: nextPenName,
      })
      .where(eq(schema.user.id, existing.id));

    console.log(
      `${existing.email} is now a verified author (penName: "${nextPenName}").`,
    );
  } catch (error) {
    console.error(databaseError(error));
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
