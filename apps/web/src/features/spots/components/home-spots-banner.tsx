import { useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Crosshair,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSpotCities, useSpots } from "../hooks";
import {
  buildGoogleMapsPlaceUrl,
  formatDistanceMeters,
  formatSpotCategory,
  isWithinIndonesiaBbox,
  resolveCityCameraTarget,
} from "../spots-helpers";
import { INDONESIA_CITY_PRESETS, INDONESIA_DEFAULT_VIEW } from "../types";
import { useSpotRegion } from "../use-spot-region";
import {
  ReadingSpotsMap,
  type MapCameraRequest,
  type MapCoordinates,
} from "./reading-spots-map";
import { SpotCategoryIcon } from "./spot-category-icon";

export function HomeSpotsBanner() {
  const [savedRegion, setSavedRegion] = useSpotRegion();
  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [selectedSlug, setSelectedSlug] = useState<string>("");
  const [userLocation, setUserLocation] = useState<MapCoordinates | null>(() =>
    savedRegion.source === "geolocation"
      ? { lat: savedRegion.lat, lng: savedRegion.lng }
      : null,
  );
  const [cameraRequest, setCameraRequest] = useState<MapCameraRequest | null>(
    null,
  );
  const cameraSeqRef = useRef(0);

  const activeCity = savedRegion.city || "Jakarta";
  const isGeolocationRegion = savedRegion.source === "geolocation";

  const { data: spotsResponse, isFetching } = useSpots({
    city: isGeolocationRegion ? undefined : activeCity,
    lat: savedRegion.lat,
    lng: savedRegion.lng,
    sort: isGeolocationRegion ? "nearest" : "popular",
    limit: 60,
  });

  const { data: citiesData } = useSpotCities();

  const spots = useMemo(() => spotsResponse?.data ?? [], [spotsResponse?.data]);
  const totalMatches = spotsResponse?.meta?.total ?? spots.length;

  const selectedSpot = useMemo(
    () => spots.find((item) => item.slug === selectedSlug) ?? null,
    [selectedSlug, spots],
  );

  const cityCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of citiesData ?? []) {
      map.set(row.city.toLowerCase(), row.count);
    }
    return map;
  }, [citiesData]);

  const requestCameraMove = (lat: number, lng: number, zoom: number) => {
    cameraSeqRef.current += 1;
    setCameraRequest({ lat, lng, zoom, seq: cameraSeqRef.current });
  };

  const handleSelectCity = (cityName: string) => {
    setGeoError(null);
    setSelectedSlug("");
    const target = resolveCityCameraTarget(cityName);
    if (!target) return;
    setSavedRegion({
      city: target.city,
      lat: target.lat,
      lng: target.lng,
      zoom: target.zoom,
      source: "preset",
    });
    requestCameraMove(target.lat, target.lng, target.zoom);
  };

  const handleUseMyLocation = () => {
    if (
      typeof navigator === "undefined" ||
      !("geolocation" in navigator) ||
      typeof navigator.geolocation.getCurrentPosition !== "function"
    ) {
      setGeoError("Peramban tidak mendukung geolokasi.");
      return;
    }

    setIsLocating(true);
    setGeoError(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setIsLocating(false);
        const lat = Number(position.coords.latitude.toFixed(5));
        const lng = Number(position.coords.longitude.toFixed(5));
        if (!isWithinIndonesiaBbox(lat, lng)) {
          const fallback = INDONESIA_DEFAULT_VIEW;
          setGeoError("Posisi di luar wilayah Indonesia. Menampilkan Jakarta.");
          setSavedRegion({
            city: fallback.city,
            lat: fallback.lat,
            lng: fallback.lng,
            zoom: fallback.zoom,
            source: "preset",
          });
          requestCameraMove(fallback.lat, fallback.lng, fallback.zoom);
          return;
        }
        setUserLocation({ lat, lng });
        setSelectedSlug("");
        setSavedRegion({
          city: "Lokasiku",
          lat,
          lng,
          zoom: 13,
          source: "geolocation",
        });
        requestCameraMove(lat, lng, 13);
      },
      () => {
        setIsLocating(false);
        setGeoError("Izin lokasi ditolak. Pilih kota di peta atau menu kota.");
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 },
    );
  };

  const overlaySurface =
    "border border-border/80 bg-background/90 text-foreground shadow-[0_8px_24px_-6px_rgba(24,20,16,0.22)] backdrop-blur-md";

  return (
    <section
      aria-labelledby="home-spots-heading"
      className="relative w-full h-[380px] sm:h-[420px] rounded-2xl border border-border overflow-hidden bg-muted/30"
    >
      <ReadingSpotsMap
        spots={spots}
        selectedSpotSlug={selectedSlug}
        userLocation={userLocation}
        initialCenter={{
          lat: savedRegion.lat,
          lng: savedRegion.lng,
          zoom: savedRegion.zoom,
        }}
        cameraRequest={cameraRequest}
        onSelectSpot={(slug) =>
          setSelectedSlug((prev) => (prev === slug ? "" : slug))
        }
        isLocating={isLocating}
        isFetching={isFetching}
        showLegend={false}
        scrollZoom={false}
        bottomControlsOffsetClass="bottom-4"
      />

      {/* Top Overlay: Title, Count, and City Switcher */}
      <div className="pointer-events-none absolute top-3.5 inset-x-3.5 z-10 flex flex-col items-start gap-2 pr-14 sm:pr-0">
        <div
          className={`pointer-events-auto inline-flex flex-wrap items-center gap-2 rounded-xl px-3.5 py-2 max-w-full ${overlaySurface}`}
        >
          <h2
            id="home-spots-heading"
            className="font-serif text-base sm:text-lg font-bold tracking-tight text-foreground leading-tight"
          >
            Sudut Baca di sekitar {activeCity}
          </h2>
          <span className="rounded-md border border-border bg-[var(--color-paper-2)] px-2 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
            {totalMatches} titik
          </span>
        </div>

        <div
          role="group"
          aria-label="Pilih kota sudut baca"
          className="pointer-events-auto flex max-w-full items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none"
        >
          {INDONESIA_CITY_PRESETS.map((preset) => {
            const count = cityCounts.get(preset.city.toLowerCase());
            const isSelected =
              !isGeolocationRegion &&
              activeCity.toLowerCase() === preset.city.toLowerCase();
            return (
              <button
                key={preset.city}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleSelectCity(preset.city)}
                className={`min-h-9 shrink-0 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer backdrop-blur-md shadow-xs focus-visible:outline-2 focus-visible:outline-ring ${
                  isSelected
                    ? "border-foreground bg-foreground text-background font-semibold"
                    : "border-border/80 bg-background/90 text-foreground hover:bg-background"
                }`}
              >
                <span>{preset.city}</span>
                {typeof count === "number" && (
                  <span className="ml-1 font-mono text-[10px] opacity-75">
                    ({count})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {geoError && (
          <p
            role="status"
            className={`pointer-events-auto rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--color-error)] ${overlaySurface}`}
          >
            {geoError}
          </p>
        )}
      </div>

      {/* Bottom-Left Overlay: Primary Map Actions */}
      <div className="pointer-events-none absolute bottom-4 left-3.5 right-16 z-10 flex flex-col items-start gap-2.5">
        {selectedSpot && (
          <div
            className={`pointer-events-auto w-full max-w-sm rounded-xl p-3 flex items-start justify-between gap-3 ${overlaySurface}`}
          >
            <div className="min-w-0 space-y-1">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-mono text-muted-foreground">
                <SpotCategoryIcon
                  category={selectedSpot.category}
                  className="size-3 shrink-0"
                />
                <span>
                  {formatSpotCategory(selectedSpot.category)} ·{" "}
                  {selectedSpot.city}
                  {selectedSpot.distanceMeters
                    ? ` · ${formatDistanceMeters(selectedSpot.distanceMeters)}`
                    : ""}
                </span>
              </p>
              <h3 className="font-serif text-sm font-bold text-foreground truncate">
                {selectedSpot.name}
              </h3>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Link
                  to="/spots"
                  search={{
                    spot: selectedSpot.slug,
                    lat: selectedSpot.latitude,
                    lng: selectedSpot.longitude,
                    z: 15,
                  }}
                  className="text-xs font-semibold text-[var(--color-accent-text)] hover:underline"
                >
                  Lihat Detail
                </Link>
                <span className="text-muted-foreground text-xs" aria-hidden>
                  ·
                </span>
                <a
                  href={buildGoogleMapsPlaceUrl(selectedSpot)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-foreground hover:underline"
                >
                  <span>Profil Maps</span>
                  <ExternalLink className="size-3" aria-hidden="true" />
                </a>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedSlug("")}
              aria-label="Tutup pratinjau titik sudut baca"
              className="size-8 shrink-0 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <Button
            asChild
            className="min-h-11 bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:opacity-90 font-semibold text-xs shadow-lg"
          >
            <Link
              to="/spots"
              search={{
                city: isGeolocationRegion ? undefined : activeCity,
                lat: savedRegion.lat,
                lng: savedRegion.lng,
                z: isGeolocationRegion ? 13 : savedRegion.zoom,
              }}
            >
              <MapPin className="size-4" aria-hidden="true" />
              <span>Buka Peta Sudut Baca</span>
            </Link>
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={handleUseMyLocation}
            disabled={isLocating}
            className={`min-h-11 text-xs cursor-pointer ${overlaySurface}`}
          >
            {isLocating ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Crosshair className="size-4" aria-hidden="true" />
            )}
            <span>
              {isLocating ? "Mencari Lokasi..." : "Gunakan Lokasi Saya"}
            </span>
          </Button>

          {userLocation && (
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[11px] font-mono ${overlaySurface}`}
            >
              <Navigation className="size-3 text-blue-600" aria-hidden="true" />
              <span>Pin lokasimu aktif</span>
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
