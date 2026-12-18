import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type {
  SpotCategory,
  SpotFacilitiesDto,
  SpotNoiseLevel,
  SpotPriceRange,
  SpotSource,
  SpotVerifiedBadge,
} from "@starter/shared/types";
import curatedSpotsJson from "./seeds/reading-spots.json" with { type: "json" };
import * as schema from "./schema";

type SeedSpotJson = {
  slug: string;
  name: string;
  category: SpotCategory;
  description?: string | null;
  address: string;
  district?: string | null;
  city: string;
  province: string;
  latitude: number;
  longitude: number;
  googleMapsUrl?: string | null;
  googlePlaceId?: string | null;
  instagramHandle?: string | null;
  websiteUrl?: string | null;
  openingHoursText?: string | null;
  priceRange: SpotPriceRange;
  noiseLevel: SpotNoiseLevel;
  facilities: SpotFacilitiesDto;
  coverUrl?: string | null;
  source: SpotSource;
  externalSourceId?: string | null;
  verifiedBadge: SpotVerifiedBadge;
};

const CALENDAR_BY_CITY: Record<string, string> = {
  jakarta: "klub-baca-anzabook",
  bandung: "lingkar-aksara-bandung",
  yogyakarta: "kolektif-literasi-merdeka",
};

const SPOT_CALENDAR_LINKS: Record<string, string> = {
  "post-santa-jakarta": "klub-baca-anzabook",
  "baca-di-tebet-jakarta": "klub-baca-anzabook",
  "kineruku-bandung": "lingkar-aksara-bandung",
  "the-room-19-bandung": "lingkar-aksara-bandung",
  "ruang-baca-kolektif-merdeka-jogja": "kolektif-literasi-merdeka",
  "buku-akik-yogyakarta": "kolektif-literasi-merdeka",
};

function loadCuratedSpotSeeds(): SeedSpotJson[] {
  return curatedSpotsJson as SeedSpotJson[];
}

/**
 * Idempotently seeds 100+ curated Indonesian reading spots and links verified
 * community_calendars without overwriting live ratings, bookmark counts, or
 * admin-closed spot status.
 */
export async function seedSpots(
  db: NodePgDatabase<typeof schema>,
): Promise<void> {
  const curatedSeeds = loadCuratedSpotSeeds();

  const calendars = await db
    .select({
      id: schema.communityCalendars.id,
      slug: schema.communityCalendars.slug,
    })
    .from(schema.communityCalendars);

  const calendarIdBySlug = new Map(calendars.map((c) => [c.slug, c.id]));
  const rows: Array<typeof schema.readingSpots.$inferInsert> = [];

  for (const item of curatedSeeds) {
    const calendarSlug =
      SPOT_CALENDAR_LINKS[item.slug] ??
      (item.verifiedBadge === "partner"
        ? CALENDAR_BY_CITY[item.city.toLowerCase()]
        : undefined);
    const linkedCalendarId = calendarSlug
      ? (calendarIdBySlug.get(calendarSlug) ?? null)
      : null;

    rows.push({
      slug: item.slug,
      name: item.name,
      category: item.category,
      description: item.description ?? null,
      address: item.address,
      district: item.district ?? null,
      city: item.city,
      province: item.province,
      latitude: item.latitude,
      longitude: item.longitude,
      googleMapsUrl: item.googleMapsUrl ?? null,
      googlePlaceId: item.googlePlaceId ?? null,
      instagramHandle: item.instagramHandle ?? null,
      websiteUrl: item.websiteUrl ?? null,
      openingHoursText: item.openingHoursText ?? null,
      priceRange: item.priceRange,
      noiseLevel: item.noiseLevel,
      facilities: item.facilities ?? {},
      coverUrl: item.coverUrl ?? null,
      source: item.source,
      externalSourceId: item.externalSourceId ?? null,
      linkedBranchId: null,
      linkedCalendarId,
      status: "published",
      verifiedBadge: item.verifiedBadge,
    });
  }

  const chunkSize = 50;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    await db
      .insert(schema.readingSpots)
      .values(chunk)
      .onConflictDoUpdate({
        target: schema.readingSpots.slug,
        set: {
          linkedCalendarId: sql`COALESCE(${schema.readingSpots.linkedCalendarId}, excluded.linked_calendar_id)`,
        },
      });
  }
}
