ALTER TABLE "event_reports" ADD COLUMN "status" varchar(24) DEFAULT 'open' NOT NULL;--> statement-breakpoint
ALTER TABLE "event_reports" ADD COLUMN "resolved_by_user_id" text;--> statement-breakpoint
ALTER TABLE "event_reports" ADD COLUMN "resolution_note" text;--> statement-breakpoint
ALTER TABLE "event_reports" ADD COLUMN "resolved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "event_reports" ADD CONSTRAINT "event_reports_resolved_by_user_id_user_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_reports_status_idx" ON "event_reports" USING btree ("status");