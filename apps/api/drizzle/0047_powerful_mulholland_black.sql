CREATE TABLE "article_highlights" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"post_id" uuid NOT NULL,
	"selected_text" text NOT NULL,
	"color" varchar(32) DEFAULT 'yellow' NOT NULL,
	"note" text,
	"post_caption" text,
	"post_config" jsonb,
	"is_posted" boolean DEFAULT false NOT NULL,
	"posted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "article_highlights_color_check" CHECK ("article_highlights"."color" IN ('yellow', 'green', 'coral', 'blue'))
);
--> statement-breakpoint
ALTER TABLE "article_highlights" ADD CONSTRAINT "article_highlights_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "article_highlights" ADD CONSTRAINT "article_highlights_post_id_creator_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."creator_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "article_highlights_user_post_idx" ON "article_highlights" USING btree ("user_id","post_id");--> statement-breakpoint
CREATE INDEX "article_highlights_post_idx" ON "article_highlights" USING btree ("post_id");