CREATE TABLE "creator_post_reply_likes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reply_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "creator_post_reply_likes" ADD CONSTRAINT "creator_post_reply_likes_reply_id_creator_post_replies_id_fk" FOREIGN KEY ("reply_id") REFERENCES "public"."creator_post_replies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_post_reply_likes" ADD CONSTRAINT "creator_post_reply_likes_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "creator_post_reply_likes_reply_user_unique" ON "creator_post_reply_likes" USING btree ("reply_id","user_id");--> statement-breakpoint
CREATE INDEX "creator_post_reply_likes_reply_idx" ON "creator_post_reply_likes" USING btree ("reply_id");