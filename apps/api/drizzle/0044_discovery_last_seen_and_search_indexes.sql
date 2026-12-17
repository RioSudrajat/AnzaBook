ALTER TABLE "community_calendar_followers" ADD COLUMN "last_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "publisher_followers" ADD COLUMN "last_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_follows" ADD COLUMN "last_seen_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "user_name_trgm_idx" ON "user" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "user_username_trgm_idx" ON "user" USING gin ("username" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "book_highlights_user_activity_idx" ON "book_highlights" USING btree ("user_id",COALESCE("posted_at", "created_at") DESC) WHERE "book_highlights"."is_posted" = true AND "book_highlights"."moderated_at" IS NULL;--> statement-breakpoint
CREATE INDEX "books_title_trgm_idx" ON "books" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "books_author_trgm_idx" ON "books" USING gin ("author" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "books_categories_gin_idx" ON "books" USING gin ("categories" jsonb_path_ops);--> statement-breakpoint
CREATE INDEX "books_languages_gin_idx" ON "books" USING gin ("available_languages" jsonb_path_ops);--> statement-breakpoint
CREATE INDEX "reading_sessions_user_activity_idx" ON "reading_sessions" USING btree ("user_id",COALESCE("posted_at", "created_at") DESC) WHERE "reading_sessions"."is_posted" = true AND "reading_sessions"."moderated_at" IS NULL;--> statement-breakpoint
CREATE INDEX "community_calendars_name_trgm_idx" ON "community_calendars" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "community_events_cal_public_created_idx" ON "community_events" USING btree ("calendar_id","created_at" DESC NULLS LAST) WHERE "community_events"."status" = 'published' AND "community_events"."visibility" = 'public';--> statement-breakpoint
CREATE INDEX "publishers_name_trgm_idx" ON "publishers" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "creator_posts_topic_tag_lower_idx" ON "creator_posts" USING btree (lower("topic_tag")) WHERE "creator_posts"."topic_tag" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "creator_posts_title_trgm_idx" ON "creator_posts" USING gin ("title" gin_trgm_ops) WHERE "creator_posts"."title" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "creator_posts_public_fts_idx" ON "creator_posts" USING gin (to_tsvector('simple', coalesce("title", '') || ' ' || coalesce("excerpt", '') || ' ' || coalesce("topic_tag", '') || ' ' || coalesce("quote_text", '')));--> statement-breakpoint
CREATE INDEX "creator_posts_free_body_fts_idx" ON "creator_posts" USING gin (to_tsvector('simple', coalesce("body_text", ''))) WHERE "creator_posts"."status" = 'published' AND "creator_posts"."access_tier" = 'free' AND "creator_posts"."moderated_at" IS NULL;--> statement-breakpoint
CREATE INDEX "creator_posts_author_activity_idx" ON "creator_posts" USING btree ("author_user_id",COALESCE("published_at", "created_at") DESC) WHERE "creator_posts"."status" = 'published' AND "creator_posts"."moderated_at" IS NULL;