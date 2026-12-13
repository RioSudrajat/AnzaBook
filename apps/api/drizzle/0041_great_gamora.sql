DROP INDEX "community_events_status_idx";--> statement-breakpoint
ALTER TABLE "book_highlights" ADD COLUMN "moderated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "book_highlights" ADD COLUMN "moderated_by_user_id" text;--> statement-breakpoint
ALTER TABLE "reading_sessions" ADD COLUMN "moderated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reading_sessions" ADD COLUMN "moderated_by_user_id" text;--> statement-breakpoint
ALTER TABLE "drm_reader_suspensions" ADD COLUMN "suspension_source" varchar(16) DEFAULT 'auto' NOT NULL;--> statement-breakpoint
ALTER TABLE "drm_reader_suspensions" ADD COLUMN "freeze_reason" text;--> statement-breakpoint
ALTER TABLE "reading_spot_reports" ADD COLUMN "resolved_by_user_id" text;--> statement-breakpoint
ALTER TABLE "reading_spot_reports" ADD COLUMN "resolution_note" text;--> statement-breakpoint
ALTER TABLE "reading_spot_reports" ADD COLUMN "resolved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "creator_content_reports" ADD COLUMN "resolved_by_user_id" text;--> statement-breakpoint
ALTER TABLE "creator_content_reports" ADD COLUMN "resolution_note" text;--> statement-breakpoint
ALTER TABLE "creator_content_reports" ADD COLUMN "resolved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "book_highlights" ADD CONSTRAINT "book_highlights_moderated_by_user_id_user_id_fk" FOREIGN KEY ("moderated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reading_sessions" ADD CONSTRAINT "reading_sessions_moderated_by_user_id_user_id_fk" FOREIGN KEY ("moderated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reading_spot_reports" ADD CONSTRAINT "reading_spot_reports_resolved_by_user_id_user_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_content_reports" ADD CONSTRAINT "creator_content_reports_resolved_by_user_id_user_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "paragraph_comments_created_id_idx" ON "paragraph_comments" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "community_events_status_starts_id_idx" ON "community_events" USING btree ("status","starts_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "event_reports_status_created_id_idx" ON "event_reports" USING btree ("status","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "event_reports_event_status_idx" ON "event_reports" USING btree ("event_id","status");--> statement-breakpoint
CREATE INDEX "event_reports_reporter_idx" ON "event_reports" USING btree ("reporter_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "event_reports_open_event_reporter_unique" ON "event_reports" USING btree ("event_id","reporter_user_id") WHERE "event_reports"."status" = 'open';--> statement-breakpoint
CREATE INDEX "event_rsvps_event_status_idx" ON "event_rsvps" USING btree ("event_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "drm_reader_suspensions_active_user_unique" ON "drm_reader_suspensions" USING btree ("user_id") WHERE "drm_reader_suspensions"."status" <> 'reinstated';--> statement-breakpoint
CREATE UNIQUE INDEX "drm_reader_suspensions_user_cycle_unique" ON "drm_reader_suspensions" USING btree ("user_id","cycle_number");--> statement-breakpoint
CREATE INDEX "drm_security_events_type_created_idx" ON "drm_security_events" USING btree ("event_type","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "drm_security_events_user_risk_created_idx" ON "drm_security_events" USING btree ("user_id","risk_level","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "drm_security_events_wm_session_created_idx" ON "drm_security_events" USING btree ("watermark_session_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "drm_security_events_book_idx" ON "drm_security_events" USING btree ("book_id");--> statement-breakpoint
CREATE INDEX "reading_spot_reports_review_idx" ON "reading_spot_reports" USING btree ("review_id");--> statement-breakpoint
CREATE INDEX "reading_spot_reports_reporter_idx" ON "reading_spot_reports" USING btree ("reporter_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "reading_spot_reports_open_unique" ON "reading_spot_reports" USING btree ("spot_id","reporter_user_id","reason_type",COALESCE("review_id", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE "reading_spot_reports"."status" = 'open';--> statement-breakpoint
CREATE INDEX "reading_spot_reviews_user_idx" ON "reading_spot_reviews" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "reading_spots_status_created_id_idx" ON "reading_spots" USING btree ("status","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "reading_spots_submitted_by_idx" ON "reading_spots" USING btree ("submitted_by_user_id");--> statement-breakpoint
CREATE INDEX "reading_spots_linked_calendar_idx" ON "reading_spots" USING btree ("linked_calendar_id");--> statement-breakpoint
CREATE INDEX "creator_content_reports_status_created_id_idx" ON "creator_content_reports" USING btree ("status","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "book_reviews" ADD CONSTRAINT "book_reviews_rating_half_steps_check" CHECK ("book_reviews"."rating_half_steps" >= 1 AND "book_reviews"."rating_half_steps" <= 10);--> statement-breakpoint
ALTER TABLE "community_events" ADD CONSTRAINT "community_events_status_check" CHECK ("community_events"."status" IN ('draft', 'pending_review', 'published', 'canceled', 'completed'));--> statement-breakpoint
ALTER TABLE "event_reports" ADD CONSTRAINT "event_reports_status_check" CHECK ("event_reports"."status" IN ('open', 'resolved', 'dismissed'));--> statement-breakpoint
ALTER TABLE "drm_reader_suspensions" ADD CONSTRAINT "drm_reader_suspensions_status_check" CHECK ("drm_reader_suspensions"."status" IN ('suspended', 'appeal_pending', 'reinstated', 'rejected'));--> statement-breakpoint
ALTER TABLE "drm_reader_suspensions" ADD CONSTRAINT "drm_reader_suspensions_source_check" CHECK ("drm_reader_suspensions"."suspension_source" IN ('auto', 'manual'));--> statement-breakpoint
ALTER TABLE "reading_spot_reports" ADD CONSTRAINT "reading_spot_reports_status_check" CHECK ("reading_spot_reports"."status" IN ('open', 'resolved', 'dismissed'));--> statement-breakpoint
ALTER TABLE "reading_spot_reviews" ADD CONSTRAINT "reading_spot_reviews_rating_check" CHECK ("reading_spot_reviews"."rating" >= 1 AND "reading_spot_reviews"."rating" <= 5);--> statement-breakpoint
ALTER TABLE "reading_spots" ADD CONSTRAINT "reading_spots_status_check" CHECK ("reading_spots"."status" IN ('pending_review', 'published', 'rejected', 'closed'));--> statement-breakpoint
ALTER TABLE "reading_spots" ADD CONSTRAINT "reading_spots_coords_check" CHECK ("reading_spots"."latitude" >= -90 AND "reading_spots"."latitude" <= 90 AND "reading_spots"."longitude" >= -180 AND "reading_spots"."longitude" <= 180);--> statement-breakpoint
ALTER TABLE "reading_spots" ADD CONSTRAINT "reading_spots_non_negative_counts_check" CHECK ("reading_spots"."rating_count" >= 0 AND "reading_spots"."bookmark_count" >= 0 AND "reading_spots"."rating_avg" >= 0 AND "reading_spots"."rating_avg" <= 5);--> statement-breakpoint
ALTER TABLE "creator_content_reports" ADD CONSTRAINT "creator_content_reports_status_check" CHECK ("creator_content_reports"."status" IN ('open', 'resolved', 'dismissed'));