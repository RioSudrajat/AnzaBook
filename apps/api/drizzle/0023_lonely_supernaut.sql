CREATE TABLE "book_readers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"open_count" integer DEFAULT 1 NOT NULL,
	"first_opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_opened_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "read_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "share_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "reading_spots" ADD COLUMN "country_code" varchar(2) DEFAULT 'ID' NOT NULL;--> statement-breakpoint
ALTER TABLE "reading_spots" ADD COLUMN "country" varchar(100) DEFAULT 'Indonesia' NOT NULL;--> statement-breakpoint
ALTER TABLE "book_readers" ADD CONSTRAINT "book_readers_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_readers" ADD CONSTRAINT "book_readers_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "book_readers_book_user_unique" ON "book_readers" USING btree ("book_id","user_id");--> statement-breakpoint
CREATE INDEX "book_readers_book_idx" ON "book_readers" USING btree ("book_id");--> statement-breakpoint
CREATE INDEX "book_readers_user_idx" ON "book_readers" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "reading_spots_status_country_city_idx" ON "reading_spots" USING btree ("status","country_code","city");
--> statement-breakpoint
INSERT INTO "book_readers" ("book_id", "user_id", "open_count", "first_opened_at", "last_opened_at")
SELECT
  merged."book_id",
  merged."user_id",
  GREATEST(1, merged."open_count"),
  merged."first_opened_at",
  merged."last_opened_at"
FROM (
  SELECT
    "book_id",
    "user_id",
    COUNT(*)::integer AS "open_count",
    MIN("opened_at") AS "first_opened_at",
    MAX("opened_at") AS "last_opened_at"
  FROM (
    SELECT "book_id", "user_id", "captured_at" AS "opened_at" FROM "reading_progress"
    UNION ALL
    SELECT "book_id", "user_id", "created_at" AS "opened_at" FROM "reading_sessions"
  ) AS combined
  GROUP BY "book_id", "user_id"
) AS merged
ON CONFLICT ("book_id", "user_id") DO NOTHING;--> statement-breakpoint
UPDATE "books" AS b
SET "read_count" = GREATEST(
  b."read_count",
  COALESCE((SELECT COUNT(*)::integer FROM "reading_sessions" rs WHERE rs."book_id" = b."id"), 0),
  COALESCE((SELECT COUNT(*)::integer FROM "book_readers" br WHERE br."book_id" = b."id"), 0)
);
