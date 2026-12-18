CREATE TABLE "analytics_daily_rollups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity_type" varchar(24) NOT NULL,
	"entity_id" text NOT NULL,
	"metric_date" varchar(10) NOT NULL,
	"views_count" integer DEFAULT 0 NOT NULL,
	"valid_read_minutes" integer DEFAULT 0 NOT NULL,
	"followers_delta" integer DEFAULT 0 NOT NULL,
	"rsvp_count" integer DEFAULT 0 NOT NULL,
	"checkin_count" integer DEFAULT 0 NOT NULL,
	"revenue_net_idr" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "creator_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"author_user_id" text NOT NULL,
	"post_type" varchar(20) DEFAULT 'note' NOT NULL,
	"status" varchar(20) DEFAULT 'draft' NOT NULL,
	"access_tier" varchar(20) DEFAULT 'free' NOT NULL,
	"title" varchar(240),
	"excerpt" text,
	"cover_url" text,
	"body_text" text DEFAULT '' NOT NULL,
	"body_json" jsonb,
	"quoted_book_id" uuid,
	"like_count" integer DEFAULT 0 NOT NULL,
	"comment_count" integer DEFAULT 0 NOT NULL,
	"repost_count" integer DEFAULT 0 NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "creator_posts" ADD CONSTRAINT "creator_posts_author_user_id_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_posts" ADD CONSTRAINT "creator_posts_quoted_book_id_books_id_fk" FOREIGN KEY ("quoted_book_id") REFERENCES "public"."books"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "analytics_daily_rollups_entity_date_unique" ON "analytics_daily_rollups" USING btree ("entity_type","entity_id","metric_date");--> statement-breakpoint
CREATE INDEX "analytics_daily_rollups_entity_idx" ON "analytics_daily_rollups" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "creator_posts_author_status_idx" ON "creator_posts" USING btree ("author_user_id","status");--> statement-breakpoint
CREATE INDEX "creator_posts_status_published_idx" ON "creator_posts" USING btree ("status","published_at");