import { and, asc, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import {
  DEFAULT_ROLE,
  hasStaffAccess,
  isSuperAdminRole,
  roleHasPermission,
} from "@starter/shared/permissions";
import type {
  AdminAuditLogDto,
  AdminPaginatedResponse,
  AdminUserDossierDto,
  AdminUserListItemDto,
  AdminUsersSummaryDto,
} from "@starter/shared/types";
import type {
  AdminUserActionReasonInput,
  AdminUserBanInput,
  AdminUserChangeEmailInput,
  AdminUserNakamaMutationInput,
  AdminUsersListQuery,
  AdminUsersSummaryQuery,
} from "@starter/shared/validators/admin";
import { db } from "../db";
import {
  account,
  communityCalendarMembers,
  drmReaderSuspensions,
  membershipAdjustments,
  memberships,
  publisherMembers,
  session,
  user,
  verification,
} from "../db/schema";
import { dispatchAdminPasswordResetEmail } from "../lib/auth";
import { HttpError } from "../lib/http-error";
import { escapeLikePattern } from "../lib/sql-utils";
import { isUserActivelyBanned } from "../middleware/auth";
import { createUserWindowLimiter } from "../middleware/user-rate-limit";
import { maskAuditIpAddress, recordAdminAudit } from "./admin-audit.service";
import { membershipExpiresAt } from "./membership-policy";
import {
  computePaidMembershipExpiresAt,
  recalculateMembershipEntitlement,
} from "./membership.service";

const DAY_MS = 24 * 60 * 60 * 1000;
const SUPER_ADMIN_LOCK_KEY = "anzabook:super_admin_roles";

const passwordResetPerTargetLimiter = createUserWindowLimiter({
  limit: 3,
  windowMs: 10 * 60_000,
  code: "PASSWORD_RESET_TARGET_RATE_LIMIT",
  message:
    "Terlalu banyak pengiriman tautan reset sandi untuk akun ini. Tunggu 10 menit sebelum mengirim ulang.",
});

type ActorContext = {
  id: string;
  name?: string | null;
  email?: string | null;
  role: string;
  reqId?: string | null;
  ipAddress?: string | null;
};

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

type ModeratedUserRow = {
  id: string;
  role: string | null;
  email: string;
  emailVerified: boolean;
  banned: boolean | null;
  banReason: string | null;
  banExpires: Date | null;
};

async function assertCanModerateTargetUser(
  tx: Transaction,
  actor: ActorContext,
  targetUserId: string,
  options: {
    allowSelf?: boolean;
    selfErrorCode?: string;
    selfErrorMessage?: string;
    superAdminErrorCode?: string;
    superAdminErrorMessage?: string;
    staffErrorMessage?: string;
    lockSuperAdminRoles?: boolean;
  } = {},
): Promise<ModeratedUserRow> {
  if (!options.allowSelf && actor.id === targetUserId) {
    throw new HttpError(
      400,
      options.selfErrorCode ?? "CANNOT_MODERATE_SELF",
      options.selfErrorMessage ??
        "Tidak dapat menjalankan tindakan ini pada akun sendiri.",
    );
  }

  if (options.lockSuperAdminRoles) {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${SUPER_ADMIN_LOCK_KEY}))`,
    );
  }

  const [target] = await tx
    .select({
      id: user.id,
      role: user.role,
      email: user.email,
      emailVerified: user.emailVerified,
      banned: user.banned,
      banReason: user.banReason,
      banExpires: user.banExpires,
    })
    .from(user)
    .where(eq(user.id, targetUserId))
    .for("no key update")
    .limit(1);

  if (!target) {
    throw new HttpError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  const isSelf = actor.id === targetUserId;
  if (!isSelf && isSuperAdminRole(target.role)) {
    throw new HttpError(
      403,
      options.superAdminErrorCode ?? "CANNOT_MODERATE_STAFF",
      options.superAdminErrorMessage ??
        "Akun Super Admin dilindungi dan tidak dapat dimodifikasi oleh tindakan ini.",
    );
  }

  if (!isSelf && hasStaffAccess(target.role) && !isSuperAdminRole(actor.role)) {
    throw new HttpError(
      403,
      "CANNOT_MODERATE_STAFF",
      options.staffErrorMessage ??
        "Hanya Super Admin yang dapat memodifikasi akun staf internal.",
    );
  }

  return target;
}

function activeBanCondition(now: Date) {
  return and(
    eq(user.banned, true),
    or(isNull(user.banExpires), sql`${user.banExpires} > ${now}`),
  )!;
}

function latestDrmSuspendedSql(userIdCol: typeof user.id) {
  return sql`(
    SELECT d.status
    FROM ${drmReaderSuspensions} d
    WHERE d.user_id = ${userIdCol}
    ORDER BY d.suspended_at DESC, d.cycle_number DESC
    LIMIT 1
  ) IN ('suspended', 'appeal_pending', 'rejected')`;
}

function partnerManagerSql(userIdCol: typeof user.id) {
  return sql`(
    EXISTS (
      SELECT 1 FROM ${publisherMembers} pm
      WHERE pm.user_id = ${userIdCol}
    )
    OR EXISTS (
      SELECT 1 FROM ${communityCalendarMembers} ccm
      WHERE ccm.user_id = ${userIdCol}
        AND ccm.role IN ('owner', 'admin')
    )
  )`;
}

function parseJsonArray<T>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function maskIpForNonSuperAdmin(
  ip: string | null | undefined,
  canViewRawIp: boolean,
): string | null {
  return maskAuditIpAddress(ip, canViewRawIp);
}

export async function getAdminUsersSummary(
  query: AdminUsersSummaryQuery,
): Promise<AdminUsersSummaryDto> {
  const now = new Date();
  const days = query.range === "14d" ? 14 : 30;
  const thirtyDaysAgo = new Date(now.getTime() - 30 * DAY_MS);
  const sevenDaysAhead = new Date(now.getTime() + 7 * DAY_MS);

  const [countsResult, seriesResult] = await Promise.all([
    db.execute(sql`
      WITH latest_drm AS (
        SELECT DISTINCT ON (user_id) user_id, status
        FROM drm_reader_suspensions
        ORDER BY user_id, suspended_at DESC, cycle_number DESC
      ),
      partner_users AS (
        SELECT user_id FROM publisher_members
        UNION
        SELECT user_id FROM community_calendar_members
        WHERE role IN ('owner', 'admin')
      )
      SELECT
        COUNT(*)::int AS all_count,
        COUNT(*) FILTER (WHERE u.created_at >= ${thirtyDaysAgo})::int AS new_30d,
        COUNT(*) FILTER (
          WHERE m.user_id IS NOT NULL
            AND m.canceled_at IS NULL
            AND m.expires_at > ${now}
        )::int AS nakama_active,
        COUNT(*) FILTER (
          WHERE m.user_id IS NOT NULL
            AND m.canceled_at IS NULL
            AND m.expires_at > ${now}
            AND m.expires_at <= ${sevenDaysAhead}
        )::int AS nakama_expiring_7d,
        COUNT(*) FILTER (WHERE u.author_status = 'verified')::int AS verified_author,
        COUNT(*) FILTER (WHERE pu.user_id IS NOT NULL)::int AS partner_manager,
        COUNT(*) FILTER (
          WHERE ld.status IN ('suspended', 'appeal_pending', 'rejected')
        )::int AS drm_suspended,
        COUNT(*) FILTER (
          WHERE u.banned = true
            AND (u.ban_expires IS NULL OR u.ban_expires > ${now})
        )::int AS banned_count,
        COUNT(*) FILTER (WHERE u.email_verified = false)::int AS email_unverified
      FROM "user" u
      LEFT JOIN memberships m ON m.user_id = u.id
      LEFT JOIN latest_drm ld ON ld.user_id = u.id
      LEFT JOIN partner_users pu ON pu.user_id = u.id
    `),
    db.execute(sql`
      WITH day_series AS (
        SELECT generate_series(
          (NOW() AT TIME ZONE 'Asia/Jakarta')::date - (${days - 1} * INTERVAL '1 day'),
          (NOW() AT TIME ZONE 'Asia/Jakarta')::date,
          INTERVAL '1 day'
        )::date AS d
      ),
      daily_signups AS (
        SELECT
          (created_at AT TIME ZONE 'Asia/Jakarta')::date AS d,
          COUNT(*) FILTER (WHERE email_verified = true)::int AS verified_signups,
          COUNT(*) FILTER (WHERE email_verified = false)::int AS unverified_signups
        FROM "user"
        WHERE created_at >= NOW() - (${days + 1} * INTERVAL '1 day')
        GROUP BY 1
      ),
      daily_paid_nakama AS (
        SELECT
          (paid_at AT TIME ZONE 'Asia/Jakarta')::date AS d,
          COUNT(*)::int AS cnt
        FROM membership_orders
        WHERE status = 'paid'
          AND paid_at IS NOT NULL
          AND access_revoked_at IS NULL
          AND paid_at >= NOW() - (${days + 1} * INTERVAL '1 day')
        GROUP BY 1
      ),
      daily_comp_nakama AS (
        SELECT
          (granted_at AT TIME ZONE 'Asia/Jakarta')::date AS d,
          COUNT(*)::int AS cnt
        FROM membership_adjustments
        WHERE revoked_at IS NULL
          AND granted_at >= NOW() - (${days + 1} * INTERVAL '1 day')
        GROUP BY 1
      )
      SELECT
        to_char(ds.d, 'YYYY-MM-DD') AS date,
        COALESCE(su.verified_signups, 0)::int AS verified_signups,
        COALESCE(su.unverified_signups, 0)::int AS unverified_signups,
        (COALESCE(pn.cnt, 0) + COALESCE(cn.cnt, 0))::int AS nakama_activations
      FROM day_series ds
      LEFT JOIN daily_signups su ON su.d = ds.d
      LEFT JOIN daily_paid_nakama pn ON pn.d = ds.d
      LEFT JOIN daily_comp_nakama cn ON cn.d = ds.d
      ORDER BY ds.d ASC
    `),
  ]);

  const countsRow = (countsResult.rows[0] ?? {}) as Record<string, unknown>;
  const seriesRows = (seriesResult.rows ?? []) as Array<
    Record<string, unknown>
  >;

  return {
    range: query.range,
    counts: {
      all: Number(countsRow.all_count ?? 0),
      newLast30d: Number(countsRow.new_30d ?? 0),
      nakamaActive: Number(countsRow.nakama_active ?? 0),
      nakamaExpiring7d: Number(countsRow.nakama_expiring_7d ?? 0),
      verifiedAuthor: Number(countsRow.verified_author ?? 0),
      partnerManager: Number(countsRow.partner_manager ?? 0),
      drmSuspended: Number(countsRow.drm_suspended ?? 0),
      banned: Number(countsRow.banned_count ?? 0),
      emailUnverified: Number(countsRow.email_unverified ?? 0),
    },
    acquisitionSeries: seriesRows.map((row) => ({
      date: String(row.date),
      verifiedSignups: Number(row.verified_signups ?? 0),
      unverifiedSignups: Number(row.unverified_signups ?? 0),
      nakamaActivations: Number(row.nakama_activations ?? 0),
    })),
  };
}

export async function listAdminUsers(
  query: AdminUsersListQuery,
): Promise<AdminPaginatedResponse<AdminUserListItemDto>> {
  const now = new Date();
  const conditions = [];

  if (query.search) {
    const trimmed = query.search.trim();
    const handleSearch = trimmed.replace(/^@+/, "");
    const rawPattern = `%${escapeLikePattern(trimmed)}%`;
    const handlePattern = `%${escapeLikePattern(handleSearch || trimmed)}%`;
    const searchClauses = [
      ilike(user.name, rawPattern),
      ilike(user.email, rawPattern),
      ilike(user.username, handlePattern),
      eq(user.id, trimmed),
    ];
    if (handleSearch && handleSearch !== trimmed) {
      searchClauses.push(ilike(user.name, handlePattern));
    }
    conditions.push(or(...searchClauses)!);
  }

  if (query.filter === "verified_author") {
    conditions.push(eq(user.authorStatus, "verified"));
  } else if (query.filter === "banned") {
    conditions.push(activeBanCondition(now));
  } else if (query.filter === "email_unverified") {
    conditions.push(eq(user.emailVerified, false));
  } else if (query.filter === "nakama_active") {
    conditions.push(
      sql`${memberships.userId} IS NOT NULL AND ${memberships.canceledAt} IS NULL AND ${memberships.expiresAt} > ${now}`,
    );
  } else if (query.filter === "drm_suspended") {
    conditions.push(latestDrmSuspendedSql(user.id));
  } else if (query.filter === "partner_manager") {
    conditions.push(partnerManagerSql(user.id));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const activeNakamaExpiryExpr = sql`CASE WHEN ${memberships.canceledAt} IS NULL THEN ${memberships.expiresAt} ELSE NULL END`;

  const orderByClauses =
    query.sortBy === "name"
      ? query.sortDir === "asc"
        ? [sql`lower(${user.name}) ASC`, asc(user.id)]
        : [sql`lower(${user.name}) DESC`, desc(user.id)]
      : query.sortBy === "nakama_expires_at"
        ? query.sortDir === "asc"
          ? [sql`${activeNakamaExpiryExpr} ASC NULLS LAST`, asc(user.id)]
          : [sql`${activeNakamaExpiryExpr} DESC NULLS LAST`, desc(user.id)]
        : query.sortDir === "asc"
          ? [asc(user.createdAt), asc(user.id)]
          : [desc(user.createdAt), desc(user.id)];

  const [rows, totalRow] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        username: user.username,
        image: user.image,
        emailVerified: user.emailVerified,
        role: user.role,
        authorStatus: user.authorStatus,
        banned: user.banned,
        banReason: user.banReason,
        banExpires: user.banExpires,
        createdAt: user.createdAt,
        nakamaExpiresAt: memberships.expiresAt,
        nakamaCanceledAt: memberships.canceledAt,
      })
      .from(user)
      .leftJoin(memberships, eq(memberships.userId, user.id))
      .where(whereClause)
      .orderBy(...orderByClauses)
      .limit(query.limit)
      .offset(query.offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(user)
      .leftJoin(memberships, eq(memberships.userId, user.id))
      .where(whereClause),
  ]);

  const userIds = rows.map((r) => r.id);
  let partnerManagerSet = new Set<string>();
  let drmSuspendedSet = new Set<string>();

  if (userIds.length > 0) {
    const [partnerRows, drmLatestResult] = await Promise.all([
      db.execute(sql`
        SELECT DISTINCT user_id
        FROM (
          SELECT user_id FROM publisher_members WHERE user_id IN (${sql.join(
            userIds.map((id) => sql`${id}`),
            sql`, `,
          )})
          UNION ALL
          SELECT user_id FROM community_calendar_members
          WHERE user_id IN (${sql.join(
            userIds.map((id) => sql`${id}`),
            sql`, `,
          )})
            AND role IN ('owner', 'admin')
        ) p
      `),
      db.execute(sql`
        SELECT DISTINCT ON (user_id) user_id, status
        FROM drm_reader_suspensions
        WHERE user_id IN (${sql.join(
          userIds.map((id) => sql`${id}`),
          sql`, `,
        )})
        ORDER BY user_id, suspended_at DESC, cycle_number DESC
      `),
    ]);

    partnerManagerSet = new Set(
      (partnerRows.rows as Array<{ user_id: string }>).map((r) => r.user_id),
    );
    drmSuspendedSet = new Set(
      (drmLatestResult.rows as Array<{ user_id: string; status: string }>)
        .filter(
          (r) =>
            r.status === "suspended" ||
            r.status === "appeal_pending" ||
            r.status === "rejected",
        )
        .map((r) => r.user_id),
    );
  }

  const data: AdminUserListItemDto[] = rows.map((row) => {
    const isNakamaActive = Boolean(
      row.nakamaExpiresAt &&
      !row.nakamaCanceledAt &&
      row.nakamaExpiresAt.getTime() > now.getTime(),
    );
    const activelyBanned = isUserActivelyBanned(row, now);
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      username: row.username ?? null,
      image: row.image ?? null,
      emailVerified: row.emailVerified,
      role: row.role || DEFAULT_ROLE,
      authorStatus: row.authorStatus,
      isPartnerManager: partnerManagerSet.has(row.id),
      nakamaExpiresAt: row.nakamaExpiresAt
        ? row.nakamaExpiresAt.toISOString()
        : null,
      isNakamaActive,
      isDrmSuspended: drmSuspendedSet.has(row.id),
      banned: activelyBanned,
      banReason: activelyBanned ? (row.banReason ?? null) : null,
      banExpires:
        activelyBanned && row.banExpires ? row.banExpires.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  });

  const total = totalRow[0]?.count ?? 0;
  return {
    data,
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + data.length < total,
    },
  };
}

export async function getAdminUserDossier(
  userId: string,
  callerRole: string | null | undefined,
): Promise<AdminUserDossierDto> {
  const now = new Date();
  const safeCallerRole = callerRole?.trim() || "";
  const canViewOrders = Boolean(
    safeCallerRole &&
    (roleHasPermission(safeCallerRole, { finance: ["read-orders"] }) ||
      roleHasPermission(safeCallerRole, { finance: ["read-summary"] })),
  );
  const canViewSessions = Boolean(
    safeCallerRole &&
    roleHasPermission(safeCallerRole, { users: ["revoke-session"] }),
  );
  const canViewDrm = Boolean(
    safeCallerRole && roleHasPermission(safeCallerRole, { drm: ["read"] }),
  );
  const canViewAudit = Boolean(
    safeCallerRole && roleHasPermission(safeCallerRole, { audit: ["read"] }),
  );
  const canViewTeamAudit = Boolean(
    safeCallerRole && roleHasPermission(safeCallerRole, { team: ["read"] }),
  );
  const isCallerSuperAdmin = isSuperAdminRole(safeCallerRole);

  // Query 1: Profile + Membership + Aggregated Counters, Shelf Breakdown & LTV
  const summaryRes = await db.execute(sql`
    SELECT
      u.id,
      u.name,
      u.email,
      u.username,
      u.image,
      u.email_verified,
      u.role,
      u.author_status,
      u.bio,
      u.location_city,
      u.social_links,
      u.banned,
      u.ban_reason,
      u.ban_expires,
      u.created_at,
      m.expires_at AS nakama_expires_at,
      m.canceled_at AS nakama_canceled_at,
      (
        SELECT d.status
        FROM drm_reader_suspensions d
        WHERE d.user_id = u.id
        ORDER BY d.suspended_at DESC, d.cycle_number DESC
        LIMIT 1
      ) AS latest_drm_status,
      (SELECT COUNT(*)::int FROM user_shelves WHERE user_id = u.id) AS shelf_count,
      (SELECT COUNT(*)::int FROM user_shelves WHERE user_id = u.id AND shelf_status = 'want_to_read') AS shelf_want_to_read,
      (SELECT COUNT(*)::int FROM user_shelves WHERE user_id = u.id AND shelf_status = 'reading') AS shelf_reading,
      (SELECT COUNT(*)::int FROM user_shelves WHERE user_id = u.id AND shelf_status = 'finished') AS shelf_finished,
      (SELECT COUNT(*)::int FROM book_highlights WHERE user_id = u.id) AS highlight_count,
      (SELECT COUNT(*)::int FROM book_reviews WHERE user_id = u.id) AS review_count,
      (SELECT COUNT(*)::int FROM creator_posts WHERE author_user_id = u.id) AS creator_post_count,
      (SELECT COUNT(*)::int FROM creator_posts WHERE author_user_id = u.id AND status = 'published') AS published_post_count,
      (SELECT COUNT(*)::int FROM creator_posts WHERE author_user_id = u.id AND status = 'draft') AS draft_post_count,
      (SELECT COUNT(*)::int FROM reading_sessions WHERE user_id = u.id) AS total_session_count,
      (SELECT COUNT(*)::int FROM reading_sessions WHERE user_id = u.id AND is_valid_for_royalty = true) AS valid_royalty_session_count,
      (SELECT ROUND(AVG(avg_wpm))::int FROM reading_sessions WHERE user_id = u.id AND avg_wpm > 0) AS avg_wpm,
      (SELECT COUNT(*)::int FROM session WHERE user_id = u.id AND expires_at > ${now}) AS total_active_sessions,
      (SELECT COUNT(*)::int FROM membership_orders WHERE buyer_id = u.id OR beneficiary_id = u.id) AS membership_orders_total,
      (SELECT COUNT(*)::int FROM book_purchases WHERE user_id = u.id) AS book_purchases_total,
      (
        SELECT COALESCE(SUM(COALESCE(subtotal_idr, price_idr)), 0)::int
        FROM membership_orders
        WHERE buyer_id = u.id AND status = 'paid'
      ) + (
        SELECT COALESCE(SUM(COALESCE(subtotal_idr, price_idr)), 0)::int
        FROM book_purchases
        WHERE user_id = u.id AND status = 'paid'
      ) AS ltv_net_idr,
      (
        SELECT COUNT(*)::int FROM membership_orders WHERE buyer_id = u.id AND status = 'paid'
      ) + (
        SELECT COUNT(*)::int FROM book_purchases WHERE user_id = u.id AND status = 'paid'
      ) AS paid_order_count,
      (
        SELECT COUNT(*)::int
        FROM membership_orders
        WHERE buyer_id = u.id
          AND beneficiary_id IS NOT NULL
          AND beneficiary_id <> u.id
          AND status = 'paid'
      ) AS gifts_sent_count,
      (
        SELECT COUNT(*)::int
        FROM membership_orders
        WHERE beneficiary_id = u.id
          AND buyer_id IS NOT NULL
          AND buyer_id <> u.id
          AND status = 'paid'
      ) AS gifts_received_count
    FROM "user" u
    LEFT JOIN memberships m ON m.user_id = u.id
    WHERE u.id = ${userId}
    LIMIT 1
  `);

  const base = summaryRes.rows[0] as Record<string, unknown> | undefined;
  if (!base) {
    throw new HttpError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  // Queries 2–5 (max 4 concurrent queries, well within pg.Pool(max: 10))
  const [ecosystemRes, ordersRes, readingRes, securityRes] = await Promise.all([
    // Query 2: Auth providers, managed publishers/communities, paid order floor & active complimentary adjustments
    db.execute(sql`
      SELECT
        COALESCE((
          SELECT json_agg(DISTINCT provider_id ORDER BY provider_id)
          FROM account
          WHERE user_id = ${userId}
        ), '[]'::json) AS auth_providers,
        EXISTS (
          SELECT 1 FROM account
          WHERE user_id = ${userId}
            AND provider_id = 'credential'
            AND password IS NOT NULL
        ) AS has_password_account,
        COALESCE((
          SELECT json_agg(row_to_json(t))
          FROM (
            SELECT p.id, p.name, p.slug, pm.role
            FROM publisher_members pm
            INNER JOIN publishers p ON p.id = pm.publisher_id
            WHERE pm.user_id = ${userId}
            ORDER BY p.name ASC
          ) t
        ), '[]'::json) AS managed_publishers,
        COALESCE((
          SELECT json_agg(row_to_json(t))
          FROM (
            SELECT c.id, c.name, c.slug, ccm.role
            FROM community_calendar_members ccm
            INNER JOIN community_calendars c ON c.id = ccm.calendar_id
            WHERE ccm.user_id = ${userId}
              AND ccm.role IN ('owner', 'admin')
            ORDER BY c.name ASC
          ) t
        ), '[]'::json) AS managed_communities,
        COALESCE((
          SELECT json_agg(row_to_json(t))
          FROM (
            SELECT months, paid_at
            FROM membership_orders
            WHERE beneficiary_id = ${userId}
              AND status = 'paid'
              AND paid_at IS NOT NULL
              AND access_revoked_at IS NULL
            ORDER BY paid_at ASC, id ASC
          ) t
        ), '[]'::json) AS paid_order_durations,
        COALESCE((
          SELECT json_agg(row_to_json(t))
          FROM (
            SELECT id, days, granted_at
            FROM membership_adjustments
            WHERE user_id = ${userId}
              AND revoked_at IS NULL
            ORDER BY granted_at ASC, id ASC
          ) t
        ), '[]'::json) AS active_adjustments
    `),

    // Query 3: Orders & gift metadata (only if canViewOrders)
    canViewOrders
      ? db.execute(sql`
          SELECT
            COALESCE((
              SELECT json_agg(row_to_json(t))
              FROM (
                SELECT
                  mo.id,
                  mo.plan_id,
                  mo.months,
                  mo.status,
                  mo.price_idr,
                  mo.subtotal_idr,
                  mo.buyer_id,
                  bu.name AS buyer_name,
                  bu.username AS buyer_username,
                  mo.beneficiary_id,
                  be.name AS beneficiary_name,
                  be.username AS beneficiary_username,
                  mo.paid_at,
                  mo.created_at
                FROM membership_orders mo
                LEFT JOIN "user" bu ON bu.id = mo.buyer_id
                LEFT JOIN "user" be ON be.id = mo.beneficiary_id
                WHERE mo.buyer_id = ${userId} OR mo.beneficiary_id = ${userId}
                ORDER BY mo.created_at DESC, mo.id DESC
                LIMIT 20
              ) t
            ), '[]'::json) AS membership_orders,
            COALESCE((
              SELECT json_agg(row_to_json(t))
              FROM (
                SELECT
                  bp.id,
                  b.title AS book_title,
                  b.slug AS book_slug,
                  bp.price_idr,
                  bp.status,
                  bp.created_at
                FROM book_purchases bp
                INNER JOIN books b ON b.id = bp.book_id
                WHERE bp.user_id = ${userId}
                ORDER BY bp.created_at DESC, bp.id DESC
                LIMIT 20
              ) t
            ), '[]'::json) AS book_purchases
        `)
      : Promise.resolve(null),

    // Query 4: Reading 30d series, recent sessions, recent highlights & reviews
    db.execute(sql`
      WITH day_series AS (
        SELECT generate_series(
          (NOW() AT TIME ZONE 'Asia/Jakarta')::date - INTERVAL '29 days',
          (NOW() AT TIME ZONE 'Asia/Jakarta')::date,
          INTERVAL '1 day'
        )::date AS d
      ),
      daily_sessions AS (
        SELECT
          (created_at AT TIME ZONE 'Asia/Jakarta')::date AS d,
          ROUND(COALESCE(SUM(CASE WHEN is_valid_for_royalty THEN duration_seconds ELSE 0 END), 0) / 60.0)::int AS valid_minutes,
          ROUND(COALESCE(SUM(CASE WHEN NOT is_valid_for_royalty THEN duration_seconds ELSE 0 END), 0) / 60.0)::int AS invalid_minutes,
          ROUND(AVG(NULLIF(avg_wpm, 0)))::int AS avg_wpm
        FROM reading_sessions
        WHERE user_id = ${userId}
          AND created_at >= NOW() - INTERVAL '31 days'
        GROUP BY 1
      )
      SELECT
        COALESCE((
          SELECT json_agg(row_to_json(t))
          FROM (
            SELECT
              rs.id,
              b.title AS book_title,
              b.slug AS book_slug,
              rs.duration_seconds,
              rs.pages_read,
              rs.avg_wpm,
              rs.is_valid_for_royalty,
              rs.created_at
            FROM reading_sessions rs
            INNER JOIN books b ON b.id = rs.book_id
            WHERE rs.user_id = ${userId}
            ORDER BY rs.created_at DESC, rs.id DESC
            LIMIT 15
          ) t
        ), '[]'::json) AS recent_sessions,
        COALESCE((
          SELECT json_agg(row_to_json(t))
          FROM (
            SELECT
              to_char(ds.d, 'YYYY-MM-DD') AS date,
              COALESCE(s.valid_minutes, 0)::int AS valid_minutes,
              COALESCE(s.invalid_minutes, 0)::int AS invalid_minutes,
              s.avg_wpm
            FROM day_series ds
            LEFT JOIN daily_sessions s ON s.d = ds.d
            ORDER BY ds.d ASC
          ) t
        ), '[]'::json) AS daily_reading_series,
        COALESCE((
          SELECT json_agg(row_to_json(t))
          FROM (
            SELECT
              bh.id,
              b.title AS book_title,
              b.slug AS book_slug,
              bh.selected_text,
              bh.note,
              bh.created_at
            FROM book_highlights bh
            INNER JOIN books b ON b.id = bh.book_id
            WHERE bh.user_id = ${userId}
            ORDER BY bh.created_at DESC, bh.id DESC
            LIMIT 5
          ) t
        ), '[]'::json) AS recent_highlights,
        COALESCE((
          SELECT json_agg(row_to_json(t))
          FROM (
            SELECT
              br.id,
              b.title AS book_title,
              b.slug AS book_slug,
              br.rating_half_steps,
              br.content,
              br.created_at
            FROM book_reviews br
            INNER JOIN books b ON b.id = br.book_id
            WHERE br.user_id = ${userId}
            ORDER BY br.created_at DESC, br.id DESC
            LIMIT 5
          ) t
        ), '[]'::json) AS recent_reviews
    `),

    // Query 5: Sessions (.limit(50)), DRM history/events & joined audit logs
    canViewSessions || canViewDrm || canViewAudit
      ? db.execute(sql`
          SELECT
            ${
              canViewSessions
                ? sql`COALESCE((
                    SELECT json_agg(row_to_json(t))
                    FROM (
                      SELECT
                        s.id,
                        s.ip_address,
                        s.user_agent,
                        s.impersonated_by,
                        imp.name AS impersonated_by_name,
                        s.created_at,
                        s.expires_at
                      FROM session s
                      LEFT JOIN "user" imp ON imp.id = s.impersonated_by
                      WHERE s.user_id = ${userId}
                        AND s.expires_at > ${now}
                      ORDER BY s.expires_at DESC, s.created_at DESC, s.id DESC
                      LIMIT 50
                    ) t
                  ), '[]'::json)`
                : sql`'[]'::json`
            } AS active_sessions,
            ${
              canViewDrm
                ? sql`COALESCE((
                    SELECT json_agg(row_to_json(t))
                    FROM (
                      SELECT
                        id,
                        cycle_number,
                        status,
                        last_event_type AS reason,
                        trigger_count,
                        appeal_message,
                        appealed_at,
                        review_note,
                        reviewed_at,
                        reinstated_at,
                        suspended_at
                      FROM drm_reader_suspensions
                      WHERE user_id = ${userId}
                      ORDER BY suspended_at DESC, cycle_number DESC, id DESC
                      LIMIT 10
                    ) t
                  ), '[]'::json)`
                : sql`'[]'::json`
            } AS drm_suspensions,
            ${
              canViewDrm
                ? sql`(SELECT COUNT(*)::int FROM drm_security_events WHERE user_id = ${userId})`
                : sql`0::int`
            } AS recent_drm_events_total,
            ${
              canViewDrm
                ? sql`COALESCE((
                    SELECT json_agg(row_to_json(t))
                    FROM (
                      SELECT id, event_type, risk_level, created_at
                      FROM drm_security_events
                      WHERE user_id = ${userId}
                      ORDER BY created_at DESC, id DESC
                      LIMIT 10
                    ) t
                  ), '[]'::json)`
                : sql`'[]'::json`
            } AS recent_drm_events,
            ${
              canViewAudit
                ? sql`(
                    SELECT COUNT(*)::int
                    FROM admin_audit_logs
                    WHERE target_id = ${userId}
                      AND target_type IN ('user', 'drm_suspension', 'author_application')
                      ${canViewTeamAudit ? sql`` : sql`AND action NOT LIKE 'team.%'`}
                  )`
                : sql`0::int`
            } AS audit_logs_total,
            ${
              canViewAudit
                ? sql`COALESCE((
                    SELECT json_agg(row_to_json(t))
                    FROM (
                      SELECT
                        a.id,
                        a.actor_user_id,
                        COALESCE(a.actor_name, au.name) AS actor_name,
                        COALESCE(a.actor_email, au.email) AS actor_email,
                        a.actor_role,
                        a.action,
                        a.target_type,
                        a.target_id,
                        a.reason,
                        a.metadata_json,
                        a.req_id,
                        a.ip_address,
                        a.created_at
                      FROM admin_audit_logs a
                      LEFT JOIN "user" au ON au.id = a.actor_user_id
                      WHERE a.target_id = ${userId}
                        AND a.target_type IN ('user', 'drm_suspension', 'author_application')
                        ${canViewTeamAudit ? sql`` : sql`AND a.action NOT LIKE 'team.%'`}
                      ORDER BY a.created_at DESC, a.id DESC
                      LIMIT 20
                    ) t
                  ), '[]'::json)`
                : sql`'[]'::json`
            } AS audit_logs,
            ${
              canViewAudit
                ? sql`COALESCE((
                    SELECT json_agg(row_to_json(t))
                    FROM (
                      SELECT
                        a.id,
                        a.action,
                        a.reason,
                        a.metadata_json->>'banExpires' AS ban_expires,
                        COALESCE(a.actor_name, au.name) AS actor_name,
                        a.created_at
                      FROM admin_audit_logs a
                      LEFT JOIN "user" au ON au.id = a.actor_user_id
                      WHERE a.target_type = 'user'
                        AND a.target_id = ${userId}
                        AND a.action IN ('user.ban', 'user.unban')
                      ORDER BY a.created_at DESC, a.id DESC
                      LIMIT 10
                    ) t
                  ), '[]'::json)`
                : sql`'[]'::json`
            } AS ban_history
        `)
      : Promise.resolve(null),
  ]);

  const ecoRow = (ecosystemRes.rows[0] ?? {}) as Record<string, unknown>;
  const ordersRow = (ordersRes?.rows[0] ?? {}) as Record<string, unknown>;
  const readingRow = (readingRes.rows[0] ?? {}) as Record<string, unknown>;
  const secRow = (securityRes?.rows[0] ?? {}) as Record<string, unknown>;

  const authProviders = parseJsonArray<string>(ecoRow.auth_providers);
  const hasPasswordAccount = Boolean(ecoRow.has_password_account);
  const managedPublishers = parseJsonArray<{
    id: string;
    name: string;
    slug: string;
    role: string;
  }>(ecoRow.managed_publishers);
  const managedCommunities = parseJsonArray<{
    id: string;
    name: string;
    slug: string;
    role: string;
  }>(ecoRow.managed_communities);
  const paidOrderDurations = parseJsonArray<{
    months: number;
    paid_at: string;
  }>(ecoRow.paid_order_durations);
  const activeAdjustments = parseJsonArray<{
    id: string;
    days: number;
    granted_at: string;
  }>(ecoRow.active_adjustments);

  const paidExpiresAtDate = membershipExpiresAt(
    paidOrderDurations.map((o) => ({
      months: Number(o.months),
      paidAt: new Date(o.paid_at),
    })),
  );
  const nakamaExpiresAtDate = base.nakama_expires_at
    ? new Date(String(base.nakama_expires_at))
    : null;
  const nakamaCanceledAtDate = base.nakama_canceled_at
    ? new Date(String(base.nakama_canceled_at))
    : null;
  const isNakamaActive = Boolean(
    nakamaExpiresAtDate &&
    !nakamaCanceledAtDate &&
    nakamaExpiresAtDate.getTime() > now.getTime(),
  );
  const floor =
    paidExpiresAtDate && paidExpiresAtDate > now ? paidExpiresAtDate : now;
  const complimentaryDaysBalance =
    isNakamaActive && nakamaExpiresAtDate && nakamaExpiresAtDate > floor
      ? Math.ceil((nakamaExpiresAtDate.getTime() - floor.getTime()) / DAY_MS)
      : 0;
  const hasActiveComplimentaryNakama =
    activeAdjustments.length > 0 || complimentaryDaysBalance > 0;

  const activelyBanned = isUserActivelyBanned(
    {
      banned: Boolean(base.banned),
      banExpires: base.ban_expires ? String(base.ban_expires) : null,
    },
    now,
  );
  const latestDrmStatus = base.latest_drm_status
    ? String(base.latest_drm_status)
    : null;
  const isDrmSuspended = Boolean(
    latestDrmStatus &&
    ["suspended", "appeal_pending", "rejected"].includes(latestDrmStatus),
  );

  const rawMembershipOrders = parseJsonArray<{
    id: string;
    plan_id: string;
    months: number;
    status: string;
    price_idr: number;
    subtotal_idr: number | null;
    buyer_id: string | null;
    buyer_name: string | null;
    buyer_username: string | null;
    beneficiary_id: string | null;
    beneficiary_name: string | null;
    beneficiary_username: string | null;
    paid_at: string | null;
    created_at: string;
  }>(ordersRow.membership_orders);

  const rawBookPurchases = parseJsonArray<{
    id: string;
    book_title: string;
    book_slug: string;
    price_idr: number;
    status: string;
    created_at: string;
  }>(ordersRow.book_purchases);

  const rawRecentSessions = parseJsonArray<{
    id: string;
    book_title: string;
    book_slug: string;
    duration_seconds: number;
    pages_read: number;
    avg_wpm: number;
    is_valid_for_royalty: boolean;
    created_at: string;
  }>(readingRow.recent_sessions);

  const rawDailySeries = parseJsonArray<{
    date: string;
    valid_minutes: number;
    invalid_minutes: number;
    avg_wpm: number | null;
  }>(readingRow.daily_reading_series);

  const rawRecentHighlights = parseJsonArray<{
    id: string;
    book_title: string;
    book_slug: string;
    selected_text: string;
    note: string | null;
    created_at: string;
  }>(readingRow.recent_highlights);

  const rawRecentReviews = parseJsonArray<{
    id: string;
    book_title: string;
    book_slug: string;
    rating_half_steps: number;
    content: string;
    created_at: string;
  }>(readingRow.recent_reviews);

  const rawSessions = parseJsonArray<{
    id: string;
    ip_address: string | null;
    user_agent: string | null;
    impersonated_by: string | null;
    impersonated_by_name: string | null;
    created_at: string;
    expires_at: string;
  }>(secRow.active_sessions);

  const rawDrmSuspensions = parseJsonArray<{
    id: string;
    cycle_number: number;
    status: string;
    reason: string;
    trigger_count: number;
    appeal_message: string | null;
    appealed_at: string | null;
    review_note: string | null;
    reviewed_at: string | null;
    reinstated_at: string | null;
    suspended_at: string;
  }>(secRow.drm_suspensions);

  const rawDrmEvents = parseJsonArray<{
    id: string;
    event_type: string;
    risk_level: string;
    created_at: string;
  }>(secRow.recent_drm_events);

  const rawAuditLogs = parseJsonArray<{
    id: string;
    actor_user_id: string | null;
    actor_name: string | null;
    actor_email: string | null;
    actor_role: string;
    action: string;
    target_type: string;
    target_id: string | null;
    reason: string | null;
    metadata_json: Record<string, unknown> | null;
    req_id: string | null;
    ip_address: string | null;
    created_at: string;
  }>(secRow.audit_logs);

  const rawBanHistory = parseJsonArray<{
    id: string;
    action: string;
    reason: string | null;
    ban_expires: string | null;
    actor_name: string | null;
    created_at: string;
  }>(secRow.ban_history);

  const activeSuspensionRow =
    rawDrmSuspensions.find((d) => d.status !== "reinstated") ?? null;

  const auditLogs: AdminAuditLogDto[] = rawAuditLogs.map((a) => ({
    id: a.id,
    actorUserId: a.actor_user_id,
    actorName: a.actor_name ?? "Staf Internal",
    actorEmail: isCallerSuperAdmin ? (a.actor_email ?? "") : "",
    actorRole: a.actor_role,
    action: a.action,
    targetType: a.target_type,
    targetId: a.target_id,
    reason: a.reason,
    metadataJson: a.metadata_json ?? null,
    reqId: a.req_id,
    ipAddress: maskIpForNonSuperAdmin(a.ip_address, isCallerSuperAdmin),
    createdAt: new Date(a.created_at).toISOString(),
  }));

  return {
    access: {
      canViewOrders,
      canViewSessions,
      canViewDrm,
      canViewAudit,
    },
    profile: {
      id: String(base.id),
      name: String(base.name),
      email: String(base.email),
      username: base.username ? String(base.username) : null,
      image: base.image ? String(base.image) : null,
      emailVerified: Boolean(base.email_verified),
      role: base.role ? String(base.role) : DEFAULT_ROLE,
      authorStatus: String(
        base.author_status || "none",
      ) as AdminUserListItemDto["authorStatus"],
      socialLinks:
        (base.social_links as AdminUserDossierDto["profile"]["socialLinks"]) ??
        null,
      authProviders,
      hasPasswordAccount,
      isPartnerManager:
        managedPublishers.length > 0 || managedCommunities.length > 0,
      nakamaExpiresAt: nakamaExpiresAtDate
        ? nakamaExpiresAtDate.toISOString()
        : null,
      isNakamaActive,
      paidNakamaExpiresAt:
        paidExpiresAtDate && paidExpiresAtDate > now
          ? paidExpiresAtDate.toISOString()
          : null,
      complimentaryDaysBalance,
      hasActiveComplimentaryNakama,
      isDrmSuspended,
      banned: activelyBanned,
      banReason:
        activelyBanned && base.ban_reason ? String(base.ban_reason) : null,
      banExpires:
        activelyBanned && base.ban_expires
          ? new Date(String(base.ban_expires)).toISOString()
          : null,
      createdAt: new Date(String(base.created_at)).toISOString(),
      bio: String(base.bio ?? ""),
      locationCity: base.location_city ? String(base.location_city) : null,
      managedPublishers,
      managedCommunities,
    },
    orders: {
      ltvNetIdr: canViewOrders ? Number(base.ltv_net_idr ?? 0) : 0,
      paidOrderCount: canViewOrders ? Number(base.paid_order_count ?? 0) : 0,
      giftsSentCount: canViewOrders ? Number(base.gifts_sent_count ?? 0) : 0,
      giftsReceivedCount: canViewOrders
        ? Number(base.gifts_received_count ?? 0)
        : 0,
      membershipOrdersTotal: canViewOrders
        ? Number(base.membership_orders_total ?? 0)
        : 0,
      bookPurchasesTotal: canViewOrders
        ? Number(base.book_purchases_total ?? 0)
        : 0,
      membershipOrders: rawMembershipOrders.map((o) => {
        const isDifferentBeneficiary = Boolean(
          o.buyer_id && o.beneficiary_id && o.buyer_id !== o.beneficiary_id,
        );
        const giftDirection: "self" | "sent" | "received" =
          !isDifferentBeneficiary
            ? "self"
            : o.beneficiary_id === userId
              ? "received"
              : "sent";
        return {
          id: o.id,
          planName: o.plan_id,
          months: Number(o.months),
          status: o.status,
          priceIdr: Number(o.price_idr),
          subtotalIdr: o.subtotal_idr !== null ? Number(o.subtotal_idr) : null,
          isGift: giftDirection !== "self",
          giftDirection,
          buyerId: o.buyer_id,
          buyerName: o.buyer_name,
          buyerUsername: o.buyer_username,
          beneficiaryId: o.beneficiary_id,
          beneficiaryName: o.beneficiary_name,
          beneficiaryUsername: o.beneficiary_username,
          paidAt: o.paid_at ? new Date(o.paid_at).toISOString() : null,
          createdAt: new Date(o.created_at).toISOString(),
        };
      }),
      bookPurchases: rawBookPurchases.map((p) => ({
        id: p.id,
        bookTitle: p.book_title,
        bookSlug: p.book_slug,
        priceIdr: Number(p.price_idr),
        status: p.status,
        createdAt: new Date(p.created_at).toISOString(),
      })),
    },
    reading: {
      shelfCount: Number(base.shelf_count ?? 0),
      shelfBreakdown: {
        wantToRead: Number(base.shelf_want_to_read ?? 0),
        reading: Number(base.shelf_reading ?? 0),
        finished: Number(base.shelf_finished ?? 0),
      },
      highlightCount: Number(base.highlight_count ?? 0),
      reviewCount: Number(base.review_count ?? 0),
      creatorPostCount: Number(base.creator_post_count ?? 0),
      publishedPostCount: Number(base.published_post_count ?? 0),
      draftPostCount: Number(base.draft_post_count ?? 0),
      validRoyaltySessionCount: Number(base.valid_royalty_session_count ?? 0),
      totalSessionCount: Number(base.total_session_count ?? 0),
      avgWpm:
        base.avg_wpm !== null && base.avg_wpm !== undefined
          ? Number(base.avg_wpm)
          : null,
      recentSessions: rawRecentSessions.map((s) => ({
        id: s.id,
        bookTitle: s.book_title,
        bookSlug: s.book_slug,
        durationSeconds: Number(s.duration_seconds),
        pagesRead: Number(s.pages_read),
        avgWpm: Number(s.avg_wpm ?? 0),
        isValidForRoyalty: Boolean(s.is_valid_for_royalty),
        createdAt: new Date(s.created_at).toISOString(),
      })),
      dailyReadingSeries: rawDailySeries.map((pt) => ({
        date: pt.date,
        validMinutes: Number(pt.valid_minutes ?? 0),
        invalidMinutes: Number(pt.invalid_minutes ?? 0),
        avgWpm: pt.avg_wpm !== null ? Number(pt.avg_wpm) : null,
      })),
      recentHighlights: rawRecentHighlights.map((h) => ({
        id: h.id,
        bookTitle: h.book_title,
        bookSlug: h.book_slug,
        selectedText: h.selected_text,
        note: h.note,
        createdAt: new Date(h.created_at).toISOString(),
      })),
      recentReviews: rawRecentReviews.map((r) => ({
        id: r.id,
        bookTitle: r.book_title,
        bookSlug: r.book_slug,
        ratingHalfSteps: Number(r.rating_half_steps),
        content: r.content,
        createdAt: new Date(r.created_at).toISOString(),
      })),
    },
    totalActiveSessions: canViewSessions
      ? Number(base.total_active_sessions ?? 0)
      : 0,
    sessions: rawSessions.map((s) => ({
      id: s.id,
      ipAddress: s.ip_address ?? null,
      userAgent: s.user_agent ?? null,
      impersonatedBy: s.impersonated_by ?? null,
      impersonatedByName: s.impersonated_by_name ?? null,
      createdAt: new Date(s.created_at).toISOString(),
      expiresAt: new Date(s.expires_at).toISOString(),
    })),
    security: {
      activeDrmSuspension: activeSuspensionRow
        ? {
            id: activeSuspensionRow.id,
            cycleNumber: Number(activeSuspensionRow.cycle_number),
            status: activeSuspensionRow.status,
            reason: activeSuspensionRow.reason,
            triggerCount: Number(activeSuspensionRow.trigger_count),
            appealMessage: activeSuspensionRow.appeal_message,
            reviewNote: activeSuspensionRow.review_note,
            suspendedAt: new Date(
              activeSuspensionRow.suspended_at,
            ).toISOString(),
          }
        : null,
      drmSuspensionHistory: rawDrmSuspensions.map((d) => ({
        id: d.id,
        cycleNumber: Number(d.cycle_number),
        status: d.status,
        reason: d.reason,
        triggerCount: Number(d.trigger_count),
        appealMessage: d.appeal_message,
        appealedAt: d.appealed_at
          ? new Date(d.appealed_at).toISOString()
          : null,
        reviewNote: d.review_note,
        reviewedAt: d.reviewed_at
          ? new Date(d.reviewed_at).toISOString()
          : null,
        reinstatedAt: d.reinstated_at
          ? new Date(d.reinstated_at).toISOString()
          : null,
        suspendedAt: new Date(d.suspended_at).toISOString(),
      })),
      recentDrmEventsTotal: Number(secRow.recent_drm_events_total ?? 0),
      recentDrmEvents: rawDrmEvents.map((e) => ({
        id: e.id,
        eventType: e.event_type,
        severity: e.risk_level,
        createdAt: new Date(e.created_at).toISOString(),
      })),
      banHistory: rawBanHistory.map((b) => ({
        id: b.id,
        action: b.action,
        reason: b.reason,
        banExpires: b.ban_expires,
        actorName: b.actor_name,
        createdAt: new Date(b.created_at).toISOString(),
      })),
      auditLogsTotal: Number(secRow.audit_logs_total ?? 0),
      auditLogs,
    },
  };
}

export async function verifyUserEmailManually(
  actor: ActorContext,
  targetUserId: string,
  input: AdminUserActionReasonInput,
): Promise<{ emailVerified: boolean; alreadyVerified: boolean }> {
  return db.transaction(async (tx) => {
    const target = await assertCanModerateTargetUser(tx, actor, targetUserId, {
      allowSelf: isSuperAdminRole(actor.role),
      staffErrorMessage:
        "Hanya Super Admin yang dapat memverifikasi email akun staf internal.",
    });

    if (target.emailVerified) {
      return { emailVerified: true, alreadyVerified: true };
    }

    const emailPattern = `%${escapeLikePattern(target.email.toLowerCase())}%`;
    await tx
      .update(user)
      .set({ emailVerified: true, updatedAt: new Date() })
      .where(eq(user.id, targetUserId));

    // Purge stale verification OTP / tokens for this email.
    await tx
      .delete(verification)
      .where(
        or(
          ilike(verification.identifier, emailPattern),
          eq(verification.value, targetUserId),
        ),
      );

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "user.email.verify_manual",
        targetType: "user",
        targetId: targetUserId,
        reason: input.reason,
        metadata: {
          beforeEmailVerified: target.emailVerified,
          afterEmailVerified: true,
        },
        reqId: actor.reqId,
        ipAddress: actor.ipAddress,
      },
      tx,
    );

    return { emailVerified: true, alreadyVerified: false };
  });
}

export async function changeUserEmailManually(
  actor: ActorContext,
  targetUserId: string,
  input: AdminUserChangeEmailInput,
): Promise<{
  email: string;
  emailVerified: boolean;
  revokedSessions: number;
}> {
  if (!isSuperAdminRole(actor.role)) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Hanya Super Admin yang dapat mengganti alamat email pengguna secara manual.",
    );
  }

  return db.transaction(async (tx) => {
    const target = await assertCanModerateTargetUser(tx, actor, targetUserId, {
      allowSelf: false,
      lockSuperAdminRoles: true,
      selfErrorCode: "CANNOT_CHANGE_OWN_EMAIL_ADMIN",
      selfErrorMessage:
        "Gunakan menu Pengaturan Akun untuk mengubah alamat email Anda sendiri.",
      superAdminErrorCode: "CANNOT_MODIFY_SUPER_ADMIN",
      superAdminErrorMessage:
        "Alamat email akun Super Admin lain tidak dapat diubah dari panel ini.",
    });

    const normalizedNewEmail = input.newEmail.trim().toLowerCase();
    const currentEmailLower = target.email.trim().toLowerCase();

    const [conflict] = await tx
      .select({ id: user.id })
      .from(user)
      .where(sql`lower(${user.email}) = ${normalizedNewEmail}`)
      .limit(1);

    if (conflict && conflict.id !== targetUserId) {
      throw new HttpError(
        409,
        "EMAIL_ALREADY_USED",
        "Alamat email baru sudah terdaftar pada akun lain.",
      );
    }

    if (
      normalizedNewEmail === currentEmailLower &&
      target.emailVerified === input.verifyEmail
    ) {
      return {
        email: target.email,
        emailVerified: target.emailVerified,
        revokedSessions: 0,
      };
    }

    await tx
      .update(user)
      .set({
        email: normalizedNewEmail,
        emailVerified: input.verifyEmail,
        updatedAt: new Date(),
      })
      .where(eq(user.id, targetUserId));

    const oldEmailPattern = `%${escapeLikePattern(currentEmailLower)}%`;
    const newEmailPattern = `%${escapeLikePattern(normalizedNewEmail)}%`;
    await tx
      .delete(verification)
      .where(
        or(
          ilike(verification.identifier, oldEmailPattern),
          ilike(verification.identifier, newEmailPattern),
          eq(verification.value, targetUserId),
        ),
      );

    let revokedSessions = 0;
    if (input.revokeSessions) {
      const deleted = await tx
        .delete(session)
        .where(eq(session.userId, targetUserId))
        .returning({ id: session.id });
      revokedSessions = deleted.length;
    }

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "user.email.change_manual",
        targetType: "user",
        targetId: targetUserId,
        reason: input.reason,
        metadata: {
          beforeEmail: target.email,
          afterEmail: normalizedNewEmail,
          beforeEmailVerified: target.emailVerified,
          afterEmailVerified: input.verifyEmail,
          revokedSessions,
        },
        reqId: actor.reqId,
        ipAddress: actor.ipAddress,
      },
      tx,
    );

    return {
      email: normalizedNewEmail,
      emailVerified: input.verifyEmail,
      revokedSessions,
    };
  });
}

export async function sendUserPasswordReset(
  actor: ActorContext,
  targetUserId: string,
  input: AdminUserActionReasonInput,
  options: { enforceRateLimit?: boolean } = {},
): Promise<{
  sent: boolean;
  email: string;
  hasPasswordAccount: boolean;
  authProviders: string[];
  deliveryMode: "email" | "dev_log";
}> {
  const { target, authProviders, hasPasswordAccount } = await db.transaction(
    async (tx) => {
      const moderated = await assertCanModerateTargetUser(
        tx,
        actor,
        targetUserId,
        {
          allowSelf: isSuperAdminRole(actor.role),
          staffErrorMessage:
            "Hanya Super Admin yang dapat mengirim tautan reset sandi untuk akun staf internal.",
        },
      );

      const accounts = await tx
        .select({
          providerId: account.providerId,
          hasPassword: sql<boolean>`${account.password} IS NOT NULL`,
        })
        .from(account)
        .where(eq(account.userId, targetUserId));

      return {
        target: moderated,
        authProviders: [...new Set(accounts.map((a) => a.providerId))],
        hasPasswordAccount: accounts.some(
          (a) => a.providerId === "credential" && a.hasPassword,
        ),
      };
    },
  );

  if (options.enforceRateLimit ?? process.env.NODE_ENV !== "test") {
    passwordResetPerTargetLimiter(targetUserId);
  }

  const { deliveryMode } = await dispatchAdminPasswordResetEmail(target.email);

  await recordAdminAudit({
    actorUserId: actor.id,
    actorName: actor.name ?? null,
    actorEmail: actor.email ?? null,
    actorRole: actor.role,
    action: "user.password.send_reset",
    targetType: "user",
    targetId: targetUserId,
    reason: input.reason,
    metadata: {
      targetEmail: target.email,
      authProviders,
      hasPasswordAccount,
      deliveryMode,
    },
    reqId: actor.reqId,
    ipAddress: actor.ipAddress,
  });

  return {
    sent: true,
    email: target.email,
    hasPasswordAccount,
    authProviders,
    deliveryMode,
  };
}

export async function mutateUserNakama(
  actor: ActorContext,
  targetUserId: string,
  input: AdminUserNakamaMutationInput,
): Promise<{
  isNakamaActive: boolean;
  expiresAt: string | null;
  paidExpiresAt: string | null;
  complimentaryDaysBalance: number;
  idempotentReplay?: boolean;
}> {
  const now = new Date();
  return db.transaction(async (tx) => {
    // Lock parent user row first to serialize against concurrent admin requests
    // and Midtrans payment webhooks on first-time or returning memberships.
    const [target] = await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, targetUserId))
      .for("no key update")
      .limit(1);

    if (!target) {
      throw new HttpError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
    }

    const [current] = await tx
      .select()
      .from(memberships)
      .where(eq(memberships.userId, targetUserId))
      .for("update")
      .limit(1);

    const paidExpiresAt = await computePaidMembershipExpiresAt(
      tx,
      targetUserId,
    );

    if (input.action === "revoke") {
      const activeAdjustments = await tx
        .select({
          id: membershipAdjustments.id,
          days: membershipAdjustments.days,
        })
        .from(membershipAdjustments)
        .where(
          and(
            eq(membershipAdjustments.userId, targetUserId),
            isNull(membershipAdjustments.revokedAt),
          ),
        );

      const hasPaidActive = Boolean(paidExpiresAt && paidExpiresAt > now);

      if (activeAdjustments.length === 0) {
        if (hasPaidActive) {
          throw new HttpError(
            409,
            "PAID_MEMBERSHIP_PROTECTED",
            "Pelanggan ini memiliki langganan Nakama berbayar aktif tanpa tambahan hari komplementer. Untuk membatalkan langganan berbayar, gunakan aksi Refund & Revoke di menu Transaksi & Order.",
          );
        }

        // Handle legacy complimentary memberships row without adjustment entries.
        if (current && !current.canceledAt && current.expiresAt > now) {
          await tx
            .update(memberships)
            .set({ canceledAt: now, expiresAt: now })
            .where(eq(memberships.userId, targetUserId));
          await recalculateMembershipEntitlement(tx, targetUserId, {
            now,
            keepCanceledRow: true,
          });
          await recordAdminAudit(
            {
              actorUserId: actor.id,
              actorName: actor.name ?? null,
              actorEmail: actor.email ?? null,
              actorRole: actor.role,
              action: "user.nakama.revoke",
              targetType: "user",
              targetId: targetUserId,
              reason: input.reason,
              metadata: {
                beforeExpiresAt: current.expiresAt.toISOString(),
                afterExpiresAt: now.toISOString(),
                paidFloorExpiresAt: null,
                revokedAdjustmentCount: 0,
              },
              reqId: actor.reqId,
              ipAddress: actor.ipAddress,
            },
            tx,
          );
          return {
            isNakamaActive: false,
            expiresAt: now.toISOString(),
            paidExpiresAt: null,
            complimentaryDaysBalance: 0,
          };
        }

        return {
          isNakamaActive: false,
          expiresAt: current?.expiresAt.toISOString() ?? null,
          paidExpiresAt: null,
          complimentaryDaysBalance: 0,
        };
      }

      await tx
        .update(membershipAdjustments)
        .set({
          revokedAt: now,
          revokedByUserId: actor.id,
          revokeReason: input.reason,
        })
        .where(
          and(
            eq(membershipAdjustments.userId, targetUserId),
            isNull(membershipAdjustments.revokedAt),
          ),
        );

      const recomputed = await recalculateMembershipEntitlement(
        tx,
        targetUserId,
        { now, keepCanceledRow: true },
      );

      await recordAdminAudit(
        {
          actorUserId: actor.id,
          actorName: actor.name ?? null,
          actorEmail: actor.email ?? null,
          actorRole: actor.role,
          action: "user.nakama.revoke",
          targetType: "user",
          targetId: targetUserId,
          reason: input.reason,
          metadata: {
            beforeExpiresAt: current?.expiresAt.toISOString() ?? null,
            afterExpiresAt:
              recomputed.expiresAt?.toISOString() ?? now.toISOString(),
            paidFloorExpiresAt: recomputed.paidExpiresAt?.toISOString() ?? null,
            revokedAdjustmentCount: activeAdjustments.length,
          },
          reqId: actor.reqId,
          ipAddress: actor.ipAddress,
        },
        tx,
      );

      return {
        isNakamaActive: recomputed.isNakamaActive,
        expiresAt: recomputed.expiresAt
          ? recomputed.expiresAt.toISOString()
          : now.toISOString(),
        paidExpiresAt: recomputed.paidExpiresAt
          ? recomputed.paidExpiresAt.toISOString()
          : null,
        complimentaryDaysBalance: recomputed.complimentaryDaysBalance,
      };
    }

    // action === "grant_extend"
    if (input.requestId) {
      const [existingGrant] = await tx
        .select({ id: membershipAdjustments.id })
        .from(membershipAdjustments)
        .where(
          and(
            eq(membershipAdjustments.userId, targetUserId),
            eq(membershipAdjustments.requestId, input.requestId),
          ),
        )
        .limit(1);

      if (existingGrant) {
        const snapshot = await recalculateMembershipEntitlement(
          tx,
          targetUserId,
          { now },
        );
        return {
          isNakamaActive: snapshot.isNakamaActive,
          expiresAt: snapshot.expiresAt?.toISOString() ?? null,
          paidExpiresAt: snapshot.paidExpiresAt?.toISOString() ?? null,
          complimentaryDaysBalance: snapshot.complimentaryDaysBalance,
          idempotentReplay: true,
        };
      }
    }

    // Preserve any legacy manual membership days that existed before membership_adjustments.
    if (current && !current.canceledAt && current.expiresAt > now) {
      const existingActiveAdjustments = await tx
        .select({ id: membershipAdjustments.id })
        .from(membershipAdjustments)
        .where(
          and(
            eq(membershipAdjustments.userId, targetUserId),
            isNull(membershipAdjustments.revokedAt),
          ),
        )
        .limit(1);

      const floor = paidExpiresAt && paidExpiresAt > now ? paidExpiresAt : now;
      if (
        existingActiveAdjustments.length === 0 &&
        current.expiresAt.getTime() > floor.getTime()
      ) {
        const legacyDays = Math.max(
          1,
          Math.ceil((current.expiresAt.getTime() - floor.getTime()) / DAY_MS),
        );
        await tx.insert(membershipAdjustments).values({
          userId: targetUserId,
          actorUserId: actor.id,
          days: legacyDays,
          reason: "Penyesuaian saldo komplementer sebelumnya",
          grantedAt: new Date(now.getTime() - 1000),
        });
      }
    }

    const days = input.days ?? 30;
    await tx.insert(membershipAdjustments).values({
      userId: targetUserId,
      requestId: input.requestId ?? null,
      actorUserId: actor.id,
      days,
      reason: input.reason,
      grantedAt: now,
    });

    const recomputed = await recalculateMembershipEntitlement(
      tx,
      targetUserId,
      { now },
    );

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "user.nakama.grant_extend",
        targetType: "user",
        targetId: targetUserId,
        reason: input.reason,
        metadata: {
          daysAdded: days,
          requestId: input.requestId ?? null,
          beforeExpiresAt: current?.expiresAt.toISOString() ?? null,
          afterExpiresAt: recomputed.expiresAt?.toISOString() ?? null,
          paidFloorExpiresAt: recomputed.paidExpiresAt?.toISOString() ?? null,
          complimentaryDaysBalance: recomputed.complimentaryDaysBalance,
        },
        reqId: actor.reqId,
        ipAddress: actor.ipAddress,
      },
      tx,
    );

    return {
      isNakamaActive: recomputed.isNakamaActive,
      expiresAt: recomputed.expiresAt?.toISOString() ?? null,
      paidExpiresAt: recomputed.paidExpiresAt?.toISOString() ?? null,
      complimentaryDaysBalance: recomputed.complimentaryDaysBalance,
    };
  });
}

export async function banUserAccount(
  actor: ActorContext,
  targetUserId: string,
  input: AdminUserBanInput,
): Promise<{ banned: boolean; banExpires: string | null }> {
  const banExpires = input.expiresInDays
    ? new Date(Date.now() + input.expiresInDays * DAY_MS)
    : null;

  await db.transaction(async (tx) => {
    await assertCanModerateTargetUser(tx, actor, targetUserId, {
      allowSelf: false,
      lockSuperAdminRoles: true,
      selfErrorCode: "CANNOT_BAN_SELF",
      selfErrorMessage: "Tidak dapat memblokir akun sendiri.",
      superAdminErrorCode: "CANNOT_BAN_SUPER_ADMIN",
      superAdminErrorMessage: "Akun Super Admin tidak dapat diban langsung.",
      staffErrorMessage:
        "Hanya Super Admin yang dapat memblokir akun staf internal.",
    });

    await tx
      .update(user)
      .set({
        banned: true,
        banReason: input.reason,
        banExpires,
        updatedAt: new Date(),
      })
      .where(eq(user.id, targetUserId));

    await tx.delete(session).where(eq(session.userId, targetUserId));

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "user.ban",
        targetType: "user",
        targetId: targetUserId,
        reason: input.reason,
        metadata: { banExpires: banExpires?.toISOString() ?? "permanent" },
        reqId: actor.reqId,
        ipAddress: actor.ipAddress,
      },
      tx,
    );
  });

  return {
    banned: true,
    banExpires: banExpires ? banExpires.toISOString() : null,
  };
}

export async function unbanUserAccount(
  actor: ActorContext,
  targetUserId: string,
  input: AdminUserActionReasonInput,
): Promise<{ banned: boolean; alreadyUnbanned: boolean }> {
  return db.transaction(async (tx) => {
    const target = await assertCanModerateTargetUser(tx, actor, targetUserId, {
      allowSelf: false,
      lockSuperAdminRoles: true,
      selfErrorCode: "CANNOT_UNBAN_SELF",
      selfErrorMessage: "Tidak dapat mencabut pembatasan akun sendiri.",
      superAdminErrorCode: "CANNOT_MODERATE_STAFF",
      superAdminErrorMessage:
        "Akun Super Admin tidak dapat dimodifikasi oleh tindakan ini.",
      staffErrorMessage:
        "Hanya Super Admin yang dapat mencabut pembatasan akun staf internal.",
    });

    if (!target.banned) {
      return { banned: false, alreadyUnbanned: true };
    }

    await tx
      .update(user)
      .set({
        banned: false,
        banReason: null,
        banExpires: null,
        updatedAt: new Date(),
      })
      .where(eq(user.id, targetUserId));

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "user.unban",
        targetType: "user",
        targetId: targetUserId,
        reason: input.reason,
        metadata: {
          beforeBanned: Boolean(target.banned),
          beforeBanReason: target.banReason ?? null,
          beforeBanExpires: target.banExpires
            ? target.banExpires.toISOString()
            : null,
        },
        reqId: actor.reqId,
        ipAddress: actor.ipAddress,
      },
      tx,
    );

    return { banned: false, alreadyUnbanned: false };
  });
}

export async function revokeUserSession(
  actor: ActorContext,
  targetUserId: string,
  input: AdminUserActionReasonInput,
  sessionId?: string,
): Promise<{ revokedCount: number }> {
  const revokedCount = await db.transaction(async (tx) => {
    await assertCanModerateTargetUser(tx, actor, targetUserId, {
      allowSelf: true,
      staffErrorMessage:
        "Anda tidak memiliki izin untuk mencabut sesi akun staf ini.",
      superAdminErrorMessage:
        "Anda tidak memiliki izin untuk mencabut sesi akun Super Admin ini.",
    });

    const deleted = sessionId
      ? await tx
          .delete(session)
          .where(
            and(eq(session.id, sessionId), eq(session.userId, targetUserId)),
          )
          .returning({ id: session.id })
      : await tx
          .delete(session)
          .where(eq(session.userId, targetUserId))
          .returning({ id: session.id });

    if (sessionId && deleted.length === 0) {
      throw new HttpError(
        404,
        "SESSION_NOT_FOUND",
        "Sesi perangkat tidak ditemukan atau sudah berakhir.",
      );
    }

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: sessionId ? "user.session.revoke" : "user.sessions.revoke_all",
        targetType: "user",
        targetId: targetUserId,
        reason: input.reason,
        metadata: {
          revokedCount: deleted.length,
          sessionId: sessionId ?? null,
        },
        reqId: actor.reqId,
        ipAddress: actor.ipAddress,
      },
      tx,
    );

    return deleted.length;
  });

  return { revokedCount };
}
