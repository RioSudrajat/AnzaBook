import { randomBytes } from "node:crypto";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { findCountryByCode } from "@starter/shared/geo/countries";
import type {
  AdminPaginatedResponse,
  AdminSpotModerationItemDto,
  AdminSpotReviewModerationRowDto,
  AdminSpotsListResponse,
  ReadingSpotReportDto,
  SpotCategory,
} from "@starter/shared/types";
import type {
  AdminCreateSpot,
  AdminDeleteSpotReview,
  AdminResolveSpotReportInput,
  AdminSpotReviewsQuery,
  ListAdminSpotsQuery,
  ModerateSpotInput,
} from "@starter/shared/validators/spots";
import { db } from "../db";
import {
  readingSpotReports,
  readingSpotReviews,
  readingSpots,
  user,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import { escapeLikePattern } from "../lib/sql-utils";
import { recordAdminAudit } from "./admin-audit.service";
import type { AdminActorContext } from "./admin-economics.service";
import { toSpotSummary } from "./spots.service";

const SPOT_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function slugifySpotName(name: string, city: string): string {
  const base = `${name} ${city}`
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  const suffix = randomBytes(3).toString("hex");
  return `${base || "sudut-baca"}-${suffix}`;
}

export async function listAdminSpots(
  query: ListAdminSpotsQuery,
): Promise<AdminSpotsListResponse> {
  const conditions = [];

  if (query.status) {
    conditions.push(eq(readingSpots.status, query.status));
  }

  if (query.countryCode) {
    conditions.push(eq(readingSpots.countryCode, query.countryCode));
  }

  if (query.city) {
    conditions.push(
      ilike(readingSpots.city, `%${escapeLikePattern(query.city)}%`),
    );
  }

  if (query.category) {
    conditions.push(eq(readingSpots.category, query.category));
  }

  if (query.hasOpenReports === true) {
    conditions.push(
      sql`exists (
        select 1 from ${readingSpotReports}
        where ${readingSpotReports.spotId} = ${readingSpots.id}
          and ${readingSpotReports.status} = 'open'
      )`,
    );
  } else if (query.hasOpenReports === false) {
    conditions.push(
      sql`not exists (
        select 1 from ${readingSpotReports}
        where ${readingSpotReports.spotId} = ${readingSpots.id}
          and ${readingSpotReports.status} = 'open'
      )`,
    );
  }

  if (query.q) {
    const pattern = `%${escapeLikePattern(query.q)}%`;
    conditions.push(
      or(
        ilike(readingSpots.name, pattern),
        ilike(readingSpots.city, pattern),
        ilike(readingSpots.address, pattern),
        ilike(readingSpots.district, pattern),
        ilike(readingSpots.country, pattern),
      )!,
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [
    countRows,
    rows,
    statusSummaryRows,
    openReportsRows,
    categoryRows,
    countryRows,
  ] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(readingSpots)
      .where(whereClause),
    db
      .select({
        spot: readingSpots,
        submitterName: user.name,
        submitterEmail: user.email,
        submitterAvatarUrl: user.image,
      })
      .from(readingSpots)
      .leftJoin(user, eq(readingSpots.submittedByUserId, user.id))
      .where(whereClause)
      .orderBy(desc(readingSpots.createdAt), desc(readingSpots.id))
      .limit(query.limit)
      .offset(query.offset),
    db
      .select({
        pendingCount: sql<number>`count(*) filter (where ${readingSpots.status} = 'pending_review')::int`,
        publishedCount: sql<number>`count(*) filter (where ${readingSpots.status} = 'published')::int`,
        rejectedCount: sql<number>`count(*) filter (where ${readingSpots.status} = 'rejected')::int`,
        closedCount: sql<number>`count(*) filter (where ${readingSpots.status} = 'closed')::int`,
      })
      .from(readingSpots),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(readingSpotReports)
      .where(eq(readingSpotReports.status, "open")),
    db
      .select({
        category: readingSpots.category,
        count: sql<number>`count(*)::int`,
      })
      .from(readingSpots)
      .where(eq(readingSpots.status, "published"))
      .groupBy(readingSpots.category)
      .orderBy(sql`count(*) desc`),
    db
      .select({
        countryCode: readingSpots.countryCode,
        count: sql<number>`count(*)::int`,
      })
      .from(readingSpots)
      .where(eq(readingSpots.status, "published"))
      .groupBy(readingSpots.countryCode)
      .orderBy(sql`count(*) desc`)
      .limit(10),
  ]);

  const total = countRows[0]?.count ?? 0;
  const statusSummary = statusSummaryRows[0];

  const openCountBySpot = new Map<string, number>();
  const recentReportsBySpot = new Map<string, ReadingSpotReportDto[]>();
  const reviewsCountBySpot = new Map<string, number>();

  if (rows.length > 0) {
    const spotIds = rows.map((r) => r.spot.id);
    const [reportRows, reviewAggRows] = await Promise.all([
      db
        .select({
          report: readingSpotReports,
          reporterName: user.name,
        })
        .from(readingSpotReports)
        .leftJoin(user, eq(readingSpotReports.reporterUserId, user.id))
        .where(inArray(readingSpotReports.spotId, spotIds))
        .orderBy(
          desc(readingSpotReports.createdAt),
          desc(readingSpotReports.id),
        ),
      db
        .select({
          spotId: readingSpotReviews.spotId,
          count: sql<number>`count(*)::int`,
        })
        .from(readingSpotReviews)
        .where(inArray(readingSpotReviews.spotId, spotIds))
        .groupBy(readingSpotReviews.spotId),
    ]);

    const resolverIds = Array.from(
      new Set(
        reportRows
          .map((r) => r.report.resolvedByUserId)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const resolverMap = new Map<string, string>();
    if (resolverIds.length > 0) {
      const resolvers = await db
        .select({ id: user.id, name: user.name })
        .from(user)
        .where(inArray(user.id, resolverIds));
      for (const r of resolvers) resolverMap.set(r.id, r.name);
    }

    for (const row of reviewAggRows) {
      reviewsCountBySpot.set(row.spotId, Number(row.count ?? 0));
    }

    for (const row of reportRows) {
      const sid = row.report.spotId;
      if (row.report.status === "open") {
        openCountBySpot.set(sid, (openCountBySpot.get(sid) ?? 0) + 1);
      }
      const list = recentReportsBySpot.get(sid) ?? [];
      if (list.length < 15) {
        list.push({
          id: row.report.id,
          spotId: row.report.spotId,
          reviewId: row.report.reviewId,
          reporterUserId: row.report.reporterUserId,
          reporterName: row.reporterName ?? null,
          reasonType: row.report.reasonType,
          details: row.report.details,
          status: row.report.status,
          resolvedByUserId: row.report.resolvedByUserId ?? null,
          resolvedByName: row.report.resolvedByUserId
            ? (resolverMap.get(row.report.resolvedByUserId) ?? null)
            : null,
          resolutionNote: row.report.resolutionNote ?? null,
          resolvedAt: row.report.resolvedAt
            ? row.report.resolvedAt.toISOString()
            : null,
          createdAt: row.report.createdAt.toISOString(),
        });
        recentReportsBySpot.set(sid, list);
      }
    }
  }

  return {
    data: rows.map(
      ({ spot, submitterName, submitterEmail, submitterAvatarUrl }) => ({
        ...toSpotSummary(spot),
        status: spot.status,
        source: spot.source,
        rejectionReason: spot.rejectionReason,
        submittedByUserId: spot.submittedByUserId,
        submitterName: submitterName ?? null,
        submitterEmail: submitterEmail ?? null,
        submitterAvatarUrl: submitterAvatarUrl ?? null,
        reviewsCount: reviewsCountBySpot.get(spot.id) ?? spot.ratingCount,
        openReportsCount: openCountBySpot.get(spot.id) ?? 0,
        recentReports: recentReportsBySpot.get(spot.id) ?? [],
        createdAt: spot.createdAt.toISOString(),
        updatedAt: spot.updatedAt.toISOString(),
      }),
    ),
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + rows.length < total,
    },
    summary: {
      pendingCount: Number(statusSummary?.pendingCount ?? 0),
      openReportsCount: Number(openReportsRows[0]?.count ?? 0),
      publishedCount: Number(statusSummary?.publishedCount ?? 0),
      rejectedCount: Number(statusSummary?.rejectedCount ?? 0),
      closedCount: Number(statusSummary?.closedCount ?? 0),
      categoryBreakdown: categoryRows.map((r) => ({
        category: r.category as SpotCategory,
        count: Number(r.count ?? 0),
      })),
      countryBreakdown: countryRows.map((r) => ({
        countryCode: r.countryCode,
        count: Number(r.count ?? 0),
      })),
    },
  };
}

export async function createAdminCuratedSpot(
  actor: AdminActorContext,
  input: AdminCreateSpot,
): Promise<AdminSpotModerationItemDto> {
  const countryMeta = findCountryByCode(input.countryCode);
  const resolvedCountryCode = countryMeta?.code ?? input.countryCode;
  const resolvedCountry = countryMeta?.nameId ?? input.country;
  const slug = slugifySpotName(input.name, input.city);

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(readingSpots)
      .values({
        slug,
        name: input.name,
        category: input.category,
        description: input.description ?? null,
        address: input.address,
        district: input.district ?? null,
        city: input.city,
        province: input.province,
        countryCode: resolvedCountryCode,
        country: resolvedCountry,
        latitude: input.latitude,
        longitude: input.longitude,
        googleMapsUrl:
          input.googleMapsUrl && input.googleMapsUrl.trim() !== ""
            ? input.googleMapsUrl.trim()
            : null,
        googlePlaceId: input.googlePlaceId ?? null,
        instagramHandle: input.instagramHandle ?? null,
        websiteUrl:
          input.websiteUrl && input.websiteUrl.trim() !== ""
            ? input.websiteUrl.trim()
            : null,
        openingHoursText: input.openingHoursText ?? null,
        priceRange: input.priceRange,
        noiseLevel: input.noiseLevel,
        facilities: input.facilities ?? {},
        coverUrl:
          input.coverUrl && input.coverUrl.trim() !== ""
            ? input.coverUrl.trim()
            : null,
        source: "curated",
        submittedByUserId: actor.id,
        status: "published",
        verifiedBadge: input.verifiedBadge ?? "curated",
      })
      .returning();

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "spots.create",
        targetType: "reading_spot",
        targetId: created!.id,
        reason: input.reason ?? "Penambahan sudut baca resmi oleh kurator",
        metadata: {
          slug: created!.slug,
          name: created!.name,
          city: created!.city,
          countryCode: created!.countryCode,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return {
      ...toSpotSummary(created!),
      status: created!.status,
      source: created!.source,
      rejectionReason: created!.rejectionReason,
      submittedByUserId: created!.submittedByUserId,
      submitterName: actor.name ?? null,
      submitterEmail: actor.email ?? null,
      submitterAvatarUrl: null,
      reviewsCount: 0,
      openReportsCount: 0,
      recentReports: [],
      createdAt: created!.createdAt.toISOString(),
      updatedAt: created!.updatedAt.toISOString(),
    };
  });
}

export async function moderateAdminSpot(
  id: string,
  input: ModerateSpotInput,
  actor?: AdminActorContext,
): Promise<AdminSpotModerationItemDto> {
  if (!SPOT_UUID_REGEX.test(id)) {
    throw new HttpError(404, "SPOT_NOT_FOUND", "Sudut baca tidak ditemukan.");
  }

  return await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(readingSpots)
      .where(eq(readingSpots.id, id))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new HttpError(404, "SPOT_NOT_FOUND", "Sudut baca tidak ditemukan.");
    }

    const patch: Partial<typeof readingSpots.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (input.action === "approve" || input.action === "reopen") {
      patch.status = "published";
      patch.rejectionReason = null;
    } else if (input.action === "reject") {
      patch.status = "rejected";
      patch.rejectionReason = input.rejectionReason?.trim() ?? null;
    } else if (input.action === "mark_closed") {
      patch.status = "closed";
      if (input.rejectionReason !== undefined) {
        patch.rejectionReason = input.rejectionReason.trim() || null;
      }
    }

    if (input.verifiedBadge !== undefined)
      patch.verifiedBadge = input.verifiedBadge;
    if (input.name !== undefined) patch.name = input.name;
    if (input.category !== undefined) patch.category = input.category;
    if (input.description !== undefined) patch.description = input.description;
    if (input.address !== undefined) patch.address = input.address;
    if (input.district !== undefined) patch.district = input.district;
    if (input.city !== undefined) patch.city = input.city;
    if (input.province !== undefined) patch.province = input.province;
    if (input.countryCode !== undefined) {
      const meta = findCountryByCode(input.countryCode);
      patch.countryCode = meta?.code ?? input.countryCode;
      if (input.country === undefined && meta) {
        patch.country = meta.nameId;
      }
    }
    if (input.country !== undefined) patch.country = input.country;
    if (input.latitude !== undefined) patch.latitude = input.latitude;
    if (input.longitude !== undefined) patch.longitude = input.longitude;
    if (input.instagramHandle !== undefined) {
      patch.instagramHandle = input.instagramHandle?.trim() || null;
    }
    if (input.websiteUrl !== undefined) {
      patch.websiteUrl =
        input.websiteUrl && input.websiteUrl.trim() !== ""
          ? input.websiteUrl.trim()
          : null;
    }
    if (input.openingHoursText !== undefined)
      patch.openingHoursText = input.openingHoursText;
    if (input.priceRange !== undefined) patch.priceRange = input.priceRange;
    if (input.noiseLevel !== undefined) patch.noiseLevel = input.noiseLevel;
    if (input.facilities !== undefined) patch.facilities = input.facilities;
    if (input.googleMapsUrl !== undefined) {
      patch.googleMapsUrl =
        input.googleMapsUrl && input.googleMapsUrl.trim() !== ""
          ? input.googleMapsUrl.trim()
          : null;
    }
    if (input.coverUrl !== undefined) {
      patch.coverUrl =
        input.coverUrl && input.coverUrl.trim() !== ""
          ? input.coverUrl.trim()
          : null;
    }

    const [updated] = await tx
      .update(readingSpots)
      .set(patch)
      .where(eq(readingSpots.id, id))
      .returning();

    let submitterName: string | null = null;
    let submitterEmail: string | null = null;
    let submitterAvatarUrl: string | null = null;
    if (updated!.submittedByUserId) {
      const [submitter] = await tx
        .select({ name: user.name, email: user.email, image: user.image })
        .from(user)
        .where(eq(user.id, updated!.submittedByUserId))
        .limit(1);
      submitterName = submitter?.name ?? null;
      submitterEmail = submitter?.email ?? null;
      submitterAvatarUrl = submitter?.image ?? null;
    }

    const recentReportRows = await tx
      .select({
        report: readingSpotReports,
        reporterName: user.name,
      })
      .from(readingSpotReports)
      .leftJoin(user, eq(readingSpotReports.reporterUserId, user.id))
      .where(eq(readingSpotReports.spotId, id))
      .orderBy(desc(readingSpotReports.createdAt), desc(readingSpotReports.id))
      .limit(15);

    const openReportsCount = recentReportRows.filter(
      (r) => r.report.status === "open",
    ).length;

    if (actor) {
      await recordAdminAudit(
        {
          actorUserId: actor.id,
          actorName: actor.name ?? null,
          actorEmail: actor.email ?? null,
          actorRole: actor.role,
          action: `spots.${input.action}`,
          targetType: "reading_spot",
          targetId: id,
          reason:
            input.rejectionReason ?? `Moderasi sudut baca: ${input.action}`,
          metadata: {
            action: input.action,
            previousStatus: existing.status,
            status: updated!.status,
            verifiedBadge: updated!.verifiedBadge,
            coordinatesUpdated:
              input.latitude !== undefined || input.longitude !== undefined,
          },
          reqId: actor.reqId ?? null,
          ipAddress: actor.ipAddress ?? null,
        },
        tx,
      );
    }

    return {
      ...toSpotSummary(updated!),
      status: updated!.status,
      source: updated!.source,
      rejectionReason: updated!.rejectionReason,
      submittedByUserId: updated!.submittedByUserId,
      submitterName,
      submitterEmail,
      submitterAvatarUrl,
      reviewsCount: updated!.ratingCount,
      openReportsCount,
      recentReports: recentReportRows.map((row) => ({
        id: row.report.id,
        spotId: row.report.spotId,
        reviewId: row.report.reviewId,
        reporterUserId: row.report.reporterUserId,
        reporterName: row.reporterName ?? null,
        reasonType: row.report.reasonType,
        details: row.report.details,
        status: row.report.status,
        resolvedByUserId: row.report.resolvedByUserId ?? null,
        resolutionNote: row.report.resolutionNote ?? null,
        resolvedAt: row.report.resolvedAt
          ? row.report.resolvedAt.toISOString()
          : null,
        createdAt: row.report.createdAt.toISOString(),
      })),
      createdAt: updated!.createdAt.toISOString(),
      updatedAt: updated!.updatedAt.toISOString(),
    };
  });
}

export async function resolveAdminSpotReport(
  actor: AdminActorContext,
  spotId: string,
  reportId: string,
  input: AdminResolveSpotReportInput,
): Promise<{ id: string; spotId: string; status: "resolved" | "dismissed" }> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(readingSpotReports)
      .where(
        and(
          eq(readingSpotReports.id, reportId),
          eq(readingSpotReports.spotId, spotId),
        ),
      )
      .for("update")
      .limit(1);

    if (!existing) {
      throw new HttpError(
        404,
        "SPOT_REPORT_NOT_FOUND",
        "Laporan sudut baca tidak ditemukan.",
      );
    }

    if (existing.status !== "open") {
      throw new HttpError(
        409,
        "REPORT_ALREADY_RESOLVED",
        "Laporan sudut baca ini sudah diselesaikan sebelumnya.",
      );
    }

    await tx
      .update(readingSpotReports)
      .set({
        status: input.status,
        resolvedByUserId: actor.id,
        resolutionNote: input.resolutionNote,
        resolvedAt: new Date(),
      })
      .where(eq(readingSpotReports.id, reportId));

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action:
          input.status === "resolved"
            ? "spots.report.resolve"
            : "spots.report.dismiss",
        targetType: "reading_spot_report",
        targetId: reportId,
        reason: input.resolutionNote,
        metadata: {
          spotId,
          reasonType: existing.reasonType,
          reviewId: existing.reviewId,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return { id: reportId, spotId, status: input.status };
  });
}

export async function listAdminSpotReviews(
  spotId: string,
  query: AdminSpotReviewsQuery,
): Promise<AdminPaginatedResponse<AdminSpotReviewModerationRowDto>> {
  const [spot] = await db
    .select({ id: readingSpots.id })
    .from(readingSpots)
    .where(eq(readingSpots.id, spotId))
    .limit(1);

  if (!spot) {
    throw new HttpError(404, "SPOT_NOT_FOUND", "Sudut baca tidak ditemukan.");
  }

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(readingSpotReviews)
      .where(eq(readingSpotReviews.spotId, spotId)),
    db
      .select({
        review: readingSpotReviews,
        userName: user.name,
        userUsername: user.username,
        userEmail: user.email,
        userAvatarUrl: user.image,
      })
      .from(readingSpotReviews)
      .innerJoin(user, eq(readingSpotReviews.userId, user.id))
      .where(eq(readingSpotReviews.spotId, spotId))
      .orderBy(desc(readingSpotReviews.createdAt), desc(readingSpotReviews.id))
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const reviewIds = rows.map((r) => r.review.id);
  const openReportMap = new Map<string, number>();
  if (reviewIds.length > 0) {
    const reportAgg = await db
      .select({
        reviewId: readingSpotReports.reviewId,
        count: sql<number>`count(*)::int`,
      })
      .from(readingSpotReports)
      .where(
        and(
          inArray(readingSpotReports.reviewId, reviewIds),
          eq(readingSpotReports.status, "open"),
        ),
      )
      .groupBy(readingSpotReports.reviewId);
    for (const r of reportAgg) {
      if (r.reviewId) openReportMap.set(r.reviewId, Number(r.count ?? 0));
    }
  }

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(
      ({ review, userName, userUsername, userEmail, userAvatarUrl }) => ({
        id: review.id,
        spotId: review.spotId,
        userId: review.userId,
        userName,
        userUsername: userUsername ?? null,
        userEmail,
        userAvatarUrl: userAvatarUrl ?? null,
        rating: review.rating,
        content: review.content,
        tags: review.tags ?? [],
        helpfulCount: review.helpfulCount,
        openReportsCount: openReportMap.get(review.id) ?? 0,
        createdAt: review.createdAt.toISOString(),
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

export async function deleteAdminSpotReview(
  actor: AdminActorContext,
  spotId: string,
  reviewId: string,
  input: AdminDeleteSpotReview,
): Promise<{
  deleted: boolean;
  spotId: string;
  ratingAvg: number;
  ratingCount: number;
  resolvedReportsCount: number;
}> {
  return db.transaction(async (tx) => {
    const [lockedSpot] = await tx
      .select({ id: readingSpots.id })
      .from(readingSpots)
      .where(eq(readingSpots.id, spotId))
      .for("update")
      .limit(1);

    if (!lockedSpot) {
      throw new HttpError(404, "SPOT_NOT_FOUND", "Sudut baca tidak ditemukan.");
    }

    const [existingReview] = await tx
      .select({
        id: readingSpotReviews.id,
        userId: readingSpotReviews.userId,
        rating: readingSpotReviews.rating,
        content: readingSpotReviews.content,
      })
      .from(readingSpotReviews)
      .where(
        and(
          eq(readingSpotReviews.id, reviewId),
          eq(readingSpotReviews.spotId, spotId),
        ),
      )
      .for("update")
      .limit(1);

    if (!existingReview) {
      throw new HttpError(
        404,
        "SPOT_REVIEW_NOT_FOUND",
        "Ulasan sudut baca tidak ditemukan.",
      );
    }

    // Resolve related reports before deleting the review so ON DELETE SET NULL
    // on reading_spot_reports.review_id does not detach them first.
    let resolvedReportsCount = 0;
    if (input.resolveRelatedReports) {
      const resolvedRows = await tx
        .update(readingSpotReports)
        .set({
          status: "resolved",
          resolvedByUserId: actor.id,
          resolutionNote: `Ulasan dihapus oleh moderator: ${input.reason}`,
          resolvedAt: new Date(),
        })
        .where(
          and(
            eq(readingSpotReports.spotId, spotId),
            eq(readingSpotReports.reviewId, reviewId),
            eq(readingSpotReports.status, "open"),
          ),
        )
        .returning({ id: readingSpotReports.id });
      resolvedReportsCount = resolvedRows.length;
    }

    const [deleted] = await tx
      .delete(readingSpotReviews)
      .where(
        and(
          eq(readingSpotReviews.id, reviewId),
          eq(readingSpotReviews.spotId, spotId),
        ),
      )
      .returning({
        id: readingSpotReviews.id,
        userId: readingSpotReviews.userId,
        rating: readingSpotReviews.rating,
        content: readingSpotReviews.content,
      });

    if (!deleted) {
      throw new HttpError(
        404,
        "SPOT_REVIEW_NOT_FOUND",
        "Ulasan sudut baca tidak ditemukan.",
      );
    }

    const [agg] = await tx
      .select({
        count: sql<number>`count(*)::int`,
        avg: sql<number>`coalesce(avg(${readingSpotReviews.rating}), 0)::real`,
      })
      .from(readingSpotReviews)
      .where(eq(readingSpotReviews.spotId, spotId));

    const ratingCount = agg?.count ?? 0;
    const ratingAvg =
      ratingCount > 0 ? Math.round((agg?.avg ?? 0) * 10) / 10 : 0;

    await tx
      .update(readingSpots)
      .set({ ratingAvg, ratingCount, updatedAt: new Date() })
      .where(eq(readingSpots.id, spotId));

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "spots.review.delete",
        targetType: "reading_spot_review",
        targetId: reviewId,
        reason: input.reason,
        metadata: {
          spotId,
          authorUserId: deleted.userId,
          deletedRating: deleted.rating,
          contentSnippet: deleted.content.slice(0, 140),
          recalculatedRatingAvg: ratingAvg,
          recalculatedRatingCount: ratingCount,
          resolvedReportsCount,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return {
      deleted: true,
      spotId,
      ratingAvg,
      ratingCount,
      resolvedReportsCount,
    };
  });
}
