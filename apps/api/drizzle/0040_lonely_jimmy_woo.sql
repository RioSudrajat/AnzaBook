UPDATE "community_calendars" SET "verification_status" = 'verified' WHERE "verification_status" = 'trusted';--> statement-breakpoint
ALTER TABLE "community_calendars" ADD CONSTRAINT "community_calendars_verification_status_check" CHECK ("community_calendars"."verification_status" in ('pending', 'verified', 'rejected'));
