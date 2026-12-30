import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./user";

export const appVisitors = pgTable(
  "app_visitors",
  {
    visitorHash: varchar("visitor_hash", { length: 64 }).primaryKey(),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    firstSeenDate: date("first_seen_date").notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    lastSeenDate: date("last_seen_date").notNull(),
    activeDaysCount: integer("active_days_count").default(1).notNull(),
    linkedUserId: text("linked_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    linkedAt: timestamp("linked_at", { withTimezone: true }),
    isStaffDevice: boolean("is_staff_device").default(false).notNull(),
  },
  (table) => [
    check("app_visitors_active_days_check", sql`${table.activeDaysCount} >= 1`),
    index("app_visitors_first_seen_date_idx")
      .on(table.firstSeenDate)
      .where(sql`${table.isStaffDevice} = false`),
    index("app_visitors_last_seen_date_idx")
      .on(table.lastSeenDate)
      .where(sql`${table.isStaffDevice} = false`),
    index("app_visitors_linked_user_idx")
      .on(table.linkedUserId)
      .where(sql`${table.linkedUserId} IS NOT NULL`),
  ],
);

export const appDailyPresence = pgTable(
  "app_daily_presence",
  {
    activityDate: date("activity_date").notNull(),
    actorKey: varchar("actor_key", { length: 96 }).notNull(),
    actorType: varchar("actor_type", { length: 16 }).notNull(),
    userId: text("user_id").references(() => user.id, {
      onDelete: "cascade",
    }),
    visitorHash: varchar("visitor_hash", { length: 64 }).references(
      () => appVisitors.visitorHash,
      { onDelete: "cascade" },
    ),
    isStaff: boolean("is_staff").default(false).notNull(),
    firstRouteGroup: varchar("first_route_group", { length: 32 }).notNull(),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({
      name: "app_daily_presence_pk",
      columns: [table.activityDate, table.actorKey],
    }),
    check(
      "app_daily_presence_actor_type_check",
      sql`${table.actorType} IN ('user', 'guest')`,
    ),
    index("app_daily_presence_type_date_idx")
      .on(table.actorType, table.activityDate)
      .where(sql`${table.isStaff} = false`),
    index("app_daily_presence_actor_date_idx")
      .on(table.actorKey, table.activityDate)
      .where(sql`${table.isStaff} = false`),
    index("app_daily_presence_user_date_idx")
      .on(table.userId, table.activityDate)
      .where(sql`${table.userId} IS NOT NULL`),
  ],
);
