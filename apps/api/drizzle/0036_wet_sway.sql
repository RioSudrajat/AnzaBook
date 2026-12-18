CREATE TABLE "membership_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"request_id" uuid,
	"actor_user_id" text,
	"days" integer NOT NULL,
	"reason" text NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by_user_id" text,
	"revoke_reason" text,
	CONSTRAINT "membership_adjustments_days_positive_check" CHECK ("membership_adjustments"."days" > 0)
);
--> statement-breakpoint
ALTER TABLE "community_calendars" DROP CONSTRAINT "community_calendars_created_by_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "book_purchases" DROP CONSTRAINT "book_purchases_user_id_user_id_fk";
--> statement-breakpoint
DROP INDEX "user_created_idx";--> statement-breakpoint
ALTER TABLE "community_calendars" ALTER COLUMN "created_by_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "book_purchases" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "membership_adjustments" ADD CONSTRAINT "membership_adjustments_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_adjustments" ADD CONSTRAINT "membership_adjustments_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_adjustments" ADD CONSTRAINT "membership_adjustments_revoked_by_user_id_user_id_fk" FOREIGN KEY ("revoked_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "membership_adjustments_user_request_unique" ON "membership_adjustments" USING btree ("user_id","request_id") WHERE "membership_adjustments"."request_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "membership_adjustments_user_active_idx" ON "membership_adjustments" USING btree ("user_id","granted_at") WHERE "membership_adjustments"."revoked_at" IS NULL;--> statement-breakpoint
ALTER TABLE "community_calendars" ADD CONSTRAINT "community_calendars_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_purchases" ADD CONSTRAINT "book_purchases_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_name_lower_idx" ON "user" USING btree (lower("name"),"id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_email_lower_unique" ON "user" USING btree (lower("email"));--> statement-breakpoint
CREATE UNIQUE INDEX "user_username_lower_unique" ON "user" USING btree (lower("username")) WHERE "user"."username" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "user_verified_author_created_idx" ON "user" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "user"."author_status" = 'verified';--> statement-breakpoint
CREATE INDEX "user_banned_created_idx" ON "user" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "user"."banned" = true;--> statement-breakpoint
CREATE INDEX "user_unverified_created_idx" ON "user" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "user"."email_verified" = false;--> statement-breakpoint
CREATE INDEX "session_user_expires_created_idx" ON "session" USING btree ("user_id","expires_at" DESC NULLS LAST,"created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "membership_orders_beneficiary_created_idx" ON "membership_orders" USING btree ("beneficiary_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "book_purchases_user_created_idx" ON "book_purchases" USING btree ("user_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "user_created_idx" ON "user" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_search_trgm_idx" ON "user" USING gin (("name" || ' ' || "email" || ' ' || COALESCE("username", '')) gin_trgm_ops);