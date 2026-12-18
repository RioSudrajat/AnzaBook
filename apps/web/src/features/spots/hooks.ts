import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  DEFAULT_COUNTRY_CODE,
  findCountryByCode,
  inferCountryCodeFromTimezone,
} from "@starter/shared/geo/countries";
import {
  deleteMySpotReview,
  geocodeSpotLocation,
  reportSpotOrReview,
  submitReadingSpot,
  toggleSpotBookmark,
  upsertMySpotReview,
} from "./api";
import {
  mySpotsActivityQuery,
  nearbySpotCheckQuery,
  spotCitiesQuery,
  spotCityBoundaryQuery,
  spotCountriesQuery,
  spotDetailQuery,
  spotKeys,
  spotPinsQuery,
  spotPlaceSearchQuery,
  spotReviewsQuery,
  spotsListQuery,
  viewerRegionQuery,
} from "./queries";
import type {
  CreateSpotReportInput,
  CreateSpotSubmissionInput,
  ListSpotsQueryInput,
  ListSpotsResponseDto,
  NearbyCheckQueryInput,
  ReadingSpotDetailDto,
  UpsertSpotReviewInput,
} from "./types";

export function useSpots(params: ListSpotsQueryInput = {}) {
  return useQuery({
    ...spotsListQuery(params),
    placeholderData: keepPreviousData,
  });
}

export function useSpotPins(params: ListSpotsQueryInput = {}) {
  return useQuery({
    ...spotPinsQuery(params),
    placeholderData: keepPreviousData,
  });
}

export function useSpotCities(countryCode?: string) {
  return useQuery(spotCitiesQuery(countryCode));
}

export function useSpotCountries() {
  return useQuery(spotCountriesQuery());
}

export function useViewerRegion() {
  const query = useQuery(viewerRegionQuery());

  const tzCountryCode =
    typeof window !== "undefined"
      ? inferCountryCodeFromTimezone(
          Intl.DateTimeFormat().resolvedOptions().timeZone,
        )
      : null;

  const fallbackEntry =
    findCountryByCode(tzCountryCode ?? DEFAULT_COUNTRY_CODE) ??
    findCountryByCode(DEFAULT_COUNTRY_CODE)!;

  const data = query.data
    ? query.data.source === "default" && tzCountryCode
      ? {
          countryCode: fallbackEntry.code,
          country: fallbackEntry.nameId,
          city: null as string | null,
          latitude: fallbackEntry.lat,
          longitude: fallbackEntry.lng,
          bbox: fallbackEntry.bbox,
          zoom: fallbackEntry.code === "ID" ? 5 : 4,
          source: "timezone" as const,
        }
      : {
          ...query.data,
          zoom: query.data.countryCode === "ID" ? 5 : 4,
        }
    : {
        countryCode: fallbackEntry.code,
        country: fallbackEntry.nameId,
        city: null as string | null,
        latitude: fallbackEntry.lat,
        longitude: fallbackEntry.lng,
        bbox: fallbackEntry.bbox,
        zoom: fallbackEntry.code === "ID" ? 5 : 4,
        source: tzCountryCode ? ("timezone" as const) : ("default" as const),
      };

  return {
    ...query,
    data,
  };
}

export function useSpotPlaceSearch(params: {
  q: string;
  countryCode?: string;
  kind?: "city" | "country" | "all";
  limit?: number;
}) {
  return useQuery({
    ...spotPlaceSearchQuery(params),
    placeholderData: keepPreviousData,
  });
}

export function useCityBoundary(params: {
  city: string;
  countryCode?: string;
  bbox?: string;
}) {
  return useQuery(spotCityBoundaryQuery(params));
}

export function useSpotDetail(slug: string) {
  return useQuery(spotDetailQuery(slug));
}

export function useToggleSpotBookmark() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (slug: string) => toggleSpotBookmark(slug),
    onMutate: async (slug) => {
      await queryClient.cancelQueries({ queryKey: spotKeys.all });

      const previousLists = queryClient.getQueriesData<ListSpotsResponseDto>({
        queryKey: spotKeys.lists(),
      });
      const previousDetail =
        queryClient.getQueryData<ReadingSpotDetailDto | null>(
          spotKeys.detail(slug),
        );

      queryClient.setQueriesData<ListSpotsResponseDto>(
        { queryKey: spotKeys.lists() },
        (current) => {
          if (!current) return current;
          return {
            ...current,
            data: current.data.map((spot) => {
              if (spot.slug !== slug) return spot;
              const nextBookmarked = !spot.isBookmarked;
              return {
                ...spot,
                isBookmarked: nextBookmarked,
                bookmarkCount: Math.max(
                  0,
                  spot.bookmarkCount + (nextBookmarked ? 1 : -1),
                ),
              };
            }),
          };
        },
      );

      if (previousDetail) {
        const nextBookmarked = !previousDetail.isBookmarked;
        queryClient.setQueryData<ReadingSpotDetailDto>(spotKeys.detail(slug), {
          ...previousDetail,
          isBookmarked: nextBookmarked,
          bookmarkCount: Math.max(
            0,
            previousDetail.bookmarkCount + (nextBookmarked ? 1 : -1),
          ),
        });
      }

      return { previousLists, previousDetail };
    },
    onError: (_err, slug, context) => {
      if (!context) return;
      for (const [key, data] of context.previousLists) {
        queryClient.setQueryData(key, data);
      }
      if (context.previousDetail !== undefined) {
        queryClient.setQueryData(spotKeys.detail(slug), context.previousDetail);
      }
    },
    onSuccess: (result, slug) => {
      queryClient.setQueriesData<ListSpotsResponseDto>(
        { queryKey: spotKeys.lists() },
        (current) => {
          if (!current) return current;
          return {
            ...current,
            data: current.data.map((spot) =>
              spot.slug === slug
                ? {
                    ...spot,
                    isBookmarked: result.isBookmarked,
                    bookmarkCount: result.bookmarkCount,
                  }
                : spot,
            ),
          };
        },
      );
      queryClient.setQueryData<ReadingSpotDetailDto | null>(
        spotKeys.detail(slug),
        (current) =>
          current
            ? {
                ...current,
                isBookmarked: result.isBookmarked,
                bookmarkCount: result.bookmarkCount,
              }
            : current,
      );
    },
    onSettled: () => {
      return queryClient.invalidateQueries({ queryKey: spotKeys.mine() });
    },
  });
}

export function useSpotReviews(
  slug: string,
  params: { limit?: number; offset?: number } = {},
) {
  return useQuery(spotReviewsQuery(slug, params));
}

export function useUpsertSpotReview(slug: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: UpsertSpotReviewInput) =>
      upsertMySpotReview(slug, input),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: spotKeys.detail(slug) }),
        queryClient.invalidateQueries({ queryKey: spotKeys.reviewsAll(slug) }),
        queryClient.invalidateQueries({ queryKey: spotKeys.lists() }),
      ]),
  });
}

export function useDeleteSpotReview(slug: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => deleteMySpotReview(slug),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: spotKeys.detail(slug) }),
        queryClient.invalidateQueries({ queryKey: spotKeys.reviewsAll(slug) }),
        queryClient.invalidateQueries({ queryKey: spotKeys.lists() }),
      ]),
  });
}

export function useGeocodeSpot() {
  return useMutation({
    mutationFn: (q: string) => geocodeSpotLocation(q),
  });
}

export function useNearbySpotCheck(
  params: NearbyCheckQueryInput,
  enabled = true,
) {
  return useQuery(nearbySpotCheckQuery(params, enabled));
}

export function useSubmitReadingSpot() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateSpotSubmissionInput) => submitReadingSpot(input),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: spotKeys.mine() }),
        queryClient.invalidateQueries({ queryKey: spotKeys.lists() }),
        queryClient.invalidateQueries({ queryKey: spotKeys.cities() }),
      ]),
  });
}

export function useMySpotActivity(enabled = true) {
  return useQuery({
    ...mySpotsActivityQuery(),
    enabled,
  });
}

export function useReportSpot(slug: string) {
  return useMutation({
    mutationFn: (input: CreateSpotReportInput) =>
      reportSpotOrReview(slug, input),
  });
}
