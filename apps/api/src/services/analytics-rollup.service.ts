import { sql } from "drizzle-orm";
import type { AnalyticsEntityType } from "@starter/shared/types";
import { db } from "../db";
import { analyticsDailyRollups } from "../db/schema";

type DbOrTx = Pick<typeof db, "insert">;

export type AnalyticsRollupDelta = {
  entityType: AnalyticsEntityType;
  entityId: string;
  metricDate?: string;
  viewsCount?: number;
  validReadMinutes?: number;
  followersDelta?: number;
  rsvpCount?: number;
  checkinCount?: number;
  revenueNetIdr?: number;
};

export function toMetricDateKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Atomically upserts daily analytics rollup counters using ON CONFLICT DO UPDATE.
 * Call inside the owning transaction when possible so rollups stay consistent with writes.
 */
export async function incrementAnalyticsRollup(
  txOrDb: DbOrTx,
  input: AnalyticsRollupDelta,
): Promise<void> {
  if (!input.entityId) return;
  const views = Math.trunc(input.viewsCount ?? 0);
  const readMins = Math.trunc(input.validReadMinutes ?? 0);
  const followers = Math.trunc(input.followersDelta ?? 0);
  const rsvps = Math.trunc(input.rsvpCount ?? 0);
  const checkins = Math.trunc(input.checkinCount ?? 0);
  const revenue = Math.trunc(input.revenueNetIdr ?? 0);

  if (
    views === 0 &&
    readMins === 0 &&
    followers === 0 &&
    rsvps === 0 &&
    checkins === 0 &&
    revenue === 0
  ) {
    return;
  }

  const metricDate = input.metricDate ?? toMetricDateKey();

  await txOrDb
    .insert(analyticsDailyRollups)
    .values({
      entityType: input.entityType,
      entityId: input.entityId,
      metricDate,
      viewsCount: Math.max(0, views),
      validReadMinutes: Math.max(0, readMins),
      followersDelta: followers,
      rsvpCount: Math.max(0, rsvps),
      checkinCount: Math.max(0, checkins),
      revenueNetIdr: Math.max(0, revenue),
    })
    .onConflictDoUpdate({
      target: [
        analyticsDailyRollups.entityType,
        analyticsDailyRollups.entityId,
        analyticsDailyRollups.metricDate,
      ],
      set: {
        viewsCount: sql`GREATEST(0, ${analyticsDailyRollups.viewsCount} + ${views})`,
        validReadMinutes: sql`GREATEST(0, ${analyticsDailyRollups.validReadMinutes} + ${readMins})`,
        followersDelta: sql`${analyticsDailyRollups.followersDelta} + ${followers}`,
        rsvpCount: sql`GREATEST(0, ${analyticsDailyRollups.rsvpCount} + ${rsvps})`,
        checkinCount: sql`GREATEST(0, ${analyticsDailyRollups.checkinCount} + ${checkins})`,
        revenueNetIdr: sql`GREATEST(0, ${analyticsDailyRollups.revenueNetIdr} + ${revenue})`,
        updatedAt: new Date(),
      },
    });
}
