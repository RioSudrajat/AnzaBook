import type {
  AdminRetentionBucketDto,
  AdminRetentionCohortRowDto,
  AdminRetentionDto,
  AdminRetentionSummaryMetricDto,
} from "@starter/shared/types";
import type {
  AdminRetentionQuery,
  AdminRetentionSegment,
} from "@starter/shared/validators/admin";
import { sql } from "drizzle-orm";
import { db } from "../db";
import { getWibDateString } from "./telemetry.service";

const WEEKLY_OFFSETS = [0, 1, 2, 3, 4, 6, 8] as const;
const DAILY_OFFSETS = [0, 1, 3, 7, 14, 30] as const;

type CohortSummarySqlRow = {
  d1_eligible: number;
  d1_retained: number;
  prev_d1_eligible: number;
  prev_d1_retained: number;
  d7_eligible: number;
  d7_retained: number;
  prev_d7_eligible: number;
  prev_d7_retained: number;
  d30_eligible: number;
  d30_retained: number;
  prev_d30_eligible: number;
  prev_d30_retained: number;
};

type CohortBucketSqlRow = {
  cohort_start: string;
  cohort_size: number;
  offset_num: number;
  retained_count: number;
};

type GuestConversionSqlRow = {
  new_guests: number;
  returning_guests: number;
  converted_guests: number;
  tracking_started_at: Date | string | null;
};

function toIsoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function addDaysUtc(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function getIsoWeekMonday(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const day = d.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

const shortDateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

function formatDailyCohortLabel(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  return shortDateFormatter.format(d);
}

function formatWeeklyCohortLabel(mondayIso: string): string {
  const start = new Date(`${mondayIso}T00:00:00Z`);
  const sundayIso = addDaysUtc(mondayIso, 6);
  const end = new Date(`${sundayIso}T00:00:00Z`);
  if (start.getUTCMonth() === end.getUTCMonth()) {
    const endLabel = shortDateFormatter.format(end);
    return `${start.getUTCDate()}–${endLabel}`;
  }
  return `${shortDateFormatter.format(start)}–${shortDateFormatter.format(end)}`;
}

function buildSummaryMetric(
  eligibleCount: number,
  retainedCount: number,
  prevEligibleCount: number,
  prevRetainedCount: number,
): AdminRetentionSummaryMetricDto {
  const ratePercent =
    eligibleCount > 0
      ? Math.round((retainedCount / eligibleCount) * 100)
      : null;
  const previousRatePercent =
    prevEligibleCount > 0
      ? Math.round((prevRetainedCount / prevEligibleCount) * 100)
      : null;
  return {
    ratePercent,
    retainedCount,
    eligibleCount,
    previousRatePercent,
  };
}

function buildEntityCtes(segment: AdminRetentionSegment) {
  if (segment === "guest") {
    // Include genuine guests (never signed in first) and count them as retained
    // whether they return as guest or after converting into a signed-in user.
    return sql`
      guest_base AS (
        SELECT
          v.visitor_hash AS entity_key,
          v.first_seen_date::date AS cohort_date,
          v.linked_user_id
        FROM app_visitors v
        WHERE v.is_staff_device = false
          AND (
            v.linked_user_id IS NULL
            OR v.linked_at IS NOT NULL
            OR EXISTS (
              SELECT 1
              FROM app_daily_presence gp
              WHERE gp.visitor_hash = v.visitor_hash
                AND gp.actor_type = 'guest'
                AND gp.is_staff = false
            )
          )
      ),
      entity_cohorts AS (
        SELECT entity_key, cohort_date FROM guest_base
      ),
      entity_activity AS (
        SELECT DISTINCT
          gb.entity_key,
          p.activity_date::date AS activity_date
        FROM guest_base gb
        INNER JOIN app_daily_presence p
          ON p.is_staff = false
          AND p.activity_date >= gb.cohort_date
          AND (
            p.visitor_hash = gb.entity_key
            OR (gb.linked_user_id IS NOT NULL AND p.user_id = gb.linked_user_id)
          )
      )
    `;
  }

  if (segment === "signed_in") {
    return sql`
      entity_activity AS (
        SELECT DISTINCT
          p.user_id AS entity_key,
          p.activity_date::date AS activity_date
        FROM app_daily_presence p
        WHERE p.is_staff = false
          AND p.actor_type = 'user'
          AND p.user_id IS NOT NULL
      ),
      entity_cohorts AS (
        SELECT
          entity_key,
          min(activity_date)::date AS cohort_date
        FROM entity_activity
        GROUP BY entity_key
      )
    `;
  }

  // Unified segment ("all"): deduplicate guests who later link to an account.
  return sql`
    entity_activity AS (
      SELECT DISTINCT
        CASE
          WHEN p.actor_type = 'user' AND p.user_id IS NOT NULL THEN 'u:' || p.user_id
          WHEN v.linked_user_id IS NOT NULL THEN 'u:' || v.linked_user_id
          ELSE p.actor_key
        END AS entity_key,
        p.activity_date::date AS activity_date
      FROM app_daily_presence p
      LEFT JOIN app_visitors v ON v.visitor_hash = p.visitor_hash
      WHERE p.is_staff = false
        AND COALESCE(v.is_staff_device, false) = false
    ),
    entity_cohorts AS (
      SELECT
        entity_key,
        min(activity_date)::date AS cohort_date
      FROM entity_activity
      GROUP BY entity_key
    )
  `;
}

export async function getAdminRetention(
  query: AdminRetentionQuery,
): Promise<AdminRetentionDto> {
  const now = new Date();
  const todayWib = getWibDateString(now);
  const currentWeekStart = getIsoWeekMonday(todayWib);
  const segment = query.segment;
  const granularity = query.granularity;
  const defaultLookback = granularity === "weekly" ? 8 : 14;
  const lookback = Math.min(
    granularity === "weekly" ? 12 : 30,
    Math.max(4, query.lookback ?? defaultLookback),
  );

  const offsets = granularity === "weekly" ? WEEKLY_OFFSETS : DAILY_OFFSETS;
  const bucketLabels = offsets.map((n) =>
    granularity === "weekly" ? `W${n}` : `D${n}`,
  );
  const entityCtes = buildEntityCtes(segment);

  const windowStartDate =
    granularity === "weekly"
      ? addDaysUtc(currentWeekStart, -(lookback - 1) * 7)
      : addDaysUtc(todayWib, -(lookback - 1));

  const offsetsSql = sql.join(
    offsets.map((n) => sql`${n}`),
    sql`, `,
  );

  const [summaryResult, matrixResult, metaResult] = await Promise.all([
    // Query 1: Mature-only D1 / D7 / D30 weighted summary + previous 30d window
    db.execute<CohortSummarySqlRow>(sql`
      WITH ${entityCtes},
      scoped AS (
        SELECT
          ec.entity_key,
          ec.cohort_date,
          EXISTS (
            SELECT 1 FROM entity_activity ea
            WHERE ea.entity_key = ec.entity_key
              AND ea.activity_date = ec.cohort_date + 1
          ) AS ret_d1,
          EXISTS (
            SELECT 1 FROM entity_activity ea
            WHERE ea.entity_key = ec.entity_key
              AND ea.activity_date = ec.cohort_date + 7
          ) AS ret_d7,
          EXISTS (
            SELECT 1 FROM entity_activity ea
            WHERE ea.entity_key = ec.entity_key
              AND ea.activity_date = ec.cohort_date + 30
          ) AS ret_d30
        FROM entity_cohorts ec
        WHERE ec.cohort_date >= (${todayWib}::date - 90)
      )
      SELECT
        count(*) FILTER (WHERE cohort_date BETWEEN (${todayWib}::date - 30) AND (${todayWib}::date - 1))::int AS d1_eligible,
        count(*) FILTER (WHERE cohort_date BETWEEN (${todayWib}::date - 30) AND (${todayWib}::date - 1) AND ret_d1)::int AS d1_retained,
        count(*) FILTER (WHERE cohort_date BETWEEN (${todayWib}::date - 60) AND (${todayWib}::date - 31))::int AS prev_d1_eligible,
        count(*) FILTER (WHERE cohort_date BETWEEN (${todayWib}::date - 60) AND (${todayWib}::date - 31) AND ret_d1)::int AS prev_d1_retained,

        count(*) FILTER (WHERE cohort_date BETWEEN (${todayWib}::date - 36) AND (${todayWib}::date - 7))::int AS d7_eligible,
        count(*) FILTER (WHERE cohort_date BETWEEN (${todayWib}::date - 36) AND (${todayWib}::date - 7) AND ret_d7)::int AS d7_retained,
        count(*) FILTER (WHERE cohort_date BETWEEN (${todayWib}::date - 66) AND (${todayWib}::date - 37))::int AS prev_d7_eligible,
        count(*) FILTER (WHERE cohort_date BETWEEN (${todayWib}::date - 66) AND (${todayWib}::date - 37) AND ret_d7)::int AS prev_d7_retained,

        count(*) FILTER (WHERE cohort_date BETWEEN (${todayWib}::date - 59) AND (${todayWib}::date - 30))::int AS d30_eligible,
        count(*) FILTER (WHERE cohort_date BETWEEN (${todayWib}::date - 59) AND (${todayWib}::date - 30) AND ret_d30)::int AS d30_retained,
        count(*) FILTER (WHERE cohort_date BETWEEN (${todayWib}::date - 89) AND (${todayWib}::date - 60))::int AS prev_d30_eligible,
        count(*) FILTER (WHERE cohort_date BETWEEN (${todayWib}::date - 89) AND (${todayWib}::date - 60) AND ret_d30)::int AS prev_d30_retained
      FROM scoped
    `),

    // Query 2: Weekly or Daily Cohort Matrix
    granularity === "weekly"
      ? db.execute<CohortBucketSqlRow>(sql`
          WITH ${entityCtes},
          grouped_cohorts AS (
            SELECT
              ec.entity_key,
              date_trunc('week', ec.cohort_date::timestamp)::date AS cohort_start
            FROM entity_cohorts ec
            WHERE date_trunc('week', ec.cohort_date::timestamp)::date >= ${windowStartDate}::date
              AND date_trunc('week', ec.cohort_date::timestamp)::date <= ${currentWeekStart}::date
          ),
          cohort_sizes AS (
            SELECT cohort_start, count(*)::int AS cohort_size
            FROM grouped_cohorts
            GROUP BY cohort_start
          ),
          activity_weeks AS (
            SELECT DISTINCT
              gc.entity_key,
              gc.cohort_start,
              ((date_trunc('week', ea.activity_date::timestamp)::date - gc.cohort_start) / 7)::int AS offset_num
            FROM grouped_cohorts gc
            INNER JOIN entity_activity ea
              ON ea.entity_key = gc.entity_key
              AND date_trunc('week', ea.activity_date::timestamp)::date >= gc.cohort_start
          )
          SELECT
            to_char(cs.cohort_start, 'YYYY-MM-DD') AS cohort_start,
            cs.cohort_size,
            aw.offset_num,
            count(distinct aw.entity_key)::int AS retained_count
          FROM cohort_sizes cs
          LEFT JOIN activity_weeks aw
            ON aw.cohort_start = cs.cohort_start
            AND aw.offset_num IN (${offsetsSql})
          GROUP BY cs.cohort_start, cs.cohort_size, aw.offset_num
          ORDER BY cs.cohort_start DESC, aw.offset_num ASC
        `)
      : db.execute<CohortBucketSqlRow>(sql`
          WITH ${entityCtes},
          grouped_cohorts AS (
            SELECT
              ec.entity_key,
              ec.cohort_date AS cohort_start
            FROM entity_cohorts ec
            WHERE ec.cohort_date >= ${windowStartDate}::date
              AND ec.cohort_date <= ${todayWib}::date
          ),
          cohort_sizes AS (
            SELECT cohort_start, count(*)::int AS cohort_size
            FROM grouped_cohorts
            GROUP BY cohort_start
          ),
          activity_days AS (
            SELECT DISTINCT
              gc.entity_key,
              gc.cohort_start,
              (ea.activity_date - gc.cohort_start)::int AS offset_num
            FROM grouped_cohorts gc
            INNER JOIN entity_activity ea
              ON ea.entity_key = gc.entity_key
              AND ea.activity_date >= gc.cohort_start
          )
          SELECT
            to_char(cs.cohort_start, 'YYYY-MM-DD') AS cohort_start,
            cs.cohort_size,
            ad.offset_num,
            count(distinct ad.entity_key)::int AS retained_count
          FROM cohort_sizes cs
          LEFT JOIN activity_days ad
            ON ad.cohort_start = cs.cohort_start
            AND ad.offset_num IN (${offsetsSql})
          GROUP BY cs.cohort_start, cs.cohort_size, ad.offset_num
          ORDER BY cs.cohort_start DESC, ad.offset_num ASC
        `),

    // Query 3: 30-day Guest Flow Conversion & Tracking Start Timestamp
    db.execute<GuestConversionSqlRow>(sql`
      SELECT
        count(*) FILTER (
          WHERE v.is_staff_device = false
            AND v.first_seen_date >= (${todayWib}::date - 29)
            AND (
              v.linked_user_id IS NULL
              OR v.linked_at IS NOT NULL
              OR EXISTS (
                SELECT 1
                FROM app_daily_presence gp
                WHERE gp.visitor_hash = v.visitor_hash
                  AND gp.actor_type = 'guest'
                  AND gp.is_staff = false
              )
            )
        )::int AS new_guests,
        count(*) FILTER (
          WHERE v.is_staff_device = false
            AND v.first_seen_date >= (${todayWib}::date - 29)
            AND (v.active_days_count >= 2 OR v.last_seen_date > v.first_seen_date)
            AND (
              v.linked_user_id IS NULL
              OR v.linked_at IS NOT NULL
              OR EXISTS (
                SELECT 1
                FROM app_daily_presence gp
                WHERE gp.visitor_hash = v.visitor_hash
                  AND gp.actor_type = 'guest'
                  AND gp.is_staff = false
              )
            )
        )::int AS returning_guests,
        count(*) FILTER (
          WHERE v.is_staff_device = false
            AND v.first_seen_date >= (${todayWib}::date - 29)
            AND v.linked_user_id IS NOT NULL
            AND v.linked_at IS NOT NULL
        )::int AS converted_guests,
        (SELECT min(first_seen_at) FROM app_daily_presence WHERE is_staff = false) AS tracking_started_at
      FROM app_visitors v
    `),
  ]);

  const s = summaryResult.rows[0];
  const m = metaResult.rows[0];
  const newGuestsCount = Number(m?.new_guests ?? 0);
  const returningGuestsCount = Number(m?.returning_guests ?? 0);
  const convertedCount = Number(m?.converted_guests ?? 0);

  const cohortMap = new Map<
    string,
    { cohortSize: number; counts: Map<number, number> }
  >();
  for (const row of matrixResult.rows) {
    let entry = cohortMap.get(row.cohort_start);
    if (!entry) {
      entry = {
        cohortSize: Number(row.cohort_size ?? 0),
        counts: new Map<number, number>(),
      };
      cohortMap.set(row.cohort_start, entry);
    }
    if (row.offset_num !== null && row.offset_num !== undefined) {
      entry.counts.set(Number(row.offset_num), Number(row.retained_count ?? 0));
    }
  }

  const cohorts: AdminRetentionCohortRowDto[] = [...cohortMap.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([cohortStartDate, entry]) => {
      const buckets: AdminRetentionBucketDto[] = offsets.map((offset) => {
        const label = granularity === "weekly" ? `W${offset}` : `D${offset}`;
        const isMature =
          offset === 0
            ? true
            : granularity === "weekly"
              ? addDaysUtc(cohortStartDate, offset * 7) <= currentWeekStart
              : addDaysUtc(cohortStartDate, offset) <= todayWib;

        if (!isMature) {
          return {
            offset,
            label,
            retainedCount: null,
            ratePercent: null,
          };
        }

        const retainedCount =
          offset === 0
            ? entry.cohortSize
            : Math.min(entry.cohortSize, entry.counts.get(offset) ?? 0);
        const ratePercent =
          entry.cohortSize > 0
            ? Math.round((retainedCount / entry.cohortSize) * 100)
            : 0;
        return {
          offset,
          label,
          retainedCount,
          ratePercent,
        };
      });

      return {
        cohortStartDate,
        cohortLabel:
          granularity === "weekly"
            ? formatWeeklyCohortLabel(cohortStartDate)
            : formatDailyCohortLabel(cohortStartDate),
        cohortSize: entry.cohortSize,
        buckets,
      };
    });

  return {
    segment,
    granularity,
    generatedAt: now.toISOString(),
    trackingStartedAt: toIsoOrNull(m?.tracking_started_at),
    summary: {
      d1: buildSummaryMetric(
        Number(s?.d1_eligible ?? 0),
        Number(s?.d1_retained ?? 0),
        Number(s?.prev_d1_eligible ?? 0),
        Number(s?.prev_d1_retained ?? 0),
      ),
      d7: buildSummaryMetric(
        Number(s?.d7_eligible ?? 0),
        Number(s?.d7_retained ?? 0),
        Number(s?.prev_d7_eligible ?? 0),
        Number(s?.prev_d7_retained ?? 0),
      ),
      d30: buildSummaryMetric(
        Number(s?.d30_eligible ?? 0),
        Number(s?.d30_retained ?? 0),
        Number(s?.prev_d30_eligible ?? 0),
        Number(s?.prev_d30_retained ?? 0),
      ),
      guestConversion: {
        newGuestsCount,
        returningGuestsCount,
        convertedCount,
        returningRatePercent:
          newGuestsCount > 0
            ? Math.round((returningGuestsCount / newGuestsCount) * 100)
            : null,
        conversionRatePercent:
          newGuestsCount > 0
            ? Math.round((convertedCount / newGuestsCount) * 100)
            : null,
      },
    },
    bucketLabels,
    cohorts,
  };
}
