import {
  and,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { isSuperAdminRole } from "@starter/shared/permissions";
import type {
  AdminAuditActorOptionDto,
  AdminAuditDailyVolumePointDto,
  AdminAuditLogDto,
  AdminAuditLogsResponseDto,
} from "@starter/shared/types";
import type {
  AdminAuditCategory,
  AdminAuditLogExportQuery,
  AdminAuditLogQuery,
} from "@starter/shared/validators/admin";
import { db } from "../db";
import { adminAuditLogs, user } from "../db/schema";
import { buildCsvDocument } from "../lib/csv";
import { getRequestContext } from "../lib/request-context";
import { escapeLikePattern } from "../lib/sql-utils";

const MAX_SANITIZE_DEPTH = 8;
const MAX_STRING_LENGTH = 2000;
const MAX_ARRAY_ITEMS = 100;
const MAX_OBJECT_KEYS = 100;
const MAX_METADATA_BYTES = 16_384;
const MAX_AUDIT_EXPORT_ROWS = 5_000;

const REDACTED_SUBSTRINGS = [
  "password",
  "passphrase",
  "token",
  "secret",
  "cookie",
  "authorization",
  "bearer",
  "jwt",
  "apikey",
  "serverkey",
  "privatekey",
  "accesskey",
  "encryptionkey",
  "credential",
  "signature",
  "accountnumber",
  "norekening",
  "iban",
  "nik",
  "npwp",
  "otp",
];

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[_-]/g, "");
  return REDACTED_SUBSTRINGS.some((sub) => normalized.includes(sub));
}

function truncateString(text: string, maxLen = MAX_STRING_LENGTH): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen)}…[TRUNCATED]`;
}

function sanitizeValue(
  value: unknown,
  depth = 0,
  seen: WeakSet<object> = new WeakSet(),
): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return truncateString(value);
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : String(value);
  }
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "function" || typeof value === "symbol") {
    return undefined;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (Buffer.isBuffer(value) || ArrayBuffer.isView(value)) {
    return "[BINARY_OMITTED]";
  }
  if (value instanceof Error) {
    return {
      name: truncateString(value.name, 120),
      message: truncateString(value.message),
    };
  }

  if (depth > MAX_SANITIZE_DEPTH) {
    return "[TRUNCATED_DEPTH]";
  }

  if (typeof value === "object") {
    if (seen.has(value)) {
      return "[CIRCULAR]";
    }
    seen.add(value);
    try {
      if (Array.isArray(value)) {
        const sliced = value.slice(0, MAX_ARRAY_ITEMS);
        const result = sliced.map((item) =>
          sanitizeValue(item, depth + 1, seen),
        );
        if (value.length > MAX_ARRAY_ITEMS) {
          result.push(`[TRUNCATED_ITEMS:${value.length - MAX_ARRAY_ITEMS}]`);
        }
        return result;
      }

      const entries = Object.entries(value as Record<string, unknown>);
      const clean: Record<string, unknown> = {};
      const limit = Math.min(entries.length, MAX_OBJECT_KEYS);
      for (let i = 0; i < limit; i += 1) {
        const [k, v] = entries[i]!;
        if (isSensitiveKey(k)) {
          clean[k] = "[REDACTED]";
        } else {
          const sanitized = sanitizeValue(v, depth + 1, seen);
          if (sanitized !== undefined) {
            clean[k] = sanitized;
          }
        }
      }
      if (entries.length > MAX_OBJECT_KEYS) {
        clean.__truncatedKeys = entries.length - MAX_OBJECT_KEYS;
      }
      return clean;
    } finally {
      seen.delete(value);
    }
  }

  return String(value);
}

export function sanitizeMetadata(
  input?: Record<string, unknown> | null,
): Record<string, unknown> | null {
  if (!input) return null;
  const cleaned = sanitizeValue(input, 0, new WeakSet());
  if (!cleaned || typeof cleaned !== "object" || Array.isArray(cleaned)) {
    return null;
  }
  const serialized = JSON.stringify(cleaned);
  const byteLength = Buffer.byteLength(serialized, "utf8");
  if (byteLength <= MAX_METADATA_BYTES) {
    return cleaned as Record<string, unknown>;
  }
  return {
    _truncated: true,
    _originalBytes: byteLength,
    preview: serialized.slice(0, 2000),
  };
}

export function maskAuditIpAddress(
  ip: string | null | undefined,
  canViewRawIp: boolean,
): string | null {
  if (!ip) return null;
  if (canViewRawIp) return ip;
  if (ip.includes(".")) {
    const parts = ip.split(".");
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.x.x`;
  }
  if (ip.includes(":")) {
    const parts = ip.split(":");
    return `${parts.slice(0, 2).join(":")}:xxxx`;
  }
  return "[disamarkan]";
}

export type RecordAdminAuditParams = {
  actorUserId: string;
  actorName?: string | null;
  actorEmail?: string | null;
  actorRole: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  reason?: string | null;
  metadata?: Record<string, unknown> | null;
  reqId?: string | null;
  ipAddress?: string | null;
};

export async function recordAdminAudit(
  params: RecordAdminAuditParams,
  txOrDb: Pick<typeof db, "insert" | "select"> = db,
): Promise<void> {
  const resolvedReqId =
    (params.reqId ?? getRequestContext()?.reqId ?? null)?.slice(0, 80) ?? null;

  let actorName = params.actorName ?? null;
  let actorEmail = params.actorEmail ?? null;
  if (!actorName || !actorEmail) {
    const [actorRow] = await txOrDb
      .select({ name: user.name, email: user.email })
      .from(user)
      .where(eq(user.id, params.actorUserId))
      .limit(1);
    actorName = actorName ?? actorRow?.name ?? null;
    actorEmail = actorEmail ?? actorRow?.email ?? null;
  }

  await txOrDb.insert(adminAuditLogs).values({
    actorUserId: params.actorUserId,
    actorName,
    actorEmail,
    actorRole: params.actorRole.slice(0, 120),
    action: params.action.slice(0, 80),
    targetType: params.targetType.slice(0, 40),
    targetId: params.targetId ?? null,
    reason: params.reason?.trim() || null,
    metadataJson: sanitizeMetadata(params.metadata),
    reqId: resolvedReqId,
    ipAddress: params.ipAddress ? params.ipAddress.slice(0, 64) : null,
  });
}

export async function hydrateAuditLogs(
  rows: Array<typeof adminAuditLogs.$inferSelect>,
  options: { callerRole?: string | null } = {},
): Promise<AdminAuditLogDto[]> {
  if (rows.length === 0) return [];
  const canViewFullIdentity = isSuperAdminRole(options.callerRole);
  const actorIds = [
    ...new Set(
      rows.map((r) => r.actorUserId).filter((id): id is string => Boolean(id)),
    ),
  ];
  const actors =
    actorIds.length > 0
      ? await db
          .select({
            id: user.id,
            name: user.name,
            email: user.email,
            image: user.image,
          })
          .from(user)
          .where(inArray(user.id, actorIds))
      : [];
  const actorMap = new Map(actors.map((a) => [a.id, a]));

  return rows.map((row) => {
    const actor = row.actorUserId ? actorMap.get(row.actorUserId) : undefined;
    return {
      id: row.id,
      actorUserId: row.actorUserId ?? null,
      actorName: actor?.name ?? row.actorName ?? "Staf AnzaBook",
      actorEmail: canViewFullIdentity
        ? (actor?.email ?? row.actorEmail ?? "-")
        : "",
      actorImage: actor?.image ?? null,
      actorRole: row.actorRole,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId ?? null,
      reason: row.reason ?? null,
      metadataJson: row.metadataJson ?? null,
      reqId: row.reqId ?? null,
      ipAddress: maskAuditIpAddress(row.ipAddress, canViewFullIdentity),
      createdAt: row.createdAt.toISOString(),
    };
  });
}

function buildCategoryCondition(
  category: AdminAuditCategory | undefined,
): SQL | undefined {
  if (!category) return undefined;
  switch (category) {
    case "users":
      return sql`${adminAuditLogs.action} LIKE 'user.%'`;
    case "catalog":
      return sql`${adminAuditLogs.action} LIKE 'catalog.%'`;
    case "partners":
      return sql`(${adminAuditLogs.action} LIKE 'partners.%' OR ${adminAuditLogs.action} LIKE 'partner.%')`;
    case "economics":
      return sql`${adminAuditLogs.action} LIKE 'economics.%'`;
    case "finance":
      return sql`${adminAuditLogs.action} LIKE 'finance.%'`;
    case "events":
      return sql`${adminAuditLogs.action} LIKE 'events.%'`;
    case "spots":
      return sql`${adminAuditLogs.action} LIKE 'spots.%'`;
    case "moderation":
      return sql`${adminAuditLogs.action} LIKE 'moderation.%'`;
    case "drm":
      return sql`${adminAuditLogs.action} LIKE 'drm.%'`;
    case "team":
      return sql`${adminAuditLogs.action} LIKE 'team.%'`;
    case "audit":
      return sql`${adminAuditLogs.action} LIKE 'audit.%'`;
  }
}

function buildAuditFilterConditions(
  query: AdminAuditLogExportQuery,
  isCallerSuper: boolean,
): { baseConditions: SQL[]; tableConditions: SQL[] } {
  const baseConditions: SQL[] = [];

  if (!isCallerSuper) {
    baseConditions.push(sql`${adminAuditLogs.action} NOT LIKE 'team.%'`);
  }
  if (query.actorUserId) {
    baseConditions.push(eq(adminAuditLogs.actorUserId, query.actorUserId));
  }
  const categoryCond = buildCategoryCondition(query.category);
  if (categoryCond) {
    baseConditions.push(categoryCond);
  }
  if (query.action) {
    baseConditions.push(eq(adminAuditLogs.action, query.action));
  }
  if (query.targetType) {
    baseConditions.push(eq(adminAuditLogs.targetType, query.targetType));
  }
  if (query.search) {
    const pattern = `%${escapeLikePattern(query.search)}%`;
    const searchClauses: SQL[] = [
      ilike(adminAuditLogs.action, pattern),
      ilike(adminAuditLogs.targetId, pattern),
      ilike(adminAuditLogs.reason, pattern),
      ilike(adminAuditLogs.reqId, pattern),
      ilike(adminAuditLogs.actorName, pattern),
    ];
    if (isCallerSuper) {
      searchClauses.push(ilike(adminAuditLogs.actorEmail, pattern));
    }
    baseConditions.push(or(...searchClauses)!);
  }

  const tableConditions = [...baseConditions];
  if (query.from) {
    const fromDate = new Date(`${query.from}T00:00:00+07:00`);
    if (!Number.isNaN(fromDate.getTime())) {
      tableConditions.push(gte(adminAuditLogs.createdAt, fromDate));
    }
  }
  if (query.to) {
    const toDate = new Date(`${query.to}T23:59:59.999+07:00`);
    if (!Number.isNaN(toDate.getTime())) {
      tableConditions.push(lte(adminAuditLogs.createdAt, toDate));
    }
  }

  return { baseConditions, tableConditions };
}

type DailyVolumeRow = {
  bucket_date: string;
  total: number;
  users: number;
  partners: number;
  finance: number;
  moderation: number;
  system: number;
};

type ActorDistinctRow = {
  actor_user_id: string;
  actor_name: string | null;
  actor_email: string | null;
  actor_role: string;
  user_name: string | null;
  user_email: string | null;
  user_image: string | null;
};

const DAILY_VOLUME_DOMAIN_EXPR = sql`CASE
  WHEN ${adminAuditLogs.action} LIKE 'team.%' OR ${adminAuditLogs.action} LIKE 'audit.%' THEN 'system'
  WHEN ${adminAuditLogs.targetType} = 'user' THEN 'users'
  WHEN ${adminAuditLogs.targetType} IN ('publisher', 'author_application', 'community_calendar', 'book', 'publisher_member', 'community_member') THEN 'partners'
  WHEN ${adminAuditLogs.targetType} IN ('membership_order', 'book_purchase', 'economic_config', 'affiliate_campaign', 'royalty_settlement', 'escrow', 'payout_bank_account', 'payout_disbursement', 'claim_batch', 'wallet_account') THEN 'finance'
  WHEN ${adminAuditLogs.targetType} IN ('community_event', 'event_report', 'reading_spot', 'reading_spot_report', 'reading_spot_review', 'book_review', 'paragraph_comment', 'creator_post', 'creator_content_report', 'book_highlight', 'reading_session', 'drm_suspension', 'drm_watermark') THEN 'moderation'
  ELSE 'system'
END`;

export async function listAdminAuditLogs(
  query: AdminAuditLogQuery,
  options: { callerRole?: string | null } = {},
): Promise<AdminAuditLogsResponseDto> {
  const isCallerSuper = isSuperAdminRole(options.callerRole);
  const { baseConditions, tableConditions } = buildAuditFilterConditions(
    query,
    isCallerSuper,
  );

  const whereClause =
    tableConditions.length > 0 ? and(...tableConditions) : undefined;
  const volumeWhereClause =
    baseConditions.length > 0 ? and(...baseConditions) : undefined;

  const [rows, totalRow, volumeRows, actorRows] = await Promise.all([
    db
      .select()
      .from(adminAuditLogs)
      .where(whereClause)
      .orderBy(desc(adminAuditLogs.createdAt), desc(adminAuditLogs.id))
      .limit(query.limit)
      .offset(query.offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(adminAuditLogs)
      .where(whereClause),
    db
      .select({
        bucket_date: sql<string>`to_char(date_trunc('day', ${adminAuditLogs.createdAt} AT TIME ZONE 'Asia/Jakarta'), 'YYYY-MM-DD')`,
        total: sql<number>`count(*)::int`,
        users: sql<number>`count(*) FILTER (WHERE ${DAILY_VOLUME_DOMAIN_EXPR} = 'users')::int`,
        partners: sql<number>`count(*) FILTER (WHERE ${DAILY_VOLUME_DOMAIN_EXPR} = 'partners')::int`,
        finance: sql<number>`count(*) FILTER (WHERE ${DAILY_VOLUME_DOMAIN_EXPR} = 'finance')::int`,
        moderation: sql<number>`count(*) FILTER (WHERE ${DAILY_VOLUME_DOMAIN_EXPR} = 'moderation')::int`,
        system: sql<number>`count(*) FILTER (WHERE ${DAILY_VOLUME_DOMAIN_EXPR} = 'system')::int`,
      })
      .from(adminAuditLogs)
      .where(
        volumeWhereClause
          ? and(
              volumeWhereClause,
              gte(
                adminAuditLogs.createdAt,
                new Date(Date.now() - 14 * 24 * 60 * 60 * 1000),
              ),
            )
          : gte(
              adminAuditLogs.createdAt,
              new Date(Date.now() - 14 * 24 * 60 * 60 * 1000),
            ),
      )
      .groupBy(sql`1`)
      .orderBy(sql`1 ASC`),
    db.execute<ActorDistinctRow>(sql`
      SELECT
        l.actor_user_id,
        l.actor_name,
        l.actor_email,
        l.actor_role,
        u.name AS user_name,
        u.email AS user_email,
        u.image AS user_image
      FROM (
        SELECT DISTINCT ON (actor_user_id)
          actor_user_id,
          actor_name,
          actor_email,
          actor_role,
          created_at
        FROM admin_audit_logs
        WHERE actor_user_id IS NOT NULL
          ${isCallerSuper ? sql`` : sql`AND action NOT LIKE 'team.%'`}
        ORDER BY actor_user_id, created_at DESC
      ) l
      LEFT JOIN "user" u ON u.id = l.actor_user_id
      ORDER BY l.created_at DESC
      LIMIT 50
    `),
  ]);

  // Fill a continuous 14-day WIB date range so Chart 6 has zero gaps.
  const volumeByDate = new Map<string, DailyVolumeRow>();
  for (const row of volumeRows) {
    volumeByDate.set(row.bucket_date, row);
  }
  const dailyVolume: AdminAuditDailyVolumePointDto[] = [];
  const nowShifted = new Date(Date.now() + 7 * 60 * 60 * 1000);
  for (let i = 13; i >= 0; i -= 1) {
    const d = new Date(nowShifted.getTime() - i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    const existing = volumeByDate.get(key);
    dailyVolume.push({
      date: key,
      total: Number(existing?.total ?? 0),
      users: Number(existing?.users ?? 0),
      partners: Number(existing?.partners ?? 0),
      finance: Number(existing?.finance ?? 0),
      moderation: Number(existing?.moderation ?? 0),
      system: Number(existing?.system ?? 0),
    });
  }

  const total = totalRow[0]?.count ?? 0;
  const data = await hydrateAuditLogs(rows, {
    callerRole: options.callerRole,
  });
  const availableActors: AdminAuditActorOptionDto[] = actorRows.rows.map(
    (r) => ({
      id: r.actor_user_id,
      name: r.user_name ?? r.actor_name ?? "Staf AnzaBook",
      email: isCallerSuper ? (r.user_email ?? r.actor_email ?? "") : "",
      image: r.user_image ?? null,
      role: r.actor_role,
    }),
  );

  return {
    data,
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + data.length < total,
    },
    dailyVolume,
    availableActors,
  };
}

export async function exportAdminAuditLogsCsv(
  query: AdminAuditLogExportQuery,
  actor: {
    id: string;
    name?: string | null;
    email?: string | null;
    role: string;
    reqId?: string | null;
    ipAddress?: string | null;
  },
): Promise<{
  csv: string;
  total: number;
  exportedCount: number;
  truncated: boolean;
}> {
  const isCallerSuper = isSuperAdminRole(actor.role);
  const { tableConditions } = buildAuditFilterConditions(query, isCallerSuper);
  const whereClause =
    tableConditions.length > 0 ? and(...tableConditions) : undefined;

  const [fetchedRows, totalRow] = await Promise.all([
    db
      .select()
      .from(adminAuditLogs)
      .where(whereClause)
      .orderBy(desc(adminAuditLogs.createdAt), desc(adminAuditLogs.id))
      .limit(MAX_AUDIT_EXPORT_ROWS + 1),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(adminAuditLogs)
      .where(whereClause),
  ]);

  const truncated = fetchedRows.length > MAX_AUDIT_EXPORT_ROWS;
  const rowsToExport = truncated
    ? fetchedRows.slice(0, MAX_AUDIT_EXPORT_ROWS)
    : fetchedRows;
  const total = totalRow[0]?.count ?? rowsToExport.length;

  const hydrated = await hydrateAuditLogs(rowsToExport, {
    callerRole: actor.role,
  });

  const headers = [
    "Waktu (ISO)",
    "Aktor",
    "Email Aktor",
    "Peran",
    "Aksi",
    "Target",
    "ID Target",
    "Alasan",
    "Request ID",
    "IP",
  ];
  const csvRows = hydrated.map((log) => [
    log.createdAt,
    log.actorName,
    log.actorEmail,
    log.actorRole,
    log.action,
    log.targetType,
    log.targetId ?? "",
    log.reason ?? "",
    log.reqId ?? "",
    log.ipAddress ?? "",
  ]);
  const csv = buildCsvDocument(headers, csvRows);

  await recordAdminAudit({
    actorUserId: actor.id,
    actorName: actor.name ?? null,
    actorEmail: actor.email ?? null,
    actorRole: actor.role,
    action: "audit.logs.export",
    targetType: "audit_log",
    targetId: null,
    reason: `Ekspor CSV log audit (${hydrated.length} baris)`,
    metadata: {
      filters: {
        actorUserId: query.actorUserId ?? null,
        category: query.category ?? null,
        action: query.action ?? null,
        targetType: query.targetType ?? null,
        search: query.search ?? null,
        from: query.from ?? null,
        to: query.to ?? null,
      },
      exportedCount: hydrated.length,
      totalMatching: total,
      truncated,
    },
    reqId: actor.reqId ?? null,
    ipAddress: actor.ipAddress ?? null,
  });

  return {
    csv,
    total,
    exportedCount: hydrated.length,
    truncated,
  };
}
