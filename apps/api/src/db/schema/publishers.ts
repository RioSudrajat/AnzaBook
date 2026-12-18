import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import type {
  BookDistributionModel,
  ManuscriptSubmissionStatus,
  PublisherApprovedWriterStatus,
  PublisherMemberRole,
  PublisherRegistrationType,
  PublisherVerificationStatus,
} from "@starter/shared/types";
import type { MembershipOrderStatus } from "@starter/shared/validators/membership";
import { user } from "./user";
import { books } from "./anzabook";
import { communityCalendars } from "./events";

export const publishers = pgTable(
  "publishers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: varchar("slug", { length: 120 }).notNull().unique(),
    name: varchar("name", { length: 255 }).notNull(),
    countryCode: varchar("country_code", { length: 2 }).notNull().default("ID"),
    registrationType: varchar("registration_type", {
      length: 32,
    }).$type<PublisherRegistrationType>(),
    registrationNumber: varchar("registration_number", { length: 120 }),
    ikapiNumber: varchar("ikapi_number", { length: 80 }),
    description: text("description"),
    logoUrl: text("logo_url"),
    city: varchar("city", { length: 80 }),
    address: text("address"),
    contactEmail: varchar("contact_email", { length: 255 }),
    headerImageUrl: text("header_image_url"),
    socialLinks: jsonb("social_links").$type<{
      instagram?: string;
      twitter?: string;
      website?: string;
      whatsapp?: string;
    }>(),
    verificationStatus: varchar("verification_status", { length: 20 })
      .$type<PublisherVerificationStatus>()
      .notNull()
      .default("pending"),
    rejectionReason: text("rejection_reason"),
    verificationDocuments: jsonb("verification_documents").$type<
      Array<{ title: string; url: string; fileType?: string }>
    >(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    freeClaimCodeQuotaPerBook: integer("free_claim_code_quota_per_book")
      .notNull()
      .default(500),
    claimCodeFeeIdr: integer("claim_code_fee_idr").notNull().default(2000),
    topics: jsonb("topics").$type<string[]>().notNull().default([]),
    isAcceptingSubmissions: boolean("is_accepting_submissions")
      .notNull()
      .default(true),
    submissionGuidelines: text("submission_guidelines"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("publishers_status_idx").on(table.verificationStatus),
    index("publishers_status_created_idx").on(
      table.verificationStatus,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("publishers_country_reg_idx").on(
      table.countryCode,
      table.registrationType,
    ),
    index("publishers_name_trgm_idx").using(
      "gin",
      table.name.op("gin_trgm_ops"),
    ),
  ],
);

export const publisherMembers = pgTable(
  "publisher_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    publisherId: uuid("publisher_id")
      .notNull()
      .references(() => publishers.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 20 })
      .$type<PublisherMemberRole>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("publisher_members_pub_user_unique").on(
      table.publisherId,
      table.userId,
    ),
    index("publisher_members_user_idx").on(table.userId),
  ],
);

export const publisherFollowers = pgTable(
  "publisher_followers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    publisherId: uuid("publisher_id")
      .notNull()
      .references(() => publishers.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("publisher_followers_pub_user_unique").on(
      table.publisherId,
      table.userId,
    ),
    index("publisher_followers_user_idx").on(table.userId),
  ],
);

export const publisherApprovedWriters = pgTable(
  "publisher_approved_writers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    publisherId: uuid("publisher_id")
      .notNull()
      .references(() => publishers.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    invitedEmail: varchar("invited_email", { length: 255 }),
    status: varchar("status", { length: 20 })
      .$type<PublisherApprovedWriterStatus>()
      .notNull()
      .default("active"),
    canFastTrack: boolean("can_fast_track").notNull().default(true),
    invitedByUserId: text("invited_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("publisher_approved_writers_pub_idx").on(table.publisherId),
    index("publisher_approved_writers_user_idx").on(table.userId),
    index("publisher_approved_writers_email_idx").on(table.invitedEmail),
  ],
);

export const manuscriptSubmissions = pgTable(
  "manuscript_submissions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    authorUserId: text("author_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    publisherId: uuid("publisher_id").references(() => publishers.id, {
      onDelete: "set null",
    }),
    slug: varchar("slug", { length: 255 }),
    title: varchar("title", { length: 255 }).notNull(),
    coverUrl: text("cover_url"),
    coverColor: varchar("cover_color", { length: 32 })
      .notNull()
      .default("#13110F"),
    category: varchar("category", { length: 80 }),
    synopsis: text("synopsis").notNull(),
    sourceLanguage: varchar("source_language", { length: 10 })
      .$type<"id" | "en">()
      .notNull()
      .default("id"),
    targetAudience: varchar("target_audience", { length: 40 })
      .$type<"general" | "young_adult" | "mature_academic">()
      .notNull()
      .default("general"),
    authorNotes: text("author_notes"),
    isbn: varchar("isbn", { length: 32 }),
    estimatedPages: integer("estimated_pages"),
    editorialNotes: text("editorial_notes"),
    proposedDigitalPolicy: varchar("proposed_digital_policy", { length: 32 })
      .$type<BookDistributionModel>()
      .notNull(),
    proposedDigitalPriceIdr: integer("proposed_digital_price_idr"),
    printSimJson: jsonb("print_sim_json").$type<Record<
      string,
      unknown
    > | null>(),
    status: varchar("status", { length: 32 })
      .$type<ManuscriptSubmissionStatus>()
      .notNull()
      .default("pending_review"),
    rejectionReason: text("rejection_reason"),
    publishedBookId: uuid("published_book_id").references(() => books.id, {
      onDelete: "set null",
    }),
    isCatalogRevision: boolean("is_catalog_revision").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("manuscript_submissions_slug_unique")
      .on(table.slug)
      .where(sql`${table.slug} IS NOT NULL`),
    index("manuscript_submissions_author_idx").on(table.authorUserId),
    index("manuscript_submissions_publisher_idx").on(table.publisherId),
    index("manuscript_submissions_status_idx").on(table.status),
  ],
);

export const manuscriptChapters = pgTable(
  "manuscript_chapters",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    manuscriptId: uuid("manuscript_id")
      .notNull()
      .references(() => manuscriptSubmissions.id, { onDelete: "cascade" }),
    chapterNumber: integer("chapter_number").notNull(),
    titleId: varchar("title_id", { length: 255 }).notNull(),
    contentId: text("content_id").notNull(),
    contentEn: text("content_en"),
    blueprintContent: text("blueprint_content"),
    estimatedMinutes: integer("estimated_minutes").notNull().default(5),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("manuscript_chapters_manuscript_num_unique").on(
      table.manuscriptId,
      table.chapterNumber,
    ),
    index("manuscript_chapters_manuscript_idx").on(table.manuscriptId),
  ],
);

export const bookClaimBatches = pgTable(
  "book_claim_batches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    bookId: uuid("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "restrict" }),
    publisherId: uuid("publisher_id")
      .notNull()
      .references(() => publishers.id, { onDelete: "restrict" }),
    batchName: varchar("batch_name", { length: 160 }).notNull(),
    totalCodes: integer("total_codes").notNull(),
    unitFeeIdr: integer("unit_fee_idr").notNull().default(0),
    billingStatus: varchar("billing_status", { length: 20 })
      .$type<"free_tier" | "unbilled" | "paid">()
      .notNull()
      .default("free_tier"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("book_claim_batches_book_idx").on(table.bookId),
    index("book_claim_batches_publisher_idx").on(table.publisherId),
  ],
);

export const bookPurchases = pgTable(
  "book_purchases",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id"),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    bookId: uuid("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "restrict" }),
    priceIdr: integer("price_idr").notNull(),
    subtotalIdr: integer("subtotal_idr"),
    taxIdr: integer("tax_idr"),
    taxRateBps: integer("tax_rate_bps"),
    currency: text("currency").notNull().default("IDR"),
    platformFeeBpsSnapshot: integer("platform_fee_bps_snapshot"),
    publisherShareIdr: integer("publisher_share_idr").notNull(),
    authorShareIdr: integer("author_share_idr").notNull().default(0),
    affiliateCampaignId: uuid("affiliate_campaign_id"),
    affiliateCalendarId: uuid("affiliate_calendar_id").references(
      () => communityCalendars.id,
      { onDelete: "set null" },
    ),
    affiliateCommissionIdr: integer("affiliate_commission_idr")
      .notNull()
      .default(0),
    anzabookNetIdr: integer("anzabook_net_idr").notNull(),
    status: varchar("status", { length: 20 })
      .$type<MembershipOrderStatus>()
      .notNull()
      .default("pending"),
    paymentMethod: varchar("payment_method", { length: 50 })
      .notNull()
      .default("manual_or_midtrans"),
    checkoutUrl: text("checkout_url"),
    checkoutCreatedAt: timestamp("checkout_created_at", { withTimezone: true }),
    paidTransactionId: text("paid_transaction_id").unique(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    accessRevokedAt: timestamp("access_revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "book_purchases_bounds_check",
      sql`
      ${table.priceIdr} >= 0
      AND ${table.publisherShareIdr} >= 0
      AND ${table.authorShareIdr} >= 0
      AND ${table.affiliateCommissionIdr} >= 0
      AND ${table.anzabookNetIdr} >= 0
      AND (
        (${table.subtotalIdr} IS NULL AND ${table.taxIdr} IS NULL AND ${table.taxRateBps} IS NULL)
        OR (${table.subtotalIdr} IS NOT NULL AND ${table.taxIdr} IS NOT NULL AND ${table.taxRateBps} IS NOT NULL
          AND ${table.subtotalIdr} >= 0 AND ${table.taxIdr} >= 0 AND ${table.taxRateBps} BETWEEN 0 AND 10000
          AND ${table.subtotalIdr} + ${table.taxIdr} = ${table.priceIdr})
      )
      `,
    ),
    uniqueIndex("book_purchases_user_request_unique").on(
      table.userId,
      table.requestId,
    ),
    index("book_purchases_user_idx").on(table.userId),
    index("book_purchases_user_created_idx").on(
      table.userId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("book_purchases_book_idx").on(table.bookId),
    index("book_purchases_affiliate_cal_idx").on(table.affiliateCalendarId),
    index("book_purchases_affiliate_campaign_idx").on(
      table.affiliateCampaignId,
    ),
    index("book_purchases_created_idx").on(
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("book_purchases_status_created_idx").on(
      table.status,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("book_purchases_status_paid_idx").on(table.status, table.paidAt),
    index("book_purchases_paid_effective_at_idx")
      .on(sql`COALESCE(${table.paidAt}, ${table.createdAt})`)
      .where(sql`${table.status} = 'paid'`),
  ],
);

export const bookPaymentEvents = pgTable(
  "book_payment_events",
  {
    purchaseId: uuid("purchase_id")
      .notNull()
      .references(() => bookPurchases.id, { onDelete: "cascade" }),
    transactionId: text("transaction_id").notNull(),
    status: text("status").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.purchaseId, table.transactionId, table.status],
    }),
  ],
);

export const communityWalletLedgers = pgTable(
  "community_wallet_ledgers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    calendarId: uuid("calendar_id")
      .notNull()
      .references(() => communityCalendars.id, { onDelete: "restrict" }),
    entryType: varchar("entry_type", { length: 40 })
      .$type<
        | "affiliate_nakama"
        | "affiliate_book_purchase"
        | "paid_event_ticket"
        | "payout_withdrawal"
      >()
      .notNull(),
    amountIdr: integer("amount_idr").notNull(),
    sourceOrderId: text("source_order_id"),
    sourceEventId: text("source_event_id"),
    sourceBookPurchaseId: text("source_book_purchase_id"),
    description: text("description").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("community_wallet_ledgers_cal_idx").on(table.calendarId),
    index("community_wallet_ledgers_created_idx").on(table.createdAt.desc()),
  ],
);
