import { randomBytes } from "node:crypto";
import {
  and,
  asc,
  between,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import { roleHasPermission } from "@starter/shared/permissions";
import {
  DEFAULT_COUNTRY_CODE,
  findCountryByCode,
  findCountryByNameOrCode,
} from "@starter/shared/geo/countries";
import type {
  ListSpotPinsResponseDto,
  ListSpotsResponseDto,
  ReadingSpotDetailDto,
  ReadingSpotReportDto,
  ReadingSpotReviewDto,
  ReadingSpotSummaryDto,
  ReadingSpotUpcomingEventDto,
  SpotCitySummaryDto,
  SpotCountrySummaryDto,
  SpotGeocodeResultDto,
  SpotNearbyMatchDto,
  SpotPlaceSearchResultDto,
  SpotReviewTag,
  SpotViewerRegionDto,
} from "@starter/shared/types";
import {
  expandSpotCityFilterValues,
  haversineDistanceMeters,
  type CreateSpotReportInput,
  type CreateSpotSubmission,
  type GeocodeSpotsQuery,
  type ListSpotsQuery,
  type NearbyCheckQuery,
  type SpotBoundaryQuery,
  type SpotPlacesSearchQuery,
  type UpsertSpotReview,
} from "@starter/shared/validators/spots";
import { db, getDbRead } from "../db";
import {
  communityCalendarMembers,
  communityCalendars,
  communityEvents,
  readingSpotBookmarks,
  readingSpotReports,
  readingSpotReviews,
  readingSpots,
  user,
} from "../db/schema";
import { HttpError } from "../lib/http-error";

const GEOCODE_CACHE_TTL_MS = 10 * 60 * 1000;
const GEOCODE_CACHE_MAX_ENTRIES = 200;

type GeocodeCacheEntry = {
  expiresAt: number;
  results: SpotGeocodeResultDto[];
};

const geocodeCache = new Map<string, GeocodeCacheEntry>();

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .trim();
}

function boundingBoxFromRadiusKm(lat: number, lng: number, radiusKm: number) {
  const latDelta = radiusKm / 111.32;
  const cosLat = Math.max(0.1, Math.cos((lat * Math.PI) / 180));
  const lngDelta = radiusKm / (111.32 * cosLat);
  return {
    minLat: Math.max(-90, lat - latDelta),
    maxLat: Math.min(90, lat + latDelta),
    minLng: Math.max(-180, lng - lngDelta),
    maxLng: Math.min(180, lng + lngDelta),
  };
}

function normalizeNameTokens(name: string): Set<string> {
  return new Set(
    name
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((token) => token.length >= 2),
  );
}

function fuzzyNameScore(a: string, b: string): number {
  const tokensA = normalizeNameTokens(a);
  const tokensB = normalizeNameTokens(b);
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let overlap = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) overlap++;
  }
  return overlap / Math.max(tokensA.size, tokensB.size);
}

export function toSpotSummary(
  row: typeof readingSpots.$inferSelect,
  opts?: { distanceMeters?: number | null; isBookmarked?: boolean },
): ReadingSpotSummaryDto {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    description: row.description,
    address: row.address,
    district: row.district,
    city: row.city,
    province: row.province,
    countryCode: row.countryCode,
    country: row.country,
    latitude: row.latitude,
    longitude: row.longitude,
    googleMapsUrl: row.googleMapsUrl,
    googlePlaceId: row.googlePlaceId,
    instagramHandle: row.instagramHandle,
    websiteUrl: row.websiteUrl,
    openingHoursText: row.openingHoursText,
    priceRange: row.priceRange,
    noiseLevel: row.noiseLevel,
    facilities: row.facilities ?? {},
    coverUrl: row.coverUrl,
    verifiedBadge: row.verifiedBadge,
    linkedBranchId: row.linkedBranchId,
    linkedCalendarId: row.linkedCalendarId,
    ratingAvg: Number(row.ratingAvg ?? 0),
    ratingCount: row.ratingCount,
    bookmarkCount: row.bookmarkCount,
    ...(opts?.distanceMeters !== undefined
      ? { distanceMeters: opts.distanceMeters }
      : {}),
    ...(opts?.isBookmarked !== undefined
      ? { isBookmarked: opts.isBookmarked }
      : {}),
  };
}

function buildPublishedSpotConditions(query: ListSpotsQuery) {
  const conditions = [eq(readingSpots.status, "published")];

  if (
    query.minLat !== undefined &&
    query.maxLat !== undefined &&
    query.minLng !== undefined &&
    query.maxLng !== undefined
  ) {
    conditions.push(
      between(readingSpots.latitude, query.minLat, query.maxLat),
      between(readingSpots.longitude, query.minLng, query.maxLng),
    );
  }

  if (
    query.lat !== undefined &&
    query.lng !== undefined &&
    query.radiusKm !== undefined
  ) {
    const bbox = boundingBoxFromRadiusKm(query.lat, query.lng, query.radiusKm);
    conditions.push(
      between(readingSpots.latitude, bbox.minLat, bbox.maxLat),
      between(readingSpots.longitude, bbox.minLng, bbox.maxLng),
    );
  }

  const resolvedCountryCode =
    query.countryCode?.trim().toUpperCase() ||
    (query.country ? findCountryByNameOrCode(query.country)?.code : undefined);

  if (resolvedCountryCode) {
    conditions.push(eq(readingSpots.countryCode, resolvedCountryCode));
  } else if (query.country) {
    conditions.push(
      eq(sql`lower(${readingSpots.country})`, query.country.toLowerCase()),
    );
  }

  if (query.city) {
    const cityCandidates = expandSpotCityFilterValues(query.city).map((c) =>
      c.toLowerCase(),
    );
    if (cityCandidates.length > 0) {
      conditions.push(
        inArray(sql`lower(${readingSpots.city})`, cityCandidates),
      );
    }
  }

  if (query.province) {
    conditions.push(
      eq(sql`lower(${readingSpots.province})`, query.province.toLowerCase()),
    );
  }

  if (query.category) {
    conditions.push(eq(readingSpots.category, query.category));
  }

  if (query.facility) {
    conditions.push(
      sql`(${readingSpots.facilities} ->> ${query.facility})::boolean = true`,
    );
  }

  if (query.q) {
    const pattern = `%${escapeLikePattern(query.q)}%`;
    conditions.push(
      or(
        ilike(readingSpots.name, pattern),
        ilike(readingSpots.address, pattern),
        ilike(readingSpots.city, pattern),
        ilike(readingSpots.district, pattern),
      )!,
    );
  }

  return conditions;
}

function scoreSortAndPaginateSpots<
  T extends {
    latitude: number;
    longitude: number;
    bookmarkCount: number;
    ratingCount: number;
    ratingAvg: number;
    name: string;
  },
>(rows: T[], query: ListSpotsQuery) {
  const hasCoords = query.lat !== undefined && query.lng !== undefined;
  const maxRadiusMeters =
    query.radiusKm !== undefined ? query.radiusKm * 1000 : undefined;

  const scored = rows
    .map((row) => {
      const distanceMeters = hasCoords
        ? Math.round(
            haversineDistanceMeters(
              query.lat!,
              query.lng!,
              row.latitude,
              row.longitude,
            ),
          )
        : null;
      return { row, distanceMeters };
    })
    .filter((item) => {
      if (maxRadiusMeters !== undefined && item.distanceMeters !== null) {
        return item.distanceMeters <= maxRadiusMeters;
      }
      return true;
    });

  scored.sort((a, b) => {
    if (query.sort === "nearest" && hasCoords) {
      const diff =
        (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity);
      if (diff !== 0) return diff;
    } else if (query.sort === "popular") {
      const popA = a.row.bookmarkCount + a.row.ratingCount;
      const popB = b.row.bookmarkCount + b.row.ratingCount;
      if (popB !== popA) return popB - popA;
    }
    if (b.row.ratingAvg !== a.row.ratingAvg) {
      return b.row.ratingAvg - a.row.ratingAvg;
    }
    if (b.row.ratingCount !== a.row.ratingCount) {
      return b.row.ratingCount - a.row.ratingCount;
    }
    return a.row.name.localeCompare(b.row.name, "id");
  });

  return {
    total: scored.length,
    paged: scored.slice(query.offset, query.offset + query.limit),
  };
}

export async function listPublishedSpots(
  query: ListSpotsQuery,
  viewerUserId?: string,
): Promise<ListSpotsResponseDto> {
  const conditions = buildPublishedSpotConditions(query);
  const rows = await db
    .select()
    .from(readingSpots)
    .where(and(...conditions));

  const { total, paged } = scoreSortAndPaginateSpots(rows, query);

  let bookmarkedIds = new Set<string>();
  if (viewerUserId && paged.length > 0) {
    const bookmarkRows = await db
      .select({ spotId: readingSpotBookmarks.spotId })
      .from(readingSpotBookmarks)
      .where(
        and(
          eq(readingSpotBookmarks.userId, viewerUserId),
          inArray(
            readingSpotBookmarks.spotId,
            paged.map((item) => item.row.id),
          ),
        ),
      );
    bookmarkedIds = new Set(bookmarkRows.map((b) => b.spotId));
  }

  return {
    data: paged.map(({ row, distanceMeters }) =>
      toSpotSummary(row, {
        distanceMeters,
        isBookmarked: viewerUserId ? bookmarkedIds.has(row.id) : false,
      }),
    ),
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
    },
  };
}

/**
 * Lightweight map pin projection for compact map widgets (e.g. HomeSpotsBanner)
 * to minimize database/network egress and skip per-user bookmark lookups.
 */
export async function listPublishedSpotPins(
  query: ListSpotsQuery,
): Promise<ListSpotPinsResponseDto> {
  const conditions = buildPublishedSpotConditions(query);
  const rows = await getDbRead()
    .select({
      id: readingSpots.id,
      slug: readingSpots.slug,
      name: readingSpots.name,
      category: readingSpots.category,
      city: readingSpots.city,
      countryCode: readingSpots.countryCode,
      latitude: readingSpots.latitude,
      longitude: readingSpots.longitude,
      verifiedBadge: readingSpots.verifiedBadge,
      linkedBranchId: readingSpots.linkedBranchId,
      ratingAvg: readingSpots.ratingAvg,
      ratingCount: readingSpots.ratingCount,
      bookmarkCount: readingSpots.bookmarkCount,
    })
    .from(readingSpots)
    .where(and(...conditions));

  const { total, paged } = scoreSortAndPaginateSpots(rows, query);

  return {
    data: paged.map(({ row, distanceMeters }) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      category: row.category,
      city: row.city,
      countryCode: row.countryCode,
      latitude: row.latitude,
      longitude: row.longitude,
      verifiedBadge: row.verifiedBadge,
      linkedBranchId: row.linkedBranchId,
      ratingAvg: Number(row.ratingAvg ?? 0),
      ratingCount: row.ratingCount,
      ...(distanceMeters !== null ? { distanceMeters } : {}),
    })),
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
    },
  };
}

export async function listSpotCities(
  countryCode?: string,
): Promise<SpotCitySummaryDto[]> {
  const normalizedCode = countryCode?.trim().toUpperCase();
  const rows = await getDbRead()
    .select({
      city: readingSpots.city,
      province: readingSpots.province,
      countryCode: readingSpots.countryCode,
      country: readingSpots.country,
      count: sql<number>`count(*)::int`,
      latitude: sql<number>`avg(${readingSpots.latitude})::double precision`,
      longitude: sql<number>`avg(${readingSpots.longitude})::double precision`,
    })
    .from(readingSpots)
    .where(
      normalizedCode
        ? and(
            eq(readingSpots.status, "published"),
            eq(readingSpots.countryCode, normalizedCode),
          )
        : eq(readingSpots.status, "published"),
    )
    .groupBy(
      readingSpots.city,
      readingSpots.province,
      readingSpots.countryCode,
      readingSpots.country,
    )
    .orderBy(desc(sql`count(*)`), asc(readingSpots.city));

  return rows.map((row) => ({
    city: row.city,
    province: row.province,
    countryCode: row.countryCode,
    country: row.country,
    count: Number(row.count),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
  }));
}

export async function listSpotCountries(): Promise<SpotCountrySummaryDto[]> {
  const rows = await db
    .select({
      countryCode: readingSpots.countryCode,
      country: readingSpots.country,
      count: sql<number>`count(*)::int`,
      latitude: sql<number>`avg(${readingSpots.latitude})::double precision`,
      longitude: sql<number>`avg(${readingSpots.longitude})::double precision`,
    })
    .from(readingSpots)
    .where(eq(readingSpots.status, "published"))
    .groupBy(readingSpots.countryCode, readingSpots.country)
    .orderBy(desc(sql`count(*)`), asc(readingSpots.country));

  return rows.map((row) => ({
    countryCode: row.countryCode,
    country: row.country,
    count: Number(row.count),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
  }));
}

export function resolveViewerRegionFromHeaders(
  headers: Record<string, string | string[] | undefined>,
): SpotViewerRegionDto {
  const readHeader = (name: string): string | null => {
    const raw = headers[name.toLowerCase()];
    if (Array.isArray(raw)) return raw[0]?.trim() || null;
    return typeof raw === "string" ? raw.trim() || null : null;
  };

  const ipCountryRaw =
    readHeader("x-vercel-ip-country") ?? readHeader("cf-ipcountry");
  const matched =
    findCountryByCode(ipCountryRaw) ?? findCountryByCode(DEFAULT_COUNTRY_CODE)!;

  const ipCityRaw = readHeader("x-vercel-ip-city");
  const ipLat = Number(readHeader("x-vercel-ip-latitude"));
  const ipLng = Number(readHeader("x-vercel-ip-longitude"));
  const hasIpCountry = Boolean(ipCountryRaw && findCountryByCode(ipCountryRaw));

  return {
    countryCode: matched.code,
    country: matched.nameId,
    city: ipCityRaw ? decodeURIComponent(ipCityRaw) : null,
    latitude: Number.isFinite(ipLat) ? ipLat : matched.lat,
    longitude: Number.isFinite(ipLng) ? ipLng : matched.lng,
    bbox: matched.bbox,
    source: hasIpCountry ? "edge_ip" : "default",
  };
}

export async function getSpotBySlug(
  slug: string,
  viewerUserId?: string,
  viewerRole?: string,
): Promise<ReadingSpotDetailDto | null> {
  const [spot] = await db
    .select()
    .from(readingSpots)
    .where(eq(readingSpots.slug, slug))
    .limit(1);

  if (!spot) return null;

  const canViewNonPublished =
    roleHasPermission(viewerRole, { spots: ["manage-any"] }) ||
    (viewerUserId !== undefined && spot.submittedByUserId === viewerUserId);

  if (spot.status !== "published" && !canViewNonPublished) {
    return null;
  }

  const linkedBranchName: string | null = null;

  let linkedCalendarSlug: string | null = null;
  let linkedCalendarName: string | null = null;
  if (spot.linkedCalendarId) {
    const [cal] = await db
      .select({
        slug: communityCalendars.slug,
        name: communityCalendars.name,
      })
      .from(communityCalendars)
      .where(eq(communityCalendars.id, spot.linkedCalendarId))
      .limit(1);
    linkedCalendarSlug = cal?.slug ?? null;
    linkedCalendarName = cal?.name ?? null;
  }

  const nearbyEventBox = boundingBoxFromRadiusKm(
    spot.latitude,
    spot.longitude,
    0.2,
  );
  const eventMatchConditions = [
    and(
      between(
        communityEvents.latitude,
        nearbyEventBox.minLat,
        nearbyEventBox.maxLat,
      ),
      between(
        communityEvents.longitude,
        nearbyEventBox.minLng,
        nearbyEventBox.maxLng,
      ),
    ),
  ];
  if (spot.linkedCalendarId) {
    eventMatchConditions.push(
      eq(communityEvents.calendarId, spot.linkedCalendarId),
    );
  }

  const candidateEvents = await db
    .select({
      id: communityEvents.id,
      slug: communityEvents.slug,
      title: communityEvents.title,
      startsAt: communityEvents.startsAt,
      calendarId: communityEvents.calendarId,
      latitude: communityEvents.latitude,
      longitude: communityEvents.longitude,
    })
    .from(communityEvents)
    .where(
      and(
        eq(communityEvents.status, "published"),
        gte(communityEvents.startsAt, new Date()),
        or(...eventMatchConditions),
      ),
    )
    .orderBy(asc(communityEvents.startsAt))
    .limit(15);

  const upcomingEvents: ReadingSpotUpcomingEventDto[] = candidateEvents
    .filter((ev) => {
      if (spot.linkedCalendarId && ev.calendarId === spot.linkedCalendarId) {
        return true;
      }
      if (ev.latitude !== null && ev.longitude !== null) {
        return (
          haversineDistanceMeters(
            spot.latitude,
            spot.longitude,
            ev.latitude,
            ev.longitude,
          ) <= 150
        );
      }
      return false;
    })
    .slice(0, 5)
    .map((ev) => ({
      id: ev.id,
      slug: ev.slug,
      title: ev.title,
      startAt: ev.startsAt.toISOString(),
    }));

  let isBookmarked = false;
  let myReview: ReadingSpotReviewDto | null = null;

  if (viewerUserId) {
    const [bookmarkRow] = await db
      .select({ id: readingSpotBookmarks.id })
      .from(readingSpotBookmarks)
      .where(
        and(
          eq(readingSpotBookmarks.spotId, spot.id),
          eq(readingSpotBookmarks.userId, viewerUserId),
        ),
      )
      .limit(1);
    isBookmarked = Boolean(bookmarkRow);

    const [reviewRow] = await db
      .select({
        review: readingSpotReviews,
        userName: user.name,
        userUsername: user.username,
        userImage: user.image,
      })
      .from(readingSpotReviews)
      .innerJoin(user, eq(readingSpotReviews.userId, user.id))
      .where(
        and(
          eq(readingSpotReviews.spotId, spot.id),
          eq(readingSpotReviews.userId, viewerUserId),
        ),
      )
      .limit(1);

    if (reviewRow) {
      myReview = {
        id: reviewRow.review.id,
        spotId: reviewRow.review.spotId,
        userId: reviewRow.review.userId,
        userName: reviewRow.userName,
        userUsername: reviewRow.userUsername,
        userImage: reviewRow.userImage,
        rating: reviewRow.review.rating,
        content: reviewRow.review.content,
        tags: reviewRow.review.tags ?? [],
        helpfulCount: reviewRow.review.helpfulCount,
        createdAt: reviewRow.review.createdAt.toISOString(),
        updatedAt: reviewRow.review.updatedAt.toISOString(),
      };
    }
  }

  return {
    ...toSpotSummary(spot, { isBookmarked }),
    linkedBranchName,
    linkedCalendarSlug,
    linkedCalendarName,
    upcomingEvents,
    myReview,
    status: spot.status,
    source: spot.source,
    rejectionReason: canViewNonPublished ? spot.rejectionReason : null,
  };
}

export async function listSpotReviews(
  slug: string,
  limit = 20,
  offset = 0,
): Promise<{
  data: ReadingSpotReviewDto[];
  meta: { limit: number; offset: number; hasMore: boolean };
  summary: {
    ratingAvg: number;
    ratingCount: number;
    distribution: Record<number, number>;
    tagCounts: Partial<Record<SpotReviewTag, number>>;
  };
}> {
  const [spot] = await db
    .select({
      id: readingSpots.id,
      ratingAvg: readingSpots.ratingAvg,
      ratingCount: readingSpots.ratingCount,
    })
    .from(readingSpots)
    .where(
      and(eq(readingSpots.slug, slug), eq(readingSpots.status, "published")),
    )
    .limit(1);

  if (!spot) {
    throw new HttpError(404, "SPOT_NOT_FOUND", "Sudut baca tidak ditemukan.");
  }

  const rows = await db
    .select({
      review: readingSpotReviews,
      userName: user.name,
      userUsername: user.username,
      userImage: user.image,
    })
    .from(readingSpotReviews)
    .innerJoin(user, eq(readingSpotReviews.userId, user.id))
    .where(eq(readingSpotReviews.spotId, spot.id))
    .orderBy(desc(readingSpotReviews.createdAt))
    .limit(limit + 1)
    .offset(offset);

  const hasMore = rows.length > limit;
  const pageRows = rows.slice(0, limit);

  const allStats = await db
    .select({
      rating: readingSpotReviews.rating,
      tags: readingSpotReviews.tags,
    })
    .from(readingSpotReviews)
    .where(eq(readingSpotReviews.spotId, spot.id));

  const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const tagCounts: Partial<Record<SpotReviewTag, number>> = {};

  for (const stat of allStats) {
    if (stat.rating >= 1 && stat.rating <= 5) {
      distribution[stat.rating] = (distribution[stat.rating] ?? 0) + 1;
    }
    for (const tag of stat.tags ?? []) {
      tagCounts[tag] = (tagCounts[tag] ?? 0) + 1;
    }
  }

  return {
    data: pageRows.map((row) => ({
      id: row.review.id,
      spotId: row.review.spotId,
      userId: row.review.userId,
      userName: row.userName,
      userUsername: row.userUsername,
      userImage: row.userImage,
      rating: row.review.rating,
      content: row.review.content,
      tags: row.review.tags ?? [],
      helpfulCount: row.review.helpfulCount,
      createdAt: row.review.createdAt.toISOString(),
      updatedAt: row.review.updatedAt.toISOString(),
    })),
    meta: { limit, offset, hasMore },
    summary: {
      ratingAvg: Number(spot.ratingAvg ?? 0),
      ratingCount: spot.ratingCount,
      distribution,
      tagCounts,
    },
  };
}

export async function upsertMySpotReview(
  userId: string,
  slug: string,
  input: UpsertSpotReview,
): Promise<{
  review: ReadingSpotReviewDto;
  ratingAvg: number;
  ratingCount: number;
}> {
  return await db.transaction(async (tx) => {
    const [spot] = await tx
      .select({ id: readingSpots.id, status: readingSpots.status })
      .from(readingSpots)
      .where(eq(readingSpots.slug, slug))
      .for("update")
      .limit(1);

    if (!spot || spot.status !== "published") {
      throw new HttpError(404, "SPOT_NOT_FOUND", "Sudut baca tidak ditemukan.");
    }

    const now = new Date();
    const [saved] = await tx
      .insert(readingSpotReviews)
      .values({
        spotId: spot.id,
        userId,
        rating: input.rating,
        content: input.content,
        tags: input.tags,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [readingSpotReviews.spotId, readingSpotReviews.userId],
        set: {
          rating: input.rating,
          content: input.content,
          tags: input.tags,
          updatedAt: now,
        },
      })
      .returning();

    const [agg] = await tx
      .select({
        avgRating: sql<number>`coalesce(avg(${readingSpotReviews.rating}), 0)::double precision`,
        countRating: sql<number>`count(*)::int`,
      })
      .from(readingSpotReviews)
      .where(eq(readingSpotReviews.spotId, spot.id));

    const ratingCount = Number(agg?.countRating ?? 0);
    const ratingAvg =
      ratingCount > 0 ? Number(Number(agg?.avgRating ?? 0).toFixed(2)) : 0;

    await tx
      .update(readingSpots)
      .set({ ratingAvg, ratingCount, updatedAt: now })
      .where(eq(readingSpots.id, spot.id));

    const [author] = await tx
      .select({
        name: user.name,
        username: user.username,
        image: user.image,
      })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);

    return {
      review: {
        id: saved.id,
        spotId: saved.spotId,
        userId: saved.userId,
        userName: author?.name ?? "Pembaca",
        userUsername: author?.username ?? null,
        userImage: author?.image ?? null,
        rating: saved.rating,
        content: saved.content,
        tags: saved.tags ?? [],
        helpfulCount: saved.helpfulCount,
        createdAt: saved.createdAt.toISOString(),
        updatedAt: saved.updatedAt.toISOString(),
      },
      ratingAvg,
      ratingCount,
    };
  });
}

export async function deleteMySpotReview(
  userId: string,
  slug: string,
): Promise<{ deleted: boolean; ratingAvg: number; ratingCount: number }> {
  return await db.transaction(async (tx) => {
    const [spot] = await tx
      .select({ id: readingSpots.id, status: readingSpots.status })
      .from(readingSpots)
      .where(eq(readingSpots.slug, slug))
      .for("update")
      .limit(1);

    if (!spot || spot.status !== "published") {
      throw new HttpError(404, "SPOT_NOT_FOUND", "Sudut baca tidak ditemukan.");
    }

    const [deleted] = await tx
      .delete(readingSpotReviews)
      .where(
        and(
          eq(readingSpotReviews.spotId, spot.id),
          eq(readingSpotReviews.userId, userId),
        ),
      )
      .returning({ id: readingSpotReviews.id });

    if (!deleted) {
      throw new HttpError(
        404,
        "REVIEW_NOT_FOUND",
        "Ulasan Anda pada sudut baca ini tidak ditemukan.",
      );
    }

    const [agg] = await tx
      .select({
        avgRating: sql<number>`coalesce(avg(${readingSpotReviews.rating}), 0)::double precision`,
        countRating: sql<number>`count(*)::int`,
      })
      .from(readingSpotReviews)
      .where(eq(readingSpotReviews.spotId, spot.id));

    const ratingCount = Number(agg?.countRating ?? 0);
    const ratingAvg =
      ratingCount > 0 ? Number(Number(agg?.avgRating ?? 0).toFixed(2)) : 0;

    await tx
      .update(readingSpots)
      .set({ ratingAvg, ratingCount, updatedAt: new Date() })
      .where(eq(readingSpots.id, spot.id));

    return { deleted: true, ratingAvg, ratingCount };
  });
}

export async function toggleSpotBookmark(
  userId: string,
  slug: string,
): Promise<{ isBookmarked: boolean; bookmarkCount: number }> {
  return await db.transaction(async (tx) => {
    const [spot] = await tx
      .select({ id: readingSpots.id, status: readingSpots.status })
      .from(readingSpots)
      .where(eq(readingSpots.slug, slug))
      .for("update")
      .limit(1);

    if (!spot || spot.status !== "published") {
      throw new HttpError(404, "SPOT_NOT_FOUND", "Sudut baca tidak ditemukan.");
    }

    const [existing] = await tx
      .select({ id: readingSpotBookmarks.id })
      .from(readingSpotBookmarks)
      .where(
        and(
          eq(readingSpotBookmarks.spotId, spot.id),
          eq(readingSpotBookmarks.userId, userId),
        ),
      )
      .limit(1);

    let isBookmarked: boolean;
    if (existing) {
      await tx
        .delete(readingSpotBookmarks)
        .where(eq(readingSpotBookmarks.id, existing.id));
      isBookmarked = false;
    } else {
      await tx.insert(readingSpotBookmarks).values({
        spotId: spot.id,
        userId,
      });
      isBookmarked = true;
    }

    const [agg] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(readingSpotBookmarks)
      .where(eq(readingSpotBookmarks.spotId, spot.id));

    const bookmarkCount = Number(agg?.count ?? 0);
    await tx
      .update(readingSpots)
      .set({ bookmarkCount, updatedAt: new Date() })
      .where(eq(readingSpots.id, spot.id));

    return { isBookmarked, bookmarkCount };
  });
}

export async function checkNearbyDuplicateSpots(
  query: NearbyCheckQuery,
): Promise<SpotNearbyMatchDto[]> {
  const radiusKm = query.radiusMeters / 1000;
  const bbox = boundingBoxFromRadiusKm(query.lat, query.lng, radiusKm);

  const candidates = await db
    .select()
    .from(readingSpots)
    .where(
      and(
        inArray(readingSpots.status, ["published", "pending_review"]),
        between(readingSpots.latitude, bbox.minLat, bbox.maxLat),
        between(readingSpots.longitude, bbox.minLng, bbox.maxLng),
      ),
    );

  const matches = candidates
    .map((row) => ({
      row,
      distanceMeters: Math.round(
        haversineDistanceMeters(
          query.lat,
          query.lng,
          row.latitude,
          row.longitude,
        ),
      ),
      nameScore: query.name ? fuzzyNameScore(query.name, row.name) : 0,
    }))
    .filter((item) => item.distanceMeters <= query.radiusMeters);

  matches.sort((a, b) => {
    if (a.distanceMeters !== b.distanceMeters) {
      return a.distanceMeters - b.distanceMeters;
    }
    return b.nameScore - a.nameScore;
  });

  return matches.map(({ row, distanceMeters }) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    address: row.address,
    city: row.city,
    latitude: row.latitude,
    longitude: row.longitude,
    distanceMeters,
    status: row.status,
  }));
}

async function canAutoPublishSpot(
  userId: string,
  userRole?: string,
): Promise<boolean> {
  if (roleHasPermission(userRole, { spots: ["manage-any"] })) return true;

  const [ownedVerifiedCal] = await db
    .select({ id: communityCalendars.id })
    .from(communityCalendars)
    .where(
      and(
        eq(communityCalendars.createdByUserId, userId),
        eq(communityCalendars.verificationStatus, "verified"),
      ),
    )
    .limit(1);

  if (ownedVerifiedCal) return true;

  const [managedVerifiedCal] = await db
    .select({ id: communityCalendarMembers.id })
    .from(communityCalendarMembers)
    .innerJoin(
      communityCalendars,
      eq(communityCalendarMembers.calendarId, communityCalendars.id),
    )
    .where(
      and(
        eq(communityCalendarMembers.userId, userId),
        inArray(communityCalendarMembers.role, ["owner", "admin"]),
        eq(communityCalendars.verificationStatus, "verified"),
      ),
    )
    .limit(1);

  if (managedVerifiedCal) return true;

  const [publishedCountRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(readingSpots)
    .where(
      and(
        eq(readingSpots.submittedByUserId, userId),
        eq(readingSpots.status, "published"),
      ),
    );

  return Number(publishedCountRow?.count ?? 0) >= 3;
}

async function generateUniqueSpotSlug(
  name: string,
  city: string,
): Promise<string> {
  const base = slugify(`${name}-${city}`).slice(0, 140) || "sudut-baca";
  const [existing] = await db
    .select({ id: readingSpots.id })
    .from(readingSpots)
    .where(eq(readingSpots.slug, base))
    .limit(1);

  if (!existing) return base;
  return `${base.slice(0, 145)}-${randomBytes(3).toString("hex")}`;
}

export async function submitReadingSpot(
  userId: string,
  userRole: string | undefined,
  input: CreateSpotSubmission,
): Promise<ReadingSpotDetailDto> {
  const autoPublish = await canAutoPublishSpot(userId, userRole);
  const slug = await generateUniqueSpotSlug(input.name, input.city);
  const resolvedCountry =
    findCountryByCode(input.countryCode) ??
    findCountryByNameOrCode(input.country);
  const countryCode =
    resolvedCountry?.code ?? input.countryCode?.trim().toUpperCase() ?? "ID";
  const country =
    resolvedCountry?.nameId ?? input.country?.trim() ?? "Indonesia";

  const [inserted] = await db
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
      countryCode,
      country,
      latitude: input.latitude,
      longitude: input.longitude,
      googleMapsUrl:
        input.googleMapsUrl && input.googleMapsUrl.trim() !== ""
          ? input.googleMapsUrl.trim()
          : null,
      googlePlaceId: input.googlePlaceId ?? null,
      instagramHandle: input.instagramHandle
        ? input.instagramHandle.replace(/^@+/, "")
        : null,
      websiteUrl:
        input.websiteUrl && input.websiteUrl.trim() !== ""
          ? input.websiteUrl.trim()
          : null,
      openingHoursText: input.openingHoursText ?? null,
      priceRange: input.priceRange,
      noiseLevel: input.noiseLevel,
      facilities: input.facilities ?? {},
      source: "community_submission",
      submittedByUserId: userId,
      status: autoPublish ? "published" : "pending_review",
      verifiedBadge: "none",
    })
    .returning();

  return {
    ...toSpotSummary(inserted, { isBookmarked: false }),
    linkedBranchName: null,
    linkedCalendarSlug: null,
    linkedCalendarName: null,
    upcomingEvents: [],
    myReview: null,
    status: inserted.status,
    source: inserted.source,
    rejectionReason: inserted.rejectionReason,
  };
}

export async function listMySpotActivity(userId: string): Promise<{
  submissions: ReadingSpotDetailDto[];
  bookmarks: ReadingSpotSummaryDto[];
}> {
  const [submissionRows, bookmarkRows] = await Promise.all([
    db
      .select()
      .from(readingSpots)
      .where(eq(readingSpots.submittedByUserId, userId))
      .orderBy(desc(readingSpots.createdAt)),
    db
      .select({ spot: readingSpots })
      .from(readingSpotBookmarks)
      .innerJoin(readingSpots, eq(readingSpotBookmarks.spotId, readingSpots.id))
      .where(
        and(
          eq(readingSpotBookmarks.userId, userId),
          eq(readingSpots.status, "published"),
        ),
      )
      .orderBy(desc(readingSpotBookmarks.createdAt)),
  ]);

  const bookmarkedIdSet = new Set(bookmarkRows.map((b) => b.spot.id));

  return {
    submissions: submissionRows.map((row) => ({
      ...toSpotSummary(row, { isBookmarked: bookmarkedIdSet.has(row.id) }),
      status: row.status,
      source: row.source,
      rejectionReason: row.rejectionReason,
    })),
    bookmarks: bookmarkRows.map(({ spot }) =>
      toSpotSummary(spot, { isBookmarked: true }),
    ),
  };
}

export async function reportSpotOrReview(
  userId: string,
  slug: string,
  input: CreateSpotReportInput,
): Promise<{
  report: ReadingSpotReportDto;
  openUniqueReporterCount: number;
}> {
  const [spot] = await db
    .select({ id: readingSpots.id, status: readingSpots.status })
    .from(readingSpots)
    .where(eq(readingSpots.slug, slug))
    .limit(1);

  if (!spot || spot.status !== "published") {
    throw new HttpError(404, "SPOT_NOT_FOUND", "Sudut baca tidak ditemukan.");
  }

  if (input.reviewId) {
    const [review] = await db
      .select({ id: readingSpotReviews.id })
      .from(readingSpotReviews)
      .where(
        and(
          eq(readingSpotReviews.id, input.reviewId),
          eq(readingSpotReviews.spotId, spot.id),
        ),
      )
      .limit(1);

    if (!review) {
      throw new HttpError(
        404,
        "REVIEW_NOT_FOUND",
        "Ulasan yang dilaporkan tidak ditemukan pada sudut baca ini.",
      );
    }
  }

  const [existingOpen] = await db
    .select({ id: readingSpotReports.id })
    .from(readingSpotReports)
    .where(
      and(
        eq(readingSpotReports.spotId, spot.id),
        eq(readingSpotReports.reporterUserId, userId),
        eq(readingSpotReports.reasonType, input.reasonType),
        input.reviewId
          ? eq(readingSpotReports.reviewId, input.reviewId)
          : isNull(readingSpotReports.reviewId),
        eq(readingSpotReports.status, "open"),
      ),
    )
    .limit(1);

  if (existingOpen) {
    throw new HttpError(
      409,
      "DUPLICATE_OPEN_REPORT",
      "Anda sudah mengirimkan laporan serupa yang masih dalam peninjauan.",
    );
  }

  let inserted: typeof readingSpotReports.$inferSelect;
  try {
    const [row] = await db
      .insert(readingSpotReports)
      .values({
        spotId: spot.id,
        reviewId: input.reviewId ?? null,
        reporterUserId: userId,
        reasonType: input.reasonType,
        details: input.details,
        status: "open",
      })
      .returning();
    inserted = row!;
  } catch (err) {
    const code =
      (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505") {
      throw new HttpError(
        409,
        "DUPLICATE_OPEN_REPORT",
        "Anda sudah mengirimkan laporan serupa yang masih dalam peninjauan.",
      );
    }
    throw err;
  }

  const [reporter] = await db
    .select({ name: user.name })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  const [countRow] = await db
    .select({
      uniqueReporters: sql<number>`count(distinct ${readingSpotReports.reporterUserId})::int`,
    })
    .from(readingSpotReports)
    .where(
      and(
        eq(readingSpotReports.spotId, spot.id),
        eq(readingSpotReports.status, "open"),
      ),
    );

  return {
    report: {
      id: inserted.id,
      spotId: inserted.spotId,
      reviewId: inserted.reviewId,
      reporterUserId: inserted.reporterUserId,
      reporterName: reporter?.name ?? null,
      reasonType: inserted.reasonType,
      details: inserted.details,
      status: inserted.status,
      createdAt: inserted.createdAt.toISOString(),
    },
    openUniqueReporterCount: Number(countRow?.uniqueReporters ?? 1),
  };
}

type NominatimItem = {
  osm_type?: string;
  type?: string;
  addresstype?: string;
  name?: string;
  display_name?: string;
  lat?: string;
  lon?: string;
  boundingbox?: [string, string, string, string];
  geojson?: {
    type: string;
    coordinates: unknown;
  };
  address?: {
    road?: string;
    suburb?: string;
    village?: string;
    city_district?: string;
    municipality?: string;
    city?: string;
    town?: string;
    county?: string;
    state?: string;
    country?: string;
    country_code?: string;
  };
};

type PhotonFeature = {
  properties?: {
    osm_type?: string;
    osm_key?: string;
    osm_value?: string;
    type?: string;
    name?: string;
    city?: string;
    county?: string;
    state?: string;
    country?: string;
    countrycode?: string;
    extent?: [number, number, number, number];
  };
  geometry?: {
    type?: string;
    coordinates?: [number, number];
  };
};

type CityBoundaryCacheEntry = {
  expiresAt: number;
  data: {
    geojson: {
      type: "FeatureCollection";
      features: Array<{
        type: "Feature";
        properties: Record<string, unknown>;
        geometry: { type: string; coordinates: unknown };
      }>;
    };
    bbox: readonly [number, number, number, number] | null;
    fallback: boolean;
  };
};

const PLACE_SEARCH_CACHE_TTL_MS = 15 * 60 * 1000;
const BOUNDARY_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const placeSearchCache = new Map<
  string,
  { expiresAt: number; results: SpotPlaceSearchResultDto[] }
>();
const cityBoundaryCache = new Map<string, CityBoundaryCacheEntry>();

function parseNominatimBbox(
  raw?: readonly string[],
): readonly [number, number, number, number] | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const s = Number(raw[0]);
  const n = Number(raw[1]);
  const w = Number(raw[2]);
  const e = Number(raw[3]);
  if (
    !Number.isFinite(s) ||
    !Number.isFinite(n) ||
    !Number.isFinite(w) ||
    !Number.isFinite(e) ||
    w > e ||
    s > n
  ) {
    return null;
  }
  return [w, s, e, n];
}

function parsePhotonExtent(
  extent?: readonly number[],
): readonly [number, number, number, number] | null {
  if (!Array.isArray(extent) || extent.length !== 4) return null;
  // Photon extent order is [minLon, maxLat, maxLon, minLat]
  const minLng = Number(extent[0]);
  const maxLat = Number(extent[1]);
  const maxLng = Number(extent[2]);
  const minLat = Number(extent[3]);
  if (
    !Number.isFinite(minLng) ||
    !Number.isFinite(minLat) ||
    !Number.isFinite(maxLng) ||
    !Number.isFinite(maxLat) ||
    minLng > maxLng ||
    minLat > maxLat
  ) {
    return null;
  }
  return [minLng, minLat, maxLng, maxLat];
}

async function fetchPhotonCityMatches(
  q: string,
  countryCode: string | undefined,
): Promise<SpotPlaceSearchResultDto[]> {
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", q);
  url.searchParams.set("lang", "en");
  url.searchParams.set("limit", "15");
  url.searchParams.append("layer", "city");
  url.searchParams.append("layer", "county");
  url.searchParams.append("layer", "district");
  url.searchParams.append("layer", "locality");

  const response = await fetch(url.toString(), {
    headers: {
      "User-Agent": "AnzaBook/1.0 (https://anzabook.id)",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) return [];

  const payload = (await response.json()) as { features?: PhotonFeature[] };
  if (!Array.isArray(payload?.features)) return [];

  const matches: SpotPlaceSearchResultDto[] = [];
  for (const feature of payload.features) {
    const coords = feature.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const longitude = Number(coords[0]);
    const latitude = Number(coords[1]);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;

    const props = feature.properties ?? {};
    const itemCountryCode =
      props.countrycode?.trim().toUpperCase() || countryCode || "";
    if (!itemCountryCode) continue;
    if (countryCode && itemCountryCode !== countryCode) {
      continue;
    }

    const cityName =
      props.name?.trim() || props.city?.trim() || props.county?.trim();
    if (!cityName) continue;

    const countryEntry = findCountryByCode(itemCountryCode);

    matches.push({
      city: cityName,
      province: props.state?.trim() || null,
      countryCode: itemCountryCode,
      country: countryEntry?.nameId ?? props.country?.trim() ?? itemCountryCode,
      latitude,
      longitude,
      bbox: parsePhotonExtent(props.extent),
      spotCount: 0,
      source: "osm",
    });
  }
  return matches;
}

const VALID_SETTLEMENT_TYPES = new Set([
  "city",
  "town",
  "municipality",
  "county",
  "district",
  "administrative",
  "village",
  "suburb",
  "borough",
  "quarter",
  "state",
]);

async function fetchNominatimCityMatches(
  q: string,
  countryCode: string | undefined,
): Promise<SpotPlaceSearchResultDto[]> {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("addressdetails", "1");
  if (countryCode) {
    url.searchParams.set("countrycodes", countryCode.toLowerCase());
  }
  url.searchParams.set("accept-language", "id,en");
  url.searchParams.set("limit", "10");
  url.searchParams.set("q", q);

  const response = await scheduleNominatimRequest(() =>
    fetch(url.toString(), {
      headers: {
        "User-Agent": "AnzaBook/1.0 (https://anzabook.id)",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(4500),
    }),
  );
  if (!response.ok) return [];

  const payload = (await response.json()) as NominatimItem[];
  if (!Array.isArray(payload)) return [];

  const matches: SpotPlaceSearchResultDto[] = [];
  for (const item of payload) {
    const itemKind = (item.addresstype ?? item.type ?? "").toLowerCase();
    if (itemKind && !VALID_SETTLEMENT_TYPES.has(itemKind)) {
      continue;
    }

    const latitude = Number(item.lat);
    const longitude = Number(item.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;

    const addr = item.address ?? {};
    const cityName =
      item.name?.trim() ||
      addr.city ||
      addr.town ||
      addr.municipality ||
      addr.county ||
      addr.state ||
      item.display_name?.split(",")[0]?.trim();
    if (!cityName) continue;

    const itemCode =
      addr.country_code?.trim().toUpperCase() ?? countryCode ?? "";
    if (!itemCode) continue;
    const countryEntry = findCountryByCode(itemCode);

    matches.push({
      city: cityName,
      province: addr.state ?? null,
      countryCode: itemCode,
      country: countryEntry?.nameId ?? addr.country ?? itemCode,
      latitude,
      longitude,
      bbox: parseNominatimBbox(item.boundingbox),
      spotCount: 0,
      source: "osm",
    });
  }
  return matches;
}

export async function searchGlobalCities(
  query: SpotPlacesSearchQuery,
): Promise<SpotPlaceSearchResultDto[]> {
  const countryCode = query.countryCode?.trim().toUpperCase() || undefined;
  const countryEntry = countryCode ? findCountryByCode(countryCode) : undefined;
  const qTrimmed = query.q.trim();
  const qLower = qTrimmed.toLowerCase();
  const limit = query.limit ?? 12;

  const dbCities = await listSpotCities(countryCode);
  const dbMatches: SpotPlaceSearchResultDto[] = dbCities
    .filter((item) => !qLower || item.city.toLowerCase().includes(qLower))
    .slice(0, limit)
    .map((item) => ({
      city: item.city,
      province: item.province,
      countryCode: item.countryCode,
      country: item.country,
      latitude: item.latitude,
      longitude: item.longitude,
      bbox: null,
      spotCount: item.count,
      source: "database",
    }));

  if (qTrimmed.length < 2) {
    return dbMatches;
  }

  const cacheKey = `${countryCode ?? "GLOBAL"}:${query.kind}:${qLower}`;
  const now = Date.now();
  const cached = placeSearchCache.get(cacheKey);
  let osmMatches: SpotPlaceSearchResultDto[] = [];

  if (cached && cached.expiresAt > now) {
    osmMatches = cached.results;
  } else if (process.env.NODE_ENV !== "test") {
    try {
      osmMatches = await fetchPhotonCityMatches(qTrimmed, countryCode);

      // If filtering by country left fewer than 3 Photon hits (e.g. generic prefix),
      // query once more qualified with the English country name.
      if (countryCode && countryEntry && osmMatches.length < 3) {
        const extra = await fetchPhotonCityMatches(
          `${qTrimmed} ${countryEntry.nameEn}`,
          countryCode,
        );
        const existingKeys = new Set(
          osmMatches.map(
            (m) => `${m.city.toLowerCase()}|${m.countryCode ?? ""}`,
          ),
        );
        for (const item of extra) {
          const k = `${item.city.toLowerCase()}|${item.countryCode ?? ""}`;
          if (!existingKeys.has(k)) {
            existingKeys.add(k);
            osmMatches.push(item);
          }
        }
      }

      if (osmMatches.length === 0) {
        osmMatches = await fetchNominatimCityMatches(qTrimmed, countryCode);
      }

      if (placeSearchCache.size >= GEOCODE_CACHE_MAX_ENTRIES) {
        const oldestKey = placeSearchCache.keys().next().value;
        if (oldestKey) placeSearchCache.delete(oldestKey);
      }
      placeSearchCache.set(cacheKey, {
        expiresAt: now + PLACE_SEARCH_CACHE_TTL_MS,
        results: osmMatches,
      });
    } catch {
      osmMatches = [];
    }
  }

  const seen = new Set(
    dbMatches.map(
      (m) => `${m.city.toLowerCase()}|${(m.countryCode ?? "").toUpperCase()}`,
    ),
  );
  const merged = [...dbMatches];
  for (const item of osmMatches) {
    const key = `${item.city.toLowerCase()}|${(item.countryCode ?? "").toUpperCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
  }
  return merged.slice(0, limit);
}

const BOUNDARY_FAILURE_CACHE_TTL_MS = 20 * 1000;
const NOMINATIM_MIN_INTERVAL_MS = 900;
let nominatimQueueTail: Promise<void> = Promise.resolve();
let lastNominatimRequestAt = 0;

function scheduleNominatimRequest<T>(task: () => Promise<T>): Promise<T> {
  const run = nominatimQueueTail.then(async () => {
    const elapsed = Date.now() - lastNominatimRequestAt;
    if (elapsed < NOMINATIM_MIN_INTERVAL_MS) {
      await new Promise((resolve) =>
        setTimeout(resolve, NOMINATIM_MIN_INTERVAL_MS - elapsed),
      );
    }
    lastNominatimRequestAt = Date.now();
    return task();
  });
  nominatimQueueTail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function computeRingBbox(rings: unknown): {
  bbox: readonly [number, number, number, number];
  area: number;
  centerLng: number;
  centerLat: number;
} | null {
  if (!Array.isArray(rings) || rings.length === 0) return null;
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  const visit = (node: unknown) => {
    if (!Array.isArray(node)) return;
    if (
      node.length >= 2 &&
      typeof node[0] === "number" &&
      typeof node[1] === "number"
    ) {
      if (node[0] < minLng) minLng = node[0];
      if (node[0] > maxLng) maxLng = node[0];
      if (node[1] < minLat) minLat = node[1];
      if (node[1] > maxLat) maxLat = node[1];
      return;
    }
    for (const child of node) visit(child);
  };
  visit(rings);
  if (!Number.isFinite(minLng) || !Number.isFinite(minLat)) return null;
  return {
    bbox: [minLng, minLat, maxLng, maxLat],
    area: Math.max(0, maxLng - minLng) * Math.max(0, maxLat - minLat),
    centerLng: (minLng + maxLng) / 2,
    centerLat: (minLat + maxLat) / 2,
  };
}

function sanitizeCityGeometryAndBbox(
  geometry: { type: "Polygon" | "MultiPolygon"; coordinates: unknown },
  rawBbox: readonly [number, number, number, number] | null,
): {
  geometry: { type: "Polygon" | "MultiPolygon"; coordinates: unknown };
  bbox: readonly [number, number, number, number] | null;
} {
  if (
    geometry.type !== "MultiPolygon" ||
    !Array.isArray(geometry.coordinates)
  ) {
    const polyStats = computeRingBbox(geometry.coordinates);
    return {
      geometry,
      bbox: polyStats?.bbox ?? rawBbox,
    };
  }

  const wholeStats = computeRingBbox(geometry.coordinates);
  if (
    !wholeStats ||
    (wholeStats.bbox[2] - wholeStats.bbox[0] <= 2.5 &&
      wholeStats.bbox[3] - wholeStats.bbox[1] <= 2.5)
  ) {
    return {
      geometry,
      bbox: wholeStats?.bbox ?? rawBbox,
    };
  }

  // Drop tiny far-off island polygons (e.g. Ogasawara islands under Tokyo Metropolis)
  // so both the highlight outline and fitBounds stay focused on the main urban area.
  const parts = geometry.coordinates
    .map((poly) => ({
      poly,
      stats: computeRingBbox(poly),
    }))
    .filter((entry) => entry.stats !== null);

  if (parts.length === 0) {
    return { geometry, bbox: rawBbox };
  }

  const mainPart = parts.reduce((best, cur) =>
    cur.stats!.area > best.stats!.area ? cur : best,
  );
  const kept = parts
    .filter(
      (entry) =>
        Math.abs(entry.stats!.centerLng - mainPart.stats!.centerLng) <= 1.2 &&
        Math.abs(entry.stats!.centerLat - mainPart.stats!.centerLat) <= 1.2,
    )
    .map((entry) => entry.poly);

  const nextCoords = kept.length > 0 ? kept : [mainPart.poly];
  const nextGeometry = {
    type: "MultiPolygon" as const,
    coordinates: nextCoords,
  };
  const nextStats = computeRingBbox(nextCoords);
  return {
    geometry: nextGeometry,
    bbox: nextStats?.bbox ?? mainPart.stats!.bbox,
  };
}

function isPolygonGeometry(
  geojson?: NominatimItem["geojson"],
): geojson is { type: "Polygon" | "MultiPolygon"; coordinates: unknown } {
  return (
    Boolean(geojson) &&
    (geojson?.type === "Polygon" || geojson?.type === "MultiPolygon")
  );
}

function pickBestNominatimPolygonItem(
  items: NominatimItem[],
): NominatimItem | undefined {
  const polygonItems = items.filter((item) => isPolygonGeometry(item.geojson));
  if (polygonItems.length === 0) return items[0];

  const priorityRank = (item: NominatimItem): number => {
    const kind = (item.addresstype ?? item.type ?? "").toLowerCase();
    const isRelation = item.osm_type === "relation" ? 0 : 10;
    if (
      kind === "city" ||
      kind === "municipality" ||
      kind === "county" ||
      kind === "town"
    ) {
      return isRelation;
    }
    if (kind === "administrative" || kind === "district") {
      return isRelation + 2;
    }
    return isRelation + 5;
  };

  return [...polygonItems].sort((a, b) => priorityRank(a) - priorityRank(b))[0];
}

async function queryNominatimPolygon(url: URL): Promise<{
  item: NominatimItem | undefined;
  bbox: readonly [number, number, number, number] | null;
}> {
  return scheduleNominatimRequest(async () => {
    const response = await fetch(url.toString(), {
      headers: {
        "User-Agent": "AnzaBook/1.0 (https://anzabook.id)",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return { item: undefined, bbox: null };
    const payload = (await response.json()) as NominatimItem[];
    if (!Array.isArray(payload) || payload.length === 0) {
      return { item: undefined, bbox: null };
    }
    const best = pickBestNominatimPolygonItem(payload);
    return {
      item: best,
      bbox: parseNominatimBbox(best?.boundingbox),
    };
  });
}

export async function fetchCityBoundaryGeoJson(
  query: SpotBoundaryQuery,
): Promise<CityBoundaryCacheEntry["data"]> {
  const countryCode = query.countryCode.trim().toUpperCase();
  const kind = query.kind ?? "city";
  const city = query.city?.trim() ?? "";
  const countryEntry = findCountryByCode(countryCode);
  const cacheKey = `${kind}:${countryCode}:${city.toLowerCase()}`;
  const now = Date.now();
  const cached = cityBoundaryCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  let data: CityBoundaryCacheEntry["data"] | null = null;

  if (process.env.NODE_ENV !== "test") {
    try {
      if (kind === "country") {
        const url = new URL("https://nominatim.openstreetmap.org/search");
        url.searchParams.set("format", "jsonv2");
        url.searchParams.set("polygon_geojson", "1");
        url.searchParams.set("polygon_threshold", "0.008");
        url.searchParams.set("countrycodes", countryCode.toLowerCase());
        url.searchParams.set(
          "country",
          countryEntry?.nameEn ?? countryEntry?.nameId ?? countryCode,
        );
        url.searchParams.set("limit", "3");

        const { item, bbox } = await queryNominatimPolygon(url);
        if (item && isPolygonGeometry(item.geojson)) {
          data = {
            geojson: {
              type: "FeatureCollection",
              features: [
                {
                  type: "Feature",
                  properties: { countryCode },
                  geometry: item.geojson,
                },
              ],
            },
            bbox: bbox ?? countryEntry?.bbox ?? null,
            fallback: false,
          };
        } else {
          data = {
            geojson: { type: "FeatureCollection", features: [] },
            bbox: bbox ?? countryEntry?.bbox ?? null,
            fallback: true,
          };
        }
      } else {
        const buildCityUrl = (searchTerm: string) => {
          const url = new URL("https://nominatim.openstreetmap.org/search");
          url.searchParams.set("format", "jsonv2");
          url.searchParams.set("polygon_geojson", "1");
          url.searchParams.set("polygon_threshold", "0.008");
          url.searchParams.set("addressdetails", "1");
          url.searchParams.set("countrycodes", countryCode.toLowerCase());
          url.searchParams.set("q", searchTerm);
          url.searchParams.set("limit", "3");
          return url;
        };

        let { item, bbox } = await queryNominatimPolygon(buildCityUrl(city));
        if (!item || !isPolygonGeometry(item.geojson)) {
          const countryQualifier =
            countryEntry?.nameEn ?? countryEntry?.nameId ?? countryCode;
          const retry = await queryNominatimPolygon(
            buildCityUrl(`${city}, ${countryQualifier}`),
          );
          if (retry.item && isPolygonGeometry(retry.item.geojson)) {
            item = retry.item;
            bbox = retry.bbox ?? bbox;
          } else if (!bbox && retry.bbox) {
            bbox = retry.bbox;
          }
        }

        if (item && isPolygonGeometry(item.geojson)) {
          const sanitized = sanitizeCityGeometryAndBbox(item.geojson, bbox);
          data = {
            geojson: {
              type: "FeatureCollection",
              features: [
                {
                  type: "Feature",
                  properties: { city, countryCode },
                  geometry: sanitized.geometry,
                },
              ],
            },
            bbox: sanitized.bbox,
            fallback: false,
          };
        } else if (bbox) {
          // Never render a synthetic rectangle fallback; preserve bbox for fitBounds only.
          data = {
            geojson: { type: "FeatureCollection", features: [] },
            bbox,
            fallback: true,
          };
        }
      }
    } catch {
      data = null;
    }
  }

  if (kind === "city" && city) {
    const dataSpanLng = data?.bbox ? data.bbox[2] - data.bbox[0] : 0;
    const dataSpanLat = data?.bbox ? data.bbox[3] - data.bbox[1] : 0;
    const needsUrbanTightening =
      !data || !data.bbox || dataSpanLng > 0.55 || dataSpanLat > 0.55;

    if (needsUrbanTightening) {
      const matchingSpots = await db
        .select({
          latitude: readingSpots.latitude,
          longitude: readingSpots.longitude,
        })
        .from(readingSpots)
        .where(
          and(
            eq(readingSpots.status, "published"),
            eq(readingSpots.countryCode, countryCode),
            inArray(
              sql`lower(${readingSpots.city})`,
              expandSpotCityFilterValues(city).map((c) => c.toLowerCase()),
            ),
          ),
        )
        .limit(50);

      if (matchingSpots.length > 0) {
        const lats = matchingSpots.map((s) => s.latitude);
        const lngs = matchingSpots.map((s) => s.longitude);
        const spotsSpanLng = Math.max(...lngs) - Math.min(...lngs);
        const spotsSpanLat = Math.max(...lats) - Math.min(...lats);

        if (!data) {
          const pad = 0.08;
          data = {
            geojson: { type: "FeatureCollection", features: [] },
            bbox: [
              Math.min(...lngs) - pad,
              Math.min(...lats) - pad,
              Math.max(...lngs) + pad,
              Math.max(...lats) + pad,
            ],
            fallback: true,
          };
        } else if (
          matchingSpots.length >= 2 &&
          spotsSpanLng <= 0.45 &&
          spotsSpanLat <= 0.45
        ) {
          // Tighten sea-heavy administrative polygons (e.g. DKI Jakarta incl. Kepulauan Seribu)
          // to the urban spot bounds so icons uncluster cleanly without panning into open water.
          data = {
            ...data,
            bbox: [
              Math.min(...lngs) - 0.05,
              Math.min(...lats) - 0.04,
              Math.max(...lngs) + 0.05,
              Math.max(...lats) + 0.04,
            ],
          };
        }
      }
    }
  }

  if (!data) {
    data = {
      geojson: { type: "FeatureCollection", features: [] },
      bbox: kind === "country" ? (countryEntry?.bbox ?? null) : null,
      fallback: true,
    };
  }

  if (cityBoundaryCache.size >= GEOCODE_CACHE_MAX_ENTRIES) {
    const oldestKey = cityBoundaryCache.keys().next().value;
    if (oldestKey) cityBoundaryCache.delete(oldestKey);
  }
  cityBoundaryCache.set(cacheKey, {
    expiresAt:
      now +
      (data.fallback ? BOUNDARY_FAILURE_CACHE_TTL_MS : BOUNDARY_CACHE_TTL_MS),
    data,
  });

  return data;
}

export async function geocodeIndonesiaLocation(
  query: GeocodeSpotsQuery,
): Promise<SpotGeocodeResultDto[]> {
  const countryCode = query.countryCode?.trim().toLowerCase();
  const cacheKey = `${countryCode ?? "global"}:${query.q.toLowerCase()}`;
  const now = Date.now();
  const cached = geocodeCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.results;
  }

  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");
    if (countryCode) {
      url.searchParams.set("countrycodes", countryCode);
    }
    url.searchParams.set("accept-language", "id,en");
    url.searchParams.set("limit", "5");
    url.searchParams.set("q", query.q);

    const response = await fetch(url.toString(), {
      headers: {
        "User-Agent": "AnzaBook/1.0 (https://anzabook.id)",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      return [];
    }

    const payload = (await response.json()) as NominatimItem[];
    if (!Array.isArray(payload)) {
      return [];
    }

    const results: SpotGeocodeResultDto[] = [];
    for (const item of payload) {
      const latitude = Number(item.lat);
      const longitude = Number(item.lon);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        continue;
      }

      const addr = item.address ?? {};
      const city =
        addr.city ||
        addr.town ||
        addr.county ||
        addr.municipality ||
        addr.state ||
        addr.country ||
        "Lokasi";
      const district =
        addr.city_district || addr.suburb || addr.village || null;
      const province = addr.state ?? null;
      const displayName = item.display_name?.trim() || city;

      const matchedCountry =
        findCountryByCode(addr.country_code) ??
        findCountryByNameOrCode(addr.country);
      const resolvedCode =
        matchedCountry?.code ??
        addr.country_code?.toUpperCase() ??
        query.countryCode?.toUpperCase() ??
        "ID";
      const resolvedCountryName =
        matchedCountry?.nameId ?? addr.country ?? "Indonesia";

      results.push({
        displayName,
        address: addr.road ? `${addr.road}, ${displayName}` : displayName,
        district,
        city,
        province,
        countryCode: resolvedCode,
        country: resolvedCountryName,
        latitude,
        longitude,
      });
    }

    if (geocodeCache.size >= GEOCODE_CACHE_MAX_ENTRIES) {
      const oldestKey = geocodeCache.keys().next().value;
      if (oldestKey) geocodeCache.delete(oldestKey);
    }
    geocodeCache.set(cacheKey, {
      expiresAt: now + GEOCODE_CACHE_TTL_MS,
      results,
    });

    return results;
  } catch {
    return [];
  }
}
