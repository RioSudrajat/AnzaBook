// Applies committed SQL in apps/api/drizzle. Runs standalone (no API env
// needed beyond a connection string): `pnpm db:migrate` in development, and
// `node dist/migrate.js` in the Docker migrator image once per release.
import "./load-env";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { databaseError, databaseUrl } from "./db/connection";
import {
  cleanupLegacyCatalogRevisions,
  shouldRunSeedOnMigrate,
} from "./db/migrate-policy";
import * as schema from "./db/schema";
import { seedCatalog } from "./db/seed-catalog";

// src/migrate.ts and dist/migrate.js both sit one level below apps/api.
const migrationsFolder = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../drizzle",
);

let pool: Pool | undefined;
try {
  pool = new Pool({
    connectionString: databaseUrl(
      process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL,
    ),
    max: 1,
    // Allow cross-region serverless Postgres (Neon Free) time to wake from suspend.
    connectionTimeoutMillis: 20000,
  });
  pool.on("error", () =>
    console.error("The PostgreSQL migration connection was interrupted."),
  );
  const db = drizzle(pool, { schema });
  await migrate(db, { migrationsFolder });
  console.log("PostgreSQL migrations applied.");
  const cleanedLegacy = await cleanupLegacyCatalogRevisions(db);
  if (cleanedLegacy > 0) {
    console.log(
      `Cleaned up ${cleanedLegacy} legacy published catalog-revision inbox row(s).`,
    );
  }
  const forceSeed = process.argv.includes("--seed");
  if (forceSeed || shouldRunSeedOnMigrate(process.env)) {
    await seedCatalog(db);
  } else {
    console.log(
      "Skipping catalog seed in production environment (set RUN_SEED_ON_MIGRATE=true or pass --seed to run manually).",
    );
  }
} catch (error) {
  console.error(databaseError(error));
  process.exitCode = 1;
} finally {
  await pool?.end();
}
