import { and, desc, eq, gte, ilike, inArray, or, sql } from "drizzle-orm";
import {
  DEFAULT_ROLE,
  hasStaffAccess,
  isSuperAdminRole,
  roleHasPermission,
} from "@starter/shared/permissions";
import type {
  AdminPaginatedResponse,
  AdminUserDossierDto,
  AdminUserListItemDto,
} from "@starter/shared/types";
import type {
  AdminUserActionReasonInput,
  AdminUserBanInput,
  AdminUserNakamaMutationInput,
  AdminUsersListQuery,
} from "@starter/shared/validators/admin";
import { db } from "../db";
import {
  adminAuditLogs,
  bookHighlights,
  bookPurchases,
  bookReviews,
  books,
  communityCalendarMembers,
  communityCalendars,
  creatorPosts,
  drmReaderSuspensions,
  drmSecurityEvents,
  membershipOrders,
  memberships,
  publisherMembers,
  publishers,
  readingSessions,
  session,
  user,
  userShelves,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import { escapeLikePattern } from "../lib/sql-utils";
import { hydrateAuditLogs, recordAdminAudit } from "./admin-audit.service";

type ActorContext = {
  id: string;
  role: string;
  reqId?: string | null;
  ipAddress?: string | null;
};

export async function listAdminUsers(
  query: AdminUsersListQuery,
): Promise<AdminPaginatedResponse<AdminUserListItemDto>> {
  const now = new Date();
  const conditions = [];

  if (query.search) {
    const pattern = `%${escapeLikePattern(query.search)}%`;
    conditions.push(
      or(
        ilike(user.name, pattern),
        ilike(user.email, pattern),
        ilike(user.username, pattern),
        eq(user.id, query.search),
      ),
    );
  }

  if (query.filter === "verified_author") {
    conditions.push(eq(user.authorStatus, "verified"));
  } else if (query.filter === "banned") {
    conditions.push(eq(user.banned, true));
  } else if (query.filter === "email_unverified") {
    conditions.push(eq(user.emailVerified, false));
  } else if (query.filter === "nakama_active") {
    conditions.push(
      sql`EXISTS (
        SELECT 1 FROM ${memberships}
        WHERE ${memberships.userId} = ${user.id}
          AND ${memberships.canceledAt} IS NULL
          AND ${memberships.expiresAt} >= ${now}
      )`,
    );
  } else if (query.filter === "drm_suspended") {
    conditions.push(
      sql`EXISTS (
        SELECT 1 FROM ${drmReaderSuspensions}
        WHERE ${drmReaderSuspensions.userId} = ${user.id}
          AND ${drmReaderSuspensions.status} IN ('suspended', 'appeal_pending')
      )`,
    );
  } else if (query.filter === "partner_manager") {
    conditions.push(
      or(
        sql`EXISTS (
          SELECT 1 FROM ${publisherMembers}
          WHERE ${publisherMembers.userId} = ${user.id}
        )`,
        sql`EXISTS (
          SELECT 1 FROM ${communityCalendarMembers}
          WHERE ${communityCalendarMembers.userId} = ${user.id}
        )`,
      )!,
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, totalRow] = await Promise.all([
    db
      .select()
      .from(user)
      .where(whereClause)
      .orderBy(desc(user.createdAt), desc(user.id))
      .limit(query.limit)
      .offset(query.offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(user)
      .where(whereClause),
  ]);

  const userIds = rows.map((r) => r.id);
  const [membershipRows, pubRows, calRows, drmRows] =
    userIds.length > 0
      ? await Promise.all([
          db
            .select({
              userId: memberships.userId,
              expiresAt: memberships.expiresAt,
              canceledAt: memberships.canceledAt,
            })
            .from(memberships)
            .where(inArray(memberships.userId, userIds)),
          db
            .select({ userId: publisherMembers.userId })
            .from(publisherMembers)
            .where(inArray(publisherMembers.userId, userIds)),
          db
            .select({ userId: communityCalendarMembers.userId })
            .from(communityCalendarMembers)
            .where(inArray(communityCalendarMembers.userId, userIds)),
          db
            .select({
              userId: drmReaderSuspensions.userId,
              status: drmReaderSuspensions.status,
            })
            .from(drmReaderSuspensions)
            .where(
              and(
                inArray(drmReaderSuspensions.userId, userIds),
                or(
                  eq(drmReaderSuspensions.status, "suspended"),
                  eq(drmReaderSuspensions.status, "appeal_pending"),
                ),
              ),
            ),
        ])
      : [[], [], [], []];

  const membershipMap = new Map(membershipRows.map((m) => [m.userId, m]));
  const partnerManagerSet = new Set([
    ...pubRows.map((p) => p.userId),
    ...calRows.map((c) => c.userId),
  ]);
  const drmSuspendedSet = new Set(drmRows.map((d) => d.userId));

  const data: AdminUserListItemDto[] = rows.map((row) => {
    const m = membershipMap.get(row.id);
    const isNakamaActive = Boolean(
      m && !m.canceledAt && m.expiresAt.getTime() > now.getTime(),
    );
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
      nakamaExpiresAt: m ? m.expiresAt.toISOString() : null,
      isNakamaActive,
      isDrmSuspended: drmSuspendedSet.has(row.id),
      banned: Boolean(row.banned),
      banReason: row.banReason ?? null,
      banExpires: row.banExpires ? row.banExpires.toISOString() : null,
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
  callerRole?: string | null,
): Promise<AdminUserDossierDto> {
  const now = new Date();
  const canReadOrders =
    !callerRole ||
    roleHasPermission(callerRole, { finance: ["read-orders"] }) ||
    roleHasPermission(callerRole, { finance: ["read-summary"] });
  const canReadSessions =
    !callerRole || roleHasPermission(callerRole, { users: ["revoke-session"] });
  const canReadDrm =
    !callerRole || roleHasPermission(callerRole, { drm: ["read"] });
  const canReadAudit =
    !callerRole || roleHasPermission(callerRole, { audit: ["read"] });

  const [account] = await db
    .select()
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  if (!account) {
    throw new HttpError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  const [
    membershipRow,
    managedPubs,
    managedCals,
    mOrders,
    bPurchases,
    shelfCountRow,
    highlightCountRow,
    reviewCountRow,
    postCountRow,
    recentSessionRows,
    activeSessions,
    activeDrmRow,
    recentDrmEventRows,
    auditLogRows,
  ] = await Promise.all([
    db
      .select()
      .from(memberships)
      .where(eq(memberships.userId, userId))
      .limit(1),
    db
      .select({
        id: publishers.id,
        name: publishers.name,
        slug: publishers.slug,
        role: publisherMembers.role,
      })
      .from(publisherMembers)
      .innerJoin(publishers, eq(publisherMembers.publisherId, publishers.id))
      .where(eq(publisherMembers.userId, userId)),
    db
      .select({
        id: communityCalendars.id,
        name: communityCalendars.name,
        slug: communityCalendars.slug,
        role: communityCalendarMembers.role,
      })
      .from(communityCalendarMembers)
      .innerJoin(
        communityCalendars,
        eq(communityCalendarMembers.calendarId, communityCalendars.id),
      )
      .where(eq(communityCalendarMembers.userId, userId)),
    canReadOrders
      ? db
          .select({
            id: membershipOrders.id,
            planId: membershipOrders.planId,
            status: membershipOrders.status,
            priceIdr: membershipOrders.priceIdr,
            subtotalIdr: membershipOrders.subtotalIdr,
            beneficiaryId: membershipOrders.beneficiaryId,
            paidAt: membershipOrders.paidAt,
            createdAt: membershipOrders.createdAt,
          })
          .from(membershipOrders)
          .where(
            or(
              eq(membershipOrders.buyerId, userId),
              eq(membershipOrders.beneficiaryId, userId),
            ),
          )
          .orderBy(desc(membershipOrders.createdAt))
          .limit(20)
      : Promise.resolve([]),
    canReadOrders
      ? db
          .select({
            id: bookPurchases.id,
            bookTitle: books.title,
            bookSlug: books.slug,
            priceIdr: bookPurchases.priceIdr,
            status: bookPurchases.status,
            createdAt: bookPurchases.createdAt,
          })
          .from(bookPurchases)
          .innerJoin(books, eq(bookPurchases.bookId, books.id))
          .where(eq(bookPurchases.userId, userId))
          .orderBy(desc(bookPurchases.createdAt))
          .limit(20)
      : Promise.resolve([]),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(userShelves)
      .where(eq(userShelves.userId, userId)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(bookHighlights)
      .where(eq(bookHighlights.userId, userId)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(bookReviews)
      .where(eq(bookReviews.userId, userId)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(creatorPosts)
      .where(eq(creatorPosts.authorUserId, userId)),
    db
      .select({
        id: readingSessions.id,
        bookTitle: books.title,
        durationSeconds: readingSessions.durationSeconds,
        pagesRead: readingSessions.pagesRead,
        createdAt: readingSessions.createdAt,
      })
      .from(readingSessions)
      .innerJoin(books, eq(readingSessions.bookId, books.id))
      .where(eq(readingSessions.userId, userId))
      .orderBy(desc(readingSessions.createdAt))
      .limit(15),
    canReadSessions
      ? db
          .select({
            id: session.id,
            ipAddress: session.ipAddress,
            userAgent: session.userAgent,
            impersonatedBy: session.impersonatedBy,
            createdAt: session.createdAt,
            expiresAt: session.expiresAt,
          })
          .from(session)
          .where(and(eq(session.userId, userId), gte(session.expiresAt, now)))
          .orderBy(desc(session.createdAt))
      : Promise.resolve([]),
    canReadDrm
      ? db
          .select({
            id: drmReaderSuspensions.id,
            status: drmReaderSuspensions.status,
            reason: drmReaderSuspensions.lastEventType,
            triggerCount: drmReaderSuspensions.triggerCount,
            suspendedAt: drmReaderSuspensions.suspendedAt,
          })
          .from(drmReaderSuspensions)
          .where(
            and(
              eq(drmReaderSuspensions.userId, userId),
              or(
                eq(drmReaderSuspensions.status, "suspended"),
                eq(drmReaderSuspensions.status, "appeal_pending"),
              ),
            ),
          )
          .orderBy(desc(drmReaderSuspensions.suspendedAt))
          .limit(1)
      : Promise.resolve([]),
    canReadDrm
      ? db
          .select({
            id: drmSecurityEvents.id,
            eventType: drmSecurityEvents.eventType,
            riskLevel: drmSecurityEvents.riskLevel,
            createdAt: drmSecurityEvents.createdAt,
          })
          .from(drmSecurityEvents)
          .where(eq(drmSecurityEvents.userId, userId))
          .orderBy(desc(drmSecurityEvents.createdAt))
          .limit(10)
      : Promise.resolve([]),
    canReadAudit
      ? db
          .select()
          .from(adminAuditLogs)
          .where(
            and(
              eq(adminAuditLogs.targetType, "user"),
              eq(adminAuditLogs.targetId, userId),
            ),
          )
          .orderBy(desc(adminAuditLogs.createdAt))
          .limit(20)
      : Promise.resolve([]),
  ]);

  const m = membershipRow[0];
  const isNakamaActive = Boolean(
    m && !m.canceledAt && m.expiresAt.getTime() > now.getTime(),
  );
  const hydratedAuditLogs = await hydrateAuditLogs(auditLogRows);

  return {
    profile: {
      id: account.id,
      name: account.name,
      email: account.email,
      username: account.username ?? null,
      image: account.image ?? null,
      emailVerified: account.emailVerified,
      role: account.role || DEFAULT_ROLE,
      authorStatus: account.authorStatus,
      isPartnerManager: managedPubs.length > 0 || managedCals.length > 0,
      nakamaExpiresAt: m ? m.expiresAt.toISOString() : null,
      isNakamaActive,
      isDrmSuspended: Boolean(activeDrmRow[0]),
      banned: Boolean(account.banned),
      banReason: account.banReason ?? null,
      banExpires: account.banExpires ? account.banExpires.toISOString() : null,
      createdAt: account.createdAt.toISOString(),
      bio: account.bio,
      locationCity: account.locationCity ?? null,
      managedPublishers: managedPubs,
      managedCommunities: managedCals,
    },
    orders: {
      membershipOrders: mOrders.map((o) => ({
        id: o.id,
        planName: o.planId,
        status: o.status,
        priceIdr: o.priceIdr,
        subtotalIdr: o.subtotalIdr ?? null,
        isGift: Boolean(o.beneficiaryId && o.beneficiaryId !== userId),
        paidAt: o.paidAt ? o.paidAt.toISOString() : null,
        createdAt: o.createdAt.toISOString(),
      })),
      bookPurchases: bPurchases.map((p) => ({
        id: p.id,
        bookTitle: p.bookTitle,
        bookSlug: p.bookSlug,
        priceIdr: p.priceIdr,
        status: p.status,
        createdAt: p.createdAt.toISOString(),
      })),
    },
    reading: {
      shelfCount: shelfCountRow[0]?.count ?? 0,
      highlightCount: highlightCountRow[0]?.count ?? 0,
      reviewCount: reviewCountRow[0]?.count ?? 0,
      creatorPostCount: postCountRow[0]?.count ?? 0,
      recentSessions: recentSessionRows.map((s) => ({
        id: s.id,
        bookTitle: s.bookTitle,
        durationSeconds: s.durationSeconds,
        pagesRead: s.pagesRead,
        createdAt: s.createdAt.toISOString(),
      })),
    },
    sessions: activeSessions.map((s) => ({
      id: s.id,
      ipAddress: s.ipAddress ?? null,
      userAgent: s.userAgent ?? null,
      impersonatedBy: s.impersonatedBy ?? null,
      createdAt: s.createdAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
    })),
    security: {
      activeDrmSuspension: activeDrmRow[0]
        ? {
            id: activeDrmRow[0].id,
            status: activeDrmRow[0].status,
            reason: activeDrmRow[0].reason,
            triggerCount: activeDrmRow[0].triggerCount,
            suspendedAt: activeDrmRow[0].suspendedAt.toISOString(),
          }
        : null,
      recentDrmEvents: recentDrmEventRows.map((e) => ({
        id: e.id,
        eventType: e.eventType,
        severity: e.riskLevel,
        createdAt: e.createdAt.toISOString(),
      })),
      auditLogs: hydratedAuditLogs,
    },
  };
}

export async function verifyUserEmailManually(
  actor: ActorContext,
  targetUserId: string,
  input: AdminUserActionReasonInput,
): Promise<{ emailVerified: boolean }> {
  const [target] = await db
    .select({
      id: user.id,
      email: user.email,
      emailVerified: user.emailVerified,
    })
    .from(user)
    .where(eq(user.id, targetUserId))
    .limit(1);

  if (!target) {
    throw new HttpError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  await db.transaction(async (tx) => {
    await tx
      .update(user)
      .set({ emailVerified: true, updatedAt: new Date() })
      .where(eq(user.id, targetUserId));

    await recordAdminAudit(
      {
        actorUserId: actor.id,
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
  });

  return { emailVerified: true };
}

export async function mutateUserNakama(
  actor: ActorContext,
  targetUserId: string,
  input: AdminUserNakamaMutationInput,
): Promise<{ isNakamaActive: boolean; expiresAt: string | null }> {
  const [target] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, targetUserId))
    .limit(1);

  if (!target) {
    throw new HttpError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  const now = new Date();
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(memberships)
      .where(eq(memberships.userId, targetUserId))
      .for("update")
      .limit(1);

    if (input.action === "revoke") {
      if (current) {
        await tx
          .update(memberships)
          .set({ canceledAt: now, expiresAt: now })
          .where(eq(memberships.userId, targetUserId));
      }
      await recordAdminAudit(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "user.nakama.revoke",
          targetType: "user",
          targetId: targetUserId,
          reason: input.reason,
          metadata: {
            beforeExpiresAt: current?.expiresAt.toISOString() ?? null,
          },
          reqId: actor.reqId,
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return { isNakamaActive: false, expiresAt: now.toISOString() };
    }

    const days = input.days ?? 30;
    const baseDate =
      current &&
      !current.canceledAt &&
      current.expiresAt.getTime() > now.getTime()
        ? current.expiresAt
        : now;
    const nextExpiresAt = new Date(
      baseDate.getTime() + days * 24 * 60 * 60 * 1000,
    );

    await tx
      .insert(memberships)
      .values({
        userId: targetUserId,
        expiresAt: nextExpiresAt,
        canceledAt: null,
      })
      .onConflictDoUpdate({
        target: memberships.userId,
        set: { expiresAt: nextExpiresAt, canceledAt: null },
      });

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "user.nakama.grant_extend",
        targetType: "user",
        targetId: targetUserId,
        reason: input.reason,
        metadata: {
          daysAdded: days,
          beforeExpiresAt: current?.expiresAt.toISOString() ?? null,
          afterExpiresAt: nextExpiresAt.toISOString(),
        },
        reqId: actor.reqId,
        ipAddress: actor.ipAddress,
      },
      tx,
    );

    return { isNakamaActive: true, expiresAt: nextExpiresAt.toISOString() };
  });
}

export async function banUserAccount(
  actor: ActorContext,
  targetUserId: string,
  input: AdminUserBanInput,
): Promise<{ banned: boolean; banExpires: string | null }> {
  if (actor.id === targetUserId) {
    throw new HttpError(
      400,
      "CANNOT_BAN_SELF",
      "Tidak dapat memblokir akun sendiri.",
    );
  }

  const [target] = await db
    .select({ id: user.id, role: user.role })
    .from(user)
    .where(eq(user.id, targetUserId))
    .limit(1);

  if (!target) {
    throw new HttpError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }
  if (isSuperAdminRole(target.role)) {
    throw new HttpError(
      403,
      "CANNOT_BAN_SUPER_ADMIN",
      "Akun Super Admin tidak dapat diban langsung.",
    );
  }
  if (hasStaffAccess(target.role) && !isSuperAdminRole(actor.role)) {
    throw new HttpError(
      403,
      "CANNOT_MODERATE_STAFF",
      "Hanya Super Admin yang dapat memblokir akun staf internal.",
    );
  }

  const banExpires = input.expiresInDays
    ? new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000)
    : null;

  await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext('anzabook:super_admin_roles'))`,
    );

    const [freshTarget] = await tx
      .select({ id: user.id, role: user.role })
      .from(user)
      .where(eq(user.id, targetUserId))
      .limit(1);
    if (!freshTarget) {
      throw new HttpError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
    }
    if (isSuperAdminRole(freshTarget.role)) {
      throw new HttpError(
        403,
        "CANNOT_BAN_SUPER_ADMIN",
        "Akun Super Admin tidak dapat diban langsung.",
      );
    }
    if (hasStaffAccess(freshTarget.role) && !isSuperAdminRole(actor.role)) {
      throw new HttpError(
        403,
        "CANNOT_MODERATE_STAFF",
        "Hanya Super Admin yang dapat memblokir akun staf internal.",
      );
    }

    await tx
      .update(user)
      .set({
        banned: true,
        banReason: input.reason,
        banExpires,
        updatedAt: new Date(),
      })
      .where(eq(user.id, targetUserId));

    // Immediately terminate active sessions for the banned user.
    await tx.delete(session).where(eq(session.userId, targetUserId));

    await recordAdminAudit(
      {
        actorUserId: actor.id,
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
): Promise<{ banned: boolean }> {
  const [target] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, targetUserId))
    .limit(1);

  if (!target) {
    throw new HttpError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  await db.transaction(async (tx) => {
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
        actorRole: actor.role,
        action: "user.unban",
        targetType: "user",
        targetId: targetUserId,
        reason: input.reason,
        reqId: actor.reqId,
        ipAddress: actor.ipAddress,
      },
      tx,
    );
  });

  return { banned: false };
}

export async function revokeUserSession(
  actor: ActorContext,
  targetUserId: string,
  sessionId?: string,
): Promise<{ revokedCount: number }> {
  const [target] = await db
    .select({ id: user.id, role: user.role })
    .from(user)
    .where(eq(user.id, targetUserId))
    .limit(1);

  if (!target) {
    throw new HttpError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }
  if (
    targetUserId !== actor.id &&
    (isSuperAdminRole(target.role) ||
      (hasStaffAccess(target.role) && !isSuperAdminRole(actor.role)))
  ) {
    throw new HttpError(
      403,
      "CANNOT_MODERATE_STAFF",
      "Anda tidak memiliki izin untuk mencabut sesi akun staf ini.",
    );
  }

  const result = await db.transaction(async (tx) => {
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

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: sessionId ? "user.session.revoke" : "user.sessions.revoke_all",
        targetType: "user",
        targetId: targetUserId,
        reason: sessionId
          ? `Mencabut sesi perangkat ${sessionId}`
          : "Memaksa keluar seluruh perangkat aktif",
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

  return { revokedCount: result };
}
