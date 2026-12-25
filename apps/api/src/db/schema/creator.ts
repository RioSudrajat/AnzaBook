import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import type {
  AnalyticsEntityType,
  ArticleHighlightAnchorDto,
  CreatorPostAccessTier,
  CreatorPostStatus,
  CreatorPostType,
  FeedRuleAction,
  HighlightColor,
  QuotePostConfig,
} from "@starter/shared/types";
import type { FeedTopicIconKey } from "@starter/shared/feed-topics";
import { books } from "./anzabook";
import { readingSpots } from "./spots";
import { user } from "./user";

export const creatorPosts = pgTable(
  "creator_posts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    authorUserId: text("author_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    postType: varchar("post_type", { length: 20 })
      .$type<CreatorPostType>()
      .notNull()
      .default("note"),
    status: varchar("status", { length: 20 })
      .$type<CreatorPostStatus>()
      .notNull()
      .default("draft"),
    accessTier: varchar("access_tier", { length: 20 })
      .$type<CreatorPostAccessTier>()
      .notNull()
      .default("free"),
    title: varchar("title", { length: 240 }),
    excerpt: text("excerpt"),
    coverUrl: text("cover_url"),
    mediaUrls: jsonb("media_urls").$type<string[]>().notNull().default([]),
    bodyText: text("body_text").notNull().default(""),
    bodyJson: jsonb("body_json").$type<Record<string, unknown> | null>(),
    topicTag: varchar("topic_tag", { length: 64 }),
    quoteText: text("quote_text"),
    quotedBookId: uuid("quoted_book_id").references(() => books.id, {
      onDelete: "set null",
    }),
    spotId: uuid("spot_id").references(() => readingSpots.id, {
      onDelete: "set null",
    }),
    hasSpoiler: boolean("has_spoiler").notNull().default(false),
    wordCount: integer("word_count").notNull().default(0),
    version: integer("version").notNull().default(1),
    likeCount: integer("like_count").notNull().default(0),
    bookmarkCount: integer("bookmark_count").notNull().default(0),
    commentCount: integer("comment_count").notNull().default(0),
    repostCount: integer("repost_count").notNull().default(0),
    viewCount: integer("view_count").notNull().default(0),
    requestId: uuid("request_id"),
    moderatedAt: timestamp("moderated_at", { withTimezone: true }),
    moderatedByUserId: text("moderated_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      "creator_posts_non_negative_counts_check",
      sql`${table.likeCount} >= 0 AND ${table.commentCount} >= 0 AND ${table.repostCount} >= 0`,
    ),
    check(
      "creator_posts_bookmark_count_check",
      sql`${table.bookmarkCount} >= 0`,
    ),
    check("creator_posts_view_count_check", sql`${table.viewCount} >= 0`),
    check(
      "creator_posts_word_count_version_check",
      sql`${table.wordCount} >= 0 AND ${table.version} >= 1`,
    ),
    uniqueIndex("creator_posts_author_request_unique")
      .on(table.authorUserId, table.requestId)
      .where(sql`${table.requestId} IS NOT NULL`),
    index("creator_posts_author_status_idx").on(
      table.authorUserId,
      table.status,
    ),
    index("creator_posts_author_updated_idx").on(
      table.authorUserId,
      table.updatedAt.desc(),
    ),
    index("creator_posts_status_pub_created_idx").on(
      table.status,
      table.publishedAt.desc(),
      table.createdAt.desc(),
    ),
    index("creator_posts_topic_tag_lower_idx")
      .on(sql`lower(${table.topicTag})`)
      .where(sql`${table.topicTag} IS NOT NULL`),
    index("creator_posts_title_trgm_idx")
      .using("gin", table.title.op("gin_trgm_ops"))
      .where(sql`${table.title} IS NOT NULL`),
    index("creator_posts_public_fts_idx").using(
      "gin",
      sql`to_tsvector('simple', coalesce(${table.title}, '') || ' ' || coalesce(${table.excerpt}, '') || ' ' || coalesce(${table.topicTag}, '') || ' ' || coalesce(${table.quoteText}, ''))`,
    ),
    index("creator_posts_free_body_fts_idx")
      .using("gin", sql`to_tsvector('simple', coalesce(${table.bodyText}, ''))`)
      .where(
        sql`${table.status} = 'published' AND ${table.accessTier} = 'free' AND ${table.moderatedAt} IS NULL`,
      ),
    index("creator_posts_author_activity_idx")
      .on(
        table.authorUserId,
        sql`COALESCE(${table.publishedAt}, ${table.createdAt}) DESC`,
      )
      .where(
        sql`${table.status} = 'published' AND ${table.moderatedAt} IS NULL`,
      ),
  ],
);

export const creatorPostLikes = pgTable(
  "creator_post_likes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    targetType: varchar("target_type", { length: 16 })
      .notNull()
      .default("note"),
    postId: uuid("post_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("creator_post_likes_target_user_unique").on(
      table.targetType,
      table.postId,
      table.userId,
    ),
    index("creator_post_likes_post_idx").on(table.targetType, table.postId),
  ],
);

export const articleHighlights = pgTable(
  "article_highlights",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    postId: uuid("post_id")
      .notNull()
      .references(() => creatorPosts.id, { onDelete: "cascade" }),
    selectedText: text("selected_text").notNull(),
    color: varchar("color", { length: 32 })
      .$type<HighlightColor>()
      .notNull()
      .default("yellow"),
    note: text("note"),
    anchor: jsonb("anchor").$type<ArticleHighlightAnchorDto>(),
    postCaption: text("post_caption"),
    postConfig: jsonb("post_config").$type<QuotePostConfig>(),
    isPosted: boolean("is_posted").notNull().default(false),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "article_highlights_color_check",
      sql`${table.color} IN ('yellow', 'green', 'coral', 'blue')`,
    ),
    index("article_highlights_user_post_idx").on(table.userId, table.postId),
    index("article_highlights_post_idx").on(table.postId),
  ],
);

export const creatorPostBookmarks = pgTable(
  "creator_post_bookmarks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    postId: uuid("post_id")
      .notNull()
      .references(() => creatorPosts.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("creator_post_bookmarks_post_user_unique").on(
      table.postId,
      table.userId,
    ),
    index("creator_post_bookmarks_user_created_idx").on(
      table.userId,
      table.createdAt.desc(),
    ),
  ],
);

export const creatorPostReplies = pgTable(
  "creator_post_replies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    targetType: varchar("target_type", { length: 16 })
      .notNull()
      .default("note"),
    postId: uuid("post_id").notNull(),
    parentReplyId: uuid("parent_reply_id").references(
      (): AnyPgColumn => creatorPostReplies.id,
      { onDelete: "cascade" },
    ),
    authorUserId: text("author_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    bodyText: text("body_text").notNull(),
    likeCount: integer("like_count").notNull().default(0),
    requestId: uuid("request_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("creator_post_replies_author_request_unique")
      .on(table.authorUserId, table.requestId)
      .where(sql`${table.requestId} IS NOT NULL`),
    index("creator_post_replies_post_created_idx").on(
      table.targetType,
      table.postId,
      table.createdAt,
    ),
    index("creator_post_replies_parent_idx").on(table.parentReplyId),
  ],
);

export const creatorPostReplyLikes = pgTable(
  "creator_post_reply_likes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    replyId: uuid("reply_id")
      .notNull()
      .references(() => creatorPostReplies.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("creator_post_reply_likes_reply_user_unique").on(
      table.replyId,
      table.userId,
    ),
    index("creator_post_reply_likes_reply_idx").on(table.replyId),
  ],
);

export const userBlocks = pgTable(
  "user_blocks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    blockerUserId: text("blocker_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    blockedUserId: text("blocked_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "user_blocks_no_self_check",
      sql`${table.blockerUserId} <> ${table.blockedUserId}`,
    ),
    uniqueIndex("user_blocks_blocker_blocked_unique").on(
      table.blockerUserId,
      table.blockedUserId,
    ),
    index("user_blocks_blocked_idx").on(table.blockedUserId),
  ],
);

export const userMutes = pgTable(
  "user_mutes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    muterUserId: text("muter_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    mutedUserId: text("muted_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "user_mutes_no_self_check",
      sql`${table.muterUserId} <> ${table.mutedUserId}`,
    ),
    uniqueIndex("user_mutes_muter_muted_unique").on(
      table.muterUserId,
      table.mutedUserId,
    ),
    index("user_mutes_muted_idx").on(table.mutedUserId),
  ],
);

export const userReports = pgTable(
  "user_reports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reporterUserId: text("reporter_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    reportedUserId: text("reported_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    reason: varchar("reason", { length: 40 }).notNull(),
    details: text("details"),
    status: varchar("status", { length: 24 }).notNull().default("open"),
    resolvedByUserId: text("resolved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    resolutionNote: text("resolution_note"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "user_reports_no_self_check",
      sql`${table.reporterUserId} <> ${table.reportedUserId}`,
    ),
    check(
      "user_reports_status_check",
      sql`${table.status} IN ('open', 'resolved', 'dismissed')`,
    ),
    uniqueIndex("user_reports_open_reporter_reported_unique")
      .on(table.reporterUserId, table.reportedUserId)
      .where(sql`${table.status} = 'open'`),
    index("user_reports_status_created_idx").on(
      table.status,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("user_reports_reported_idx").on(table.reportedUserId),
  ],
);

export const creatorContentReports = pgTable(
  "creator_content_reports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reporterUserId: text("reporter_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    targetType: varchar("target_type", { length: 16 }).notNull(),
    targetId: uuid("target_id").notNull(),
    reason: varchar("reason", { length: 40 }).notNull(),
    details: text("details"),
    status: varchar("status", { length: 24 }).notNull().default("open"),
    resolvedByUserId: text("resolved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    resolutionNote: text("resolution_note"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "creator_content_reports_status_check",
      sql`${table.status} IN ('open', 'resolved', 'dismissed')`,
    ),
    uniqueIndex("creator_content_reports_reporter_target_unique").on(
      table.reporterUserId,
      table.targetType,
      table.targetId,
    ),
    index("creator_content_reports_status_idx").on(
      table.status,
      table.createdAt,
    ),
    index("creator_content_reports_status_created_id_idx").on(
      table.status,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("creator_content_reports_target_idx").on(
      table.targetType,
      table.targetId,
    ),
  ],
);

export const analyticsDailyRollups = pgTable(
  "analytics_daily_rollups",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    entityType: varchar("entity_type", { length: 24 })
      .$type<AnalyticsEntityType>()
      .notNull(),
    entityId: text("entity_id").notNull(),
    metricDate: varchar("metric_date", { length: 10 }).notNull(),
    viewsCount: integer("views_count").notNull().default(0),
    validReadMinutes: integer("valid_read_minutes").notNull().default(0),
    followersDelta: integer("followers_delta").notNull().default(0),
    rsvpCount: integer("rsvp_count").notNull().default(0),
    checkinCount: integer("checkin_count").notNull().default(0),
    revenueNetIdr: integer("revenue_net_idr").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("analytics_daily_rollups_entity_date_unique").on(
      table.entityType,
      table.entityId,
      table.metricDate,
    ),
    index("analytics_daily_rollups_entity_idx").on(
      table.entityType,
      table.entityId,
    ),
  ],
);

export const userPinnedTimelines = pgTable(
  "user_pinned_timelines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    topicSlug: varchar("topic_slug", { length: 64 }).notNull(),
    topicLabel: varchar("topic_label", { length: 64 }).notNull(),
    iconKey: varchar("icon_key", {
      length: 32,
    }).$type<FeedTopicIconKey | null>(),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("user_pinned_timelines_user_slug_unique").on(
      table.userId,
      table.topicSlug,
    ),
    index("user_pinned_timelines_user_pos_idx").on(
      table.userId,
      table.position,
      table.createdAt,
    ),
  ],
);

export const userFeedRules = pgTable(
  "user_feed_rules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    action: varchar("action", { length: 16 }).$type<FeedRuleAction>().notNull(),
    topicText: varchar("topic_text", { length: 80 }).notNull(),
    normalizedTerms: jsonb("normalized_terms")
      .$type<string[]>()
      .notNull()
      .default([]),
    durationDays: integer("duration_days"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "user_feed_rules_action_check",
      sql`${table.action} IN ('boost', 'mute')`,
    ),
    check(
      "user_feed_rules_duration_check",
      sql`${table.durationDays} IS NULL OR ${table.durationDays} IN (7, 30)`,
    ),
    index("user_feed_rules_user_expires_idx").on(table.userId, table.expiresAt),
  ],
);
