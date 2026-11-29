CREATE INDEX "book_highlights_posted_created_idx" ON "book_highlights" USING btree ("is_posted","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "book_reviews_created_idx" ON "book_reviews" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "books_archived_bulletin_created_idx" ON "books" USING btree ("is_archived","is_weekly_bulletin","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "reading_sessions_posted_created_idx" ON "reading_sessions" USING btree ("is_posted","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "community_events_status_vis_starts_idx" ON "community_events" USING btree ("status","visibility","starts_at");