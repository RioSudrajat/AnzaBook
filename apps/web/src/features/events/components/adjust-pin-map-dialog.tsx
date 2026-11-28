import * as React from "react";
import type { GeoJSONSource, Map as MapLibreMap, Marker } from "maplibre-gl";
import {
  AlertCircle,
  Loader2,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import { haversineDistanceMeters } from "@starter/shared/validators/community";
import { Button } from "@/components/ui/button";
import { loadPositronMapStyle } from "@/features/spots/map-style";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";

interface AdjustPinMapDialogProps {
  open: boolean;
  onClose: () => void;
  sourceLat: number;
  sourceLng: number;
  currentLat: number;
  currentLng: number;
  onSave: (lat: number, lng: number) => void;
}

const RADIUS_SOURCE_ID = "adjust-pin-radius";
const RADIUS_FILL_LAYER_ID = "adjust-pin-radius-fill";
const RADIUS_LINE_LAYER_ID = "adjust-pin-radius-line";
const MAX_PIN_RADIUS_METERS = 1000;

function createCircleGeoJson(
  centerLng: number,
  centerLat: number,
  radiusMeters: number,
  steps = 64,
) {
  const coords: [number, number][] = [];
  const latRad = (centerLat * Math.PI) / 180;
  const metersPerDegLat = 111_320;
  const metersPerDegLng = Math.max(1, 111_320 * Math.cos(latRad));

  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * 2 * Math.PI;
    const dLat = (radiusMeters * Math.sin(angle)) / metersPerDegLat;
    const dLng = (radiusMeters * Math.cos(angle)) / metersPerDegLng;
    coords.push([centerLng + dLng, centerLat + dLat]);
  }

  return {
    type: "FeatureCollection" as const,
    features: [
      {
        type: "Feature" as const,
        geometry: {
          type: "Polygon" as const,
          coordinates: [coords],
        },
        properties: {},
      },
    ],
  };
}

function buildSourceAnchorElement(): HTMLElement {
  const el = document.createElement("div");
  el.title = "Titik awal alamat";
  el.setAttribute("aria-hidden", "true");
  el.style.width = "12px";
  el.style.height = "12px";
  el.style.borderRadius = "9999px";
  el.style.backgroundColor = "#181512";
  el.style.border = "2.5px solid #FAF8F5";
  el.style.boxShadow = "0 2px 6px rgba(0, 0, 0, 0.35)";
  return el;
}

function prefersReducedMotion(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function AdjustPinMapDialog({
  open,
  onClose,
  sourceLat,
  sourceLng,
  currentLat,
  currentLng,
  onSave,
}: AdjustPinMapDialogProps) {
  useBodyScrollLock(open);

  if (!open) return null;

  return (
    <AdjustPinMapBody
      key={`${sourceLat}:${sourceLng}:${currentLat}:${currentLng}`}
      onClose={onClose}
      sourceLat={sourceLat}
      sourceLng={sourceLng}
      currentLat={currentLat}
      currentLng={currentLng}
      onSave={onSave}
    />
  );
}

function AdjustPinMapBody({
  onClose,
  sourceLat,
  sourceLng,
  currentLat,
  currentLng,
  onSave,
}: Omit<AdjustPinMapDialogProps, "open">) {
  const initialLat = currentLat || sourceLat;
  const initialLng = currentLng || sourceLng;

  const [pinLat, setPinLat] = React.useState(initialLat);
  const [pinLng, setPinLng] = React.useState(initialLng);
  const [mapState, setMapState] = React.useState<
    "loading" | "ready" | "fallback"
  >("loading");

  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const mapRef = React.useRef<MapLibreMap | null>(null);
  const anchorMarkerRef = React.useRef<Marker | null>(null);
  const titleId = React.useId();

  const distance = Math.round(
    haversineDistanceMeters(sourceLat, sourceLng, pinLat, pinLng),
  );
  const isOutOfRange = distance > MAX_PIN_RADIUS_METERS;

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [onClose]);

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let loadedOnce = false;

    async function initMap() {
      const testCanvas = document.createElement("canvas");
      const hasWebGL = Boolean(
        testCanvas.getContext("webgl2") || testCanvas.getContext("webgl"),
      );

      if (!hasWebGL) {
        if (!cancelled) setMapState("fallback");
        return;
      }

      try {
        const [maplibregl, workerUrlModule, style] = await Promise.all([
          import("maplibre-gl"),
          import("maplibre-gl/dist/maplibre-gl-worker.mjs?url"),
          loadPositronMapStyle(),
          import("maplibre-gl/dist/maplibre-gl.css"),
        ]);

        if (cancelled || !containerRef.current) return;

        if (workerUrlModule?.default) {
          maplibregl.setWorkerUrl(workerUrlModule.default);
        }

        const map = new maplibregl.Map({
          container: containerRef.current,
          style,
          center: [initialLng, initialLat],
          zoom: 16,
          minZoom: 12,
          maxZoom: 18,
          scrollZoom: true,
          attributionControl: { compact: true },
        });

        mapRef.current = map;

        const syncRadiusOverlay = (outOfRange: boolean) => {
          const data = createCircleGeoJson(
            sourceLng,
            sourceLat,
            MAX_PIN_RADIUS_METERS,
          );
          const source = map.getSource(RADIUS_SOURCE_ID) as
            GeoJSONSource | undefined;
          if (source) {
            source.setData(data);
          } else {
            map.addSource(RADIUS_SOURCE_ID, { type: "geojson", data });
          }

          const strokeColor = outOfRange ? "#EF4444" : "#2563EB";
          const fillColor = outOfRange
            ? "rgba(239, 68, 68, 0.08)"
            : "rgba(37, 99, 235, 0.08)";

          if (!map.getLayer(RADIUS_FILL_LAYER_ID)) {
            map.addLayer({
              id: RADIUS_FILL_LAYER_ID,
              type: "fill",
              source: RADIUS_SOURCE_ID,
              paint: { "fill-color": fillColor },
            });
          } else {
            map.setPaintProperty(RADIUS_FILL_LAYER_ID, "fill-color", fillColor);
          }

          if (!map.getLayer(RADIUS_LINE_LAYER_ID)) {
            map.addLayer({
              id: RADIUS_LINE_LAYER_ID,
              type: "line",
              source: RADIUS_SOURCE_ID,
              paint: {
                "line-color": strokeColor,
                "line-width": 2,
                "line-dasharray": [3, 2],
              },
            });
          } else {
            map.setPaintProperty(
              RADIUS_LINE_LAYER_ID,
              "line-color",
              strokeColor,
            );
          }
        };

        map.on("load", () => {
          if (cancelled) return;
          loadedOnce = true;
          syncRadiusOverlay(
            haversineDistanceMeters(
              sourceLat,
              sourceLng,
              initialLat,
              initialLng,
            ) > MAX_PIN_RADIUS_METERS,
          );
          anchorMarkerRef.current = new maplibregl.Marker({
            element: buildSourceAnchorElement(),
            anchor: "center",
          })
            .setLngLat([sourceLng, sourceLat])
            .addTo(map);
          setMapState("ready");
        });

        map.on("move", () => {
          if (cancelled) return;
          const center = map.getCenter();
          const nextLat = Number(center.lat.toFixed(6));
          const nextLng = Number(center.lng.toFixed(6));
          setPinLat(nextLat);
          setPinLng(nextLng);
          if (map.isStyleLoaded() && map.getLayer(RADIUS_LINE_LAYER_ID)) {
            const outOfRange =
              haversineDistanceMeters(sourceLat, sourceLng, nextLat, nextLng) >
              MAX_PIN_RADIUS_METERS;
            syncRadiusOverlay(outOfRange);
          }
        });

        map.on("error", () => {
          if (!cancelled && !loadedOnce) setMapState("fallback");
        });
      } catch {
        if (!cancelled) setMapState("fallback");
      }
    }

    void initMap();

    return () => {
      cancelled = true;
      if (anchorMarkerRef.current) {
        anchorMarkerRef.current.remove();
        anchorMarkerRef.current = null;
      }
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [initialLat, initialLng, sourceLat, sourceLng]);

  const handleResetToSource = () => {
    setPinLat(sourceLat);
    setPinLng(sourceLng);
    const map = mapRef.current;
    if (!map) return;
    if (prefersReducedMotion()) {
      map.jumpTo({ center: [sourceLng, sourceLat], zoom: 16 });
    } else {
      map.easeTo({ center: [sourceLng, sourceLat], zoom: 16, duration: 280 });
    }
  };

  const handleZoom = (delta: number) => {
    const map = mapRef.current;
    if (!map) return;
    const nextZoom = Math.max(12, Math.min(18, map.getZoom() + delta));
    if (prefersReducedMotion()) {
      map.jumpTo({ zoom: nextZoom });
    } else {
      map.zoomTo(nextZoom, { duration: 200 });
    }
  };

  const handleSave = () => {
    if (isOutOfRange) return;
    onSave(pinLat, pinLng);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-xs animate-in fade-in duration-150"
      style={{ overscrollBehavior: "contain" }}
    >
      <div
        data-lenis-prevent
        className="relative flex h-[86vh] max-h-[640px] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card text-foreground shadow-2xl"
        style={{ overscrollBehavior: "contain" }}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5 bg-card">
          <div className="flex items-center gap-2">
            <MapPin
              className="size-5 text-[var(--color-accent)]"
              aria-hidden="true"
            />
            <h2 id={titleId} className="font-serif text-base font-bold">
              Sesuaikan Pin Lokasi
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup peta penyesuaian pin"
            className="flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="relative flex-1 overflow-hidden bg-[#EDEAE2]">
          <div
            ref={containerRef}
            role="region"
            aria-label="Peta interaktif penyesuaian pin acara"
            className="size-full focus-visible:outline-2 focus-visible:outline-ring"
          />

          {mapState === "loading" && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#EDEAE2]/85">
              <div className="inline-flex items-center gap-2 rounded-lg border border-border bg-card/95 px-4 py-2 text-xs font-mono shadow-sm">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>Memuat peta lokasi...</span>
              </div>
            </div>
          )}

          {mapState === "fallback" && (
            <div className="absolute inset-0 flex items-center justify-center bg-muted/40 p-6 text-center">
              <div className="max-w-sm rounded-xl border border-border bg-card p-5 space-y-2 shadow-sm">
                <p className="text-sm font-semibold text-foreground">
                  Peta WebGL tidak tersedia
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Koordinat awal alamat ({sourceLat.toFixed(5)},{" "}
                  {sourceLng.toFixed(5)}) siap digunakan tanpa penggeseran pin.
                </p>
              </div>
            </div>
          )}

          {/* Fixed Center Pin Crosshair */}
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <div className="relative flex items-center justify-center">
              <div
                className={`size-10 rounded-full border-2 flex items-center justify-center shadow-lg transition-colors ${
                  isOutOfRange
                    ? "border-red-500 bg-red-500/20"
                    : "border-[#181512] bg-[#FAF8F5]/80"
                }`}
              >
                <div
                  className={`size-3 rounded-full ${
                    isOutOfRange ? "bg-red-500" : "bg-[var(--color-accent)]"
                  }`}
                />
              </div>
              <div
                className={`absolute -bottom-8 whitespace-nowrap rounded-md px-2.5 py-0.5 text-[11px] font-mono font-medium shadow-md border ${
                  isOutOfRange
                    ? "bg-red-600 text-white border-red-500"
                    : "bg-[#181512] text-[#FAF8F5] border-white/15"
                }`}
              >
                {distance === 0
                  ? "Alamat Sumber (0 m)"
                  : `${distance} m dari alamat`}
              </div>
            </div>
          </div>

          <div className="pointer-events-none absolute top-3.5 left-1/2 -translate-x-1/2 z-10 px-3 max-w-full">
            <div className="rounded-full border border-border/80 bg-background/90 px-3.5 py-1.5 text-[11px] sm:text-xs font-medium text-foreground backdrop-blur-md shadow-md whitespace-nowrap">
              Geser peta untuk menyesuaikan titik temu (maks. 1 km)
            </div>
          </div>

          <div className="absolute bottom-4 right-4 z-10 flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleResetToSource}
              aria-label="Kembali ke titik awal alamat"
              title="Kembali ke titik awal alamat"
              className="flex size-10 items-center justify-center rounded-lg border border-border bg-card/95 text-foreground hover:bg-muted shadow-md cursor-pointer backdrop-blur-sm"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
            </button>
            {mapState === "ready" && (
              <div className="flex flex-col overflow-hidden rounded-lg border border-border bg-card/95 shadow-md backdrop-blur-sm">
                <button
                  type="button"
                  onClick={() => handleZoom(1)}
                  aria-label="Perbesar peta"
                  title="Perbesar peta"
                  className="flex size-10 items-center justify-center text-foreground hover:bg-muted border-b border-border cursor-pointer"
                >
                  <Plus className="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => handleZoom(-1)}
                  aria-label="Perkecil peta"
                  title="Perkecil peta"
                  className="flex size-10 items-center justify-center text-foreground hover:bg-muted cursor-pointer"
                >
                  <Minus className="size-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-border bg-card px-5 py-3.5">
          <div className="text-xs text-muted-foreground">
            {isOutOfRange ? (
              <span className="text-[var(--color-error)] flex items-center gap-1.5 font-medium">
                <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                Jarak melebihi batas 1 km ({distance} m). Geser mendekat ke
                alamat awal.
              </span>
            ) : (
              <span className="font-mono">
                Koordinat pin: {pinLat.toFixed(5)}, {pinLng.toFixed(5)} (
                {distance} m)
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="min-h-10 text-xs cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              disabled={isOutOfRange}
              className="min-h-10 bg-[var(--color-accent)] text-[var(--color-accent-ink)] text-xs font-semibold px-5 hover:opacity-90 cursor-pointer"
            >
              Simpan Pin
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
