import { and, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import type {
  AdminAuditDailyVolumePointDto,
  AdminAuditLogDto,
  AdminAuditLogsResponseDto,
} from "@starter/shared/types";
import type { AdminAuditLogQuery } from "@starter/shared/validators/admin";
import { db } from "../db";
import { adminAuditLogs, user } from "../db/schema";
import { getRequestContext } from "../lib/request-context";
import { escapeLikePattern } from "../lib/sql-utils";

const REDACTED_SUBSTRINGS = [
  "password",
  "token",
  "secret",
  "cookie",
  "authorization",
  "apikey",
  "serverkey",
  "accountnumber",
  "otp",
];

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[_-]/g, "");
  return REDACTED_SUBSTRINGS.some((sub) => normalized.includes(sub));
}

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      clean[k] = isSensitiveKey(k) ? "[REDACTED]" : sanitizeValue(v, depth + 1);
    }
    return clean;
  }
  return value;
}

export function sanitizeMetadata(
  input?: Record<string, unknown> | null,
): Record<string, unknown> | null {
  if (!input) return null;
  return sanitizeValue(input, 0) as Record<string, unknown>;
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
    actorRole: params.actorRole,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId ?? null,
    reason: params.reason?.trim() || null,
    metadataJson: sanitizeMetadata(params.metadata),
    reqId: resolvedReqId,
    ipAddress: params.ipAddress ?? null,
  });
}

export async function hydrateAuditLogs(
  rows: Array<typeof adminAuditLogs.$inferSelect>,
): Promise<AdminAuditLogDto[]> {
  if (rows.length === 0) return [];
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
      actorEmail: actor?.email ?? row.actorEmail ?? "-",
      actorRole: row.actorRole,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId ?? null,
      reason: row.reason ?? null,
      metadataJson: row.metadataJson ?? null,
      reqId: row.reqId ?? null,
      ipAddress: row.ipAddress ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  });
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

export async function listAdminAuditLogs(
  query: AdminAuditLogQuery,
): Promise<AdminAuditLogsResponseDto> {
  const baseConditions = [];
  if (query.actorUserId) {
    baseConditions.push(eq(adminAuditLogs.actorUserId, query.actorUserId));
  }
  if (query.action) {
    baseConditions.push(eq(adminAuditLogs.action, query.action));
  }
  if (query.targetType) {
    baseConditions.push(eq(adminAuditLogs.targetType, query.targetType));
  }
  if (query.search) {
    const pattern = `%${escapeLikePattern(query.search)}%`;
    baseConditions.push(
      or(
        ilike(adminAuditLogs.action, pattern),
        ilike(adminAuditLogs.targetId, pattern),
        ilike(adminAuditLogs.reason, pattern),
        ilike(adminAuditLogs.reqId, pattern),
        ilike(adminAuditLogs.actorName, pattern),
        ilike(adminAuditLogs.actorEmail, pattern),
      ),
    );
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

  const whereClause =
    tableConditions.length > 0 ? and(...tableConditions) : undefined;
  const volumeWhereClause =
    baseConditions.length > 0 ? and(...baseConditions) : undefined;

  const [rows, totalRow, volumeRows] = await Promise.all([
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
        users: sql<number>`count(*) FILTER (WHERE ${adminAuditLogs.targetType} = 'user' AND ${adminAuditLogs.action} NOT LIKE 'team.%')::int`,
        partners: sql<number>`count(*) FILTER (WHERE ${adminAuditLogs.targetType} IN ('publisher', 'author_application', 'community_calendar', 'book'))::int`,
        finance: sql<number>`count(*) FILTER (WHERE ${adminAuditLogs.targetType} IN ('membership_order', 'economic_config', 'affiliate_campaign', 'royalty_settlement', 'escrow', 'payout_bank_account', 'payout_disbursement', 'claim_batch'))::int`,
        moderation: sql<number>`count(*) FILTER (WHERE ${adminAuditLogs.targetType} IN ('community_event', 'event_report', 'reading_spot', 'book_review', 'paragraph_comment', 'creator_post', 'drm_suspension'))::int`,
        system: sql<number>`count(*) FILTER (WHERE ${adminAuditLogs.action} LIKE 'team.%' OR ${adminAuditLogs.targetType} NOT IN ('user', 'publisher', 'author_application', 'community_calendar', 'book', 'membership_order', 'economic_config', 'affiliate_campaign', 'royalty_settlement', 'escrow', 'payout_bank_account', 'payout_disbursement', 'claim_batch', 'community_event', 'event_report', 'reading_spot', 'book_review', 'paragraph_comment', 'creator_post', 'drm_suspension'))::int`,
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
  const data = await hydrateAuditLogs(rows);
  return {
    data,
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + data.length < total,
    },
    dailyVolume,
  };
}
