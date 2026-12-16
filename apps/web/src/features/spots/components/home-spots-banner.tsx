import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Globe2, MapPin, Star, X } from "lucide-react";
import {
  DEFAULT_COUNTRY_CODE,
  findCountryByCode,
} from "@starter/shared/geo/countries";
import { SPOT_CATEGORY_LABELS, formatDistanceMeters } from "../spots-helpers";
import { useSpots, useViewerRegion } from "../hooks";
import type { ReadingSpotSummaryDto } from "../types";
import {
  ReadingSpotsMap,
  type MapBoundsPadding,
  type MapBoundsRequest,
} from "./reading-spots-map";

const EMPTY_SPOTS: ReadingSpotSummaryDto[] = [];

const HOME_SPOTS_BOUNDS_PADDING = (w: number): MapBoundsPadding =>
  w < 640
    ? { top: 58, right: 44, bottom: 14, left: 12 }
    : { top: 82, right: 56, bottom: 20, left: 24 };

/**
 * Compact, uncluttered Home & Landing map card positioned above Buletin Mingguan.
 * Auto-detects viewer country, shows real spot count + "Buka Peta" CTA in header,
 * omits any persistent footer or mobile city pills, and reveals a floating pin
 * preview only when a marker is actively selected.
 */
export const HomeSpotsBanner = memo(function HomeSpotsBanner() {
  const { data: viewerRegion } = useViewerRegion();
  const [selectedSlug, setSelectedSlug] = useState("");

  const activeCountryCode =
    viewerRegion?.countryCode?.trim().toUpperCase() || DEFAULT_COUNTRY_CODE;
  const countryEntry = findCountryByCode(activeCountryCode);
  const countryLabel =
    viewerRegion?.country || countryEntry?.nameId || "Indonesia";
  const countryBounds = countryEntry?.bbox ?? null;

  const mountedCountryRef = useRef(activeCountryCode);
  const boundsSeqRef = useRef(0);
  const [regionBoundsRequest, setRegionBoundsRequest] =
    useState<MapBoundsRequest | null>(null);

  useEffect(() => {
    if (activeCountryCode === mountedCountryRef.current || !countryBounds) {
      return;
    }
    mountedCountryRef.current = activeCountryCode;
    boundsSeqRef.current += 1;
    setRegionBoundsRequest({
      bounds: [
        countryBounds[0],
        countryBounds[1],
        countryBounds[2],
        countryBounds[3],
      ],
      maxZoom: 12,
      seq: boundsSeqRef.current,
    });
  }, [activeCountryCode, countryBounds]);

  const {
    data: spotsResponse,
    isPending,
    isFetching,
  } = useSpots({
    countryCode: activeCountryCode,
    lat: viewerRegion.latitude,
    lng: viewerRegion.longitude,
    sort: "nearest",
    limit: 1000,
  });

  const spots = spotsResponse?.data ?? EMPTY_SPOTS;
  const totalMatches = spotsResponse?.meta?.total ?? spots.length;
  const isTruncated = spots.length > 0 && spots.length < totalMatches;
  const selectedSpot = spots.find((item) => item.slug === selectedSlug) ?? null;

  const initialCenter = useMemo(
    () => ({
      lat: viewerRegion.latitude,
      lng: viewerRegion.longitude,
      zoom: activeCountryCode === "ID" ? 4 : viewerRegion.zoom || 4,
    }),
    [
      viewerRegion.latitude,
      viewerRegion.longitude,
      viewerRegion.zoom,
      activeCountryCode,
    ],
  );

  return (
    <section
      aria-labelledby="home-spots-heading"
      className="relative overflow-hidden rounded-2xl border border-border/80 bg-card shadow-xs"
    >
      <div className="relative h-[175px] w-full sm:h-[300px]">
        <ReadingSpotsMap
          cacheKey="home-spots-banner"
          spots={spots}
          selectedSpotSlug={selectedSpot?.slug ?? ""}
          initialCenter={initialCenter}
          initialBounds={countryBounds}
          boundsPadding={HOME_SPOTS_BOUNDS_PADDING}
          boundsRequest={regionBoundsRequest}
          onSelectSpot={(slug) => setSelectedSlug(slug)}
          isFetching={isFetching}
          showLegend={false}
          scrollZoom={false}
          compactControls
          bottomControlsOffsetClass="bottom-2.5 sm:bottom-3"
        />

        <div className="pointer-events-none absolute inset-x-2.5 top-2.5 z-10 flex items-start justify-between gap-2 sm:inset-x-4 sm:top-4">
          <div className="pointer-events-auto min-w-0 max-w-[66%] sm:max-w-sm rounded-lg sm:rounded-xl border border-foreground/10 bg-card/90 px-2 py-1.5 sm:px-3 sm:py-2 shadow-md backdrop-blur-md">
            <div className="flex flex-wrap items-center gap-1 sm:gap-2">
              <h2
                id="home-spots-heading"
                className="font-serif text-xs sm:text-lg font-bold leading-tight tracking-tight text-foreground"
              >
                Peta Sudut Baca
              </h2>
              <span className="inline-flex items-center gap-0.5 sm:gap-1 rounded-full border border-border bg-background/80 px-1.5 py-0.5 sm:px-2 font-mono text-[9px] sm:text-[11px] text-muted-foreground">
                <Globe2
                  className="size-2.5 sm:size-3 shrink-0"
                  aria-hidden="true"
                />
                <span className="truncate max-w-[78px] sm:max-w-none">
                  {countryLabel}
                </span>
              </span>
            </div>
            <p className="mt-0.5 truncate font-mono text-[9.5px] sm:text-xs text-muted-foreground">
              {isPending && totalMatches === 0
                ? "Memuat titik sudut baca..."
                : isTruncated
                  ? `Menampilkan ${spots.length} dari ${totalMatches} sudut baca di ${countryLabel}`
                  : totalMatches > 0
                    ? `${totalMatches} titik sudut baca di ${countryLabel}`
                    : `Jelajahi kafe buku, perpus & TBM di ${countryLabel}`}
            </p>
          </div>

          <Link
            to="/spots"
            search={{ countryCode: activeCountryCode }}
            className="pointer-events-auto inline-flex h-8 sm:h-auto sm:min-h-10 shrink-0 items-center gap-1 sm:gap-1.5 rounded-lg sm:rounded-xl bg-[var(--color-accent)] px-2.5 sm:px-3.5 text-[10.5px] sm:text-xs font-semibold text-[var(--color-accent-ink)] shadow-md transition-[filter] hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span>Buka Peta</span>
            <ArrowRight className="size-3 sm:size-3.5" aria-hidden="true" />
          </Link>
        </div>

        {selectedSpot && (
          <div
            role="region"
            aria-label={`Pratinjau ${selectedSpot.name}`}
            className="pointer-events-auto absolute bottom-3 left-3 right-16 z-10 max-w-sm rounded-xl border border-foreground/15 bg-card/95 p-3 text-card-foreground shadow-lg backdrop-blur-md"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] uppercase tracking-wide text-muted-foreground">
                  <span>{SPOT_CATEGORY_LABELS[selectedSpot.category]}</span>
                  <span>·</span>
                  <span>{selectedSpot.city}</span>
                  {typeof selectedSpot.distanceMeters === "number" && (
                    <>
                      <span>·</span>
                      <span>
                        {formatDistanceMeters(selectedSpot.distanceMeters)}
                      </span>
                    </>
                  )}
                </div>
                <p className="mt-0.5 truncate font-serif text-sm font-bold text-foreground">
                  {selectedSpot.name}
                </p>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-amber-600 dark:text-amber-400">
                    <Star className="size-3 fill-current" aria-hidden="true" />
                    <span>
                      {selectedSpot.ratingCount > 0
                        ? selectedSpot.ratingAvg.toFixed(1)
                        : "Baru"}
                    </span>
                  </span>
                  <Link
                    to="/spots"
                    search={{
                      spot: selectedSpot.slug,
                      countryCode:
                        selectedSpot.countryCode ?? activeCountryCode,
                      city: selectedSpot.city,
                      lat: selectedSpot.latitude,
                      lng: selectedSpot.longitude,
                      z: 14,
                    }}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-foreground px-2.5 py-1 text-[11px] font-semibold text-background hover:opacity-90"
                  >
                    <MapPin className="size-3" aria-hidden="true" />
                    <span>Detail Spot</span>
                  </Link>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedSlug("")}
                aria-label="Tutup pratinjau spot"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
});
