ALTER TABLE "author_applications" RENAME COLUMN "pen_name" TO "display_name";--> statement-breakpoint
ALTER TABLE "user" DROP COLUMN "author_pen_name";