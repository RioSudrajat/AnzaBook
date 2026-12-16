import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    username: text("username").unique(),
    membershipReminderEmails: boolean("membership_reminder_emails")
      .notNull()
      .default(true),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").default(false).notNull(),
    image: text("image"),
    bio: text("bio").notNull().default(""),
    locationCity: varchar("location_city", { length: 80 }),
    socialLinks: jsonb("social_links").$type<{
      instagram?: string;
      twitter?: string;
      website?: string;
      goodreads?: string;
      linkedin?: string;
      headerImage?: string;
    }>(),
    authorStatus: varchar("author_status", { length: 20 })
      .$type<"none" | "pending" | "verified" | "rejected">()
      .notNull()
      .default("none"),
    // Better Auth admin plugin. `role` holds one name, or several separated by
    // commas. Signup cannot set it; see packages/shared/src/permissions.ts.
    role: text("role"),
    banned: boolean("banned").default(false),
    banReason: text("ban_reason"),
    banExpires: timestamp("ban_expires", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("user_created_idx").on(table.createdAt.desc(), table.id.desc()),
    index("user_name_lower_idx").on(sql`lower(${table.name})`, table.id),
    uniqueIndex("user_email_lower_unique").on(sql`lower(${table.email})`),
    uniqueIndex("user_username_lower_unique")
      .on(sql`lower(${table.username})`)
      .where(sql`${table.username} IS NOT NULL`),
    index("user_verified_author_created_idx")
      .on(table.createdAt.desc(), table.id.desc())
      .where(sql`${table.authorStatus} = 'verified'`),
    index("user_banned_created_idx")
      .on(table.createdAt.desc(), table.id.desc())
      .where(sql`${table.banned} = true`),
    index("user_unverified_created_idx")
      .on(table.createdAt.desc(), table.id.desc())
      .where(sql`${table.emailVerified} = false`),
    index("user_staff_role_idx")
      .on(table.id)
      .where(sql`${table.role} IS NOT NULL AND ${table.role} <> 'user'`),
    index("user_name_trgm_idx").using("gin", table.name.op("gin_trgm_ops")),
    index("user_username_trgm_idx").using(
      "gin",
      table.username.op("gin_trgm_ops"),
    ),
  ],
);
