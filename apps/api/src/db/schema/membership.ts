import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type {
  MembershipOrderStatus,
  MembershipPlanId,
} from "@starter/shared/validators/membership";
import { user } from "./user";
import { communityCalendars, communityEvents } from "./events";
import { affiliateCampaigns } from "./finance";

export const membershipOrders = pgTable(
  "membership_orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id").notNull(),
    buyerId: text("buyer_id").references(() => user.id, {
      onDelete: "set null",
    }),
    beneficiaryId: text("beneficiary_id").references(() => user.id, {
      onDelete: "set null",
    }),
    recipientUsername: text("recipient_username"),
    bookSlug: text("book_slug"),
    planId: text("plan_id").$type<MembershipPlanId>().notNull(),
    months: integer("months").notNull(),
    priceIdr: integer("price_idr").notNull(),
    subtotalIdr: integer("subtotal_idr"),
    taxIdr: integer("tax_idr"),
    taxRateBps: integer("tax_rate_bps"),
    currency: text("currency").notNull().default("IDR"),
    status: text("status")
      .$type<MembershipOrderStatus>()
      .notNull()
      .default("pending"),
    checkoutUrl: text("checkout_url"),
    checkoutCreatedAt: timestamp("checkout_created_at", { withTimezone: true }),
    paidTransactionId: text("paid_transaction_id").unique(),
    platformFeeBpsSnapshot: integer("platform_fee_bps_snapshot"),
    affiliateCampaignId: uuid("affiliate_campaign_id").references(
      () => affiliateCampaigns.id,
      { onDelete: "set null" },
    ),
    affiliateCommissionIdr: integer("affiliate_commission_idr")
      .notNull()
      .default(0),
    affiliateCalendarId: uuid("affiliate_calendar_id").references(
      () => communityCalendars.id,
      { onDelete: "set null" },
    ),
    affiliateEventId: uuid("affiliate_event_id").references(
      () => communityEvents.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    accessRevokedAt: timestamp("access_revoked_at", { withTimezone: true }),
  },
  (table) => [
    check(
      "membership_orders_tax_breakdown_check",
      sql`
      (${table.subtotalIdr} IS NULL AND ${table.taxIdr} IS NULL AND ${table.taxRateBps} IS NULL)
      OR (${table.subtotalIdr} IS NOT NULL AND ${table.taxIdr} IS NOT NULL AND ${table.taxRateBps} IS NOT NULL
        AND ${table.subtotalIdr} >= 0 AND ${table.taxIdr} >= 0 AND ${table.taxRateBps} BETWEEN 0 AND 10000
        AND ${table.subtotalIdr} + ${table.taxIdr} = ${table.priceIdr})
    `,
    ),
    uniqueIndex("membership_orders_buyer_request_unique").on(
      table.buyerId,
      table.requestId,
    ),
    index("membership_orders_buyer_created_idx").on(
      table.buyerId,
      table.createdAt,
    ),
    index("membership_orders_beneficiary_paid_idx").on(
      table.beneficiaryId,
      table.paidAt,
    ),
    index("membership_orders_beneficiary_created_idx").on(
      table.beneficiaryId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("membership_orders_affiliate_cal_idx").on(table.affiliateCalendarId),
    index("membership_orders_affiliate_event_idx").on(table.affiliateEventId),
    index("membership_orders_affiliate_campaign_idx").on(
      table.affiliateCampaignId,
    ),
    index("membership_orders_status_paid_idx").on(table.status, table.paidAt),
    index("membership_orders_created_idx").on(
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("membership_orders_status_created_idx").on(
      table.status,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("membership_orders_paid_effective_at_idx")
      .on(sql`COALESCE(${table.paidAt}, ${table.createdAt})`)
      .where(sql`${table.status} = 'paid'`),
  ],
);

export const memberships = pgTable(
  "memberships",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    canceledAt: timestamp("canceled_at", { withTimezone: true }),
  },
  (table) => [
    index("memberships_active_expires_idx")
      .on(table.expiresAt)
      .where(sql`${table.canceledAt} IS NULL`),
  ],
);

export const membershipAdjustments = pgTable(
  "membership_adjustments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    requestId: uuid("request_id"),
    actorUserId: text("actor_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    days: integer("days").notNull(),
    reason: text("reason").notNull(),
    grantedAt: timestamp("granted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedByUserId: text("revoked_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    revokeReason: text("revoke_reason"),
  },
  (table) => [
    check("membership_adjustments_days_positive_check", sql`${table.days} > 0`),
    uniqueIndex("membership_adjustments_user_request_unique")
      .on(table.userId, table.requestId)
      .where(sql`${table.requestId} IS NOT NULL`),
    index("membership_adjustments_user_active_idx")
      .on(table.userId, table.grantedAt)
      .where(sql`${table.revokedAt} IS NULL`),
  ],
);

export const membershipPaymentEvents = pgTable(
  "membership_payment_events",
  {
    orderId: uuid("order_id")
      .notNull()
      .references(() => membershipOrders.id, { onDelete: "cascade" }),
    transactionId: text("transaction_id").notNull(),
    status: text("status").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.orderId, table.transactionId, table.status] }),
  ],
);

export const membershipReminders = pgTable(
  "membership_reminders",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    kind: text("kind").$type<"expiring" | "expired">().notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    canceledAt: timestamp("canceled_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.expiresAt, table.kind] }),
    index("membership_reminders_due_idx").on(table.dueAt),
  ],
);
