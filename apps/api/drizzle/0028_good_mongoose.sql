CREATE TABLE "creator_post_likes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"post_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "creator_post_replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"post_id" uuid NOT NULL,
	"parent_reply_id" uuid,
	"author_user_id" text NOT NULL,
	"body_text" text NOT NULL,
	"like_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "creator_post_likes" ADD CONSTRAINT "creator_post_likes_post_id_creator_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."creator_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_post_likes" ADD CONSTRAINT "creator_post_likes_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_post_replies" ADD CONSTRAINT "creator_post_replies_post_id_creator_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."creator_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_post_replies" ADD CONSTRAINT "creator_post_replies_author_user_id_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "creator_post_likes_post_user_unique" ON "creator_post_likes" USING btree ("post_id","user_id");--> statement-breakpoint
CREATE INDEX "creator_post_likes_post_idx" ON "creator_post_likes" USING btree ("post_id");--> statement-breakpoint
CREATE INDEX "creator_post_replies_post_created_idx" ON "creator_post_replies" USING btree ("post_id","created_at");--> statement-breakpoint
CREATE INDEX "creator_post_replies_parent_idx" ON "creator_post_replies" USING btree ("parent_reply_id");