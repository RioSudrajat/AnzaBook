import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import type {
  DrmClientOs,
  DrmEventType,
  DrmRiskLevel,
  DrmSuspensionStatus,
} from "@starter/shared/validators/drm";
import { books } from "./anzabook";
import { creatorPosts } from "./creator";
import { session } from "./session";
import { user } from "./user";

export const drmWatermarkSessions = pgTable(
  "drm_watermark_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    watermarkCode: varchar("watermark_code", { length: 32 }).notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    authSessionId: text("auth_session_id").references(() => session.id, {
      onDelete: "set null",
    }),
    bookId: uuid("book_id").references(() => books.id, { onDelete: "cascade" }),
    articleId: uuid("article_id").references(() => creatorPosts.id, {
      onDelete: "cascade",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "drm_watermark_sessions_target_check",
      sql`num_nonnulls(${table.bookId}, ${table.articleId}) = 1`,
    ),
    uniqueIndex("drm_watermark_sessions_session_book_unique")
      .on(table.authSessionId, table.bookId)
      .where(sql`${table.bookId} IS NOT NULL`),
    uniqueIndex("drm_watermark_sessions_session_article_unique")
      .on(table.authSessionId, table.articleId)
      .where(sql`${table.articleId} IS NOT NULL`),
    index("drm_watermark_sessions_user_idx").on(table.userId),
    index("drm_watermark_sessions_book_idx").on(table.bookId),
    index("drm_watermark_sessions_article_idx").on(table.articleId),
  ],
);

export const drmSecurityEvents = pgTable(
  "drm_security_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    watermarkSessionId: uuid("watermark_session_id").references(
      () => drmWatermarkSessions.id,
      { onDelete: "set null" },
    ),
    watermarkCode: varchar("watermark_code", { length: 64 }).notNull(),
    bookId: uuid("book_id").references(() => books.id, {
      onDelete: "set null",
    }),
    bookSlug: varchar("book_slug", { length: 120 }).notNull(),
    chapterNumber: integer("chapter_number"),
    eventType: varchar("event_type", { length: 48 })
      .$type<DrmEventType>()
      .notNull(),
    riskLevel: varchar("risk_level", { length: 16 })
      .$type<DrmRiskLevel>()
      .notNull(),
    triggerDetail: varchar("trigger_detail", { length: 255 }).notNull(),
    clientOs: varchar("client_os", { length: 32 })
      .$type<DrmClientOs>()
      .notNull()
      .default("unknown"),
    userAgent: varchar("user_agent", { length: 512 }),
    ipAddress: varchar("ip_address", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("drm_security_events_created_idx").on(table.createdAt.desc()),
    index("drm_security_events_risk_created_idx").on(
      table.riskLevel,
      table.createdAt.desc(),
    ),
    index("drm_security_events_type_created_idx").on(
      table.eventType,
      table.createdAt.desc(),
    ),
    index("drm_security_events_user_created_idx").on(
      table.userId,
      table.createdAt.desc(),
    ),
    index("drm_security_events_user_risk_created_idx").on(
      table.userId,
      table.riskLevel,
      table.createdAt.desc(),
    ),
    index("drm_security_events_wm_session_created_idx").on(
      table.watermarkSessionId,
      table.createdAt.desc(),
    ),
    index("drm_security_events_book_idx").on(table.bookId),
    index("drm_security_events_watermark_idx").on(table.watermarkCode),
  ],
);

export const drmReaderSuspensions = pgTable(
  "drm_reader_suspensions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 24 })
      .$type<DrmSuspensionStatus>()
      .notNull()
      .default("suspended"),
    suspensionSource: varchar("suspension_source", { length: 16 })
      .$type<"auto" | "manual">()
      .notNull()
      .default("auto"),
    freezeReason: text("freeze_reason"),
    cycleNumber: integer("cycle_number").notNull().default(1),
    triggerCount: integer("trigger_count").notNull().default(7),
    lastEventType: varchar("last_event_type", { length: 48 })
      .$type<DrmEventType>()
      .notNull(),
    lastBookSlug: varchar("last_book_slug", { length: 120 }),
    suspendedAt: timestamp("suspended_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    appealMessage: text("appeal_message"),
    appealedAt: timestamp("appealed_at", { withTimezone: true }),
    reviewedByUserId: text("reviewed_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    reviewNote: text("review_note"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reinstatedAt: timestamp("reinstated_at", { withTimezone: true }),
  },
  (table) => [
    check(
      "drm_reader_suspensions_status_check",
      sql`${table.status} IN ('suspended', 'appeal_pending', 'reinstated', 'rejected')`,
    ),
    check(
      "drm_reader_suspensions_source_check",
      sql`${table.suspensionSource} IN ('auto', 'manual')`,
    ),
    uniqueIndex("drm_reader_suspensions_active_user_unique")
      .on(table.userId)
      .where(sql`${table.status} <> 'reinstated'`),
    uniqueIndex("drm_reader_suspensions_user_cycle_unique").on(
      table.userId,
      table.cycleNumber,
    ),
    index("drm_reader_suspensions_user_suspended_idx").on(
      table.userId,
      table.suspendedAt.desc(),
    ),
    index("drm_reader_suspensions_status_suspended_idx").on(
      table.status,
      table.suspendedAt.desc(),
    ),
  ],
);
