import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import type {
  AdminEventReportRowDto,
  AdminEventRowDto,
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
  communityCalendars,
  communityEvents,
  eventReports,
  eventRsvps,
  user,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import { recordAdminAudit } from "./admin-audit.service";
import type { AdminActorContext } from "./admin-economics.service";

export async function listAdminEvents(
  query: AdminEventsQuery,
): Promise<AdminPaginatedResponse<AdminEventRowDto>> {
  const conditions = [];
  if (query.status && query.status !== "all") {
    conditions.push(eq(communityEvents.status, query.status as never));
  }
  if (query.search?.trim()) {
    const pattern = `%${query.search.trim()}%`;
    conditions.push(
      or(
        ilike(communityEvents.title, pattern),
        ilike(communityCalendars.name, pattern),
        ilike(communityEvents.city, pattern),
      ),
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(communityEvents)
      .innerJoin(
        communityCalendars,
        eq(communityEvents.calendarId, communityCalendars.id),
      )
      .where(whereClause),
    db
      .select({
        event: communityEvents,
        calendarName: communityCalendars.name,
        calendarSlug: communityCalendars.slug,
        rsvpCount: sql<number>`(SELECT count(*)::int FROM ${eventRsvps} WHERE ${eventRsvps.eventId} = ${communityEvents.id} AND ${eventRsvps.status} = 'going')`,
        checkinCount: sql<number>`(SELECT count(*)::int FROM ${eventRsvps} WHERE ${eventRsvps.eventId} = ${communityEvents.id} AND ${eventRsvps.checkedInAt} IS NOT NULL)`,
        openReportsCount: sql<number>`(SELECT count(*)::int FROM ${eventReports} WHERE ${eventReports.eventId} = ${communityEvents.id} AND ${eventReports.status} = 'open')`,
      })
      .from(communityEvents)
      .innerJoin(
        communityCalendars,
        eq(communityEvents.calendarId, communityCalendars.id),
      )
      .where(whereClause)
      .orderBy(desc(communityEvents.startsAt))
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(
      ({
        event,
        calendarName,
        calendarSlug,
        rsvpCount,
        checkinCount,
        openReportsCount,
      }) => ({
        id: event.id,
        slug: event.slug,
        title: event.title,
        calendarId: event.calendarId,
        calendarName,
        calendarSlug,
        status: event.status,
        format: event.format,
        locationCity: event.city ?? null,
        startAt: event.startsAt.toISOString(),
        rsvpCount: Number(rsvpCount ?? 0),
        checkinCount: Number(checkinCount ?? 0),
        openReportsCount: Number(openReportsCount ?? 0),
        createdAt: event.createdAt.toISOString(),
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

export async function moderateAdminEvent(
  actor: AdminActorContext,
  eventId: string,
  input: AdminModerateEventInput,
): Promise<{ id: string; status: string }> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: communityEvents.id, status: communityEvents.status })
      .from(communityEvents)
      .where(eq(communityEvents.id, eventId))
      .limit(1);

    if (!existing) {
      throw new HttpError(404, "EVENT_NOT_FOUND", "Acara tidak ditemukan.");
    }

    await tx
      .update(communityEvents)
      .set({ status: input.status })
      .where(eq(communityEvents.id, eventId));

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorRole: actor.role,
        action:
          input.status === "published"
            ? "events.moderate.publish"
            : "events.moderate.cancel",
        targetType: "community_event",
        targetId: eventId,
        reason: input.reason,
        metadata: {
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
  const whereClause =
    query.status !== "all" ? eq(eventReports.status, query.status) : undefined;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(eventReports)
      .where(whereClause),
    db
      .select({
        report: eventReports,
        eventTitle: communityEvents.title,
        eventSlug: communityEvents.slug,
        eventStatus: communityEvents.status,
        reporterName: user.name,
        reporterEmail: user.email,
      })
      .from(eventReports)
      .innerJoin(communityEvents, eq(eventReports.eventId, communityEvents.id))
      .innerJoin(user, eq(eventReports.reporterUserId, user.id))
      .where(whereClause)
      .orderBy(desc(eventReports.createdAt))
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(
      ({
        report,
        eventTitle,
        eventSlug,
        eventStatus,
        reporterName,
        reporterEmail,
      }) => ({
        id: report.id,
        eventId: report.eventId,
        eventTitle,
        eventSlug,
        eventStatus,
        reporterUserId: report.reporterUserId,
        reporterName,
        reporterEmail,
        reason: report.reason,
        status: report.status,
        resolutionNote: report.resolutionNote ?? null,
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
      .limit(1);

    if (!report) {
      throw new HttpError(
        404,
        "EVENT_REPORT_NOT_FOUND",
        "Laporan acara tidak ditemukan.",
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
      await tx
        .update(communityEvents)
        .set({ status: "canceled" })
        .where(eq(communityEvents.id, report.eventId));
      eventCanceled = true;
    }

    await recordAdminAudit(
      {
        actorUserId: actor.id,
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
