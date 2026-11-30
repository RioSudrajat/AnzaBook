import { useEffect, useRef, useState } from "react";
import type {
  DataDrivenPropertyValueSpecification,
  GeoJSONSource,
  Map as MapLibreMap,
  MapMouseEvent,
  Marker,
  Popup,
} from "maplibre-gl";
import {
  Armchair,
  BookOpen,
  Coffee,
  Crosshair,
  Library,
  Loader2,
  LocateFixed,
  Minus,
  Plus,
  Search,
  Store,
} from "lucide-react";
import { loadPositronMapStyle } from "../map-style";
import {
  SPOT_CATEGORY_STYLES,
  calculateDistanceMeters,
  clampMapBounds,
  formatSpotCategory,
  spotsToGeoJson,
} from "../spots-helpers";
import type { ReadingSpotSummaryDto, SpotCategory } from "../types";

export type MapBoundsPayload = {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
  centerLat: number;
  centerLng: number;
  zoom: number;
};

export type MapCameraRequest = {
  lat: number;
  lng: number;
  zoom: number;
  seq: number;
};

export type MapCoordinates = {
  lat: number;
  lng: number;
};

type ReadingSpotsMapProps = {
  spots: ReadingSpotSummaryDto[];
  selectedSpotSlug?: string;
  userLocation?: MapCoordinates | null;
  initialCenter: { lat: number; lng: number; zoom: number };
  cameraRequest?: MapCameraRequest | null;
  onSelectSpot: (slug: string) => void;
  onViewportChange?: (bounds: MapBoundsPayload) => void;
  showSearchAreaButton?: boolean;
  onSearchThisArea?: () => void;
  onRequestMyLocation?: () => void;
  isLocating?: boolean;
  isFetching?: boolean;
  showLegend?: boolean;
  scrollZoom?: boolean;
  bottomControlsOffsetClass?: string;
};

const SOURCE_ID = "reading-spots";
const LAYER_CLUSTER_ID = "reading-spots-clusters";
const LAYER_CLUSTER_COUNT_ID = "reading-spots-cluster-count";
const LAYER_SELECTED_RING_ID = "reading-spots-selected-ring";
const LAYER_POINT_ID = "reading-spots-points";

// Lucide 24x24 vector stroke paths rendered synchronously into crisp 2x pin badges.
const CATEGORY_ICON_PATHS: Record<SpotCategory, readonly string[]> = {
  book_cafe: [
    "M10 2v2",
    "M14 2v2",
    "M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1",
    "M6 2v2",
  ],
  library: ["m16 6 4 14", "M12 6v14", "M8 8v12", "M4 4v16"],
  tbm: [
    "M12 7v14",
    "M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z",
  ],
  indie_bookstore: [
    "m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7",
    "M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8",
    "M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4",
    "M2 7h20",
    "M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7",
  ],
  reading_lounge: [
    "M19 9V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v3",
    "M3 16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z",
    "M5 18v2",
    "M19 18v2",
  ],
};

const LEGEND_ICON_COMPONENTS: Record<SpotCategory, typeof Coffee> = {
  book_cafe: Coffee,
  library: Library,
  tbm: BookOpen,
  indie_bookstore: Store,
  reading_lounge: Armchair,
};

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function createPinImageData(
  category: SpotCategory,
  variant: "default" | "selected",
): { width: number; height: number; data: Uint8Array } | null {
  const size = 72; // 36px CSS at pixelRatio 2
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const isSelected = variant === "selected";
  const pad = 6;
  const boxSize = size - pad * 2;
  const cornerRadius = 18;

  ctx.clearRect(0, 0, size, size);

  // Crisp subtle drop shadow + rounded-xl sidebar pill container
  ctx.save();
  ctx.shadowColor = isSelected
    ? "rgba(24, 21, 18, 0.36)"
    : "rgba(24, 21, 18, 0.22)";
  ctx.shadowBlur = isSelected ? 10 : 7;
  ctx.shadowOffsetY = 3;
  drawRoundedRectPath(ctx, pad, pad, boxSize, boxSize, cornerRadius);
  ctx.fillStyle = isSelected ? "#181512" : "#FAF8F5";
  ctx.fill();
  ctx.restore();

  drawRoundedRectPath(ctx, pad, pad, boxSize, boxSize, cornerRadius);
  ctx.lineWidth = isSelected ? 3 : 2.2;
  ctx.strokeStyle = isSelected ? "#F06A24" : "rgba(24, 21, 18, 0.26)";
  ctx.stroke();

  // Monochrome Lucide icon centered inside the pill
  const iconTargetSize = 32;
  const scale = iconTargetSize / 24;
  const offset = (size - iconTargetSize) / 2;
  ctx.save();
  ctx.translate(offset, offset);
  ctx.scale(scale, scale);
  ctx.strokeStyle = isSelected ? "#FAF8F5" : "#181512";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  for (const d of CATEGORY_ICON_PATHS[category]) {
    ctx.stroke(new Path2D(d));
  }
  ctx.restore();

  const img = ctx.getImageData(0, 0, size, size);
  return {
    width: size,
    height: size,
    data: new Uint8Array(img.data.buffer),
  };
}

function registerSpotPinImages(map: MapLibreMap) {
  const categories = Object.keys(CATEGORY_ICON_PATHS) as SpotCategory[];
  for (const category of categories) {
    for (const variant of ["default", "selected"] as const) {
      const id =
        variant === "selected"
          ? `spot-pin-${category}-selected`
          : `spot-pin-${category}`;
      if (map.hasImage(id)) continue;
      const rendered = createPinImageData(category, variant);
      if (rendered) {
        map.addImage(id, rendered, { pixelRatio: 2 });
      }
    }
  }
}

function buildUserLocationMarkerElement(): HTMLElement {
  const root = document.createElement("div");
  root.className = "anzabook-user-pin";
  root.setAttribute("aria-label", "Posisi Anda saat ini");
  root.title = "Posisi Anda";
  root.style.position = "relative";
  root.style.width = "24px";
  root.style.height = "24px";
  root.style.display = "flex";
  root.style.alignItems = "center";
  root.style.justifyContent = "center";
  root.style.pointerEvents = "none";

  const halo = document.createElement("span");
  halo.style.position = "absolute";
  halo.style.inset = "0";
  halo.style.borderRadius = "9999px";
  halo.style.backgroundColor = "rgba(37, 99, 235, 0.24)";
  halo.style.border = "1px solid rgba(37, 99, 235, 0.45)";

  const core = document.createElement("span");
  core.style.position = "relative";
  core.style.width = "12px";
  core.style.height = "12px";
  core.style.borderRadius = "9999px";
  core.style.backgroundColor = "#2563EB";
  core.style.border = "2.5px solid #FFFFFF";
  core.style.boxShadow = "0 2px 6px rgba(0, 0, 0, 0.35)";

  root.append(halo, core);
  return root;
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

function moveCamera(
  map: MapLibreMap,
  target: { center: [number, number]; zoom: number },
) {
  const current = map.getCenter();
  const distanceMeters = calculateDistanceMeters(
    current.lat,
    current.lng,
    target.center[1],
    target.center[0],
  );
  if (
    prefersReducedMotion() ||
    !map.isStyleLoaded() ||
    distanceMeters > 50_000
  ) {
    map.jumpTo({ center: target.center, zoom: target.zoom });
    return;
  }
  map.easeTo({
    center: target.center,
    zoom: target.zoom,
    duration: 360,
    essential: true,
  });
}

function buildSpotTooltipElement(
  name: string,
  categoryLabel: string,
): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.className = "anzabook-map-tooltip-body";

  const titleEl = document.createElement("div");
  titleEl.className = "anzabook-map-tooltip-title";
  titleEl.textContent = name;

  const metaEl = document.createElement("div");
  metaEl.className = "anzabook-map-tooltip-meta";
  metaEl.textContent = categoryLabel;

  wrapper.append(titleEl, metaEl);
  return wrapper;
}

function syncSpotsSourceAndLayers(
  map: MapLibreMap,
  spots: readonly ReadingSpotSummaryDto[],
  selectedSlug: string,
  force = false,
) {
  if (!force && !map.isStyleLoaded()) {
    return;
  }

  registerSpotPinImages(map);

  const geojson = spotsToGeoJson(spots);
  const existingSource = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;

  if (existingSource) {
    existingSource.setData(geojson);
  } else {
    map.addSource(SOURCE_ID, {
      type: "geojson",
      data: geojson,
      cluster: true,
      clusterMaxZoom: 9,
      clusterRadius: 48,
    });
  }

  const strokeColor = "#FAF6EE";
  const clusterFill = "#1E1B18";
  const clusterText = "#FAF6EE";

  if (!map.getLayer(LAYER_CLUSTER_ID)) {
    map.addLayer({
      id: LAYER_CLUSTER_ID,
      type: "circle",
      source: SOURCE_ID,
      filter: ["has", "point_count"],
      paint: {
        "circle-color": clusterFill,
        "circle-radius": ["step", ["get", "point_count"], 18, 10, 22, 30, 26],
        "circle-stroke-width": 2.5,
        "circle-stroke-color": strokeColor,
      },
    });
  }

  if (!map.getLayer(LAYER_CLUSTER_COUNT_ID)) {
    map.addLayer({
      id: LAYER_CLUSTER_COUNT_ID,
      type: "symbol",
      source: SOURCE_ID,
      filter: ["has", "point_count"],
      layout: {
        "text-field": ["get", "point_count_abbreviated"],
        "text-font": ["Noto Sans Regular"],
        "text-size": 12,
      },
      paint: {
        "text-color": clusterText,
      },
    });
  }

  if (!map.getLayer(LAYER_SELECTED_RING_ID)) {
    map.addLayer({
      id: LAYER_SELECTED_RING_ID,
      type: "circle",
      source: SOURCE_ID,
      filter: [
        "all",
        ["!", ["has", "point_count"]],
        ["==", ["get", "slug"], selectedSlug],
      ],
      paint: {
        "circle-radius": 24,
        "circle-color": "rgba(240, 106, 36, 0.14)",
        "circle-stroke-width": 1.5,
        "circle-stroke-color": "rgba(240, 106, 36, 0.65)",
      },
    });
  } else {
    map.setFilter(LAYER_SELECTED_RING_ID, [
      "all",
      ["!", ["has", "point_count"]],
      ["==", ["get", "slug"], selectedSlug],
    ]);
  }

  const iconImageExpr = [
    "concat",
    "spot-pin-",
    ["get", "category"],
    ["case", ["==", ["get", "slug"], selectedSlug], "-selected", ""],
  ] as DataDrivenPropertyValueSpecification<string>;

  const iconSizeExpr = [
    "case",
    ["==", ["get", "slug"], selectedSlug],
    1.08,
    ["==", ["get", "isPartner"], true],
    0.96,
    0.9,
  ] as DataDrivenPropertyValueSpecification<number>;

  if (!map.getLayer(LAYER_POINT_ID)) {
    map.addLayer({
      id: LAYER_POINT_ID,
      type: "symbol",
      source: SOURCE_ID,
      filter: ["!", ["has", "point_count"]],
      layout: {
        "icon-image": iconImageExpr,
        "icon-size": iconSizeExpr,
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
      },
    });
  } else {
    map.setLayoutProperty(LAYER_POINT_ID, "icon-image", iconImageExpr);
    map.setLayoutProperty(LAYER_POINT_ID, "icon-size", iconSizeExpr);
  }
}

export function ReadingSpotsMap({
  spots,
  selectedSpotSlug = "",
  userLocation = null,
  initialCenter,
  cameraRequest,
  onSelectSpot,
  onViewportChange,
  showSearchAreaButton = false,
  onSearchThisArea,
  onRequestMyLocation,
  isLocating = false,
  isFetching = false,
  showLegend = true,
  scrollZoom = true,
  bottomControlsOffsetClass = "bottom-4",
}: ReadingSpotsMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const maplibreRef = useRef<typeof import("maplibre-gl") | null>(null);
  const hoverPopupRef = useRef<Popup | null>(null);
  const userMarkerRef = useRef<Marker | null>(null);
  const [mapState, setMapState] = useState<"loading" | "ready" | "fallback">(
    "loading",
  );

  const spotsRef = useRef(spots);
  const selectedSlugRef = useRef(selectedSpotSlug);
  const onSelectSpotRef = useRef(onSelectSpot);
  const onViewportChangeRef = useRef(onViewportChange);
  const initialCenterRef = useRef(initialCenter);
  const scrollZoomRef = useRef(scrollZoom);
  const cameraRequestRef = useRef(cameraRequest);
  const appliedCameraSeqRef = useRef(0);

  useEffect(() => {
    spotsRef.current = spots;
    selectedSlugRef.current = selectedSpotSlug;
    onSelectSpotRef.current = onSelectSpot;
    onViewportChangeRef.current = onViewportChange;
    scrollZoomRef.current = scrollZoom;
    cameraRequestRef.current = cameraRequest;
  }, [
    spots,
    selectedSpotSlug,
    onSelectSpot,
    onViewportChange,
    scrollZoom,
    cameraRequest,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (scrollZoom) {
      map.scrollZoom.enable();
    } else {
      map.scrollZoom.disable();
    }
  }, [scrollZoom, mapState]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleWheel = (event: WheelEvent) => {
      // When embedded on Home (scrollZoom=false), normal vertical scroll must
      // pass cleanly to Lenis/page without jitter, while two-finger touchpad pinch
      // (ctrlKey=true in modern browsers) zooms the map around the cursor.
      if (scrollZoomRef.current || !event.ctrlKey) return;

      event.preventDefault();
      event.stopPropagation();

      const map = mapRef.current;
      if (!map) return;

      const rect = container.getBoundingClientRect();
      const point: [number, number] = [
        event.clientX - rect.left,
        event.clientY - rect.top,
      ];
      const deltaFactor = event.deltaMode === 1 ? 0.08 : 0.01;
      const nextZoom = Math.min(
        18,
        Math.max(4, map.getZoom() - event.deltaY * deltaFactor),
      );
      map.zoomTo(nextZoom, {
        duration: 0,
        around: map.unproject(point),
      });
    };

    container.addEventListener("wheel", handleWheel, {
      passive: false,
      capture: true,
    });
    return () => {
      container.removeEventListener("wheel", handleWheel, { capture: true });
    };
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let loadedOnce = false;
    let moveEndTimer: ReturnType<typeof setTimeout> | null = null;

    async function initMap() {
      const testCanvas = document.createElement("canvas");
      const hasWebGL = Boolean(
        testCanvas.getContext("webgl2") || testCanvas.getContext("webgl"),
      );

      if (!hasWebGL) {
        await Promise.resolve();
        if (!cancelled) {
          setMapState("fallback");
        }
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

        maplibreRef.current = maplibregl;
        const startCenter = initialCenterRef.current;

        const map = new maplibregl.Map({
          container: containerRef.current,
          style,
          center: [startCenter.lng, startCenter.lat],
          zoom: startCenter.zoom,
          minZoom: 4,
          maxZoom: 18,
          scrollZoom: scrollZoomRef.current,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          attributionControl: { compact: false },
        });
        map.touchZoomRotate.disableRotation();

        const hoverPopup = new maplibregl.Popup({
          closeButton: false,
          closeOnClick: false,
          offset: 18,
          className: "anzabook-map-tooltip",
        });

        mapRef.current = map;
        hoverPopupRef.current = hoverPopup;

        if (
          cameraRequestRef.current &&
          cameraRequestRef.current.seq > appliedCameraSeqRef.current
        ) {
          map.jumpTo({
            center: [
              cameraRequestRef.current.lng,
              cameraRequestRef.current.lat,
            ],
            zoom: cameraRequestRef.current.zoom,
          });
          appliedCameraSeqRef.current = cameraRequestRef.current.seq;
        }

        const handleSyncLayers = () => {
          if (cancelled || !mapRef.current) return;
          try {
            syncSpotsSourceAndLayers(
              map,
              spotsRef.current,
              selectedSlugRef.current,
              true,
            );
          } catch {
            // Style may still be initializing; subsequent load/spots effect will retry.
          }
        };

        map.on("load", () => {
          if (cancelled) return;
          loadedOnce = true;
          handleSyncLayers();
          setMapState("ready");
        });

        map.on("style.load", handleSyncLayers);

        map.on("error", () => {
          if (!cancelled && !loadedOnce) {
            setMapState("fallback");
          }
        });

        map.on("click", LAYER_CLUSTER_ID, (event: MapMouseEvent) => {
          const features = map.queryRenderedFeatures(event.point, {
            layers: [LAYER_CLUSTER_ID],
          });
          const cluster = features[0];
          if (!cluster) return;
          const clusterId = cluster.properties?.cluster_id as
            number | undefined;
          if (clusterId === undefined) return;
          const source = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
          if (!source) return;

          void source
            .getClusterExpansionZoom(clusterId)
            .then((zoom) => {
              if (cancelled || !mapRef.current) return;
              if (cluster.geometry.type !== "Point") return;
              const [lng, lat] = cluster.geometry.coordinates as [
                number,
                number,
              ];
              moveCamera(map, { center: [lng, lat], zoom });
            })
            .catch(() => {});
        });

        map.on("click", LAYER_POINT_ID, (event: MapMouseEvent) => {
          const features = map.queryRenderedFeatures(event.point, {
            layers: [LAYER_POINT_ID],
          });
          const slug = features[0]?.properties?.slug;
          if (typeof slug === "string" && slug.length > 0) {
            onSelectSpotRef.current(slug);
          }
        });

        map.on("mouseenter", LAYER_CLUSTER_ID, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", LAYER_CLUSTER_ID, () => {
          map.getCanvas().style.cursor = "";
        });

        map.on("mouseenter", LAYER_POINT_ID, (event: MapMouseEvent) => {
          map.getCanvas().style.cursor = "pointer";
          const features = map.queryRenderedFeatures(event.point, {
            layers: [LAYER_POINT_ID],
          });
          const feature = features[0];
          if (!feature || feature.geometry.type !== "Point") return;
          const rawName = feature.properties?.name;
          const rawCat = feature.properties?.category as
            SpotCategory | undefined;
          const isPartner = Boolean(feature.properties?.isPartner);
          if (typeof rawName !== "string" || !rawName) return;

          const catText =
            rawCat && rawCat in SPOT_CATEGORY_STYLES
              ? formatSpotCategory(rawCat)
              : "Sudut Baca";
          const metaText = isPartner ? `${catText} · Mitra AnzaBook` : catText;
          const [lng, lat] = feature.geometry.coordinates as [number, number];

          hoverPopup
            .setLngLat([lng, lat])
            .setDOMContent(buildSpotTooltipElement(rawName, metaText))
            .addTo(map);
        });

        map.on("mouseleave", LAYER_POINT_ID, () => {
          map.getCanvas().style.cursor = "";
          hoverPopup.remove();
        });

        map.on("moveend", () => {
          if (moveEndTimer) clearTimeout(moveEndTimer);
          moveEndTimer = setTimeout(() => {
            if (cancelled || !mapRef.current) return;
            const rawBounds = map.getBounds();
            const clamped = clampMapBounds({
              minLat: rawBounds.getSouth(),
              maxLat: rawBounds.getNorth(),
              minLng: rawBounds.getWest(),
              maxLng: rawBounds.getEast(),
            });
            const center = map.getCenter();
            onViewportChangeRef.current?.({
              ...clamped,
              centerLat: Math.max(-90, Math.min(90, center.lat)),
              centerLng: Math.max(-180, Math.min(180, center.lng)),
              zoom: map.getZoom(),
            });
          }, 300);
        });
      } catch {
        if (!cancelled) {
          setMapState("fallback");
        }
      }
    }

    void initMap();

    return () => {
      cancelled = true;
      appliedCameraSeqRef.current = 0;
      if (moveEndTimer) clearTimeout(moveEndTimer);
      if (userMarkerRef.current) {
        userMarkerRef.current.remove();
        userMarkerRef.current = null;
      }
      if (hoverPopupRef.current) {
        hoverPopupRef.current.remove();
        hoverPopupRef.current = null;
      }
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      maplibreRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    syncSpotsSourceAndLayers(map, spots, selectedSpotSlug);
  }, [spots, selectedSpotSlug]);

  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = maplibreRef.current;
    if (!map || !maplibregl) return;

    if (!userLocation) {
      if (userMarkerRef.current) {
        userMarkerRef.current.remove();
        userMarkerRef.current = null;
      }
      return;
    }

    if (userMarkerRef.current) {
      userMarkerRef.current.setLngLat([userLocation.lng, userLocation.lat]);
    } else {
      userMarkerRef.current = new maplibregl.Marker({
        element: buildUserLocationMarkerElement(),
        anchor: "center",
      })
        .setLngLat([userLocation.lng, userLocation.lat])
        .addTo(map);
    }
  }, [userLocation, mapState]);

  useEffect(() => {
    const map = mapRef.current;
    if (
      !map ||
      !cameraRequest ||
      cameraRequest.seq <= appliedCameraSeqRef.current
    ) {
      return;
    }
    appliedCameraSeqRef.current = cameraRequest.seq;
    moveCamera(map, {
      center: [cameraRequest.lng, cameraRequest.lat],
      zoom: cameraRequest.zoom,
    });
  }, [cameraRequest, mapState]);

  const handleZoomIn = () => {
    const map = mapRef.current;
    if (!map) return;
    const nextZoom = Math.min(18, map.getZoom() + 1);
    if (prefersReducedMotion()) {
      map.jumpTo({ zoom: nextZoom });
    } else {
      map.zoomTo(nextZoom, { duration: 220 });
    }
  };

  const handleZoomOut = () => {
    const map = mapRef.current;
    if (!map) return;
    const nextZoom = Math.max(4, map.getZoom() - 1);
    if (prefersReducedMotion()) {
      map.jumpTo({ zoom: nextZoom });
    } else {
      map.zoomTo(nextZoom, { duration: 220 });
    }
  };

  const floatingChromeClass =
    "border border-foreground/15 dark:border-white/15 bg-card/95 text-foreground shadow-[0_6px_20px_-6px_rgba(24,20,16,0.28)] backdrop-blur-sm";

  return (
    <div
      data-lenis-prevent={scrollZoom ? "" : undefined}
      style={{ contain: "layout paint" }}
      className={`relative size-full overflow-hidden bg-[#EDEAE2] ${
        scrollZoom ? "lg:shadow-[inset_12px_0_24px_-18px_rgba(0,0,0,0.22)]" : ""
      }`}
    >
      <div
        ref={containerRef}
        role="region"
        aria-label="Peta interaktif sudut baca"
        tabIndex={0}
        className="size-full focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-2px]"
      />

      {mapState === "loading" && (
        <div
          aria-live="polite"
          className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#EDEAE2]/85"
        >
          <div
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-mono ${floatingChromeClass}`}
          >
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            <span>Memuat peta interaktif...</span>
          </div>
        </div>
      )}

      {mapState === "fallback" && (
        <div
          role="region"
          aria-label="Fallback daftar sudut baca"
          className="absolute inset-0 flex items-center justify-center p-6 bg-[var(--color-paper-2)]"
        >
          <div className="max-w-md rounded-xl border border-border bg-background p-5 space-y-2.5 text-center shadow-sm">
            <h2 className="font-serif text-lg font-bold text-foreground">
              Peta WebGL tidak tersedia
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Perangkat atau peramban ini membatasi akselerasi WebGL. Kamu tetap
              dapat menjelajahi seluruh sudut baca lewat panel daftar dan
              membuka Profil Maps secara langsung.
            </p>
            <p className="font-mono text-xs text-muted-foreground">
              © OpenStreetMap contributors · OpenFreeMap
            </p>
          </div>
        </div>
      )}

      {showSearchAreaButton && mapState === "ready" && (
        <div className="pointer-events-none absolute top-4 inset-x-0 z-10 hidden lg:flex justify-center px-4">
          <button
            type="button"
            onClick={onSearchThisArea}
            className={`pointer-events-auto min-h-11 inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold hover:border-[var(--color-accent)] cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${floatingChromeClass}`}
          >
            <Search
              className="size-3.5 text-[var(--color-accent-text)]"
              aria-hidden="true"
            />
            <span>{isFetching ? "Memuat area..." : "Cari di area ini"}</span>
          </button>
        </div>
      )}

      {showLegend && (
        <div
          className={`hidden md:flex absolute left-4 ${bottomControlsOffsetClass} z-10 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3 py-1.5 text-[11px] font-mono max-w-lg ${floatingChromeClass}`}
          aria-label="Legenda kategori sudut baca"
        >
          {(
            Object.entries(SPOT_CATEGORY_STYLES) as Array<
              [SpotCategory, (typeof SPOT_CATEGORY_STYLES)[SpotCategory]]
            >
          ).map(([key, meta]) => {
            const Icon = LEGEND_ICON_COMPONENTS[key];
            return (
              <span key={key} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-flex size-5 items-center justify-center rounded-md border border-foreground/15 bg-background text-foreground shrink-0"
                  aria-hidden="true"
                >
                  <Icon className="size-3" strokeWidth={2} />
                </span>
                <span>{meta.shortLabel}</span>
              </span>
            );
          })}
          {userLocation && (
            <span className="inline-flex items-center gap-1.5 pl-2 border-l border-border">
              <span
                className="size-2.5 rounded-full bg-blue-600 ring-2 ring-white shrink-0"
                aria-hidden="true"
              />
              <span>Lokasiku</span>
            </span>
          )}
        </div>
      )}

      <div
        className={`absolute right-4 ${bottomControlsOffsetClass} z-10 flex flex-col gap-2`}
      >
        {onRequestMyLocation && (
          <button
            type="button"
            onClick={onRequestMyLocation}
            disabled={isLocating}
            aria-busy={isLocating}
            aria-label="Pusatkan ke lokasiku"
            title="Lokasiku"
            className={`size-11 rounded-lg flex items-center justify-center hover:border-[var(--color-accent)] cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${floatingChromeClass}`}
          >
            {isLocating ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <LocateFixed className="size-4" aria-hidden="true" />
            )}
          </button>
        )}

        {mapState === "ready" && (
          <div
            className={`flex flex-col overflow-hidden rounded-lg ${floatingChromeClass}`}
          >
            <button
              type="button"
              onClick={handleZoomIn}
              aria-label="Perbesar peta"
              title="Perbesar peta"
              className="size-11 flex items-center justify-center text-foreground hover:bg-muted/70 border-b border-border cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Plus className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleZoomOut}
              aria-label="Perkecil peta"
              title="Perkecil peta"
              className="size-11 flex items-center justify-center text-foreground hover:bg-muted/70 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Minus className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {mapState === "ready" && (
        <div className="pointer-events-none sr-only">
          © OpenStreetMap contributors · OpenFreeMap
        </div>
      )}

      {isLocating && (
        <div
          className={`pointer-events-none absolute top-32 lg:top-4 right-4 z-10 rounded-md px-2.5 py-1 text-[11px] font-mono ${floatingChromeClass}`}
        >
          <Crosshair className="inline size-3 mr-1" aria-hidden="true" />
          Mendeteksi GPS...
        </div>
      )}
    </div>
  );
}
