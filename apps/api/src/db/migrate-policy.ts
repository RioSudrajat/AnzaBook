import { and, eq, isNotNull, like } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

/**
 * Determines whether catalog demo seeding should run automatically during
 * `migrate.ts`. Production and Vercel builds skip automatic seeding unless
 * explicitly requested with `RUN_SEED_ON_MIGRATE=true`.
 */
export function shouldRunSeedOnMigrate(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const override = env.RUN_SEED_ON_MIGRATE?.trim().toLowerCase();
  if (override === "true" || override === "1") return true;
  if (override === "false" || override === "0") return false;

  if (
    env.NODE_ENV === "production" ||
    env.VERCEL_ENV === "production" ||
    env.VERCEL === "1"
  ) {
    return false;
  }

  return true;
}

/**
 * Removes legacy catalog-revision ghost rows left in Studio Inbox before PR #63
 * (rows with slug `rev-*`, status `published`, `publishedBookId` set, and
 * `isCatalogRevision = false`). Real author submissions and active revision
 * drafts are preserved, and `books` rows are never touched.
 */
export async function cleanupLegacyCatalogRevisions(
  db: NodePgDatabase<typeof schema>,
): Promise<number> {
  const deleted = await db
    .delete(schema.manuscriptSubmissions)
    .where(
      and(
        eq(schema.manuscriptSubmissions.status, "published"),
        isNotNull(schema.manuscriptSubmissions.publishedBookId),
        eq(schema.manuscriptSubmissions.isCatalogRevision, false),
        like(schema.manuscriptSubmissions.slug, "rev-%"),
      ),
    )
    .returning({ id: schema.manuscriptSubmissions.id });

  return deleted.length;
}
