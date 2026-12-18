import { findCountryByCode } from "@starter/shared/geo/countries";
import { getCityBoundary } from "./api";
import type { SpotBoundaryGeoJson } from "./types";

export type CountryBoundaryResult = {
  countryCode: string;
  bbox: [number, number, number, number];
  geojson: SpotBoundaryGeoJson | null;
};

let cachedCountriesFc: GeoJSON.FeatureCollection | null = null;
let loadingCountriesPromise: Promise<GeoJSON.FeatureCollection | null> | null =
  null;

function countGeoJsonVertices(features: readonly GeoJSON.Feature[]): number {
  let total = 0;
  const visitRing = (coords: unknown) => {
    if (!Array.isArray(coords)) return;
    if (coords.length > 0 && typeof coords[0] === "number") {
      total += 1;
      return;
    }
    for (const child of coords) {
      visitRing(child);
    }
  };
  for (const feature of features) {
    const geom = feature.geometry as { coordinates?: unknown } | null;
    if (geom?.coordinates) visitRing(geom.coordinates);
  }
  return total;
}

async function loadWorldCountriesGeoJson(): Promise<GeoJSON.FeatureCollection | null> {
  if (cachedCountriesFc) return cachedCountriesFc;
  if (!loadingCountriesPromise) {
    loadingCountriesPromise = Promise.all([
      import("world-atlas/countries-50m.json"),
      import("topojson-client"),
    ])
      .then(([atlasModule, topoModule]) => {
        const topology = (atlasModule.default ?? atlasModule) as unknown as {
          type: "Topology";
          objects: { countries: unknown };
        };
        const converted = topoModule.feature(
          topology as never,
          topology.objects.countries as never,
        ) as unknown as GeoJSON.FeatureCollection;
        cachedCountriesFc = converted;
        return converted;
      })
      .catch(() => null);
  }
  return loadingCountriesPromise;
}

/**
 * Resolves a country's real polygon boundary (from bundled Natural Earth world-atlas 50m,
 * falling back to OSM Nominatim country polygons for micro-states/coarse islands) plus
 * bounding box so MapLibre can fit and temporarily highlight any selected country.
 * Never returns synthetic rectangular boxes.
 */
export async function getCountryBoundaryFeature(
  rawCode: string,
): Promise<CountryBoundaryResult | null> {
  const entry = findCountryByCode(rawCode);
  if (!entry) return null;

  const fallbackBbox: [number, number, number, number] = [
    entry.bbox[0],
    entry.bbox[1],
    entry.bbox[2],
    entry.bbox[3],
  ];

  const fc = await loadWorldCountriesGeoJson();
  const normalizedNumeric = entry.numericId.padStart(3, "0");
  const matched = fc?.features?.length
    ? fc.features.filter(
        (item) => String(item.id ?? "").padStart(3, "0") === normalizedNumeric,
      )
    : [];

  // For missing micro-states or very coarse polygons at 50m (e.g. Singapore 9 vertices),
  // prefer the crisp OSM administrative country polygon via the cached backend proxy.
  const vertexCount = countGeoJsonVertices(matched);
  if (matched.length === 0 || vertexCount < 25) {
    try {
      const osmCountry = await getCityBoundary({
        countryCode: entry.code,
        kind: "country",
      });
      if (osmCountry?.geojson?.features?.length) {
        return {
          countryCode: entry.code,
          bbox: osmCountry.bbox ?? fallbackBbox,
          geojson: osmCountry.geojson,
        };
      }
    } catch {
      // Fall back to 50m polygon below if offline.
    }
  }

  if (matched.length === 0) {
    return {
      countryCode: entry.code,
      bbox: fallbackBbox,
      geojson: null,
    };
  }

  return {
    countryCode: entry.code,
    bbox: fallbackBbox,
    geojson: {
      type: "FeatureCollection",
      features: matched as unknown as SpotBoundaryGeoJson["features"],
    },
  };
}
