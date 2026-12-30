CREATE TABLE "app_daily_presence" (
	"activity_date" date NOT NULL,
	"actor_key" varchar(96) NOT NULL,
	"actor_type" varchar(16) NOT NULL,
	"user_id" text,
	"visitor_hash" varchar(64),
	"is_staff" boolean DEFAULT false NOT NULL,
	"first_route_group" varchar(32) NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_daily_presence_pk" PRIMARY KEY("activity_date","actor_key"),
	CONSTRAINT "app_daily_presence_actor_type_check" CHECK ("app_daily_presence"."actor_type" IN ('user', 'guest'))
);
--> statement-breakpoint
CREATE TABLE "app_visitors" (
	"visitor_hash" varchar(64) PRIMARY KEY NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"first_seen_date" date NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_date" date NOT NULL,
	"active_days_count" integer DEFAULT 1 NOT NULL,
	"linked_user_id" text,
	"linked_at" timestamp with time zone,
	"is_staff_device" boolean DEFAULT false NOT NULL,
	CONSTRAINT "app_visitors_active_days_check" CHECK ("app_visitors"."active_days_count" >= 1)
);
--> statement-breakpoint
ALTER TABLE "app_daily_presence" ADD CONSTRAINT "app_daily_presence_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_daily_presence" ADD CONSTRAINT "app_daily_presence_visitor_hash_app_visitors_visitor_hash_fk" FOREIGN KEY ("visitor_hash") REFERENCES "public"."app_visitors"("visitor_hash") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_visitors" ADD CONSTRAINT "app_visitors_linked_user_id_user_id_fk" FOREIGN KEY ("linked_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "app_daily_presence_type_date_idx" ON "app_daily_presence" USING btree ("actor_type","activity_date") WHERE "app_daily_presence"."is_staff" = false;--> statement-breakpoint
CREATE INDEX "app_daily_presence_actor_date_idx" ON "app_daily_presence" USING btree ("actor_key","activity_date") WHERE "app_daily_presence"."is_staff" = false;--> statement-breakpoint
CREATE INDEX "app_daily_presence_user_date_idx" ON "app_daily_presence" USING btree ("user_id","activity_date") WHERE "app_daily_presence"."user_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "app_visitors_first_seen_date_idx" ON "app_visitors" USING btree ("first_seen_date") WHERE "app_visitors"."is_staff_device" = false;--> statement-breakpoint
CREATE INDEX "app_visitors_last_seen_date_idx" ON "app_visitors" USING btree ("last_seen_date") WHERE "app_visitors"."is_staff_device" = false;--> statement-breakpoint
CREATE INDEX "app_visitors_linked_user_idx" ON "app_visitors" USING btree ("linked_user_id") WHERE "app_visitors"."linked_user_id" IS NOT NULL;