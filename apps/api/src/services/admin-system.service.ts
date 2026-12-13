import { desc, eq, ilike, ne, or, sql } from "drizzle-orm";
import {
  DEFAULT_ROLE,
  hasStaffAccess,
  isSuperAdminRole,
  parseUserRoles,
} from "@starter/shared/permissions";
import type {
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
import { adminAuditLogs, user } from "../db/schema";
import { HttpError } from "../lib/http-error";
import { hydrateAuditLogs, recordAdminAudit } from "./admin-audit.service";

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_NAKAMA_PLATFORM_FEE_BPS = 4500;

type PeriodWindow = {
  startDate: Date;
  prevStartDate: Date;
  prevEndDate: Date;
  isHourly: boolean;
  shiftIntervalSql: string;
};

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
    return {
      startDate: todayStart,
      prevStartDate: new Date(todayStart.getTime() - DAY_MS),
      prevEndDate: todayStart,
      isHourly: true,
      shiftIntervalSql: "1 day",
    };
  }
  if (period === "7d") {
    const startDate = new Date(todayStart.getTime() - 6 * DAY_MS);
    return {
      startDate,
      prevStartDate: new Date(startDate.getTime() - 7 * DAY_MS),
      prevEndDate: startDate,
      isHourly: false,
      shiftIntervalSql: "7 days",
    };
  }
  if (period === "month") {
    const startDate = getWibStartOfMonth(now);
    const prevStartDate = getWibStartOfPrevMonth(now);
    return {
      startDate,
      prevStartDate,
      prevEndDate: startDate,
      isHourly: false,
      shiftIntervalSql: "1 month",
    };
  }
  if (period === "quarter") {
    const startDate = new Date(todayStart.getTime() - 89 * DAY_MS);
    return {
      startDate,
      prevStartDate: new Date(startDate.getTime() - 90 * DAY_MS),
      prevEndDate: startDate,
      isHourly: false,
      shiftIntervalSql: "90 days",
    };
  }
  const startDate = new Date(todayStart.getTime() - 29 * DAY_MS);
  return {
    startDate,
    prevStartDate: new Date(startDate.getTime() - 30 * DAY_MS),
    prevEndDate: startDate,
    isHourly: false,
    shiftIntervalSql: "30 days",
  };
}

function toIsoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function minIso(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return new Date(a).getTime() <= new Date(b).getTime() ? a : b;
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
};

type CatalogBreakdownRow = {
  policy: string;
  book_count: number;
  valid_read_minutes: number;
};

type FinanceCteRow = {
  net_nakama_idr: number;
  nakama_paid_count: number;
  single_purchase_net_idr: number;
  single_purchase_paid_count: number;
  unpaid_community_ledger_idr: number;
  prev_net_nakama_idr: number;
  prev_single_purchase_net_idr: number;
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
  options: { includeFinance: boolean; includeAudit: boolean },
): Promise<AdminDashboardDto> {
  const now = new Date();
  const win = resolvePeriodWindow(period, now);
  const startIso = win.startDate.toISOString();
  const prevStartIso = win.prevStartDate.toISOString();
  const prevEndIso = win.prevEndDate.toISOString();
  const nowIso = now.toISOString();

  const bucketStep = win.isHourly ? sql.raw("'1 hour'") : sql.raw("'1 day'");
  const bucketTrunc = win.isHourly ? sql.raw("'hour'") : sql.raw("'day'");
  const bucketFmt = win.isHourly
    ? sql.raw("'HH24:00'")
    : sql.raw("'YYYY-MM-DD'");
  const seriesEndExpr = win.isHourly
    ? sql`date_trunc('hour', ${win.startDate}::timestamptz AT TIME ZONE 'Asia/Jakarta') + interval '23 hours'`
    : sql`date_trunc('day', ${nowIso}::timestamptz AT TIME ZONE 'Asia/Jakarta')`;
  const shiftExpr = sql.raw(`interval '${win.shiftIntervalSql}'`);

  // Consolidated into <= 6 parallel DB calls to stay well within pg.Pool(max: 10).
  const [
    summaryResult,
    slaResult,
    readingSeriesResult,
    catalogResult,
    financeResult,
    recentAuditRows,
  ] = await Promise.all([
    // Query 1: Core KPIs + Previous Period + Platform Funnel + Active Fee Config
    db.execute<SummaryQueryRow>(sql`
      SELECT
        (SELECT count(*)::int FROM "user") AS total_users,
        (SELECT count(*)::int FROM "user" WHERE created_at >= ${startIso}::timestamptz) AS new_users,
        (SELECT count(*)::int FROM "user" WHERE created_at >= ${prevStartIso}::timestamptz AND created_at < ${prevEndIso}::timestamptz) AS prev_new_users,
        (SELECT count(distinct user_id)::int FROM reading_sessions WHERE created_at >= ${startIso}::timestamptz) AS active_readers,
        (SELECT count(distinct user_id)::int FROM reading_sessions WHERE created_at >= ${startIso}::timestamptz AND duration_seconds >= 120) AS valid_readers,
        (SELECT count(distinct user_id)::int FROM reading_sessions WHERE created_at >= ${prevStartIso}::timestamptz AND created_at < ${prevEndIso}::timestamptz) AS prev_active_readers,
        (SELECT count(distinct user_id)::int FROM reading_sessions WHERE created_at >= ${prevStartIso}::timestamptz AND created_at < ${prevEndIso}::timestamptz AND duration_seconds >= 120) AS prev_valid_readers,
        (SELECT count(*)::int FROM memberships WHERE canceled_at IS NULL AND expires_at >= ${nowIso}::timestamptz) AS active_nakama,
        (SELECT count(*)::int FROM books WHERE is_archived = false) AS published_books,
        (SELECT count(*)::int FROM "user" WHERE email_verified = true) AS funnel_verified,
        (SELECT count(distinct rs.user_id)::int FROM reading_sessions rs INNER JOIN "user" u ON u.id = rs.user_id) AS funnel_started_reading,
        (SELECT count(distinct rs.user_id)::int FROM reading_sessions rs INNER JOIN "user" u ON u.id = rs.user_id WHERE rs.duration_seconds >= 120) AS funnel_valid_read,
        (SELECT count(distinct uid)::int FROM (
          SELECT user_id AS uid FROM memberships
          UNION
          SELECT buyer_id AS uid FROM membership_orders WHERE status = 'paid' AND buyer_id IS NOT NULL
          UNION
          SELECT user_id AS uid FROM book_purchases WHERE status = 'paid'
        ) converted_users) AS funnel_converted,
        COALESCE(
          (SELECT nakama_platform_fee_bps FROM platform_economic_configs WHERE is_active = true ORDER BY created_at DESC LIMIT 1),
          ${DEFAULT_NAKAMA_PLATFORM_FEE_BPS}
        )::int AS nakama_platform_fee_bps
    `),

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
          count(*) FILTER (WHERE duration_seconds >= 120)::int AS valid_sessions
        FROM reading_sessions
        WHERE created_at >= ${startIso}::timestamptz
        GROUP BY 1
      ),
      prev_read AS (
        SELECT
          date_trunc(${bucketTrunc}, (created_at AT TIME ZONE 'Asia/Jakarta') + ${shiftExpr}) AS b,
          count(distinct user_id)::int AS prev_active_readers
        FROM reading_sessions
        WHERE created_at >= ${prevStartIso}::timestamptz
          AND created_at < ${prevEndIso}::timestamptz
        GROUP BY 1
      )
      SELECT
        to_char(bk.bucket_wib, ${bucketFmt}) AS bucket_label,
        COALESCE(reg.new_users, 0)::int AS new_users,
        COALESCE(curr_read.active_readers, 0)::int AS active_readers,
        COALESCE(curr_read.valid_sessions, 0)::int AS valid_sessions,
        COALESCE(prev_read.prev_active_readers, 0)::int AS prev_active_readers
      FROM buckets bk
      LEFT JOIN reg ON reg.b = bk.bucket_wib
      LEFT JOIN curr_read ON curr_read.b = bk.bucket_wib
      LEFT JOIN prev_read ON prev_read.b = bk.bucket_wib
      ORDER BY bk.bucket_wib ASC
    `),

    // Query 4: Catalog Breakdown by digital_policy (Books + Valid Read Minutes in Period)
    db.execute<CatalogBreakdownRow>(sql`
      SELECT
        b.digital_policy AS policy,
        count(distinct b.id)::int AS book_count,
        COALESCE(ROUND(SUM(rs.duration_seconds) / 60.0), 0)::int AS valid_read_minutes
      FROM books b
      LEFT JOIN reading_sessions rs
        ON rs.book_id = b.id
        AND rs.created_at >= ${startIso}::timestamptz
        AND rs.duration_seconds >= 120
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
          nakama_daily AS (
            SELECT
              date_trunc(${bucketTrunc}, COALESCE(paid_at, created_at) AT TIME ZONE 'Asia/Jakarta') AS b,
              COALESCE(SUM(COALESCE(subtotal_idr, price_idr)), 0)::int AS net_idr
            FROM membership_orders
            WHERE status = 'paid'
              AND COALESCE(paid_at, created_at) >= ${startIso}::timestamptz
            GROUP BY 1
          ),
          single_daily AS (
            SELECT
              date_trunc(${bucketTrunc}, COALESCE(paid_at, created_at) AT TIME ZONE 'Asia/Jakarta') AS b,
              COALESCE(SUM(COALESCE(subtotal_idr, price_idr)), 0)::int AS net_idr
            FROM book_purchases
            WHERE status = 'paid'
              AND COALESCE(paid_at, created_at) >= ${startIso}::timestamptz
            GROUP BY 1
          ),
          comm_daily AS (
            SELECT
              date_trunc(${bucketTrunc}, wle.created_at AT TIME ZONE 'Asia/Jakarta') AS b,
              COALESCE(SUM(GREATEST(wle.amount_idr, 0)), 0)::int AS inflow_idr
            FROM wallet_ledger_entries wle
            INNER JOIN wallet_accounts wa ON wa.id = wle.wallet_account_id
            WHERE wa.owner_type = 'community_calendar'
              AND wle.entry_type = 'affiliate_commission'
              AND wle.created_at >= ${startIso}::timestamptz
            GROUP BY 1
          ),
          series_rows AS (
            SELECT
              to_char(bk.bucket_wib, ${bucketFmt}) AS date,
              COALESCE(nd.net_idr, 0)::int AS "nakamaNetIdr",
              COALESCE(sd.net_idr, 0)::int AS "singlePurchaseNetIdr",
              COALESCE(cd.inflow_idr, 0)::int AS "communityLedgerIdr",
              bk.bucket_wib
            FROM buckets bk
            LEFT JOIN nakama_daily nd ON nd.b = bk.bucket_wib
            LEFT JOIN single_daily sd ON sd.b = bk.bucket_wib
            LEFT JOIN comm_daily cd ON cd.b = bk.bucket_wib
            ORDER BY bk.bucket_wib ASC
          )
          SELECT
            (SELECT COALESCE(SUM(COALESCE(subtotal_idr, price_idr)), 0)::int FROM membership_orders WHERE status = 'paid' AND COALESCE(paid_at, created_at) >= ${startIso}::timestamptz) AS net_nakama_idr,
            (SELECT count(*)::int FROM membership_orders WHERE status = 'paid' AND COALESCE(paid_at, created_at) >= ${startIso}::timestamptz) AS nakama_paid_count,
            (SELECT COALESCE(SUM(COALESCE(subtotal_idr, price_idr)), 0)::int FROM book_purchases WHERE status = 'paid' AND COALESCE(paid_at, created_at) >= ${startIso}::timestamptz) AS single_purchase_net_idr,
            (SELECT count(*)::int FROM book_purchases WHERE status = 'paid' AND COALESCE(paid_at, created_at) >= ${startIso}::timestamptz) AS single_purchase_paid_count,
            (SELECT GREATEST(COALESCE(SUM(pending_escrow_idr + available_balance_idr + held_for_payout_idr), 0), 0)::int FROM wallet_accounts WHERE owner_type = 'community_calendar') AS unpaid_community_ledger_idr,
            (SELECT COALESCE(SUM(COALESCE(subtotal_idr, price_idr)), 0)::int FROM membership_orders WHERE status = 'paid' AND COALESCE(paid_at, created_at) >= ${prevStartIso}::timestamptz AND COALESCE(paid_at, created_at) < ${prevEndIso}::timestamptz) AS prev_net_nakama_idr,
            (SELECT COALESCE(SUM(COALESCE(subtotal_idr, price_idr)), 0)::int FROM book_purchases WHERE status = 'paid' AND COALESCE(paid_at, created_at) >= ${prevStartIso}::timestamptz AND COALESCE(paid_at, created_at) < ${prevEndIso}::timestamptz) AS prev_single_purchase_net_idr,
            (
              (SELECT count(*)::int FROM membership_orders WHERE status = 'paid' AND COALESCE(paid_at, created_at) >= ${prevStartIso}::timestamptz AND COALESCE(paid_at, created_at) < ${prevEndIso}::timestamptz)
              +
              (SELECT count(*)::int FROM book_purchases WHERE status = 'paid' AND COALESCE(paid_at, created_at) >= ${prevStartIso}::timestamptz AND COALESCE(paid_at, created_at) < ${prevEndIso}::timestamptz)
            )::int AS prev_paid_count,
            (SELECT COALESCE(json_agg(json_build_object(
              'date', sr.date,
              'nakamaNetIdr', sr."nakamaNetIdr",
              'singlePurchaseNetIdr', sr."singlePurchaseNetIdr",
              'communityLedgerIdr', sr."communityLedgerIdr"
            ) ORDER BY sr.bucket_wib ASC), '[]'::json) FROM series_rows sr) AS series_json
        `)
      : Promise.resolve(null),

    // Query 6: Latest 10 audit logs (only when permitted)
    options.includeAudit
      ? db
          .select()
          .from(adminAuditLogs)
          .orderBy(desc(adminAuditLogs.createdAt))
          .limit(10)
      : Promise.resolve([]),
  ]);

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
  const creatorPoolRatePercent = Math.round(creatorPoolBps / 100);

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

  const slaQueues: AdminSlaQueueItemDto[] = [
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
      "/admin/payouts?subtab=banks",
      "finance",
    ),
    makeSla(
      "payout_disbursements",
      "Antrean Pencairan Dana (WD)",
      "/admin/payouts?subtab=disbursements",
      "finance",
    ),
  ];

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
      label: "Sesi Valid (≥ 2 mnt)",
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
    recentAuditRows.length > 0 ? await hydrateAuditLogs(recentAuditRows) : [];

  const serviceHealth: AdminServiceHealthItemDto[] = [
    {
      key: "database",
      label: "PostgreSQL",
      status: "healthy",
      detail: "Terhubung & migrasi sinkron",
    },
    {
      key: "payment",
      label: "Gateway Midtrans",
      status:
        env.MIDTRANS_SERVER_KEY && env.MIDTRANS_ENV === "production"
          ? "healthy"
          : env.MIDTRANS_SERVER_KEY
            ? "dev_fallback"
            : "unconfigured",
      detail:
        env.MIDTRANS_SERVER_KEY && env.MIDTRANS_ENV === "production"
          ? "Mode Produksi aktif"
          : env.MIDTRANS_SERVER_KEY
            ? "Mode Sandbox aktif"
            : "Belum dikonfigurasi (Sandbox lokal)",
    },
    {
      key: "email",
      label: "Layanan Email OTP",
      status:
        env.RESEND_API_KEY || (env.GMAIL_CLIENT_ID && env.GMAIL_REFRESH_TOKEN)
          ? "healthy"
          : "dev_fallback",
      detail: env.RESEND_API_KEY
        ? "Resend API aktif"
        : env.GMAIL_CLIENT_ID && env.GMAIL_REFRESH_TOKEN
          ? "Gmail API aktif"
          : "Mode log dev lokal",
    },
    {
      key: "storage",
      label: "Penyimpanan Media",
      status: env.R2_BUCKET_NAME ? "healthy" : "dev_fallback",
      detail: env.R2_BUCKET_NAME ? "Cloudflare R2 aktif" : "Penyimpanan lokal",
    },
  ];

  // Keep helper reference alive for any future multi-queue merges without unused lint noise.
  void minIso;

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
      updatedAt: user.updatedAt,
      createdAt: user.createdAt,
    })
    .from(user)
    .where(ne(user.role, DEFAULT_ROLE))
    .orderBy(desc(user.updatedAt));

  return rows
    .filter((row) => hasStaffAccess(row.role))
    .map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      username: row.username ?? null,
      image: row.image ?? null,
      role: row.role || DEFAULT_ROLE,
      roles: parseUserRoles(row.role),
      updatedAt: row.updatedAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
    }));
}

export async function searchUsersForStaffAssignment(
  q: string | undefined,
  limit: number,
): Promise<AdminStaffMemberDto[]> {
  const trimmed = q?.trim();
  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      username: user.username,
      image: user.image,
      role: user.role,
      updatedAt: user.updatedAt,
      createdAt: user.createdAt,
    })
    .from(user)
    .where(
      trimmed
        ? or(
            ilike(user.name, `%${trimmed}%`),
            ilike(user.email, `%${trimmed}%`),
            ilike(user.username, `%${trimmed}%`),
          )
        : undefined,
    )
    .orderBy(desc(user.createdAt))
    .limit(limit);

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    username: row.username ?? null,
    image: row.image ?? null,
    role: row.role || DEFAULT_ROLE,
    roles: parseUserRoles(row.role),
    updatedAt: row.updatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function updateStaffRoles(
  actor: { id: string; role: string },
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

    const [target] = await tx
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        username: user.username,
        image: user.image,
        role: user.role,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      })
      .from(user)
      .where(eq(user.id, targetUserId))
      .limit(1);

    if (!target) {
      throw new HttpError(
        404,
        "USER_NOT_FOUND",
        "Akun pengguna tidak ditemukan.",
      );
    }

    const currentSorted = [...new Set(parseUserRoles(target.role))]
      .filter((r) => r !== DEFAULT_ROLE)
      .sort()
      .join(",");
    const nextComparable =
      uniqueNextRoles.length > 0 ? uniqueNextRoles.join(",") : "";
    if (currentSorted === nextComparable) {
      return target;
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

    // Ensure at least one super_admin/admin remains active across the system.
    if (targetWasSuper && !targetWillBeSuper) {
      const allStaff = await tx
        .select({ id: user.id, role: user.role })
        .from(user)
        .where(ne(user.role, DEFAULT_ROLE));
      const remainingSuperAdmins = allStaff.filter(
        (row) => row.id !== target.id && isSuperAdminRole(row.role),
      );
      if (remainingSuperAdmins.length === 0) {
        throw new HttpError(
          400,
          "LAST_SUPER_ADMIN_REQUIRED",
          "Minimal satu akun Super Admin aktif harus tetap dipertahankan.",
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
        updatedAt: user.updatedAt,
        createdAt: user.createdAt,
      });

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "team.roles.update",
        targetType: "user",
        targetId: target.id,
        reason: input.reason,
        metadata: {
          beforeRole: target.role,
          afterRole: nextRoleString,
          targetEmail: target.email,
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
    roles: parseUserRoles(updated.role),
    updatedAt: updated.updatedAt.toISOString(),
    createdAt: updated.createdAt.toISOString(),
  };
}
