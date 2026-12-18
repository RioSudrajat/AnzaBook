import { sql } from "drizzle-orm";
import {
  boolean,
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
import { books } from "./anzabook";
import { communityCalendars } from "./events";
import { publishers } from "./publishers";
import { user } from "./user";

export type AffiliateCampaignScope = "book" | "nakama";
export type AffiliateCampaignFundedBy = "studio" | "platform";
export type AffiliateCampaignStatus =
  "active" | "paused" | "exhausted" | "expired";

export type WalletOwnerType =
  "platform" | "nakama_pool" | "publisher" | "author" | "community_calendar";

export type WalletBucket =
  "pending_escrow" | "available_balance" | "held_for_payout";

export type WalletEntryType =
  | "sale_credit"
  | "platform_fee"
  | "affiliate_commission"
  | "nakama_settlement"
  | "escrow_release"
  | "refund_reversal"
  | "payout_hold"
  | "payout_settled"
  | "payout_rejected";

export type PayoutBankVerificationStatus = "pending" | "verified" | "rejected";

export type PayoutDisbursementStatus =
  "pending" | "approved" | "processing" | "completed" | "rejected";

export type PayoutExecutionMode =
  "manual_ref" | "midtrans_iris" | "xendit_disbursement";

export type RoyaltySettlementStatus = "draft" | "locked" | "paid";

export const platformEconomicConfigs = pgTable(
  "platform_economic_configs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    nakamaPlatformFeeBps: integer("nakama_platform_fee_bps")
      .notNull()
      .default(4500),
    singlePurchasePlatformFeeBps: integer("single_purchase_platform_fee_bps")
      .notNull()
      .default(1500),
    paidEventPlatformFeeBps: integer("paid_event_platform_fee_bps")
      .notNull()
      .default(500),
    defaultPhygitalCodeFeeIdr: integer("default_phygital_code_fee_idr")
      .notNull()
      .default(2500),
    escrowClearanceDaysBook: integer("escrow_clearance_days_book")
      .notNull()
      .default(3),
    minPayoutAmountIdr: integer("min_payout_amount_idr")
      .notNull()
      .default(50000),
    makerCheckerThresholdIdr: integer("maker_checker_threshold_idr")
      .notNull()
      .default(5000000),
    isActive: boolean("is_active").notNull().default(true),
    updatedByUserId: text("updated_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "platform_economic_configs_bounds_check",
      sql`
      ${table.nakamaPlatformFeeBps} BETWEEN 0 AND 10000
      AND ${table.singlePurchasePlatformFeeBps} BETWEEN 0 AND 10000
      AND ${table.paidEventPlatformFeeBps} BETWEEN 0 AND 10000
      AND ${table.defaultPhygitalCodeFeeIdr} >= 0
      AND ${table.escrowClearanceDaysBook} >= 0
      AND ${table.minPayoutAmountIdr} > 0
      AND ${table.makerCheckerThresholdIdr} >= ${table.minPayoutAmountIdr}
      `,
    ),
    index("platform_economic_configs_active_idx").on(
      table.isActive,
      table.createdAt.desc(),
    ),
    uniqueIndex("platform_economic_configs_single_active_unique")
      .on(table.isActive)
      .where(sql`${table.isActive} = true`),
  ],
);

export const affiliateCampaigns = pgTable(
  "affiliate_campaigns",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 160 }).notNull(),
    scope: varchar("scope", { length: 24 })
      .$type<AffiliateCampaignScope>()
      .notNull()
      .default("nakama"),
    fundedBy: varchar("funded_by", { length: 16 })
      .$type<AffiliateCampaignFundedBy>()
      .notNull()
      .default("platform"),
    bookId: uuid("book_id").references(() => books.id, {
      onDelete: "set null",
    }),
    publisherId: uuid("publisher_id").references(() => publishers.id, {
      onDelete: "set null",
    }),
    targetCommunityId: uuid("target_community_id").references(
      () => communityCalendars.id,
      { onDelete: "set null" },
    ),
    code: varchar("code", { length: 48 }).notNull().unique(),
    commissionBps: integer("commission_bps").notNull().default(1000),
    maxConversions: integer("max_conversions").notNull().default(100),
    claimedConversions: integer("claimed_conversions").notNull().default(0),
    status: varchar("status", { length: 24 })
      .$type<AffiliateCampaignStatus>()
      .notNull()
      .default("active"),
    startsAt: timestamp("starts_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "affiliate_campaigns_bounds_check",
      sql`
      ${table.commissionBps} BETWEEN 0 AND 10000
      AND ${table.maxConversions} > 0
      AND ${table.claimedConversions} >= 0
      AND ${table.claimedConversions} <= ${table.maxConversions}
      AND ${table.code} = upper(${table.code})
      `,
    ),
    index("affiliate_campaigns_status_scope_idx").on(table.status, table.scope),
    index("affiliate_campaigns_book_idx").on(table.bookId),
    index("affiliate_campaigns_publisher_idx").on(table.publisherId),
    index("affiliate_campaigns_community_idx").on(table.targetCommunityId),
    index("affiliate_campaigns_created_idx").on(
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("affiliate_campaigns_status_expires_idx").on(
      table.status,
      table.expiresAt,
    ),
  ],
);

export const walletAccounts = pgTable(
  "wallet_accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerType: varchar("owner_type", { length: 32 })
      .$type<WalletOwnerType>()
      .notNull(),
    ownerId: text("owner_id").notNull(),
    ownerLabel: varchar("owner_label", { length: 200 }),
    pendingEscrowIdr: integer("pending_escrow_idr").notNull().default(0),
    availableBalanceIdr: integer("available_balance_idr").notNull().default(0),
    heldForPayoutIdr: integer("held_for_payout_idr").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      "wallet_accounts_non_negative_check",
      sql`${table.pendingEscrowIdr} >= 0 AND ${table.availableBalanceIdr} >= 0 AND ${table.heldForPayoutIdr} >= 0`,
    ),
    uniqueIndex("wallet_accounts_owner_unique").on(
      table.ownerType,
      table.ownerId,
    ),
    index("wallet_accounts_owner_type_idx").on(table.ownerType),
    index("wallet_accounts_balance_updated_idx").on(
      table.availableBalanceIdr.desc(),
      table.updatedAt.desc(),
      table.id.desc(),
    ),
  ],
);

export const walletLedgerEntries = pgTable(
  "wallet_ledger_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    walletAccountId: uuid("wallet_account_id")
      .notNull()
      .references(() => walletAccounts.id, { onDelete: "restrict" }),
    bucket: varchar("bucket", { length: 32 }).$type<WalletBucket>().notNull(),
    entryType: varchar("entry_type", { length: 40 })
      .$type<WalletEntryType>()
      .notNull(),
    amountIdr: integer("amount_idr").notNull(),
    referenceType: varchar("reference_type", { length: 40 }).notNull(),
    referenceId: text("reference_id").notNull(),
    idempotencyKey: text("idempotency_key"),
    note: text("note"),
    releaseEligibleAt: timestamp("release_eligible_at", { withTimezone: true }),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("wallet_ledger_entries_wallet_created_idx").on(
      table.walletAccountId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("wallet_ledger_entries_release_idx")
      .on(table.releaseEligibleAt)
      .where(
        sql`${table.bucket} = 'pending_escrow' AND ${table.releasedAt} IS NULL AND ${table.amountIdr} > 0`,
      ),
    index("wallet_ledger_entries_ref_idx").on(
      table.referenceType,
      table.referenceId,
    ),
    uniqueIndex("wallet_ledger_entries_idempotency_unique")
      .on(table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
  ],
);

export const payoutBankAccounts = pgTable(
  "payout_bank_accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerType: varchar("owner_type", { length: 32 })
      .$type<"publisher" | "author" | "community_calendar">()
      .notNull(),
    ownerId: text("owner_id").notNull(),
    ownerLabel: varchar("owner_label", { length: 200 }),
    bankCode: varchar("bank_code", { length: 32 }).notNull(),
    bankName: varchar("bank_name", { length: 120 }).notNull(),
    accountNumberEncrypted: text("account_number_encrypted").notNull(),
    accountNumberLast4: varchar("account_number_last4", {
      length: 4,
    }).notNull(),
    accountHolderName: varchar("account_holder_name", {
      length: 160,
    }).notNull(),
    verificationStatus: varchar("verification_status", { length: 24 })
      .$type<PayoutBankVerificationStatus>()
      .notNull()
      .default("pending"),
    rejectionReason: text("rejection_reason"),
    verifiedByUserId: text("verified_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("payout_bank_accounts_owner_idx").on(table.ownerType, table.ownerId),
    index("payout_bank_accounts_status_created_idx").on(
      table.verificationStatus,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("payout_bank_accounts_created_idx").on(
      table.createdAt.desc(),
      table.id.desc(),
    ),
  ],
);

export const payoutDisbursements = pgTable(
  "payout_disbursements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id"),
    walletAccountId: uuid("wallet_account_id")
      .notNull()
      .references(() => walletAccounts.id, { onDelete: "restrict" }),
    bankAccountId: uuid("bank_account_id")
      .notNull()
      .references(() => payoutBankAccounts.id, { onDelete: "restrict" }),
    amountIdr: integer("amount_idr").notNull(),
    transferFeeIdr: integer("transfer_fee_idr").notNull().default(0),
    requiresMakerChecker: boolean("requires_maker_checker")
      .notNull()
      .default(false),
    status: varchar("status", { length: 24 })
      .$type<PayoutDisbursementStatus>()
      .notNull()
      .default("pending"),
    executionMode: varchar("execution_mode", { length: 32 })
      .$type<PayoutExecutionMode>()
      .notNull()
      .default("manual_ref"),
    referenceNumber: varchar("reference_number", { length: 120 }),
    gatewayTransactionId: varchar("gateway_transaction_id", { length: 160 }),
    rejectionReason: text("rejection_reason"),
    requestedByUserId: text("requested_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    approvedByUserId: text("approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    processedByUserId: text("processed_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    processingStartedAt: timestamp("processing_started_at", {
      withTimezone: true,
    }),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "payout_disbursements_amount_check",
      sql`${table.amountIdr} > 0 AND ${table.transferFeeIdr} >= 0 AND ${table.transferFeeIdr} < ${table.amountIdr}`,
    ),
    index("payout_disbursements_status_created_idx").on(
      table.status,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("payout_disbursements_created_idx").on(
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("payout_disbursements_wallet_idx").on(table.walletAccountId),
    index("payout_disbursements_bank_idx").on(table.bankAccountId),
    uniqueIndex("payout_disbursements_ref_unique")
      .on(table.referenceNumber)
      .where(sql`${table.referenceNumber} IS NOT NULL`),
    uniqueIndex("payout_disbursements_request_unique")
      .on(table.requestId)
      .where(sql`${table.requestId} IS NOT NULL`),
  ],
);

export const royaltySettlements = pgTable(
  "royalty_settlements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    periodMonth: varchar("period_month", { length: 7 }).notNull(),
    recipientKey: varchar("recipient_key", { length: 160 }).notNull(),
    recipientType: varchar("recipient_type", { length: 24 })
      .$type<"publisher" | "author">()
      .notNull(),
    recipientLabel: varchar("recipient_label", { length: 200 }).notNull(),
    publisherId: uuid("publisher_id").references(() => publishers.id, {
      onDelete: "set null",
    }),
    authorUserId: text("author_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    netNakamaRevenueIdr: integer("net_nakama_revenue_idr").notNull(),
    nakamaPlatformFeeBpsSnapshot: integer(
      "nakama_platform_fee_bps_snapshot",
    ).notNull(),
    creatorPoolIdr: integer("creator_pool_idr").notNull(),
    validMinutesRecipient: integer("valid_minutes_recipient").notNull(),
    validMinutesPlatform: integer("valid_minutes_platform").notNull(),
    nakamaShareIdr: integer("nakama_share_idr").notNull(),
    status: varchar("status", { length: 24 })
      .$type<RoyaltySettlementStatus>()
      .notNull()
      .default("locked"),
    lockedByUserId: text("locked_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "royalty_settlements_bounds_check",
      sql`
      ${table.netNakamaRevenueIdr} >= 0
      AND ${table.creatorPoolIdr} >= 0
      AND ${table.validMinutesRecipient} >= 0
      AND ${table.validMinutesPlatform} >= 0
      AND ${table.nakamaShareIdr} >= 0
      AND ${table.nakamaPlatformFeeBpsSnapshot} BETWEEN 0 AND 10000
      `,
    ),
    uniqueIndex("royalty_settlements_period_recipient_unique").on(
      table.periodMonth,
      table.recipientKey,
    ),
    index("royalty_settlements_period_idx").on(table.periodMonth),
    index("royalty_settlements_publisher_idx").on(table.publisherId),
    index("royalty_settlements_author_idx").on(table.authorUserId),
  ],
);
