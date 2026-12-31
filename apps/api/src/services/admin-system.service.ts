import { and, desc, eq, gt, ilike, inArray, ne, or, sql } from "drizzle-orm";
import {
  canViewSlaQueueKey,
  DEFAULT_ROLE,
  hasStaffAccess,
  isSuperAdminRole,
  parseUserRoles,
  roleHasPermission,
} from "@starter/shared/permissions";
import type {
  AdminDashboardAppTrafficPointDto,
  AdminDashboardCatalogBreakdownDto,
  AdminDashboardDto,
  AdminDashboardFunnelStepDto,
  AdminDashboardReadingPointDto,
  AdminDashboardRevenuePointDto,
  AdminServiceHealthItemDto,
  AdminSlaQueueItemDto,
  AdminStaffMemberDto,
} from "@starter/shared/types";
import type {
  AdminDashboardPeriod,
  AdminUpdateStaffRolesInput,
} from "@starter/shared/validators/admin";
import { env } from "../config/env";
import { db } from "../db";
import { adminAuditLogs, session, user } from "../db/schema";
import { HttpError } from "../lib/http-error";
import { getEmailDeliveryHealth } from "../lib/mailer";
import { escapeLikePattern } from "../lib/sql-utils";
import { getStorageDriverHealth } from "../lib/storage";
import { getWorkerContext } from "../lib/worker-context";
import { hydrateAuditLogs, recordAdminAudit } from "./admin-audit.service";

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_NAKAMA_PLATFORM_FEE_BPS = 4500;

type PeriodWindow = {
  startDate: Date;
  prevStartDate: Date;
  prevSeriesEndDate: Date;
  prevCompareEndDate: Date;
  isHourly: boolean;
  shiftMs: number;
};

function isUserActivelyBanned(target: {
  banned: boolean | null;
  banExpires: Date | null;
}): boolean {
  if (!target.banned) return false;
  if (!target.banExpires) return true;
  return target.banExpires.getTime() > Date.now();
}

function getWibStartOfDay(now: Date): Date {
  const shifted = new Date(now.getTime() + WIB_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth();
  const d = shifted.getUTCDate();
  return new Date(Date.UTC(y, m, d) - WIB_OFFSET_MS);
}

function getWibStartOfMonth(now: Date): Date {
  const shifted = new Date(now.getTime() + WIB_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth();
  return new Date(Date.UTC(y, m, 1) - WIB_OFFSET_MS);
}

function getWibStartOfPrevMonth(now: Date): Date {
  const shifted = new Date(now.getTime() + WIB_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth();
  return new Date(Date.UTC(y, m - 1, 1) - WIB_OFFSET_MS);
}

function resolvePeriodWindow(
  period: AdminDashboardPeriod,
  now: Date,
): PeriodWindow {
  const todayStart = getWibStartOfDay(now);
  if (period === "today") {
    const elapsedMs = Math.max(0, now.getTime() - todayStart.getTime());
    const prevStartDate = new Date(todayStart.getTime() - DAY_MS);
    return {
      startDate: todayStart,
      prevStartDate,
      prevSeriesEndDate: todayStart,
      prevCompareEndDate: new Date(
        Math.min(todayStart.getTime(), prevStartDate.getTime() + elapsedMs),
      ),
      isHourly: true,
      shiftMs: DAY_MS,
    };
  }
  if (period === "7d") {
    const startDate = new Date(todayStart.getTime() - 6 * DAY_MS);
    const prevStartDate = new Date(startDate.getTime() - 7 * DAY_MS);
    return {
      startDate,
      prevStartDate,
      prevSeriesEndDate: startDate,
      prevCompareEndDate: startDate,
      isHourly: false,
      shiftMs: 7 * DAY_MS,
    };
  }
  if (period === "month") {
    const startDate = getWibStartOfMonth(now);
    const prevStartDate = getWibStartOfPrevMonth(now);
    const elapsedMs = Math.max(0, now.getTime() - startDate.getTime());
    return {
      startDate,
      prevStartDate,
      prevSeriesEndDate: startDate,
      prevCompareEndDate: new Date(
        Math.min(startDate.getTime(), prevStartDate.getTime() + elapsedMs),
      ),
      isHourly: false,
      shiftMs: startDate.getTime() - prevStartDate.getTime(),
    };
  }
  if (period === "quarter") {
    const startDate = new Date(todayStart.getTime() - 89 * DAY_MS);
    const prevStartDate = new Date(startDate.getTime() - 90 * DAY_MS);
    return {
      startDate,
      prevStartDate,
      prevSeriesEndDate: startDate,
      prevCompareEndDate: startDate,
      isHourly: false,
      shiftMs: 90 * DAY_MS,
    };
  }
  const startDate = new Date(todayStart.getTime() - 29 * DAY_MS);
  const prevStartDate = new Date(startDate.getTime() - 30 * DAY_MS);
  return {
    startDate,
    prevStartDate,
    prevSeriesEndDate: startDate,
    prevCompareEndDate: startDate,
    isHourly: false,
    shiftMs: 30 * DAY_MS,
  };
}

function toIsoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function extractStaffRoles(role: string | null | undefined): string[] {
  return parseUserRoles(role).filter((r) => r !== DEFAULT_ROLE);
}

type SummaryQueryRow = {
  total_users: number;
  new_users: number;
  prev_new_users: number;
  active_readers: number;
  valid_readers: number;
  prev_active_readers: number;
  prev_valid_readers: number;
  active_nakama: number;
  published_books: number;
  funnel_verified: number;
  funnel_started_reading: number;
  funnel_valid_read: number;
  funnel_converted: number;
  nakama_platform_fee_bps: number;
  total_app_visitors: number;
  guest_visitors: number;
  new_guest_visitors: number;
  returning_guest_visitors: number;
  signed_in_active: number;
  guest_conversions: number;
  prev_total_app_visitors: number;
  prev_guest_visitors: number;
  prev_signed_in_active: number;
  last_presence_at: Date | string | null;
};

type SlaQueryRow = {
  queue_key: string;
  pending_count: number;
  oldest_created_at: Date | string | null;
  under_24h: number;
  h24_to_72h: number;
  over_72h: number;
};

type ReadingSeriesRow = {
  bucket_label: string;
  new_users: number;
  active_readers: number;
  valid_sessions: number;
  prev_active_readers: number;
  guest_visitors: number;
  signed_in_active: number;
  guest_conversions: number;
  prev_total_visitors: number;
};

type CatalogBreakdownRow = {
  policy: string;
  book_count: number;
  valid_read_minutes: string | number;
};

type FinanceCteRow = {
  net_nakama_idr: string | number;
  nakama_paid_count: number;
  single_purchase_net_idr: string | number;
  single_purchase_paid_count: number;
  unpaid_community_ledger_idr: string | number;
  prev_net_nakama_idr: string | number;
  prev_single_purchase_net_idr: string | number;
  prev_paid_count: number;
  series_json: Array<{
    date: string;
    nakamaNetIdr: number;
    singlePurchaseNetIdr: number;
    communityLedgerIdr: number;
  }> | null;
};

const CATALOG_POLICY_META: ReadonlyArray<{
  policy: AdminDashboardCatalogBreakdownDto["policy"];
  label: string;
}> = [
  { policy: "free_open", label: "Gratis Terbuka" },
  { policy: "nakama_subscription", label: "Langganan Nakama" },
  { policy: "single_purchase", label: "Beli Putus Satuan" },
];

export async function getAdminDashboard(
  period: AdminDashboardPeriod,
  options: {
    includeFinance: boolean;
    includeAudit: boolean;
    callerRole?: string | null;
  },
): Promise<AdminDashboardDto> {
  const now = new Date();
  const win = resolvePeriodWindow(period, now);
  const startIso = win.startDate.toISOString();
  const prevStartIso = win.prevStartDate.toISOString();
  const prevSeriesEndIso = win.prevSeriesEndDate.toISOString();
  const prevCompareEndIso = win.prevCompareEndDate.toISOString();
  const nowIso = now.toISOString();
  const isCallerSuper = isSuperAdminRole(options.callerRole);

  const bucketStep = win.isHourly ? sql.raw("'1 hour'") : sql.raw("'1 day'");
  const bucketTrunc = win.isHourly ? sql.raw("'hour'") : sql.raw("'day'");
  const bucketFmt = win.isHourly
    ? sql.raw("'HH24:00'")
    : sql.raw("'YYYY-MM-DD'");
  const seriesEndExpr = win.isHourly
    ? sql`date_trunc('hour', ${win.startDate}::timestamptz AT TIME ZONE 'Asia/Jakarta') + interval '23 hours'`
    : sql`date_trunc('day', ${nowIso}::timestamptz AT TIME ZONE 'Asia/Jakarta')`;
  const shiftSeconds = Math.round(win.shiftMs / 1000);
  const startWibDate = new Date(win.startDate.getTime() + WIB_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
  const prevStartWibDate = new Date(win.prevStartDate.getTime() + WIB_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
  const dbQueryStartMs = Date.now();

  // Consolidated into <= 6 parallel DB calls to stay well within pg.Pool(max: 10).
  const [
    summaryMeasured,
    slaResult,
    readingSeriesResult,
    catalogResult,
    financeResult,
    recentAuditRows,
  ] = await Promise.all([
    // Query 1: Core KPIs + App Guest/Active Traffic + Previous Period + Funnel + Fee Config
    db
      .execute<SummaryQueryRow>(
        sql`
      WITH user_stats AS (
        SELECT
          count(*)::int AS total_users,
          count(*) FILTER (WHERE created_at >= ${startIso}::timestamptz)::int AS new_users,
          count(*) FILTER (WHERE created_at >= ${prevStartIso}::timestamptz AND created_at < ${prevCompareEndIso}::timestamptz)::int AS prev_new_users,
          count(*) FILTER (WHERE email_verified = true)::int AS funnel_verified
        FROM "user"
      ),
      reading_period AS (
        SELECT
          count(distinct user_id) FILTER (WHERE created_at >= ${startIso}::timestamptz)::int AS active_readers,
          count(distinct user_id) FILTER (WHERE created_at >= ${startIso}::timestamptz AND is_valid_for_royalty = true)::int AS valid_readers,
          count(distinct user_id) FILTER (WHERE created_at >= ${prevStartIso}::timestamptz AND created_at < ${prevCompareEndIso}::timestamptz)::int AS prev_active_readers,
          count(distinct user_id) FILTER (WHERE created_at >= ${prevStartIso}::timestamptz AND created_at < ${prevCompareEndIso}::timestamptz AND is_valid_for_royalty = true)::int AS prev_valid_readers
        FROM reading_sessions
        WHERE created_at >= ${prevStartIso}::timestamptz
      ),
      reading_funnel AS (
        SELECT
          count(distinct user_id)::int AS funnel_started_reading,
          count(distinct user_id) FILTER (WHERE is_valid_for_royalty = true)::int AS funnel_valid_read
        FROM reading_sessions
      ),
      app_presence_period AS (
        SELECT
          count(distinct CASE
            WHEN p.actor_type = 'user' AND p.user_id IS NOT NULL THEN 'u:' || p.user_id
            WHEN v.linked_user_id IS NOT NULL THEN 'u:' || v.linked_user_id
            ELSE p.actor_key
          END) FILTER (WHERE p.activity_date >= ${startWibDate}::date)::int AS total_app_visitors,
          count(distinct p.visitor_hash) FILTER (
            WHERE p.actor_type = 'guest' AND p.activity_date >= ${startWibDate}::date
          )::int AS guest_visitors,
          count(distinct p.visitor_hash) FILTER (
            WHERE p.actor_type = 'guest'
              AND p.activity_date >= ${startWibDate}::date
              AND v.first_seen_date >= ${startWibDate}::date
          )::int AS new_guest_visitors,
          count(distinct p.visitor_hash) FILTER (
            WHERE p.actor_type = 'guest'
              AND p.activity_date >= ${startWibDate}::date
              AND (v.first_seen_date < ${startWibDate}::date OR v.active_days_count >= 2)
          )::int AS returning_guest_visitors,
          count(distinct p.user_id) FILTER (
            WHERE p.actor_type = 'user' AND p.activity_date >= ${startWibDate}::date
          )::int AS signed_in_active,
          count(distinct CASE
            WHEN p.actor_type = 'user' AND p.user_id IS NOT NULL THEN 'u:' || p.user_id
            WHEN v.linked_user_id IS NOT NULL THEN 'u:' || v.linked_user_id
            ELSE p.actor_key
          END) FILTER (
            WHERE p.activity_date >= ${prevStartWibDate}::date
              AND p.activity_date < ${startWibDate}::date
              AND p.first_seen_at < ${prevCompareEndIso}::timestamptz
          )::int AS prev_total_app_visitors,
          count(distinct p.visitor_hash) FILTER (
            WHERE p.actor_type = 'guest'
              AND p.activity_date >= ${prevStartWibDate}::date
              AND p.activity_date < ${startWibDate}::date
              AND p.first_seen_at < ${prevCompareEndIso}::timestamptz
          )::int AS prev_guest_visitors,
          count(distinct p.user_id) FILTER (
            WHERE p.actor_type = 'user'
              AND p.activity_date >= ${prevStartWibDate}::date
              AND p.activity_date < ${startWibDate}::date
              AND p.first_seen_at < ${prevCompareEndIso}::timestamptz
          )::int AS prev_signed_in_active
        FROM app_daily_presence p
        LEFT JOIN app_visitors v ON v.visitor_hash = p.visitor_hash
        WHERE p.is_staff = false
          AND COALESCE(v.is_staff_device, false) = false
          AND p.activity_date >= ${prevStartWibDate}::date
      )
      SELECT
        us.total_users,
        us.new_users,
        us.prev_new_users,
        rp.active_readers,
        rp.valid_readers,
        rp.prev_active_readers,
        rp.prev_valid_readers,
        (SELECT count(*)::int FROM memberships WHERE canceled_at IS NULL AND expires_at >= ${nowIso}::timestamptz) AS active_nakama,
        (SELECT count(*)::int FROM books WHERE is_archived = false) AS published_books,
        us.funnel_verified,
        rf.funnel_started_reading,
        rf.funnel_valid_read,
        (SELECT count(distinct uid)::int FROM (
          SELECT user_id AS uid FROM memberships
          UNION
          SELECT buyer_id AS uid FROM membership_orders WHERE status = 'paid' AND buyer_id IS NOT NULL
          UNION
          SELECT user_id AS uid FROM book_purchases WHERE status = 'paid' AND user_id IS NOT NULL
        ) converted_users) AS funnel_converted,
        COALESCE(
          (SELECT nakama_platform_fee_bps FROM platform_economic_configs WHERE is_active = true ORDER BY created_at DESC LIMIT 1),
          ${DEFAULT_NAKAMA_PLATFORM_FEE_BPS}
        )::int AS nakama_platform_fee_bps,
        ap.total_app_visitors,
        ap.guest_visitors,
        ap.new_guest_visitors,
        ap.returning_guest_visitors,
        ap.signed_in_active,
        (SELECT count(*)::int FROM app_visitors WHERE is_staff_device = false AND linked_user_id IS NOT NULL AND linked_at >= ${startIso}::timestamptz) AS guest_conversions,
        ap.prev_total_app_visitors,
        ap.prev_guest_visitors,
        ap.prev_signed_in_active,
        (SELECT max(first_seen_at) FROM app_daily_presence) AS last_presence_at
      FROM user_stats us
      CROSS JOIN reading_period rp
      CROSS JOIN reading_funnel rf
      CROSS JOIN app_presence_period ap
    `,
      )
      .then((result) => ({
        result,
        latencyMs: Math.max(1, Date.now() - dbQueryStartMs),
      })),

    // Query 2: Consolidated SLA Queues + Age Buckets (<24h, 24-72h, >72h)
    db.execute<SlaQueryRow>(sql`
      SELECT
        queue_key,
        count(*)::int AS pending_count,
        min(item_ts) AS oldest_created_at,
        count(*) FILTER (WHERE item_ts >= ${nowIso}::timestamptz - interval '24 hours')::int AS under_24h,
        count(*) FILTER (WHERE item_ts < ${nowIso}::timestamptz - interval '24 hours' AND item_ts >= ${nowIso}::timestamptz - interval '72 hours')::int AS h24_to_72h,
        count(*) FILTER (WHERE item_ts < ${nowIso}::timestamptz - interval '72 hours')::int AS over_72h
      FROM (
        SELECT 'publishers'::text AS queue_key, created_at AS item_ts FROM publishers WHERE verification_status = 'pending'
        UNION ALL
        SELECT 'authors'::text, created_at FROM author_applications WHERE status = 'pending'
        UNION ALL
        SELECT 'calendars'::text, created_at FROM community_calendars WHERE verification_status = 'pending'
        UNION ALL
        SELECT 'spots'::text, created_at FROM reading_spots WHERE status = 'pending_review'
        UNION ALL
        SELECT 'spots'::text, created_at FROM reading_spot_reports WHERE status = 'open'
        UNION ALL
        SELECT 'event_reports'::text, created_at FROM event_reports WHERE status = 'open'
        UNION ALL
        SELECT 'event_reports'::text, created_at FROM community_events WHERE status = 'pending_review'
        UNION ALL
        SELECT 'content_reports'::text, created_at FROM creator_content_reports WHERE status = 'open'
        UNION ALL
        SELECT 'drm_appeals'::text, COALESCE(appealed_at, suspended_at) FROM drm_reader_suspensions WHERE status = 'appeal_pending'
        UNION ALL
        SELECT 'payout_banks'::text, created_at FROM payout_bank_accounts WHERE verification_status = 'pending'
        UNION ALL
        SELECT 'payout_disbursements'::text, created_at FROM payout_disbursements WHERE status IN ('pending', 'approved', 'processing')
      ) sla_items
      GROUP BY queue_key
    `),

    // Query 3: Daily (or Hourly for Today) Reading & Growth Series + Previous Period Comparison
    db.execute<ReadingSeriesRow>(sql`
      WITH buckets AS (
        SELECT generate_series(
          date_trunc(${bucketTrunc}, ${startIso}::timestamptz AT TIME ZONE 'Asia/Jakarta'),
          ${seriesEndExpr},
          ${bucketStep}::interval
        ) AS bucket_wib
      ),
      reg AS (
        SELECT
          date_trunc(${bucketTrunc}, created_at AT TIME ZONE 'Asia/Jakarta') AS b,
          count(*)::int AS new_users
        FROM "user"
        WHERE created_at >= ${startIso}::timestamptz
        GROUP BY 1
      ),
      curr_read AS (
        SELECT
          date_trunc(${bucketTrunc}, created_at AT TIME ZONE 'Asia/Jakarta') AS b,
          count(distinct user_id)::int AS active_readers,
          count(*) FILTER (WHERE is_valid_for_royalty = true)::int AS valid_sessions
        FROM reading_sessions
        WHERE created_at >= ${startIso}::timestamptz
        GROUP BY 1
      ),
      prev_read AS (
        SELECT
          date_trunc(${bucketTrunc}, (created_at + make_interval(secs => ${shiftSeconds})) AT TIME ZONE 'Asia/Jakarta') AS b,
          count(distinct user_id)::int AS prev_active_readers
        FROM reading_sessions
        WHERE created_at >= ${prevStartIso}::timestamptz
          AND created_at < ${prevSeriesEndIso}::timestamptz
        GROUP BY 1
      ),
      curr_presence AS (
        SELECT
          ${
            win.isHourly
              ? sql`date_trunc('hour', p.first_seen_at AT TIME ZONE 'Asia/Jakarta')`
              : sql`p.activity_date::timestamp`
          } AS b,
          count(distinct p.visitor_hash) FILTER (WHERE p.actor_type = 'guest')::int AS guest_visitors,
          count(distinct p.user_id) FILTER (WHERE p.actor_type = 'user')::int AS signed_in_active
        FROM app_daily_presence p
        LEFT JOIN app_visitors v ON v.visitor_hash = p.visitor_hash
        WHERE p.is_staff = false
          AND COALESCE(v.is_staff_device, false) = false
          AND p.activity_date >= ${startWibDate}::date
        GROUP BY 1
      ),
      curr_conversions AS (
        SELECT
          date_trunc(${bucketTrunc}, linked_at AT TIME ZONE 'Asia/Jakarta') AS b,
          count(*)::int AS guest_conversions
        FROM app_visitors
        WHERE is_staff_device = false
          AND linked_user_id IS NOT NULL
          AND linked_at >= ${startIso}::timestamptz
        GROUP BY 1
      ),
      prev_presence AS (
        SELECT
          ${
            win.isHourly
              ? sql`date_trunc('hour', (p.first_seen_at + make_interval(secs => ${shiftSeconds})) AT TIME ZONE 'Asia/Jakarta')`
              : sql`(p.activity_date::timestamp + make_interval(secs => ${shiftSeconds}))`
          } AS b,
          count(distinct CASE
            WHEN p.actor_type = 'user' AND p.user_id IS NOT NULL THEN 'u:' || p.user_id
            WHEN v.linked_user_id IS NOT NULL THEN 'u:' || v.linked_user_id
            ELSE p.actor_key
          END)::int AS prev_total_visitors
        FROM app_daily_presence p
        LEFT JOIN app_visitors v ON v.visitor_hash = p.visitor_hash
        WHERE p.is_staff = false
          AND COALESCE(v.is_staff_device, false) = false
          AND p.activity_date >= ${prevStartWibDate}::date
          AND p.activity_date < ${startWibDate}::date
        GROUP BY 1
      )
      SELECT
        to_char(bk.bucket_wib, ${bucketFmt}) AS bucket_label,
        COALESCE(reg.new_users, 0)::int AS new_users,
        COALESCE(curr_read.active_readers, 0)::int AS active_readers,
        COALESCE(curr_read.valid_sessions, 0)::int AS valid_sessions,
        COALESCE(prev_read.prev_active_readers, 0)::int AS prev_active_readers,
        COALESCE(curr_presence.guest_visitors, 0)::int AS guest_visitors,
        COALESCE(curr_presence.signed_in_active, 0)::int AS signed_in_active,
        COALESCE(curr_conversions.guest_conversions, 0)::int AS guest_conversions,
        COALESCE(prev_presence.prev_total_visitors, 0)::int AS prev_total_visitors
      FROM buckets bk
      LEFT JOIN reg ON reg.b = bk.bucket_wib
      LEFT JOIN curr_read ON curr_read.b = bk.bucket_wib
      LEFT JOIN prev_read ON prev_read.b = bk.bucket_wib
      LEFT JOIN curr_presence ON curr_presence.b = bk.bucket_wib
      LEFT JOIN curr_conversions ON curr_conversions.b = bk.bucket_wib
      LEFT JOIN prev_presence ON prev_presence.b = bk.bucket_wib
      ORDER BY bk.bucket_wib ASC
    `),

    // Query 4: Catalog Breakdown by digital_policy (Books + Valid Read Minutes in Period)
    db.execute<CatalogBreakdownRow>(sql`
      SELECT
        b.digital_policy AS policy,
        count(distinct b.id)::int AS book_count,
        COALESCE(ROUND(SUM(rs.duration_seconds) / 60.0), 0)::bigint AS valid_read_minutes
      FROM books b
      LEFT JOIN reading_sessions rs
        ON rs.book_id = b.id
        AND rs.created_at >= ${startIso}::timestamptz
        AND rs.is_valid_for_royalty = true
      WHERE b.is_archived = false
      GROUP BY b.digital_policy
    `),

    // Query 5: Finance Totals + Previous Period + Revenue Time-Series (only when permitted)
    options.includeFinance
      ? db.execute<FinanceCteRow>(sql`
          WITH buckets AS (
            SELECT generate_series(
              date_trunc(${bucketTrunc}, ${startIso}::timestamptz AT TIME ZONE 'Asia/Jakarta'),
              ${seriesEndExpr},
              ${bucketStep}::interval
            ) AS bucket_wib
          ),
          mem_window AS (
            SELECT
              COALESCE(paid_at, created_at) AS eff_at,
              COALESCE(subtotal_idr, price_idr)::bigint AS net_idr
            FROM membership_orders
            WHERE status = 'paid'
              AND COALESCE(paid_at, created_at) >= ${prevStartIso}::timestamptz
          ),
          book_window AS (
            SELECT
              COALESCE(paid_at, created_at) AS eff_at,
              COALESCE(subtotal_idr, price_idr)::bigint AS net_idr
            FROM book_purchases
            WHERE status = 'paid'
              AND COALESCE(paid_at, created_at) >= ${prevStartIso}::timestamptz
          ),
          nakama_daily AS (
            SELECT
              date_trunc(${bucketTrunc}, eff_at AT TIME ZONE 'Asia/Jakarta') AS b,
              COALESCE(SUM(net_idr), 0)::bigint AS net_idr
            FROM mem_window
            WHERE eff_at >= ${startIso}::timestamptz
            GROUP BY 1
          ),
          single_daily AS (
            SELECT
              date_trunc(${bucketTrunc}, eff_at AT TIME ZONE 'Asia/Jakarta') AS b,
              COALESCE(SUM(net_idr), 0)::bigint AS net_idr
            FROM book_window
            WHERE eff_at >= ${startIso}::timestamptz
            GROUP BY 1
          ),
          comm_daily AS (
            SELECT
              date_trunc(${bucketTrunc}, wle.created_at AT TIME ZONE 'Asia/Jakarta') AS b,
              GREATEST(
                COALESCE(
                  SUM(
                    CASE
                      WHEN wle.entry_type = 'affiliate_commission' THEN wle.amount_idr
                      WHEN wle.entry_type = 'refund_reversal'
                        AND EXISTS (
                          SELECT 1
                          FROM wallet_ledger_entries orig
                          WHERE orig.wallet_account_id = wle.wallet_account_id
                            AND orig.reference_type = wle.reference_type
                            AND orig.reference_id = wle.reference_id
                            AND orig.entry_type = 'affiliate_commission'
                        )
                      THEN -ABS(wle.amount_idr)
                      ELSE 0
                    END
                  ),
                  0
                ),
                0
              )::bigint AS inflow_idr
            FROM wallet_ledger_entries wle
            INNER JOIN wallet_accounts wa ON wa.id = wle.wallet_account_id
            WHERE wa.owner_type = 'community_calendar'
              AND wle.entry_type IN ('affiliate_commission', 'refund_reversal')
              AND wle.created_at >= ${startIso}::timestamptz
            GROUP BY 1
          ),
          series_rows AS (
            SELECT
              to_char(bk.bucket_wib, ${bucketFmt}) AS date,
              COALESCE(nd.net_idr, 0)::bigint AS "nakamaNetIdr",
              COALESCE(sd.net_idr, 0)::bigint AS "singlePurchaseNetIdr",
              COALESCE(cd.inflow_idr, 0)::bigint AS "communityLedgerIdr",
              bk.bucket_wib
            FROM buckets bk
            LEFT JOIN nakama_daily nd ON nd.b = bk.bucket_wib
            LEFT JOIN single_daily sd ON sd.b = bk.bucket_wib
            LEFT JOIN comm_daily cd ON cd.b = bk.bucket_wib
            ORDER BY bk.bucket_wib ASC
          ),
          mem_totals AS (
            SELECT
              COALESCE(SUM(net_idr) FILTER (WHERE eff_at >= ${startIso}::timestamptz), 0)::bigint AS net_nakama_idr,
              count(*) FILTER (WHERE eff_at >= ${startIso}::timestamptz)::int AS nakama_paid_count,
              COALESCE(SUM(net_idr) FILTER (WHERE eff_at >= ${prevStartIso}::timestamptz AND eff_at < ${prevCompareEndIso}::timestamptz), 0)::bigint AS prev_net_nakama_idr,
              count(*) FILTER (WHERE eff_at >= ${prevStartIso}::timestamptz AND eff_at < ${prevCompareEndIso}::timestamptz)::int AS prev_nakama_paid_count
            FROM mem_window
          ),
          book_totals AS (
            SELECT
              COALESCE(SUM(net_idr) FILTER (WHERE eff_at >= ${startIso}::timestamptz), 0)::bigint AS single_purchase_net_idr,
              count(*) FILTER (WHERE eff_at >= ${startIso}::timestamptz)::int AS single_purchase_paid_count,
              COALESCE(SUM(net_idr) FILTER (WHERE eff_at >= ${prevStartIso}::timestamptz AND eff_at < ${prevCompareEndIso}::timestamptz), 0)::bigint AS prev_single_purchase_net_idr,
              count(*) FILTER (WHERE eff_at >= ${prevStartIso}::timestamptz AND eff_at < ${prevCompareEndIso}::timestamptz)::int AS prev_book_paid_count
            FROM book_window
          )
          SELECT
            mt.net_nakama_idr,
            mt.nakama_paid_count,
            bt.single_purchase_net_idr,
            bt.single_purchase_paid_count,
            (SELECT GREATEST(COALESCE(SUM(pending_escrow_idr + available_balance_idr + held_for_payout_idr), 0), 0)::bigint FROM wallet_accounts WHERE owner_type = 'community_calendar') AS unpaid_community_ledger_idr,
            mt.prev_net_nakama_idr,
            bt.prev_single_purchase_net_idr,
            (mt.prev_nakama_paid_count + bt.prev_book_paid_count)::int AS prev_paid_count,
            (SELECT COALESCE(json_agg(json_build_object(
              'date', sr.date,
              'nakamaNetIdr', sr."nakamaNetIdr",
              'singlePurchaseNetIdr', sr."singlePurchaseNetIdr",
              'communityLedgerIdr', sr."communityLedgerIdr"
            ) ORDER BY sr.bucket_wib ASC), '[]'::json) FROM series_rows sr) AS series_json
          FROM mem_totals mt
          CROSS JOIN book_totals bt
        `)
      : Promise.resolve(null),

    // Query 6: Latest 10 audit logs (only when permitted; excludes team.* for non-super_admin)
    options.includeAudit
      ? db
          .select()
          .from(adminAuditLogs)
          .where(
            isCallerSuper
              ? undefined
              : sql`${adminAuditLogs.action} NOT LIKE 'team.%'`,
          )
          .orderBy(desc(adminAuditLogs.createdAt), desc(adminAuditLogs.id))
          .limit(10)
      : Promise.resolve([]),
  ]);

  const summaryResult = summaryMeasured.result;
  const dbLatencyMs = summaryMeasured.latencyMs;
  const summary = summaryResult.rows[0];
  const totalUsers = Number(summary?.total_users ?? 0);
  const newUsersInPeriod = Number(summary?.new_users ?? 0);
  const prevNewUsers = Number(summary?.prev_new_users ?? 0);
  const activeReaders = Number(summary?.active_readers ?? 0);
  const validReaders = Number(summary?.valid_readers ?? 0);
  const prevActiveReaders = Number(summary?.prev_active_readers ?? 0);
  const prevValidReaders = Number(summary?.prev_valid_readers ?? 0);
  const validFirstReadRatePercent =
    activeReaders > 0 ? Math.round((validReaders / activeReaders) * 100) : 0;
  const prevValidFirstReadRatePercent =
    prevActiveReaders > 0
      ? Math.round((prevValidReaders / prevActiveReaders) * 100)
      : 0;

  const platformFeeBps = Number(
    summary?.nakama_platform_fee_bps ?? DEFAULT_NAKAMA_PLATFORM_FEE_BPS,
  );
  const creatorPoolBps = Math.max(0, 10_000 - platformFeeBps);
  const creatorPoolRatio = creatorPoolBps / 10_000;
  const creatorPoolRatePercent = Math.round(creatorPoolBps / 10) / 10;

  const slaMap = new Map<string, SlaQueryRow>();
  for (const row of slaResult.rows) {
    slaMap.set(row.queue_key, row);
  }
  const makeSla = (
    key: string,
    label: string,
    targetPath: string,
    requiredPermission: AdminSlaQueueItemDto["requiredPermission"],
  ): AdminSlaQueueItemDto => {
    const row = slaMap.get(key);
    return {
      key,
      label,
      pendingCount: Number(row?.pending_count ?? 0),
      oldestCreatedAt: toIsoOrNull(row?.oldest_created_at),
      ageBuckets: {
        under24h: Number(row?.under_24h ?? 0),
        h24To72h: Number(row?.h24_to_72h ?? 0),
        over72h: Number(row?.over_72h ?? 0),
      },
      targetPath,
      requiredPermission,
    };
  };

  const allSlaQueues: AdminSlaQueueItemDto[] = [
    makeSla(
      "publishers",
      "Verifikasi Penerbit Mitra",
      "/admin/partners?pillar=publishers&status=pending",
      "partners",
    ),
    makeSla(
      "authors",
      "Pengajuan Penulis Resmi",
      "/admin/partners?pillar=authors&status=pending",
      "partners",
    ),
    makeSla(
      "calendars",
      "Kurasi Komunitas Literasi",
      "/admin/partners?pillar=communities&status=pending",
      "partners",
    ),
    makeSla(
      "spots",
      "Sudut Baca & Laporan Lokasi",
      "/admin/spots?filter=pending_review",
      "spots",
    ),
    makeSla(
      "event_reports",
      "Agenda & Laporan Acara",
      "/admin/events?subtab=reports&reportStatus=open",
      "events",
    ),
    makeSla(
      "content_reports",
      "Laporan Moderasi Konten",
      "/admin/moderation?subtab=reports&status=open",
      "moderation",
    ),
    makeSla(
      "drm_appeals",
      "Banding Pembekuan DRM",
      "/admin/drm?suspensionStatus=appeal_pending",
      "drm",
    ),
    makeSla(
      "payout_banks",
      "Verifikasi Rekening Bank Mitra",
      "/admin/payouts?subtab=banks&bankStatus=pending",
      "finance",
    ),
    makeSla(
      "payout_disbursements",
      "Antrean Pencairan Dana (WD)",
      "/admin/payouts?subtab=disbursements&disbursementStatus=pending",
      "finance",
    ),
  ];

  // Filter SLA queues strictly to the caller's granular permissions so no cross-division counts leak.
  const slaQueues = allSlaQueues.filter((queue) =>
    canViewSlaQueueKey(options.callerRole, queue.key),
  );

  const finRow = financeResult?.rows[0] ?? null;
  const netNakamaRevenueIdr = Number(finRow?.net_nakama_idr ?? 0);
  const finance = finRow
    ? {
        netNakamaRevenueIdr,
        creatorPoolIdr: Math.round(netNakamaRevenueIdr * creatorPoolRatio),
        creatorPoolRatePercent,
        singlePurchaseNetRevenueIdr: Number(
          finRow.single_purchase_net_idr ?? 0,
        ),
        unpaidCommunityLedgerIdr: Number(
          finRow.unpaid_community_ledger_idr ?? 0,
        ),
        paidOrdersCount:
          Number(finRow.nakama_paid_count ?? 0) +
          Number(finRow.single_purchase_paid_count ?? 0),
      }
    : null;

  const revenueSeries: AdminDashboardRevenuePointDto[] | null = finRow
    ? (finRow.series_json ?? []).map((pt) => {
        const nakamaNetIdr = Number(pt.nakamaNetIdr ?? 0);
        return {
          date: pt.date,
          nakamaNetIdr,
          creatorPoolIdr: Math.round(nakamaNetIdr * creatorPoolRatio),
          singlePurchaseNetIdr: Number(pt.singlePurchaseNetIdr ?? 0),
          communityLedgerIdr: Number(pt.communityLedgerIdr ?? 0),
        };
      })
    : null;

  const readingGrowth: AdminDashboardReadingPointDto[] =
    readingSeriesResult.rows.map((row) => ({
      date: row.bucket_label,
      newUsers: Number(row.new_users ?? 0),
      activeReaders: Number(row.active_readers ?? 0),
      validSessions: Number(row.valid_sessions ?? 0),
      prevActiveReaders: Number(row.prev_active_readers ?? 0),
    }));

  const appTrafficSeries: AdminDashboardAppTrafficPointDto[] =
    readingSeriesResult.rows.map((row) => ({
      date: row.bucket_label,
      guestVisitors: Number(row.guest_visitors ?? 0),
      signedInActive: Number(row.signed_in_active ?? 0),
      guestConversions: Number(row.guest_conversions ?? 0),
      prevTotalVisitors: Number(row.prev_total_visitors ?? 0),
    }));

  const funnelRegistered = totalUsers;
  const funnelVerified = Math.min(
    funnelRegistered,
    Number(summary?.funnel_verified ?? 0),
  );
  const funnelStarted = Math.min(
    funnelRegistered,
    Number(summary?.funnel_started_reading ?? 0),
  );
  const funnelValid = Math.min(
    funnelStarted,
    Number(summary?.funnel_valid_read ?? 0),
  );
  const funnelConverted = Math.min(
    funnelRegistered,
    Number(summary?.funnel_converted ?? 0),
  );
  const toFunnelPct = (count: number) =>
    funnelRegistered > 0 ? Math.round((count / funnelRegistered) * 100) : 0;

  const funnel: AdminDashboardFunnelStepDto[] = [
    {
      step: "registered",
      label: "Terdaftar",
      count: funnelRegistered,
      conversionPercent: funnelRegistered > 0 ? 100 : 0,
    },
    {
      step: "verified",
      label: "Email Terverifikasi",
      count: funnelVerified,
      conversionPercent: toFunnelPct(funnelVerified),
    },
    {
      step: "started_reading",
      label: "Mulai Membaca",
      count: funnelStarted,
      conversionPercent: toFunnelPct(funnelStarted),
    },
    {
      step: "valid_read",
      label: "Sesi Baca Valid",
      count: funnelValid,
      conversionPercent: toFunnelPct(funnelValid),
    },
    {
      step: "converted",
      label: "Nakama / Pembeli Buku",
      count: funnelConverted,
      conversionPercent: toFunnelPct(funnelConverted),
    },
  ];

  const catalogMap = new Map<string, CatalogBreakdownRow>();
  for (const row of catalogResult.rows) {
    catalogMap.set(row.policy, row);
  }
  const catalogBreakdown: AdminDashboardCatalogBreakdownDto[] =
    CATALOG_POLICY_META.map(({ policy, label }) => {
      const row = catalogMap.get(policy);
      return {
        policy,
        label,
        bookCount: Number(row?.book_count ?? 0),
        validReadMinutes: Number(row?.valid_read_minutes ?? 0),
      };
    });

  const recentAuditLogs =
    recentAuditRows.length > 0
      ? await hydrateAuditLogs(recentAuditRows, {
          callerRole: options.callerRole,
        })
      : [];

  const hasMidtransServerKey = Boolean(env.MIDTRANS_SERVER_KEY);
  const hasMidtransClientKey = Boolean(env.MIDTRANS_CLIENT_KEY);
  const hasFullMidtrans = hasMidtransServerKey && hasMidtransClientKey;
  const hasPartialMidtrans = hasMidtransServerKey !== hasMidtransClientKey;

  let paymentStatus: AdminServiceHealthItemDto["status"];
  let paymentDetail: string;
  if (hasFullMidtrans && env.MIDTRANS_ENV === "production") {
    paymentStatus = "healthy";
    paymentDetail = "Mode Produksi aktif";
  } else if (hasPartialMidtrans) {
    paymentStatus = "degraded";
    paymentDetail = "Kunci Midtrans tidak lengkap (server/client key)";
  } else if (hasFullMidtrans) {
    paymentStatus = env.NODE_ENV === "production" ? "degraded" : "dev_fallback";
    paymentDetail =
      env.NODE_ENV === "production"
        ? "Mode Sandbox aktif di produksi"
        : "Mode Sandbox aktif";
  } else {
    paymentStatus = env.NODE_ENV === "production" ? "degraded" : "unconfigured";
    paymentDetail = "Belum dikonfigurasi (simulasi lokal)";
  }

  const emailHealth = getEmailDeliveryHealth();
  const storageHealth = getStorageDriverHealth();
  const workerCtx = getWorkerContext();
  const hasHttpsWeb = env.WEB_URL.startsWith("https://");
  const hasCookieDomain = Boolean(env.COOKIE_DOMAIN);

  // 1. Database & Hyperdrive
  let databaseStatus: AdminServiceHealthItemDto["status"] = "healthy";
  let databaseDetail = `PostgreSQL terhubung (${dbLatencyMs} ms)`;
  if (workerCtx?.hyperdriveFreshUrl) {
    if (workerCtx.hasHyperdriveCached) {
      databaseStatus = "healthy";
      databaseDetail = `Neon + Hyperdrive Fresh/Cached (${dbLatencyMs} ms)`;
    } else {
      databaseStatus = env.isProduction ? "degraded" : "healthy";
      databaseDetail = `Neon + Hyperdrive Fresh tanpa cache (${dbLatencyMs} ms)`;
    }
  }

  // 2. Cloudflare Workers API Runtime
  let workersStatus: AdminServiceHealthItemDto["status"];
  let workersDetail: string;
  if (workerCtx) {
    const hasWaitUntil = typeof workerCtx.waitUntil === "function";
    if (
      hasWaitUntil &&
      (!env.isProduction || (hasCookieDomain && hasHttpsWeb))
    ) {
      workersStatus = "healthy";
      workersDetail = env.COOKIE_DOMAIN
        ? `Workers aktif · waitUntil siap (${env.COOKIE_DOMAIN})`
        : "Workers aktif · waitUntil siap";
    } else {
      workersStatus = "degraded";
      workersDetail =
        "Konfigurasi Workers atau COOKIE_DOMAIN produksi belum lengkap";
    }
  } else if (env.isProduction) {
    workersStatus = hasCookieDomain && hasHttpsWeb ? "healthy" : "degraded";
    workersDetail = hasCookieDomain
      ? `Runtime Node produksi (${env.COOKIE_DOMAIN})`
      : "COOKIE_DOMAIN belum diset di produksi";
  } else {
    workersStatus = "dev_fallback";
    workersDetail = "Runtime Node.js lokal (non-Workers)";
  }

  // 3. Storage (Cloudflare R2 + CDN Public Domain)
  let resolvedStorageStatus: AdminServiceHealthItemDto["status"] =
    storageHealth.status;
  let resolvedStorageDetail = storageHealth.detail;
  if (storageHealth.status === "healthy") {
    if (env.R2_PUBLIC_DOMAIN) {
      const publicHost = new URL(env.R2_PUBLIC_DOMAIN).host;
      resolvedStorageDetail = `${storageHealth.detail} · ${publicHost}`;
    } else if (env.isProduction) {
      resolvedStorageStatus = "degraded";
      resolvedStorageDetail = `${storageHealth.detail} tanpa R2_PUBLIC_DOMAIN`;
    }
  }

  // 5. Google OAuth
  const hasGoogleId = Boolean(env.GOOGLE_CLIENT_ID);
  const hasGoogleSecret = Boolean(env.GOOGLE_CLIENT_SECRET);
  let oauthStatus: AdminServiceHealthItemDto["status"];
  let oauthDetail: string;
  if (hasGoogleId && hasGoogleSecret) {
    oauthStatus = "healthy";
    oauthDetail = "Google OAuth aktif";
  } else if (hasGoogleId !== hasGoogleSecret) {
    oauthStatus = "degraded";
    oauthDetail = "Kredensial Google OAuth tidak lengkap";
  } else if (env.isProduction && !env.enableEmailPasswordAuth) {
    oauthStatus = "degraded";
    oauthDetail = "Google OAuth belum dikonfigurasi di produksi";
  } else {
    oauthStatus = "unconfigured";
    oauthDetail = "Belum dikonfigurasi (mode email lokal)";
  }

  // 7. Bank Account Encryption Key
  const hasBankKey = Boolean(
    env.BANK_ENCRYPTION_KEY && env.BANK_ENCRYPTION_KEY.length >= 32,
  );
  let bankCryptoStatus: AdminServiceHealthItemDto["status"];
  let bankCryptoDetail: string;
  if (hasBankKey) {
    bankCryptoStatus = "healthy";
    bankCryptoDetail = "Kunci AES-256 rekening mitra aktif";
  } else if (env.isProduction) {
    bankCryptoStatus = "degraded";
    bankCryptoDetail = "BANK_ENCRYPTION_KEY belum dikonfigurasi di produksi";
  } else {
    bankCryptoStatus = "dev_fallback";
    bankCryptoDetail = "Memakai turunan kunci lokal (dev)";
  }

  // 8. Telemetry Presence & Retention
  const lastPresenceIso = toIsoOrNull(summary?.last_presence_at);
  let telemetryStatus: AdminServiceHealthItemDto["status"];
  let telemetryDetail: string;
  if (env.isProduction && !hasCookieDomain) {
    telemetryStatus = "degraded";
    telemetryDetail = "COOKIE_DOMAIN belum diset untuk cookie tamu produksi";
  } else if (lastPresenceIso) {
    const ageMin = Math.max(
      0,
      Math.floor(
        (now.getTime() - new Date(lastPresenceIso).getTime()) / 60_000,
      ),
    );
    const freshness =
      ageMin < 1
        ? "baru saja"
        : ageMin < 60
          ? `${ageMin} mnt lalu`
          : ageMin < 1440
            ? `${Math.floor(ageMin / 60)} jam lalu`
            : `${Math.floor(ageMin / 1440)} hari lalu`;
    telemetryStatus = "healthy";
    telemetryDetail = `Aktif · ping terakhir ${freshness}`;
  } else {
    telemetryStatus = "healthy";
    telemetryDetail = "Siap menerima kunjungan app pertama";
  }

  const serviceHealth: AdminServiceHealthItemDto[] = [
    {
      key: "database",
      label: "PostgreSQL & Hyperdrive",
      status: databaseStatus,
      detail: databaseDetail,
    },
    {
      key: "workers_runtime",
      label: "Cloudflare Workers API",
      status: workersStatus,
      detail: workersDetail,
    },
    {
      key: "storage",
      label: "Penyimpanan Media (R2)",
      status: resolvedStorageStatus,
      detail: resolvedStorageDetail,
    },
    {
      key: "email",
      label: "Layanan Email OTP",
      status: emailHealth.status,
      detail: emailHealth.detail,
    },
    {
      key: "oauth",
      label: "Autentikasi Google OAuth",
      status: oauthStatus,
      detail: oauthDetail,
    },
    {
      key: "payment",
      label: "Gateway Midtrans",
      status: paymentStatus,
      detail: paymentDetail,
    },
    {
      key: "bank_crypto",
      label: "Enkripsi Rekening Mitra",
      status: bankCryptoStatus,
      detail: bankCryptoDetail,
    },
    {
      key: "telemetry",
      label: "Telemetri Pengunjung & Retensi",
      status: telemetryStatus,
      detail: telemetryDetail,
    },
  ];

  return {
    period,
    generatedAt: now.toISOString(),
    northStar: {
      totalUsers,
      newUsersInPeriod,
      activeReadersInPeriod: activeReaders,
      validFirstReadRatePercent,
      activeNakamaMembers: Number(summary?.active_nakama ?? 0),
      publishedBooksCount: Number(summary?.published_books ?? 0),
    },
    appTraffic: {
      totalAppVisitorsInPeriod: Number(summary?.total_app_visitors ?? 0),
      guestVisitorsInPeriod: Number(summary?.guest_visitors ?? 0),
      newGuestVisitorsInPeriod: Number(summary?.new_guest_visitors ?? 0),
      returningGuestVisitorsInPeriod: Number(
        summary?.returning_guest_visitors ?? 0,
      ),
      signedInActiveInPeriod: Number(summary?.signed_in_active ?? 0),
      guestToAccountConversionsInPeriod: Number(
        summary?.guest_conversions ?? 0,
      ),
      prevTotalAppVisitorsInPeriod: Number(
        summary?.prev_total_app_visitors ?? 0,
      ),
      prevGuestVisitorsInPeriod: Number(summary?.prev_guest_visitors ?? 0),
      prevSignedInActiveInPeriod: Number(summary?.prev_signed_in_active ?? 0),
      lastPresenceAt: lastPresenceIso,
    },
    previousPeriod: {
      newUsersInPeriod: prevNewUsers,
      activeReadersInPeriod: prevActiveReaders,
      validFirstReadRatePercent: prevValidFirstReadRatePercent,
      netNakamaRevenueIdr: finRow
        ? Number(finRow.prev_net_nakama_idr ?? 0)
        : null,
      singlePurchaseNetRevenueIdr: finRow
        ? Number(finRow.prev_single_purchase_net_idr ?? 0)
        : null,
      paidOrdersCount: finRow ? Number(finRow.prev_paid_count ?? 0) : null,
    },
    finance,
    series: {
      readingGrowth,
      appTraffic: appTrafficSeries,
      revenue: revenueSeries,
    },
    funnel,
    catalogBreakdown,
    slaQueues,
    recentAuditLogs,
    serviceHealth,
  };
}

export async function listAdminStaffMembers(): Promise<AdminStaffMemberDto[]> {
  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      username: user.username,
      image: user.image,
      role: user.role,
      emailVerified: user.emailVerified,
      banned: user.banned,
      banExpires: user.banExpires,
      updatedAt: user.updatedAt,
      createdAt: user.createdAt,
    })
    .from(user)
    .where(ne(user.role, DEFAULT_ROLE))
    .orderBy(desc(user.updatedAt), desc(user.id));

  const staffRows = rows.filter((row) => hasStaffAccess(row.role));
  if (staffRows.length === 0) return [];

  const staffIds = staffRows.map((row) => row.id);
  const now = new Date();
  const sessionStats = await db
    .select({
      userId: session.userId,
      activeCount: sql<number>`count(*)::int`,
      lastSessionAt: sql<Date | string | null>`max(${session.updatedAt})`,
    })
    .from(session)
    .where(and(inArray(session.userId, staffIds), gt(session.expiresAt, now)))
    .groupBy(session.userId);

  const sessionMap = new Map(sessionStats.map((s) => [s.userId, s]));

  return staffRows.map((row) => {
    const stat = sessionMap.get(row.id);
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      username: row.username ?? null,
      image: row.image ?? null,
      role: row.role || DEFAULT_ROLE,
      roles: extractStaffRoles(row.role),
      emailVerified: row.emailVerified,
      banned: isUserActivelyBanned({
        banned: row.banned,
        banExpires: row.banExpires,
      }),
      banExpires: row.banExpires ? row.banExpires.toISOString() : null,
      activeSessionsCount: Number(stat?.activeCount ?? 0),
      lastSessionAt: toIsoOrNull(stat?.lastSessionAt),
      updatedAt: row.updatedAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
    };
  });
}

export async function searchUsersForStaffAssignment(
  q: string | undefined,
  limit: number,
): Promise<AdminStaffMemberDto[]> {
  const trimmed = q?.trim();
  const pattern = trimmed ? `%${escapeLikePattern(trimmed)}%` : null;
  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      username: user.username,
      image: user.image,
      role: user.role,
      emailVerified: user.emailVerified,
      banned: user.banned,
      banExpires: user.banExpires,
      updatedAt: user.updatedAt,
      createdAt: user.createdAt,
    })
    .from(user)
    .where(
      pattern
        ? or(
            ilike(user.name, pattern),
            ilike(user.email, pattern),
            ilike(user.username, pattern),
          )
        : undefined,
    )
    .orderBy(desc(user.createdAt), desc(user.id))
    .limit(limit);

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    username: row.username ?? null,
    image: row.image ?? null,
    role: row.role || DEFAULT_ROLE,
    roles: extractStaffRoles(row.role),
    emailVerified: row.emailVerified,
    banned: isUserActivelyBanned({
      banned: row.banned,
      banExpires: row.banExpires,
    }),
    banExpires: row.banExpires ? row.banExpires.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function updateStaffRoles(
  actor: {
    id: string;
    name?: string | null;
    email?: string | null;
    role: string;
  },
  targetUserId: string,
  input: AdminUpdateStaffRolesInput,
  reqMeta: { reqId?: string | null; ipAddress?: string | null },
): Promise<AdminStaffMemberDto> {
  const uniqueNextRoles = [...new Set(input.roles)].sort();
  const nextRoleString =
    uniqueNextRoles.length > 0 ? uniqueNextRoles.join(",") : DEFAULT_ROLE;

  const updated = await db.transaction(async (tx) => {
    // Serialize all super_admin role mutations across concurrent requests.
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext('anzabook:super_admin_roles'))`,
    );

    // Re-read actor inside the advisory lock to defeat stale-actor TOCTOU races.
    const [freshActor] = await tx
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        banned: user.banned,
        banExpires: user.banExpires,
      })
      .from(user)
      .where(eq(user.id, actor.id))
      .limit(1);

    if (
      !freshActor ||
      isUserActivelyBanned(freshActor) ||
      !roleHasPermission(freshActor.role, { team: ["manage"] })
    ) {
      throw new HttpError(
        403,
        "FORBIDDEN",
        "Akses pengelolaan tim internal Anda tidak lagi aktif.",
      );
    }

    const [target] = await tx
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        username: user.username,
        image: user.image,
        role: user.role,
        emailVerified: user.emailVerified,
        banned: user.banned,
        banExpires: user.banExpires,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      })
      .from(user)
      .where(eq(user.id, targetUserId))
      .for("no key update")
      .limit(1);

    if (!target) {
      throw new HttpError(
        404,
        "USER_NOT_FOUND",
        "Akun pengguna tidak ditemukan.",
      );
    }

    const previousStaffRoles = extractStaffRoles(target.role);
    const currentSorted = [...new Set(previousStaffRoles)].sort().join(",");
    const nextComparable =
      uniqueNextRoles.length > 0 ? uniqueNextRoles.join(",") : "";
    if (currentSorted === nextComparable) {
      return target;
    }

    const targetIsBanned = isUserActivelyBanned({
      banned: target.banned,
      banExpires: target.banExpires,
    });
    const isAddingNewRole = uniqueNextRoles.some(
      (r) => !previousStaffRoles.includes(r),
    );

    if (uniqueNextRoles.length > 0 && targetIsBanned) {
      throw new HttpError(
        409,
        "TARGET_USER_BANNED",
        "Akun yang sedang diblokir tidak dapat diberi peran staf internal. Pulihkan blokir akun terlebih dahulu.",
      );
    }

    if (
      uniqueNextRoles.length > 0 &&
      isAddingNewRole &&
      !target.emailVerified
    ) {
      throw new HttpError(
        409,
        "TARGET_EMAIL_UNVERIFIED",
        "Email pengguna harus terverifikasi terlebih dahulu sebelum diberikan peran staf internal.",
      );
    }

    const targetWasSuper = isSuperAdminRole(target.role);
    const targetWillBeSuper = isSuperAdminRole(nextRoleString);

    // Hard anti-self-lockout guard: a super_admin cannot strip their own super_admin privilege.
    if (actor.id === target.id && targetWasSuper && !targetWillBeSuper) {
      throw new HttpError(
        400,
        "SELF_LOCKOUT_PREVENTED",
        "Anda tidak dapat mencabut peran Super Admin dari akun Anda sendiri.",
      );
    }

    // Ensure at least one active (non-banned) super_admin/admin remains across the system.
    if (targetWasSuper && !targetWillBeSuper) {
      const allStaff = await tx
        .select({
          id: user.id,
          role: user.role,
          banned: user.banned,
          banExpires: user.banExpires,
        })
        .from(user)
        .where(ne(user.role, DEFAULT_ROLE));
      const remainingSuperAdmins = allStaff.filter(
        (row) =>
          row.id !== target.id &&
          isSuperAdminRole(row.role) &&
          !isUserActivelyBanned({
            banned: row.banned,
            banExpires: row.banExpires,
          }),
      );
      if (remainingSuperAdmins.length === 0) {
        throw new HttpError(
          400,
          "LAST_SUPER_ADMIN_REQUIRED",
          "Minimal satu akun Super Admin aktif (tidak diblokir) harus tetap dipertahankan.",
        );
      }
    }

    const [row] = await tx
      .update(user)
      .set({
        role: nextRoleString,
        updatedAt: new Date(),
      })
      .where(eq(user.id, target.id))
      .returning({
        id: user.id,
        name: user.name,
        email: user.email,
        username: user.username,
        image: user.image,
        role: user.role,
        emailVerified: user.emailVerified,
        banned: user.banned,
        banExpires: user.banExpires,
        updatedAt: user.updatedAt,
        createdAt: user.createdAt,
      });

    // Automatically revoke active sessions when all staff roles are stripped or super_admin is demoted.
    const shouldRevokeSessions =
      (previousStaffRoles.length > 0 && uniqueNextRoles.length === 0) ||
      (targetWasSuper && !targetWillBeSuper);
    let revokedSessionsCount = 0;
    if (shouldRevokeSessions) {
      const deletedSessions = await tx
        .delete(session)
        .where(eq(session.userId, target.id))
        .returning({ id: session.id });
      revokedSessionsCount = deletedSessions.length;
    }

    await recordAdminAudit(
      {
        actorUserId: freshActor.id,
        actorName: freshActor.name ?? actor.name ?? null,
        actorEmail: freshActor.email ?? actor.email ?? null,
        actorRole: freshActor.role || actor.role,
        action: "team.roles.update",
        targetType: "user",
        targetId: target.id,
        reason: input.reason,
        metadata: {
          beforeRole: target.role,
          afterRole: nextRoleString,
          targetEmail: target.email,
          sessionsRevoked: shouldRevokeSessions,
          revokedSessionsCount,
        },
        reqId: reqMeta.reqId,
        ipAddress: reqMeta.ipAddress,
      },
      tx,
    );

    return row!;
  });

  return {
    id: updated.id,
    name: updated.name,
    email: updated.email,
    username: updated.username ?? null,
    image: updated.image ?? null,
    role: updated.role || DEFAULT_ROLE,
    roles: extractStaffRoles(updated.role),
    emailVerified: updated.emailVerified,
    banned: isUserActivelyBanned({
      banned: updated.banned,
      banExpires: updated.banExpires,
    }),
    banExpires: updated.banExpires ? updated.banExpires.toISOString() : null,
    updatedAt: updated.updatedAt.toISOString(),
    createdAt: updated.createdAt.toISOString(),
  };
}
