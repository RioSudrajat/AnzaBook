ALTER TABLE "creator_post_likes" DROP CONSTRAINT "creator_post_likes_post_id_creator_posts_id_fk";
--> statement-breakpoint
ALTER TABLE "creator_post_replies" DROP CONSTRAINT "creator_post_replies_post_id_creator_posts_id_fk";
--> statement-breakpoint
DROP INDEX "creator_post_likes_post_user_unique";--> statement-breakpoint
DROP INDEX "creator_post_likes_post_idx";--> statement-breakpoint
DROP INDEX "creator_post_replies_post_created_idx";--> statement-breakpoint
ALTER TABLE "creator_post_likes" ADD COLUMN "target_type" varchar(16) DEFAULT 'note' NOT NULL;--> statement-breakpoint
ALTER TABLE "creator_post_replies" ADD COLUMN "target_type" varchar(16) DEFAULT 'note' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "creator_post_likes_target_user_unique" ON "creator_post_likes" USING btree ("target_type","post_id","user_id");--> statement-breakpoint
CREATE INDEX "creator_post_likes_post_idx" ON "creator_post_likes" USING btree ("target_type","post_id");--> statement-breakpoint
CREATE INDEX "creator_post_replies_post_created_idx" ON "creator_post_replies" USING btree ("target_type","post_id","created_at");