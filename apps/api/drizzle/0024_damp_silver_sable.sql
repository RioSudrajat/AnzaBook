ALTER TABLE "publishers" ADD COLUMN "country_code" varchar(2) DEFAULT 'ID' NOT NULL;--> statement-breakpoint
ALTER TABLE "publishers" ADD COLUMN "registration_type" varchar(32);--> statement-breakpoint
ALTER TABLE "publishers" ADD COLUMN "registration_number" varchar(120);