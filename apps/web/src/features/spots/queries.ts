import { queryOptions } from "@tanstack/react-query";
import {
  checkNearbyDuplicateSpots,
  getCityBoundary,
  getSpotBySlug,
  getViewerRegion,
  listMySpotActivity,
  listSpotCities,
  listSpotCountries,
  listSpotPins,
  listSpotReviews,
  listSpots,
  searchSpotPlaces,
} from "./api";
import type { ListSpotsQueryInput, NearbyCheckQueryInput } from "./types";

export const spotKeys = {
  all: ["spots"] as const,
  lists: () => [...spotKeys.all, "list"] as const,
  list: (params: ListSpotsQueryInput) => [...spotKeys.lists(), params] as const,
  pins: (params: ListSpotsQueryInput) =>
    [...spotKeys.all, "pins", params] as const,
  cities: (countryCode?: string) =>
    [...spotKeys.all, "cities", countryCode ?? "ALL"] as const,
  countries: () => [...spotKeys.all, "countries"] as const,
  viewerRegion: () => [...spotKeys.all, "viewer-region"] as const,
  placeSearch: (params: {
    q: string;
    countryCode?: string;
    kind?: "city" | "country" | "all";
  }) => [...spotKeys.all, "place-search", params] as const,
  cityBoundary: (city: string, countryCode?: string, bbox?: string) =>
    [
      ...spotKeys.all,
      "city-boundary",
      city,
      countryCode ?? "",
      bbox ?? "",
    ] as const,
  details: () => [...spotKeys.all, "detail"] as const,
  detail: (slug: string) => [...spotKeys.details(), slug] as const,
  reviewsAll: (slug: string) => [...spotKeys.all, "reviews", slug] as const,
  reviews: (slug: string, params: { limit?: number; offset?: number } = {}) =>
    [...spotKeys.reviewsAll(slug), params] as const,
  mine: () => [...spotKeys.all, "mine"] as const,
  nearbyCheck: (params: NearbyCheckQueryInput) =>
    [...spotKeys.all, "nearby-check", params] as const,
};

export function spotsListQuery(params: ListSpotsQueryInput = {}) {
  return queryOptions({
    queryKey: spotKeys.list(params),
    queryFn: ({ signal }) => listSpots(params, signal),
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    refetchOnWindowFocus: false,
  });
}

export function spotPinsQuery(params: ListSpotsQueryInput = {}) {
  return queryOptions({
    queryKey: spotKeys.pins(params),
    queryFn: ({ signal }) => listSpotPins(params, signal),
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    refetchOnWindowFocus: false,
  });
}

export function spotCitiesQuery(countryCode?: string) {
  return queryOptions({
    queryKey: spotKeys.cities(countryCode),
    queryFn: ({ signal }) => listSpotCities(countryCode, signal),
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    refetchOnWindowFocus: false,
  });
}

export function spotCountriesQuery() {
  return queryOptions({
    queryKey: spotKeys.countries(),
    queryFn: ({ signal }) => listSpotCountries(signal),
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    refetchOnWindowFocus: false,
  });
}

export function viewerRegionQuery() {
  return queryOptions({
    queryKey: spotKeys.viewerRegion(),
    queryFn: ({ signal }) => getViewerRegion(signal),
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    refetchOnWindowFocus: false,
  });
}

export function spotPlaceSearchQuery(params: {
  q: string;
  countryCode?: string;
  kind?: "city" | "country" | "all";
  limit?: number;
}) {
  return queryOptions({
    queryKey: spotKeys.placeSearch(params),
    queryFn: ({ signal }) => searchSpotPlaces(params, signal),
    enabled: params.q.trim().length >= 2,
    staleTime: 5 * 60_000,
  });
}

export function spotCityBoundaryQuery(params: {
  city: string;
  countryCode?: string;
  bbox?: string;
}) {
  return queryOptions({
    queryKey: spotKeys.cityBoundary(
      params.city,
      params.countryCode,
      params.bbox,
    ),
    queryFn: ({ signal }) => getCityBoundary(params, signal),
    enabled: Boolean(params.city.trim()),
    staleTime: 30 * 60_000,
  });
}

export function spotDetailQuery(slug: string) {
  return queryOptions({
    queryKey: spotKeys.detail(slug),
    queryFn: ({ signal }) => getSpotBySlug(slug, signal),
    enabled: Boolean(slug.trim()),
    staleTime: 60_000,
  });
}

export function spotReviewsQuery(
  slug: string,
  params: { limit?: number; offset?: number } = {},
) {
  return queryOptions({
    queryKey: spotKeys.reviews(slug, params),
    queryFn: ({ signal }) => listSpotReviews(slug, params, signal),
    enabled: Boolean(slug.trim()),
    staleTime: 30_000,
  });
}

export function mySpotsActivityQuery() {
  return queryOptions({
    queryKey: spotKeys.mine(),
    queryFn: ({ signal }) => listMySpotActivity(signal),
    staleTime: 30_000,
  });
}

export function nearbySpotCheckQuery(
  params: NearbyCheckQueryInput,
  enabled = true,
) {
  return queryOptions({
    queryKey: spotKeys.nearbyCheck(params),
    queryFn: ({ signal }) => checkNearbyDuplicateSpots(params, signal),
    enabled:
      enabled && Number.isFinite(params.lat) && Number.isFinite(params.lng),
    staleTime: 15_000,
  });
}
