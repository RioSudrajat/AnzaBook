CREATE TABLE "affiliate_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(160) NOT NULL,
	"scope" varchar(24) DEFAULT 'nakama' NOT NULL,
	"book_id" uuid,
	"publisher_id" uuid,
	"target_community_id" uuid,
	"code" varchar(48) NOT NULL,
	"commission_bps" integer DEFAULT 1000 NOT NULL,
	"max_conversions" integer DEFAULT 100 NOT NULL,
	"claimed_conversions" integer DEFAULT 0 NOT NULL,
	"status" varchar(24) DEFAULT 'active' NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"created_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "affiliate_campaigns_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "payout_bank_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_type" varchar(32) NOT NULL,
	"owner_id" text NOT NULL,
	"owner_label" varchar(200),
	"bank_code" varchar(32) NOT NULL,
	"bank_name" varchar(120) NOT NULL,
	"account_number_encrypted" text NOT NULL,
	"account_number_last4" varchar(4) NOT NULL,
	"account_holder_name" varchar(160) NOT NULL,
	"verification_status" varchar(24) DEFAULT 'pending' NOT NULL,
	"rejection_reason" text,
	"verified_by_user_id" text,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payout_disbursements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wallet_account_id" uuid NOT NULL,
	"bank_account_id" uuid NOT NULL,
	"amount_idr" integer NOT NULL,
	"transfer_fee_idr" integer DEFAULT 0 NOT NULL,
	"status" varchar(24) DEFAULT 'pending' NOT NULL,
	"execution_mode" varchar(32) DEFAULT 'manual_ref' NOT NULL,
	"reference_number" varchar(120),
	"rejection_reason" text,
	"requested_by_user_id" text,
	"approved_by_user_id" text,
	"processed_by_user_id" text,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "platform_economic_configs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nakama_platform_fee_bps" integer DEFAULT 4500 NOT NULL,
	"single_purchase_platform_fee_bps" integer DEFAULT 1500 NOT NULL,
	"paid_event_platform_fee_bps" integer DEFAULT 500 NOT NULL,
	"default_phygital_code_fee_idr" integer DEFAULT 2500 NOT NULL,
	"escrow_clearance_days_book" integer DEFAULT 3 NOT NULL,
	"min_payout_amount_idr" integer DEFAULT 50000 NOT NULL,
	"maker_checker_threshold_idr" integer DEFAULT 5000000 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"updated_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "royalty_settlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"period_month" varchar(7) NOT NULL,
	"recipient_key" varchar(160) NOT NULL,
	"recipient_type" varchar(24) NOT NULL,
	"recipient_label" varchar(200) NOT NULL,
	"publisher_id" uuid,
	"author_user_id" text,
	"net_nakama_revenue_idr" integer NOT NULL,
	"nakama_platform_fee_bps_snapshot" integer NOT NULL,
	"creator_pool_idr" integer NOT NULL,
	"valid_minutes_recipient" integer NOT NULL,
	"valid_minutes_platform" integer NOT NULL,
	"nakama_share_idr" integer NOT NULL,
	"status" varchar(24) DEFAULT 'locked' NOT NULL,
	"locked_by_user_id" text,
	"locked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wallet_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_type" varchar(32) NOT NULL,
	"owner_id" text NOT NULL,
	"owner_label" varchar(200),
	"pending_escrow_idr" integer DEFAULT 0 NOT NULL,
	"available_balance_idr" integer DEFAULT 0 NOT NULL,
	"held_for_payout_idr" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wallet_ledger_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wallet_account_id" uuid NOT NULL,
	"bucket" varchar(32) NOT NULL,
	"entry_type" varchar(40) NOT NULL,
	"amount_idr" integer NOT NULL,
	"reference_type" varchar(40) NOT NULL,
	"reference_id" text NOT NULL,
	"note" text,
	"release_eligible_at" timestamp with time zone,
	"released_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "author_royalty_share_bps" integer;--> statement-breakpoint
ALTER TABLE "affiliate_campaigns" ADD CONSTRAINT "affiliate_campaigns_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affiliate_campaigns" ADD CONSTRAINT "affiliate_campaigns_publisher_id_publishers_id_fk" FOREIGN KEY ("publisher_id") REFERENCES "public"."publishers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affiliate_campaigns" ADD CONSTRAINT "affiliate_campaigns_target_community_id_community_calendars_id_fk" FOREIGN KEY ("target_community_id") REFERENCES "public"."community_calendars"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affiliate_campaigns" ADD CONSTRAINT "affiliate_campaigns_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_bank_accounts" ADD CONSTRAINT "payout_bank_accounts_verified_by_user_id_user_id_fk" FOREIGN KEY ("verified_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_disbursements" ADD CONSTRAINT "payout_disbursements_wallet_account_id_wallet_accounts_id_fk" FOREIGN KEY ("wallet_account_id") REFERENCES "public"."wallet_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_disbursements" ADD CONSTRAINT "payout_disbursements_bank_account_id_payout_bank_accounts_id_fk" FOREIGN KEY ("bank_account_id") REFERENCES "public"."payout_bank_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_disbursements" ADD CONSTRAINT "payout_disbursements_requested_by_user_id_user_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_disbursements" ADD CONSTRAINT "payout_disbursements_approved_by_user_id_user_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_disbursements" ADD CONSTRAINT "payout_disbursements_processed_by_user_id_user_id_fk" FOREIGN KEY ("processed_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_economic_configs" ADD CONSTRAINT "platform_economic_configs_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "royalty_settlements" ADD CONSTRAINT "royalty_settlements_publisher_id_publishers_id_fk" FOREIGN KEY ("publisher_id") REFERENCES "public"."publishers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "royalty_settlements" ADD CONSTRAINT "royalty_settlements_author_user_id_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "royalty_settlements" ADD CONSTRAINT "royalty_settlements_locked_by_user_id_user_id_fk" FOREIGN KEY ("locked_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_ledger_entries" ADD CONSTRAINT "wallet_ledger_entries_wallet_account_id_wallet_accounts_id_fk" FOREIGN KEY ("wallet_account_id") REFERENCES "public"."wallet_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "affiliate_campaigns_status_scope_idx" ON "affiliate_campaigns" USING btree ("status","scope");--> statement-breakpoint
CREATE INDEX "affiliate_campaigns_book_idx" ON "affiliate_campaigns" USING btree ("book_id");--> statement-breakpoint
CREATE INDEX "affiliate_campaigns_community_idx" ON "affiliate_campaigns" USING btree ("target_community_id");--> statement-breakpoint
CREATE INDEX "payout_bank_accounts_owner_idx" ON "payout_bank_accounts" USING btree ("owner_type","owner_id");--> statement-breakpoint
CREATE INDEX "payout_bank_accounts_status_idx" ON "payout_bank_accounts" USING btree ("verification_status");--> statement-breakpoint
CREATE INDEX "payout_disbursements_status_created_idx" ON "payout_disbursements" USING btree ("status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "payout_disbursements_wallet_idx" ON "payout_disbursements" USING btree ("wallet_account_id");--> statement-breakpoint
CREATE INDEX "platform_economic_configs_active_idx" ON "platform_economic_configs" USING btree ("is_active","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "royalty_settlements_period_recipient_unique" ON "royalty_settlements" USING btree ("period_month","recipient_key");--> statement-breakpoint
CREATE INDEX "royalty_settlements_period_idx" ON "royalty_settlements" USING btree ("period_month");--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_accounts_owner_unique" ON "wallet_accounts" USING btree ("owner_type","owner_id");--> statement-breakpoint
CREATE INDEX "wallet_accounts_owner_type_idx" ON "wallet_accounts" USING btree ("owner_type");--> statement-breakpoint
CREATE INDEX "wallet_ledger_entries_wallet_created_idx" ON "wallet_ledger_entries" USING btree ("wallet_account_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "wallet_ledger_entries_release_idx" ON "wallet_ledger_entries" USING btree ("bucket","release_eligible_at","released_at");--> statement-breakpoint
CREATE INDEX "wallet_ledger_entries_ref_idx" ON "wallet_ledger_entries" USING btree ("reference_type","reference_id");