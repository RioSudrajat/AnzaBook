CREATE TABLE "creator_post_bookmarks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"post_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "creator_posts" ADD COLUMN "word_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "creator_posts" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "creator_posts" ADD COLUMN "bookmark_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "creator_post_bookmarks" ADD CONSTRAINT "creator_post_bookmarks_post_id_creator_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."creator_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_post_bookmarks" ADD CONSTRAINT "creator_post_bookmarks_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "creator_post_bookmarks_post_user_unique" ON "creator_post_bookmarks" USING btree ("post_id","user_id");--> statement-breakpoint
CREATE INDEX "creator_post_bookmarks_user_created_idx" ON "creator_post_bookmarks" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "creator_posts" ADD CONSTRAINT "creator_posts_bookmark_count_check" CHECK ("creator_posts"."bookmark_count" >= 0);--> statement-breakpoint
ALTER TABLE "creator_posts" ADD CONSTRAINT "creator_posts_word_count_version_check" CHECK ("creator_posts"."word_count" >= 0 AND "creator_posts"."version" >= 1);
--> statement-breakpoint
UPDATE "creator_posts"
SET "word_count" = COALESCE(array_length(regexp_split_to_array(trim("body_text"), '\s+'), 1), 0)
WHERE "post_type" = 'article' AND "word_count" = 0 AND trim("body_text") <> '';
