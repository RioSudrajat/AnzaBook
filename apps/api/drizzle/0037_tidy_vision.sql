CREATE TABLE "book_payment_events" (
	"purchase_id" uuid NOT NULL,
	"transaction_id" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "book_payment_events_purchase_id_transaction_id_status_pk" PRIMARY KEY("purchase_id","transaction_id","status")
);
--> statement-breakpoint
ALTER TABLE "book_claim_batches" DROP CONSTRAINT "book_claim_batches_book_id_books_id_fk";
--> statement-breakpoint
ALTER TABLE "book_claim_batches" DROP CONSTRAINT "book_claim_batches_publisher_id_publishers_id_fk";
--> statement-breakpoint
ALTER TABLE "book_purchases" DROP CONSTRAINT "book_purchases_book_id_books_id_fk";
--> statement-breakpoint
ALTER TABLE "community_wallet_ledgers" DROP CONSTRAINT "community_wallet_ledgers_calendar_id_community_calendars_id_fk";
--> statement-breakpoint
ALTER TABLE "wallet_ledger_entries" DROP CONSTRAINT "wallet_ledger_entries_wallet_account_id_wallet_accounts_id_fk";
--> statement-breakpoint
DROP INDEX "payout_bank_accounts_status_idx";--> statement-breakpoint
DROP INDEX "payout_disbursements_status_created_idx";--> statement-breakpoint
DROP INDEX "wallet_ledger_entries_wallet_created_idx";--> statement-breakpoint
DROP INDEX "wallet_ledger_entries_release_idx";--> statement-breakpoint
ALTER TABLE "membership_orders" ADD COLUMN "platform_fee_bps_snapshot" integer;--> statement-breakpoint
ALTER TABLE "membership_orders" ADD COLUMN "affiliate_campaign_id" uuid;--> statement-breakpoint
ALTER TABLE "membership_orders" ADD COLUMN "affiliate_commission_idr" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "book_purchases" ADD COLUMN "platform_fee_bps_snapshot" integer;--> statement-breakpoint
ALTER TABLE "book_purchases" ADD COLUMN "author_share_idr" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "book_purchases" ADD COLUMN "affiliate_campaign_id" uuid;--> statement-breakpoint
ALTER TABLE "book_purchases" ADD COLUMN "access_revoked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "affiliate_campaigns" ADD COLUMN "funded_by" varchar(16) DEFAULT 'platform' NOT NULL;--> statement-breakpoint
ALTER TABLE "payout_disbursements" ADD COLUMN "request_id" uuid;--> statement-breakpoint
ALTER TABLE "payout_disbursements" ADD COLUMN "requires_maker_checker" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "payout_disbursements" ADD COLUMN "gateway_transaction_id" varchar(160);--> statement-breakpoint
ALTER TABLE "payout_disbursements" ADD COLUMN "processing_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "wallet_ledger_entries" ADD COLUMN "idempotency_key" text;--> statement-breakpoint
ALTER TABLE "book_payment_events" ADD CONSTRAINT "book_payment_events_purchase_id_book_purchases_id_fk" FOREIGN KEY ("purchase_id") REFERENCES "public"."book_purchases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_orders" ADD CONSTRAINT "membership_orders_affiliate_campaign_id_affiliate_campaigns_id_fk" FOREIGN KEY ("affiliate_campaign_id") REFERENCES "public"."affiliate_campaigns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_claim_batches" ADD CONSTRAINT "book_claim_batches_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_claim_batches" ADD CONSTRAINT "book_claim_batches_publisher_id_publishers_id_fk" FOREIGN KEY ("publisher_id") REFERENCES "public"."publishers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_purchases" ADD CONSTRAINT "book_purchases_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_wallet_ledgers" ADD CONSTRAINT "community_wallet_ledgers_calendar_id_community_calendars_id_fk" FOREIGN KEY ("calendar_id") REFERENCES "public"."community_calendars"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_ledger_entries" ADD CONSTRAINT "wallet_ledger_entries_wallet_account_id_wallet_accounts_id_fk" FOREIGN KEY ("wallet_account_id") REFERENCES "public"."wallet_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "membership_orders_affiliate_campaign_idx" ON "membership_orders" USING btree ("affiliate_campaign_id");--> statement-breakpoint
CREATE INDEX "membership_orders_created_idx" ON "membership_orders" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "membership_orders_status_created_idx" ON "membership_orders" USING btree ("status","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "book_purchases_affiliate_campaign_idx" ON "book_purchases" USING btree ("affiliate_campaign_id");--> statement-breakpoint
CREATE INDEX "book_purchases_created_idx" ON "book_purchases" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "book_purchases_status_created_idx" ON "book_purchases" USING btree ("status","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "book_purchases_status_paid_idx" ON "book_purchases" USING btree ("status","paid_at");--> statement-breakpoint
CREATE INDEX "affiliate_campaigns_publisher_idx" ON "affiliate_campaigns" USING btree ("publisher_id");--> statement-breakpoint
CREATE INDEX "affiliate_campaigns_created_idx" ON "affiliate_campaigns" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "affiliate_campaigns_status_expires_idx" ON "affiliate_campaigns" USING btree ("status","expires_at");--> statement-breakpoint
CREATE INDEX "payout_bank_accounts_status_created_idx" ON "payout_bank_accounts" USING btree ("verification_status","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "payout_bank_accounts_created_idx" ON "payout_bank_accounts" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "payout_disbursements_created_idx" ON "payout_disbursements" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "payout_disbursements_bank_idx" ON "payout_disbursements" USING btree ("bank_account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payout_disbursements_ref_unique" ON "payout_disbursements" USING btree ("reference_number") WHERE "payout_disbursements"."reference_number" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "payout_disbursements_request_unique" ON "payout_disbursements" USING btree ("request_id") WHERE "payout_disbursements"."request_id" IS NOT NULL;--> statement-breakpoint
UPDATE "platform_economic_configs" SET "is_active" = false WHERE "is_active" = true AND "id" NOT IN (SELECT "id" FROM "platform_economic_configs" WHERE "is_active" = true ORDER BY "created_at" DESC, "id" DESC LIMIT 1);--> statement-breakpoint
UPDATE "affiliate_campaigns" SET "code" = upper("code") WHERE "code" <> upper("code");--> statement-breakpoint
CREATE UNIQUE INDEX "platform_economic_configs_single_active_unique" ON "platform_economic_configs" USING btree ("is_active") WHERE "platform_economic_configs"."is_active" = true;--> statement-breakpoint
CREATE INDEX "royalty_settlements_publisher_idx" ON "royalty_settlements" USING btree ("publisher_id");--> statement-breakpoint
CREATE INDEX "royalty_settlements_author_idx" ON "royalty_settlements" USING btree ("author_user_id");--> statement-breakpoint
CREATE INDEX "wallet_accounts_balance_updated_idx" ON "wallet_accounts" USING btree ("available_balance_idr" DESC NULLS LAST,"updated_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_ledger_entries_idempotency_unique" ON "wallet_ledger_entries" USING btree ("idempotency_key") WHERE "wallet_ledger_entries"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "payout_disbursements_status_created_idx" ON "payout_disbursements" USING btree ("status","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "wallet_ledger_entries_wallet_created_idx" ON "wallet_ledger_entries" USING btree ("wallet_account_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "wallet_ledger_entries_release_idx" ON "wallet_ledger_entries" USING btree ("release_eligible_at") WHERE "wallet_ledger_entries"."bucket" = 'pending_escrow' AND "wallet_ledger_entries"."released_at" IS NULL AND "wallet_ledger_entries"."amount_idr" > 0;--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_author_royalty_share_bps_check" CHECK ("books"."author_royalty_share_bps" IS NULL OR "books"."author_royalty_share_bps" BETWEEN 0 AND 10000);--> statement-breakpoint
ALTER TABLE "book_purchases" ADD CONSTRAINT "book_purchases_bounds_check" CHECK (
      "book_purchases"."price_idr" >= 0
      AND "book_purchases"."publisher_share_idr" >= 0
      AND "book_purchases"."author_share_idr" >= 0
      AND "book_purchases"."affiliate_commission_idr" >= 0
      AND "book_purchases"."anzabook_net_idr" >= 0
      AND (
        ("book_purchases"."subtotal_idr" IS NULL AND "book_purchases"."tax_idr" IS NULL AND "book_purchases"."tax_rate_bps" IS NULL)
        OR ("book_purchases"."subtotal_idr" IS NOT NULL AND "book_purchases"."tax_idr" IS NOT NULL AND "book_purchases"."tax_rate_bps" IS NOT NULL
          AND "book_purchases"."subtotal_idr" >= 0 AND "book_purchases"."tax_idr" >= 0 AND "book_purchases"."tax_rate_bps" BETWEEN 0 AND 10000
          AND "book_purchases"."subtotal_idr" + "book_purchases"."tax_idr" = "book_purchases"."price_idr")
      )
      );--> statement-breakpoint
ALTER TABLE "affiliate_campaigns" ADD CONSTRAINT "affiliate_campaigns_bounds_check" CHECK (
      "affiliate_campaigns"."commission_bps" BETWEEN 0 AND 10000
      AND "affiliate_campaigns"."max_conversions" > 0
      AND "affiliate_campaigns"."claimed_conversions" >= 0
      AND "affiliate_campaigns"."claimed_conversions" <= "affiliate_campaigns"."max_conversions"
      AND "affiliate_campaigns"."code" = upper("affiliate_campaigns"."code")
      );--> statement-breakpoint
ALTER TABLE "payout_disbursements" ADD CONSTRAINT "payout_disbursements_amount_check" CHECK ("payout_disbursements"."amount_idr" > 0 AND "payout_disbursements"."transfer_fee_idr" >= 0 AND "payout_disbursements"."transfer_fee_idr" < "payout_disbursements"."amount_idr");--> statement-breakpoint
ALTER TABLE "platform_economic_configs" ADD CONSTRAINT "platform_economic_configs_bounds_check" CHECK (
      "platform_economic_configs"."nakama_platform_fee_bps" BETWEEN 0 AND 10000
      AND "platform_economic_configs"."single_purchase_platform_fee_bps" BETWEEN 0 AND 10000
      AND "platform_economic_configs"."paid_event_platform_fee_bps" BETWEEN 0 AND 10000
      AND "platform_economic_configs"."default_phygital_code_fee_idr" >= 0
      AND "platform_economic_configs"."escrow_clearance_days_book" >= 0
      AND "platform_economic_configs"."min_payout_amount_idr" > 0
      AND "platform_economic_configs"."maker_checker_threshold_idr" >= "platform_economic_configs"."min_payout_amount_idr"
      );--> statement-breakpoint
ALTER TABLE "royalty_settlements" ADD CONSTRAINT "royalty_settlements_bounds_check" CHECK (
      "royalty_settlements"."net_nakama_revenue_idr" >= 0
      AND "royalty_settlements"."creator_pool_idr" >= 0
      AND "royalty_settlements"."valid_minutes_recipient" >= 0
      AND "royalty_settlements"."valid_minutes_platform" >= 0
      AND "royalty_settlements"."nakama_share_idr" >= 0
      AND "royalty_settlements"."nakama_platform_fee_bps_snapshot" BETWEEN 0 AND 10000
      );--> statement-breakpoint
ALTER TABLE "wallet_accounts" ADD CONSTRAINT "wallet_accounts_non_negative_check" CHECK ("wallet_accounts"."pending_escrow_idr" >= 0 AND "wallet_accounts"."available_balance_idr" >= 0 AND "wallet_accounts"."held_for_payout_idr" >= 0);--> statement-breakpoint
ALTER TABLE "book_purchases" ADD CONSTRAINT "book_purchases_affiliate_campaign_id_affiliate_campaigns_id_fk" FOREIGN KEY ("affiliate_campaign_id") REFERENCES "public"."affiliate_campaigns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
WITH legacy_community_totals AS (
  SELECT
    cwl."calendar_id",
    cc."name" AS "calendar_name",
    SUM(cwl."amount_idr")::int AS "net_balance_idr"
  FROM "community_wallet_ledgers" cwl
  JOIN "community_calendars" cc ON cc."id" = cwl."calendar_id"
  GROUP BY cwl."calendar_id", cc."name"
  HAVING SUM(cwl."amount_idr") > 0
),
upserted_wallets AS (
  INSERT INTO "wallet_accounts" ("owner_type", "owner_id", "owner_label", "pending_escrow_idr", "available_balance_idr", "held_for_payout_idr")
  SELECT
    'community_calendar',
    lct."calendar_id"::text,
    lct."calendar_name",
    0,
    0,
    0
  FROM legacy_community_totals lct
  ON CONFLICT ("owner_type", "owner_id") DO UPDATE
    SET "owner_label" = COALESCE("wallet_accounts"."owner_label", EXCLUDED."owner_label")
  RETURNING "id", "owner_id"
),
resolved_wallets AS (
  SELECT wa."id" AS "wallet_account_id", lct."calendar_id", lct."net_balance_idr"
  FROM legacy_community_totals lct
  JOIN "wallet_accounts" wa
    ON wa."owner_type" = 'community_calendar'
    AND wa."owner_id" = lct."calendar_id"::text
),
inserted_entries AS (
  INSERT INTO "wallet_ledger_entries" (
    "wallet_account_id",
    "bucket",
    "entry_type",
    "amount_idr",
    "reference_type",
    "reference_id",
    "idempotency_key",
    "note"
  )
  SELECT
    rw."wallet_account_id",
    'available_balance',
    'affiliate_commission',
    rw."net_balance_idr",
    'legacy_community_backfill',
    rw."calendar_id"::text,
    'legacy_cwl_backfill:' || rw."calendar_id"::text,
    'Migrasi saldo historis kas komunitas ke buku besar terpadu'
  FROM resolved_wallets rw
  ON CONFLICT ("idempotency_key") WHERE "idempotency_key" IS NOT NULL DO NOTHING
  RETURNING "wallet_account_id", "amount_idr"
)
UPDATE "wallet_accounts" wa
SET
  "available_balance_idr" = wa."available_balance_idr" + ie."amount_idr",
  "updated_at" = now()
FROM inserted_entries ie
WHERE wa."id" = ie."wallet_account_id";