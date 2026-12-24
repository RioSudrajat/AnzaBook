DROP INDEX "drm_watermark_sessions_session_book_unique";--> statement-breakpoint
ALTER TABLE "drm_watermark_sessions" ALTER COLUMN "book_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "drm_watermark_sessions" ADD COLUMN "article_id" uuid;--> statement-breakpoint
ALTER TABLE "drm_watermark_sessions" ADD CONSTRAINT "drm_watermark_sessions_article_id_creator_posts_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."creator_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "drm_watermark_sessions_session_article_unique" ON "drm_watermark_sessions" USING btree ("auth_session_id","article_id") WHERE "drm_watermark_sessions"."article_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "drm_watermark_sessions_article_idx" ON "drm_watermark_sessions" USING btree ("article_id");--> statement-breakpoint
CREATE UNIQUE INDEX "drm_watermark_sessions_session_book_unique" ON "drm_watermark_sessions" USING btree ("auth_session_id","book_id") WHERE "drm_watermark_sessions"."book_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "drm_watermark_sessions" ADD CONSTRAINT "drm_watermark_sessions_target_check" CHECK (num_nonnulls("drm_watermark_sessions"."book_id", "drm_watermark_sessions"."article_id") = 1);