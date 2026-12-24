ALTER TABLE "community_events" ADD COLUMN "registration_questions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "event_rsvps" ADD COLUMN "registration_answers" jsonb DEFAULT '[]'::jsonb NOT NULL;
