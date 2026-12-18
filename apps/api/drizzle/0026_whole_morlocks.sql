ALTER TABLE "creator_posts" ADD COLUMN "topic_tag" varchar(64);--> statement-breakpoint
ALTER TABLE "creator_posts" ADD COLUMN "quote_text" text;--> statement-breakpoint
ALTER TABLE "creator_posts" ADD COLUMN "spot_id" uuid;--> statement-breakpoint
ALTER TABLE "creator_posts" ADD COLUMN "has_spoiler" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "creator_posts" ADD CONSTRAINT "creator_posts_spot_id_reading_spots_id_fk" FOREIGN KEY ("spot_id") REFERENCES "public"."reading_spots"("id") ON DELETE set null ON UPDATE no action;