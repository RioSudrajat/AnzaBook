import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import type {
  AdminEventReportRowDto,
  AdminEventsListResponse,
  AdminPaginatedResponse,
} from "@starter/shared/types";
import type {
  AdminEventReportsQuery,
  AdminEventsQuery,
  AdminModerateEventInput,
  AdminResolveEventReportInput,
} from "@starter/shared/validators/admin";
import { db } from "../db";
import {
  books,
  communityCalendars,
  communityEvents,
  eventReports,
  eventRsvps,
  user,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import { escapeLikePattern } from "../lib/sql-utils";
import { recordAdminAudit } from "./admin-audit.service";
import type { AdminActorContext } from "./admin-economics.service";

export async function listAdminEvents(
  query: AdminEventsQuery,
): Promise<AdminEventsListResponse> {
  const conditions = [];
  if (query.status && query.status !== "all") {
    conditions.push(eq(communityEvents.status, query.status));
  }
  if (query.format && query.format !== "all") {
    conditions.push(eq(communityEvents.format, query.format));
  }
  if (query.search?.trim()) {
    const pattern = `%${escapeLikePattern(query.search.trim())}%`;
    conditions.push(
      or(
        ilike(communityEvents.title, pattern),
        ilike(communityCalendars.name, pattern),
        ilike(communityEvents.city, pattern),
        ilike(books.title, pattern),
      )!,
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRows, rows, summaryRows, openReportRows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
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
        calendarName: communityCalendars.name,
        calendarSlug: communityCalendars.slug,
        calendarAvatarUrl: communityCalendars.avatarUrl,
        calendarVerificationStatus: communityCalendars.verificationStatus,
        bookTitle: books.title,
        bookSlug: books.slug,
        bookCoverUrl: books.coverUrl,
      })
      .from(communityEvents)
      .innerJoin(
        communityCalendars,
        eq(communityEvents.calendarId, communityCalendars.id),
      )
      .leftJoin(books, eq(communityEvents.bookId, books.id))
      .where(whereClause)
      .orderBy(desc(communityEvents.startsAt), desc(communityEvents.id))
      .limit(query.limit)
      .offset(query.offset),
    db
      .select({
        totalEvents: sql<number>`count(*)::int`,
        pendingReviewCount: sql<number>`count(*) filter (where ${communityEvents.status} = 'pending_review')::int`,
        publishedCount: sql<number>`count(*) filter (where ${communityEvents.status} = 'published')::int`,
        canceledCount: sql<number>`count(*) filter (where ${communityEvents.status} = 'canceled')::int`,
      })
      .from(communityEvents),
    db
      .select({
        openReportsCount: sql<number>`count(*)::int`,
      })
      .from(eventReports)
      .where(eq(eventReports.status, "open")),
  ]);

  const eventIds = rows.map((r) => r.event.id);
  const rsvpStatsByEvent = new Map<
    string,
    { rsvpCount: number; checkinCount: number }
  >();
  const openReportsByEvent = new Map<string, number>();

  if (eventIds.length > 0) {
    const [rsvpAgg, reportAgg] = await Promise.all([
      db
        .select({
          eventId: eventRsvps.eventId,
          rsvpCount: sql<number>`count(*) filter (where ${eventRsvps.status} = 'going')::int`,
          checkinCount: sql<number>`count(*) filter (where ${eventRsvps.checkedInAt} is not null)::int`,
        })
        .from(eventRsvps)
        .where(inArray(eventRsvps.eventId, eventIds))
        .groupBy(eventRsvps.eventId),
      db
        .select({
          eventId: eventReports.eventId,
          openReportsCount: sql<number>`count(*)::int`,
        })
        .from(eventReports)
        .where(
          and(
            inArray(eventReports.eventId, eventIds),
            eq(eventReports.status, "open"),
          ),
        )
        .groupBy(eventReports.eventId),
    ]);

    for (const row of rsvpAgg) {
      rsvpStatsByEvent.set(row.eventId, {
        rsvpCount: Number(row.rsvpCount ?? 0),
        checkinCount: Number(row.checkinCount ?? 0),
      });
    }
    for (const row of reportAgg) {
      openReportsByEvent.set(row.eventId, Number(row.openReportsCount ?? 0));
    }
  }

  const total = countRows[0]?.count ?? 0;
  const summaryRow = summaryRows[0];

  return {
    data: rows.map(
      ({
        event,
        calendarName,
        calendarSlug,
        calendarAvatarUrl,
        calendarVerificationStatus,
        bookTitle,
        bookSlug,
        bookCoverUrl,
      }) => {
        const stats = rsvpStatsByEvent.get(event.id);
        return {
          id: event.id,
          slug: event.slug,
          title: event.title,
          calendarId: event.calendarId,
          calendarName,
          calendarSlug,
          calendarAvatarUrl: calendarAvatarUrl ?? null,
          calendarVerificationStatus,
          bookId: event.bookId ?? null,
          bookTitle: bookTitle ?? null,
          bookSlug: bookSlug ?? null,
          bookCoverUrl: bookCoverUrl ?? null,
          visibility: event.visibility,
          status: event.status,
          format: event.format,
          locationCity: event.city ?? null,
          startAt: event.startsAt.toISOString(),
          rsvpCount: stats?.rsvpCount ?? 0,
          checkinCount: stats?.checkinCount ?? 0,
          openReportsCount: openReportsByEvent.get(event.id) ?? 0,
          createdAt: event.createdAt.toISOString(),
        };
      },
    ),
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + rows.length < total,
    },
    summary: {
      totalEvents: Number(summaryRow?.totalEvents ?? 0),
      pendingReviewCount: Number(summaryRow?.pendingReviewCount ?? 0),
      publishedCount: Number(summaryRow?.publishedCount ?? 0),
      canceledCount: Number(summaryRow?.canceledCount ?? 0),
      openReportsCount: Number(openReportRows[0]?.openReportsCount ?? 0),
    },
  };
}

export async function moderateAdminEvent(
  actor: AdminActorContext,
  eventId: string,
  input: AdminModerateEventInput,
): Promise<{ id: string; status: string }> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        id: communityEvents.id,
        title: communityEvents.title,
        status: communityEvents.status,
      })
      .from(communityEvents)
      .where(eq(communityEvents.id, eventId))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new HttpError(404, "EVENT_NOT_FOUND", "Acara tidak ditemukan.");
    }

    if (existing.status === "completed") {
      throw new HttpError(
        409,
        "EVENT_COMPLETED",
        "Acara yang sudah selesai tidak dapat diubah status tayangnya.",
      );
    }

    if (existing.status === input.status) {
      throw new HttpError(
        409,
        "EVENT_ALREADY_IN_STATUS",
        input.status === "published"
          ? "Acara ini sudah berstatus tayang."
          : "Acara ini sudah dibatalkan.",
      );
    }

    await tx
      .update(communityEvents)
      .set({ status: input.status, updatedAt: new Date() })
      .where(eq(communityEvents.id, eventId));

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action:
          input.status === "published"
            ? "events.moderate.publish"
            : "events.moderate.cancel",
        targetType: "community_event",
        targetId: eventId,
        reason: input.reason,
        metadata: {
          title: existing.title,
          previousStatus: existing.status,
          nextStatus: input.status,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return { id: eventId, status: input.status };
  });
}

export async function listAdminEventReports(
  query: AdminEventReportsQuery,
): Promise<AdminPaginatedResponse<AdminEventReportRowDto>> {
  const conditions = [];
  if (query.status !== "all") {
    conditions.push(eq(eventReports.status, query.status));
  }
  if (query.search?.trim()) {
    const pattern = `%${escapeLikePattern(query.search.trim())}%`;
    conditions.push(
      or(
        ilike(communityEvents.title, pattern),
        ilike(communityCalendars.name, pattern),
        ilike(eventReports.reason, pattern),
        ilike(user.name, pattern),
        ilike(user.username, pattern),
      )!,
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(eventReports)
      .innerJoin(communityEvents, eq(eventReports.eventId, communityEvents.id))
      .innerJoin(
        communityCalendars,
        eq(communityEvents.calendarId, communityCalendars.id),
      )
      .innerJoin(user, eq(eventReports.reporterUserId, user.id))
      .where(whereClause),
    db
      .select({
        report: eventReports,
        eventTitle: communityEvents.title,
        eventSlug: communityEvents.slug,
        eventStatus: communityEvents.status,
        calendarId: communityCalendars.id,
        calendarName: communityCalendars.name,
        reporterName: user.name,
        reporterUsername: user.username,
        reporterEmail: user.email,
        reporterAvatarUrl: user.image,
      })
      .from(eventReports)
      .innerJoin(communityEvents, eq(eventReports.eventId, communityEvents.id))
      .innerJoin(
        communityCalendars,
        eq(communityEvents.calendarId, communityCalendars.id),
      )
      .innerJoin(user, eq(eventReports.reporterUserId, user.id))
      .where(whereClause)
      .orderBy(desc(eventReports.createdAt), desc(eventReports.id))
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const resolverIds = Array.from(
    new Set(
      rows
        .map((r) => r.report.resolvedByUserId)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const resolverNameMap = new Map<string, string>();
  if (resolverIds.length > 0) {
    const resolvers = await db
      .select({ id: user.id, name: user.name })
      .from(user)
      .where(inArray(user.id, resolverIds));
    for (const r of resolvers) {
      resolverNameMap.set(r.id, r.name);
    }
  }

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(
      ({
        report,
        eventTitle,
        eventSlug,
        eventStatus,
        calendarId,
        calendarName,
        reporterName,
        reporterUsername,
        reporterEmail,
        reporterAvatarUrl,
      }) => ({
        id: report.id,
        eventId: report.eventId,
        eventTitle,
        eventSlug,
        eventStatus,
        calendarId,
        calendarName,
        reporterUserId: report.reporterUserId,
        reporterName,
        reporterUsername: reporterUsername ?? null,
        reporterEmail,
        reporterAvatarUrl: reporterAvatarUrl ?? null,
        reason: report.reason,
        status: report.status,
        resolutionNote: report.resolutionNote ?? null,
        resolvedByName: report.resolvedByUserId
          ? (resolverNameMap.get(report.resolvedByUserId) ?? null)
          : null,
        resolvedAt: report.resolvedAt ? report.resolvedAt.toISOString() : null,
        createdAt: report.createdAt.toISOString(),
      }),
    ),
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + rows.length < total,
    },
  };
}

export async function resolveAdminEventReport(
  actor: AdminActorContext,
  reportId: string,
  input: AdminResolveEventReportInput,
): Promise<{ id: string; status: string; eventCanceled: boolean }> {
  return db.transaction(async (tx) => {
    const [report] = await tx
      .select()
      .from(eventReports)
      .where(eq(eventReports.id, reportId))
      .for("update")
      .limit(1);

    if (!report) {
      throw new HttpError(
        404,
        "EVENT_REPORT_NOT_FOUND",
        "Laporan acara tidak ditemukan.",
      );
    }

    if (report.status !== "open") {
      throw new HttpError(
        409,
        "REPORT_ALREADY_RESOLVED",
        "Laporan acara ini sudah diselesaikan sebelumnya.",
      );
    }

    const now = new Date();
    await tx
      .update(eventReports)
      .set({
        status: input.status,
        resolvedByUserId: actor.id,
        resolutionNote: input.resolutionNote,
        resolvedAt: now,
      })
      .where(eq(eventReports.id, reportId));

    let eventCanceled = false;
    if (input.status === "resolved" && input.cancelEvent) {
      const [lockedEvent] = await tx
        .select({ id: communityEvents.id, status: communityEvents.status })
        .from(communityEvents)
        .where(eq(communityEvents.id, report.eventId))
        .for("update")
        .limit(1);

      if (
        lockedEvent &&
        lockedEvent.status !== "canceled" &&
        lockedEvent.status !== "completed"
      ) {
        await tx
          .update(communityEvents)
          .set({ status: "canceled", updatedAt: now })
          .where(eq(communityEvents.id, report.eventId));
        eventCanceled = true;
      }
    }

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action:
          input.status === "resolved"
            ? "events.report.resolve"
            : "events.report.dismiss",
        targetType: "event_report",
        targetId: reportId,
        reason: input.resolutionNote,
        metadata: {
          eventId: report.eventId,
          eventCanceled,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return { id: reportId, status: input.status, eventCanceled };
  });
}
