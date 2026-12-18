import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import type {
  AdminAuditLogDto,
  AdminPaginatedResponse,
  AdminPartnerAuthorDossierDto,
  AdminPartnerAuthorRowDto,
  AdminPartnerCommunityDossierDto,
  AdminPartnerCommunityRowDto,
  AdminPartnerLinkedBookDto,
  AdminPartnerMemberDto,
  AdminPartnerPublisherDossierDto,
  AdminPartnerPublisherRowDto,
  AdminPartnersSummaryDto,
} from "@starter/shared/types";
import type {
  AdminAddCommunityMemberInput,
  AdminAddPublisherMemberInput,
  AdminAuthorBookLinkInput,
  AdminPartnerAuthorsQuery,
  AdminPartnerCommunitiesQuery,
  AdminPartnerPublishersQuery,
  AdminUpdateCommunityMemberRoleInput,
  AdminUpdatePublisherLegalityInput,
  AdminUpdatePublisherMemberRoleInput,
} from "@starter/shared/validators/admin";
import { db } from "../db";
import {
  adminAuditLogs,
  authorApplications,
  books,
  communityCalendarFollowers,
  communityCalendarMembers,
  communityCalendars,
  communityEvents,
  publisherMembers,
  publishers,
  user,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import { escapeLikePattern } from "../lib/sql-utils";
import { recordAdminAudit } from "./admin-audit.service";
import type { AdminActorContext } from "./admin-economics.service";

function isUserActivelyBanned(target: {
  banned: boolean | null;
  banExpires: Date | null;
}): boolean {
  if (!target.banned) return false;
  if (!target.banExpires) return true;
  return target.banExpires.getTime() > Date.now();
}

function mapAuditRow(
  log: typeof adminAuditLogs.$inferSelect,
): AdminAuditLogDto {
  return {
    id: log.id,
    actorUserId: log.actorUserId ?? null,
    actorName: log.actorName ?? "Sistem",
    actorEmail: log.actorEmail ?? "-",
    actorRole: log.actorRole,
    action: log.action,
    targetType: log.targetType,
    targetId: log.targetId ?? null,
    reason: log.reason ?? null,
    metadataJson: (log.metadataJson as Record<string, unknown> | null) ?? null,
    reqId: log.reqId ?? null,
    ipAddress: null,
    createdAt: log.createdAt.toISOString(),
  };
}

export async function getAdminPartnersSummary(): Promise<AdminPartnersSummaryDto> {
  const [[pubRow], [authorAppRow], [directAuthorRow], [comRow], countryRows] =
    await Promise.all([
      db
        .select({
          total: sql<number>`COUNT(*)::int`,
          pending: sql<number>`COUNT(*) FILTER (WHERE ${publishers.verificationStatus} = 'pending')::int`,
          verified: sql<number>`COUNT(*) FILTER (WHERE ${publishers.verificationStatus} = 'verified')::int`,
          rejected: sql<number>`COUNT(*) FILTER (WHERE ${publishers.verificationStatus} = 'rejected')::int`,
        })
        .from(publishers),
      db
        .select({
          total: sql<number>`COUNT(*)::int`,
          pending: sql<number>`COUNT(*) FILTER (WHERE ${authorApplications.status} = 'pending')::int`,
          verified: sql<number>`COUNT(*) FILTER (WHERE ${authorApplications.status} = 'verified')::int`,
          rejected: sql<number>`COUNT(*) FILTER (WHERE ${authorApplications.status} = 'rejected')::int`,
        })
        .from(authorApplications),
      db
        .select({
          total: sql<number>`COUNT(*)::int`,
          pending: sql<number>`COUNT(*) FILTER (WHERE ${user.authorStatus} = 'pending')::int`,
          verified: sql<number>`COUNT(*) FILTER (WHERE ${user.authorStatus} = 'verified')::int`,
          rejected: sql<number>`COUNT(*) FILTER (WHERE ${user.authorStatus} = 'rejected')::int`,
        })
        .from(user)
        .where(
          and(
            inArray(user.authorStatus, ["pending", "verified", "rejected"]),
            sql`NOT EXISTS (SELECT 1 FROM ${authorApplications} WHERE ${authorApplications.userId} = ${user.id})`,
          ),
        ),
      db
        .select({
          total: sql<number>`COUNT(*)::int`,
          pending: sql<number>`COUNT(*) FILTER (WHERE ${communityCalendars.verificationStatus} = 'pending')::int`,
          verified: sql<number>`COUNT(*) FILTER (WHERE ${communityCalendars.verificationStatus} = 'verified')::int`,
          rejected: sql<number>`COUNT(*) FILTER (WHERE ${communityCalendars.verificationStatus} = 'rejected')::int`,
        })
        .from(communityCalendars),
      db
        .select({
          countryCode: publishers.countryCode,
          count: sql<number>`COUNT(*)::int`,
        })
        .from(publishers)
        .groupBy(publishers.countryCode)
        .orderBy(desc(sql<number>`COUNT(*)::int`), asc(publishers.countryCode))
        .limit(8),
    ]);

  const pubStats = {
    total: pubRow?.total ?? 0,
    pending: pubRow?.pending ?? 0,
    verified: pubRow?.verified ?? 0,
    rejected: pubRow?.rejected ?? 0,
  };
  const authorStats = {
    total: (authorAppRow?.total ?? 0) + (directAuthorRow?.total ?? 0),
    pending: (authorAppRow?.pending ?? 0) + (directAuthorRow?.pending ?? 0),
    verified: (authorAppRow?.verified ?? 0) + (directAuthorRow?.verified ?? 0),
    rejected: (authorAppRow?.rejected ?? 0) + (directAuthorRow?.rejected ?? 0),
  };
  const communityStats = {
    total: comRow?.total ?? 0,
    pending: comRow?.pending ?? 0,
    verified: comRow?.verified ?? 0,
    rejected: comRow?.rejected ?? 0,
  };

  return {
    publishers: pubStats,
    authors: authorStats,
    communities: communityStats,
    totalPendingQueue:
      pubStats.pending + authorStats.pending + communityStats.pending,
    pillarStatusChart: [
      {
        pillar: "Penerbit Mitra",
        pending: pubStats.pending,
        verified: pubStats.verified,
        rejected: pubStats.rejected,
      },
      {
        pillar: "Penulis Resmi",
        pending: authorStats.pending,
        verified: authorStats.verified,
        rejected: authorStats.rejected,
      },
      {
        pillar: "Komunitas",
        pending: communityStats.pending,
        verified: communityStats.verified,
        rejected: communityStats.rejected,
      },
    ],
    publisherCountries: countryRows.map((row) => ({
      countryCode: row.countryCode || "ID",
      count: row.count,
    })),
  };
}

export async function listAdminPartnerPublishers(
  query: AdminPartnerPublishersQuery,
): Promise<AdminPaginatedResponse<AdminPartnerPublisherRowDto>> {
  const conditions = [];
  if (query.status !== "all") {
    conditions.push(eq(publishers.verificationStatus, query.status));
  }
  if (query.countryCode?.trim()) {
    conditions.push(
      eq(publishers.countryCode, query.countryCode.trim().toUpperCase()),
    );
  }
  if (query.registrationType !== "all") {
    conditions.push(eq(publishers.registrationType, query.registrationType));
  }
  if (query.search?.trim()) {
    const escaped = escapeLikePattern(query.search.trim());
    const pattern = `%${escaped}%`;
    conditions.push(
      or(
        ilike(publishers.name, pattern),
        ilike(publishers.slug, pattern),
        ilike(publishers.registrationNumber, pattern),
        ilike(publishers.ikapiNumber, pattern),
        ilike(publishers.city, pattern),
        ilike(publishers.contactEmail, pattern),
        sql`EXISTS (
          SELECT 1
          FROM ${publisherMembers}
          INNER JOIN ${user} ON ${publisherMembers.userId} = ${user.id}
          WHERE ${publisherMembers.publisherId} = ${publishers.id}
            AND ${user.email} ILIKE ${pattern} ESCAPE '\\'
        )`,
      ),
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const dir = query.sortDir === "asc" ? asc : desc;
  const orderByColumns =
    query.sortBy === "name"
      ? [dir(publishers.name), desc(publishers.id)]
      : [dir(publishers.createdAt), desc(publishers.id)];

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(publishers)
      .where(whereClause),
    db
      .select()
      .from(publishers)
      .where(whereClause)
      .orderBy(...orderByColumns)
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;
  const pubIds = rows.map((p) => p.id);

  // Use batched GROUP BY queries instead of correlated scalar subqueries so
  // Drizzle never drops outer table qualifiers on `"id"`.
  const [bookCountsRows, memberCountsRows] =
    pubIds.length > 0
      ? await Promise.all([
          db
            .select({
              publisherId: books.publisherId,
              booksCount: sql<number>`COUNT(*)::int`,
              activeBooksCount: sql<number>`COUNT(*) FILTER (WHERE ${books.isArchived} = false)::int`,
            })
            .from(books)
            .where(inArray(books.publisherId, pubIds))
            .groupBy(books.publisherId),
          db
            .select({
              publisherId: publisherMembers.publisherId,
              membersCount: sql<number>`COUNT(*)::int`,
            })
            .from(publisherMembers)
            .where(inArray(publisherMembers.publisherId, pubIds))
            .groupBy(publisherMembers.publisherId),
        ])
      : [[], []];

  const bookCountMap = new Map(
    bookCountsRows
      .filter((r) => r.publisherId !== null)
      .map((r) => [
        r.publisherId as string,
        { booksCount: r.booksCount, activeBooksCount: r.activeBooksCount },
      ]),
  );
  const memberCountMap = new Map(
    memberCountsRows.map((r) => [r.publisherId, r.membersCount]),
  );

  return {
    data: rows.map((pub) => {
      const counts = bookCountMap.get(pub.id);
      return {
        id: pub.id,
        slug: pub.slug,
        name: pub.name,
        countryCode: pub.countryCode,
        registrationType: pub.registrationType ?? null,
        registrationNumber: pub.registrationNumber ?? null,
        ikapiNumber: pub.ikapiNumber ?? null,
        city: pub.city ?? null,
        logoUrl: pub.logoUrl ?? null,
        contactEmail: pub.contactEmail ?? null,
        verificationStatus: pub.verificationStatus,
        rejectionReason: pub.rejectionReason ?? null,
        verifiedAt: pub.verifiedAt ? pub.verifiedAt.toISOString() : null,
        booksCount: counts?.booksCount ?? 0,
        activeBooksCount: counts?.activeBooksCount ?? 0,
        membersCount: memberCountMap.get(pub.id) ?? 0,
        hasVerificationDocuments:
          Array.isArray(pub.verificationDocuments) &&
          pub.verificationDocuments.length > 0,
        createdAt: pub.createdAt.toISOString(),
      };
    }),
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + rows.length < total,
    },
  };
}

export async function getAdminPartnerPublisherDossier(
  publisherId: string,
): Promise<AdminPartnerPublisherDossierDto> {
  const [pub] = await db
    .select()
    .from(publishers)
    .where(eq(publishers.id, publisherId))
    .limit(1);

  if (!pub) {
    throw new HttpError(
      404,
      "PUBLISHER_NOT_FOUND",
      "Penerbit tidak ditemukan.",
    );
  }

  const [members, [bookStats], recentBookRows, auditRows] = await Promise.all([
    listPublisherMembersAdmin(publisherId),
    db
      .select({
        booksCount: sql<number>`COUNT(*)::int`,
        activeBooksCount: sql<number>`COUNT(*) FILTER (WHERE ${books.isArchived} = false)::int`,
      })
      .from(books)
      .where(eq(books.publisherId, publisherId)),
    db
      .select({
        id: books.id,
        slug: books.slug,
        title: books.title,
        author: books.author,
        coverUrl: books.coverUrl,
        coverColor: books.coverColor,
        publishedYear: books.publishedYear,
        genres: books.genres,
        digitalPolicy: books.digitalPolicy,
        isArchived: books.isArchived,
        createdAt: books.createdAt,
      })
      .from(books)
      .where(eq(books.publisherId, publisherId))
      .orderBy(desc(books.createdAt), desc(books.id))
      .limit(12),
    db
      .select()
      .from(adminAuditLogs)
      .where(
        and(
          eq(adminAuditLogs.targetType, "publisher"),
          eq(adminAuditLogs.targetId, publisherId),
        ),
      )
      .orderBy(desc(adminAuditLogs.createdAt))
      .limit(10),
  ]);

  const recentBooks: AdminPartnerLinkedBookDto[] = recentBookRows.map((b) => ({
    id: b.id,
    slug: b.slug,
    title: b.title,
    author: b.author,
    coverUrl: b.coverUrl,
    coverColor: b.coverColor,
    publishedYear: b.publishedYear,
    genres: b.genres ?? [],
    digitalPolicy: b.digitalPolicy,
    isArchived: b.isArchived,
    publisherName: pub.name,
    createdAt: b.createdAt.toISOString(),
  }));

  return {
    id: pub.id,
    slug: pub.slug,
    name: pub.name,
    countryCode: pub.countryCode,
    registrationType: pub.registrationType ?? null,
    registrationNumber: pub.registrationNumber ?? null,
    ikapiNumber: pub.ikapiNumber ?? null,
    city: pub.city ?? null,
    logoUrl: pub.logoUrl ?? null,
    contactEmail: pub.contactEmail ?? null,
    verificationStatus: pub.verificationStatus,
    rejectionReason: pub.rejectionReason ?? null,
    verifiedAt: pub.verifiedAt ? pub.verifiedAt.toISOString() : null,
    booksCount: bookStats?.booksCount ?? 0,
    activeBooksCount: bookStats?.activeBooksCount ?? 0,
    membersCount: members.length,
    hasVerificationDocuments:
      Array.isArray(pub.verificationDocuments) &&
      pub.verificationDocuments.length > 0,
    createdAt: pub.createdAt.toISOString(),
    description: pub.description ?? null,
    address: pub.address ?? null,
    headerImageUrl: pub.headerImageUrl ?? null,
    socialLinks: pub.socialLinks ?? null,
    verificationDocuments: pub.verificationDocuments ?? [],
    topics: pub.topics ?? [],
    isAcceptingSubmissions: pub.isAcceptingSubmissions,
    submissionGuidelines: pub.submissionGuidelines ?? null,
    members,
    recentBooks,
    recentAuditLogs: auditRows.map(mapAuditRow),
  };
}

export async function updateAdminPublisherLegality(
  actor: AdminActorContext,
  publisherId: string,
  input: AdminUpdatePublisherLegalityInput,
): Promise<AdminPartnerPublisherDossierDto> {
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(publishers)
      .where(eq(publishers.id, publisherId))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new HttpError(
        404,
        "PUBLISHER_NOT_FOUND",
        "Penerbit tidak ditemukan.",
      );
    }

    const patch: Partial<typeof publishers.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (input.countryCode !== undefined) patch.countryCode = input.countryCode;
    if (input.registrationType !== undefined) {
      patch.registrationType = input.registrationType;
    }
    if (input.registrationNumber !== undefined) {
      patch.registrationNumber = input.registrationNumber || null;
    }
    if (input.ikapiNumber !== undefined) {
      patch.ikapiNumber = input.ikapiNumber || null;
    }
    if (input.city !== undefined) {
      patch.city = input.city || null;
    }

    const [updated] = await tx
      .update(publishers)
      .set(patch)
      .where(eq(publishers.id, publisherId))
      .returning();

    if (!updated) {
      throw new HttpError(
        500,
        "PUBLISHER_UPDATE_FAILED",
        "Gagal memperbarui data legalitas penerbit.",
      );
    }

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "partners.publisher.update_legality",
        targetType: "publisher",
        targetId: publisherId,
        reason: input.reason,
        metadata: {
          slug: updated.slug,
          before: {
            countryCode: existing.countryCode,
            registrationType: existing.registrationType,
            registrationNumber: existing.registrationNumber,
            ikapiNumber: existing.ikapiNumber,
            city: existing.city,
          },
          after: {
            countryCode: updated.countryCode,
            registrationType: updated.registrationType,
            registrationNumber: updated.registrationNumber,
            ikapiNumber: updated.ikapiNumber,
            city: updated.city,
          },
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );
  });

  return getAdminPartnerPublisherDossier(publisherId);
}

export async function listPublisherMembersAdmin(
  publisherId: string,
): Promise<AdminPartnerMemberDto[]> {
  const [pubExists] = await db
    .select({ id: publishers.id })
    .from(publishers)
    .where(eq(publishers.id, publisherId))
    .limit(1);

  if (!pubExists) {
    throw new HttpError(
      404,
      "PUBLISHER_NOT_FOUND",
      "Penerbit tidak ditemukan.",
    );
  }

  const rows = await db
    .select({
      id: publisherMembers.id,
      userId: publisherMembers.userId,
      role: publisherMembers.role,
      createdAt: publisherMembers.createdAt,
      name: user.name,
      email: user.email,
      username: user.username,
      avatarUrl: user.image,
      emailVerified: user.emailVerified,
      banned: user.banned,
      banExpires: user.banExpires,
    })
    .from(publisherMembers)
    .innerJoin(user, eq(publisherMembers.userId, user.id))
    .where(eq(publisherMembers.publisherId, publisherId))
    .orderBy(desc(publisherMembers.createdAt), desc(publisherMembers.id));

  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    name: r.name,
    email: r.email,
    username: r.username ?? null,
    avatarUrl: r.avatarUrl ?? null,
    emailVerified: Boolean(r.emailVerified),
    banned: isUserActivelyBanned({
      banned: r.banned,
      banExpires: r.banExpires,
    }),
    role: r.role,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function addPublisherMemberAdmin(
  actor: AdminActorContext,
  publisherId: string,
  input: AdminAddPublisherMemberInput,
): Promise<{ member: AdminPartnerMemberDto; created: boolean }> {
  return db.transaction(async (tx) => {
    const [pub] = await tx
      .select({ id: publishers.id, name: publishers.name })
      .from(publishers)
      .where(eq(publishers.id, publisherId))
      .for("update")
      .limit(1);
    if (!pub) {
      throw new HttpError(
        404,
        "PUBLISHER_NOT_FOUND",
        "Penerbit tidak ditemukan.",
      );
    }

    const [targetUser] = await tx
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        username: user.username,
        image: user.image,
        emailVerified: user.emailVerified,
        banned: user.banned,
        banExpires: user.banExpires,
      })
      .from(user)
      .where(eq(sql`lower(${user.email})`, input.email.trim().toLowerCase()))
      .limit(1);
    if (!targetUser) {
      throw new HttpError(
        404,
        "USER_NOT_FOUND",
        `Akun dengan email ${input.email} tidak ditemukan.`,
      );
    }
    if (isUserActivelyBanned(targetUser)) {
      throw new HttpError(
        409,
        "USER_BANNED",
        "Akun yang sedang diblokir tidak dapat ditambahkan sebagai pengurus penerbit.",
      );
    }

    const currentMembers = await tx
      .select()
      .from(publisherMembers)
      .where(eq(publisherMembers.publisherId, publisherId))
      .for("update");

    const existing = currentMembers.find((m) => m.userId === targetUser.id);
    if (existing && existing.role === "owner" && input.role !== "owner") {
      const ownerCount = currentMembers.filter(
        (m) => m.role === "owner",
      ).length;
      if (ownerCount <= 1) {
        throw new HttpError(
          400,
          "LAST_OWNER_REQUIRED",
          "Penerbit wajib memiliki minimal satu Owner. Tambahkan Owner baru sebelum mengubah peran Owner terakhir.",
        );
      }
    }

    const [member] = await tx
      .insert(publisherMembers)
      .values({
        publisherId,
        userId: targetUser.id,
        role: input.role,
      })
      .onConflictDoUpdate({
        target: [publisherMembers.publisherId, publisherMembers.userId],
        set: { role: input.role },
      })
      .returning();

    if (!member) {
      throw new HttpError(
        500,
        "MEMBER_UPSERT_FAILED",
        "Gagal menambahkan pengurus penerbit.",
      );
    }

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: existing
          ? "partners.publisher_member.update_role"
          : "partners.publisher_member.upsert",
        targetType: "publisher",
        targetId: publisherId,
        reason: input.reason,
        metadata: {
          memberUserId: targetUser.id,
          previousRole: existing?.role ?? null,
          role: input.role,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return {
      created: !existing,
      member: {
        id: member.id,
        userId: targetUser.id,
        name: targetUser.name,
        email: targetUser.email,
        username: targetUser.username ?? null,
        avatarUrl: targetUser.image ?? null,
        emailVerified: Boolean(targetUser.emailVerified),
        banned: false,
        role: member.role,
        createdAt: member.createdAt.toISOString(),
      },
    };
  });
}

export async function updatePublisherMemberRoleAdmin(
  actor: AdminActorContext,
  publisherId: string,
  memberId: string,
  input: AdminUpdatePublisherMemberRoleInput,
): Promise<AdminPartnerMemberDto> {
  return db.transaction(async (tx) => {
    const currentMembers = await tx
      .select()
      .from(publisherMembers)
      .where(eq(publisherMembers.publisherId, publisherId))
      .for("update");

    const existing = currentMembers.find((m) => m.id === memberId);
    if (!existing) {
      throw new HttpError(
        404,
        "MEMBER_NOT_FOUND",
        "Pengurus penerbit tidak ditemukan.",
      );
    }

    if (existing.role === "owner" && input.role !== "owner") {
      const ownerCount = currentMembers.filter(
        (m) => m.role === "owner",
      ).length;
      if (ownerCount <= 1) {
        throw new HttpError(
          400,
          "LAST_OWNER_REQUIRED",
          "Penerbit wajib memiliki minimal satu Owner. Tambahkan Owner baru sebelum mengubah peran Owner terakhir.",
        );
      }
    }

    const [updated] = await tx
      .update(publisherMembers)
      .set({ role: input.role })
      .where(eq(publisherMembers.id, memberId))
      .returning();

    if (!updated) {
      throw new HttpError(
        500,
        "MEMBER_UPDATE_FAILED",
        "Gagal memperbarui peran pengurus penerbit.",
      );
    }

    const [memberUser] = await tx
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        username: user.username,
        image: user.image,
        emailVerified: user.emailVerified,
        banned: user.banned,
        banExpires: user.banExpires,
      })
      .from(user)
      .where(eq(user.id, updated.userId))
      .limit(1);

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "partners.publisher_member.update_role",
        targetType: "publisher",
        targetId: publisherId,
        reason: input.reason,
        metadata: {
          memberUserId: updated.userId,
          previousRole: existing.role,
          role: updated.role,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return {
      id: updated.id,
      userId: updated.userId,
      name: memberUser?.name ?? "-",
      email: memberUser?.email ?? "-",
      username: memberUser?.username ?? null,
      avatarUrl: memberUser?.image ?? null,
      emailVerified: Boolean(memberUser?.emailVerified),
      banned: memberUser ? isUserActivelyBanned(memberUser) : false,
      role: updated.role,
      createdAt: updated.createdAt.toISOString(),
    };
  });
}

export async function removePublisherMemberAdmin(
  actor: AdminActorContext,
  publisherId: string,
  memberId: string,
  reason?: string,
): Promise<{ removed: boolean }> {
  return db.transaction(async (tx) => {
    const currentMembers = await tx
      .select()
      .from(publisherMembers)
      .where(eq(publisherMembers.publisherId, publisherId))
      .for("update");

    const existing = currentMembers.find((m) => m.id === memberId);
    if (!existing) {
      throw new HttpError(
        404,
        "MEMBER_NOT_FOUND",
        "Pengurus penerbit tidak ditemukan.",
      );
    }

    if (existing.role === "owner") {
      const ownerCount = currentMembers.filter(
        (m) => m.role === "owner",
      ).length;
      if (ownerCount <= 1) {
        throw new HttpError(
          400,
          "LAST_OWNER_REQUIRED",
          "Owner terakhir penerbit tidak dapat dihapus. Tambahkan Owner pengganti terlebih dahulu.",
        );
      }
    }

    await tx.delete(publisherMembers).where(eq(publisherMembers.id, memberId));

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "partners.publisher_member.remove",
        targetType: "publisher",
        targetId: publisherId,
        reason:
          reason?.trim() || "Penghapusan pengurus penerbit dari konsol admin",
        metadata: {
          memberUserId: existing.userId,
          previousRole: existing.role,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return { removed: true };
  });
}

export async function listAdminPartnerAuthors(
  query: AdminPartnerAuthorsQuery,
): Promise<AdminPaginatedResponse<AdminPartnerAuthorRowDto>> {
  const statusFilter = query.status !== "all" ? query.status : null;
  const searchPattern = query.search?.trim()
    ? `%${escapeLikePattern(query.search.trim())}%`
    : null;

  const whereParts = [sql`TRUE`];
  if (statusFilter) {
    whereParts.push(sql`combined.status = ${statusFilter}`);
  }
  if (searchPattern) {
    whereParts.push(
      sql`(
        combined.display_name ILIKE ${searchPattern} ESCAPE '\\'
        OR COALESCE(combined.location_city, '') ILIKE ${searchPattern} ESCAPE '\\'
        OR COALESCE(combined.user_name, '') ILIKE ${searchPattern} ESCAPE '\\'
        OR COALESCE(combined.user_email, '') ILIKE ${searchPattern} ESCAPE '\\'
        OR COALESCE(combined.user_username, '') ILIKE ${searchPattern} ESCAPE '\\'
        OR COALESCE(combined.claimed_book_title, '') ILIKE ${searchPattern} ESCAPE '\\'
      )`,
    );
  }
  const combinedWhere = sql.join(whereParts, sql` AND `);

  const orderSql =
    query.sortBy === "name"
      ? query.sortDir === "asc"
        ? sql`ORDER BY LOWER(combined.display_name) ASC, combined.id DESC`
        : sql`ORDER BY LOWER(combined.display_name) DESC, combined.id DESC`
      : query.sortDir === "asc"
        ? sql`ORDER BY combined.created_at ASC, combined.id DESC`
        : sql`ORDER BY combined.created_at DESC, combined.id DESC`;

  const pagedResult = await db.execute<{
    id: string;
    source: "application" | "direct";
    user_id: string;
    total_count: number;
  }>(sql`
    WITH combined AS (
      SELECT
        aa.id::text AS id,
        'application'::text AS source,
        aa.user_id::text AS user_id,
        aa.display_name AS display_name,
        aa.status::text AS status,
        COALESCE(aa.location_city, u.location_city) AS location_city,
        u.name AS user_name,
        u.email AS user_email,
        u.username AS user_username,
        b.title AS claimed_book_title,
        aa.created_at AS created_at
      FROM ${authorApplications} aa
      LEFT JOIN ${user} u ON u.id = aa.user_id
      LEFT JOIN ${books} b ON b.id = aa.claimed_book_id
      UNION ALL
      SELECT
        u.id::text AS id,
        'direct'::text AS source,
        u.id::text AS user_id,
        u.name AS display_name,
        u.author_status::text AS status,
        u.location_city AS location_city,
        u.name AS user_name,
        u.email AS user_email,
        u.username AS user_username,
        NULL::text AS claimed_book_title,
        u.created_at AS created_at
      FROM ${user} u
      WHERE u.author_status IN ('pending', 'verified', 'rejected')
        AND NOT EXISTS (
          SELECT 1 FROM ${authorApplications} aa2 WHERE aa2.user_id = u.id
        )
    )
    SELECT
      combined.id,
      combined.source,
      combined.user_id,
      COUNT(*) OVER()::int AS total_count
    FROM combined
    WHERE ${combinedWhere}
    ${orderSql}
    LIMIT ${query.limit}
    OFFSET ${query.offset}
  `);

  const pagedRows = pagedResult.rows;
  let total = pagedRows[0]?.total_count ?? 0;

  if (pagedRows.length === 0 && query.offset > 0) {
    const countOnly = await db.execute<{ total_count: number }>(sql`
      WITH combined AS (
        SELECT
          aa.id::text AS id,
          aa.display_name AS display_name,
          aa.status::text AS status,
          COALESCE(aa.location_city, u.location_city) AS location_city,
          u.name AS user_name,
          u.email AS user_email,
          u.username AS user_username,
          b.title AS claimed_book_title
        FROM ${authorApplications} aa
        LEFT JOIN ${user} u ON u.id = aa.user_id
        LEFT JOIN ${books} b ON b.id = aa.claimed_book_id
        UNION ALL
        SELECT
          u.id::text AS id,
          u.name AS display_name,
          u.author_status::text AS status,
          u.location_city AS location_city,
          u.name AS user_name,
          u.email AS user_email,
          u.username AS user_username,
          NULL::text AS claimed_book_title
        FROM ${user} u
        WHERE u.author_status IN ('pending', 'verified', 'rejected')
          AND NOT EXISTS (
            SELECT 1 FROM ${authorApplications} aa2 WHERE aa2.user_id = u.id
          )
      )
      SELECT COUNT(*)::int AS total_count
      FROM combined
      WHERE ${combinedWhere}
    `);
    total = countOnly.rows[0]?.total_count ?? 0;
  }

  const appIds = pagedRows
    .filter((r) => r.source === "application")
    .map((r) => r.id);
  const directUserIds = pagedRows
    .filter((r) => r.source === "direct")
    .map((r) => r.id);
  const allUserIds = Array.from(new Set(pagedRows.map((r) => r.user_id)));

  const [appDetailRows, directUserRows, linkedBooksRows] = await Promise.all([
    appIds.length > 0
      ? db
          .select({
            app: authorApplications,
            userName: user.name,
            userEmail: user.email,
            userUsername: user.username,
            userImage: user.image,
            userLocationCity: user.locationCity,
            userSocialLinks: user.socialLinks,
            userAuthorStatus: user.authorStatus,
            userEmailVerified: user.emailVerified,
            userBanned: user.banned,
            userBanExpires: user.banExpires,
            claimedBookTitle: books.title,
            claimedBookSlug: books.slug,
            claimedBookCover: books.coverUrl,
            claimedBookAuthorUserId: books.authorUserId,
          })
          .from(authorApplications)
          .leftJoin(user, eq(authorApplications.userId, user.id))
          .leftJoin(books, eq(authorApplications.claimedBookId, books.id))
          .where(inArray(authorApplications.id, appIds))
      : Promise.resolve([]),
    directUserIds.length > 0
      ? db.select().from(user).where(inArray(user.id, directUserIds))
      : Promise.resolve([]),
    allUserIds.length > 0
      ? db
          .select({
            authorUserId: books.authorUserId,
            count: sql<number>`COUNT(*)::int`,
          })
          .from(books)
          .where(inArray(books.authorUserId, allUserIds))
          .groupBy(books.authorUserId)
      : Promise.resolve([]),
  ]);

  const reviewerIds = Array.from(
    new Set(
      appDetailRows
        .map((r) => r.app.reviewedByUserId)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const reviewerRows =
    reviewerIds.length > 0
      ? await db
          .select({ id: user.id, name: user.name })
          .from(user)
          .where(inArray(user.id, reviewerIds))
      : [];

  const linkedBookMap = new Map(
    linkedBooksRows
      .filter((r) => r.authorUserId !== null)
      .map((r) => [r.authorUserId as string, r.count]),
  );
  const reviewerMap = new Map(reviewerRows.map((r) => [r.id, r.name]));
  const appMap = new Map(appDetailRows.map((r) => [r.app.id, r]));
  const directMap = new Map(directUserRows.map((u) => [u.id, u]));

  const data: AdminPartnerAuthorRowDto[] = [];
  for (const item of pagedRows) {
    if (item.source === "application") {
      const r = appMap.get(item.id);
      if (!r) continue;
      data.push({
        id: r.app.id,
        userId: r.app.userId,
        displayName: r.app.displayName,
        bio: r.app.bio ?? null,
        portfolioUrl: r.app.portfolioUrl ?? null,
        avatarUrl: r.app.avatarUrl ?? r.userImage ?? null,
        locationCity: r.app.locationCity ?? r.userLocationCity ?? null,
        socialLinks: r.app.socialLinks ?? r.userSocialLinks ?? null,
        claimedBookId: r.app.claimedBookId ?? null,
        claimedBookTitle: r.claimedBookTitle ?? null,
        claimedBookSlug: r.claimedBookSlug ?? null,
        claimedBookCover: r.claimedBookCover ?? null,
        claimedBookAuthorUserId: r.claimedBookAuthorUserId ?? null,
        status: r.app.status as "pending" | "verified" | "rejected",
        rejectionReason: r.app.rejectionReason ?? null,
        reviewedByUserId: r.app.reviewedByUserId ?? null,
        reviewerName: r.app.reviewedByUserId
          ? (reviewerMap.get(r.app.reviewedByUserId) ?? null)
          : null,
        reviewNotes: r.app.reviewNotes ?? null,
        userName: r.userName ?? null,
        userEmail: r.userEmail ?? null,
        userUsername: r.userUsername ?? null,
        userAuthorStatus: r.userAuthorStatus ?? "none",
        userEmailVerified: Boolean(r.userEmailVerified),
        userBanned: isUserActivelyBanned({
          banned: r.userBanned ?? false,
          banExpires: r.userBanExpires ?? null,
        }),
        linkedBooksCount: linkedBookMap.get(r.app.userId) ?? 0,
        hasVerificationDocuments:
          Array.isArray(r.app.verificationDocuments) &&
          r.app.verificationDocuments.length > 0,
        createdAt: r.app.createdAt.toISOString(),
        updatedAt: r.app.updatedAt.toISOString(),
      });
    } else {
      const u = directMap.get(item.id);
      if (!u) continue;
      data.push({
        id: u.id,
        userId: u.id,
        displayName: u.name,
        bio: u.bio ?? null,
        portfolioUrl: u.socialLinks?.website ?? null,
        avatarUrl: u.image ?? null,
        locationCity: u.locationCity ?? null,
        socialLinks: u.socialLinks ?? null,
        claimedBookId: null,
        claimedBookTitle: null,
        claimedBookSlug: null,
        claimedBookCover: null,
        claimedBookAuthorUserId: null,
        status: u.authorStatus as "pending" | "verified" | "rejected",
        rejectionReason: null,
        reviewedByUserId: null,
        reviewerName: null,
        reviewNotes: null,
        userName: u.name,
        userEmail: u.email,
        userUsername: u.username ?? null,
        userAuthorStatus: u.authorStatus ?? "none",
        userEmailVerified: Boolean(u.emailVerified),
        userBanned: isUserActivelyBanned({
          banned: u.banned ?? false,
          banExpires: u.banExpires ?? null,
        }),
        linkedBooksCount: linkedBookMap.get(u.id) ?? 0,
        hasVerificationDocuments: false,
        createdAt: u.createdAt.toISOString(),
        updatedAt: u.updatedAt.toISOString(),
      });
    }
  }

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

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getAdminPartnerAuthorDossier(
  applicationId: string,
): Promise<AdminPartnerAuthorDossierDto> {
  const [row] = UUID_RE.test(applicationId)
    ? await db
        .select({
          app: authorApplications,
          userName: user.name,
          userEmail: user.email,
          userUsername: user.username,
          userImage: user.image,
          userLocationCity: user.locationCity,
          userSocialLinks: user.socialLinks,
          userAuthorStatus: user.authorStatus,
          userEmailVerified: user.emailVerified,
          userBanned: user.banned,
          userBanExpires: user.banExpires,
          claimedBookTitle: books.title,
          claimedBookSlug: books.slug,
          claimedBookCover: books.coverUrl,
          claimedBookAuthorUserId: books.authorUserId,
        })
        .from(authorApplications)
        .leftJoin(user, eq(authorApplications.userId, user.id))
        .leftJoin(books, eq(authorApplications.claimedBookId, books.id))
        .where(eq(authorApplications.id, applicationId))
        .limit(1)
    : [];

  if (!row) {
    const [directUser] = await db
      .select()
      .from(user)
      .where(
        and(
          eq(user.id, applicationId),
          inArray(user.authorStatus, ["pending", "verified", "rejected"]),
        ),
      )
      .limit(1);

    if (!directUser) {
      throw new HttpError(
        404,
        "AUTHOR_APPLICATION_NOT_FOUND",
        "Profil penulis resmi tidak ditemukan.",
      );
    }

    const [linkedBookRows, auditRows] = await Promise.all([
      db
        .select({
          id: books.id,
          slug: books.slug,
          title: books.title,
          author: books.author,
          coverUrl: books.coverUrl,
          coverColor: books.coverColor,
          publishedYear: books.publishedYear,
          genres: books.genres,
          digitalPolicy: books.digitalPolicy,
          isArchived: books.isArchived,
          publisherName: publishers.name,
          createdAt: books.createdAt,
        })
        .from(books)
        .leftJoin(publishers, eq(books.publisherId, publishers.id))
        .where(eq(books.authorUserId, directUser.id))
        .orderBy(desc(books.createdAt), desc(books.id))
        .limit(20),
      db
        .select()
        .from(adminAuditLogs)
        .where(
          and(
            inArray(adminAuditLogs.targetType, ["author_application", "user"]),
            eq(adminAuditLogs.targetId, directUser.id),
          ),
        )
        .orderBy(desc(adminAuditLogs.createdAt))
        .limit(10),
    ]);

    const linkedBooks: AdminPartnerLinkedBookDto[] = linkedBookRows.map(
      (b) => ({
        id: b.id,
        slug: b.slug,
        title: b.title,
        author: b.author,
        coverUrl: b.coverUrl,
        coverColor: b.coverColor,
        publishedYear: b.publishedYear,
        genres: b.genres ?? [],
        digitalPolicy: b.digitalPolicy,
        isArchived: b.isArchived,
        publisherName: b.publisherName ?? null,
        createdAt: b.createdAt.toISOString(),
      }),
    );

    return {
      id: directUser.id,
      userId: directUser.id,
      displayName: directUser.name,
      bio: directUser.bio ?? null,
      portfolioUrl: directUser.socialLinks?.website ?? null,
      avatarUrl: directUser.image ?? null,
      locationCity: directUser.locationCity ?? null,
      socialLinks: directUser.socialLinks ?? null,
      claimedBookId: null,
      claimedBookTitle: null,
      claimedBookSlug: null,
      claimedBookCover: null,
      claimedBookAuthorUserId: null,
      status: directUser.authorStatus as "pending" | "verified" | "rejected",
      rejectionReason: null,
      reviewedByUserId: null,
      reviewerName: null,
      reviewNotes: null,
      userName: directUser.name,
      userEmail: directUser.email,
      userUsername: directUser.username ?? null,
      userAuthorStatus: directUser.authorStatus ?? "none",
      userEmailVerified: Boolean(directUser.emailVerified),
      userBanned: isUserActivelyBanned({
        banned: directUser.banned ?? false,
        banExpires: directUser.banExpires ?? null,
      }),
      linkedBooksCount: linkedBooks.length,
      hasVerificationDocuments: false,
      createdAt: directUser.createdAt.toISOString(),
      updatedAt: directUser.updatedAt.toISOString(),
      verificationDocuments: [],
      linkedBooks,
      recentAuditLogs: auditRows.map(mapAuditRow),
    };
  }

  const [reviewerRows, linkedBookRows, auditRows] = await Promise.all([
    row.app.reviewedByUserId
      ? db
          .select({ name: user.name })
          .from(user)
          .where(eq(user.id, row.app.reviewedByUserId))
          .limit(1)
      : Promise.resolve([]),
    db
      .select({
        id: books.id,
        slug: books.slug,
        title: books.title,
        author: books.author,
        coverUrl: books.coverUrl,
        coverColor: books.coverColor,
        publishedYear: books.publishedYear,
        genres: books.genres,
        digitalPolicy: books.digitalPolicy,
        isArchived: books.isArchived,
        publisherName: publishers.name,
        createdAt: books.createdAt,
      })
      .from(books)
      .leftJoin(publishers, eq(books.publisherId, publishers.id))
      .where(eq(books.authorUserId, row.app.userId))
      .orderBy(desc(books.createdAt), desc(books.id))
      .limit(20),
    db
      .select()
      .from(adminAuditLogs)
      .where(
        and(
          eq(adminAuditLogs.targetType, "author_application"),
          eq(adminAuditLogs.targetId, applicationId),
        ),
      )
      .orderBy(desc(adminAuditLogs.createdAt))
      .limit(10),
  ]);

  const linkedBooks: AdminPartnerLinkedBookDto[] = linkedBookRows.map((b) => ({
    id: b.id,
    slug: b.slug,
    title: b.title,
    author: b.author,
    coverUrl: b.coverUrl,
    coverColor: b.coverColor,
    publishedYear: b.publishedYear,
    genres: b.genres ?? [],
    digitalPolicy: b.digitalPolicy,
    isArchived: b.isArchived,
    publisherName: b.publisherName ?? null,
    createdAt: b.createdAt.toISOString(),
  }));

  return {
    id: row.app.id,
    userId: row.app.userId,
    displayName: row.app.displayName,
    bio: row.app.bio ?? null,
    portfolioUrl: row.app.portfolioUrl ?? null,
    avatarUrl: row.app.avatarUrl ?? row.userImage ?? null,
    locationCity: row.app.locationCity ?? row.userLocationCity ?? null,
    socialLinks: row.app.socialLinks ?? row.userSocialLinks ?? null,
    claimedBookId: row.app.claimedBookId ?? null,
    claimedBookTitle: row.claimedBookTitle ?? null,
    claimedBookSlug: row.claimedBookSlug ?? null,
    claimedBookCover: row.claimedBookCover ?? null,
    claimedBookAuthorUserId: row.claimedBookAuthorUserId ?? null,
    status: row.app.status as "pending" | "verified" | "rejected",
    rejectionReason: row.app.rejectionReason ?? null,
    reviewedByUserId: row.app.reviewedByUserId ?? null,
    reviewerName: reviewerRows[0]?.name ?? null,
    reviewNotes: row.app.reviewNotes ?? null,
    userName: row.userName ?? null,
    userEmail: row.userEmail ?? null,
    userUsername: row.userUsername ?? null,
    userAuthorStatus: row.userAuthorStatus ?? "none",
    userEmailVerified: Boolean(row.userEmailVerified),
    userBanned: isUserActivelyBanned({
      banned: row.userBanned ?? false,
      banExpires: row.userBanExpires ?? null,
    }),
    linkedBooksCount: linkedBooks.length,
    hasVerificationDocuments:
      Array.isArray(row.app.verificationDocuments) &&
      row.app.verificationDocuments.length > 0,
    createdAt: row.app.createdAt.toISOString(),
    updatedAt: row.app.updatedAt.toISOString(),
    verificationDocuments: row.app.verificationDocuments ?? [],
    linkedBooks,
    recentAuditLogs: auditRows.map(mapAuditRow),
  };
}

export async function updateAdminAuthorBookLink(
  actor: AdminActorContext,
  applicationId: string,
  input: AdminAuthorBookLinkInput,
): Promise<AdminPartnerAuthorDossierDto> {
  await db.transaction(async (tx) => {
    const [app] = UUID_RE.test(applicationId)
      ? await tx
          .select({
            id: authorApplications.id,
            userId: authorApplications.userId,
            displayName: authorApplications.displayName,
          })
          .from(authorApplications)
          .where(eq(authorApplications.id, applicationId))
          .limit(1)
      : [];

    let targetAuthorUserId = app?.userId ?? null;
    if (!targetAuthorUserId) {
      const [directAuthor] = await tx
        .select({ id: user.id })
        .from(user)
        .where(
          and(
            eq(user.id, applicationId),
            inArray(user.authorStatus, ["pending", "verified", "rejected"]),
          ),
        )
        .limit(1);
      targetAuthorUserId = directAuthor?.id ?? null;
    }

    if (!targetAuthorUserId) {
      throw new HttpError(
        404,
        "AUTHOR_APPLICATION_NOT_FOUND",
        "Profil penulis resmi tidak ditemukan.",
      );
    }

    const [targetUser] = await tx
      .select({
        id: user.id,
        banned: user.banned,
        banExpires: user.banExpires,
      })
      .from(user)
      .where(eq(user.id, targetAuthorUserId))
      .limit(1);

    if (!targetUser) {
      throw new HttpError(
        404,
        "USER_NOT_FOUND",
        "Akun penulis tidak ditemukan.",
      );
    }
    if (input.action === "link" && isUserActivelyBanned(targetUser)) {
      throw new HttpError(
        409,
        "USER_BANNED",
        "Akun yang sedang diblokir tidak dapat ditautkan ke buku.",
      );
    }

    const [book] = await tx
      .select()
      .from(books)
      .where(eq(books.id, input.bookId))
      .for("update")
      .limit(1);

    if (!book) {
      throw new HttpError(404, "BOOK_NOT_FOUND", "Buku tidak ditemukan.");
    }

    if (input.action === "link") {
      if (
        book.authorUserId &&
        book.authorUserId !== targetAuthorUserId &&
        !input.forceTransfer
      ) {
        throw new HttpError(
          409,
          "BOOK_ALREADY_CLAIMED",
          "Buku ini sudah tertaut ke penulis lain. Aktifkan pemindahan eksplisit bila sengketa hak cipta telah terverifikasi.",
        );
      }

      await tx
        .update(books)
        .set({ authorUserId: targetAuthorUserId, updatedAt: new Date() })
        .where(eq(books.id, book.id));
    } else {
      if (book.authorUserId !== targetAuthorUserId) {
        throw new HttpError(
          400,
          "BOOK_NOT_LINKED_TO_AUTHOR",
          "Buku tersebut tidak tertaut ke akun penulis ini.",
        );
      }

      await tx
        .update(books)
        .set({ authorUserId: null, updatedAt: new Date() })
        .where(eq(books.id, book.id));
    }

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action:
          input.action === "link"
            ? "partners.author.link_book"
            : "partners.author.unlink_book",
        targetType: "author_application",
        targetId: applicationId,
        reason: input.reason,
        metadata: {
          authorUserId: targetAuthorUserId,
          bookId: book.id,
          bookSlug: book.slug,
          previousAuthorUserId: book.authorUserId,
          nextAuthorUserId: input.action === "link" ? targetAuthorUserId : null,
          forceTransfer: Boolean(input.forceTransfer),
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );
  });

  return getAdminPartnerAuthorDossier(applicationId);
}

export async function listAdminPartnerCommunities(
  query: AdminPartnerCommunitiesQuery,
): Promise<AdminPaginatedResponse<AdminPartnerCommunityRowDto>> {
  const conditions = [];
  if (query.status !== "all") {
    conditions.push(eq(communityCalendars.verificationStatus, query.status));
  }
  if (query.type !== "all") {
    conditions.push(eq(communityCalendars.type, query.type));
  }
  if (query.search?.trim()) {
    const escaped = escapeLikePattern(query.search.trim());
    const pattern = `%${escaped}%`;
    conditions.push(
      or(
        ilike(communityCalendars.name, pattern),
        ilike(communityCalendars.slug, pattern),
        ilike(communityCalendars.city, pattern),
        ilike(communityCalendars.contactEmail, pattern),
        ilike(user.name, pattern),
        ilike(user.email, pattern),
      ),
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const dir = query.sortDir === "asc" ? asc : desc;
  const orderByColumns =
    query.sortBy === "name"
      ? [dir(communityCalendars.name), desc(communityCalendars.id)]
      : [dir(communityCalendars.createdAt), desc(communityCalendars.id)];

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(communityCalendars)
      .leftJoin(user, eq(communityCalendars.createdByUserId, user.id))
      .where(whereClause),
    db
      .select({
        cal: communityCalendars,
        creatorName: user.name,
        creatorEmail: user.email,
      })
      .from(communityCalendars)
      .leftJoin(user, eq(communityCalendars.createdByUserId, user.id))
      .where(whereClause)
      .orderBy(...orderByColumns)
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;
  const calIds = rows.map(({ cal }) => cal.id);

  // Batched GROUP BY prevents Drizzle from stripping outer table qualifiers.
  const [eventCountsRows, followerCountsRows, memberCountsRows] =
    calIds.length > 0
      ? await Promise.all([
          db
            .select({
              calendarId: communityEvents.calendarId,
              eventsCount: sql<number>`COUNT(*)::int`,
            })
            .from(communityEvents)
            .where(inArray(communityEvents.calendarId, calIds))
            .groupBy(communityEvents.calendarId),
          db
            .select({
              calendarId: communityCalendarFollowers.calendarId,
              followersCount: sql<number>`COUNT(*)::int`,
            })
            .from(communityCalendarFollowers)
            .where(inArray(communityCalendarFollowers.calendarId, calIds))
            .groupBy(communityCalendarFollowers.calendarId),
          db
            .select({
              calendarId: communityCalendarMembers.calendarId,
              membersCount: sql<number>`COUNT(*)::int`,
            })
            .from(communityCalendarMembers)
            .where(inArray(communityCalendarMembers.calendarId, calIds))
            .groupBy(communityCalendarMembers.calendarId),
        ])
      : [[], [], []];

  const eventCountMap = new Map(
    eventCountsRows.map((r) => [r.calendarId, r.eventsCount]),
  );
  const followerCountMap = new Map(
    followerCountsRows.map((r) => [r.calendarId, r.followersCount]),
  );
  const memberCountMap = new Map(
    memberCountsRows.map((r) => [r.calendarId, r.membersCount]),
  );

  return {
    data: rows.map(({ cal, creatorName, creatorEmail }) => ({
      id: cal.id,
      slug: cal.slug,
      name: cal.name,
      type: cal.type,
      city: cal.city ?? null,
      avatarUrl: cal.avatarUrl ?? null,
      contactEmail: cal.contactEmail ?? null,
      verificationStatus: cal.verificationStatus,
      rejectionReason: cal.rejectionReason ?? null,
      eventsCount: eventCountMap.get(cal.id) ?? 0,
      followersCount: followerCountMap.get(cal.id) ?? 0,
      membersCount: memberCountMap.get(cal.id) ?? 0,
      creatorUserId: cal.createdByUserId ?? null,
      creatorName: creatorName ?? null,
      creatorEmail: creatorEmail ?? null,
      hasVerificationDocuments:
        Array.isArray(cal.verificationDocuments) &&
        cal.verificationDocuments.length > 0,
      createdAt: cal.createdAt.toISOString(),
    })),
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + rows.length < total,
    },
  };
}

export async function getAdminPartnerCommunityDossier(
  calendarId: string,
): Promise<AdminPartnerCommunityDossierDto> {
  const [row] = await db
    .select({
      cal: communityCalendars,
      creatorName: user.name,
      creatorEmail: user.email,
    })
    .from(communityCalendars)
    .leftJoin(user, eq(communityCalendars.createdByUserId, user.id))
    .where(eq(communityCalendars.id, calendarId))
    .limit(1);

  if (!row) {
    throw new HttpError(
      404,
      "CALENDAR_NOT_FOUND",
      "Komunitas literasi tidak ditemukan.",
    );
  }

  const [members, [eventStat], [followerStat], auditRows] = await Promise.all([
    listCommunityMembersAdmin(calendarId),
    db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(communityEvents)
      .where(eq(communityEvents.calendarId, calendarId)),
    db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(communityCalendarFollowers)
      .where(eq(communityCalendarFollowers.calendarId, calendarId)),
    db
      .select()
      .from(adminAuditLogs)
      .where(
        and(
          eq(adminAuditLogs.targetType, "community_calendar"),
          eq(adminAuditLogs.targetId, calendarId),
        ),
      )
      .orderBy(desc(adminAuditLogs.createdAt))
      .limit(10),
  ]);

  const { cal } = row;
  return {
    id: cal.id,
    slug: cal.slug,
    name: cal.name,
    type: cal.type,
    city: cal.city ?? null,
    avatarUrl: cal.avatarUrl ?? null,
    contactEmail: cal.contactEmail ?? null,
    verificationStatus: cal.verificationStatus,
    rejectionReason: cal.rejectionReason ?? null,
    eventsCount: eventStat?.count ?? 0,
    followersCount: followerStat?.count ?? 0,
    membersCount: members.length,
    creatorUserId: cal.createdByUserId ?? null,
    creatorName: row.creatorName ?? null,
    creatorEmail: row.creatorEmail ?? null,
    hasVerificationDocuments:
      Array.isArray(cal.verificationDocuments) &&
      cal.verificationDocuments.length > 0,
    createdAt: cal.createdAt.toISOString(),
    description: cal.description ?? "",
    coverUrl: cal.coverUrl ?? null,
    socialLinks: cal.socialLinks ?? null,
    verificationDocuments: cal.verificationDocuments ?? [],
    members,
    recentAuditLogs: auditRows.map(mapAuditRow),
  };
}

export async function listCommunityMembersAdmin(
  calendarId: string,
): Promise<AdminPartnerMemberDto[]> {
  const [calExists] = await db
    .select({ id: communityCalendars.id })
    .from(communityCalendars)
    .where(eq(communityCalendars.id, calendarId))
    .limit(1);

  if (!calExists) {
    throw new HttpError(
      404,
      "CALENDAR_NOT_FOUND",
      "Komunitas literasi tidak ditemukan.",
    );
  }

  const rows = await db
    .select({
      id: communityCalendarMembers.id,
      userId: communityCalendarMembers.userId,
      role: communityCalendarMembers.role,
      createdAt: communityCalendarMembers.createdAt,
      name: user.name,
      email: user.email,
      username: user.username,
      avatarUrl: user.image,
      emailVerified: user.emailVerified,
      banned: user.banned,
      banExpires: user.banExpires,
    })
    .from(communityCalendarMembers)
    .innerJoin(user, eq(communityCalendarMembers.userId, user.id))
    .where(eq(communityCalendarMembers.calendarId, calendarId))
    .orderBy(
      desc(communityCalendarMembers.createdAt),
      desc(communityCalendarMembers.id),
    );

  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    name: r.name,
    email: r.email,
    username: r.username ?? null,
    avatarUrl: r.avatarUrl ?? null,
    emailVerified: Boolean(r.emailVerified),
    banned: isUserActivelyBanned({
      banned: r.banned,
      banExpires: r.banExpires,
    }),
    role: r.role,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function addCommunityMemberAdmin(
  actor: AdminActorContext,
  calendarId: string,
  input: AdminAddCommunityMemberInput,
): Promise<{ member: AdminPartnerMemberDto; created: boolean }> {
  return db.transaction(async (tx) => {
    const [cal] = await tx
      .select({ id: communityCalendars.id })
      .from(communityCalendars)
      .where(eq(communityCalendars.id, calendarId))
      .for("update")
      .limit(1);
    if (!cal) {
      throw new HttpError(
        404,
        "CALENDAR_NOT_FOUND",
        "Komunitas literasi tidak ditemukan.",
      );
    }

    const [targetUser] = await tx
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        username: user.username,
        image: user.image,
        emailVerified: user.emailVerified,
        banned: user.banned,
        banExpires: user.banExpires,
      })
      .from(user)
      .where(eq(sql`lower(${user.email})`, input.email.trim().toLowerCase()))
      .limit(1);
    if (!targetUser) {
      throw new HttpError(
        404,
        "USER_NOT_FOUND",
        `Akun dengan email ${input.email} tidak ditemukan.`,
      );
    }
    if (isUserActivelyBanned(targetUser)) {
      throw new HttpError(
        409,
        "USER_BANNED",
        "Akun yang sedang diblokir tidak dapat ditambahkan sebagai pengurus komunitas.",
      );
    }

    const currentMembers = await tx
      .select()
      .from(communityCalendarMembers)
      .where(eq(communityCalendarMembers.calendarId, calendarId))
      .for("update");

    const existing = currentMembers.find((m) => m.userId === targetUser.id);
    if (existing && existing.role === "owner" && input.role !== "owner") {
      const ownerCount = currentMembers.filter(
        (m) => m.role === "owner",
      ).length;
      if (ownerCount <= 1) {
        throw new HttpError(
          400,
          "LAST_OWNER_REQUIRED",
          "Komunitas wajib memiliki minimal satu Owner. Tambahkan Owner baru sebelum mengubah peran Owner terakhir.",
        );
      }
    }

    const [member] = await tx
      .insert(communityCalendarMembers)
      .values({
        calendarId,
        userId: targetUser.id,
        role: input.role,
      })
      .onConflictDoUpdate({
        target: [
          communityCalendarMembers.calendarId,
          communityCalendarMembers.userId,
        ],
        set: { role: input.role },
      })
      .returning();

    if (!member) {
      throw new HttpError(
        500,
        "MEMBER_UPSERT_FAILED",
        "Gagal menambahkan pengurus komunitas.",
      );
    }

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: existing
          ? "partners.community_member.update_role"
          : "partners.community_member.upsert",
        targetType: "community_calendar",
        targetId: calendarId,
        reason: input.reason,
        metadata: {
          memberUserId: targetUser.id,
          previousRole: existing?.role ?? null,
          role: input.role,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return {
      created: !existing,
      member: {
        id: member.id,
        userId: targetUser.id,
        name: targetUser.name,
        email: targetUser.email,
        username: targetUser.username ?? null,
        avatarUrl: targetUser.image ?? null,
        emailVerified: Boolean(targetUser.emailVerified),
        banned: false,
        role: member.role,
        createdAt: member.createdAt.toISOString(),
      },
    };
  });
}

export async function updateCommunityMemberRoleAdmin(
  actor: AdminActorContext,
  calendarId: string,
  memberId: string,
  input: AdminUpdateCommunityMemberRoleInput,
): Promise<AdminPartnerMemberDto> {
  return db.transaction(async (tx) => {
    const currentMembers = await tx
      .select()
      .from(communityCalendarMembers)
      .where(eq(communityCalendarMembers.calendarId, calendarId))
      .for("update");

    const existing = currentMembers.find((m) => m.id === memberId);
    if (!existing) {
      throw new HttpError(
        404,
        "MEMBER_NOT_FOUND",
        "Pengurus komunitas tidak ditemukan.",
      );
    }

    if (existing.role === "owner" && input.role !== "owner") {
      const ownerCount = currentMembers.filter(
        (m) => m.role === "owner",
      ).length;
      if (ownerCount <= 1) {
        throw new HttpError(
          400,
          "LAST_OWNER_REQUIRED",
          "Komunitas wajib memiliki minimal satu Owner. Tambahkan Owner baru sebelum mengubah peran Owner terakhir.",
        );
      }
    }

    const [updated] = await tx
      .update(communityCalendarMembers)
      .set({ role: input.role })
      .where(eq(communityCalendarMembers.id, memberId))
      .returning();

    if (!updated) {
      throw new HttpError(
        500,
        "MEMBER_UPDATE_FAILED",
        "Gagal memperbarui peran pengurus komunitas.",
      );
    }

    const [memberUser] = await tx
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        username: user.username,
        image: user.image,
        emailVerified: user.emailVerified,
        banned: user.banned,
        banExpires: user.banExpires,
      })
      .from(user)
      .where(eq(user.id, updated.userId))
      .limit(1);

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "partners.community_member.update_role",
        targetType: "community_calendar",
        targetId: calendarId,
        reason: input.reason,
        metadata: {
          memberUserId: updated.userId,
          previousRole: existing.role,
          role: updated.role,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return {
      id: updated.id,
      userId: updated.userId,
      name: memberUser?.name ?? "-",
      email: memberUser?.email ?? "-",
      username: memberUser?.username ?? null,
      avatarUrl: memberUser?.image ?? null,
      emailVerified: Boolean(memberUser?.emailVerified),
      banned: memberUser ? isUserActivelyBanned(memberUser) : false,
      role: updated.role,
      createdAt: updated.createdAt.toISOString(),
    };
  });
}

export async function removeCommunityMemberAdmin(
  actor: AdminActorContext,
  calendarId: string,
  memberId: string,
  reason?: string,
): Promise<{ removed: boolean }> {
  return db.transaction(async (tx) => {
    const currentMembers = await tx
      .select()
      .from(communityCalendarMembers)
      .where(eq(communityCalendarMembers.calendarId, calendarId))
      .for("update");

    const existing = currentMembers.find((m) => m.id === memberId);
    if (!existing) {
      throw new HttpError(
        404,
        "MEMBER_NOT_FOUND",
        "Pengurus komunitas tidak ditemukan.",
      );
    }

    if (existing.role === "owner") {
      const ownerCount = currentMembers.filter(
        (m) => m.role === "owner",
      ).length;
      if (ownerCount <= 1) {
        throw new HttpError(
          400,
          "LAST_OWNER_REQUIRED",
          "Owner terakhir komunitas tidak dapat dihapus. Tambahkan Owner pengganti terlebih dahulu.",
        );
      }
    }

    await tx
      .delete(communityCalendarMembers)
      .where(eq(communityCalendarMembers.id, memberId));

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "partners.community_member.remove",
        targetType: "community_calendar",
        targetId: calendarId,
        reason:
          reason?.trim() || "Penghapusan pengurus komunitas dari konsol admin",
        metadata: {
          memberUserId: existing.userId,
          previousRole: existing.role,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return { removed: true };
  });
}
