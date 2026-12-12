DROP INDEX "community_calendars_slug_idx";--> statement-breakpoint
DROP INDEX "publishers_slug_idx";--> statement-breakpoint
CREATE INDEX "books_digital_policy_idx" ON "books" USING btree ("digital_policy");--> statement-breakpoint
CREATE INDEX "books_admin_catalog_order_idx" ON "books" USING btree ("is_weekly_bulletin" DESC NULLS LAST,"created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "books_read_count_idx" ON "books" USING btree ("read_count" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "books_rating_avg_idx" ON "books" USING btree ("rating_avg" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "books_orphan_idx" ON "books" USING btree ("created_at" DESC NULLS LAST) WHERE "books"."publisher_id" IS NULL OR "books"."author_user_id" IS NULL;--> statement-breakpoint
CREATE INDEX "community_calendars_status_created_idx" ON "community_calendars" USING btree ("verification_status","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "community_calendars_type_idx" ON "community_calendars" USING btree ("type");--> statement-breakpoint
CREATE INDEX "publishers_status_created_idx" ON "publishers" USING btree ("verification_status","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "publishers_country_reg_idx" ON "publishers" USING btree ("country_code","registration_type");--> statement-breakpoint
CREATE INDEX "author_applications_status_created_idx" ON "author_applications" USING btree ("status","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "author_applications_claimed_book_idx" ON "author_applications" USING btree ("claimed_book_id");--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_digital_price_non_negative_check" CHECK ("books"."digital_price_idr" IS NULL OR "books"."digital_price_idr" >= 0);--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_single_purchase_price_check" CHECK ("books"."digital_policy" <> 'single_purchase' OR ("books"."digital_price_idr" IS NOT NULL AND "books"."digital_price_idr" > 0));