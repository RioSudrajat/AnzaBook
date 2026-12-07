import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import type {
  AdminPaginatedResponse,
  AdminPartnerCommunityRowDto,
  AdminPartnerMemberDto,
  AdminPartnerPublisherRowDto,
} from "@starter/shared/types";
import type {
  AdminAddCommunityMemberInput,
  AdminAddPublisherMemberInput,
  AdminPartnersQuery,
} from "@starter/shared/validators/admin";
import { db } from "../db";
import {
  books,
  communityCalendarMembers,
  communityCalendars,
  communityEvents,
  publisherMembers,
  publishers,
  user,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import { recordAdminAudit } from "./admin-audit.service";
import type { AdminActorContext } from "./admin-economics.service";

export async function listAdminPartnerPublishers(
  query: AdminPartnersQuery,
): Promise<AdminPaginatedResponse<AdminPartnerPublisherRowDto>> {
  const conditions = [];
  if (query.status && query.status !== "all") {
    conditions.push(eq(publishers.verificationStatus, query.status as never));
  }
  if (query.countryCode?.trim()) {
    conditions.push(
      eq(publishers.countryCode, query.countryCode.trim().toUpperCase()),
    );
  }
  if (query.search?.trim()) {
    const pattern = `%${query.search.trim()}%`;
    conditions.push(
      or(
        ilike(publishers.name, pattern),
        ilike(publishers.slug, pattern),
        ilike(publishers.registrationNumber, pattern),
        ilike(publishers.ikapiNumber, pattern),
        ilike(publishers.city, pattern),
      ),
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(publishers)
      .where(whereClause),
    db
      .select({
        pub: publishers,
        booksCount: sql<number>`(SELECT count(*)::int FROM ${books} WHERE ${books.publisherId} = ${publishers.id})`,
        membersCount: sql<number>`(SELECT count(*)::int FROM ${publisherMembers} WHERE ${publisherMembers.publisherId} = ${publishers.id})`,
      })
      .from(publishers)
      .where(whereClause)
      .orderBy(desc(publishers.createdAt))
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(({ pub, booksCount, membersCount }) => ({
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
      booksCount: Number(booksCount ?? 0),
      membersCount: Number(membersCount ?? 0),
      createdAt: pub.createdAt.toISOString(),
    })),
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + rows.length < total,
    },
  };
}

export async function listPublisherMembersAdmin(
  publisherId: string,
): Promise<AdminPartnerMemberDto[]> {
  const rows = await db
    .select({
      id: publisherMembers.id,
      userId: publisherMembers.userId,
      role: publisherMembers.role,
      createdAt: publisherMembers.createdAt,
      name: user.name,
      email: user.email,
      username: user.username,
    })
    .from(publisherMembers)
    .innerJoin(user, eq(publisherMembers.userId, user.id))
    .where(eq(publisherMembers.publisherId, publisherId))
    .orderBy(desc(publisherMembers.createdAt));

  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    name: r.name,
    email: r.email,
    username: r.username ?? null,
    role: r.role,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function addPublisherMemberAdmin(
  actor: AdminActorContext,
  publisherId: string,
  input: AdminAddPublisherMemberInput,
): Promise<AdminPartnerMemberDto> {
  return db.transaction(async (tx) => {
    const [pub] = await tx
      .select({ id: publishers.id, name: publishers.name })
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

    const [targetUser] = await tx
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        username: user.username,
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

    const [existing] = await tx
      .select()
      .from(publisherMembers)
      .where(
        and(
          eq(publisherMembers.publisherId, publisherId),
          eq(publisherMembers.userId, targetUser.id),
        ),
      )
      .limit(1);

    const [member] = existing
      ? await tx
          .update(publisherMembers)
          .set({ role: input.role })
          .where(eq(publisherMembers.id, existing.id))
          .returning()
      : await tx
          .insert(publisherMembers)
          .values({
            publisherId,
            userId: targetUser.id,
            role: input.role,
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
        actorRole: actor.role,
        action: "partners.publisher_member.upsert",
        targetType: "publisher",
        targetId: publisherId,
        reason: input.reason,
        metadata: {
          memberUserId: targetUser.id,
          role: input.role,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return {
      id: member.id,
      userId: targetUser.id,
      name: targetUser.name,
      email: targetUser.email,
      username: targetUser.username ?? null,
      role: member.role,
      createdAt: member.createdAt.toISOString(),
    };
  });
}

export async function removePublisherMemberAdmin(
  actor: AdminActorContext,
  publisherId: string,
  memberId: string,
): Promise<{ removed: boolean }> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(publisherMembers)
      .where(
        and(
          eq(publisherMembers.id, memberId),
          eq(publisherMembers.publisherId, publisherId),
        ),
      )
      .limit(1);

    if (!existing) {
      throw new HttpError(
        404,
        "MEMBER_NOT_FOUND",
        "Pengurus penerbit tidak ditemukan.",
      );
    }

    await tx.delete(publisherMembers).where(eq(publisherMembers.id, memberId));

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "partners.publisher_member.remove",
        targetType: "publisher",
        targetId: publisherId,
        reason: "Penghapusan pengurus penerbit dari konsol admin",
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

export async function listAdminPartnerCommunities(
  query: AdminPartnersQuery,
): Promise<AdminPaginatedResponse<AdminPartnerCommunityRowDto>> {
  const conditions = [];
  if (query.status && query.status !== "all") {
    conditions.push(
      eq(communityCalendars.verificationStatus, query.status as never),
    );
  }
  if (query.search?.trim()) {
    const pattern = `%${query.search.trim()}%`;
    conditions.push(
      or(
        ilike(communityCalendars.name, pattern),
        ilike(communityCalendars.slug, pattern),
        ilike(communityCalendars.city, pattern),
      ),
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(communityCalendars)
      .where(whereClause),
    db
      .select({
        cal: communityCalendars,
        eventsCount: sql<number>`(SELECT count(*)::int FROM ${communityEvents} WHERE ${communityEvents.calendarId} = ${communityCalendars.id})`,
        membersCount: sql<number>`(SELECT count(*)::int FROM ${communityCalendarMembers} WHERE ${communityCalendarMembers.calendarId} = ${communityCalendars.id})`,
      })
      .from(communityCalendars)
      .where(whereClause)
      .orderBy(desc(communityCalendars.createdAt))
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(({ cal, eventsCount, membersCount }) => ({
      id: cal.id,
      slug: cal.slug,
      name: cal.name,
      type: cal.type,
      city: cal.city ?? null,
      avatarUrl: cal.avatarUrl ?? null,
      contactEmail: cal.contactEmail ?? null,
      verificationStatus: cal.verificationStatus,
      rejectionReason: cal.rejectionReason ?? null,
      eventsCount: Number(eventsCount ?? 0),
      membersCount: Number(membersCount ?? 0),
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

export async function listCommunityMembersAdmin(
  calendarId: string,
): Promise<AdminPartnerMemberDto[]> {
  const rows = await db
    .select({
      id: communityCalendarMembers.id,
      userId: communityCalendarMembers.userId,
      role: communityCalendarMembers.role,
      createdAt: communityCalendarMembers.createdAt,
      name: user.name,
      email: user.email,
      username: user.username,
    })
    .from(communityCalendarMembers)
    .innerJoin(user, eq(communityCalendarMembers.userId, user.id))
    .where(eq(communityCalendarMembers.calendarId, calendarId))
    .orderBy(desc(communityCalendarMembers.createdAt));

  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    name: r.name,
    email: r.email,
    username: r.username ?? null,
    role: r.role,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function addCommunityMemberAdmin(
  actor: AdminActorContext,
  calendarId: string,
  input: AdminAddCommunityMemberInput,
): Promise<AdminPartnerMemberDto> {
  return db.transaction(async (tx) => {
    const [cal] = await tx
      .select({ id: communityCalendars.id })
      .from(communityCalendars)
      .where(eq(communityCalendars.id, calendarId))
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

    const [existing] = await tx
      .select()
      .from(communityCalendarMembers)
      .where(
        and(
          eq(communityCalendarMembers.calendarId, calendarId),
          eq(communityCalendarMembers.userId, targetUser.id),
        ),
      )
      .limit(1);

    const [member] = existing
      ? await tx
          .update(communityCalendarMembers)
          .set({ role: input.role })
          .where(eq(communityCalendarMembers.id, existing.id))
          .returning()
      : await tx
          .insert(communityCalendarMembers)
          .values({
            calendarId,
            userId: targetUser.id,
            role: input.role,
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
        actorRole: actor.role,
        action: "partners.community_member.upsert",
        targetType: "community_calendar",
        targetId: calendarId,
        reason: input.reason,
        metadata: {
          memberUserId: targetUser.id,
          role: input.role,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return {
      id: member.id,
      userId: targetUser.id,
      name: targetUser.name,
      email: targetUser.email,
      username: targetUser.username ?? null,
      role: member.role,
      createdAt: member.createdAt.toISOString(),
    };
  });
}

export async function removeCommunityMemberAdmin(
  actor: AdminActorContext,
  calendarId: string,
  memberId: string,
): Promise<{ removed: boolean }> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(communityCalendarMembers)
      .where(
        and(
          eq(communityCalendarMembers.id, memberId),
          eq(communityCalendarMembers.calendarId, calendarId),
        ),
      )
      .limit(1);

    if (!existing) {
      throw new HttpError(
        404,
        "MEMBER_NOT_FOUND",
        "Pengurus komunitas tidak ditemukan.",
      );
    }

    await tx
      .delete(communityCalendarMembers)
      .where(eq(communityCalendarMembers.id, memberId));

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "partners.community_member.remove",
        targetType: "community_calendar",
        targetId: calendarId,
        reason: "Penghapusan pengurus komunitas dari konsol admin",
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
