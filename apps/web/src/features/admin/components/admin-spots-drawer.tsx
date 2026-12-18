import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Flag,
  MapPin,
  RotateCcw,
  Save,
  Star,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import {
  WORLD_COUNTRIES,
  findCountryByCode,
} from "@starter/shared/geo/countries";
import type {
  AdminSpotModerationItemDto,
  AdminSpotReviewModerationRowDto,
  ReadingSpotReportDto,
  SpotCategory,
  SpotFacilitiesDto,
  SpotNoiseLevel,
  SpotPriceRange,
  SpotVerifiedBadge,
} from "@starter/shared/types";
import {
  adminCreateSpotSchema,
  moderateSpotSchema,
  spotCategoryValues,
  type AdminCreateSpotInput,
  type ModerateSpotInput,
} from "@starter/shared/validators/spots";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { SpotPinPickerMap } from "@/features/spots/components/spot-pin-picker-map";
import {
  FACILITY_CHIP_ORDER,
  SPOT_CATEGORY_LABELS,
  SPOT_NOISE_LEVEL_OPTIONS,
  SPOT_PRICE_RANGE_OPTIONS,
  SPOT_REPORT_REASON_LABELS,
  buildGoogleMapsPlaceUrl,
  formatSpotCategory,
} from "@/features/spots/spots-helpers";
import {
  CountryFlagLabel,
  formatCountryOptionLabel,
} from "../admin-catalog-partners-formatters";
import {
  adminBadgeToneClass,
  formatDateTimeId,
} from "../admin-finance-formatters";
import {
  SPOT_VERIFIED_BADGE_OPTIONS,
  formatDeduplicatedSpotAddress,
  formatReportStatus,
  formatSpotStatusBadge,
  formatSpotVerifiedBadgeTone,
  getOperationsErrorMessage,
} from "../admin-operations-formatters";
import {
  useAdminSpotReviews,
  useCreateAdminSpot,
  useDeleteAdminSpotReview,
  useModerateAdminSpot,
  useResolveAdminSpotReport,
} from "../hooks";

type DrawerTab = "profile" | "map" | "reports_reviews";

type SpotManageDrawerProps = {
  spot: AdminSpotModerationItemDto | null;
  canManage: boolean;
  onClose: () => void;
  onSuccessMessage: (msg: string) => void;
};

export function SpotManageDrawer({
  spot,
  canManage,
  onClose,
  onSuccessMessage,
}: SpotManageDrawerProps) {
  const drawerRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dlg = drawerRef.current;
    if (!dlg) return;
    if (spot) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [spot]);

  return (
    <dialog
      ref={drawerRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === drawerRef.current) onClose();
      }}
      className="ml-auto my-0 mr-0 h-full max-h-none w-[min(100vw,740px)] overflow-hidden border-l border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-2xl backdrop:bg-black/50"
    >
      {spot && (
        <SpotManageDrawerBody
          key={`${spot.id}:${spot.updatedAt}`}
          spot={spot}
          titleId={titleId}
          canManage={canManage}
          onClose={onClose}
          onSuccessMessage={onSuccessMessage}
        />
      )}
    </dialog>
  );
}

function SpotManageDrawerBody({
  spot,
  titleId,
  canManage,
  onClose,
  onSuccessMessage,
}: {
  spot: AdminSpotModerationItemDto;
  titleId: string;
  canManage: boolean;
  onClose: () => void;
  onSuccessMessage: (msg: string) => void;
}) {
  const fieldPrefix = useId();
  const [drawerTab, setDrawerTab] = useState<DrawerTab>(
    spot.openReportsCount > 0 ? "reports_reviews" : "profile",
  );
  const [reviewOffset, setReviewOffset] = useState(0);
  const [localError, setLocalError] = useState<string | null>(null);

  // Editable spot fields
  const [name, setName] = useState(spot.name);
  const [category, setCategory] = useState<SpotCategory>(spot.category);
  const [verifiedBadge, setVerifiedBadge] = useState<SpotVerifiedBadge>(
    spot.verifiedBadge,
  );
  const [countryCode, setCountryCode] = useState(
    (spot.countryCode || "ID").toUpperCase(),
  );
  const [city, setCity] = useState(spot.city);
  const [province, setProvince] = useState(spot.province ?? "");
  const [district, setDistrict] = useState(spot.district ?? "");
  const [address, setAddress] = useState(spot.address);
  const [openingHoursText, setOpeningHoursText] = useState(
    spot.openingHoursText ?? "",
  );
  const [priceRange, setPriceRange] = useState<SpotPriceRange>(spot.priceRange);
  const [noiseLevel, setNoiseLevel] = useState<SpotNoiseLevel>(spot.noiseLevel);
  const [googleMapsUrl, setGoogleMapsUrl] = useState(spot.googleMapsUrl ?? "");
  const [instagramHandle, setInstagramHandle] = useState(
    spot.instagramHandle ?? "",
  );
  const [websiteUrl, setWebsiteUrl] = useState(spot.websiteUrl ?? "");
  const [coverUrl, setCoverUrl] = useState(spot.coverUrl ?? "");
  const [description, setDescription] = useState(spot.description ?? "");
  const [facilities, setFacilities] = useState<SpotFacilitiesDto>(
    spot.facilities ?? {},
  );
  const [latitude, setLatitude] = useState(spot.latitude);
  const [longitude, setLongitude] = useState(spot.longitude);

  // Confirmation dialogs inside drawer
  const [statusDialog, setStatusDialog] = useState<
    null | { kind: "reject" } | { kind: "close" }
  >(null);
  const [rejectionReason, setRejectionReason] = useState(
    spot.rejectionReason ?? "",
  );

  const [reportDialog, setReportDialog] = useState<{
    report: ReadingSpotReportDto;
    status: "resolved" | "dismissed";
  } | null>(null);
  const [reportNote, setReportNote] = useState("");

  const [reviewDeleteDialog, setReviewDeleteDialog] =
    useState<AdminSpotReviewModerationRowDto | null>(null);
  const [reviewDeleteReason, setReviewDeleteReason] = useState("");
  const [resolveRelatedReports, setResolveRelatedReports] = useState(true);

  const confirmDialogRef = useRef<HTMLDialogElement | null>(null);
  const confirmCancelRef = useRef<HTMLButtonElement | null>(null);
  const confirmTitleId = useId();

  const moderateMutation = useModerateAdminSpot();
  const resolveReportMutation = useResolveAdminSpotReport();
  const deleteReviewMutation = useDeleteAdminSpotReview();

  const reviewsQuery = useAdminSpotReviews(
    spot.id,
    { limit: 15, offset: reviewOffset },
    { enabled: drawerTab === "reports_reviews" },
  );

  const anyModalOpen = Boolean(
    statusDialog || reportDialog || reviewDeleteDialog,
  );
  const isBusy =
    moderateMutation.isPending ||
    resolveReportMutation.isPending ||
    deleteReviewMutation.isPending;

  useEffect(() => {
    const dlg = confirmDialogRef.current;
    if (!dlg) return;
    if (anyModalOpen) {
      if (!dlg.open) dlg.showModal();
      window.requestAnimationFrame(() => confirmCancelRef.current?.focus());
    } else if (dlg.open) {
      dlg.close();
    }
  }, [anyModalOpen]);

  const statusMeta = formatSpotStatusBadge(spot.status ?? "pending_review");
  const verifiedBadgeMeta = formatSpotVerifiedBadgeTone(spot.verifiedBadge);
  const placeUrl = buildGoogleMapsPlaceUrl(spot);

  const buildPatch = (): Partial<ModerateSpotInput> => {
    const patch: Partial<ModerateSpotInput> = {};
    if (name.trim() !== spot.name) patch.name = name.trim();
    if (category !== spot.category) patch.category = category;
    if (verifiedBadge !== spot.verifiedBadge) {
      patch.verifiedBadge = verifiedBadge;
    }
    const nextCountryCode = countryCode.trim().toUpperCase();
    if (nextCountryCode !== (spot.countryCode || "ID").toUpperCase()) {
      patch.countryCode = nextCountryCode;
      patch.country =
        findCountryByCode(nextCountryCode)?.nameId ?? nextCountryCode;
    }
    if (city.trim() !== spot.city) patch.city = city.trim();
    if (province.trim() !== (spot.province ?? "")) {
      patch.province = province.trim() || undefined;
    }
    if (district.trim() !== (spot.district ?? "")) {
      patch.district = district.trim() || null;
    }
    if (address.trim() !== spot.address) patch.address = address.trim();
    if (openingHoursText.trim() !== (spot.openingHoursText ?? "")) {
      patch.openingHoursText = openingHoursText.trim() || null;
    }
    if (priceRange !== spot.priceRange) patch.priceRange = priceRange;
    if (noiseLevel !== spot.noiseLevel) patch.noiseLevel = noiseLevel;
    if (googleMapsUrl.trim() !== (spot.googleMapsUrl ?? "")) {
      patch.googleMapsUrl = googleMapsUrl.trim() || null;
    }
    if (instagramHandle.trim() !== (spot.instagramHandle ?? "")) {
      patch.instagramHandle = instagramHandle.trim() || null;
    }
    if (websiteUrl.trim() !== (spot.websiteUrl ?? "")) {
      patch.websiteUrl = websiteUrl.trim() || null;
    }
    if (coverUrl.trim() !== (spot.coverUrl ?? "")) {
      patch.coverUrl = coverUrl.trim() || null;
    }
    if (description.trim() !== (spot.description ?? "")) {
      patch.description = description.trim() || null;
    }

    const facilitiesChanged = FACILITY_CHIP_ORDER.some(
      ({ key }) => Boolean(facilities[key]) !== Boolean(spot.facilities?.[key]),
    );
    if (facilitiesChanged) {
      patch.facilities = facilities;
    }

    if (
      Math.abs(latitude - spot.latitude) > 1e-6 ||
      Math.abs(longitude - spot.longitude) > 1e-6
    ) {
      patch.latitude = latitude;
      patch.longitude = longitude;
    }

    return patch;
  };

  const runModeration = async (
    action: ModerateSpotInput["action"],
    successLabel: string,
    extraReason?: string,
  ) => {
    setLocalError(null);
    const candidate: ModerateSpotInput = {
      action,
      ...buildPatch(),
      ...(extraReason !== undefined ? { rejectionReason: extraReason } : {}),
    };
    const parsed = moderateSpotSchema.safeParse(candidate);
    if (!parsed.success) {
      setLocalError(
        parsed.error.issues[0]?.message ?? "Periksa kembali data sudut baca.",
      );
      return;
    }
    try {
      await moderateMutation.mutateAsync({ id: spot.id, input: parsed.data });
      onSuccessMessage(`${spot.name}: ${successLabel}`);
      setStatusDialog(null);
    } catch (err) {
      setLocalError(
        getOperationsErrorMessage(
          err,
          `Gagal menyimpan perubahan untuk ${spot.name}.`,
        ),
      );
    }
  };

  const handleConfirmModalSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    try {
      if (statusDialog?.kind === "reject") {
        await runModeration("reject", "Usulan ditolak", rejectionReason.trim());
      } else if (statusDialog?.kind === "close") {
        await runModeration("mark_closed", "Ditandai tutup permanen");
      } else if (reportDialog) {
        await resolveReportMutation.mutateAsync({
          spotId: spot.id,
          reportId: reportDialog.report.id,
          input: {
            status: reportDialog.status,
            resolutionNote: reportNote.trim(),
          },
        });
        onSuccessMessage(
          reportDialog.status === "resolved"
            ? `Laporan pada ${spot.name} berhasil diselesaikan.`
            : `Laporan pada ${spot.name} ditandai diabaikan.`,
        );
        setReportDialog(null);
        setReportNote("");
      } else if (reviewDeleteDialog) {
        const res = await deleteReviewMutation.mutateAsync({
          spotId: spot.id,
          reviewId: reviewDeleteDialog.id,
          input: {
            reason: reviewDeleteReason.trim(),
            resolveRelatedReports,
          },
        });
        onSuccessMessage(
          `Ulasan dihapus. Rating sudut baca diperbarui menjadi ${res.ratingAvg.toFixed(1)} (${res.ratingCount} ulasan).`,
        );
        setReviewDeleteDialog(null);
        setReviewDeleteReason("");
      }
    } catch (err) {
      setLocalError(
        getOperationsErrorMessage(err, "Gagal memproses tindakan moderasi."),
      );
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* Drawer Header */}
      <header className="shrink-0 border-b border-[var(--color-rule)] bg-[var(--color-paper)] px-5 py-4 space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${adminBadgeToneClass(statusMeta.tone)}`}
              >
                {statusMeta.label}
              </span>
              <span className="rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                {formatSpotCategory(spot.category)}
              </span>
              {verifiedBadgeMeta && (
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${adminBadgeToneClass(verifiedBadgeMeta.tone)}`}
                >
                  {verifiedBadgeMeta.label}
                </span>
              )}
              {spot.openReportsCount > 0 && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${adminBadgeToneClass("danger")}`}
                >
                  <Flag className="size-3" aria-hidden="true" />
                  <span className="font-mono tabular-nums">
                    {spot.openReportsCount} laporan
                  </span>
                </span>
              )}
            </div>

            <h2
              id={titleId}
              className="font-serif text-lg font-bold text-foreground leading-snug"
            >
              {spot.name}
            </h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {formatDeduplicatedSpotAddress(spot)}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel sudut baca"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-foreground hover:bg-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-3">
            <CountryFlagLabel code={spot.countryCode} showCode />
            <span className="font-mono tabular-nums">
              {spot.latitude.toFixed(5)}, {spot.longitude.toFixed(5)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {spot.status === "published" && (
              <a
                href={`/spots/${encodeURIComponent(spot.slug)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 text-xs font-medium text-foreground hover:bg-muted"
              >
                <span>Halaman Publik</span>
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            )}
            <a
              href={placeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 text-xs font-medium text-foreground hover:bg-muted"
            >
              <MapPin className="size-3" aria-hidden="true" />
              <span>Google Maps</span>
              <ExternalLink className="size-3" aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Sub-tabs */}
        <div
          role="tablist"
          aria-label="Bagian pengelolaan sudut baca"
          className="flex flex-nowrap items-center gap-5 overflow-x-auto pt-1 -mb-4"
        >
          {(
            [
              { id: "profile", label: "Profil & Fasilitas" },
              { id: "map", label: "Peta & Koordinat" },
              {
                id: "reports_reviews",
                label: `Laporan & Ulasan (${spot.openReportsCount + (spot.reviewsCount ?? spot.ratingCount)})`,
              },
            ] as const
          ).map((tab) => {
            const active = drawerTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setDrawerTab(tab.id)}
                className={`relative min-h-11 shrink-0 whitespace-nowrap px-1 pb-2.5 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                  active
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[3px] rounded-t-full bg-[var(--color-accent)]"
                  />
                )}
              </button>
            );
          })}
        </div>
      </header>

      {/* Drawer Body */}
      <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-5">
        {localError && (
          <div
            role="alert"
            className={`rounded-xl border px-4 py-3 text-xs font-medium ${adminBadgeToneClass("danger")}`}
          >
            {localError}
          </div>
        )}

        {drawerTab === "profile" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor={`${fieldPrefix}-name`}
                  className="text-xs font-semibold text-foreground"
                >
                  Nama tempat
                </label>
                <input
                  id={`${fieldPrefix}-name`}
                  disabled={!canManage}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm text-foreground disabled:opacity-65"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${fieldPrefix}-category`}
                  className="text-xs font-semibold text-foreground"
                >
                  Kategori
                </label>
                <select
                  id={`${fieldPrefix}-category`}
                  disabled={!canManage}
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SpotCategory)}
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium text-foreground disabled:opacity-65"
                >
                  {spotCategoryValues.map((cat) => (
                    <option key={cat} value={cat}>
                      {SPOT_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${fieldPrefix}-badge`}
                  className="text-xs font-semibold text-foreground"
                >
                  Lencana kurasi
                </label>
                <select
                  id={`${fieldPrefix}-badge`}
                  disabled={!canManage}
                  value={verifiedBadge}
                  onChange={(e) =>
                    setVerifiedBadge(e.target.value as SpotVerifiedBadge)
                  }
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium text-foreground disabled:opacity-65"
                >
                  {SPOT_VERIFIED_BADGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${fieldPrefix}-country`}
                  className="text-xs font-semibold text-foreground"
                >
                  Negara
                </label>
                <select
                  id={`${fieldPrefix}-country`}
                  disabled={!canManage}
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium text-foreground disabled:opacity-65"
                >
                  {WORLD_COUNTRIES.map((country) => (
                    <option key={country.code} value={country.code}>
                      {formatCountryOptionLabel(country.code)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${fieldPrefix}-city`}
                  className="text-xs font-semibold text-foreground"
                >
                  Kota / Kabupaten
                </label>
                <input
                  id={`${fieldPrefix}-city`}
                  disabled={!canManage}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm text-foreground disabled:opacity-65"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${fieldPrefix}-province`}
                  className="text-xs font-semibold text-foreground"
                >
                  Provinsi / Wilayah
                </label>
                <input
                  id={`${fieldPrefix}-province`}
                  disabled={!canManage}
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm text-foreground disabled:opacity-65"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${fieldPrefix}-district`}
                  className="text-xs font-semibold text-foreground"
                >
                  Kecamatan (opsional)
                </label>
                <input
                  id={`${fieldPrefix}-district`}
                  disabled={!canManage}
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm text-foreground disabled:opacity-65"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${fieldPrefix}-hours`}
                  className="text-xs font-semibold text-foreground"
                >
                  Jam operasional
                </label>
                <input
                  id={`${fieldPrefix}-hours`}
                  disabled={!canManage}
                  value={openingHoursText}
                  onChange={(e) => setOpeningHoursText(e.target.value)}
                  placeholder="Setiap hari 09.00 - 21.00"
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm text-foreground disabled:opacity-65"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${fieldPrefix}-price`}
                  className="text-xs font-semibold text-foreground"
                >
                  Kisaran biaya
                </label>
                <select
                  id={`${fieldPrefix}-price`}
                  disabled={!canManage}
                  value={priceRange}
                  onChange={(e) =>
                    setPriceRange(e.target.value as SpotPriceRange)
                  }
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium text-foreground disabled:opacity-65"
                >
                  {SPOT_PRICE_RANGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${fieldPrefix}-noise`}
                  className="text-xs font-semibold text-foreground"
                >
                  Suasana
                </label>
                <select
                  id={`${fieldPrefix}-noise`}
                  disabled={!canManage}
                  value={noiseLevel}
                  onChange={(e) =>
                    setNoiseLevel(e.target.value as SpotNoiseLevel)
                  }
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium text-foreground disabled:opacity-65"
                >
                  {SPOT_NOISE_LEVEL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${fieldPrefix}-maps`}
                  className="text-xs font-semibold text-foreground"
                >
                  Tautan Google Maps
                </label>
                <input
                  id={`${fieldPrefix}-maps`}
                  disabled={!canManage}
                  value={googleMapsUrl}
                  onChange={(e) => setGoogleMapsUrl(e.target.value)}
                  placeholder="https://maps.app.goo.gl/..."
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-mono text-foreground disabled:opacity-65"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${fieldPrefix}-ig`}
                  className="text-xs font-semibold text-foreground"
                >
                  Instagram (tanpa @)
                </label>
                <input
                  id={`${fieldPrefix}-ig`}
                  disabled={!canManage}
                  value={instagramHandle}
                  onChange={(e) => setInstagramHandle(e.target.value)}
                  placeholder="kedai.aksara"
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm text-foreground disabled:opacity-65"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${fieldPrefix}-web`}
                  className="text-xs font-semibold text-foreground"
                >
                  Situs web
                </label>
                <input
                  id={`${fieldPrefix}-web`}
                  disabled={!canManage}
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://..."
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-mono text-foreground disabled:opacity-65"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${fieldPrefix}-cover`}
                  className="text-xs font-semibold text-foreground"
                >
                  URL foto sampul
                </label>
                <input
                  id={`${fieldPrefix}-cover`}
                  disabled={!canManage}
                  value={coverUrl}
                  onChange={(e) => setCoverUrl(e.target.value)}
                  placeholder="https://..."
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-mono text-foreground disabled:opacity-65"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor={`${fieldPrefix}-address`}
                className="text-xs font-semibold text-foreground"
              >
                Alamat lengkap
              </label>
              <textarea
                id={`${fieldPrefix}-address`}
                disabled={!canManage}
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm text-foreground disabled:opacity-65"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor={`${fieldPrefix}-description`}
                className="text-xs font-semibold text-foreground"
              >
                Deskripsi singkat
              </label>
              <textarea
                id={`${fieldPrefix}-description`}
                disabled={!canManage}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm text-foreground disabled:opacity-65"
              />
            </div>

            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-foreground">
                Fasilitas tersedia
              </legend>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {FACILITY_CHIP_ORDER.map((item) => (
                  <label
                    key={item.key}
                    className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 text-xs font-medium cursor-pointer ${
                      facilities[item.key]
                        ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/50 text-foreground"
                        : "border-[var(--color-rule)] bg-[var(--color-paper)] text-muted-foreground"
                    } ${!canManage ? "opacity-65 cursor-not-allowed" : ""}`}
                  >
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={Boolean(facilities[item.key])}
                      onChange={(e) =>
                        setFacilities((prev) => ({
                          ...prev,
                          [item.key]: e.target.checked,
                        }))
                      }
                      className="size-4 accent-[var(--color-accent)]"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {spot.submitterName && (
              <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 flex items-center gap-3">
                <EntityAvatar
                  src={spot.submitterAvatarUrl}
                  name={spot.submitterName}
                  size="sm"
                />
                <div className="text-xs">
                  <p className="font-semibold text-foreground">
                    Diusulkan oleh {spot.submitterName}
                  </p>
                  <p className="text-muted-foreground">
                    {spot.submitterEmail ? `${spot.submitterEmail} · ` : ""}
                    {formatDateTimeId(spot.createdAt)}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {drawerTab === "map" && (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground leading-relaxed">
              Geser pin pada peta atau ubah nilai lintang dan bujur di bawah
              untuk memperbaiki titik lokasi sudut baca yang meleset. Perubahan
              koordinat langsung memperbarui peta publik setelah disimpan.
            </p>
            <SpotPinPickerMap
              lat={latitude}
              lng={longitude}
              initialZoom={15}
              onChange={(nextLat, nextLng, meta) => {
                if (!canManage) return;
                setLatitude(nextLat);
                setLongitude(nextLng);
                if (meta?.city) setCity(meta.city);
                if (meta?.province) setProvince(meta.province);
              }}
            />
          </div>
        )}

        {drawerTab === "reports_reviews" && (
          <div className="space-y-6">
            {/* Reports list */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-foreground">
                  Laporan Pembaca ({spot.recentReports.length})
                </h3>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  {spot.openReportsCount} terbuka
                </span>
              </div>

              {spot.recentReports.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper)] p-4 text-xs text-muted-foreground">
                  Belum ada laporan masuk untuk sudut baca ini.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {spot.recentReports.map((report) => {
                    const reportStatus = formatReportStatus(report.status);
                    return (
                      <li
                        key={report.id}
                        className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${adminBadgeToneClass(reportStatus.tone)}`}
                            >
                              {reportStatus.label}
                            </span>
                            <span className="font-semibold text-foreground">
                              {SPOT_REPORT_REASON_LABELS[report.reasonType]}
                            </span>
                            {report.reviewId && (
                              <span className="rounded-md border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                Terkait ulasan
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                            {report.reporterName ?? "Pembaca"} ·{" "}
                            {formatDateTimeId(report.createdAt)}
                          </span>
                        </div>

                        <p className="text-foreground/90 whitespace-pre-line break-words leading-relaxed">
                          {report.details}
                        </p>

                        {report.resolutionNote && (
                          <p className="rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 py-1.5 text-[11px] text-muted-foreground">
                            <strong className="text-foreground">
                              Catatan resolusi:
                            </strong>{" "}
                            {report.resolutionNote}
                            {report.resolvedByName
                              ? ` (${report.resolvedByName})`
                              : ""}
                          </p>
                        )}

                        {canManage && report.status === "open" && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setLocalError(null);
                                setReportNote("");
                                setReportDialog({ report, status: "resolved" });
                              }}
                              className="min-h-10 rounded-xl bg-foreground px-3.5 text-xs font-semibold text-background hover:opacity-90 cursor-pointer"
                            >
                              Selesaikan Laporan
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setLocalError(null);
                                setReportNote("");
                                setReportDialog({
                                  report,
                                  status: "dismissed",
                                });
                              }}
                              className="min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
                            >
                              Abaikan
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Spot Reviews Moderation */}
            <section className="space-y-3 border-t border-[var(--color-rule)] pt-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-foreground">
                  Ulasan Sudut Baca (
                  {reviewsQuery.data?.meta.total ?? spot.ratingCount})
                </h3>
                <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-foreground">
                  <Star
                    className="size-3.5 text-[var(--color-accent)] fill-[var(--color-accent)]"
                    aria-hidden="true"
                  />
                  <span>{spot.ratingAvg.toFixed(1)} / 5</span>
                </span>
              </div>

              {reviewsQuery.isLoading ? (
                <div className="space-y-2">
                  {[0, 1].map((idx) => (
                    <div
                      key={idx}
                      className="h-20 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] animate-pulse motion-reduce:animate-none"
                    />
                  ))}
                </div>
              ) : reviewsQuery.isError ? (
                <div
                  role="alert"
                  className={`rounded-xl border p-3.5 text-xs flex items-center justify-between gap-2 ${adminBadgeToneClass("danger")}`}
                >
                  <span>Gagal memuat daftar ulasan sudut baca.</span>
                  <button
                    type="button"
                    onClick={() => void reviewsQuery.refetch()}
                    className="min-h-9 rounded-lg border border-current px-3 font-semibold cursor-pointer"
                  >
                    Coba Lagi
                  </button>
                </div>
              ) : (reviewsQuery.data?.data.length ?? 0) === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper)] p-4 text-xs text-muted-foreground">
                  Belum ada ulasan pembaca untuk sudut baca ini.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {reviewsQuery.data?.data.map((review) => (
                    <div
                      key={review.id}
                      className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <EntityAvatar
                            src={review.userAvatarUrl}
                            name={review.userName}
                            size="xs"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground truncate">
                              {review.userName}
                              {review.userUsername
                                ? ` (@${review.userUsername})`
                                : ""}
                            </p>
                            <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                              Rating {review.rating}/5 ·{" "}
                              {formatDateTimeId(review.createdAt)}
                            </p>
                          </div>
                        </div>

                        {canManage && (
                          <button
                            type="button"
                            onClick={() => {
                              setLocalError(null);
                              setReviewDeleteReason("");
                              setResolveRelatedReports(true);
                              setReviewDeleteDialog(review);
                            }}
                            className={`inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl border px-3 text-xs font-semibold hover:opacity-85 cursor-pointer ${adminBadgeToneClass("danger")}`}
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                            <span>Hapus</span>
                          </button>
                        )}
                      </div>

                      <p className="text-foreground/90 whitespace-pre-line break-words leading-relaxed">
                        {review.content}
                      </p>

                      {review.openReportsCount > 0 && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${adminBadgeToneClass("danger")}`}
                        >
                          <Flag className="size-2.5" aria-hidden="true" />
                          {review.openReportsCount} laporan terbuka pada ulasan
                          ini
                        </span>
                      )}
                    </div>
                  ))}

                  {reviewsQuery.data && reviewsQuery.data.meta.total > 15 && (
                    <div className="flex items-center justify-between pt-2 text-xs">
                      <span className="font-mono text-muted-foreground tabular-nums">
                        Halaman {Math.floor(reviewOffset / 15) + 1} dari{" "}
                        {Math.ceil(reviewsQuery.data.meta.total / 15)}
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={reviewOffset <= 0}
                          onClick={() =>
                            setReviewOffset((prev) => Math.max(0, prev - 15))
                          }
                          className="min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 font-semibold disabled:opacity-45 cursor-pointer"
                        >
                          Sebelumnya
                        </button>
                        <button
                          type="button"
                          disabled={
                            reviewOffset + 15 >= reviewsQuery.data.meta.total
                          }
                          onClick={() => setReviewOffset((prev) => prev + 15)}
                          className="min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 font-semibold disabled:opacity-45 cursor-pointer"
                        >
                          Berikutnya
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Sticky Footer Action Bar */}
      {canManage && drawerTab !== "reports_reviews" && (
        <footer className="shrink-0 border-t border-[var(--color-rule)] bg-[var(--color-paper)] px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {spot.status !== "rejected" && spot.status !== "closed" && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setLocalError(null);
                  setStatusDialog({ kind: "reject" });
                }}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold hover:opacity-85 cursor-pointer disabled:opacity-50 ${adminBadgeToneClass("danger")}`}
              >
                <XCircle className="size-4" aria-hidden="true" />
                <span>Tolak</span>
              </button>
            )}

            {spot.status === "published" && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setLocalError(null);
                  setStatusDialog({ kind: "close" });
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
              >
                <span>Tandai Tutup</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                void runModeration(
                  "update_details",
                  "Detail & koordinat berhasil diperbarui",
                )
              }
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
            >
              <Save className="size-4" aria-hidden="true" />
              <span>Simpan Perubahan</span>
            </button>

            {spot.status === "pending_review" && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void runModeration("approve", "Disetujui dan ditayangkan")
                }
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="size-4" aria-hidden="true" />
                <span>Setujui &amp; Tayangkan</span>
              </button>
            )}

            {(spot.status === "closed" || spot.status === "rejected") && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void runModeration("reopen", "Dibuka kembali dan tayang")
                }
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                <span>Tayangkan Kembali</span>
              </button>
            )}
          </div>
        </footer>
      )}

      {/* Nested Confirmation Dialog for Destructive / Resolution Actions */}
      <dialog
        ref={confirmDialogRef}
        aria-labelledby={confirmTitleId}
        onCancel={(e) => {
          e.preventDefault();
          if (isBusy) return;
          setStatusDialog(null);
          setReportDialog(null);
          setReviewDeleteDialog(null);
        }}
        onClick={(e) => {
          if (e.target === confirmDialogRef.current && !isBusy) {
            setStatusDialog(null);
            setReportDialog(null);
            setReviewDeleteDialog(null);
          }
        }}
        className="m-auto w-[min(92vw,460px)] max-h-[88vh] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-2xl backdrop:bg-black/55"
      >
        {anyModalOpen && (
          <form
            onSubmit={handleConfirmModalSubmit}
            className="p-5 sm:p-6 space-y-4"
          >
            <h3
              id={confirmTitleId}
              className="font-serif text-lg font-bold text-foreground"
            >
              {statusDialog?.kind === "reject"
                ? "Tolak Usulan Sudut Baca"
                : statusDialog?.kind === "close"
                  ? "Tandai Sudut Baca Tutup Permanen"
                  : reportDialog
                    ? reportDialog.status === "resolved"
                      ? "Selesaikan Laporan Sudut Baca"
                      : "Abaikan Laporan Sudut Baca"
                    : "Hapus Ulasan Sudut Baca"}
            </h3>

            {statusDialog?.kind === "reject" && (
              <div className="space-y-1.5">
                <label
                  htmlFor={`${fieldPrefix}-reject-reason`}
                  className="block text-xs font-semibold text-foreground"
                >
                  Alasan penolakan (wajib minimal 5 karakter, ditampilkan ke
                  pengusul)
                </label>
                <textarea
                  id={`${fieldPrefix}-reject-reason`}
                  rows={3}
                  required
                  minLength={5}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Contoh: Duplikat dari sudut baca yang sudah tayang atau bukan ruang baca publik."
                  className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm"
                />
              </div>
            )}

            {statusDialog?.kind === "close" && (
              <p className="text-xs text-muted-foreground leading-relaxed">
                Menandai <strong>{spot.name}</strong> sebagai tutup akan
                menyembunyikannya dari peta aktif tanpa menghapus riwayat ulasan
                atau laporan. Anda tetap dapat menayangkannya kembali kapan
                saja.
              </p>
            )}

            {reportDialog && (
              <div className="space-y-1.5">
                <label
                  htmlFor={`${fieldPrefix}-report-note`}
                  className="block text-xs font-semibold text-foreground"
                >
                  Catatan penyelesaian laporan (wajib minimal 5 karakter)
                </label>
                <textarea
                  id={`${fieldPrefix}-report-note`}
                  rows={3}
                  required
                  minLength={5}
                  value={reportNote}
                  onChange={(e) => setReportNote(e.target.value)}
                  placeholder="Tuliskan hasil verifikasi di lapangan atau tindakan perbaikan yang dilakukan..."
                  className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm"
                />
              </div>
            )}

            {reviewDeleteDialog && (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground">
                  Menghapus ulasan dari{" "}
                  <strong className="text-foreground">
                    {reviewDeleteDialog.userName}
                  </strong>{" "}
                  akan otomatis menghitung ulang rata-rata rating sudut baca.
                </p>
                <div className="space-y-1.5">
                  <label
                    htmlFor={`${fieldPrefix}-review-del-reason`}
                    className="block text-xs font-semibold text-foreground"
                  >
                    Alasan penghapusan (wajib minimal 5 karakter)
                  </label>
                  <textarea
                    id={`${fieldPrefix}-review-del-reason`}
                    rows={3}
                    required
                    minLength={5}
                    value={reviewDeleteReason}
                    onChange={(e) => setReviewDeleteReason(e.target.value)}
                    placeholder="Contoh: Spam promosi atau bahasa kasar yang melanggar pedoman komunitas."
                    className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={resolveRelatedReports}
                    onChange={(e) => setResolveRelatedReports(e.target.checked)}
                    className="size-4 accent-[var(--color-accent)]"
                  />
                  <span>
                    Sekaligus tandai selesai semua laporan terbuka pada ulasan
                    ini
                  </span>
                </label>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                ref={confirmCancelRef}
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setStatusDialog(null);
                  setReportDialog(null);
                  setReviewDeleteDialog(null);
                }}
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isBusy}
                className={`min-h-11 rounded-xl px-4 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                  statusDialog?.kind === "reject" || reviewDeleteDialog
                    ? "bg-[var(--color-error)] text-white hover:opacity-90"
                    : "bg-foreground text-background hover:opacity-90"
                }`}
              >
                {isBusy ? "Memproses..." : "Konfirmasi"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}

export function CreateCuratedSpotDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (spotName: string) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const prefix = useId();
  const createMutation = useCreateAdminSpot();

  const [name, setName] = useState("");
  const [category, setCategory] = useState<SpotCategory>("book_cafe");
  const [verifiedBadge, setVerifiedBadge] =
    useState<SpotVerifiedBadge>("curated");
  const [countryCode, setCountryCode] = useState("ID");
  const [city, setCity] = useState("Jakarta");
  const [province, setProvince] = useState("DKI Jakarta");
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState(-6.2088);
  const [longitude, setLongitude] = useState(106.8456);
  const [priceRange, setPriceRange] = useState<SpotPriceRange>("moderate");
  const [noiseLevel, setNoiseLevel] = useState<SpotNoiseLevel>("quiet");
  const [openingHoursText, setOpeningHoursText] = useState("");
  const [googleMapsUrl, setGoogleMapsUrl] = useState("");
  const [instagramHandle, setInstagramHandle] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [description, setDescription] = useState("");
  const [facilities, setFacilities] = useState<SpotFacilitiesDto>({
    wifi: true,
    powerOutlets: true,
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [open]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const countryName =
      findCountryByCode(countryCode)?.nameId ?? countryCode.toUpperCase();
    const candidate: AdminCreateSpotInput = {
      name: name.trim(),
      category,
      verifiedBadge,
      countryCode: countryCode.trim().toUpperCase(),
      country: countryName,
      city: city.trim(),
      province: province.trim() || city.trim(),
      address: address.trim(),
      latitude,
      longitude,
      priceRange,
      noiseLevel,
      openingHoursText: openingHoursText.trim() || undefined,
      googleMapsUrl: googleMapsUrl.trim() || undefined,
      instagramHandle: instagramHandle.trim() || undefined,
      websiteUrl: websiteUrl.trim() || undefined,
      description: description.trim() || undefined,
      facilities,
    };

    const parsed = adminCreateSpotSchema.safeParse(candidate);
    if (!parsed.success) {
      setErrorMsg(
        parsed.error.issues[0]?.message ?? "Periksa kembali isian sudut baca.",
      );
      return;
    }

    try {
      const created = await createMutation.mutateAsync(parsed.data);
      setName("");
      setAddress("");
      setDescription("");
      setGoogleMapsUrl("");
      setInstagramHandle("");
      setWebsiteUrl("");
      onCreated(created.name);
      onClose();
    } catch (err) {
      setErrorMsg(
        getOperationsErrorMessage(err, "Gagal menambahkan sudut baca baru."),
      );
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!createMutation.isPending) onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current && !createMutation.isPending) {
          onClose();
        }
      }}
      className="m-auto w-[min(95vw,720px)] max-h-[90vh] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-2xl backdrop:bg-black/55"
    >
      {open && (
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2
                id={titleId}
                className="font-serif text-lg font-bold text-foreground"
              >
                Tambah Sudut Baca Resmi
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Sudut baca kurasi redaksi langsung tayang di peta global setelah
                disimpan.
              </p>
            </div>
            <button
              type="button"
              disabled={createMutation.isPending}
              onClick={onClose}
              aria-label="Tutup formulir tambah sudut baca"
              className="inline-flex size-10 items-center justify-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] hover:bg-muted cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor={`${prefix}-name`}
                className="text-xs font-semibold text-foreground"
              >
                Nama sudut baca
              </label>
              <input
                id={`${prefix}-name`}
                required
                minLength={3}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Kedai Baca Aksara Menteng"
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor={`${prefix}-cat`}
                className="text-xs font-semibold text-foreground"
              >
                Kategori
              </label>
              <select
                id={`${prefix}-cat`}
                value={category}
                onChange={(e) => setCategory(e.target.value as SpotCategory)}
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium"
              >
                {spotCategoryValues.map((cat) => (
                  <option key={cat} value={cat}>
                    {SPOT_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor={`${prefix}-badge`}
                className="text-xs font-semibold text-foreground"
              >
                Lencana kurasi
              </label>
              <select
                id={`${prefix}-badge`}
                value={verifiedBadge}
                onChange={(e) =>
                  setVerifiedBadge(e.target.value as SpotVerifiedBadge)
                }
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium"
              >
                {SPOT_VERIFIED_BADGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor={`${prefix}-country`}
                className="text-xs font-semibold text-foreground"
              >
                Negara
              </label>
              <select
                id={`${prefix}-country`}
                value={countryCode}
                onChange={(e) => {
                  const nextCode = e.target.value;
                  setCountryCode(nextCode);
                  const found = findCountryByCode(nextCode);
                  if (found) {
                    setLatitude(found.lat);
                    setLongitude(found.lng);
                  }
                }}
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium"
              >
                {WORLD_COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {formatCountryOptionLabel(c.code)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor={`${prefix}-city`}
                className="text-xs font-semibold text-foreground"
              >
                Kota / Kabupaten
              </label>
              <input
                id={`${prefix}-city`}
                required
                minLength={2}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor={`${prefix}-province`}
                className="text-xs font-semibold text-foreground"
              >
                Provinsi / Wilayah
              </label>
              <input
                id={`${prefix}-province`}
                required
                minLength={2}
                value={province}
                onChange={(e) => setProvince(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor={`${prefix}-address`}
              className="text-xs font-semibold text-foreground"
            >
              Alamat lengkap
            </label>
            <textarea
              id={`${prefix}-address`}
              required
              minLength={8}
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Jalan, nomor, kelurahan/area..."
              className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-foreground">
              Titik lokasi di peta
            </p>
            <SpotPinPickerMap
              lat={latitude}
              lng={longitude}
              initialZoom={13}
              onChange={(nextLat, nextLng, meta) => {
                setLatitude(nextLat);
                setLongitude(nextLng);
                if (meta?.city) setCity(meta.city);
                if (meta?.province) setProvince(meta.province);
              }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label
                htmlFor={`${prefix}-price`}
                className="text-xs font-semibold text-foreground"
              >
                Kisaran biaya
              </label>
              <select
                id={`${prefix}-price`}
                value={priceRange}
                onChange={(e) =>
                  setPriceRange(e.target.value as SpotPriceRange)
                }
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium"
              >
                {SPOT_PRICE_RANGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor={`${prefix}-noise`}
                className="text-xs font-semibold text-foreground"
              >
                Suasana
              </label>
              <select
                id={`${prefix}-noise`}
                value={noiseLevel}
                onChange={(e) =>
                  setNoiseLevel(e.target.value as SpotNoiseLevel)
                }
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium"
              >
                {SPOT_NOISE_LEVEL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor={`${prefix}-hours`}
                className="text-xs font-semibold text-foreground"
              >
                Jam operasional
              </label>
              <input
                id={`${prefix}-hours`}
                value={openingHoursText}
                onChange={(e) => setOpeningHoursText(e.target.value)}
                placeholder="09.00 - 21.00"
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor={`${prefix}-maps`}
                className="text-xs font-semibold text-foreground"
              >
                Tautan Google Maps
              </label>
              <input
                id={`${prefix}-maps`}
                value={googleMapsUrl}
                onChange={(e) => setGoogleMapsUrl(e.target.value)}
                placeholder="https://maps.app.goo.gl/..."
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor={`${prefix}-ig`}
                className="text-xs font-semibold text-foreground"
              >
                Instagram
              </label>
              <input
                id={`${prefix}-ig`}
                value={instagramHandle}
                onChange={(e) => setInstagramHandle(e.target.value)}
                placeholder="nama.akun"
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor={`${prefix}-web`}
                className="text-xs font-semibold text-foreground"
              >
                Situs web
              </label>
              <input
                id={`${prefix}-web`}
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://..."
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-mono"
              />
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-foreground">
              Fasilitas
            </legend>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {FACILITY_CHIP_ORDER.map((item) => (
                <label
                  key={item.key}
                  className="flex min-h-11 items-center gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(facilities[item.key])}
                    onChange={(e) =>
                      setFacilities((prev) => ({
                        ...prev,
                        [item.key]: e.target.checked,
                      }))
                    }
                    className="size-4 accent-[var(--color-accent)]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="space-y-1">
            <label
              htmlFor={`${prefix}-desc`}
              className="text-xs font-semibold text-foreground"
            >
              Deskripsi singkat (opsional)
            </label>
            <textarea
              id={`${prefix}-desc`}
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm"
            />
          </div>

          {errorMsg && (
            <p
              role="alert"
              className={`rounded-xl border px-3 py-2 text-xs font-medium ${adminBadgeToneClass("danger")}`}
            >
              {errorMsg}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={createMutation.isPending}
              onClick={onClose}
              className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="min-h-11 rounded-xl bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              {createMutation.isPending ? "Menyimpan..." : "Simpan & Tayangkan"}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
