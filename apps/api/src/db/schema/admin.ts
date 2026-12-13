import { sql } from "drizzle-orm";
import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./user";

export const adminAuditLogs = pgTable(
  "admin_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorUserId: text("actor_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    actorName: text("actor_name"),
    actorEmail: text("actor_email"),
    actorRole: varchar("actor_role", { length: 120 }).notNull(),
    action: varchar("action", { length: 80 }).notNull(),
    targetType: varchar("target_type", { length: 40 }).notNull(),
    targetId: text("target_id"),
    reason: text("reason"),
    metadataJson: jsonb("metadata_json").$type<Record<
      string,
      unknown
    > | null>(),
    reqId: varchar("req_id", { length: 80 }),
    ipAddress: varchar("ip_address", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("admin_audit_logs_created_id_idx").on(
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("admin_audit_logs_actor_created_id_idx").on(
      table.actorUserId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("admin_audit_logs_action_created_id_idx").on(
      table.action,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("admin_audit_logs_target_type_created_id_idx").on(
      table.targetType,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("admin_audit_logs_target_created_idx").on(
      table.targetType,
      table.targetId,
      table.createdAt.desc(),
    ),
    index("admin_audit_logs_req_id_idx")
      .on(table.reqId)
      .where(sql`${table.reqId} IS NOT NULL`),
  ],
);
