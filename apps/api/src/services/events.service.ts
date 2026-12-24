import { and, desc, eq, ilike, inArray, ne, or, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { db } from "../db";
import {
  books,
  communityCalendars,
  communityCalendarFollowers,
  communityCalendarMembers,
  communityEvents,
  eventReports,
  eventRsvps,
  publishers,
  user,
  walletAccounts,
  walletLedgerEntries,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import { getStorageService } from "../lib/storage";
import { incrementAnalyticsRollup } from "./analytics-rollup.service";
import { toBookSummary } from "./books.service";
import {
  detectMeetingPlatform,
  type AddCalendarMemberOutput,
  type CheckInRsvpInput,
  type CreateCalendarInput,
  type CreateEventInput,
  type ListEventsQuery,
  type RsvpEventInput,
  type RegistrationAnswerInput,
  type UpdateCalendarInput,
  type UpdateCalendarMemberInput,
  type UpdateEventInput,
} from "@starter/shared/validators/community";
import {
  INTERNAL_STAFF_ROLES,
  roleHasPermission,
} from "@starter/shared/permissions";
import type { AdminVerifyCalendarInput } from "@starter/shared/validators/admin";
import { recordAdminAudit } from "./admin-audit.service";
import { verifyAdminCalendar, type AdminCmsActor } from "./admin-cms.service";
import type {
  CommunityCalendarDto,
  CommunityCalendarMemberDto,
  CommunityEventDetailDto,
  CommunityEventSummaryDto,
  CommunityWalletDto,
  CommunityWalletLedgerDto,
  EventCollaboratorSuggestionDto,
  EventRegistrationAnswerDto,
  EventRegistrationQuestionDto,
  EventRsvpDto,
  LocationSuggestionDto,
  PageMeta,
} from "@starter/shared/types";

function canManageEventsRole(userRole?: string | null): boolean {
  return roleHasPermission(userRole, { events: ["manage-any"] });
}

function toCalendarDto(
  cal: typeof communityCalendars.$inferSelect,
  followerCount = 0,
  isFollowing = false,
  isManager = false,
  isMember = false,
  memberRole: "owner" | "admin" | "checkin_staff" | "member" | null = null,
  includePrivateFields = false,
): CommunityCalendarDto {
  const canViewPrivate = isManager || includePrivateFields;
  return {
    id: cal.id,
    slug: cal.slug,
    name: cal.name,
    type: cal.type as "community" | "author" | "publisher",
    description: cal.description,
    avatarUrl: cal.avatarUrl,
    coverUrl: cal.coverUrl,
    city: cal.city,
    contactEmail: cal.contactEmail,
    socialLinks: cal.socialLinks || null,
    verificationStatus: cal.verificationStatus as
      "pending" | "verified" | "rejected",
    rejectionReason: canViewPrivate ? cal.rejectionReason : null,
    verificationDocuments: canViewPrivate ? cal.verificationDocuments : null,
    followerCount,
    isFollowing,
    isManager,
    isMember,
    memberRole,
    createdAt: cal.createdAt.toISOString(),
  };
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHONE_ANSWER_REGEX = /^[+\d\s().-]{7,25}$/;

function isSafeHttpAnswerUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function validateAndNormalizeRegistrationAnswers(
  questions: EventRegistrationQuestionDto[],
  submittedAnswers?: RegistrationAnswerInput[],
): EventRegistrationAnswerDto[] {
  if (!questions || questions.length === 0) return [];

  const answerMap = new Map<string, RegistrationAnswerInput["value"]>();
  for (const item of submittedAnswers ?? []) {
    answerMap.set(item.questionId, item.value);
  }

  const normalized: EventRegistrationAnswerDto[] = [];

  for (const q of questions) {
    const rawValue = answerMap.get(q.id);

    if (q.type === "checkbox") {
      const checked = rawValue === true;
      if (q.required && !checked) {
        throw new HttpError(
          400,
          "REGISTRATION_FIELD_REQUIRED",
          `Centang "${q.label}" untuk melanjutkan pendaftaran.`,
        );
      }
      normalized.push({
        questionId: q.id,
        label: q.label,
        type: q.type,
        value: checked,
      });
      continue;
    }

    if (q.type === "multi_select") {
      if (rawValue !== undefined && !Array.isArray(rawValue)) {
        throw new HttpError(
          400,
          "INVALID_REGISTRATION_ANSWER",
          `Jawaban untuk "${q.label}" harus berupa daftar pilihan.`,
        );
      }
      const allowed = new Set(q.options ?? []);
      const deduped = Array.from(
        new Set(
          (Array.isArray(rawValue) ? rawValue : [])
            .map((item) => item.trim())
            .filter(Boolean),
        ),
      );
      if (deduped.some((item) => !allowed.has(item))) {
        throw new HttpError(
          400,
          "INVALID_REGISTRATION_ANSWER",
          `Terdapat pilihan tidak valid pada "${q.label}".`,
        );
      }
      if (q.required && deduped.length === 0) {
        throw new HttpError(
          400,
          "REGISTRATION_FIELD_REQUIRED",
          `Pilih minimal satu jawaban untuk "${q.label}".`,
        );
      }
      if (deduped.length > 0) {
        normalized.push({
          questionId: q.id,
          label: q.label,
          type: q.type,
          value: deduped,
        });
      }
      continue;
    }

    const strVal = typeof rawValue === "string" ? rawValue.trim() : "";
    if (q.required && !strVal) {
      throw new HttpError(
        400,
        "REGISTRATION_FIELD_REQUIRED",
        `Pertanyaan "${q.label}" wajib diisi.`,
      );
    }
    if (!strVal) continue;

    if (q.type === "phone" && !PHONE_ANSWER_REGEX.test(strVal)) {
      throw new HttpError(
        400,
        "INVALID_REGISTRATION_ANSWER",
        `Masukkan nomor telepon yang valid pada "${q.label}".`,
      );
    }
    if (q.type === "url" && !isSafeHttpAnswerUrl(strVal)) {
      throw new HttpError(
        400,
        "INVALID_REGISTRATION_ANSWER",
        `Tautan pada "${q.label}" harus diawali https:// atau http://.`,
      );
    }
    if (q.type === "select" && !(q.options ?? []).includes(strVal)) {
      throw new HttpError(
        400,
        "INVALID_REGISTRATION_ANSWER",
        `Pilihan tidak valid pada "${q.label}".`,
      );
    }

    normalized.push({
      questionId: q.id,
      label: q.label,
      type: q.type,
      value: strVal,
    });
  }

  return normalized;
}

async function isDirectCalendarManager(
  calendarId: string,
  userId?: string,
): Promise<boolean> {
  if (!userId) return false;
  const [membership] = await db
    .select({ id: communityCalendarMembers.id })
    .from(communityCalendarMembers)
    .where(
      and(
        eq(communityCalendarMembers.calendarId, calendarId),
        eq(communityCalendarMembers.userId, userId),
        inArray(communityCalendarMembers.role, ["owner", "admin"]),
      ),
    )
    .limit(1);

  return !!membership;
}

export async function isCalendarManager(
  calendarId: string,
  userId?: string,
  userRole?: string,
): Promise<boolean> {
  if (!userId) return false;
  if (canManageEventsRole(userRole)) return true;

  return isDirectCalendarManager(calendarId, userId);
}

export async function canCheckInEvent(
  calendarId: string,
  userId?: string,
  userRole?: string,
): Promise<boolean> {
  if (!userId) return false;
  if (canManageEventsRole(userRole)) return true;

  const [membership] = await db
    .select({ id: communityCalendarMembers.id })
    .from(communityCalendarMembers)
    .where(
      and(
        eq(communityCalendarMembers.calendarId, calendarId),
        eq(communityCalendarMembers.userId, userId),
        inArray(communityCalendarMembers.role, [
          "owner",
          "admin",
          "checkin_staff",
        ]),
      ),
    )
    .limit(1);

  return !!membership;
}

export async function createCalendar(
  userId: string,
  input: CreateCalendarInput,
): Promise<CommunityCalendarDto> {
  try {
    const cal = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: communityCalendars.id })
        .from(communityCalendars)
        .where(eq(communityCalendars.slug, input.slug))
        .limit(1);

      if (existing) {
        throw new HttpError(
          409,
          "CALENDAR_SLUG_TAKEN",
          "Slug kalender sudah digunakan, silakan pilih yang lain.",
        );
      }

      const [inserted] = await tx
        .insert(communityCalendars)
        .values({
          slug: input.slug,
          name: input.name,
          type: input.type,
          description: input.description,
          avatarUrl: input.avatarUrl,
          coverUrl: input.coverUrl,
          city: input.city,
          contactEmail: input.contactEmail || null,
          socialLinks: input.socialLinks,
          verificationDocuments: input.verificationDocuments,
          verificationStatus: "pending",
          createdByUserId: userId,
        })
        .returning();

      await tx.insert(communityCalendarMembers).values({
        calendarId: inserted!.id,
        userId,
        role: "owner",
      });

      return inserted!;
    });

    return toCalendarDto(cal, 0, false, true, true, "owner");
  } catch (err) {
    const pgErr = err as { code?: string; cause?: { code?: string } };
    if (pgErr?.code === "23505" || pgErr?.cause?.code === "23505") {
      throw new HttpError(
        409,
        "CALENDAR_SLUG_TAKEN",
        "Slug kalender sudah digunakan, silakan pilih yang lain.",
      );
    }
    throw err;
  }
}

export async function updateCalendar(
  userId: string,
  slug: string,
  input: UpdateCalendarInput,
  userRole?: string,
): Promise<CommunityCalendarDto> {
  const [cal] = await db
    .select()
    .from(communityCalendars)
    .where(eq(communityCalendars.slug, slug))
    .limit(1);

  if (!cal) {
    throw new HttpError(
      404,
      "CALENDAR_NOT_FOUND",
      "Kalender komunitas tidak ditemukan.",
    );
  }

  const canManage = await isCalendarManager(cal.id, userId, userRole);
  if (!canManage) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Hanya pengelola yang dapat mengubah profil komunitas.",
    );
  }

  const patch: Partial<typeof communityCalendars.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (input.name !== undefined) patch.name = input.name;
  if (input.description !== undefined) patch.description = input.description;
  if (input.avatarUrl !== undefined) patch.avatarUrl = input.avatarUrl;
  if (input.coverUrl !== undefined) patch.coverUrl = input.coverUrl;
  if (input.city !== undefined) patch.city = input.city;
  if (input.contactEmail !== undefined)
    patch.contactEmail = input.contactEmail || null;
  if (input.socialLinks !== undefined) patch.socialLinks = input.socialLinks;
  if (input.verificationDocuments !== undefined) {
    patch.verificationDocuments = input.verificationDocuments;
  }

  const [updated] = await db
    .update(communityCalendars)
    .set(patch)
    .where(eq(communityCalendars.id, cal.id))
    .returning();

  return (await getCalendarBySlug(updated.slug, userId, userRole))!;
}

export async function listCalendars(
  currentUserId?: string,
): Promise<CommunityCalendarDto[]> {
  const cals = await db
    .select()
    .from(communityCalendars)
    .where(eq(communityCalendars.verificationStatus, "verified"))
    .orderBy(desc(communityCalendars.createdAt));

  if (cals.length === 0) return [];
  const calIds = cals.map((c) => c.id);

  const [followerCounts, viewerFollows, viewerManagers] = await Promise.all([
    db
      .select({
        calendarId: communityCalendarFollowers.calendarId,
        count: sql<number>`count(*)`,
      })
      .from(communityCalendarFollowers)
      .where(inArray(communityCalendarFollowers.calendarId, calIds))
      .groupBy(communityCalendarFollowers.calendarId),
    currentUserId
      ? db
          .select({ calendarId: communityCalendarFollowers.calendarId })
          .from(communityCalendarFollowers)
          .where(
            and(
              inArray(communityCalendarFollowers.calendarId, calIds),
              eq(communityCalendarFollowers.userId, currentUserId),
            ),
          )
      : Promise.resolve([]),
    currentUserId
      ? db
          .select({ calendarId: communityCalendarMembers.calendarId })
          .from(communityCalendarMembers)
          .where(
            and(
              inArray(communityCalendarMembers.calendarId, calIds),
              eq(communityCalendarMembers.userId, currentUserId),
              inArray(communityCalendarMembers.role, ["owner", "admin"]),
            ),
          )
      : Promise.resolve([]),
  ]);

  const followerMap = new Map<string, number>();
  for (const row of followerCounts) {
    followerMap.set(row.calendarId, Number(row.count || 0));
  }
  const followingSet = new Set(viewerFollows.map((row) => row.calendarId));
  const managerSet = new Set(viewerManagers.map((row) => row.calendarId));

  return cals.map((cal) =>
    toCalendarDto(
      cal,
      followerMap.get(cal.id) ?? 0,
      followingSet.has(cal.id),
      managerSet.has(cal.id),
    ),
  );
}

export async function getCalendarBySlug(
  slug: string,
  currentUserId?: string,
  currentUserSystemRole?: string | null,
): Promise<CommunityCalendarDto | null> {
  const [cal] = await db
    .select()
    .from(communityCalendars)
    .where(eq(communityCalendars.slug, slug))
    .limit(1);

  if (!cal) return null;

  const followers = await db
    .select({ count: sql<number>`count(*)` })
    .from(communityCalendarFollowers)
    .where(eq(communityCalendarFollowers.calendarId, cal.id));

  let isFollowing = false;
  let isManager = false;
  let isMember = false;
  let memberRole: "owner" | "admin" | "checkin_staff" | "member" | null = null;

  if (currentUserId) {
    const [follow] = await db
      .select({ id: communityCalendarFollowers.id })
      .from(communityCalendarFollowers)
      .where(
        and(
          eq(communityCalendarFollowers.calendarId, cal.id),
          eq(communityCalendarFollowers.userId, currentUserId),
        ),
      )
      .limit(1);
    isFollowing = !!follow;

    const [membership] = await db
      .select({ role: communityCalendarMembers.role })
      .from(communityCalendarMembers)
      .where(
        and(
          eq(communityCalendarMembers.calendarId, cal.id),
          eq(communityCalendarMembers.userId, currentUserId),
        ),
      )
      .limit(1);

    if (membership) {
      isMember = true;
      memberRole = membership.role;
      isManager = membership.role === "owner" || membership.role === "admin";
    }
  }

  const canStaffPreview = roleHasPermission(currentUserSystemRole, {
    partners: ["read"],
  });
  if (cal.verificationStatus !== "verified" && !isManager && !canStaffPreview) {
    return null;
  }

  return toCalendarDto(
    cal,
    Number(followers[0]?.count || 0),
    isFollowing,
    isManager,
    isMember,
    memberRole,
  );
}

export async function getCalendarMembers(
  slug: string,
  currentUserId?: string,
  currentUserSystemRole?: string | null,
): Promise<CommunityCalendarMemberDto[]> {
  const [cal] = await db
    .select({
      id: communityCalendars.id,
      verificationStatus: communityCalendars.verificationStatus,
    })
    .from(communityCalendars)
    .where(eq(communityCalendars.slug, slug))
    .limit(1);

  if (!cal) {
    throw new HttpError(
      404,
      "CALENDAR_NOT_FOUND",
      "Kalender komunitas tidak ditemukan.",
    );
  }

  if (cal.verificationStatus !== "verified") {
    const canStaffPreview = roleHasPermission(currentUserSystemRole, {
      partners: ["read"],
    });
    const isMgr = currentUserId
      ? await isCalendarManager(
          cal.id,
          currentUserId,
          currentUserSystemRole ?? undefined,
        )
      : false;
    if (!canStaffPreview && !isMgr) {
      throw new HttpError(
        404,
        "CALENDAR_NOT_FOUND",
        "Kalender komunitas tidak ditemukan.",
      );
    }
  }

  const rows = await db
    .select({
      id: communityCalendarMembers.id,
      userId: communityCalendarMembers.userId,
      name: user.name,
      username: user.username,
      image: user.image,
      role: communityCalendarMembers.role,
      createdAt: communityCalendarMembers.createdAt,
    })
    .from(communityCalendarMembers)
    .innerJoin(user, eq(communityCalendarMembers.userId, user.id))
    .where(eq(communityCalendarMembers.calendarId, cal.id))
    .orderBy(desc(communityCalendarMembers.createdAt));

  return rows.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function verifyCalendar(
  calendarSlug: string,
  input: AdminVerifyCalendarInput,
  actor: AdminCmsActor,
): Promise<CommunityCalendarDto> {
  const [cal] = await db
    .select({ id: communityCalendars.id })
    .from(communityCalendars)
    .where(eq(communityCalendars.slug, calendarSlug))
    .limit(1);

  if (!cal) {
    throw new HttpError(404, "CALENDAR_NOT_FOUND", "Kalender tidak ditemukan.");
  }

  const updated = await verifyAdminCalendar(cal.id, input, actor);
  return {
    id: updated.id,
    slug: updated.slug,
    name: updated.name,
    type: updated.type,
    description: updated.description,
    avatarUrl: updated.avatarUrl,
    coverUrl: updated.coverUrl,
    city: updated.city,
    contactEmail: updated.contactEmail,
    socialLinks: updated.socialLinks,
    verificationStatus: updated.verificationStatus,
    rejectionReason: updated.rejectionReason ?? null,
    verificationDocuments: updated.verificationDocuments ?? null,
    followerCount: 0,
    isFollowing: false,
    isManager: false,
    isMember: false,
    memberRole: null,
    createdAt: updated.createdAt,
  };
}

export async function toggleFollowCalendar(
  calendarSlug: string,
  userId: string,
): Promise<{ following: boolean }> {
  const [cal] = await db
    .select({
      id: communityCalendars.id,
      verificationStatus: communityCalendars.verificationStatus,
    })
    .from(communityCalendars)
    .where(eq(communityCalendars.slug, calendarSlug))
    .limit(1);

  if (!cal || cal.verificationStatus !== "verified") {
    throw new HttpError(404, "CALENDAR_NOT_FOUND", "Kalender tidak ditemukan.");
  }

  const [existing] = await db
    .select({ id: communityCalendarFollowers.id })
    .from(communityCalendarFollowers)
    .where(
      and(
        eq(communityCalendarFollowers.calendarId, cal.id),
        eq(communityCalendarFollowers.userId, userId),
      ),
    )
    .limit(1);

  if (existing) {
    await db
      .delete(communityCalendarFollowers)
      .where(eq(communityCalendarFollowers.id, existing.id));
    await incrementAnalyticsRollup(db, {
      entityType: "community",
      entityId: cal.id,
      followersDelta: -1,
    });
    return { following: false };
  }

  await db
    .insert(communityCalendarFollowers)
    .values({ calendarId: cal.id, userId });
  await incrementAnalyticsRollup(db, {
    entityType: "community",
    entityId: cal.id,
    followersDelta: 1,
  });
  return { following: true };
}

export async function createEvent(
  userId: string,
  userRole: string = "user",
  input: CreateEventInput,
): Promise<CommunityEventDetailDto> {
  const [calendar] = await db
    .select()
    .from(communityCalendars)
    .where(eq(communityCalendars.id, input.calendarId))
    .limit(1);

  if (!calendar) {
    throw new HttpError(404, "CALENDAR_NOT_FOUND", "Kalender tidak ditemukan.");
  }

  const canManage = await isCalendarManager(calendar.id, userId, userRole);
  if (!canManage) {
    throw new HttpError(
      403,
      "FORBIDDEN_CALENDAR_ACCESS",
      "Anda bukan pengelola kalender ini.",
    );
  }

  if (input.visibility === "public") {
    const isVerified = calendar.verificationStatus === "verified";
    if (!isVerified && !canManageEventsRole(userRole)) {
      throw new HttpError(
        403,
        "CALENDAR_NOT_VERIFIED",
        "Komunitas harus terverifikasi oleh kurasi admin sebelum dapat mempublikasikan acara publik.",
      );
    }
  }

  // Create slug from title
  const baseSlug = input.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "")
    .slice(0, 120);
  const slug = `${baseSlug}-${randomBytes(3).toString("hex")}`;

  const status = "published";

  const [event] = await db
    .insert(communityEvents)
    .values({
      slug,
      calendarId: input.calendarId,
      bookId: input.bookId || null,
      featuredWork: input.featuredWork || null,
      title: input.title,
      description: input.description,
      logisticsNotes: input.logisticsNotes,
      coverUrl: input.coverUrl,
      themePreset: input.themePreset,
      visibility: input.visibility,
      eventType: input.eventType,
      categoryTag: input.categoryTag,
      coHosts: input.coHosts,
      format: input.format,
      district: input.district,
      city: input.city,
      venueName: input.venueName,
      venueAddress: input.venueAddress,
      hideAddressUntilApproved: input.hideAddressUntilApproved,
      latitude: input.latitude,
      longitude: input.longitude,
      placeSourceLat: input.placeSourceLat,
      placeSourceLng: input.placeSourceLng,
      onlineMeetingUrl: input.onlineMeetingUrl || null,
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      timezone: input.timezone,
      capacity: input.capacity || null,
      requiresApproval: input.requiresApproval,
      allowWaitlist: input.allowWaitlist,
      registrationQuestions: input.registrationQuestions ?? [],
      status,
    })
    .returning();

  return (await getEventBySlug(event.slug, userId, userRole))!;
}

function escapeIlikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export async function listEvents(
  query: ListEventsQuery,
  currentUserId?: string,
  currentUserRole?: string,
  options?: { verifiedOnly?: boolean },
): Promise<{ data: CommunityEventSummaryDto[]; meta: PageMeta }> {
  const conditions = [];

  if (options?.verifiedOnly) {
    conditions.push(eq(communityCalendars.verificationStatus, "verified"));
  }

  if (query.format) {
    conditions.push(eq(communityEvents.format, query.format));
  }
  if (query.eventType) {
    conditions.push(eq(communityEvents.eventType, query.eventType));
  }
  if (query.city) {
    conditions.push(
      ilike(communityEvents.city, `%${escapeIlikePattern(query.city)}%`),
    );
  }
  if (query.q && query.q.trim()) {
    const pattern = `%${escapeIlikePattern(query.q.trim())}%`;
    const canMatchVenue =
      currentUserId && canManageEventsRole(currentUserRole)
        ? ilike(communityEvents.venueName, pattern)
        : currentUserId
          ? and(
              ilike(communityEvents.venueName, pattern),
              or(
                eq(communityEvents.hideAddressUntilApproved, false),
                sql`EXISTS (
                  SELECT 1 FROM ${communityCalendarMembers}
                  WHERE ${communityCalendarMembers.calendarId} = ${communityEvents.calendarId}
                    AND ${communityCalendarMembers.userId} = ${currentUserId}
                    AND ${communityCalendarMembers.role} IN ('owner', 'admin')
                )`,
                sql`EXISTS (
                  SELECT 1 FROM ${eventRsvps}
                  WHERE ${eventRsvps.eventId} = ${communityEvents.id}
                    AND ${eventRsvps.userId} = ${currentUserId}
                    AND ${eventRsvps.status} = 'going'
                )`,
              ),
            )
          : and(
              eq(communityEvents.hideAddressUntilApproved, false),
              ilike(communityEvents.venueName, pattern),
            );
    conditions.push(
      or(
        ilike(communityEvents.title, pattern),
        canMatchVenue,
        ilike(communityEvents.city, pattern),
        ilike(communityEvents.district, pattern),
        ilike(communityEvents.categoryTag, pattern),
        ilike(communityCalendars.name, pattern),
      )!,
    );
  }
  if (query.bookId) {
    conditions.push(eq(communityEvents.bookId, query.bookId));
  }
  if (query.calendarSlug) {
    conditions.push(eq(communityCalendars.slug, query.calendarSlug));
  }

  const now = new Date();
  if (query.filter === "past") {
    conditions.push(sql`${communityEvents.endsAt} < ${now}`);
  } else if (query.filter === "upcoming") {
    conditions.push(sql`${communityEvents.endsAt} >= ${now}`);
  } else if (query.filter === "my_rsvps") {
    if (!currentUserId) {
      return {
        data: [],
        meta: {
          limit: query.limit,
          offset: query.offset,
          hasMore: false,
          total: 0,
        },
      };
    }
    const userEventIdsSubquery = db
      .select({ eventId: eventRsvps.eventId })
      .from(eventRsvps)
      .where(
        and(
          eq(eventRsvps.userId, currentUserId),
          inArray(eventRsvps.status, [
            "going",
            "pending_approval",
            "waitlisted",
          ]),
        ),
      );
    conditions.push(inArray(communityEvents.id, userEventIdsSubquery));
    if (query.timeScope === "upcoming") {
      conditions.push(sql`${communityEvents.endsAt} >= ${now}`);
    } else if (query.timeScope === "past") {
      conditions.push(sql`${communityEvents.endsAt} < ${now}`);
    }
  } else if (query.filter === "hosting") {
    if (!currentUserId) {
      return {
        data: [],
        meta: {
          limit: query.limit,
          offset: query.offset,
          hasMore: false,
          total: 0,
        },
      };
    }
    if (!canManageEventsRole(currentUserRole)) {
      conditions.push(
        sql`EXISTS (
          SELECT 1 FROM ${communityCalendarMembers}
          WHERE ${communityCalendarMembers.calendarId} = ${communityEvents.calendarId}
            AND ${communityCalendarMembers.userId} = ${currentUserId}
            AND ${communityCalendarMembers.role} IN ('owner', 'admin')
        )`,
      );
    }
    if (query.timeScope === "upcoming") {
      conditions.push(sql`${communityEvents.endsAt} >= ${now}`);
    } else if (query.timeScope === "past") {
      conditions.push(sql`${communityEvents.endsAt} < ${now}`);
    }
  }

  // Filter published for public viewing, unless query is hosting or viewer manages calendar
  if (query.filter !== "hosting") {
    if (currentUserId && !canManageEventsRole(currentUserRole)) {
      conditions.push(
        or(
          and(
            eq(communityEvents.status, "published"),
            ne(communityCalendars.verificationStatus, "rejected"),
          ),
          sql`EXISTS (
            SELECT 1 FROM ${communityCalendarMembers}
            WHERE ${communityCalendarMembers.calendarId} = ${communityEvents.calendarId}
              AND ${communityCalendarMembers.userId} = ${currentUserId}
              AND ${communityCalendarMembers.role} IN ('owner', 'admin')
          )`,
        ),
      );
    } else if (!currentUserId) {
      conditions.push(eq(communityEvents.status, "published"));
      conditions.push(ne(communityCalendars.verificationStatus, "rejected"));
    }
  }

  // Filter visibility: private_link events must not leak in public directory
  if (query.filter !== "hosting" && query.filter !== "my_rsvps") {
    if (currentUserId && !canManageEventsRole(currentUserRole)) {
      conditions.push(
        or(
          eq(communityEvents.visibility, "public"),
          sql`EXISTS (
            SELECT 1 FROM ${communityCalendarMembers}
            WHERE ${communityCalendarMembers.calendarId} = ${communityEvents.calendarId}
              AND ${communityCalendarMembers.userId} = ${currentUserId}
              AND ${communityCalendarMembers.role} IN ('owner', 'admin')
          )`,
        ),
      );
    } else if (!currentUserId) {
      conditions.push(eq(communityEvents.visibility, "public"));
    }
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const orderByDesc = query.filter === "past" || query.timeScope === "past";

  const [[countRow], rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)` })
      .from(communityEvents)
      .innerJoin(
        communityCalendars,
        eq(communityEvents.calendarId, communityCalendars.id),
      )
      .leftJoin(books, eq(communityEvents.bookId, books.id))
      .where(whereClause),
    db
      .select({
        event: communityEvents,
        calendar: communityCalendars,
        book: books,
      })
      .from(communityEvents)
      .innerJoin(
        communityCalendars,
        eq(communityEvents.calendarId, communityCalendars.id),
      )
      .leftJoin(books, eq(communityEvents.bookId, books.id))
      .where(whereClause)
      .orderBy(
        orderByDesc ? desc(communityEvents.endsAt) : communityEvents.startsAt,
        communityEvents.id,
      )
      .limit(query.limit + 1)
      .offset(query.offset),
  ]);

  const total = Number(countRow?.count || 0);
  const hasMore = rows.length > query.limit;
  const items = rows.slice(0, query.limit);

  if (items.length === 0) {
    return {
      data: [],
      meta: {
        limit: query.limit,
        offset: query.offset,
        hasMore: false,
        total,
      },
    };
  }

  const eventIds = items.map((r) => r.event.id);
  const calendarIds = [...new Set(items.map((r) => r.calendar.id))];

  const rankedPreviews = db
    .select({
      eventId: eventRsvps.eventId,
      userId: user.id,
      name: user.name,
      image: user.image,
      rn: sql<number>`row_number() over (partition by ${eventRsvps.eventId} order by ${eventRsvps.createdAt} asc, ${eventRsvps.id} asc)`.as(
        "rn",
      ),
    })
    .from(eventRsvps)
    .innerJoin(user, eq(eventRsvps.userId, user.id))
    .where(
      and(
        inArray(eventRsvps.eventId, eventIds),
        eq(eventRsvps.status, "going"),
      ),
    )
    .as("ranked_event_previews");

  const [goingCounts, previewRows, userRsvpRows, managerRows] =
    await Promise.all([
      db
        .select({
          eventId: eventRsvps.eventId,
          count: sql<number>`count(*)`,
        })
        .from(eventRsvps)
        .where(
          and(
            inArray(eventRsvps.eventId, eventIds),
            eq(eventRsvps.status, "going"),
          ),
        )
        .groupBy(eventRsvps.eventId),
      db
        .select({
          eventId: rankedPreviews.eventId,
          userId: rankedPreviews.userId,
          name: rankedPreviews.name,
          image: rankedPreviews.image,
        })
        .from(rankedPreviews)
        .where(sql`${rankedPreviews.rn} <= 5`),
      currentUserId
        ? db
            .select({
              eventId: eventRsvps.eventId,
              status: eventRsvps.status,
            })
            .from(eventRsvps)
            .where(
              and(
                inArray(eventRsvps.eventId, eventIds),
                eq(eventRsvps.userId, currentUserId),
              ),
            )
        : Promise.resolve([]),
      currentUserId && !canManageEventsRole(currentUserRole)
        ? db
            .select({ calendarId: communityCalendarMembers.calendarId })
            .from(communityCalendarMembers)
            .where(
              and(
                inArray(communityCalendarMembers.calendarId, calendarIds),
                eq(communityCalendarMembers.userId, currentUserId),
                inArray(communityCalendarMembers.role, ["owner", "admin"]),
              ),
            )
        : Promise.resolve([]),
    ]);

  const attendeeCountMap = new Map<string, number>();
  for (const row of goingCounts) {
    attendeeCountMap.set(row.eventId, Number(row.count || 0));
  }

  const previewsMap = new Map<
    string,
    { userId: string; name: string; image: string | null }[]
  >();
  for (const row of previewRows) {
    const bucket = previewsMap.get(row.eventId) ?? [];
    if (bucket.length < 5) {
      bucket.push({ userId: row.userId, name: row.name, image: row.image });
      previewsMap.set(row.eventId, bucket);
    }
  }

  const userRsvpMap = new Map<
    string,
    CommunityEventSummaryDto["userRsvpStatus"]
  >();
  for (const row of userRsvpRows) {
    if (row.status !== "canceled") {
      userRsvpMap.set(
        row.eventId,
        row.status as CommunityEventSummaryDto["userRsvpStatus"],
      );
    }
  }

  const managedCalendarSet =
    currentUserId && canManageEventsRole(currentUserRole)
      ? new Set(calendarIds)
      : new Set(managerRows.map((m) => m.calendarId));

  const managedEventIds = items
    .filter((r) =>
      Boolean(currentUserId && managedCalendarSet.has(r.calendar.id)),
    )
    .map((r) => r.event.id);

  const pendingCountMap = new Map<string, number>();
  if (managedEventIds.length > 0) {
    const pendingRows = await db
      .select({
        eventId: eventRsvps.eventId,
        count: sql<number>`count(*)`,
      })
      .from(eventRsvps)
      .where(
        and(
          inArray(eventRsvps.eventId, managedEventIds),
          eq(eventRsvps.status, "pending_approval"),
        ),
      )
      .groupBy(eventRsvps.eventId);

    for (const row of pendingRows) {
      pendingCountMap.set(row.eventId, Number(row.count || 0));
    }
  }

  const data: CommunityEventSummaryDto[] = items.map(
    ({ event, calendar, book }) => {
      const userRsvpStatus = userRsvpMap.get(event.id) ?? null;
      const isManager = Boolean(
        currentUserId && managedCalendarSet.has(calendar.id),
      );
      const pendingRsvpCount = isManager
        ? (pendingCountMap.get(event.id) ?? 0)
        : 0;
      const isAddressHidden =
        event.hideAddressUntilApproved &&
        userRsvpStatus !== "going" &&
        !isManager;

      return {
        id: event.id,
        slug: event.slug,
        calendarId: calendar.id,
        calendarSlug: calendar.slug,
        calendarName: calendar.name,
        calendarAvatarUrl: calendar.avatarUrl,
        bookId: event.bookId,
        bookSummary: book ? toBookSummary(book) : null,
        featuredWork: event.featuredWork,
        title: event.title,
        description: event.description,
        coverUrl: event.coverUrl,
        themePreset: event.themePreset,
        visibility: event.visibility,
        eventType: event.eventType,
        categoryTag: event.categoryTag,
        coHosts: event.coHosts,
        format: event.format,
        district: event.district,
        city: event.city,
        venueName: isAddressHidden ? null : event.venueName,
        venueAddress: isAddressHidden ? null : event.venueAddress,
        hideAddressUntilApproved: event.hideAddressUntilApproved,
        isAddressHidden,
        latitude: isAddressHidden ? null : event.latitude,
        longitude: isAddressHidden ? null : event.longitude,
        meetingPlatform: detectMeetingPlatform(event.onlineMeetingUrl),
        startsAt: event.startsAt.toISOString(),
        endsAt: event.endsAt.toISOString(),
        timezone: event.timezone,
        capacity: event.capacity,
        requiresApproval: event.requiresApproval,
        allowWaitlist: event.allowWaitlist,
        registrationQuestions: event.registrationQuestions ?? [],
        status: event.status,
        attendeeCount: attendeeCountMap.get(event.id) ?? 0,
        attendeesPreview: previewsMap.get(event.id) ?? [],
        userRsvpStatus,
        canManage: isManager,
        pendingRsvpCount,
      };
    },
  );

  return {
    data,
    meta: {
      limit: query.limit,
      offset: query.offset,
      hasMore,
      total,
    },
  };
}

export async function getEventBySlug(
  slug: string,
  currentUserId?: string,
  currentUserRole?: string,
): Promise<CommunityEventDetailDto | null> {
  const [row] = await db
    .select({
      event: communityEvents,
      calendar: communityCalendars,
      book: books,
    })
    .from(communityEvents)
    .innerJoin(
      communityCalendars,
      eq(communityEvents.calendarId, communityCalendars.id),
    )
    .leftJoin(books, eq(communityEvents.bookId, books.id))
    .where(eq(communityEvents.slug, slug))
    .limit(1);

  if (!row) return null;

  const { event, calendar, book } = row;
  const canManage = await isCalendarManager(
    calendar.id,
    currentUserId,
    currentUserRole,
  );

  if (
    !canManage &&
    (event.status === "draft" || event.status === "pending_review")
  ) {
    return null;
  }

  let userRsvp: EventRsvpDto | null = null;
  if (currentUserId) {
    const [r] = await db
      .select({
        id: eventRsvps.id,
        eventId: eventRsvps.eventId,
        userId: eventRsvps.userId,
        userName: user.name,
        userEmail: user.email,
        userImage: user.image,
        status: eventRsvps.status,
        checkinCode: eventRsvps.checkinCode,
        checkedInAt: eventRsvps.checkedInAt,
        registrationAnswers: eventRsvps.registrationAnswers,
        createdAt: eventRsvps.createdAt,
      })
      .from(eventRsvps)
      .innerJoin(user, eq(eventRsvps.userId, user.id))
      .where(
        and(
          eq(eventRsvps.eventId, event.id),
          eq(eventRsvps.userId, currentUserId),
        ),
      )
      .limit(1);

    if (r && r.status !== "canceled") {
      userRsvp = {
        ...r,
        status: r.status as EventRsvpDto["status"],
        checkedInAt: r.checkedInAt?.toISOString() || null,
        registrationAnswers: r.registrationAnswers ?? [],
        createdAt: r.createdAt.toISOString(),
      };
    }
  }

  const [attCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(eventRsvps)
    .where(
      and(eq(eventRsvps.eventId, event.id), eq(eventRsvps.status, "going")),
    );

  const previews = await db
    .select({
      userId: user.id,
      name: user.name,
      image: user.image,
    })
    .from(eventRsvps)
    .innerJoin(user, eq(eventRsvps.userId, user.id))
    .where(
      and(eq(eventRsvps.eventId, event.id), eq(eventRsvps.status, "going")),
    )
    .limit(8);

  const isCanceled = event.status === "canceled";
  const isGoing = userRsvp?.status === "going";
  const canSeeMeetingUrl = canManage || (!isCanceled && isGoing);
  const isAddressHidden =
    !canManage && (isCanceled || (event.hideAddressUntilApproved && !isGoing));

  return {
    id: event.id,
    slug: event.slug,
    calendarId: calendar.id,
    calendarSlug: calendar.slug,
    calendarName: calendar.name,
    calendarAvatarUrl: calendar.avatarUrl,
    bookId: event.bookId,
    bookSummary: book ? toBookSummary(book) : null,
    featuredWork: event.featuredWork,
    title: event.title,
    description: event.description,
    logisticsNotes: event.logisticsNotes,
    coverUrl: event.coverUrl,
    themePreset: event.themePreset,
    visibility: event.visibility,
    eventType: event.eventType,
    categoryTag: event.categoryTag,
    coHosts: event.coHosts,
    format: event.format,
    district: event.district,
    city: event.city,
    venueName: isAddressHidden ? null : event.venueName,
    venueAddress: isAddressHidden ? null : event.venueAddress,
    hideAddressUntilApproved: event.hideAddressUntilApproved,
    isAddressHidden,
    latitude: isAddressHidden ? null : event.latitude,
    longitude: isAddressHidden ? null : event.longitude,
    meetingPlatform: detectMeetingPlatform(event.onlineMeetingUrl),
    onlineMeetingUrl: canSeeMeetingUrl ? event.onlineMeetingUrl : null,
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt.toISOString(),
    timezone: event.timezone,
    capacity: event.capacity,
    requiresApproval: event.requiresApproval,
    allowWaitlist: event.allowWaitlist,
    registrationQuestions: event.registrationQuestions ?? [],
    status: event.status,
    attendeeCount: Number(attCount?.count || 0),
    attendeesPreview: previews,
    userRsvpStatus: userRsvp?.status || null,
    userRsvp,
    canManage,
  };
}

export async function rsvpEvent(
  slug: string,
  userId: string,
  input: RsvpEventInput,
): Promise<EventRsvpDto> {
  const [event] = await db
    .select()
    .from(communityEvents)
    .where(eq(communityEvents.slug, slug))
    .limit(1);

  if (!event) {
    throw new HttpError(404, "EVENT_NOT_FOUND", "Acara tidak ditemukan.");
  }

  if (event.status !== "published") {
    throw new HttpError(
      409,
      "EVENT_NOT_OPEN",
      "Pendaftaran hanya tersedia untuk acara yang sedang tayang.",
    );
  }

  // Count current going RSVPs
  const [goingRow] = await db
    .select({ count: sql<number>`count(*)` })
    .from(eventRsvps)
    .where(
      and(eq(eventRsvps.eventId, event.id), eq(eventRsvps.status, "going")),
    );

  const goingCount = Number(goingRow?.count || 0);

  let status: EventRsvpDto["status"] = "going";
  if (event.requiresApproval) {
    status = "pending_approval";
  } else if (event.capacity !== null && goingCount >= event.capacity) {
    if (event.allowWaitlist) {
      status = "waitlisted";
    } else {
      throw new HttpError(
        409,
        "EVENT_FULL",
        "Kapasitas acara sudah penuh dan daftar tunggu tidak diaktifkan.",
      );
    }
  }

  const registrationAnswers = validateAndNormalizeRegistrationAnswers(
    event.registrationQuestions ?? [],
    input.answers,
  );

  const checkinCode = `CHK-${randomBytes(3).toString("hex").toUpperCase()}`;

  const [row] = await db
    .insert(eventRsvps)
    .values({
      eventId: event.id,
      userId,
      status,
      note: input.note,
      registrationAnswers,
      checkinCode,
    })
    .onConflictDoUpdate({
      target: [eventRsvps.eventId, eventRsvps.userId],
      set: {
        status,
        note: input.note,
        registrationAnswers,
        updatedAt: new Date(),
      },
    })
    .returning();

  if (event.calendarId && status === "going") {
    await incrementAnalyticsRollup(db, {
      entityType: "community",
      entityId: event.calendarId,
      rsvpCount: 1,
      viewsCount: 1,
    });
  }

  const [userData] = await db
    .select({ name: user.name, email: user.email, image: user.image })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  return {
    id: row.id,
    eventId: row.eventId,
    userId: row.userId,
    userName: userData?.name || "Peserta",
    userEmail: userData?.email || "",
    userImage: userData?.image || null,
    status: row.status as EventRsvpDto["status"],
    checkinCode: row.checkinCode,
    checkedInAt: row.checkedInAt?.toISOString() || null,
    registrationAnswers: row.registrationAnswers ?? [],
    createdAt: row.createdAt.toISOString(),
  };
}

export async function cancelRsvp(
  slug: string,
  userId: string,
): Promise<{ success: boolean; message: string }> {
  const [event] = await db
    .select({ id: communityEvents.id, capacity: communityEvents.capacity })
    .from(communityEvents)
    .where(eq(communityEvents.slug, slug))
    .limit(1);

  if (!event) {
    throw new HttpError(404, "EVENT_NOT_FOUND", "Acara tidak ditemukan.");
  }

  const [existing] = await db
    .select()
    .from(eventRsvps)
    .where(and(eq(eventRsvps.eventId, event.id), eq(eventRsvps.userId, userId)))
    .limit(1);

  if (!existing || existing.status === "canceled") {
    return { success: true, message: "Pendaftaran sudah dibatalkan." };
  }

  const wasGoing = existing.status === "going";

  await db
    .update(eventRsvps)
    .set({ status: "canceled", updatedAt: new Date() })
    .where(eq(eventRsvps.id, existing.id));

  // If a going seat freed up, promote the oldest waitlisted user
  if (wasGoing) {
    const [nextWaitlisted] = await db
      .select({ id: eventRsvps.id })
      .from(eventRsvps)
      .where(
        and(
          eq(eventRsvps.eventId, event.id),
          eq(eventRsvps.status, "waitlisted"),
        ),
      )
      .orderBy(eventRsvps.createdAt)
      .limit(1);

    if (nextWaitlisted) {
      await db
        .update(eventRsvps)
        .set({ status: "going", updatedAt: new Date() })
        .where(eq(eventRsvps.id, nextWaitlisted.id));
    }
  }

  return { success: true, message: "Pendaftaran berhasil dibatalkan." };
}

export async function approveRsvp(
  slug: string,
  rsvpId: string,
  hostUserId: string,
  userRole: string = "user",
): Promise<EventRsvpDto> {
  const [event] = await db
    .select({
      id: communityEvents.id,
      calendarId: communityEvents.calendarId,
      status: communityEvents.status,
    })
    .from(communityEvents)
    .where(eq(communityEvents.slug, slug))
    .limit(1);

  if (!event) {
    throw new HttpError(404, "EVENT_NOT_FOUND", "Acara tidak ditemukan.");
  }

  if (event.status !== "published") {
    throw new HttpError(
      409,
      "EVENT_NOT_OPEN",
      "Persetujuan peserta tidak tersedia karena acara tidak sedang tayang.",
    );
  }

  const canManage = await isCalendarManager(
    event.calendarId,
    hostUserId,
    userRole,
  );
  if (!canManage) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Hanya pengelola yang dapat menyetujui pendaftar.",
    );
  }

  const [existing] = await db
    .select()
    .from(eventRsvps)
    .where(and(eq(eventRsvps.id, rsvpId), eq(eventRsvps.eventId, event.id)))
    .limit(1);

  if (!existing) {
    throw new HttpError(404, "RSVP_NOT_FOUND", "Pendaftaran tidak ditemukan.");
  }

  if (existing.status === "canceled") {
    throw new HttpError(
      409,
      "RSVP_CANCELED",
      "Peserta sudah membatalkan pendaftaran dan tidak dapat disetujui.",
    );
  }

  const [row] = await db
    .update(eventRsvps)
    .set({ status: "going", updatedAt: new Date() })
    .where(and(eq(eventRsvps.id, rsvpId), eq(eventRsvps.eventId, event.id)))
    .returning();

  if (!row) {
    throw new HttpError(404, "RSVP_NOT_FOUND", "Pendaftaran tidak ditemukan.");
  }

  const [userData] = await db
    .select({ name: user.name, email: user.email, image: user.image })
    .from(user)
    .where(eq(user.id, row.userId))
    .limit(1);

  return {
    id: row.id,
    eventId: row.eventId,
    userId: row.userId,
    userName: userData?.name || "Peserta",
    userEmail: userData?.email || "",
    userImage: userData?.image || null,
    status: row.status as EventRsvpDto["status"],
    checkinCode: row.checkinCode,
    checkedInAt: row.checkedInAt?.toISOString() || null,
    registrationAnswers: row.registrationAnswers ?? [],
    createdAt: row.createdAt.toISOString(),
  };
}

export async function checkInRsvp(
  slug: string,
  input: CheckInRsvpInput,
  hostUserId: string,
  userRole: string = "user",
): Promise<EventRsvpDto> {
  const [event] = await db
    .select({
      id: communityEvents.id,
      calendarId: communityEvents.calendarId,
      status: communityEvents.status,
    })
    .from(communityEvents)
    .where(eq(communityEvents.slug, slug))
    .limit(1);

  if (!event) {
    throw new HttpError(404, "EVENT_NOT_FOUND", "Acara tidak ditemukan.");
  }

  if (event.status !== "published") {
    throw new HttpError(
      409,
      "EVENT_NOT_OPEN",
      "Check-in hanya tersedia untuk acara yang sedang tayang.",
    );
  }

  const canCheckIn = await canCheckInEvent(
    event.calendarId,
    hostUserId,
    userRole,
  );
  if (!canCheckIn) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Hanya pengelola atau petugas check-in yang dapat mencatat kehadiran.",
    );
  }

  const normalizedCode = input.checkinCode?.trim().toUpperCase();
  const condition = normalizedCode
    ? sql`upper(${eventRsvps.checkinCode}) = ${normalizedCode}`
    : eq(eventRsvps.userId, input.userId!);

  const [existing] = await db
    .select()
    .from(eventRsvps)
    .where(and(eq(eventRsvps.eventId, event.id), condition))
    .limit(1);

  if (!existing) {
    throw new HttpError(
      404,
      "RSVP_NOT_FOUND",
      "Pendaftaran peserta tidak ditemukan.",
    );
  }

  if (existing.status !== "going") {
    throw new HttpError(
      409,
      "RSVP_NOT_CONFIRMED",
      "Hanya peserta dengan status terdaftar (akan hadir) yang dapat melakukan check-in.",
    );
  }

  const wasCheckedIn = Boolean(existing.checkedInAt);
  const row = existing.checkedInAt
    ? existing
    : (
        await db
          .update(eventRsvps)
          .set({
            checkedInAt: new Date(),
            checkedInByUserId: hostUserId,
            updatedAt: new Date(),
          })
          .where(eq(eventRsvps.id, existing.id))
          .returning()
      )[0];

  if (!wasCheckedIn && event.calendarId) {
    await incrementAnalyticsRollup(db, {
      entityType: "community",
      entityId: event.calendarId,
      checkinCount: 1,
    });
  }

  const [userData] = await db
    .select({ name: user.name, email: user.email, image: user.image })
    .from(user)
    .where(eq(user.id, row.userId))
    .limit(1);

  return {
    id: row.id,
    eventId: row.eventId,
    userId: row.userId,
    userName: userData?.name || "Peserta",
    userEmail: userData?.email || "",
    userImage: userData?.image || null,
    status: row.status as EventRsvpDto["status"],
    checkinCode: row.checkinCode,
    checkedInAt: row.checkedInAt?.toISOString() || null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function reportEvent(
  slug: string,
  reporterUserId: string,
  reason: string,
): Promise<{ success: boolean }> {
  const [event] = await db
    .select({ id: communityEvents.id, status: communityEvents.status })
    .from(communityEvents)
    .where(eq(communityEvents.slug, slug))
    .limit(1);

  if (!event) {
    throw new HttpError(404, "EVENT_NOT_FOUND", "Acara tidak ditemukan.");
  }

  if (event.status === "canceled" || event.status === "draft") {
    throw new HttpError(
      409,
      "EVENT_NOT_REPORTABLE",
      "Acara ini tidak dapat dilaporkan karena belum tayang atau sudah dibatalkan.",
    );
  }

  const [existingOpen] = await db
    .select({ id: eventReports.id })
    .from(eventReports)
    .where(
      and(
        eq(eventReports.eventId, event.id),
        eq(eventReports.reporterUserId, reporterUserId),
        eq(eventReports.status, "open"),
      ),
    )
    .limit(1);

  if (existingOpen) {
    throw new HttpError(
      409,
      "DUPLICATE_OPEN_REPORT",
      "Anda sudah mengirimkan laporan untuk acara ini yang masih dalam peninjauan.",
    );
  }

  try {
    await db.insert(eventReports).values({
      eventId: event.id,
      reporterUserId,
      reason: reason.trim(),
    });
  } catch (err) {
    const code =
      (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505") {
      throw new HttpError(
        409,
        "DUPLICATE_OPEN_REPORT",
        "Anda sudah mengirimkan laporan untuk acara ini yang masih dalam peninjauan.",
      );
    }
    throw err;
  }

  return { success: true };
}

export async function getLocationSuggestions(): Promise<
  LocationSuggestionDto[]
> {
  const venues = await db
    .selectDistinctOn([communityEvents.venueName], {
      id: communityEvents.id,
      venueName: communityEvents.venueName,
      venueAddress: communityEvents.venueAddress,
      district: communityEvents.district,
      city: communityEvents.city,
      latitude: communityEvents.latitude,
      longitude: communityEvents.longitude,
    })
    .from(communityEvents)
    .where(sql`${communityEvents.venueName} is not null`)
    .limit(10);

  return venues
    .filter(
      (v): v is typeof v & { venueName: string; venueAddress: string } =>
        !!v.venueName && !!v.venueAddress,
    )
    .map((v) => ({
      id: v.id,
      name: v.venueName,
      address: v.venueAddress,
      city: v.city || "Jakarta",
      district: v.district || null,
      latitude: v.latitude ?? -6.2088,
      longitude: v.longitude ?? 106.8456,
      mapsUrl: null,
      source: "recent_venue",
      isStoreBranch: false,
    }));
}

export async function getEventAttendees(
  slug: string,
  hostUserId: string,
  userRole: string = "user",
): Promise<EventRsvpDto[]> {
  const [event] = await db
    .select({ id: communityEvents.id, calendarId: communityEvents.calendarId })
    .from(communityEvents)
    .where(eq(communityEvents.slug, slug))
    .limit(1);

  if (!event) {
    throw new HttpError(404, "EVENT_NOT_FOUND", "Acara tidak ditemukan.");
  }

  const canCheckIn = await canCheckInEvent(
    event.calendarId,
    hostUserId,
    userRole,
  );
  if (!canCheckIn) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Hanya pengelola kalender atau petugas check-in yang dapat melihat daftar peserta lengkap.",
    );
  }

  const rows = await db
    .select({
      id: eventRsvps.id,
      eventId: eventRsvps.eventId,
      userId: eventRsvps.userId,
      userName: user.name,
      userEmail: user.email,
      userImage: user.image,
      status: eventRsvps.status,
      checkinCode: eventRsvps.checkinCode,
      checkedInAt: eventRsvps.checkedInAt,
      registrationAnswers: eventRsvps.registrationAnswers,
      createdAt: eventRsvps.createdAt,
    })
    .from(eventRsvps)
    .innerJoin(user, eq(eventRsvps.userId, user.id))
    .where(eq(eventRsvps.eventId, event.id))
    .orderBy(desc(eventRsvps.createdAt));

  return rows.map((r) => ({
    ...r,
    status: r.status as EventRsvpDto["status"],
    checkedInAt: r.checkedInAt?.toISOString() || null,
    registrationAnswers: r.registrationAnswers ?? [],
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function rejectRsvp(
  slug: string,
  rsvpId: string,
  hostUserId: string,
  userRole: string = "user",
): Promise<EventRsvpDto> {
  const [event] = await db
    .select({ id: communityEvents.id, calendarId: communityEvents.calendarId })
    .from(communityEvents)
    .where(eq(communityEvents.slug, slug))
    .limit(1);

  if (!event) {
    throw new HttpError(404, "EVENT_NOT_FOUND", "Acara tidak ditemukan.");
  }

  const canManage = await isCalendarManager(
    event.calendarId,
    hostUserId,
    userRole,
  );
  if (!canManage) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Hanya pengelola yang dapat menolak pendaftar.",
    );
  }

  const [row] = await db
    .update(eventRsvps)
    .set({ status: "rejected", updatedAt: new Date() })
    .where(and(eq(eventRsvps.id, rsvpId), eq(eventRsvps.eventId, event.id)))
    .returning();

  if (!row) {
    throw new HttpError(404, "RSVP_NOT_FOUND", "Pendaftaran tidak ditemukan.");
  }

  const [userData] = await db
    .select({ name: user.name, email: user.email, image: user.image })
    .from(user)
    .where(eq(user.id, row.userId))
    .limit(1);

  return {
    id: row.id,
    eventId: row.eventId,
    userId: row.userId,
    userName: userData?.name || "Peserta",
    userEmail: userData?.email || "",
    userImage: userData?.image || null,
    status: row.status as EventRsvpDto["status"],
    checkinCode: row.checkinCode,
    checkedInAt: row.checkedInAt?.toISOString() || null,
    registrationAnswers: row.registrationAnswers ?? [],
    createdAt: row.createdAt.toISOString(),
  };
}

export async function updateEvent(
  slug: string,
  hostUserId: string,
  userRole: string = "user",
  input: UpdateEventInput,
  reqMeta?: {
    actorName?: string | null;
    actorEmail?: string | null;
    reqId?: string | null;
    ipAddress?: string | null;
  },
): Promise<CommunityEventDetailDto> {
  const [event] = await db
    .select()
    .from(communityEvents)
    .where(eq(communityEvents.slug, slug))
    .limit(1);

  if (!event) {
    throw new HttpError(404, "EVENT_NOT_FOUND", "Acara tidak ditemukan.");
  }

  const canManage = await isCalendarManager(
    event.calendarId,
    hostUserId,
    userRole,
  );
  if (!canManage) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Hanya pengelola kalender yang dapat memperbarui acara.",
    );
  }

  if (event.status === "canceled" && !canManageEventsRole(userRole)) {
    throw new HttpError(
      409,
      "EVENT_CANCELED",
      "Acara yang telah dibatalkan tidak dapat disunting kembali.",
    );
  }

  if (input.visibility === "public" && !canManageEventsRole(userRole)) {
    const [calendar] = await db
      .select({ verificationStatus: communityCalendars.verificationStatus })
      .from(communityCalendars)
      .where(eq(communityCalendars.id, event.calendarId))
      .limit(1);
    const isVerified = calendar?.verificationStatus === "verified";
    if (!isVerified) {
      throw new HttpError(
        403,
        "CALENDAR_NOT_VERIFIED",
        "Komunitas harus terverifikasi oleh kurasi admin sebelum dapat mempublikasikan acara publik.",
      );
    }
  }

  if (input.bookId) {
    const [linkedBook] = await db
      .select({ id: books.id })
      .from(books)
      .where(eq(books.id, input.bookId))
      .limit(1);
    if (!linkedBook) {
      throw new HttpError(
        404,
        "BOOK_NOT_FOUND",
        "Buku yang ditautkan tidak ditemukan.",
      );
    }
  }

  const nextStartsAt = input.startsAt
    ? new Date(input.startsAt)
    : event.startsAt;
  const nextEndsAt = input.endsAt ? new Date(input.endsAt) : event.endsAt;
  if (nextEndsAt <= nextStartsAt) {
    throw new HttpError(
      400,
      "INVALID_EVENT_SCHEDULE",
      "Waktu selesai harus setelah waktu mulai acara.",
    );
  }

  const nextFormat = input.format ?? event.format;
  const nextMeetingUrl =
    input.onlineMeetingUrl !== undefined
      ? input.onlineMeetingUrl || null
      : event.onlineMeetingUrl;
  const nextVenueName =
    input.venueName !== undefined ? input.venueName || null : event.venueName;
  const nextVenueAddress =
    input.venueAddress !== undefined
      ? input.venueAddress || null
      : event.venueAddress;

  if (nextFormat === "online" && !nextMeetingUrl) {
    throw new HttpError(
      400,
      "MISSING_MEETING_URL",
      "Tautan rapat virtual wajib diisi untuk acara daring.",
    );
  }

  if (
    (nextFormat === "offline" || nextFormat === "hybrid") &&
    !nextVenueName &&
    !nextVenueAddress
  ) {
    throw new HttpError(
      400,
      "MISSING_VENUE",
      "Nama tempat atau alamat fisik wajib diisi untuk acara tatap muka.",
    );
  }

  if (nextFormat === "hybrid" && !nextMeetingUrl) {
    throw new HttpError(
      400,
      "MISSING_MEETING_URL",
      "Tautan rapat virtual wajib diisi untuk acara hibrida.",
    );
  }

  const patch: Partial<typeof communityEvents.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (input.title !== undefined) patch.title = input.title;
  if (input.description !== undefined) patch.description = input.description;
  if (input.coverUrl !== undefined) patch.coverUrl = input.coverUrl;
  if (input.themePreset !== undefined) patch.themePreset = input.themePreset;
  if (input.eventType !== undefined) patch.eventType = input.eventType;
  if (input.visibility !== undefined) patch.visibility = input.visibility;
  if (input.categoryTag !== undefined) patch.categoryTag = input.categoryTag;
  if (input.hideAddressUntilApproved !== undefined)
    patch.hideAddressUntilApproved = input.hideAddressUntilApproved;
  if (input.bookId !== undefined) patch.bookId = input.bookId;
  if (input.featuredWork !== undefined) patch.featuredWork = input.featuredWork;
  if (input.format !== undefined) patch.format = input.format;
  if (input.timezone !== undefined) patch.timezone = input.timezone;

  if (nextFormat === "online") {
    patch.venueName = null;
    patch.venueAddress = null;
    patch.district = null;
    patch.city = null;
    patch.latitude = null;
    patch.longitude = null;
    patch.onlineMeetingUrl = nextMeetingUrl;
  } else if (nextFormat === "offline") {
    patch.onlineMeetingUrl = null;
    if (input.venueName !== undefined)
      patch.venueName = input.venueName || null;
    if (input.venueAddress !== undefined)
      patch.venueAddress = input.venueAddress || null;
    if (input.district !== undefined) patch.district = input.district || null;
    if (input.city !== undefined) patch.city = input.city || null;
    if (input.latitude !== undefined) patch.latitude = input.latitude;
    if (input.longitude !== undefined) patch.longitude = input.longitude;
  } else {
    if (input.venueName !== undefined)
      patch.venueName = input.venueName || null;
    if (input.venueAddress !== undefined)
      patch.venueAddress = input.venueAddress || null;
    if (input.district !== undefined) patch.district = input.district || null;
    if (input.city !== undefined) patch.city = input.city || null;
    if (input.latitude !== undefined) patch.latitude = input.latitude;
    if (input.longitude !== undefined) patch.longitude = input.longitude;
    if (input.onlineMeetingUrl !== undefined)
      patch.onlineMeetingUrl = input.onlineMeetingUrl || null;
  }

  if (input.startsAt !== undefined) patch.startsAt = nextStartsAt;
  if (input.endsAt !== undefined) patch.endsAt = nextEndsAt;
  if (input.capacity !== undefined) patch.capacity = input.capacity;
  if (input.coHosts !== undefined) patch.coHosts = input.coHosts;
  if (input.logisticsNotes !== undefined)
    patch.logisticsNotes = input.logisticsNotes || null;
  if (input.requiresApproval !== undefined)
    patch.requiresApproval = input.requiresApproval;
  if (input.allowWaitlist !== undefined)
    patch.allowWaitlist = input.allowWaitlist;
  if (input.registrationQuestions !== undefined)
    patch.registrationQuestions = input.registrationQuestions;

  const isActingAsStaffModerator =
    canManageEventsRole(userRole) &&
    !(await isDirectCalendarManager(event.calendarId, hostUserId));

  await db.transaction(async (tx) => {
    await tx
      .update(communityEvents)
      .set(patch)
      .where(eq(communityEvents.id, event.id));

    if (isActingAsStaffModerator) {
      await recordAdminAudit(
        {
          actorUserId: hostUserId,
          actorName: reqMeta?.actorName ?? null,
          actorEmail: reqMeta?.actorEmail ?? null,
          actorRole: userRole,
          action: "events.staff.update",
          targetType: "community_event",
          targetId: event.id,
          reason: `Staf memperbarui detail acara ${event.slug}`,
          metadata: {
            eventSlug: event.slug,
            updatedFields: Object.keys(patch).filter((k) => k !== "updatedAt"),
            beforeStatus: event.status,
            afterStatus: patch.status ?? event.status,
          },
          reqId: reqMeta?.reqId ?? null,
          ipAddress: reqMeta?.ipAddress ?? null,
        },
        tx,
      );
    }
  });

  return (await getEventBySlug(slug, hostUserId, userRole))!;
}

export async function deleteEvent(
  slug: string,
  hostUserId: string,
  userRole: string = "user",
  reqMeta?: {
    actorName?: string | null;
    actorEmail?: string | null;
    reqId?: string | null;
    ipAddress?: string | null;
  },
): Promise<{ success: boolean; message: string; softCanceled?: boolean }> {
  const [event] = await db
    .select({
      id: communityEvents.id,
      slug: communityEvents.slug,
      title: communityEvents.title,
      calendarId: communityEvents.calendarId,
      status: communityEvents.status,
    })
    .from(communityEvents)
    .where(eq(communityEvents.slug, slug))
    .limit(1);

  if (!event) {
    throw new HttpError(404, "EVENT_NOT_FOUND", "Acara tidak ditemukan.");
  }

  const canManage = await isCalendarManager(
    event.calendarId,
    hostUserId,
    userRole,
  );
  if (!canManage) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Hanya pengelola kalender yang dapat menghapus acara.",
    );
  }

  const isActingAsStaffModerator =
    canManageEventsRole(userRole) &&
    !(await isDirectCalendarManager(event.calendarId, hostUserId));

  const result = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ id: communityEvents.id, status: communityEvents.status })
      .from(communityEvents)
      .where(eq(communityEvents.id, event.id))
      .for("update")
      .limit(1);

    if (!locked) {
      throw new HttpError(404, "EVENT_NOT_FOUND", "Acara tidak ditemukan.");
    }

    const [reportRow] = await tx
      .select({ id: eventReports.id })
      .from(eventReports)
      .where(eq(eventReports.eventId, event.id))
      .limit(1);

    const [activeRsvp] = await tx
      .select({ id: eventRsvps.id })
      .from(eventRsvps)
      .where(
        and(
          eq(eventRsvps.eventId, event.id),
          inArray(eventRsvps.status, [
            "going",
            "pending_approval",
            "waitlisted",
          ]),
        ),
      )
      .limit(1);

    if (reportRow || activeRsvp) {
      await tx
        .update(communityEvents)
        .set({ status: "canceled", updatedAt: new Date() })
        .where(eq(communityEvents.id, event.id));

      if (isActingAsStaffModerator) {
        await recordAdminAudit(
          {
            actorUserId: hostUserId,
            actorName: reqMeta?.actorName ?? null,
            actorEmail: reqMeta?.actorEmail ?? null,
            actorRole: userRole,
            action: "events.staff.cancel",
            targetType: "community_event",
            targetId: event.id,
            reason: `Staf membatalkan acara ${event.slug} (mempertahankan riwayat laporan/peserta)`,
            metadata: {
              eventSlug: event.slug,
              eventTitle: event.title,
              hasReports: Boolean(reportRow),
              hasActiveRsvp: Boolean(activeRsvp),
              softCanceled: true,
            },
            reqId: reqMeta?.reqId ?? null,
            ipAddress: reqMeta?.ipAddress ?? null,
          },
          tx,
        );
      }

      return {
        success: true,
        softCanceled: true,
        message:
          "Acara dibatalkan dan diarsipkan agar riwayat peserta serta laporan tetap terjaga.",
      };
    }

    await tx.delete(communityEvents).where(eq(communityEvents.id, event.id));

    if (isActingAsStaffModerator) {
      await recordAdminAudit(
        {
          actorUserId: hostUserId,
          actorName: reqMeta?.actorName ?? null,
          actorEmail: reqMeta?.actorEmail ?? null,
          actorRole: userRole,
          action: "events.staff.delete",
          targetType: "community_event",
          targetId: event.id,
          reason: `Staf menghapus acara ${event.slug}`,
          metadata: {
            eventSlug: event.slug,
            eventTitle: event.title,
            softCanceled: false,
          },
          reqId: reqMeta?.reqId ?? null,
          ipAddress: reqMeta?.ipAddress ?? null,
        },
        tx,
      );
    }

    return {
      success: true,
      softCanceled: false,
      message: "Acara berhasil dihapus.",
    };
  });

  if (!result.softCanceled) {
    await getStorageService()
      .deleteObject(`og/events/${event.slug}.png`)
      .catch(() => {});
  }

  return result;
}

export async function joinCalendar(
  userId: string,
  slug: string,
): Promise<{ success: boolean; role: string }> {
  const [cal] = await db
    .select({
      id: communityCalendars.id,
      verificationStatus: communityCalendars.verificationStatus,
    })
    .from(communityCalendars)
    .where(eq(communityCalendars.slug, slug))
    .limit(1);

  if (!cal || cal.verificationStatus !== "verified") {
    throw new HttpError(
      404,
      "CALENDAR_NOT_FOUND",
      "Kalender komunitas tidak ditemukan.",
    );
  }

  const [existingMember] = await db
    .select({ role: communityCalendarMembers.role })
    .from(communityCalendarMembers)
    .where(
      and(
        eq(communityCalendarMembers.calendarId, cal.id),
        eq(communityCalendarMembers.userId, userId),
      ),
    )
    .limit(1);

  if (existingMember) {
    throw new HttpError(
      400,
      "ALREADY_A_MEMBER",
      "Anda sudah bergabung dengan komunitas ini.",
    );
  }

  try {
    await db.insert(communityCalendarMembers).values({
      calendarId: cal.id,
      userId,
      role: "member",
    });
  } catch (err) {
    const pgErr = err as { code?: string; cause?: { code?: string } };
    if (pgErr?.code === "23505" || pgErr?.cause?.code === "23505") {
      throw new HttpError(
        400,
        "ALREADY_A_MEMBER",
        "Anda sudah bergabung dengan komunitas ini.",
      );
    }
    throw err;
  }

  return { success: true, role: "member" };
}

export async function leaveCalendar(
  userId: string,
  slug: string,
): Promise<{ success: boolean; message: string }> {
  const [cal] = await db
    .select({ id: communityCalendars.id })
    .from(communityCalendars)
    .where(eq(communityCalendars.slug, slug))
    .limit(1);

  if (!cal) {
    throw new HttpError(
      404,
      "CALENDAR_NOT_FOUND",
      "Kalender komunitas tidak ditemukan.",
    );
  }

  const [existingMember] = await db
    .select({ role: communityCalendarMembers.role })
    .from(communityCalendarMembers)
    .where(
      and(
        eq(communityCalendarMembers.calendarId, cal.id),
        eq(communityCalendarMembers.userId, userId),
      ),
    )
    .limit(1);

  if (!existingMember) {
    throw new HttpError(
      400,
      "NOT_A_MEMBER",
      "Anda belum bergabung dengan komunitas ini.",
    );
  }

  if (existingMember.role === "owner") {
    throw new HttpError(
      400,
      "OWNER_CANNOT_LEAVE",
      "Pemilik komunitas tidak dapat keluar tanpa mentransfer kepemilikan.",
    );
  }

  await db
    .delete(communityCalendarMembers)
    .where(
      and(
        eq(communityCalendarMembers.calendarId, cal.id),
        eq(communityCalendarMembers.userId, userId),
      ),
    );

  return {
    success: true,
    message: "Berhasil keluar dari keanggotaan komunitas.",
  };
}

type CalendarTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function requireCalendarMemberContext(
  tx: CalendarTx,
  slug: string,
  actorUserId: string,
) {
  const [cal] = await tx
    .select({ id: communityCalendars.id })
    .from(communityCalendars)
    .where(eq(communityCalendars.slug, slug))
    .limit(1);

  if (!cal) {
    throw new HttpError(
      404,
      "CALENDAR_NOT_FOUND",
      "Kalender komunitas tidak ditemukan.",
    );
  }

  const members = await tx
    .select()
    .from(communityCalendarMembers)
    .where(eq(communityCalendarMembers.calendarId, cal.id))
    .for("update");

  const actor = members.find((m) => m.userId === actorUserId);
  if (!actor || (actor.role !== "owner" && actor.role !== "admin")) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Hanya pemilik atau pengurus komunitas yang dapat mengelola tim host.",
    );
  }

  return { cal, members, actor };
}

export async function addCalendarMember(
  actorUserId: string,
  slug: string,
  input: AddCalendarMemberOutput,
): Promise<CommunityCalendarMemberDto> {
  const normalizedIdentifier = input.identifier
    .trim()
    .replace(/^@/, "")
    .toLowerCase();

  if (!normalizedIdentifier) {
    throw new HttpError(
      404,
      "USER_NOT_FOUND",
      "Pengguna dengan email atau username tersebut tidak ditemukan.",
    );
  }

  return await db.transaction(async (tx) => {
    const { cal, members, actor } = await requireCalendarMemberContext(
      tx,
      slug,
      actorUserId,
    );

    if (input.role === "admin" && actor.role !== "owner") {
      throw new HttpError(
        403,
        "FORBIDDEN",
        "Hanya pemilik komunitas yang dapat menambahkan atau mengangkat Host Pengelola (Admin).",
      );
    }

    const [targetUser] = await tx
      .select({
        id: user.id,
        name: user.name,
        username: user.username,
        image: user.image,
      })
      .from(user)
      .where(
        or(
          eq(sql`lower(${user.email})`, normalizedIdentifier),
          eq(sql`lower(${user.username})`, normalizedIdentifier),
        ),
      )
      .limit(1);

    if (!targetUser) {
      throw new HttpError(
        404,
        "USER_NOT_FOUND",
        "Pengguna dengan email atau username tersebut tidak ditemukan.",
      );
    }

    const existing = members.find((m) => m.userId === targetUser.id);
    if (existing) {
      if (existing.role === "owner") {
        throw new HttpError(
          400,
          "CANNOT_MODIFY_OWNER",
          "Peran pemilik komunitas tidak dapat diubah melalui menu ini.",
        );
      }
      if (existing.role === input.role) {
        throw new HttpError(
          409,
          "MEMBER_ALREADY_EXISTS",
          "Pengguna tersebut sudah memiliki peran yang sama di komunitas ini.",
        );
      }
      if (existing.role === "admin" && actor.role !== "owner") {
        throw new HttpError(
          403,
          "FORBIDDEN",
          "Hanya pemilik komunitas yang dapat mengubah peran pengurus admin.",
        );
      }

      const [promoted] = await tx
        .update(communityCalendarMembers)
        .set({ role: input.role })
        .where(eq(communityCalendarMembers.id, existing.id))
        .returning();

      return {
        id: promoted.id,
        userId: promoted.userId,
        name: targetUser.name,
        username: targetUser.username,
        image: targetUser.image,
        role: promoted.role,
        createdAt: promoted.createdAt.toISOString(),
      };
    }

    const [inserted] = await tx
      .insert(communityCalendarMembers)
      .values({
        calendarId: cal.id,
        userId: targetUser.id,
        role: input.role,
      })
      .returning();

    return {
      id: inserted.id,
      userId: inserted.userId,
      name: targetUser.name,
      username: targetUser.username,
      image: targetUser.image,
      role: inserted.role,
      createdAt: inserted.createdAt.toISOString(),
    };
  });
}

export async function updateCalendarMemberRole(
  actorUserId: string,
  slug: string,
  memberId: string,
  input: UpdateCalendarMemberInput,
): Promise<CommunityCalendarMemberDto> {
  if (!UUID_REGEX.test(memberId)) {
    throw new HttpError(
      404,
      "MEMBER_NOT_FOUND",
      "Anggota komunitas tidak ditemukan.",
    );
  }

  return await db.transaction(async (tx) => {
    const { cal, members, actor } = await requireCalendarMemberContext(
      tx,
      slug,
      actorUserId,
    );

    const target = members.find((m) => m.id === memberId);
    if (!target) {
      throw new HttpError(
        404,
        "MEMBER_NOT_FOUND",
        "Anggota komunitas tidak ditemukan.",
      );
    }

    if (target.role === "owner") {
      const ownerCount = members.filter((m) => m.role === "owner").length;
      if (ownerCount <= 1) {
        throw new HttpError(
          400,
          "LAST_OWNER_REQUIRED",
          "Komunitas harus memiliki minimal satu pemilik (owner).",
        );
      }
    }

    if (
      (input.role === "admin" ||
        target.role === "admin" ||
        target.role === "owner") &&
      actor.role !== "owner"
    ) {
      throw new HttpError(
        403,
        "FORBIDDEN",
        "Hanya pemilik komunitas yang dapat mengelola peran Host Pengelola (Admin).",
      );
    }

    const [updated] = await tx
      .update(communityCalendarMembers)
      .set({ role: input.role })
      .where(
        and(
          eq(communityCalendarMembers.id, memberId),
          eq(communityCalendarMembers.calendarId, cal.id),
        ),
      )
      .returning();

    const [memberUser] = await tx
      .select({
        name: user.name,
        username: user.username,
        image: user.image,
      })
      .from(user)
      .where(eq(user.id, updated.userId))
      .limit(1);

    return {
      id: updated.id,
      userId: updated.userId,
      name: memberUser?.name ?? "Anggota Komunitas",
      username: memberUser?.username ?? null,
      image: memberUser?.image ?? null,
      role: updated.role,
      createdAt: updated.createdAt.toISOString(),
    };
  });
}

export async function removeCalendarMember(
  actorUserId: string,
  slug: string,
  memberId: string,
): Promise<{ removed: boolean }> {
  if (!UUID_REGEX.test(memberId)) {
    throw new HttpError(
      404,
      "MEMBER_NOT_FOUND",
      "Anggota komunitas tidak ditemukan.",
    );
  }

  return await db.transaction(async (tx) => {
    const { cal, members, actor } = await requireCalendarMemberContext(
      tx,
      slug,
      actorUserId,
    );

    const target = members.find((m) => m.id === memberId);
    if (!target) {
      throw new HttpError(
        404,
        "MEMBER_NOT_FOUND",
        "Anggota komunitas tidak ditemukan.",
      );
    }

    if (target.role === "owner") {
      const ownerCount = members.filter((m) => m.role === "owner").length;
      if (ownerCount <= 1) {
        throw new HttpError(
          400,
          "LAST_OWNER_REQUIRED",
          "Tidak dapat menghapus pemilik terakhir komunitas.",
        );
      }
    }

    if (
      (target.role === "admin" || target.role === "owner") &&
      actor.role !== "owner"
    ) {
      throw new HttpError(
        403,
        "FORBIDDEN",
        "Hanya pemilik komunitas yang dapat menghapus Host Pengelola (Admin).",
      );
    }

    await tx
      .delete(communityCalendarMembers)
      .where(
        and(
          eq(communityCalendarMembers.id, memberId),
          eq(communityCalendarMembers.calendarId, cal.id),
        ),
      );

    return { removed: true };
  });
}

export async function getCommunityWallet(
  userId: string,
  slug: string,
  userRole?: string,
): Promise<CommunityWalletDto> {
  const [cal] = await db
    .select({ id: communityCalendars.id, name: communityCalendars.name })
    .from(communityCalendars)
    .where(eq(communityCalendars.slug, slug))
    .limit(1);

  if (!cal) {
    throw new HttpError(
      404,
      "CALENDAR_NOT_FOUND",
      "Kalender komunitas tidak ditemukan.",
    );
  }

  const isSysAdmin = canManageEventsRole(userRole);
  const [membership] = await db
    .select({ role: communityCalendarMembers.role })
    .from(communityCalendarMembers)
    .where(
      and(
        eq(communityCalendarMembers.calendarId, cal.id),
        eq(communityCalendarMembers.userId, userId),
      ),
    )
    .limit(1);

  const isLeader =
    membership && (membership.role === "owner" || membership.role === "admin");

  if (!isSysAdmin && !isLeader) {
    throw new HttpError(
      403,
      "FORBIDDEN_CALENDAR_ADMIN",
      "Hanya pemilik atau admin komunitas yang dapat mengakses kas.",
    );
  }

  const [wallet] = await db
    .select()
    .from(walletAccounts)
    .where(
      and(
        eq(walletAccounts.ownerType, "community_calendar"),
        eq(walletAccounts.ownerId, cal.id),
      ),
    )
    .limit(1);

  if (!wallet) {
    return {
      calendarId: cal.id,
      calendarName: cal.name,
      balanceIdr: 0,
      totalAffiliateNakamaIdr: 0,
      totalAffiliateBookPurchasesIdr: 0,
      totalPaidEventTicketsIdr: 0,
      totalPayoutsWithdrawnIdr: 0,
      recentLedgers: [],
    };
  }

  const [aggRows, recentRows] = await Promise.all([
    db
      .select({
        totalAffiliateNakamaIdr: sql<number>`COALESCE(SUM(CASE WHEN ${walletLedgerEntries.entryType} = 'affiliate_commission' AND ${walletLedgerEntries.referenceType} = 'membership_order' AND ${walletLedgerEntries.amountIdr} > 0 THEN ${walletLedgerEntries.amountIdr} ELSE 0 END), 0)::int`,
        totalAffiliateBookPurchasesIdr: sql<number>`COALESCE(SUM(CASE WHEN ${walletLedgerEntries.entryType} = 'affiliate_commission' AND ${walletLedgerEntries.referenceType} = 'book_purchase' AND ${walletLedgerEntries.amountIdr} > 0 THEN ${walletLedgerEntries.amountIdr} ELSE 0 END), 0)::int`,
        totalPaidEventTicketsIdr: sql<number>`COALESCE(SUM(CASE WHEN ${walletLedgerEntries.referenceType} = 'event_order' AND ${walletLedgerEntries.amountIdr} > 0 THEN ${walletLedgerEntries.amountIdr} ELSE 0 END), 0)::int`,
        totalPayoutsWithdrawnIdr: sql<number>`COALESCE(SUM(CASE WHEN ${walletLedgerEntries.entryType} = 'payout_settled' THEN ABS(${walletLedgerEntries.amountIdr}) ELSE 0 END), 0)::int`,
      })
      .from(walletLedgerEntries)
      .where(eq(walletLedgerEntries.walletAccountId, wallet.id)),
    db
      .select()
      .from(walletLedgerEntries)
      .where(eq(walletLedgerEntries.walletAccountId, wallet.id))
      .orderBy(
        desc(walletLedgerEntries.createdAt),
        desc(walletLedgerEntries.id),
      )
      .limit(20),
  ]);

  const agg = aggRows[0];
  const recentLedgers: CommunityWalletLedgerDto[] = recentRows.map((entry) => {
    const mappedType: CommunityWalletLedgerDto["entryType"] =
      entry.entryType === "payout_settled" || entry.entryType === "payout_hold"
        ? "payout_withdrawal"
        : entry.referenceType === "membership_order"
          ? "affiliate_nakama"
          : entry.referenceType === "event_order"
            ? "paid_event_ticket"
            : "affiliate_book_purchase";
    return {
      id: entry.id,
      calendarId: cal.id,
      entryType: mappedType,
      amountIdr: entry.amountIdr,
      sourceOrderId:
        entry.referenceType === "membership_order" ? entry.referenceId : null,
      sourceEventId:
        entry.referenceType === "event_order" ? entry.referenceId : null,
      sourceBookPurchaseId:
        entry.referenceType === "book_purchase" ? entry.referenceId : null,
      description: entry.note ?? entry.entryType,
      createdAt: entry.createdAt.toISOString(),
    };
  });

  return {
    calendarId: cal.id,
    calendarName: cal.name,
    balanceIdr:
      wallet.pendingEscrowIdr +
      wallet.availableBalanceIdr +
      wallet.heldForPayoutIdr,
    totalAffiliateNakamaIdr: agg?.totalAffiliateNakamaIdr ?? 0,
    totalAffiliateBookPurchasesIdr: agg?.totalAffiliateBookPurchasesIdr ?? 0,
    totalPaidEventTicketsIdr: agg?.totalPaidEventTicketsIdr ?? 0,
    totalPayoutsWithdrawnIdr: agg?.totalPayoutsWithdrawnIdr ?? 0,
    recentLedgers,
  };
}

/**
 * Searches users, verified authors, literacy communities, and verified publishers
 * by username/slug or profile display name for event co-host assignment.
 */
export async function searchEventCollaborators(
  rawQuery: string,
  limitPerKind = 5,
): Promise<EventCollaboratorSuggestionDto[]> {
  const cleanQ = rawQuery.replace(/^@+/, "").trim();
  if (!cleanQ) return [];
  const pattern = `%${cleanQ}%`;

  const [userRows, commRows, pubRows] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        username: user.username,
        image: user.image,
        locationCity: user.locationCity,
        authorStatus: user.authorStatus,
      })
      .from(user)
      .where(
        and(
          sql`(${user.role} is null or (${sql.join(
            INTERNAL_STAFF_ROLES.map(
              (staffRole) =>
                sql`(',' || replace(${user.role}, ' ', '') || ',') not like ${`%,${staffRole},%`}`,
            ),
            sql` and `,
          )}))`,
          or(ilike(user.name, pattern), ilike(user.username, pattern)),
        ),
      )
      .orderBy(desc(user.createdAt))
      .limit(limitPerKind * 2),
    db
      .select({
        id: communityCalendars.id,
        name: communityCalendars.name,
        slug: communityCalendars.slug,
        avatarUrl: communityCalendars.avatarUrl,
        city: communityCalendars.city,
        verificationStatus: communityCalendars.verificationStatus,
      })
      .from(communityCalendars)
      .where(
        and(
          ne(communityCalendars.verificationStatus, "rejected"),
          or(
            ilike(communityCalendars.name, pattern),
            ilike(communityCalendars.slug, pattern),
          ),
        ),
      )
      .limit(limitPerKind),
    db
      .select({
        id: publishers.id,
        name: publishers.name,
        slug: publishers.slug,
        logoUrl: publishers.logoUrl,
        city: publishers.city,
      })
      .from(publishers)
      .where(
        and(
          eq(publishers.verificationStatus, "verified"),
          or(ilike(publishers.name, pattern), ilike(publishers.slug, pattern)),
        ),
      )
      .limit(limitPerKind),
  ]);

  const lowerQ = cleanQ.toLowerCase();
  const suggestions: EventCollaboratorSuggestionDto[] = [];

  for (const u of userRows) {
    const isVerifiedAuthor = u.authorStatus === "verified";
    suggestions.push({
      key: `${isVerifiedAuthor ? "author" : "user"}:${u.id}`,
      kind: isVerifiedAuthor ? "author" : "user",
      userId: u.id,
      name: u.name,
      handle: u.username ?? null,
      subtitle: isVerifiedAuthor
        ? u.locationCity
          ? `Penulis · ${u.locationCity}`
          : "Penulis"
        : u.locationCity
          ? `Pengguna · ${u.locationCity}`
          : "Pengguna",
      avatarUrl: u.image ?? null,
    });
  }

  for (const c of commRows) {
    suggestions.push({
      key: `community:${c.id}`,
      kind: "community",
      name: c.name,
      handle: c.slug,
      subtitle: c.city ? `Komunitas · ${c.city}` : "Komunitas",
      avatarUrl: c.avatarUrl ?? null,
    });
  }

  for (const p of pubRows) {
    suggestions.push({
      key: `publisher:${p.id}`,
      kind: "publisher",
      name: p.name,
      handle: p.slug,
      subtitle: p.city ? `Penerbit · ${p.city}` : "Penerbit",
      avatarUrl: p.logoUrl ?? null,
    });
  }

  const scoreItem = (item: EventCollaboratorSuggestionDto): number => {
    const nameLower = item.name.toLowerCase();
    const handleLower = (item.handle ?? "").toLowerCase();
    if (handleLower === lowerQ || nameLower === lowerQ) return 0;
    if (handleLower.startsWith(lowerQ) || nameLower.startsWith(lowerQ))
      return 1;
    return 2;
  };

  return suggestions.sort((a, b) => scoreItem(a) - scoreItem(b)).slice(0, 16);
}
