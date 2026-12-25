import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Flag,
  MapPin,
  Navigation,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from "lucide-react";
import { findCountryByCode } from "@starter/shared/geo/countries";
import { AuthGateDialog } from "@/components/auth-gate-dialog";
import { SmartBackButton } from "@/components/smart-back-button";
import { Button } from "@/components/ui/button";
import { getCityBoundary } from "../api";
import { getCountryBoundaryFeature } from "../country-boundaries";
import { useSpotDetail, useSpots, useViewerRegion } from "../hooks";
import {
  FACILITY_CHIP_ORDER,
  SPOT_CATEGORY_LABELS,
  formatDistanceMeters,
  formatSpotCategory,
  formatVerifiedBadge,
  getActiveFacilityChips,
  hasViewportShiftedSignificantly,
} from "../spots-helpers";
import {
  spotCategoryValues,
  type ListSpotsQueryInput,
  type ReadingSpotSummaryDto,
  type SpotCategory,
  type SpotFacilitiesDto,
} from "../types";
import { useSpotRegion } from "../use-spot-region";
import {
  GlobalCityCombobox,
  GlobalCountryCombobox,
  type SelectedCityOption,
} from "./global-region-combobox";
import { MySpotsDrawer } from "./my-spots-drawer";
import {
  ReadingSpotsMap,
  type MapBoundaryFocus,
  type MapBoundsPayload,
  type MapBoundsRequest,
  type MapCameraRequest,
} from "./reading-spots-map";
import { ReportSpotDialog } from "./report-spot-dialog";
import { SpotCategoryIcon } from "./spot-category-icon";
import { SpotDetailPanel } from "./spot-detail-panel";
import { SpotReviewsSection } from "./spot-reviews-section";
import { SubmitSpotDialog } from "./submit-spot-dialog";

function isSaneCityBbox(
  bbox: readonly [number, number, number, number] | null | undefined,
): bbox is [number, number, number, number] {
  if (!bbox || bbox.length !== 4) return false;
  const [minLng, minLat, maxLng, maxLat] = bbox;
  if (
    !Number.isFinite(minLng) ||
    !Number.isFinite(minLat) ||
    !Number.isFinite(maxLng) ||
    !Number.isFinite(maxLat)
  ) {
    return false;
  }
  const spanLng = maxLng - minLng;
  const spanLat = maxLat - minLat;
  return spanLng > 0 && spanLat > 0 && spanLng <= 2.5 && spanLat <= 2.5;
}

function metroBboxAroundPoint(
  lat: number,
  lng: number,
): [number, number, number, number] {
  return [lng - 0.12, lat - 0.09, lng + 0.12, lat + 0.09];
}

export type SpotsSearchParams = {
  lat?: number;
  lng?: number;
  z?: number;
  spot?: string;
  category?: SpotCategory;
  countryCode?: string;
  country?: string;
  city?: string;
  facility?: keyof SpotFacilitiesDto;
  q?: string;
};

type SpotsExplorerViewProps = {
  currentUserId: string | null;
  search: SpotsSearchParams;
  onUpdateSearch: (
    patch: Partial<SpotsSearchParams>,
    options?: { replace?: boolean },
  ) => void;
};

type MobileSheetState = "collapsed" | "half" | "expanded";

export function SpotsExplorerView({
  currentUserId,
  search,
  onUpdateSearch,
}: SpotsExplorerViewProps) {
  const isAuthenticated = Boolean(currentUserId);
  const [savedRegion, setSavedRegion] = useSpotRegion();
  const { data: viewerRegion } = useViewerRegion();

  const [searchDraftState, setSearchDraftState] = useState<{
    sourceQ: string | undefined;
    value: string;
  }>({
    sourceQ: search.q,
    value: search.q ?? "",
  });
  const searchDraft =
    searchDraftState.sourceQ === search.q
      ? searchDraftState.value
      : (search.q ?? "");
  const setSearchDraft = useCallback(
    (nextValue: string) => {
      setSearchDraftState({ sourceQ: search.q, value: nextValue });
    },
    [search.q],
  );

  const [authGate, setAuthGate] = useState<{
    title: string;
    description: string;
  } | null>(null);
  const [isSubmitOpen, setIsSubmitOpen] = useState(false);
  const [isMySpotsOpen, setIsMySpotsOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    spotSlug: string;
    spotName: string;
    reviewTarget: { id: string; authorName: string } | null;
  } | null>(null);

  const [appliedBbox, setAppliedBbox] = useState<{
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  } | null>(null);
  const [pendingViewport, setPendingViewport] =
    useState<MapBoundsPayload | null>(null);
  const [cameraRequest, setCameraRequest] = useState<MapCameraRequest | null>(
    null,
  );
  const [boundsRequest, setBoundsRequest] = useState<MapBoundsRequest | null>(
    null,
  );
  const [boundaryFocus, setBoundaryFocus] = useState<MapBoundaryFocus | null>(
    null,
  );

  const [isListCollapsed, setIsListCollapsed] = useState(false);
  const [sheetState, setSheetState] = useState<MobileSheetState>(
    search.spot ? "half" : "collapsed",
  );
  const [showDesktopFacilities, setShowDesktopFacilities] = useState(false);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);
  const mobileFilterDialogRef = useRef<HTMLDialogElement>(null);

  const [isLocating, setIsLocating] = useState(false);
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lng: number;
  } | null>(() =>
    savedRegion.source === "geolocation"
      ? { lat: savedRegion.lat, lng: savedRegion.lng }
      : null,
  );
  const [gpsStatus, setGpsStatus] = useState<{
    tone: "info" | "error";
    text: string;
  } | null>(null);

  // Touch drag tracking for mobile bottom sheet grab handle
  const sheetDragStartYRef = useRef<number | null>(null);
  const [sheetDragDeltaY, setSheetDragDeltaY] = useState(0);
  const didDragSheetRef = useRef(false);

  const boundarySeqRef = useRef(0);

  const effectiveCountryCode = useMemo(() => {
    if (search.countryCode?.trim()) {
      return search.countryCode.trim().toUpperCase();
    }
    if (!search.city && search.lat === undefined && search.lng === undefined) {
      return viewerRegion.countryCode;
    }
    return undefined;
  }, [
    search.city,
    search.countryCode,
    search.lat,
    search.lng,
    viewerRegion.countryCode,
  ]);

  const effectiveLat =
    typeof search.lat === "number" && Number.isFinite(search.lat)
      ? search.lat
      : (viewerRegion.latitude ?? savedRegion.lat);
  const effectiveLng =
    typeof search.lng === "number" && Number.isFinite(search.lng)
      ? search.lng
      : (viewerRegion.longitude ?? savedRegion.lng);

  const initialCenter = useMemo(
    () => ({
      lat: effectiveLat,
      lng: effectiveLng,
      zoom:
        typeof search.z === "number" && Number.isFinite(search.z)
          ? search.z
          : (viewerRegion.zoom ?? savedRegion.zoom),
    }),
    // Intentional mount-only baseline for uncontrolled MapLibre viewport initialization.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [lastQueriedCenter, setLastQueriedCenter] = useState(initialCenter);

  const initialCountryBounds = useMemo(() => {
    if (
      search.lat !== undefined ||
      search.lng !== undefined ||
      search.city ||
      search.spot ||
      !effectiveCountryCode
    ) {
      return null;
    }
    return findCountryByCode(effectiveCountryCode)?.bbox ?? null;
    // Intentional mount-only baseline for initial country framing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const dialog = mobileFilterDialogRef.current;
    if (!dialog) return;
    if (isMobileFilterOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isMobileFilterOpen && dialog.open) {
      dialog.close();
    }
  }, [isMobileFilterOpen]);

  const queryParams: ListSpotsQueryInput = useMemo(
    () => ({
      lat: effectiveLat,
      lng: effectiveLng,
      minLat: appliedBbox?.minLat,
      maxLat: appliedBbox?.maxLat,
      minLng: appliedBbox?.minLng,
      maxLng: appliedBbox?.maxLng,
      countryCode: effectiveCountryCode,
      city: search.city,
      category: search.category,
      facility: search.facility,
      q: search.q,
      sort: appliedBbox ? "rating" : "nearest",
      limit: 1000,
    }),
    [
      appliedBbox,
      effectiveCountryCode,
      effectiveLat,
      effectiveLng,
      search.category,
      search.city,
      search.facility,
      search.q,
    ],
  );

  const {
    data: spotsResponse,
    isLoading,
    isFetching,
    isError: isSpotsError,
    refetch: refetchSpots,
  } = useSpots(queryParams);
  const { data: detailSpot, isLoading: isDetailLoading } = useSpotDetail(
    search.spot ?? "",
  );

  const spots = useMemo(() => spotsResponse?.data ?? [], [spotsResponse?.data]);
  const totalSpots = spotsResponse?.meta?.total ?? spots.length;

  const selectedSlug = search.spot ?? "";
  const listMatchedSpot = useMemo(
    () => spots.find((item) => item.slug === selectedSlug) ?? null,
    [selectedSlug, spots],
  );
  const activeSpot = detailSpot ?? listMatchedSpot;

  const showSearchAreaButton = Boolean(
    pendingViewport &&
    hasViewportShiftedSignificantly(lastQueriedCenter, {
      lat: pendingViewport.centerLat,
      lng: pendingViewport.centerLng,
      zoom: pendingViewport.zoom,
    }),
  );

  const activeFilterCount = [
    search.countryCode,
    search.city,
    search.category,
    search.facility,
    search.q,
    appliedBbox ? "bbox" : undefined,
  ].filter(Boolean).length;

  const hasActiveFilters = activeFilterCount > 0;

  const requestAuthGate = (title: string, description: string) => {
    setAuthGate({ title, description });
  };

  const requestCameraMove = (lat: number, lng: number, zoom: number) => {
    setCameraRequest((prev) => ({
      lat,
      lng,
      zoom,
      seq: (prev?.seq ?? 0) + 1,
    }));
  };

  const requestBoundsFit = (
    bounds: [number, number, number, number],
    maxZoom = 12,
    options?: { skipIfUserInteracted?: boolean },
  ) => {
    setBoundsRequest((prev) => ({
      bounds,
      maxZoom,
      skipIfUserInteracted: options?.skipIfUserInteracted,
      seq: (prev?.seq ?? 0) + 1,
    }));
  };

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = searchDraft.trim();
    onUpdateSearch({ q: trimmed || undefined }, { replace: true });
  };

  const handleSelectCountry = (
    nextCountryCode: string | undefined,
    countryName?: string,
  ) => {
    setGpsStatus(null);
    setAppliedBbox(null);
    setPendingViewport(null);
    setBoundaryFocus(null);

    if (!nextCountryCode) {
      requestCameraMove(viewerRegion.latitude, viewerRegion.longitude, 3);
      onUpdateSearch(
        {
          countryCode: undefined,
          country: undefined,
          city: undefined,
          spot: undefined,
          lat: undefined,
          lng: undefined,
          z: undefined,
        },
        { replace: true },
      );
      return;
    }

    const upper = nextCountryCode.toUpperCase();
    const entry = findCountryByCode(upper);
    if (entry) {
      setSavedRegion({
        city: entry.nameId,
        countryCode: entry.code,
        country: entry.nameId,
        lat: entry.lat,
        lng: entry.lng,
        zoom: entry.code === "ID" ? 5 : 4,
        source: "preset",
      });
      setLastQueriedCenter({
        lat: entry.lat,
        lng: entry.lng,
        zoom: entry.code === "ID" ? 5 : 4,
      });
      requestBoundsFit(
        [entry.bbox[0], entry.bbox[1], entry.bbox[2], entry.bbox[3]],
        12,
      );
    }

    onUpdateSearch(
      {
        countryCode: upper,
        country: countryName ?? entry?.nameId,
        city: undefined,
        spot: undefined,
        lat: entry?.lat,
        lng: entry?.lng,
        z: entry ? (entry.code === "ID" ? 5 : 4) : undefined,
      },
      { replace: true },
    );

    const requestSeq = (boundarySeqRef.current += 1);
    void getCountryBoundaryFeature(upper).then((res) => {
      if (!res || boundarySeqRef.current !== requestSeq) return;
      if (!entry) {
        requestBoundsFit(res.bbox, 12, { skipIfUserInteracted: true });
      }
      setBoundaryFocus(
        res.geojson && res.geojson.features.length > 0
          ? {
              id: `country-${upper}-${requestSeq}`,
              geojson: res.geojson,
            }
          : null,
      );
    });
  };

  const handleSelectCityOption = (option: SelectedCityOption) => {
    setGpsStatus(null);
    setAppliedBbox(null);
    setPendingViewport(null);
    setBoundaryFocus(null);

    const nextCountryCode =
      option.countryCode?.toUpperCase() ?? effectiveCountryCode;
    const targetLat = option.lat ?? effectiveLat;
    const targetLng = option.lng ?? effectiveLng;

    setSavedRegion({
      city: option.city,
      countryCode: nextCountryCode,
      country: option.countryName,
      lat: targetLat,
      lng: targetLng,
      zoom: 12,
      source: "preset",
    });
    setLastQueriedCenter({ lat: targetLat, lng: targetLng, zoom: 12 });

    const hasKnownCityBbox = isSaneCityBbox(option.bbox);
    if (hasKnownCityBbox) {
      requestBoundsFit(option.bbox!, 13);
    } else if (option.lat !== null && option.lng !== null) {
      requestBoundsFit(metroBboxAroundPoint(option.lat, option.lng), 13);
    } else {
      requestCameraMove(targetLat, targetLng, 12);
    }

    onUpdateSearch(
      {
        city: option.city,
        countryCode: nextCountryCode,
        country: option.countryName ?? search.country,
        lat: targetLat,
        lng: targetLng,
        z: 12,
        spot: undefined,
      },
      { replace: true },
    );

    const requestSeq = (boundarySeqRef.current += 1);
    void getCityBoundary({
      city: option.city,
      countryCode: nextCountryCode,
      bbox: hasKnownCityBbox ? option.bbox!.join(",") : undefined,
    })
      .then((res) => {
        if (!res || boundarySeqRef.current !== requestSeq) return;
        if (!hasKnownCityBbox && !res.fallback && isSaneCityBbox(res.bbox)) {
          requestBoundsFit(res.bbox, 13, { skipIfUserInteracted: true });
        }
        setBoundaryFocus(
          res.geojson?.features?.length
            ? {
                id: `city-${option.city}-${requestSeq}`,
                geojson: res.geojson,
              }
            : null,
        );
      })
      .catch(() => {
        // Fallback smoothly if nominatim/boundary lookup is offline.
      });
  };

  const handleClearCity = () => {
    setBoundaryFocus(null);
    onUpdateSearch({ city: undefined, spot: undefined }, { replace: true });
    if (effectiveCountryCode) {
      const entry = findCountryByCode(effectiveCountryCode);
      if (entry) {
        requestBoundsFit(
          [entry.bbox[0], entry.bbox[1], entry.bbox[2], entry.bbox[3]],
          12,
        );
      }
    }
  };

  const handleSelectSpot = (slug: string) => {
    const matched = spots.find((item) => item.slug === slug);
    if (matched) {
      requestCameraMove(matched.latitude, matched.longitude, 15);
    }
    setIsListCollapsed(false);
    setSheetState("half");
    onUpdateSearch({ spot: slug });
  };

  const handleCloseDetail = () => {
    onUpdateSearch({ spot: undefined });
  };

  useEffect(() => {
    if (!selectedSlug) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector("dialog[open]")) return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      onUpdateSearch({ spot: undefined });
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedSlug, onUpdateSearch]);

  const handleSearchThisArea = () => {
    if (!pendingViewport) return;
    setAppliedBbox({
      minLat: pendingViewport.minLat,
      maxLat: pendingViewport.maxLat,
      minLng: pendingViewport.minLng,
      maxLng: pendingViewport.maxLng,
    });
    setLastQueriedCenter({
      lat: pendingViewport.centerLat,
      lng: pendingViewport.centerLng,
      zoom: pendingViewport.zoom,
    });
    setPendingViewport(null);
    onUpdateSearch(
      {
        lat: Number(pendingViewport.centerLat.toFixed(5)),
        lng: Number(pendingViewport.centerLng.toFixed(5)),
        z: Math.round(pendingViewport.zoom),
        city: undefined,
      },
      { replace: true },
    );
  };

  const handleResetFilters = () => {
    setSearchDraft("");
    setAppliedBbox(null);
    setPendingViewport(null);
    setBoundaryFocus(null);
    setGpsStatus(null);
    setLastQueriedCenter({
      lat: viewerRegion.latitude,
      lng: viewerRegion.longitude,
      zoom: viewerRegion.zoom,
    });
    const resetCountry = findCountryByCode(viewerRegion.countryCode);
    if (resetCountry) {
      requestBoundsFit(
        [
          resetCountry.bbox[0],
          resetCountry.bbox[1],
          resetCountry.bbox[2],
          resetCountry.bbox[3],
        ],
        12,
      );
    } else {
      requestCameraMove(
        viewerRegion.latitude,
        viewerRegion.longitude,
        viewerRegion.zoom,
      );
    }
    onUpdateSearch(
      {
        q: undefined,
        category: undefined,
        countryCode: undefined,
        country: undefined,
        city: undefined,
        facility: undefined,
        spot: undefined,
        lat: undefined,
        lng: undefined,
        z: undefined,
      },
      { replace: true },
    );
  };

  const handleRequestMyLocation = () => {
    if (
      typeof navigator === "undefined" ||
      !("geolocation" in navigator) ||
      typeof navigator.geolocation.getCurrentPosition !== "function"
    ) {
      setGpsStatus({
        tone: "error",
        text: "Peramban ini tidak mendukung geolokasi.",
      });
      return;
    }

    setIsLocating(true);
    setGpsStatus(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setIsLocating(false);
        const lat = Number(position.coords.latitude.toFixed(5));
        const lng = Number(position.coords.longitude.toFixed(5));
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          setGpsStatus({
            tone: "error",
            text: "Koordinat lokasi tidak valid.",
          });
          return;
        }
        setAppliedBbox(null);
        setBoundaryFocus(null);
        setUserLocation({ lat, lng });
        setSavedRegion({
          city: "Lokasiku",
          lat,
          lng,
          zoom: 14,
          source: "geolocation",
        });
        setLastQueriedCenter({ lat, lng, zoom: 14 });
        requestCameraMove(lat, lng, 14);
        onUpdateSearch(
          {
            lat,
            lng,
            z: 14,
            city: undefined,
            countryCode: undefined,
            spot: undefined,
          },
          { replace: true },
        );
        setGpsStatus({
          tone: "info",
          text: `Dipusatkan ke ${lat.toFixed(3)}, ${lng.toFixed(3)}.`,
        });
      },
      () => {
        setIsLocating(false);
        setGpsStatus({
          tone: "error",
          text: "Izin lokasi ditolak atau timeout. Pilih negara atau kota secara manual.",
        });
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 },
    );
  };

  const cycleSheetState = () => {
    if (didDragSheetRef.current) {
      didDragSheetRef.current = false;
      return;
    }
    setSheetState((prev) =>
      prev === "collapsed"
        ? "half"
        : prev === "half"
          ? "expanded"
          : "collapsed",
    );
  };

  const handleSheetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    sheetDragStartYRef.current = e.clientY;
    didDragSheetRef.current = false;
    setSheetDragDeltaY(0);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleSheetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (sheetDragStartYRef.current === null) return;
    const delta = e.clientY - sheetDragStartYRef.current;
    if (Math.abs(delta) > 6) {
      didDragSheetRef.current = true;
    }
    setSheetDragDeltaY(Math.max(-160, Math.min(160, delta)));
  };

  const handleSheetPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (sheetDragStartYRef.current === null) return;
    const delta = e.clientY - sheetDragStartYRef.current;
    sheetDragStartYRef.current = null;
    setSheetDragDeltaY(0);

    if (delta < -42) {
      setSheetState((prev) => (prev === "collapsed" ? "half" : "expanded"));
    } else if (delta > 42) {
      setSheetState((prev) => (prev === "expanded" ? "half" : "collapsed"));
    }
  };

  const handleOpenSubmit = () => {
    if (!isAuthenticated) {
      requestAuthGate(
        "Masuk untuk mengusulkan sudut baca",
        "Masuk atau daftar akun AnzaBook untuk mendaftarkan kafe buku, perpustakaan, atau ruang baca baru.",
      );
      return;
    }
    setIsSubmitOpen(true);
  };

  const handleOpenContributions = () => {
    if (!isAuthenticated) {
      requestAuthGate(
        "Masuk untuk melihat kontribusi & simpanan",
        "Masuk ke akun AnzaBook untuk melihat sudut baca yang kamu simpan dan usulkan.",
      );
      return;
    }
    setIsMySpotsOpen(true);
  };

  const handleReportSpot = (
    spotSlug: string,
    spotName: string,
    reviewTarget: { id: string; authorName: string } | null,
  ) => {
    if (!isAuthenticated) {
      requestAuthGate(
        "Masuk untuk mengirim laporan",
        "Masuk ke AnzaBook agar laporan koreksi atau moderasi dapat kami tindak lanjuti.",
      );
      return;
    }
    setReportTarget({ spotSlug, spotName, reviewTarget });
  };

  const activeFacilityLabel = useMemo(
    () =>
      FACILITY_CHIP_ORDER.find((item) => item.key === search.facility)?.label ??
      null,
    [search.facility],
  );
  const desktopFacilitiesOpen =
    showDesktopFacilities || Boolean(search.facility);

  const activeCountryName = effectiveCountryCode
    ? (findCountryByCode(effectiveCountryCode)?.nameId ?? effectiveCountryCode)
    : undefined;

  const locationSummaryLabel = search.city
    ? `di ${search.city}`
    : activeCountryName
      ? `di ${activeCountryName}`
      : "";

  const sheetTranslateClass =
    sheetState === "expanded"
      ? "translate-y-0"
      : sheetState === "half"
        ? "translate-y-[38dvh]"
        : "translate-y-[calc(78dvh-72px-env(safe-area-inset-bottom,0px))]";

  return (
    <div
      data-lenis-prevent
      className={`flex-1 min-h-0 flex flex-col relative overflow-hidden ${
        isListCollapsed
          ? "lg:grid lg:grid-cols-1"
          : "lg:grid lg:grid-cols-[420px_minmax(0,1fr)] xl:grid-cols-[440px_minmax(0,1fr)]"
      }`}
    >
      {/* Desktop Collapsible List Sidebar */}
      <aside
        aria-label="Daftar dan penyaring sudut baca"
        className={
          isListCollapsed
            ? "hidden"
            : "hidden lg:flex lg:flex-col min-h-0 border-r border-border bg-background"
        }
      >
        {!selectedSlug ? (
          <>
            <div className="px-5 pt-4 pb-3 border-b border-border space-y-2.5 shrink-0">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  onClick={handleOpenSubmit}
                  className="flex-1 min-h-11 bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:opacity-90 font-semibold text-xs px-3"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  <span>Usulkan Spot</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleOpenContributions}
                  className="min-h-11 text-xs px-3 shrink-0"
                >
                  <Bookmark className="size-3.5" aria-hidden="true" />
                  <span>Kontribusi</span>
                </Button>
                <button
                  type="button"
                  onClick={() => setIsListCollapsed(true)}
                  aria-label="Sembunyikan daftar sudut baca"
                  title="Sembunyikan daftar"
                  className="size-11 shrink-0 inline-flex items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <PanelLeftClose className="size-4" aria-hidden="true" />
                </button>
              </div>

              <form
                onSubmit={handleSearchSubmit}
                role="search"
                aria-label="Cari sudut baca"
                className="flex items-center gap-2"
              >
                <div className="relative flex-1 min-w-0">
                  <label htmlFor="spots-search-desktop" className="sr-only">
                    Cari sudut baca, kota, atau alamat
                  </label>
                  <Search
                    className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="spots-search-desktop"
                    type="search"
                    value={searchDraft}
                    onChange={(event) => {
                      const next = event.target.value;
                      setSearchDraft(next);
                      if (next === "") {
                        onUpdateSearch({ q: undefined }, { replace: true });
                      }
                    }}
                    placeholder="Cari kafe buku, perpus, nama jalan..."
                    className="w-full min-h-11 rounded-lg border border-border bg-card pl-9 pr-10 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
                  />
                  {searchDraft && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchDraft("");
                        onUpdateSearch({ q: undefined }, { replace: true });
                      }}
                      aria-label="Bersihkan kata kunci"
                      className="size-11 absolute right-0 top-1/2 -translate-y-1/2 flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer rounded-r-lg focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
                <Button
                  type="submit"
                  variant="outline"
                  className="min-h-11 px-3.5"
                >
                  Cari
                </Button>
              </form>

              <div className="grid grid-cols-2 gap-2">
                <GlobalCountryCombobox
                  value={effectiveCountryCode}
                  onSelectCountry={handleSelectCountry}
                />
                <GlobalCityCombobox
                  countryCode={effectiveCountryCode}
                  cityValue={search.city}
                  onSelectCity={handleSelectCityOption}
                  onClearCity={handleClearCity}
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDesktopFacilities((prev) => !prev)}
                  aria-expanded={desktopFacilitiesOpen}
                  className={`min-h-11 flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                    search.facility
                      ? "border-foreground bg-foreground text-background font-semibold"
                      : desktopFacilitiesOpen
                        ? "border-foreground/40 bg-card text-foreground"
                        : "border-border bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                  <span>{activeFacilityLabel ?? "Filter Fasilitas"}</span>
                </button>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    aria-label="Reset semua filter"
                    title="Reset filter"
                    className="size-11 shrink-0 inline-flex items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div
                className="flex gap-1.5 overflow-x-auto pb-0.5 pr-5 scrollbar-none [mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)]"
                role="group"
                aria-label="Filter kategori sudut baca"
              >
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSearch({ category: undefined }, { replace: true })
                  }
                  aria-pressed={!search.category}
                  className={`min-h-11 shrink-0 rounded-lg border px-3 text-xs font-medium cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                    !search.category
                      ? "border-foreground bg-foreground text-background font-semibold"
                      : "border-border bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Semua
                </button>
                {spotCategoryValues.map((cat) => {
                  const active = search.category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() =>
                        onUpdateSearch(
                          { category: active ? undefined : cat },
                          { replace: true },
                        )
                      }
                      aria-pressed={active}
                      className={`min-h-11 shrink-0 inline-flex items-center gap-1.5 rounded-lg border px-3 text-xs font-medium cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                        active
                          ? "border-foreground bg-foreground text-background font-semibold"
                          : "border-border bg-card text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <SpotCategoryIcon
                        category={cat}
                        className="size-3.5 shrink-0"
                      />
                      <span>{SPOT_CATEGORY_LABELS[cat]}</span>
                    </button>
                  );
                })}
              </div>

              {desktopFacilitiesOpen && (
                <div
                  className="flex flex-wrap gap-1.5 pt-1"
                  role="group"
                  aria-label="Filter fasilitas kenyamanan"
                >
                  {FACILITY_CHIP_ORDER.map(({ key, label }) => {
                    const active = search.facility === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() =>
                          onUpdateSearch(
                            { facility: active ? undefined : key },
                            { replace: true },
                          )
                        }
                        aria-pressed={active}
                        className={`min-h-11 rounded-md border px-2.5 text-xs cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                          active
                            ? "border-foreground bg-foreground text-background font-semibold"
                            : "border-border bg-card text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}

              {gpsStatus && (
                <p
                  role={gpsStatus.tone === "error" ? "alert" : "status"}
                  className={`text-xs font-medium ${
                    gpsStatus.tone === "error"
                      ? "text-[var(--color-error)]"
                      : "text-muted-foreground"
                  }`}
                >
                  {gpsStatus.text}
                </p>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
              <div className="px-5 pt-3.5 pb-2.5 flex items-baseline justify-between gap-2">
                <h2 className="font-serif text-base font-bold text-foreground">
                  {locationSummaryLabel
                    ? `Sudut Baca ${locationSummaryLabel}`
                    : "Daftar Sudut Baca"}
                </h2>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  {isFetching
                    ? "Menyegarkan..."
                    : spots.length > 0 && spots.length < totalSpots
                      ? `${spots.length} / ${totalSpots} hasil`
                      : `${totalSpots} hasil`}
                </span>
              </div>

              <SpotListBody
                spots={spots}
                isLoading={isLoading}
                isError={isSpotsError}
                onRetry={() => void refetchSpots()}
                selectedSlug={selectedSlug}
                hasActiveFilters={hasActiveFilters}
                activeCity={search.city ?? activeCountryName}
                onSelectSpot={handleSelectSpot}
                onResetFilters={handleResetFilters}
                onOpenSubmitDialog={handleOpenSubmit}
              />
            </div>
          </>
        ) : (
          <div className="flex flex-col flex-1 min-h-0">
            <div className="px-5 py-2.5 border-b border-border flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={() => setIsListCollapsed(true)}
                aria-label="Sembunyikan panel sudut baca"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <PanelLeftClose className="size-3.5" aria-hidden="true" />
                <span>Tutup Panel</span>
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4">
              {activeSpot ? (
                <SpotDetailPanel
                  spot={activeSpot}
                  onClose={handleCloseDetail}
                  isAuthenticated={isAuthenticated}
                  onRequireAuth={requestAuthGate}
                  reportActionSlot={
                    <button
                      type="button"
                      onClick={() =>
                        handleReportSpot(activeSpot.slug, activeSpot.name, null)
                      }
                      className="min-h-11 inline-flex items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <Flag className="size-3.5" aria-hidden="true" />
                      <span>Laporkan / Koreksi</span>
                    </button>
                  }
                  reviewsSlot={
                    <SpotReviewsSection
                      spotSlug={activeSpot.slug}
                      spotName={activeSpot.name}
                      currentUserId={currentUserId}
                      onRequireAuth={requestAuthGate}
                      initialMyReview={detailSpot?.myReview}
                      onReportReview={(review) =>
                        handleReportSpot(
                          activeSpot.slug,
                          activeSpot.name,
                          review,
                        )
                      }
                    />
                  }
                />
              ) : isDetailLoading ? (
                <div
                  className="space-y-3 py-4"
                  aria-label="Memuat detail sudut baca"
                >
                  <div className="h-11 w-36 rounded-lg bg-muted animate-pulse" />
                  <div className="h-44 rounded-xl bg-muted animate-pulse" />
                  <div className="h-24 rounded-xl bg-muted animate-pulse" />
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-border p-5 space-y-3 text-center">
                  <p className="text-sm font-medium text-foreground">
                    Detail sudut baca belum tersedia atau sudah dipindahkan.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleCloseDetail}
                    className="min-h-11"
                  >
                    Kembali ke daftar
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </aside>

      {/* Main Map Area */}
      <div className="relative flex-1 min-h-0 h-full">
        {/* Desktop Floating Re-open Sidebar Pill when List is Collapsed */}
        {isListCollapsed && (
          <div className="hidden lg:flex items-center gap-2 absolute top-4 left-4 z-20">
            <button
              type="button"
              onClick={() => setIsListCollapsed(false)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-foreground/15 bg-card/95 px-3.5 text-xs font-semibold text-foreground shadow-lg backdrop-blur-md transition-colors hover:bg-card cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
            >
              <PanelLeftOpen
                className="size-4 text-[var(--color-accent)]"
                aria-hidden="true"
              />
              <span>Tampilkan Daftar ({totalSpots})</span>
            </button>
            <button
              type="button"
              onClick={handleOpenSubmit}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--color-accent)] px-3.5 text-xs font-semibold text-[var(--color-accent-ink)] shadow-lg hover:brightness-95 cursor-pointer"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Usulkan Spot</span>
            </button>
          </div>
        )}

        {/* Mobile Compact Search + Filter Trigger + Category Strip */}
        <div className="lg:hidden absolute top-[max(0.75rem,env(safe-area-inset-top,0px))] inset-x-3 z-20 flex flex-col gap-2 pointer-events-none">
          <div className="pointer-events-auto rounded-2xl border border-foreground/15 dark:border-white/15 bg-card/95 p-2 shadow-lg backdrop-blur-md space-y-2">
            <div className="flex items-center gap-1.5">
              <SmartBackButton
                fallbackTo="/app?tab=home"
                label="Kembali ke beranda"
                iconOnly
                className="md:hidden size-11 min-h-11 min-w-11 shrink-0 rounded-xl border border-border bg-background text-foreground hover:bg-muted"
              />
              <form
                onSubmit={handleSearchSubmit}
                role="search"
                aria-label="Cari sudut baca di ponsel"
                className="relative flex-1 min-w-0"
              >
                <label htmlFor="spots-search-mobile" className="sr-only">
                  Cari sudut baca atau kota
                </label>
                <Search
                  className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="spots-search-mobile"
                  type="search"
                  value={searchDraft}
                  onChange={(event) => {
                    const next = event.target.value;
                    setSearchDraft(next);
                    if (next === "") {
                      onUpdateSearch({ q: undefined }, { replace: true });
                    }
                  }}
                  placeholder={
                    search.city
                      ? `Cari di ${search.city}...`
                      : activeCountryName
                        ? `Cari di ${activeCountryName}...`
                        : "Cari tempat atau kota..."
                  }
                  className={`w-full min-h-11 rounded-xl border border-border bg-background pl-9 ${
                    searchDraft ? "pr-9" : "pr-3"
                  } text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring`}
                />
                {searchDraft && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchDraft("");
                      onUpdateSearch({ q: undefined }, { replace: true });
                    }}
                    aria-label="Bersihkan kata kunci"
                    className="size-10 absolute right-0.5 top-1/2 -translate-y-1/2 flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                )}
              </form>

              <button
                type="button"
                onClick={() => setIsMobileFilterOpen(true)}
                aria-label="Buka filter wilayah & fasilitas"
                className="relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-0 sm:px-3 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
              >
                <SlidersHorizontal className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">Filter</span>
                {activeFilterCount > 0 && (
                  <span className="absolute -top-1 -right-1 sm:static inline-flex size-4 items-center justify-center rounded-full bg-[var(--color-accent)] font-mono text-[10px] font-bold text-[var(--color-accent-ink)] ring-2 ring-card sm:ring-0">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={handleOpenSubmit}
                aria-label="Usulkan sudut baca"
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer"
              >
                <Plus className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div
              className="flex gap-1.5 overflow-x-auto pb-0.5 pr-4 scrollbar-none [mask-image:linear-gradient(to_right,black_calc(100%-20px),transparent)]"
              role="group"
              aria-label="Filter cepat kategori"
            >
              <button
                type="button"
                onClick={() =>
                  onUpdateSearch({ category: undefined }, { replace: true })
                }
                aria-pressed={!search.category}
                className={`min-h-10 shrink-0 rounded-lg border px-3 text-xs font-medium cursor-pointer ${
                  !search.category
                    ? "border-foreground bg-foreground text-background font-semibold"
                    : "border-border bg-background text-muted-foreground"
                }`}
              >
                Semua
              </button>
              {spotCategoryValues.map((cat) => {
                const active = search.category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() =>
                      onUpdateSearch(
                        { category: active ? undefined : cat },
                        { replace: true },
                      )
                    }
                    aria-pressed={active}
                    className={`min-h-10 shrink-0 inline-flex items-center gap-1.5 rounded-lg border px-3 text-xs font-medium cursor-pointer ${
                      active
                        ? "border-foreground bg-foreground text-background font-semibold"
                        : "border-border bg-background text-muted-foreground"
                    }`}
                  >
                    <SpotCategoryIcon
                      category={cat}
                      className="size-3.5 shrink-0"
                    />
                    <span>{SPOT_CATEGORY_LABELS[cat]}</span>
                  </button>
                );
              })}
            </div>

            {gpsStatus && (
              <p
                role={gpsStatus.tone === "error" ? "alert" : "status"}
                className={`text-xs font-medium px-1 ${
                  gpsStatus.tone === "error"
                    ? "text-[var(--color-error)]"
                    : "text-muted-foreground"
                }`}
              >
                {gpsStatus.text}
              </p>
            )}
          </div>

          {showSearchAreaButton && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={handleSearchThisArea}
                className="pointer-events-auto min-h-11 inline-flex items-center gap-1.5 rounded-lg border border-foreground/15 dark:border-white/15 bg-card/95 px-4 py-2 text-xs font-semibold text-foreground shadow-md backdrop-blur-sm cursor-pointer"
              >
                <Search
                  className="size-3.5 text-[var(--color-accent-text)]"
                  aria-hidden="true"
                />
                <span>Cari di area ini</span>
              </button>
            </div>
          )}
        </div>

        <ReadingSpotsMap
          cacheKey="spots-explorer"
          spots={spots}
          selectedSpotSlug={selectedSlug}
          userLocation={userLocation}
          initialCenter={initialCenter}
          initialBounds={initialCountryBounds}
          boundsPadding={(w) =>
            w < 1024
              ? { top: 132, right: 14, bottom: 88, left: 14 }
              : { top: 44, right: 36, bottom: 44, left: 36 }
          }
          cameraRequest={cameraRequest}
          boundsRequest={boundsRequest}
          boundaryFocus={boundaryFocus}
          onSelectSpot={handleSelectSpot}
          onViewportChange={setPendingViewport}
          showSearchAreaButton={showSearchAreaButton}
          onSearchThisArea={handleSearchThisArea}
          onRequestMyLocation={handleRequestMyLocation}
          isLocating={isLocating}
          isFetching={isFetching}
          bottomControlsOffsetClass={
            sheetState === "collapsed"
              ? "bottom-[calc(84px+env(safe-area-inset-bottom,0px))] lg:bottom-4"
              : "bottom-[42dvh] lg:bottom-4"
          }
        />

        {/* Mobile Touch-Draggable Bottom Sheet */}
        <section
          aria-label="Panel daftar dan detail sudut baca"
          style={
            sheetDragDeltaY !== 0
              ? { transform: `translateY(${sheetDragDeltaY}px)` }
              : undefined
          }
          className={`lg:hidden absolute inset-x-0 bottom-0 z-30 h-[78dvh] flex flex-col rounded-t-2xl border-t border-border bg-background shadow-[0_-12px_32px_-8px_rgba(0,0,0,0.22)] transition-transform duration-200 ease-out motion-reduce:transition-none ${sheetTranslateClass}`}
        >
          <div
            onPointerDown={handleSheetPointerDown}
            onPointerMove={handleSheetPointerMove}
            onPointerUp={handleSheetPointerUp}
            onPointerCancel={() => {
              sheetDragStartYRef.current = null;
              setSheetDragDeltaY(0);
            }}
            className={`h-[72px] shrink-0 px-4 flex items-center justify-between gap-2 touch-none select-none ${
              sheetState !== "collapsed" ? "border-b border-border" : ""
            }`}
          >
            <button
              type="button"
              onClick={cycleSheetState}
              aria-expanded={sheetState !== "collapsed"}
              className="min-h-11 flex-1 min-w-0 flex flex-col justify-center text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-ring rounded-lg px-1"
            >
              <span
                className="w-10 h-1 rounded-full bg-border mx-auto mb-1.5"
                aria-hidden="true"
              />
              <span className="font-serif text-sm font-bold text-foreground truncate">
                {activeSpot
                  ? activeSpot.name
                  : `${totalSpots} sudut baca${locationSummaryLabel ? ` ${locationSummaryLabel}` : ""}`}
              </span>
            </button>

            <button
              type="button"
              onClick={handleOpenContributions}
              aria-label="Kontribusi dan simpanan saya"
              className="size-11 shrink-0 rounded-lg border border-border bg-card flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Bookmark className="size-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() =>
                setSheetState((prev) =>
                  prev === "collapsed" ? "half" : "collapsed",
                )
              }
              aria-label={
                sheetState === "collapsed"
                  ? "Buka panel daftar sudut baca"
                  : "Tutup panel daftar sudut baca"
              }
              className="size-11 shrink-0 rounded-lg border border-border bg-card flex items-center justify-center text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
            >
              {sheetState === "collapsed" ? (
                <ChevronUp className="size-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="size-4" aria-hidden="true" />
              )}
            </button>
          </div>

          <div
            inert={sheetState === "collapsed"}
            className={`flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y pb-[max(1rem,env(safe-area-inset-bottom,0px))] ${
              sheetState === "collapsed" ? "invisible" : ""
            }`}
          >
            {selectedSlug ? (
              <div className="px-4 py-3">
                {activeSpot ? (
                  <SpotDetailPanel
                    spot={activeSpot}
                    onClose={handleCloseDetail}
                    isAuthenticated={isAuthenticated}
                    onRequireAuth={requestAuthGate}
                    reportActionSlot={
                      <button
                        type="button"
                        onClick={() =>
                          handleReportSpot(
                            activeSpot.slug,
                            activeSpot.name,
                            null,
                          )
                        }
                        className="min-h-11 inline-flex items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <Flag className="size-3.5" aria-hidden="true" />
                        <span>Laporkan</span>
                      </button>
                    }
                    reviewsSlot={
                      <SpotReviewsSection
                        spotSlug={activeSpot.slug}
                        spotName={activeSpot.name}
                        currentUserId={currentUserId}
                        onRequireAuth={requestAuthGate}
                        initialMyReview={detailSpot?.myReview}
                        onReportReview={(review) =>
                          handleReportSpot(
                            activeSpot.slug,
                            activeSpot.name,
                            review,
                          )
                        }
                      />
                    }
                  />
                ) : isDetailLoading ? (
                  <div
                    className="space-y-3 py-4"
                    aria-label="Memuat detail sudut baca"
                  >
                    <div className="h-11 w-36 rounded-lg bg-muted animate-pulse" />
                    <div className="h-44 rounded-xl bg-muted animate-pulse" />
                    <div className="h-24 rounded-xl bg-muted animate-pulse" />
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-border p-5 space-y-3 text-center">
                    <p className="text-sm font-medium text-foreground">
                      Detail sudut baca belum tersedia atau sudah dipindahkan.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleCloseDetail}
                      className="min-h-11"
                    >
                      Kembali ke daftar
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <SpotListBody
                spots={spots}
                isLoading={isLoading}
                isError={isSpotsError}
                onRetry={() => void refetchSpots()}
                selectedSlug={selectedSlug}
                hasActiveFilters={hasActiveFilters}
                activeCity={search.city ?? activeCountryName}
                onSelectSpot={handleSelectSpot}
                onResetFilters={handleResetFilters}
                onOpenSubmitDialog={handleOpenSubmit}
              />
            )}
          </div>
        </section>
      </div>

      {/* Mobile Filter Drawer Dialog (Country, City, Facilities, Reset) */}
      <dialog
        ref={mobileFilterDialogRef}
        {...({ closedby: "any" } as Record<string, string>)}
        data-lenis-prevent=""
        aria-labelledby="mobile-spots-filter-title"
        onClose={() => setIsMobileFilterOpen(false)}
        className="m-auto w-[min(460px,calc(100vw-24px))] max-h-[calc(100dvh-24px)] overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-2xl backdrop:bg-black/60"
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-border">
          <h2
            id="mobile-spots-filter-title"
            className="font-serif text-lg font-bold text-foreground"
          >
            Filter Peta Sudut Baca
          </h2>
          <button
            type="button"
            onClick={() => setIsMobileFilterOpen(false)}
            aria-label="Tutup filter"
            className="size-10 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <span className="block font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              Negara
            </span>
            <GlobalCountryCombobox
              value={effectiveCountryCode}
              onSelectCountry={handleSelectCountry}
            />
          </div>

          <div className="space-y-1.5">
            <span className="block font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              Kota (Pencarian Global)
            </span>
            <GlobalCityCombobox
              countryCode={effectiveCountryCode}
              cityValue={search.city}
              onSelectCity={handleSelectCityOption}
              onClearCity={handleClearCity}
            />
          </div>

          <div className="space-y-2">
            <span className="block font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              Fasilitas Kenyamanan
            </span>
            <div className="flex flex-wrap gap-2">
              {FACILITY_CHIP_ORDER.map(({ key, label }) => {
                const active = search.facility === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      onUpdateSearch(
                        { facility: active ? undefined : key },
                        { replace: true },
                      )
                    }
                    aria-pressed={active}
                    className={`min-h-11 rounded-lg border px-3 text-xs cursor-pointer transition-colors ${
                      active
                        ? "border-foreground bg-foreground text-background font-semibold"
                        : "border-border bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-6 flex items-center gap-2 pt-3 border-t border-border">
          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                handleResetFilters();
                setIsMobileFilterOpen(false);
              }}
              className="min-h-11 text-xs"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>Reset</span>
            </Button>
          )}
          <Button
            type="button"
            onClick={() => setIsMobileFilterOpen(false)}
            className="flex-1 min-h-11 bg-[var(--color-accent)] text-[var(--color-accent-ink)] text-xs font-semibold"
          >
            Lihat {totalSpots} Hasil
          </Button>
        </div>
      </dialog>

      {isAuthenticated && (
        <SubmitSpotDialog
          open={isSubmitOpen}
          onClose={() => setIsSubmitOpen(false)}
          defaultCity={search.city}
          defaultCenter={
            activeSpot
              ? { lat: activeSpot.latitude, lng: activeSpot.longitude }
              : userLocation
                ? userLocation
                : search.city &&
                    typeof search.lat === "number" &&
                    typeof search.lng === "number"
                  ? { lat: search.lat, lng: search.lng }
                  : spots[0]
                    ? { lat: spots[0].latitude, lng: spots[0].longitude }
                    : { lat: -6.2088, lng: 106.8456 }
          }
          onOpenExistingSpot={(slug) => {
            setIsSubmitOpen(false);
            handleSelectSpot(slug);
          }}
          onOpenMyContributions={() => {
            setIsSubmitOpen(false);
            setIsMySpotsOpen(true);
          }}
        />
      )}

      <MySpotsDrawer
        open={isMySpotsOpen && isAuthenticated}
        onClose={() => setIsMySpotsOpen(false)}
        onSelectSpot={handleSelectSpot}
        onOpenSubmitDialog={handleOpenSubmit}
      />

      {reportTarget && isAuthenticated && (
        <ReportSpotDialog
          open={Boolean(reportTarget)}
          onClose={() => setReportTarget(null)}
          spotSlug={reportTarget.spotSlug}
          spotName={reportTarget.spotName}
          reviewTarget={reportTarget.reviewTarget}
        />
      )}

      <AuthGateDialog
        isOpen={Boolean(authGate)}
        onClose={() => setAuthGate(null)}
        title={authGate?.title}
        description={authGate?.description}
      />
    </div>
  );
}

type SpotListBodyProps = {
  spots: ReadingSpotSummaryDto[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  selectedSlug: string;
  hasActiveFilters: boolean;
  activeCity?: string;
  onSelectSpot: (slug: string) => void;
  onResetFilters: () => void;
  onOpenSubmitDialog: () => void;
};

function SpotListBody({
  spots,
  isLoading,
  isError,
  onRetry,
  selectedSlug,
  hasActiveFilters,
  activeCity,
  onSelectSpot,
  onResetFilters,
  onOpenSubmitDialog,
}: SpotListBodyProps) {
  if (isLoading) {
    return (
      <div className="ruled-index" aria-label="Memuat sudut baca">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="px-5 py-4 space-y-2">
            <div className="h-3 w-24 rounded bg-muted animate-pulse" />
            <div className="h-5 w-3/4 rounded bg-muted animate-pulse" />
            <div className="h-3 w-1/2 rounded bg-muted animate-pulse" />
          </div>
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <div className="px-5 py-4">
        <div className="rounded-xl border border-destructive/30 bg-card p-5 text-center space-y-3">
          <MapPin
            className="size-6 text-destructive mx-auto"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <p className="font-serif text-base font-bold text-foreground">
              Gagal memuat data sudut baca
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Terjadi kendala saat mengambil daftar lokasi dari server. Periksa
              koneksi lalu coba muat ulang.
            </p>
          </div>
          <Button
            type="button"
            onClick={onRetry}
            className="min-h-11 bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:opacity-90 font-semibold text-xs"
          >
            Coba Lagi
          </Button>
        </div>
      </div>
    );
  }

  if (spots.length === 0) {
    return (
      <div className="px-5 py-4">
        <div className="rounded-xl border border-dashed border-border bg-card p-5 text-center space-y-3">
          <MapPin
            className="size-6 text-muted-foreground mx-auto"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <p className="font-serif text-base font-bold text-foreground">
              {activeCity
                ? `Belum ada sudut baca di ${activeCity}?`
                : "Belum ada sudut baca pada filter ini"}
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Usulkan tempat pertamamu, atau coba ganti negara/kota, hapus kata
              kunci, dan geser peta ke area lain.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              type="button"
              onClick={onOpenSubmitDialog}
              className="min-h-11 bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:opacity-90 font-semibold text-xs"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Usulkan Tempat Pertamamu</span>
            </Button>
            {hasActiveFilters && (
              <Button
                type="button"
                variant="outline"
                onClick={onResetFilters}
                className="min-h-11 text-xs"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                Reset Semua Filter
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <ul className="ruled-index pb-4" aria-label="Hasil sudut baca">
      {spots.map((spot) => {
        const isSelected = spot.slug === selectedSlug;
        const verifiedLabel = formatVerifiedBadge(spot.verifiedBadge);
        const distanceLabel = formatDistanceMeters(spot.distanceMeters);
        const facilities = getActiveFacilityChips(spot.facilities).slice(0, 3);

        return (
          <li
            key={spot.id}
            className={`relative transition-colors ${
              isSelected ? "bg-card" : "hover:bg-card/70"
            }`}
          >
            {isSelected && (
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 w-[3px] bg-[var(--color-accent)]"
              />
            )}

            <div className="px-5 py-3.5 flex items-start justify-between gap-3">
              <button
                type="button"
                onClick={() => onSelectSpot(spot.slug)}
                className="min-h-11 flex-1 min-w-0 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-ring rounded-xs"
              >
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]">
                  <SpotCategoryIcon
                    category={spot.category}
                    className="size-3.5 shrink-0 text-muted-foreground"
                  />
                  <span className="font-medium text-muted-foreground">
                    {formatSpotCategory(spot.category)}
                  </span>
                  {verifiedLabel && (
                    <>
                      <span
                        className="text-muted-foreground/60"
                        aria-hidden="true"
                      >
                        ·
                      </span>
                      <span
                        className={
                          spot.verifiedBadge === "partner"
                            ? "font-semibold text-[var(--color-accent-text)]"
                            : "font-medium text-[var(--color-green)]"
                        }
                      >
                        {verifiedLabel}
                      </span>
                    </>
                  )}
                </div>

                <h3 className="font-serif text-[15.5px] font-semibold text-foreground leading-snug mt-0.5">
                  {spot.name}
                </h3>

                <p className="text-xs text-muted-foreground truncate mt-0.5">
                  {spot.address} · {spot.city}
                  {spot.countryCode && spot.countryCode !== "ID"
                    ? `, ${spot.country || spot.countryCode}`
                    : ""}
                </p>

                {(facilities.length > 0 ||
                  spot.ratingCount > 0 ||
                  distanceLabel) && (
                  <div className="flex items-center justify-between gap-3 mt-2">
                    <p className="text-[11px] text-muted-foreground truncate">
                      {facilities.map((fac) => fac.label).join(" · ")}
                    </p>

                    <div className="flex items-center gap-2.5 font-mono text-[11px] tabular-nums text-muted-foreground shrink-0 ml-auto">
                      {spot.ratingCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-foreground">
                          <Star
                            className="size-3 text-[var(--color-accent)]"
                            aria-hidden="true"
                          />
                          {spot.ratingAvg.toFixed(1)}
                        </span>
                      )}
                      {distanceLabel && (
                        <span className="inline-flex items-center gap-1">
                          <Navigation className="size-3" aria-hidden="true" />
                          {distanceLabel}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
