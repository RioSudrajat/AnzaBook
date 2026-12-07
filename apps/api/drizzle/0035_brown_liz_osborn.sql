CREATE TABLE "rate_limit" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rate_limit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "book_highlights" DROP CONSTRAINT "book_highlights_chapter_id_book_chapters_id_fk";
--> statement-breakpoint
ALTER TABLE "admin_audit_logs" DROP CONSTRAINT "admin_audit_logs_actor_user_id_user_id_fk";
--> statement-breakpoint
DROP INDEX "book_chapters_book_idx";--> statement-breakpoint
DROP INDEX "book_readers_book_idx";--> statement-breakpoint
DROP INDEX "reading_progress_user_idx";--> statement-breakpoint
DROP INDEX "user_shelves_user_idx";--> statement-breakpoint
DROP INDEX "user_follows_follower_idx";--> statement-breakpoint
DROP INDEX "creator_posts_status_published_idx";--> statement-breakpoint
DROP INDEX "user_blocks_blocker_idx";--> statement-breakpoint
DROP INDEX "admin_audit_logs_actor_idx";--> statement-breakpoint
DROP INDEX "admin_audit_logs_target_idx";--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ALTER COLUMN "actor_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "book_chapters" ADD COLUMN "word_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "author_applications" ADD COLUMN "avatar_url" text;--> statement-breakpoint
ALTER TABLE "author_applications" ADD COLUMN "location_city" varchar(80);--> statement-breakpoint
ALTER TABLE "author_applications" ADD COLUMN "social_links" jsonb;--> statement-breakpoint
ALTER TABLE "creator_post_replies" ADD COLUMN "request_id" uuid;--> statement-breakpoint
ALTER TABLE "creator_posts" ADD COLUMN "request_id" uuid;--> statement-breakpoint
ALTER TABLE "creator_posts" ADD COLUMN "moderated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "creator_posts" ADD COLUMN "moderated_by_user_id" text;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD COLUMN "actor_name" text;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD COLUMN "actor_email" text;--> statement-breakpoint
ALTER TABLE "book_highlights" ADD CONSTRAINT "book_highlights_chapter_id_book_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."book_chapters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_post_replies" ADD CONSTRAINT "creator_post_replies_parent_reply_id_creator_post_replies_id_fk" FOREIGN KEY ("parent_reply_id") REFERENCES "public"."creator_post_replies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_posts" ADD CONSTRAINT "creator_posts_moderated_by_user_id_user_id_fk" FOREIGN KEY ("moderated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_created_idx" ON "user" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "user_staff_role_idx" ON "user" USING btree ("id") WHERE "user"."role" IS NOT NULL AND "user"."role" <> 'user';--> statement-breakpoint
CREATE INDEX "reading_sessions_royalty_created_idx" ON "reading_sessions" USING btree ("created_at") WHERE "reading_sessions"."is_valid_for_royalty" = true;--> statement-breakpoint
CREATE INDEX "membership_orders_status_paid_idx" ON "membership_orders" USING btree ("status","paid_at");--> statement-breakpoint
CREATE INDEX "memberships_active_expires_idx" ON "memberships" USING btree ("expires_at") WHERE "memberships"."canceled_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "manuscript_submissions_slug_unique" ON "manuscript_submissions" USING btree ("slug") WHERE "manuscript_submissions"."slug" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "author_applications_user_pending_unique" ON "author_applications" USING btree ("user_id") WHERE "author_applications"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "reading_spot_reports_status_created_idx" ON "reading_spot_reports" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "creator_content_reports_reporter_target_unique" ON "creator_content_reports" USING btree ("reporter_user_id","target_type","target_id");--> statement-breakpoint
CREATE UNIQUE INDEX "creator_post_replies_author_request_unique" ON "creator_post_replies" USING btree ("author_user_id","request_id") WHERE "creator_post_replies"."request_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "creator_posts_author_request_unique" ON "creator_posts" USING btree ("author_user_id","request_id") WHERE "creator_posts"."request_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "creator_posts_author_updated_idx" ON "creator_posts" USING btree ("author_user_id","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "creator_posts_status_pub_created_idx" ON "creator_posts" USING btree ("status","published_at" DESC NULLS LAST,"created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "user_blocks_blocked_idx" ON "user_blocks" USING btree ("blocked_user_id");--> statement-breakpoint
CREATE INDEX "admin_audit_logs_actor_created_idx" ON "admin_audit_logs" USING btree ("actor_user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "admin_audit_logs_target_created_idx" ON "admin_audit_logs" USING btree ("target_type","target_id","created_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "creator_posts" ADD CONSTRAINT "creator_posts_non_negative_counts_check" CHECK ("creator_posts"."like_count" >= 0 AND "creator_posts"."comment_count" >= 0 AND "creator_posts"."repost_count" >= 0);--> statement-breakpoint
ALTER TABLE "user_blocks" ADD CONSTRAINT "user_blocks_no_self_check" CHECK ("user_blocks"."blocker_user_id" <> "user_blocks"."blocked_user_id");