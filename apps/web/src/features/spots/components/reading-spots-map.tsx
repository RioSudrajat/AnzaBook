import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
import { configureMapLibreWorker, loadPositronMapStyle } from "../map-style";
import {
  SPOT_CATEGORY_STYLES,
  calculateDistanceMeters,
  clampMapBounds,
  formatSpotCategory,
  spotsToGeoJson,
} from "../spots-helpers";
import type {
  ReadingSpotMapPinDto,
  SpotBoundaryGeoJson,
  SpotCategory,
} from "../types";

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

export type MapBoundsRequest = {
  bounds: [number, number, number, number];
  maxZoom?: number;
  skipIfUserInteracted?: boolean;
  seq: number;
};

export type MapBoundaryFocus = {
  id: string;
  geojson: SpotBoundaryGeoJson;
};

export type MapCoordinates = {
  lat: number;
  lng: number;
};

export type MapBoundsPadding = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

export type MapBoundsPaddingInput =
  MapBoundsPadding | ((width: number, height: number) => MapBoundsPadding);

type ReadingSpotsMapProps = {
  spots: ReadingSpotMapPinDto[];
  selectedSpotSlug?: string;
  userLocation?: MapCoordinates | null;
  initialCenter: { lat: number; lng: number; zoom: number };
  initialBounds?: readonly [number, number, number, number] | null;
  boundsPadding?: MapBoundsPaddingInput;
  cameraRequest?: MapCameraRequest | null;
  boundsRequest?: MapBoundsRequest | null;
  boundaryFocus?: MapBoundaryFocus | null;
  onSelectSpot: (slug: string) => void;
  onViewportChange?: (bounds: MapBoundsPayload) => void;
  showSearchAreaButton?: boolean;
  onSearchThisArea?: () => void;
  onRequestMyLocation?: () => void;
  isLocating?: boolean;
  isFetching?: boolean;
  showLegend?: boolean;
  scrollZoom?: boolean;
  compactControls?: boolean;
  bottomControlsOffsetClass?: string;
  /** Optional pool key to keep the live WebGL MapLibre instance across tab/route switches. */
  cacheKey?: string;
};

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

type CachedMapCallbacks = {
  onSelectSpot: (slug: string) => void;
  onViewportChange?: (bounds: MapBoundsPayload) => void;
  getSpots: () => ReadingSpotMapPinDto[];
  getSelectedSlug: () => string;
  isProgrammaticMove: () => boolean;
  clearProgrammaticMove: () => void;
  markUserInteracted: () => void;
  isProgrammaticMoveDepthActive: () => boolean;
};

type CachedMapInstance = {
  key: string;
  hostEl: HTMLDivElement;
  map: MapLibreMap;
  maplibregl: typeof import("maplibre-gl");
  hoverPopup: Popup;
  userMarker: Marker | null;
  loadedOnce: boolean;
  attached: boolean;
  contextLost: boolean;
  lastWidth: number;
  lastHeight: number;
  lastSyncedSpotsRef: ReadingSpotMapPinDto[] | null;
  lastSyncedSlug: string | null;
  userInteracted: boolean;
  activeAutoBounds: {
    bounds: readonly [number, number, number, number];
    maxZoom: number;
  } | null;
  callbacks: CachedMapCallbacks;
};

const MAX_CACHED_MAPS = 2;
const cachedMapPool = new Map<string, CachedMapInstance>();

function destroyCachedMapEntry(entry: CachedMapInstance) {
  try {
    entry.userMarker?.remove();
    entry.userMarker = null;
  } catch {
    // Ignore cleanup errors on already-disposed markers.
  }
  try {
    entry.hoverPopup.remove();
  } catch {
    // Ignore cleanup errors on already-disposed popups.
  }
  try {
    entry.map.remove();
  } catch {
    // Ignore cleanup errors on already-disposed WebGL contexts.
  }
  entry.hostEl.remove();
}

function storeCachedMapEntry(entry: CachedMapInstance) {
  cachedMapPool.delete(entry.key);
  cachedMapPool.set(entry.key, entry);
  while (cachedMapPool.size > MAX_CACHED_MAPS) {
    let evicted = false;
    for (const [k, candidate] of cachedMapPool.entries()) {
      if (!candidate.attached && k !== entry.key) {
        cachedMapPool.delete(k);
        destroyCachedMapEntry(candidate);
        evicted = true;
        break;
      }
    }
    if (!evicted) break;
  }
}

function isCachedMapReady(cacheKey?: string): boolean {
  if (!cacheKey || typeof window === "undefined") return false;
  const entry = cachedMapPool.get(cacheKey);
  return Boolean(
    entry && entry.loadedOnce && !entry.attached && !entry.contextLost,
  );
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    for (const entry of cachedMapPool.values()) {
      destroyCachedMapEntry(entry);
    }
    cachedMapPool.clear();
  });
}

function resolveSafeBoundsPadding(
  container: HTMLElement | null,
  paddingInput?: MapBoundsPaddingInput,
): MapBoundsPadding {
  const width = container?.clientWidth || 360;
  const height = container?.clientHeight || 240;
  const raw: MapBoundsPadding =
    typeof paddingInput === "function"
      ? paddingInput(width, height)
      : (paddingInput ??
        (width < 640
          ? { top: 48, right: 12, bottom: 14, left: 12 }
          : { top: 44, right: 24, bottom: 20, left: 24 }));

  // Clamp padding so short/narrow mobile viewports never leave < 35% height or < 50% width for fitBounds.
  const maxVertSum = Math.max(8, Math.floor(height * 0.62));
  const vertSum = raw.top + raw.bottom;
  const vertScale =
    vertSum > maxVertSum && vertSum > 0 ? maxVertSum / vertSum : 1;

  const maxHorizSum = Math.max(8, Math.floor(width * 0.48));
  const horizSum = raw.left + raw.right;
  const horizScale =
    horizSum > maxHorizSum && horizSum > 0 ? maxHorizSum / horizSum : 1;

  return {
    top: Math.max(4, Math.floor(raw.top * vertScale)),
    bottom: Math.max(4, Math.floor(raw.bottom * vertScale)),
    left: Math.max(4, Math.floor(raw.left * horizScale)),
    right: Math.max(4, Math.floor(raw.right * horizScale)),
  };
}

const SOURCE_ID = "reading-spots";
const LAYER_CLUSTER_ID = "reading-spots-clusters";
const LAYER_CLUSTER_COUNT_ID = "reading-spots-cluster-count";
const LAYER_SELECTED_RING_ID = "reading-spots-selected-ring";
const LAYER_POINT_ID = "reading-spots-points";
const BOUNDARY_SOURCE_ID = "spots-focus-boundary";
const BOUNDARY_FILL_LAYER_ID = "spots-focus-boundary-fill";
const BOUNDARY_LINE_LAYER_ID = "spots-focus-boundary-line";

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

function executeProgrammaticMapMove(
  map: MapLibreMap,
  depthRef: { current: number },
  flagRef: { current: boolean },
  fn: () => void,
) {
  depthRef.current += 1;
  flagRef.current = true;
  try {
    map.stop();
    fn();
  } finally {
    depthRef.current -= 1;
  }
}

function moveCamera(
  map: MapLibreMap,
  target: { center: [number, number]; zoom: number },
  tracking?: {
    depthRef: { current: number };
    flagRef: { current: boolean };
  },
) {
  const current = map.getCenter();
  const distanceMeters = calculateDistanceMeters(
    current.lat,
    current.lng,
    target.center[1],
    target.center[0],
  );
  const run = () => {
    if (prefersReducedMotion() || !map.getStyle() || distanceMeters > 50_000) {
      map.jumpTo({ center: target.center, zoom: target.zoom });
      return;
    }
    map.easeTo({
      center: target.center,
      zoom: target.zoom,
      duration: 360,
      essential: true,
    });
  };
  if (tracking) {
    executeProgrammaticMapMove(map, tracking.depthRef, tracking.flagRef, run);
  } else {
    run();
  }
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
  spots: readonly ReadingSpotMapPinDto[],
  selectedSlug: string,
  force = false,
) {
  if (!force && !map.getStyle()) {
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
        "text-allow-overlap": true,
        "text-ignore-placement": true,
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
  initialBounds = null,
  boundsPadding,
  cameraRequest,
  boundsRequest,
  boundaryFocus,
  onSelectSpot,
  onViewportChange,
  showSearchAreaButton = false,
  onSearchThisArea,
  onRequestMyLocation,
  isLocating = false,
  isFetching = false,
  showLegend = true,
  scrollZoom = true,
  compactControls = false,
  bottomControlsOffsetClass = "bottom-4",
  cacheKey,
}: ReadingSpotsMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const maplibreRef = useRef<typeof import("maplibre-gl") | null>(null);
  const hoverPopupRef = useRef<Popup | null>(null);
  const userMarkerRef = useRef<Marker | null>(null);
  const activeCacheEntryRef = useRef<CachedMapInstance | null>(null);
  const [mapState, setMapState] = useState<"loading" | "ready" | "fallback">(
    () => (isCachedMapReady(cacheKey) ? "ready" : "loading"),
  );

  const spotsRef = useRef(spots);
  const selectedSlugRef = useRef(selectedSpotSlug);
  const onSelectSpotRef = useRef(onSelectSpot);
  const onViewportChangeRef = useRef(onViewportChange);
  const initialCenterRef = useRef(initialCenter);
  const initialBoundsRef = useRef(initialBounds);
  const boundsPaddingRef = useRef(boundsPadding);
  const scrollZoomRef = useRef(scrollZoom);
  const cameraRequestRef = useRef(cameraRequest);
  const appliedCameraSeqRef = useRef(0);
  const appliedBoundsSeqRef = useRef(0);
  const userInteractedRef = useRef(false);
  const programmaticMoveRef = useRef(false);
  const programmaticMoveDepthRef = useRef(0);
  const activeAutoBoundsRef = useRef<{
    bounds: readonly [number, number, number, number];
    maxZoom: number;
  } | null>(initialBounds ? { bounds: initialBounds, maxZoom: 12 } : null);
  const lastContainerSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const boundaryTimerRef = useRef<{
    holdTimer: number | null;
    fadeFrame: number | null;
  }>({ holdTimer: null, fadeFrame: null });

  useEffect(() => {
    spotsRef.current = spots;
    selectedSlugRef.current = selectedSpotSlug;
    onSelectSpotRef.current = onSelectSpot;
    onViewportChangeRef.current = onViewportChange;
    boundsPaddingRef.current = boundsPadding;
    scrollZoomRef.current = scrollZoom;
    cameraRequestRef.current = cameraRequest;
  }, [
    spots,
    selectedSpotSlug,
    onSelectSpot,
    onViewportChange,
    boundsPadding,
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

  useIsomorphicLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let loadedOnce = false;
    let moveEndTimer: ReturnType<typeof setTimeout> | null = null;
    let localCacheEntry: CachedMapInstance | null = null;

    const buildLiveCallbacks = (): CachedMapCallbacks => ({
      onSelectSpot: (slug) => onSelectSpotRef.current(slug),
      onViewportChange: (bounds) => onViewportChangeRef.current?.(bounds),
      getSpots: () => spotsRef.current,
      getSelectedSlug: () => selectedSlugRef.current,
      isProgrammaticMove: () => programmaticMoveRef.current,
      clearProgrammaticMove: () => {
        programmaticMoveRef.current = false;
      },
      markUserInteracted: () => {
        userInteractedRef.current = true;
        programmaticMoveRef.current = false;
      },
      isProgrammaticMoveDepthActive: () => programmaticMoveDepthRef.current > 0,
    });

    const detachCallbacks = (): CachedMapCallbacks => ({
      onSelectSpot: () => {},
      onViewportChange: undefined,
      getSpots: () => [],
      getSelectedSlug: () => "",
      isProgrammaticMove: () => false,
      clearProgrammaticMove: () => {},
      markUserInteracted: () => {},
      isProgrammaticMoveDepthActive: () => false,
    });

    // Fast path: synchronously re-attach a cached live MapLibre instance before paint
    // so tab/route switches back to this map render with zero WebGL reload or spinner.
    const existingCached = cacheKey ? cachedMapPool.get(cacheKey) : undefined;
    if (
      existingCached &&
      existingCached.loadedOnce &&
      !existingCached.attached &&
      !existingCached.contextLost
    ) {
      existingCached.attached = true;
      existingCached.callbacks = buildLiveCallbacks();
      localCacheEntry = existingCached;
      activeCacheEntryRef.current = existingCached;
      storeCachedMapEntry(existingCached);

      mapRef.current = existingCached.map;
      maplibreRef.current = existingCached.maplibregl;
      hoverPopupRef.current = existingCached.hoverPopup;
      userMarkerRef.current = existingCached.userMarker;
      userInteractedRef.current = existingCached.userInteracted;
      activeAutoBoundsRef.current = existingCached.activeAutoBounds;

      // Read layout dimensions before mutating the container to avoid forced synchronous reflow.
      const nextW = container.clientWidth;
      const nextH = container.clientHeight;

      container.replaceChildren(existingCached.hostEl);

      if (scrollZoomRef.current) {
        existingCached.map.scrollZoom.enable();
      } else {
        existingCached.map.scrollZoom.disable();
      }

      if (
        nextW > 0 &&
        nextH > 0 &&
        (Math.abs(nextW - existingCached.lastWidth) > 1 ||
          Math.abs(nextH - existingCached.lastHeight) > 1)
      ) {
        existingCached.lastWidth = nextW;
        existingCached.lastHeight = nextH;
        lastContainerSizeRef.current = { w: nextW, h: nextH };
        existingCached.map.resize();
        const activeBounds = activeAutoBoundsRef.current;
        if (activeBounds && !userInteractedRef.current) {
          const [minLng, minLat, maxLng, maxLat] = activeBounds.bounds;
          const padding = resolveSafeBoundsPadding(
            container,
            boundsPaddingRef.current,
          );
          executeProgrammaticMapMove(
            existingCached.map,
            programmaticMoveDepthRef,
            programmaticMoveRef,
            () => {
              existingCached.map.fitBounds(
                [
                  [minLng, minLat],
                  [maxLng, maxLat],
                ],
                { padding, maxZoom: activeBounds.maxZoom, duration: 0 },
              );
            },
          );
        }
      } else {
        lastContainerSizeRef.current = {
          w: existingCached.lastWidth,
          h: existingCached.lastHeight,
        };
      }

      if (
        existingCached.lastSyncedSpotsRef !== spotsRef.current ||
        existingCached.lastSyncedSlug !== selectedSlugRef.current ||
        !existingCached.map.getSource(SOURCE_ID)
      ) {
        try {
          syncSpotsSourceAndLayers(
            existingCached.map,
            spotsRef.current,
            selectedSlugRef.current,
            true,
          );
          existingCached.lastSyncedSpotsRef = spotsRef.current;
          existingCached.lastSyncedSlug = selectedSlugRef.current;
        } catch {
          // Follow-up spots effect will retry if style is busy.
        }
      }

      existingCached.map.triggerRepaint();
      // Sync state to ready in case this mount initialized as "loading" (e.g. Fast Refresh or
      // in-place remount where the prior mount detached during commit right before this layout effect).
      queueMicrotask(() => {
        if (!cancelled) {
          setMapState("ready");
        }
      });

      return () => {
        cancelled = true;
        appliedCameraSeqRef.current = 0;
        existingCached.userInteracted = userInteractedRef.current;
        existingCached.activeAutoBounds = activeAutoBoundsRef.current;
        existingCached.userMarker = userMarkerRef.current;
        existingCached.callbacks = detachCallbacks();
        existingCached.hoverPopup.remove();
        existingCached.attached = false;
        existingCached.hostEl.remove();
        activeCacheEntryRef.current = null;
        mapRef.current = null;
        hoverPopupRef.current = null;
        userMarkerRef.current = null;
        maplibreRef.current = null;
      };
    }

    const callbacksBox: { current: CachedMapCallbacks } = {
      current: buildLiveCallbacks(),
    };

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
        const [maplibregl, style] = await Promise.all([
          import("maplibre-gl"),
          loadPositronMapStyle(),
          import("maplibre-gl/dist/maplibre-gl.css"),
        ]);

        if (cancelled || !containerRef.current) return;

        await configureMapLibreWorker(maplibregl);

        if (cancelled || !containerRef.current) return;

        maplibreRef.current = maplibregl;
        const startCenter = initialCenterRef.current;
        const startBounds = initialBoundsRef.current;
        const hasPendingCameraRequest =
          Boolean(cameraRequestRef.current) &&
          (cameraRequestRef.current?.seq ?? 0) > appliedCameraSeqRef.current;

        const applyAutoBoundsFit = (
          targetMap: MapLibreMap,
          bounds: readonly [number, number, number, number],
          maxZoom: number,
          duration: number,
        ) => {
          const padding = resolveSafeBoundsPadding(
            containerRef.current,
            boundsPaddingRef.current,
          );
          targetMap.fitBounds(
            [
              [bounds[0], bounds[1]],
              [bounds[2], bounds[3]],
            ],
            { padding, maxZoom, duration },
          );
        };

        const hostEl = document.createElement("div");
        hostEl.className = "size-full";
        containerRef.current.replaceChildren(hostEl);

        const map = new maplibregl.Map({
          container: hostEl,
          style,
          center: [startCenter.lng, startCenter.lat],
          zoom: startCenter.zoom,
          minZoom: 0.5,
          maxZoom: 18,
          scrollZoom: scrollZoomRef.current,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          attributionControl: false,
        });
        map.touchZoomRotate.disableRotation();

        if (startBounds && !hasPendingCameraRequest) {
          applyAutoBoundsFit(map, startBounds, 12, 0);
        }

        const hoverPopup = new maplibregl.Popup({
          closeButton: false,
          closeOnClick: false,
          offset: 18,
          className: "anzabook-map-tooltip",
        });

        mapRef.current = map;
        hoverPopupRef.current = hoverPopup;
        const initialW = containerRef.current.clientWidth;
        const initialH = containerRef.current.clientHeight;
        lastContainerSizeRef.current = { w: initialW, h: initialH };

        if (cacheKey) {
          const entry: CachedMapInstance = {
            key: cacheKey,
            hostEl,
            map,
            maplibregl,
            hoverPopup,
            userMarker: null,
            loadedOnce: false,
            attached: true,
            contextLost: false,
            lastWidth: initialW,
            lastHeight: initialH,
            lastSyncedSpotsRef: null,
            lastSyncedSlug: null,
            userInteracted: userInteractedRef.current,
            activeAutoBounds: activeAutoBoundsRef.current,
            get callbacks() {
              return callbacksBox.current;
            },
            set callbacks(next: CachedMapCallbacks) {
              callbacksBox.current = next;
            },
          };
          localCacheEntry = entry;
          activeCacheEntryRef.current = entry;
          map.getCanvas().addEventListener("webglcontextlost", () => {
            entry.contextLost = true;
            if (cachedMapPool.get(cacheKey) === entry) {
              cachedMapPool.delete(cacheKey);
            }
          });
        }

        if (
          cameraRequestRef.current &&
          cameraRequestRef.current.seq > appliedCameraSeqRef.current
        ) {
          activeAutoBoundsRef.current = null;
          map.jumpTo({
            center: [
              cameraRequestRef.current.lng,
              cameraRequestRef.current.lat,
            ],
            zoom: cameraRequestRef.current.zoom,
          });
          appliedCameraSeqRef.current = cameraRequestRef.current.seq;
        }

        const handleUserInteraction = (event: { originalEvent?: unknown }) => {
          if (event.originalEvent) {
            callbacksBox.current.markUserInteracted();
          }
        };
        map.on("dragstart", handleUserInteraction);
        map.on("zoomstart", handleUserInteraction);

        const handleSyncLayers = () => {
          const currentSpots = callbacksBox.current.getSpots();
          const currentSlug = callbacksBox.current.getSelectedSlug();
          try {
            syncSpotsSourceAndLayers(map, currentSpots, currentSlug, true);
            if (localCacheEntry) {
              localCacheEntry.lastSyncedSpotsRef = currentSpots;
              localCacheEntry.lastSyncedSlug = currentSlug;
            }
          } catch {
            // Style may still be initializing; subsequent load/spots effect will retry.
          }
        };

        map.on("styleimagemissing", (event) => {
          if (
            typeof event.id === "string" &&
            event.id.startsWith("spot-pin-")
          ) {
            registerSpotPinImages(map);
          }
        });

        map.on("idle", () => {
          const currentSpots = callbacksBox.current.getSpots();
          if (currentSpots.length > 0 && !map.getSource(SOURCE_ID)) {
            handleSyncLayers();
          }
        });

        map.on("load", () => {
          if (cancelled) return;
          loadedOnce = true;
          map.resize();
          if (containerRef.current && localCacheEntry) {
            localCacheEntry.lastWidth = containerRef.current.clientWidth;
            localCacheEntry.lastHeight = containerRef.current.clientHeight;
            lastContainerSizeRef.current = {
              w: localCacheEntry.lastWidth,
              h: localCacheEntry.lastHeight,
            };
          }
          if (activeAutoBoundsRef.current && !userInteractedRef.current) {
            executeProgrammaticMapMove(
              map,
              programmaticMoveDepthRef,
              programmaticMoveRef,
              () => {
                if (!activeAutoBoundsRef.current) return;
                applyAutoBoundsFit(
                  map,
                  activeAutoBoundsRef.current.bounds,
                  activeAutoBoundsRef.current.maxZoom,
                  0,
                );
              },
            );
          }
          handleSyncLayers();
          if (localCacheEntry) {
            localCacheEntry.loadedOnce = true;
            storeCachedMapEntry(localCacheEntry);
          }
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
              if (cluster.geometry.type !== "Point") return;
              const [lng, lat] = cluster.geometry.coordinates as [
                number,
                number,
              ];
              moveCamera(
                map,
                { center: [lng, lat], zoom },
                {
                  depthRef: programmaticMoveDepthRef,
                  flagRef: programmaticMoveRef,
                },
              );
            })
            .catch(() => {});
        });

        map.on("click", LAYER_POINT_ID, (event: MapMouseEvent) => {
          const features = map.queryRenderedFeatures(event.point, {
            layers: [LAYER_POINT_ID],
          });
          const slug = features[0]?.properties?.slug;
          if (typeof slug === "string" && slug.length > 0) {
            callbacksBox.current.onSelectSpot(slug);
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
          if (callbacksBox.current.isProgrammaticMoveDepthActive()) return;
          if (callbacksBox.current.isProgrammaticMove()) {
            callbacksBox.current.clearProgrammaticMove();
            return;
          }
          moveEndTimer = setTimeout(() => {
            if (!callbacksBox.current.onViewportChange) return;
            const rawBounds = map.getBounds();
            const clamped = clampMapBounds({
              minLat: rawBounds.getSouth(),
              maxLat: rawBounds.getNorth(),
              minLng: rawBounds.getWest(),
              maxLng: rawBounds.getEast(),
            });
            const center = map.getCenter();
            callbacksBox.current.onViewportChange({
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

      // Park loaded cached instances instead of destroying their WebGL context & tiles.
      if (localCacheEntry && localCacheEntry.loadedOnce) {
        localCacheEntry.userInteracted = userInteractedRef.current;
        localCacheEntry.activeAutoBounds = activeAutoBoundsRef.current;
        localCacheEntry.userMarker = userMarkerRef.current;
        localCacheEntry.callbacks = detachCallbacks();
        localCacheEntry.hoverPopup.remove();
        localCacheEntry.attached = false;
        localCacheEntry.hostEl.remove();
        activeCacheEntryRef.current = null;
        mapRef.current = null;
        hoverPopupRef.current = null;
        userMarkerRef.current = null;
        maplibreRef.current = null;
        return;
      }

      if (
        localCacheEntry &&
        cachedMapPool.get(localCacheEntry.key) === localCacheEntry
      ) {
        cachedMapPool.delete(localCacheEntry.key);
      }
      activeCacheEntryRef.current = null;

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
  }, [cacheKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapState !== "ready") return;
    const cached = activeCacheEntryRef.current;
    if (
      cached &&
      cached.lastSyncedSpotsRef === spots &&
      cached.lastSyncedSlug === selectedSpotSlug &&
      map.getSource(SOURCE_ID)
    ) {
      return;
    }
    try {
      syncSpotsSourceAndLayers(map, spots, selectedSpotSlug, true);
      if (cached) {
        cached.lastSyncedSpotsRef = spots;
        cached.lastSyncedSlug = selectedSpotSlug;
      }
    } catch {
      // Style may still be mid-transition; style.load / idle handlers will retry.
    }
  }, [spots, selectedSpotSlug, mapState]);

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
    activeAutoBoundsRef.current = null;
    moveCamera(
      map,
      {
        center: [cameraRequest.lng, cameraRequest.lat],
        zoom: cameraRequest.zoom,
      },
      { depthRef: programmaticMoveDepthRef, flagRef: programmaticMoveRef },
    );
  }, [cameraRequest, mapState]);

  useEffect(() => {
    const map = mapRef.current;
    if (
      !map ||
      !boundsRequest ||
      boundsRequest.seq <= appliedBoundsSeqRef.current
    ) {
      return;
    }
    appliedBoundsSeqRef.current = boundsRequest.seq;
    if (boundsRequest.skipIfUserInteracted && userInteractedRef.current) {
      return;
    }
    userInteractedRef.current = false;
    const maxZoom = boundsRequest.maxZoom ?? 12;
    activeAutoBoundsRef.current = { bounds: boundsRequest.bounds, maxZoom };
    const [minLng, minLat, maxLng, maxLat] = boundsRequest.bounds;
    const padding = resolveSafeBoundsPadding(
      containerRef.current,
      boundsPaddingRef.current,
    );
    executeProgrammaticMapMove(
      map,
      programmaticMoveDepthRef,
      programmaticMoveRef,
      () => {
        map.fitBounds(
          [
            [minLng, minLat],
            [maxLng, maxLat],
          ],
          {
            padding,
            maxZoom,
            duration: prefersReducedMotion() ? 0 : 420,
          },
        );
      },
    );
  }, [boundsRequest, mapState]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    let settleTimer: number | null = null;
    const observer = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      const prev = lastContainerSizeRef.current;
      if (w <= 0 || h <= 0 || (w === prev.w && h === prev.h)) {
        return;
      }
      // Wait for CSS layout transitions (e.g. 200ms sidebar collapse/expand) to settle
      // before resizing the WebGL canvas, preventing intermediate frame flicker.
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        settleTimer = null;
        const liveMap = mapRef.current;
        const liveContainer = containerRef.current;
        if (!liveMap || !liveContainer) return;
        const nextW = liveContainer.clientWidth;
        const nextH = liveContainer.clientHeight;
        if (nextW <= 0 || nextH <= 0) return;
        lastContainerSizeRef.current = { w: nextW, h: nextH };
        liveMap.resize();

        const activeBounds = activeAutoBoundsRef.current;
        if (!activeBounds || userInteractedRef.current || liveMap.isMoving()) {
          return;
        }
        const [minLng, minLat, maxLng, maxLat] = activeBounds.bounds;
        const padding = resolveSafeBoundsPadding(
          liveContainer,
          boundsPaddingRef.current,
        );
        executeProgrammaticMapMove(
          liveMap,
          programmaticMoveDepthRef,
          programmaticMoveRef,
          () => {
            liveMap.fitBounds(
              [
                [minLng, minLat],
                [maxLng, maxLat],
              ],
              {
                padding,
                maxZoom: activeBounds.maxZoom,
                duration: 0,
              },
            );
          },
        );
      }, 220);
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      if (settleTimer !== null) window.clearTimeout(settleTimer);
    };
  }, [mapState]);

  useEffect(() => {
    const map = mapRef.current;
    const timers = boundaryTimerRef.current;

    const clearBoundaryTimers = () => {
      if (timers.holdTimer !== null) {
        window.clearTimeout(timers.holdTimer);
        timers.holdTimer = null;
      }
      if (timers.fadeFrame !== null) {
        window.cancelAnimationFrame(timers.fadeFrame);
        timers.fadeFrame = null;
      }
    };

    clearBoundaryTimers();

    if (!map || mapState !== "ready" || !map.getStyle()) {
      return clearBoundaryTimers;
    }

    const emptyFc: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: [],
    };

    const existing = map.getSource(BOUNDARY_SOURCE_ID) as
      GeoJSONSource | undefined;

    if (!boundaryFocus || !boundaryFocus.geojson?.features?.length) {
      if (existing) existing.setData(emptyFc);
      return clearBoundaryTimers;
    }

    if (existing) {
      existing.setData(boundaryFocus.geojson as GeoJSON.FeatureCollection);
    } else {
      map.addSource(BOUNDARY_SOURCE_ID, {
        type: "geojson",
        data: boundaryFocus.geojson as GeoJSON.FeatureCollection,
      });
    }

    const beforeLayer = map.getLayer(LAYER_CLUSTER_ID)
      ? LAYER_CLUSTER_ID
      : undefined;

    if (!map.getLayer(BOUNDARY_FILL_LAYER_ID)) {
      map.addLayer(
        {
          id: BOUNDARY_FILL_LAYER_ID,
          type: "fill",
          source: BOUNDARY_SOURCE_ID,
          paint: {
            "fill-color": "#F06A24",
            "fill-opacity": 0.14,
          },
        },
        beforeLayer,
      );
    } else {
      map.setPaintProperty(BOUNDARY_FILL_LAYER_ID, "fill-opacity", 0.14);
    }

    if (!map.getLayer(BOUNDARY_LINE_LAYER_ID)) {
      map.addLayer(
        {
          id: BOUNDARY_LINE_LAYER_ID,
          type: "line",
          source: BOUNDARY_SOURCE_ID,
          paint: {
            "line-color": "#F06A24",
            "line-width": 2.5,
            "line-opacity": 0.9,
          },
        },
        beforeLayer,
      );
    } else {
      map.setPaintProperty(BOUNDARY_LINE_LAYER_ID, "line-opacity", 0.9);
    }

    const reducedMotion = prefersReducedMotion();
    const holdDurationMs = reducedMotion ? 1800 : 2200;

    timers.holdTimer = window.setTimeout(() => {
      const currentMap = mapRef.current;
      if (!currentMap || !currentMap.getSource(BOUNDARY_SOURCE_ID)) return;

      if (reducedMotion) {
        if (currentMap.getLayer(BOUNDARY_FILL_LAYER_ID)) {
          currentMap.setPaintProperty(
            BOUNDARY_FILL_LAYER_ID,
            "fill-opacity",
            0,
          );
        }
        if (currentMap.getLayer(BOUNDARY_LINE_LAYER_ID)) {
          currentMap.setPaintProperty(
            BOUNDARY_LINE_LAYER_ID,
            "line-opacity",
            0,
          );
        }
        (
          currentMap.getSource(BOUNDARY_SOURCE_ID) as GeoJSONSource | undefined
        )?.setData(emptyFc);
        return;
      }

      const fadeDurationMs = 800;
      const startTime = performance.now();

      const step = (now: number) => {
        const activeMap = mapRef.current;
        if (!activeMap || !activeMap.getSource(BOUNDARY_SOURCE_ID)) return;
        const progress = Math.min(1, (now - startTime) / fadeDurationMs);
        const factor = 1 - progress;
        if (activeMap.getLayer(BOUNDARY_FILL_LAYER_ID)) {
          activeMap.setPaintProperty(
            BOUNDARY_FILL_LAYER_ID,
            "fill-opacity",
            0.14 * factor,
          );
        }
        if (activeMap.getLayer(BOUNDARY_LINE_LAYER_ID)) {
          activeMap.setPaintProperty(
            BOUNDARY_LINE_LAYER_ID,
            "line-opacity",
            0.9 * factor,
          );
        }
        if (progress < 1) {
          timers.fadeFrame = window.requestAnimationFrame(step);
        } else {
          timers.fadeFrame = null;
          (
            activeMap.getSource(BOUNDARY_SOURCE_ID) as GeoJSONSource | undefined
          )?.setData(emptyFc);
        }
      };

      timers.fadeFrame = window.requestAnimationFrame(step);
    }, holdDurationMs);

    return clearBoundaryTimers;
  }, [boundaryFocus, mapState]);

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
    const nextZoom = Math.max(2, map.getZoom() - 1);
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
        className={`absolute ${
          compactControls ? "right-2.5 sm:right-4" : "right-4"
        } ${bottomControlsOffsetClass} z-10 flex flex-col gap-2`}
      >
        {onRequestMyLocation && (
          <button
            type="button"
            onClick={onRequestMyLocation}
            disabled={isLocating}
            aria-busy={isLocating}
            aria-label="Pusatkan ke lokasiku"
            title="Lokasiku"
            className={`${
              compactControls ? "size-8 sm:size-10" : "size-11"
            } rounded-lg flex items-center justify-center hover:border-[var(--color-accent)] cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${floatingChromeClass}`}
          >
            {isLocating ? (
              <Loader2
                className={
                  compactControls
                    ? "size-3.5 sm:size-4 animate-spin"
                    : "size-4 animate-spin"
                }
                aria-hidden="true"
              />
            ) : (
              <LocateFixed
                className={compactControls ? "size-3.5 sm:size-4" : "size-4"}
                aria-hidden="true"
              />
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
              className={`${
                compactControls ? "size-8 sm:size-10" : "size-11"
              } flex items-center justify-center text-foreground hover:bg-muted/70 border-b border-border cursor-pointer focus-visible:outline-2 focus-visible:outline-ring`}
            >
              <Plus
                className={compactControls ? "size-3.5 sm:size-4" : "size-4"}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={handleZoomOut}
              aria-label="Perkecil peta"
              title="Perkecil peta"
              className={`${
                compactControls ? "size-8 sm:size-10" : "size-11"
              } flex items-center justify-center text-foreground hover:bg-muted/70 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring`}
            >
              <Minus
                className={compactControls ? "size-3.5 sm:size-4" : "size-4"}
                aria-hidden="true"
              />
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
          className={`pointer-events-none absolute top-[calc(env(safe-area-inset-top,0px)+8.75rem)] lg:top-4 right-4 z-10 rounded-md px-2.5 py-1 text-[11px] font-mono ${floatingChromeClass}`}
        >
          <Crosshair className="inline size-3 mr-1" aria-hidden="true" />
          Mendeteksi GPS...
        </div>
      )}
    </div>
  );
}
