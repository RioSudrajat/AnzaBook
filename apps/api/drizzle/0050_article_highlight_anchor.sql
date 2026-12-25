ALTER TABLE "article_highlights" ADD COLUMN "anchor" jsonb;--> statement-breakpoint
UPDATE "article_highlights"
SET "selected_text" = btrim(regexp_replace("selected_text", U&'[\200B\200C\200D\2060\2063\FEFF]', '', 'g'))
WHERE "selected_text" ~ U&'[\200B\200C\200D\2060\2063\FEFF]'
  AND btrim(regexp_replace("selected_text", U&'[\200B\200C\200D\2060\2063\FEFF]', '', 'g')) <> '';
