CREATE TABLE "user_feed_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"action" varchar(16) NOT NULL,
	"topic_text" varchar(80) NOT NULL,
	"normalized_terms" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"duration_days" integer,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_feed_rules_action_check" CHECK ("user_feed_rules"."action" IN ('boost', 'mute')),
	CONSTRAINT "user_feed_rules_duration_check" CHECK ("user_feed_rules"."duration_days" IS NULL OR "user_feed_rules"."duration_days" IN (7, 30))
);
--> statement-breakpoint
CREATE TABLE "user_pinned_timelines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"topic_slug" varchar(64) NOT NULL,
	"topic_label" varchar(64) NOT NULL,
	"icon_key" varchar(32),
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_feed_rules" ADD CONSTRAINT "user_feed_rules_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_pinned_timelines" ADD CONSTRAINT "user_pinned_timelines_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_feed_rules_user_expires_idx" ON "user_feed_rules" USING btree ("user_id","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "user_pinned_timelines_user_slug_unique" ON "user_pinned_timelines" USING btree ("user_id","topic_slug");--> statement-breakpoint
CREATE INDEX "user_pinned_timelines_user_pos_idx" ON "user_pinned_timelines" USING btree ("user_id","position","created_at");