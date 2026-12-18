import { Pool } from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { env } from "../config/env";
import { SqlLogger } from "../lib/db-logger";
import { logger } from "../lib/logger";
import {
  getWorkerContext,
  type WorkerRequestContext,
} from "../lib/worker-context";
import * as schema from "./schema";

type AppDatabase = NodePgDatabase<typeof schema>;

// Detect Cloudflare Workers runtime so module evaluation never opens TCP sockets.
const isWorkersRuntime =
  typeof navigator !== "undefined" &&
  navigator.userAgent === "Cloudflare-Workers";

// One pool per process in Node/Docker/Vitest. `pnpm dev` restarts on change,
// and server.ts ends the pool on shutdown so reloads never leak connections.
export const pool = isWorkersRuntime
  ? (undefined as unknown as Pool)
  : new Pool({
      connectionString: env.DATABASE_URL,
      max: 10,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
    });

if (!isWorkersRuntime && pool) {
  pool.on("error", (err) => {
    logger.error(
      { err, module: "db" },
      "An idle PostgreSQL connection was lost. Check database availability.",
    );
  });
}

const nodeDb: AppDatabase | null = isWorkersRuntime
  ? null
  : drizzle(pool, {
      schema,
      logger: env.LOG_SQL ? new SqlLogger() : false,
    });

// Request-scoped Drizzle clients for Cloudflare Workers + Hyperdrive.
// WeakMap ensures zero cross-request leaks and automatic cleanup when the
// request context is garbage collected.
const workerFreshDbCache = new WeakMap<WorkerRequestContext, AppDatabase>();
const workerCachedDbCache = new WeakMap<WorkerRequestContext, AppDatabase>();

function createWorkerDb(connectionString: string): AppDatabase {
  const reqPool = new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 5000,
  });
  return drizzle(reqPool, {
    schema,
    logger: env.LOG_SQL ? new SqlLogger() : false,
  });
}

function getActiveDb(): AppDatabase {
  const ctx = getWorkerContext();
  if (ctx?.hyperdriveFreshUrl) {
    let reqDb = workerFreshDbCache.get(ctx);
    if (!reqDb) {
      reqDb = createWorkerDb(ctx.hyperdriveFreshUrl);
      workerFreshDbCache.set(ctx, reqDb);
    }
    return reqDb;
  }
  if (nodeDb) return nodeDb;
  throw new Error(
    "Database context is unavailable. Bind HYPERDRIVE_FRESH in Cloudflare Workers.",
  );
}

/**
 * Returns the Hyperdrive-cached Drizzle client for read-only public queries
 * that tolerate brief staleness (catalog/spots metadata), falling back to the
 * primary database in Node/local/test environments.
 */
export function getDbRead(): AppDatabase {
  const ctx = getWorkerContext();
  if (ctx?.hyperdriveCachedUrl) {
    let reqDb = workerCachedDbCache.get(ctx);
    if (!reqDb) {
      reqDb = createWorkerDb(ctx.hyperdriveCachedUrl);
      workerCachedDbCache.set(ctx, reqDb);
    }
    return reqDb;
  }
  return getActiveDb();
}

export const db: AppDatabase = isWorkersRuntime
  ? new Proxy({} as AppDatabase, {
      get(_target, prop) {
        const active = getActiveDb();
        const value = Reflect.get(active, prop, active);
        return typeof value === "function" ? value.bind(active) : value;
      },
      has(_target, prop) {
        return prop in getActiveDb();
      },
    })
  : nodeDb!;

export async function checkDatabase() {
  if (isWorkersRuntime) {
    await getActiveDb().execute("SELECT 1");
    return;
  }
  await pool.query("SELECT 1");
}
