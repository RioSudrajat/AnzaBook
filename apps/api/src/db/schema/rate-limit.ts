import { bigint, integer, pgTable, text } from "drizzle-orm/pg-core";

// Better Auth database-backed rate limiter table for serverless deployments.
export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});
