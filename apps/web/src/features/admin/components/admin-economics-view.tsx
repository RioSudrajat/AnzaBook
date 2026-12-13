import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  AlertCircle,
  Check,
  Edit3,
  Pause,
  Percent,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Tag,
  X,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { roleHasPermission } from "@starter/shared/permissions";
import type {
  AffiliateCampaignDto,
  PlatformEconomicConfigDto,
} from "@starter/shared/types";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { ApiError } from "@/lib/api/client";
import {
  adminBadgeToneClass,
  formatBpsPercent,
  formatCampaignFundedBy,
  formatCampaignScope,
  formatCampaignStatus,
  formatDateTimeId,
  formatIdr,
} from "../admin-finance-formatters";
import {
  useAdminAffiliateCampaigns,
  useAdminEconomicConfig,
  useCreateAdminAffiliateCampaign,
  useUpdateAdminAffiliateCampaign,
  useUpdateAdminEconomicConfig,
} from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";

export type AdminEconomicsSearchState = {
  subtab?: "fees" | "affiliates";
  q?: string;
  campaignScope?: "all" | "book" | "nakama";
  status?: "all" | "active" | "paused" | "exhausted" | "expired";
  fundedBy?: "all" | "studio" | "platform";
  offset?: number;
};

type ConfigFormDraft = {
  nakamaPlatformFeePct: string;
  singlePurchasePlatformFeePct: string;
  paidEventPlatformFeePct: string;
  defaultPhygitalCodeFeeIdr: string;
  escrowClearanceDaysBook: string;
  minPayoutAmountIdr: string;
  makerCheckerThresholdIdr: string;
};

const PAGE_LIMIT = 20;

const SPLIT_CHART_CONFIG = {
  platformPct: {
    label: "Platform AnzaBook (%)",
    color: "var(--color-accent)",
  },
  partnerPct: {
    label: "Mitra / Creator Pool (%)",
    color: "var(--color-green)",
  },
} satisfies ChartConfig;

const QUOTA_CHART_CONFIG = {
  claimed: {
    label: "Terpakai",
    color: "var(--color-accent)",
  },
  remaining: {
    label: "Sisa Kuota",
    color: "var(--color-water)",
  },
} satisfies ChartConfig;

function configToDraft(cfg: PlatformEconomicConfigDto): ConfigFormDraft {
  return {
    nakamaPlatformFeePct: (cfg.nakamaPlatformFeeBps / 100).toString(),
    singlePurchasePlatformFeePct: (
      cfg.singlePurchasePlatformFeeBps / 100
    ).toString(),
    paidEventPlatformFeePct: (cfg.paidEventPlatformFeeBps / 100).toString(),
    defaultPhygitalCodeFeeIdr: String(cfg.defaultPhygitalCodeFeeIdr),
    escrowClearanceDaysBook: String(cfg.escrowClearanceDaysBook),
    minPayoutAmountIdr: String(cfg.minPayoutAmountIdr),
    makerCheckerThresholdIdr: String(cfg.makerCheckerThresholdIdr),
  };
}

function parsePctToBps(raw: string, fallbackBps: number): number {
  const num = Number.parseFloat(raw);
  if (!Number.isFinite(num)) return fallbackBps;
  return Math.round(num * 100);
}

function parseIntSafe(raw: string, fallback: number): number {
  const num = Number.parseInt(raw, 10);
  return Number.isFinite(num) ? num : fallback;
}

export function AdminEconomicsView({
  currentUserRole,
  search = {},
  onSearchChange,
}: {
  currentUserRole?: string | null;
  search?: AdminEconomicsSearchState;
  onSearchChange?: (patch: Partial<AdminEconomicsSearchState>) => void;
}) {
  const activeTab = search.subtab ?? "fees";
  const canManageFees = roleHasPermission(currentUserRole, {
    economics: ["manage-fees"],
  });
  const canManageAffiliates = roleHasPermission(currentUserRole, {
    economics: ["manage-affiliates"],
  });

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Config draft state keyed by config.id to avoid setState inside useEffect
  const [draftState, setDraftState] = useState<{
    sourceId: string;
    values: ConfigFormDraft;
  } | null>(null);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [saveReason, setSaveReason] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const saveDialogRef = useRef<HTMLDialogElement>(null);
  const saveDialogTitleId = useId();

  // Affiliates filter + debounced search
  const [searchInput, setSearchInput] = useState(search.q ?? "");
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [editingCampaign, setEditingCampaign] =
    useState<AffiliateCampaignDto | null>(null);
  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [campName, setCampName] = useState("");
  const [campScope, setCampScope] = useState<"book" | "nakama">("nakama");
  const [campFundedBy, setCampFundedBy] = useState<"platform" | "studio">(
    "platform",
  );
  const [campCode, setCampCode] = useState("");
  const [campBookId, setCampBookId] = useState("");
  const [campCommunityId, setCampCommunityId] = useState("");
  const [campCommissionPct, setCampCommissionPct] = useState("10");
  const [campMaxConversions, setCampMaxConversions] = useState("100");
  const [campStatus, setCampStatus] = useState<"active" | "paused" | "expired">(
    "active",
  );
  const [campStartsAt, setCampStartsAt] = useState("");
  const [campExpiresAt, setCampExpiresAt] = useState("");
  const [campReason, setCampReason] = useState("");
  const [campError, setCampError] = useState<string | null>(null);
  const campaignDialogRef = useRef<HTMLDialogElement>(null);
  const campaignDialogTitleId = useId();

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const configQuery = useAdminEconomicConfig(true);
  const updateConfigMutation = useUpdateAdminEconomicConfig();

  const affiliatesQuery = useAdminAffiliateCampaigns(
    {
      search: search.q || undefined,
      scope:
        search.campaignScope && search.campaignScope !== "all"
          ? search.campaignScope
          : undefined,
      status:
        search.status && search.status !== "all" ? search.status : undefined,
      fundedBy:
        search.fundedBy && search.fundedBy !== "all"
          ? search.fundedBy
          : undefined,
      limit: PAGE_LIMIT,
      offset: search.offset ?? 0,
    },
    activeTab === "affiliates",
  );
  const createCampaignMutation = useCreateAdminAffiliateCampaign();
  const updateCampaignMutation = useUpdateAdminAffiliateCampaign();

  useEffect(() => {
    const dialog = saveDialogRef.current;
    if (!dialog) return;
    if (confirmSaveOpen && !dialog.open) dialog.showModal();
    else if (!confirmSaveOpen && dialog.open) dialog.close();
  }, [confirmSaveOpen]);

  useEffect(() => {
    const dialog = campaignDialogRef.current;
    if (!dialog) return;
    if (campaignModalOpen && !dialog.open) dialog.showModal();
    else if (!campaignModalOpen && dialog.open) dialog.close();
  }, [campaignModalOpen]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const config = configQuery.data;
  const activeDraft: ConfigFormDraft | null = useMemo(() => {
    if (!config) return null;
    if (draftState && draftState.sourceId === config.id) {
      return draftState.values;
    }
    return configToDraft(config);
  }, [config, draftState]);

  const updateDraftField = <K extends keyof ConfigFormDraft>(
    key: K,
    value: ConfigFormDraft[K],
  ) => {
    if (!config || !activeDraft) return;
    setDraftState({
      sourceId: config.id,
      values: {
        ...activeDraft,
        [key]: value,
      },
    });
  };

  const parsedPayload = useMemo(() => {
    if (!config || !activeDraft) return null;
    const nakamaPlatformFeeBps = parsePctToBps(
      activeDraft.nakamaPlatformFeePct,
      config.nakamaPlatformFeeBps,
    );
    const singlePurchasePlatformFeeBps = parsePctToBps(
      activeDraft.singlePurchasePlatformFeePct,
      config.singlePurchasePlatformFeeBps,
    );
    const paidEventPlatformFeeBps = parsePctToBps(
      activeDraft.paidEventPlatformFeePct,
      config.paidEventPlatformFeeBps,
    );
    const defaultPhygitalCodeFeeIdr = parseIntSafe(
      activeDraft.defaultPhygitalCodeFeeIdr,
      config.defaultPhygitalCodeFeeIdr,
    );
    const escrowClearanceDaysBook = parseIntSafe(
      activeDraft.escrowClearanceDaysBook,
      config.escrowClearanceDaysBook,
    );
    const minPayoutAmountIdr = parseIntSafe(
      activeDraft.minPayoutAmountIdr,
      config.minPayoutAmountIdr,
    );
    const makerCheckerThresholdIdr = parseIntSafe(
      activeDraft.makerCheckerThresholdIdr,
      config.makerCheckerThresholdIdr,
    );

    return {
      nakamaPlatformFeeBps,
      singlePurchasePlatformFeeBps,
      paidEventPlatformFeeBps,
      defaultPhygitalCodeFeeIdr,
      escrowClearanceDaysBook,
      minPayoutAmountIdr,
      makerCheckerThresholdIdr,
    };
  }, [config, activeDraft]);

  const diffItems = useMemo(() => {
    if (!config || !parsedPayload) return [];
    const items: Array<{ label: string; before: string; after: string }> = [];
    if (parsedPayload.nakamaPlatformFeeBps !== config.nakamaPlatformFeeBps) {
      items.push({
        label: "Fee Platform Nakama",
        before: formatBpsPercent(config.nakamaPlatformFeeBps),
        after: formatBpsPercent(parsedPayload.nakamaPlatformFeeBps),
      });
    }
    if (
      parsedPayload.singlePurchasePlatformFeeBps !==
      config.singlePurchasePlatformFeeBps
    ) {
      items.push({
        label: "Fee Platform Beli Satuan",
        before: formatBpsPercent(config.singlePurchasePlatformFeeBps),
        after: formatBpsPercent(parsedPayload.singlePurchasePlatformFeeBps),
      });
    }
    if (
      parsedPayload.paidEventPlatformFeeBps !== config.paidEventPlatformFeeBps
    ) {
      items.push({
        label: "Fee Platform Acara Berbayar",
        before: formatBpsPercent(config.paidEventPlatformFeeBps),
        after: formatBpsPercent(parsedPayload.paidEventPlatformFeeBps),
      });
    }
    if (
      parsedPayload.defaultPhygitalCodeFeeIdr !==
      config.defaultPhygitalCodeFeeIdr
    ) {
      items.push({
        label: "Biaya Kode Fisik (>500)",
        before: formatIdr(config.defaultPhygitalCodeFeeIdr),
        after: formatIdr(parsedPayload.defaultPhygitalCodeFeeIdr),
      });
    }
    if (
      parsedPayload.escrowClearanceDaysBook !== config.escrowClearanceDaysBook
    ) {
      items.push({
        label: "Masa Kliring Escrow Buku",
        before: `${config.escrowClearanceDaysBook} hari`,
        after: `${parsedPayload.escrowClearanceDaysBook} hari`,
      });
    }
    if (parsedPayload.minPayoutAmountIdr !== config.minPayoutAmountIdr) {
      items.push({
        label: "Minimal Pencairan WD",
        before: formatIdr(config.minPayoutAmountIdr),
        after: formatIdr(parsedPayload.minPayoutAmountIdr),
      });
    }
    if (
      parsedPayload.makerCheckerThresholdIdr !== config.makerCheckerThresholdIdr
    ) {
      items.push({
        label: "Ambang Batas 2 Staf (Maker-Checker)",
        before: formatIdr(config.makerCheckerThresholdIdr),
        after: formatIdr(parsedPayload.makerCheckerThresholdIdr),
      });
    }
    return items;
  }, [config, parsedPayload]);

  const configValidationError = useMemo(() => {
    if (!parsedPayload) return null;
    if (
      parsedPayload.nakamaPlatformFeeBps < 500 ||
      parsedPayload.nakamaPlatformFeeBps > 8000
    ) {
      return "Fee Platform Nakama harus antara 5% hingga 80%.";
    }
    if (
      parsedPayload.singlePurchasePlatformFeeBps < 0 ||
      parsedPayload.singlePurchasePlatformFeeBps > 5000
    ) {
      return "Fee Platform Beli Satuan harus antara 0% hingga 50%.";
    }
    if (
      parsedPayload.paidEventPlatformFeeBps < 0 ||
      parsedPayload.paidEventPlatformFeeBps > 5000
    ) {
      return "Fee Platform Acara Berbayar harus antara 0% hingga 50%.";
    }
    if (
      parsedPayload.escrowClearanceDaysBook < 0 ||
      parsedPayload.escrowClearanceDaysBook > 30
    ) {
      return "Masa kliring escrow buku harus antara 0 hingga 30 hari.";
    }
    if (parsedPayload.minPayoutAmountIdr < 10_000) {
      return "Minimal pencairan WD minimal Rp10.000.";
    }
    if (
      parsedPayload.makerCheckerThresholdIdr < parsedPayload.minPayoutAmountIdr
    ) {
      return "Ambang batas 2 staf (Maker-Checker) tidak boleh lebih kecil dari minimal pencairan WD.";
    }
    return null;
  }, [parsedPayload]);

  const splitChartData = useMemo(() => {
    if (!parsedPayload) return [];
    return [
      {
        stream: "Langganan Nakama",
        platformPct: Number(
          (parsedPayload.nakamaPlatformFeeBps / 100).toFixed(2),
        ),
        partnerPct: Number(
          ((10_000 - parsedPayload.nakamaPlatformFeeBps) / 100).toFixed(2),
        ),
      },
      {
        stream: "Beli Satuan Buku",
        platformPct: Number(
          (parsedPayload.singlePurchasePlatformFeeBps / 100).toFixed(2),
        ),
        partnerPct: Number(
          ((10_000 - parsedPayload.singlePurchasePlatformFeeBps) / 100).toFixed(
            2,
          ),
        ),
      },
      {
        stream: "Tiket Acara",
        platformPct: Number(
          (parsedPayload.paidEventPlatformFeeBps / 100).toFixed(2),
        ),
        partnerPct: Number(
          ((10_000 - parsedPayload.paidEventPlatformFeeBps) / 100).toFixed(2),
        ),
      },
    ];
  }, [parsedPayload]);

  const quotaChartData = useMemo(() => {
    const rows = affiliatesQuery.data?.data ?? [];
    return rows.slice(0, 8).map((c) => ({
      code: c.code,
      claimed: c.claimedConversions,
      remaining: Math.max(0, c.maxConversions - c.claimedConversions),
    }));
  }, [affiliatesQuery.data?.data]);

  const handleConfirmSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (!parsedPayload || configValidationError) return;
    if (saveReason.trim().length < 3) {
      setSaveError("Alasan perubahan wajib diisi minimal 3 karakter.");
      return;
    }
    setSaveError(null);
    try {
      await updateConfigMutation.mutateAsync({
        ...parsedPayload,
        reason: saveReason.trim(),
      });
      setConfirmSaveOpen(false);
      setSaveReason("");
      setDraftState(null);
      setFeedback({
        type: "success",
        text: "Konfigurasi tarif ekonomi versi baru berhasil diaktifkan.",
      });
    } catch (err) {
      setSaveError(
        err instanceof ApiError
          ? err.message
          : "Gagal menyimpan konfigurasi ekonomi.",
      );
    }
  };

  const openCreateCampaignModal = () => {
    setEditingCampaign(null);
    setCampName("");
    setCampScope("nakama");
    setCampFundedBy("platform");
    setCampCode("");
    setCampBookId("");
    setCampCommunityId("");
    setCampCommissionPct("10");
    setCampMaxConversions("100");
    setCampStatus("active");
    setCampStartsAt("");
    setCampExpiresAt("");
    setCampReason("");
    setCampError(null);
    setCampaignModalOpen(true);
  };

  const openEditCampaignModal = (camp: AffiliateCampaignDto) => {
    setEditingCampaign(camp);
    setCampName(camp.name);
    setCampScope(camp.scope);
    setCampFundedBy(camp.fundedBy);
    setCampCode(camp.code);
    setCampBookId(camp.bookId ?? "");
    setCampCommunityId(camp.targetCommunityId ?? "");
    setCampCommissionPct((camp.commissionBps / 100).toString());
    setCampMaxConversions(String(camp.maxConversions));
    setCampStatus(camp.status === "exhausted" ? "active" : camp.status);
    setCampStartsAt(camp.startsAt ? camp.startsAt.slice(0, 16) : "");
    setCampExpiresAt(camp.expiresAt ? camp.expiresAt.slice(0, 16) : "");
    setCampReason("");
    setCampError(null);
    setCampaignModalOpen(true);
  };

  const handleSubmitCampaign = async (e: FormEvent) => {
    e.preventDefault();
    setCampError(null);

    if (campReason.trim().length < 3) {
      setCampError("Alasan audit wajib diisi minimal 3 karakter.");
      return;
    }

    const maxConversions = Number.parseInt(campMaxConversions, 10);
    if (!Number.isFinite(maxConversions) || maxConversions < 1) {
      setCampError("Kuota maksimal minimal 1 transaksi.");
      return;
    }

    try {
      if (editingCampaign) {
        await updateCampaignMutation.mutateAsync({
          campaignId: editingCampaign.id,
          input: {
            status: campStatus,
            maxConversions,
            expiresAt: campExpiresAt
              ? new Date(campExpiresAt).toISOString()
              : null,
            reason: campReason.trim(),
          },
        });
        setFeedback({
          type: "success",
          text: `Kampanye ${editingCampaign.code} berhasil diperbarui.`,
        });
      } else {
        const pct = Number.parseFloat(campCommissionPct);
        if (!Number.isFinite(pct) || pct < 1 || pct > 50) {
          setCampError("Komisi harus antara 1% hingga 50%.");
          return;
        }
        await createCampaignMutation.mutateAsync({
          name: campName.trim(),
          scope: campScope,
          fundedBy: campScope === "nakama" ? "platform" : campFundedBy,
          bookId:
            campScope === "book" && campBookId.trim()
              ? campBookId.trim()
              : null,
          targetCommunityId: campCommunityId.trim() || null,
          code: campCode.trim().toUpperCase(),
          commissionBps: Math.round(pct * 100),
          maxConversions,
          startsAt: campStartsAt
            ? new Date(campStartsAt).toISOString()
            : undefined,
          expiresAt: campExpiresAt
            ? new Date(campExpiresAt).toISOString()
            : null,
          reason: campReason.trim(),
        });
        setFeedback({
          type: "success",
          text: `Kampanye afiliasi ${campCode.trim().toUpperCase()} berhasil dibuat.`,
        });
      }
      setCampaignModalOpen(false);
    } catch (err) {
      setCampError(
        err instanceof ApiError
          ? err.message
          : "Gagal menyimpan kampanye afiliasi.",
      );
    }
  };

  const handleSearchInput = (nextVal: string) => {
    setSearchInput(nextVal);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      onSearchChange?.({ q: nextVal.trim() || undefined, offset: 0 });
    }, 300);
  };

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    const order: Array<"fees" | "affiliates"> = ["fees", "affiliates"];
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % order.length;
    else if (e.key === "ArrowLeft")
      nextIdx = (idx - 1 + order.length) % order.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = order.length - 1;
    else return;
    e.preventDefault();
    onSearchChange?.({ subtab: order[nextIdx], offset: 0 });
    tabRefs.current[nextIdx]?.focus();
  };

  const campaignColumns: ReadonlyArray<AdminTableColumn<AffiliateCampaignDto>> =
    [
      {
        id: "code",
        header: "Kampanye & Kode",
        render: (row) => (
          <div className="space-y-1 min-w-44">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-xs font-bold rounded border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5">
                {row.code}
              </span>
              <span className="text-xs font-semibold text-foreground">
                {row.name}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {row.bookTitle
                ? `Buku: ${row.bookTitle}`
                : row.targetCommunityName
                  ? `Komunitas: ${row.targetCommunityName}`
                  : "Global sesuai cakupan"}
            </p>
          </div>
        ),
      },
      {
        id: "scope",
        header: "Cakupan & Sumber Dana",
        render: (row) => (
          <div className="space-y-1 text-xs whitespace-nowrap">
            <p className="font-medium text-foreground">
              {formatCampaignScope(row.scope)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {formatCampaignFundedBy(row.fundedBy)}
            </p>
          </div>
        ),
      },
      {
        id: "commission",
        header: "Komisi",
        align: "right",
        numeric: true,
        render: (row) => (
          <span className="font-mono text-xs font-semibold tabular-nums">
            {formatBpsPercent(row.commissionBps)}
          </span>
        ),
      },
      {
        id: "quota",
        header: "Kuota Konversi",
        render: (row) => {
          const pct = Math.min(
            100,
            Math.round(
              (row.claimedConversions / Math.max(row.maxConversions, 1)) * 100,
            ),
          );
          return (
            <div className="space-y-1 min-w-28">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                <span>
                  {row.claimedConversions}/{row.maxConversions}
                </span>
                <span className="text-muted-foreground">{pct}%</span>
              </div>
              <progress
                value={row.claimedConversions}
                max={row.maxConversions}
                aria-label={`Kuota terpakai ${pct}%`}
                className="h-1.5 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-[var(--color-paper-3)] [&::-webkit-progress-value]:bg-[var(--color-accent)] [&::-moz-progress-bar]:bg-[var(--color-accent)]"
              />
            </div>
          );
        },
      },
      {
        id: "period",
        header: "Masa Aktif",
        render: (row) => (
          <div className="text-[11px] font-mono text-muted-foreground whitespace-nowrap space-y-0.5">
            <p>Mulai: {formatDateTimeId(row.startsAt)}</p>
            <p>
              Akhir:{" "}
              {row.expiresAt ? formatDateTimeId(row.expiresAt) : "Tanpa batas"}
            </p>
          </div>
        ),
      },
      {
        id: "status",
        header: "Status",
        render: (row) => {
          const badge = formatCampaignStatus(row.status);
          return (
            <span
              className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${adminBadgeToneClass(badge.tone)}`}
            >
              {badge.label}
            </span>
          );
        },
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) =>
          canManageAffiliates ? (
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => openEditCampaignModal(row)}
                aria-label={`Ubah kampanye ${row.code}`}
                className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium hover:bg-[var(--color-paper-3)] cursor-pointer"
              >
                <Edit3 className="size-3.5" aria-hidden="true" />
                <span>Ubah</span>
              </button>
              {(row.status === "active" || row.status === "paused") && (
                <button
                  type="button"
                  disabled={updateCampaignMutation.isPending}
                  onClick={async () => {
                    try {
                      const nextStatus =
                        row.status === "active" ? "paused" : "active";
                      await updateCampaignMutation.mutateAsync({
                        campaignId: row.id,
                        input: {
                          status: nextStatus,
                          reason:
                            nextStatus === "paused"
                              ? `Jeda kampanye ${row.code} dari panel ekonomi`
                              : `Aktifkan kembali kampanye ${row.code}`,
                        },
                      });
                      setFeedback({
                        type: "success",
                        text: `Kampanye ${row.code} sekarang ${nextStatus === "active" ? "aktif" : "dijeda"}.`,
                      });
                    } catch (err) {
                      setFeedback({
                        type: "error",
                        text:
                          err instanceof ApiError
                            ? err.message
                            : "Gagal mengubah status kampanye.",
                      });
                    }
                  }}
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium hover:bg-[var(--color-paper-3)] cursor-pointer"
                >
                  {row.status === "active" ? (
                    <>
                      <Pause className="size-3.5" aria-hidden="true" />
                      <span>Jeda</span>
                    </>
                  ) : (
                    <>
                      <Play className="size-3.5" aria-hidden="true" />
                      <span>Aktifkan</span>
                    </>
                  )}
                </button>
              )}
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">Hanya baca</span>
          ),
      },
    ];

  return (
    <div className="space-y-6">
      {/* Context Strip (no duplicate H2) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground max-w-2xl leading-relaxed">
          Kelola tarif bagi hasil dinamis platform, masa kliring escrow buku,
          ambang batas persetujuan 2 staf, dan kampanye afiliasi terkuota.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void configQuery.refetch();
              if (activeTab === "affiliates") void affiliatesQuery.refetch();
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 text-xs font-medium hover:bg-[var(--color-paper-3)] cursor-pointer"
          >
            <RefreshCw
              className={`size-3.5 ${configQuery.isFetching || affiliatesQuery.isFetching ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>Muat Ulang</span>
          </button>
          {activeTab === "affiliates" && canManageAffiliates && (
            <button
              type="button"
              onClick={openCreateCampaignModal}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--color-accent)] px-4 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Buat Kampanye Afiliasi</span>
            </button>
          )}
        </div>
      </div>

      {/* MWG 3px Underline Tabs with Roving TabIndex */}
      <div
        role="tablist"
        aria-label="Bagian ekonomi dan afiliasi"
        className="flex gap-1 border-b border-[var(--color-rule)] overflow-x-auto"
      >
        {(
          [
            {
              id: "fees",
              label: "Tarif Ekonomi & Escrow",
              icon: Percent,
            },
            {
              id: "affiliates",
              label: "Kampanye Afiliasi Terkuota",
              icon: Tag,
            },
          ] as const
        ).map((tab, idx) => {
          const Icon = tab.icon;
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              id={`econ-tab-${tab.id}`}
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => onSearchChange?.({ subtab: tab.id, offset: 0 })}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`inline-flex min-h-11 items-center gap-2 border-b-[3px] px-4 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring ${
                isSelected
                  ? "border-[var(--color-accent)] text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="size-4" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            feedback.type === "error"
              ? "border-[var(--color-error)]/40 bg-[var(--color-error-soft)] text-foreground"
              : "border-[var(--color-green)]/40 bg-[var(--color-green-soft)] text-foreground"
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Tutup notifikasi"
            className="inline-flex min-h-11 min-w-11 -mr-2 items-center justify-center rounded-lg hover:bg-black/5 cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* SUB-TAB 1: DYNAMIC FEES & ESCROW */}
      {activeTab === "fees" && (
        <section
          role="tabpanel"
          aria-labelledby="econ-tab-fees"
          className="space-y-6"
        >
          {!canManageFees && (
            <div className="flex items-start gap-3 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 text-xs text-muted-foreground">
              <ShieldAlert
                className="size-4 shrink-0 text-[var(--color-accent)] mt-0.5"
                aria-hidden="true"
              />
              <p className="leading-relaxed">
                Mode hanya baca. Perubahan tarif platform, masa kliring escrow,
                dan ambang batas Maker-Checker dikunci khusus untuk peran{" "}
                <strong className="text-foreground">Super Admin</strong> demi
                mencegah perubahan ambang persetujuan secara sepihak.
              </p>
            </div>
          )}

          {configQuery.isLoading ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="h-72 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] animate-pulse motion-reduce:animate-none" />
              <div className="h-72 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] animate-pulse motion-reduce:animate-none" />
            </div>
          ) : configQuery.isError ||
            !config ||
            !activeDraft ||
            !parsedPayload ? (
            <div
              role="alert"
              className="rounded-2xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] p-6 text-center space-y-3"
            >
              <AlertCircle
                className="mx-auto size-6 text-[var(--color-error)]"
                aria-hidden="true"
              />
              <p className="text-sm font-semibold">
                Gagal memuat konfigurasi ekonomi aktif.
              </p>
              <button
                type="button"
                onClick={() => void configQuery.refetch()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                <span>Coba Lagi</span>
              </button>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr] items-start">
              {/* Editable Form Panel */}
              <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-rule)] pb-3.5">
                  <div>
                    <h3 className="font-serif text-base font-bold text-foreground">
                      Parameter Tarif &amp; Kontrol Risiko Aktif
                    </h3>
                    <p className="text-[11px] font-mono text-muted-foreground mt-0.5 tabular-nums">
                      Berlaku sejak {formatDateTimeId(config.createdAt)}
                      {config.updatedByName
                        ? ` · oleh ${config.updatedByName}`
                        : ""}
                    </p>
                  </div>
                  {diffItems.length > 0 && canManageFees && (
                    <button
                      type="button"
                      onClick={() => setDraftState(null)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium hover:bg-[var(--color-paper-3)] cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      <span>Reset Perubahan</span>
                    </button>
                  )}
                </div>

                {configValidationError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] p-3 text-xs text-foreground"
                  >
                    {configValidationError}
                  </div>
                )}

                {/* Group 1: Revenue Split (matches the 3 chart rows 1:1) */}
                <div className="space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <h4 className="text-xs font-semibold text-foreground">
                      Potongan Biaya Platform (Revenue Split)
                    </h4>
                    <span className="text-[11px] text-muted-foreground">
                      Basis neto sebelum PPN
                    </span>
                  </div>

                  <div className="grid gap-3.5 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="econ-nakama-fee"
                        className="block text-xs font-medium text-foreground"
                      >
                        Langganan Nakama
                      </label>
                      <div className="relative">
                        <input
                          id="econ-nakama-fee"
                          type="number"
                          step="0.01"
                          min={5}
                          max={80}
                          disabled={!canManageFees}
                          value={activeDraft.nakamaPlatformFeePct}
                          onChange={(e) =>
                            updateDraftField(
                              "nakamaPlatformFeePct",
                              e.target.value,
                            )
                          }
                          className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] pl-3 pr-8 text-xs font-mono tabular-nums disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-ring"
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs text-muted-foreground"
                        >
                          %
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        Creator Pool:{" "}
                        <strong className="font-mono text-foreground">
                          {formatBpsPercent(
                            10_000 - parsedPayload.nakamaPlatformFeeBps,
                          )}
                        </strong>
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="econ-book-fee"
                        className="block text-xs font-medium text-foreground"
                      >
                        Beli Satuan Buku
                      </label>
                      <div className="relative">
                        <input
                          id="econ-book-fee"
                          type="number"
                          step="0.01"
                          min={0}
                          max={50}
                          disabled={!canManageFees}
                          value={activeDraft.singlePurchasePlatformFeePct}
                          onChange={(e) =>
                            updateDraftField(
                              "singlePurchasePlatformFeePct",
                              e.target.value,
                            )
                          }
                          className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] pl-3 pr-8 text-xs font-mono tabular-nums disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-ring"
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs text-muted-foreground"
                        >
                          %
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        Porsi mitra:{" "}
                        <strong className="font-mono text-foreground">
                          {formatBpsPercent(
                            10_000 - parsedPayload.singlePurchasePlatformFeeBps,
                          )}
                        </strong>
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="econ-event-fee"
                        className="block text-xs font-medium text-foreground"
                      >
                        Tiket Acara Berbayar
                      </label>
                      <div className="relative">
                        <input
                          id="econ-event-fee"
                          type="number"
                          step="0.01"
                          min={0}
                          max={50}
                          disabled={!canManageFees}
                          value={activeDraft.paidEventPlatformFeePct}
                          onChange={(e) =>
                            updateDraftField(
                              "paidEventPlatformFeePct",
                              e.target.value,
                            )
                          }
                          className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] pl-3 pr-8 text-xs font-mono tabular-nums disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-ring"
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs text-muted-foreground"
                        >
                          %
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        Penyelenggara:{" "}
                        <strong className="font-mono text-foreground">
                          {formatBpsPercent(
                            10_000 - parsedPayload.paidEventPlatformFeeBps,
                          )}
                        </strong>
                      </p>
                    </div>
                  </div>
                </div>

                {/* Group 2: Escrow, Payouts & Physical Claim Codes (symmetric 2x2) */}
                <div className="space-y-3 border-t border-[var(--color-rule)] pt-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h4 className="text-xs font-semibold text-foreground">
                      Kontrol Escrow, Pencairan &amp; Kode Fisik
                    </h4>
                    <span className="text-[11px] text-muted-foreground">
                      Batasan keamanan dana mitra
                    </span>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="econ-escrow-days"
                        className="block text-xs font-medium text-foreground"
                      >
                        Masa Kliring Escrow Buku
                      </label>
                      <div className="relative">
                        <input
                          id="econ-escrow-days"
                          type="number"
                          step={1}
                          min={0}
                          max={30}
                          disabled={!canManageFees}
                          value={activeDraft.escrowClearanceDaysBook}
                          onChange={(e) =>
                            updateDraftField(
                              "escrowClearanceDaysBook",
                              e.target.value,
                            )
                          }
                          className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] pl-3 pr-12 text-xs font-mono tabular-nums disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-ring"
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground"
                        >
                          hari
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Nilai 0 berarti dana langsung masuk saldo siap tarik.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="econ-phygital-fee"
                        className="block text-xs font-medium text-foreground"
                      >
                        Biaya Kode Klaim Fisik (&gt;500 Kode)
                      </label>
                      <div className="relative">
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-muted-foreground"
                        >
                          Rp
                        </span>
                        <input
                          id="econ-phygital-fee"
                          type="number"
                          step={500}
                          min={0}
                          disabled={!canManageFees}
                          value={activeDraft.defaultPhygitalCodeFeeIdr}
                          onChange={(e) =>
                            updateDraftField(
                              "defaultPhygitalCodeFeeIdr",
                              e.target.value,
                            )
                          }
                          className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] pl-9 pr-3 text-xs font-mono tabular-nums disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-ring"
                        />
                      </div>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        Tarif{" "}
                        <strong className="font-mono text-foreground">
                          {formatIdr(parsedPayload.defaultPhygitalCodeFeeIdr)}
                        </strong>{" "}
                        per kode di atas kuota gratis.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="econ-min-payout"
                        className="block text-xs font-medium text-foreground"
                      >
                        Minimal Pencairan WD Mitra
                      </label>
                      <div className="relative">
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-muted-foreground"
                        >
                          Rp
                        </span>
                        <input
                          id="econ-min-payout"
                          type="number"
                          step={1000}
                          min={10000}
                          disabled={!canManageFees}
                          value={activeDraft.minPayoutAmountIdr}
                          onChange={(e) =>
                            updateDraftField(
                              "minPayoutAmountIdr",
                              e.target.value,
                            )
                          }
                          className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] pl-9 pr-3 text-xs font-mono tabular-nums disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-ring"
                        />
                      </div>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        Setara{" "}
                        <strong className="font-mono text-foreground">
                          {formatIdr(parsedPayload.minPayoutAmountIdr)}
                        </strong>{" "}
                        per pengajuan.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="econ-maker-checker"
                        className="block text-xs font-medium text-foreground"
                      >
                        Ambang Persetujuan 2 Staf
                      </label>
                      <div className="relative">
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-muted-foreground"
                        >
                          Rp
                        </span>
                        <input
                          id="econ-maker-checker"
                          type="number"
                          step={50000}
                          min={10000}
                          disabled={!canManageFees}
                          value={activeDraft.makerCheckerThresholdIdr}
                          onChange={(e) =>
                            updateDraftField(
                              "makerCheckerThresholdIdr",
                              e.target.value,
                            )
                          }
                          className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] pl-9 pr-3 text-xs font-mono tabular-nums disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-ring"
                        />
                      </div>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        WD ≥{" "}
                        <strong className="font-mono text-foreground">
                          {formatIdr(parsedPayload.makerCheckerThresholdIdr)}
                        </strong>{" "}
                        wajib 2 staf berbeda.
                      </p>
                    </div>
                  </div>
                </div>

                {canManageFees && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-rule)] pt-4">
                    <p className="text-xs text-muted-foreground">
                      {diffItems.length > 0
                        ? `${diffItems.length} parameter berubah dan siap disimpan sebagai versi baru.`
                        : "Belum ada perubahan yang belum disimpan."}
                    </p>
                    <button
                      type="button"
                      disabled={
                        diffItems.length === 0 || Boolean(configValidationError)
                      }
                      onClick={() => {
                        setSaveError(null);
                        setSaveReason("");
                        setConfirmSaveOpen(true);
                      }}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--color-accent)] px-5 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <Save className="size-4" aria-hidden="true" />
                      <span>Simpan Konfigurasi Baru</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Chart E1 + Live Risk Summary */}
              <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 sm:p-6 space-y-4 lg:sticky lg:top-20">
                <div>
                  <h3 className="font-serif text-base font-bold text-foreground">
                    Simulasi Proporsi Bagi Hasil Aktif
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Perbandingan porsi Platform AnzaBook terhadap Mitra /
                    Creator Pool (basis neto sebelum PPN).
                  </p>
                </div>

                <ChartContainer
                  config={SPLIT_CHART_CONFIG}
                  className="h-44 w-full aspect-auto"
                >
                  <BarChart
                    data={splitChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                    <XAxis
                      type="number"
                      domain={[0, 100]}
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fontSize: 11 }}
                    />
                    <YAxis
                      type="category"
                      dataKey="stream"
                      width={118}
                      tick={{ fontSize: 11 }}
                    />
                    <ChartTooltip
                      content={
                        <ChartTooltipContent
                          formatter={(val, name) => (
                            <span className="font-mono font-semibold">
                              {name === "platformPct"
                                ? "Platform AnzaBook"
                                : "Mitra / Creator Pool"}
                              : {String(val)}%
                            </span>
                          )}
                        />
                      }
                    />
                    <Bar
                      dataKey="partnerPct"
                      stackId="split"
                      fill="var(--color-partnerPct)"
                      radius={[4, 0, 0, 4]}
                    />
                    <Bar
                      dataKey="platformPct"
                      stackId="split"
                      fill="var(--color-platformPct)"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ChartContainer>

                <div className="flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground border-t border-[var(--color-rule)] pt-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-sm bg-[var(--color-green)]" />
                    Mitra / Creator Pool
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-sm bg-[var(--color-accent)]" />
                    Biaya Platform AnzaBook
                  </span>
                </div>

                <div className="border-t border-[var(--color-rule)] pt-3.5 space-y-2.5">
                  <p className="text-xs font-semibold text-foreground">
                    Ringkasan Kontrol Risiko Aktif
                  </p>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                    <div>
                      <dt className="text-[11px] text-muted-foreground">
                        Kliring Escrow Buku
                      </dt>
                      <dd className="font-mono font-semibold text-foreground tabular-nums">
                        {parsedPayload.escrowClearanceDaysBook === 0
                          ? "Instan (0 hari)"
                          : `${parsedPayload.escrowClearanceDaysBook} hari`}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-muted-foreground">
                        Biaya Kode Fisik &gt;500
                      </dt>
                      <dd className="font-mono font-semibold text-foreground tabular-nums">
                        {formatIdr(parsedPayload.defaultPhygitalCodeFeeIdr)}
                        /kode
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-muted-foreground">
                        Minimal Pencairan WD
                      </dt>
                      <dd className="font-mono font-semibold text-foreground tabular-nums">
                        {formatIdr(parsedPayload.minPayoutAmountIdr)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-muted-foreground">
                        Ambang 2 Staf
                      </dt>
                      <dd className="font-mono font-semibold text-foreground tabular-nums">
                        {formatIdr(parsedPayload.makerCheckerThresholdIdr)}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* SUB-TAB 2: QUOTA-CAPPED AFFILIATE CAMPAIGNS */}
      {activeTab === "affiliates" && (
        <section
          role="tabpanel"
          aria-labelledby="econ-tab-affiliates"
          className="space-y-5"
        >
          {/* Filters Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-56">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Cari nama atau kode kampanye afiliasi"
                value={searchInput}
                onChange={(e) => handleSearchInput(e.target.value)}
                placeholder="Cari kode atau nama kampanye..."
                className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] pl-9 pr-9 text-xs"
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label="Hapus pencarian"
                  onClick={() => {
                    setSearchInput("");
                    onSearchChange?.({ q: undefined, offset: 0 });
                  }}
                  className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <select
              aria-label="Filter cakupan kampanye"
              value={search.campaignScope ?? "all"}
              onChange={(e) =>
                onSearchChange?.({
                  campaignScope: e.target
                    .value as AdminEconomicsSearchState["campaignScope"],
                  offset: 0,
                })
              }
              className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs"
            >
              <option value="all">Semua Cakupan</option>
              <option value="book">Buku Satuan</option>
              <option value="nakama">Langganan Nakama</option>
            </select>

            <select
              aria-label="Filter sumber dana kampanye"
              value={search.fundedBy ?? "all"}
              onChange={(e) =>
                onSearchChange?.({
                  fundedBy: e.target
                    .value as AdminEconomicsSearchState["fundedBy"],
                  offset: 0,
                })
              }
              className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs"
            >
              <option value="all">Semua Sumber Dana</option>
              <option value="platform">Didanai Platform</option>
              <option value="studio">Didanai Studio</option>
            </select>

            <select
              aria-label="Filter status kampanye"
              value={search.status ?? "all"}
              onChange={(e) =>
                onSearchChange?.({
                  status: e.target.value as AdminEconomicsSearchState["status"],
                  offset: 0,
                })
              }
              className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs"
            >
              <option value="all">Semua Status</option>
              <option value="active">Aktif</option>
              <option value="paused">Dijeda</option>
              <option value="exhausted">Kuota Habis</option>
              <option value="expired">Kedaluwarsa</option>
            </select>
          </div>

          {/* Chart E2: Quota Utilization */}
          {quotaChartData.length > 0 && (
            <details
              open
              className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5"
            >
              <summary className="cursor-pointer text-xs font-semibold text-foreground select-none">
                Utilisasi Kuota Kampanye (Terpakai vs Sisa)
              </summary>
              <div className="mt-4">
                <ChartContainer
                  config={QUOTA_CHART_CONFIG}
                  className="h-48 w-full aspect-auto"
                >
                  <BarChart
                    data={quotaChartData}
                    margin={{ top: 4, right: 12, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar
                      dataKey="claimed"
                      stackId="q"
                      fill="var(--color-claimed)"
                      radius={[0, 0, 4, 4]}
                    />
                    <Bar
                      dataKey="remaining"
                      stackId="q"
                      fill="var(--color-remaining)"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ChartContainer>
              </div>
            </details>
          )}

          <AdminDataTable
            caption="Daftar kampanye afiliasi terkuota"
            columns={campaignColumns}
            rows={affiliatesQuery.data?.data ?? []}
            getRowKey={(row) => row.id}
            isLoading={affiliatesQuery.isLoading}
            isError={affiliatesQuery.isError}
            onRetry={() => void affiliatesQuery.refetch()}
            emptyTitle="Belum ada kampanye afiliasi"
            emptyDescription="Buat kampanye afiliasi terkuota baru atau ubah filter pencarian."
            pagination={
              affiliatesQuery.data
                ? {
                    total: affiliatesQuery.data.meta.total,
                    limit: affiliatesQuery.data.meta.limit,
                    offset: affiliatesQuery.data.meta.offset,
                    onOffsetChange: (nextOffset) =>
                      onSearchChange?.({ offset: nextOffset }),
                  }
                : undefined
            }
          />
        </section>
      )}

      {/* Dialog: Confirm Save Economic Config */}
      <dialog
        ref={saveDialogRef}
        aria-labelledby={saveDialogTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setConfirmSaveOpen(false);
        }}
        className="m-auto w-[min(92vw,32rem)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        <form onSubmit={handleConfirmSaveConfig} className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3
                id={saveDialogTitleId}
                className="font-serif text-lg font-bold"
              >
                Konfirmasi Pembaruan Tarif Ekonomi
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Perubahan berlaku untuk transaksi baru dan tidak mengubah
                transaksi historis yang sudah tercatat.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setConfirmSaveOpen(false)}
              aria-label="Tutup dialog konfirmasi"
              className="inline-flex min-h-11 min-w-11 -mr-2 -mt-2 items-center justify-center rounded-lg hover:bg-[var(--color-paper-3)] cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          <ul className="divide-y divide-[var(--color-rule)] rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-xs">
            {diffItems.map((item) => (
              <li
                key={item.label}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5"
              >
                <span className="text-muted-foreground">{item.label}</span>
                <span className="font-mono font-semibold tabular-nums">
                  {item.before} →{" "}
                  <span className="text-[var(--color-accent)]">
                    {item.after}
                  </span>
                </span>
              </li>
            ))}
          </ul>

          {saveError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] p-3 text-xs"
            >
              {saveError}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="econ-save-reason"
              className="block text-xs font-semibold"
            >
              Alasan Audit Perubahan (Wajib)
            </label>
            <textarea
              id="econ-save-reason"
              rows={3}
              required
              value={saveReason}
              onChange={(e) => setSaveReason(e.target.value)}
              placeholder="Contoh: Penyesuaian masa kliring escrow buku menjadi 5 hari sesuai kebijakan Q3."
              className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3 text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => setConfirmSaveOpen(false)}
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold hover:bg-[var(--color-paper-3)] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={updateConfigMutation.isPending}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--color-accent)] px-4 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer disabled:opacity-50"
            >
              <Check className="size-4" aria-hidden="true" />
              <span>
                {updateConfigMutation.isPending
                  ? "Menyimpan..."
                  : "Terapkan Versi Baru"}
              </span>
            </button>
          </div>
        </form>
      </dialog>

      {/* Dialog: Create / Edit Affiliate Campaign */}
      <dialog
        ref={campaignDialogRef}
        aria-labelledby={campaignDialogTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setCampaignModalOpen(false);
        }}
        className="m-auto w-[min(92vw,34rem)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        <form onSubmit={handleSubmitCampaign} className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3
                id={campaignDialogTitleId}
                className="font-serif text-lg font-bold"
              >
                {editingCampaign
                  ? `Ubah Kampanye ${editingCampaign.code}`
                  : "Buat Kampanye Afiliasi Terkuota"}
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Semua kampanye berhenti otomatis saat kuota konversi terpenuhi
                atau melewati masa berakhir.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCampaignModalOpen(false)}
              aria-label="Tutup dialog kampanye"
              className="inline-flex min-h-11 min-w-11 -mr-2 -mt-2 items-center justify-center rounded-lg hover:bg-[var(--color-paper-3)] cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          {campError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] p-3 text-xs"
            >
              {campError}
            </div>
          )}

          {!editingCampaign ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="camp-name"
                    className="block text-xs font-semibold"
                  >
                    Nama Kampanye
                  </label>
                  <input
                    id="camp-name"
                    required
                    value={campName}
                    onChange={(e) => setCampName(e.target.value)}
                    placeholder="Promo Komunitas Literasi"
                    className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="camp-code"
                    className="block text-xs font-semibold"
                  >
                    Kode Afiliasi (?ref=)
                  </label>
                  <input
                    id="camp-code"
                    required
                    value={campCode}
                    onChange={(e) =>
                      setCampCode(
                        e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9_-]/g, ""),
                      )
                    }
                    placeholder="KLUB_BACA_2026"
                    className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="camp-scope"
                    className="block text-xs font-semibold"
                  >
                    Cakupan Transaksi
                  </label>
                  <select
                    id="camp-scope"
                    value={campScope}
                    onChange={(e) => {
                      const next = e.target.value as "book" | "nakama";
                      setCampScope(next);
                      if (next === "nakama") setCampFundedBy("platform");
                    }}
                    className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs"
                  >
                    <option value="nakama">Langganan Nakama</option>
                    <option value="book">Buku Satuan</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="camp-funded-by"
                    className="block text-xs font-semibold"
                  >
                    Sumber Pendanaan Komisi
                  </label>
                  <select
                    id="camp-funded-by"
                    value={campScope === "nakama" ? "platform" : campFundedBy}
                    disabled={campScope === "nakama"}
                    onChange={(e) =>
                      setCampFundedBy(e.target.value as "platform" | "studio")
                    }
                    className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs disabled:opacity-65"
                  >
                    <option value="platform">
                      Didanai Platform (Fee AnzaBook)
                    </option>
                    <option value="studio">Didanai Studio (Porsi Mitra)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="camp-pct"
                    className="block text-xs font-semibold"
                  >
                    Komisi Afiliasi (%)
                  </label>
                  <input
                    id="camp-pct"
                    type="number"
                    min={1}
                    max={50}
                    step="0.25"
                    required
                    value={campCommissionPct}
                    onChange={(e) => setCampCommissionPct(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="camp-quota"
                    className="block text-xs font-semibold"
                  >
                    Batas Kuota Transaksi
                  </label>
                  <input
                    id="camp-quota"
                    type="number"
                    min={1}
                    max={100000}
                    required
                    value={campMaxConversions}
                    onChange={(e) => setCampMaxConversions(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-mono"
                  />
                </div>
              </div>

              {campScope === "book" && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="camp-book-id"
                    className="block text-xs font-semibold"
                  >
                    ID Buku Target (Opsional, UUID)
                  </label>
                  <input
                    id="camp-book-id"
                    value={campBookId}
                    onChange={(e) => setCampBookId(e.target.value)}
                    placeholder="Kosongkan untuk berlaku pada semua buku satuan"
                    className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-mono"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="camp-community-id"
                  className="block text-xs font-semibold"
                >
                  ID Kalender Komunitas Penerima Komisi (Opsional, UUID)
                </label>
                <input
                  id="camp-community-id"
                  value={campCommunityId}
                  onChange={(e) => setCampCommunityId(e.target.value)}
                  placeholder="UUID komunitas literasi penerima komisi"
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-mono"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="camp-starts"
                    className="block text-xs font-semibold"
                  >
                    Mulai Berlaku (Opsional)
                  </label>
                  <input
                    id="camp-starts"
                    type="datetime-local"
                    value={campStartsAt}
                    onChange={(e) => setCampStartsAt(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="camp-expires"
                    className="block text-xs font-semibold"
                  >
                    Berakhir Pada (Opsional)
                  </label>
                  <input
                    id="camp-expires"
                    type="datetime-local"
                    value={campExpiresAt}
                    onChange={(e) => setCampExpiresAt(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-mono"
                  />
                </div>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="camp-edit-status"
                  className="block text-xs font-semibold"
                >
                  Status Kampanye
                </label>
                <select
                  id="camp-edit-status"
                  value={campStatus}
                  onChange={(e) =>
                    setCampStatus(
                      e.target.value as "active" | "paused" | "expired",
                    )
                  }
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs"
                >
                  <option value="active">Aktif</option>
                  <option value="paused">Dijeda</option>
                  <option value="expired">Kedaluwarsa</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="camp-edit-quota"
                  className="block text-xs font-semibold"
                >
                  Batas Kuota (Terpakai: {editingCampaign.claimedConversions})
                </label>
                <input
                  id="camp-edit-quota"
                  type="number"
                  min={editingCampaign.claimedConversions}
                  max={100000}
                  value={campMaxConversions}
                  onChange={(e) => setCampMaxConversions(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label
                  htmlFor="camp-edit-expires"
                  className="block text-xs font-semibold"
                >
                  Batas Waktu Berakhir (Opsional)
                </label>
                <input
                  id="camp-edit-expires"
                  type="datetime-local"
                  value={campExpiresAt}
                  onChange={(e) => setCampExpiresAt(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-mono"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="camp-reason"
              className="block text-xs font-semibold"
            >
              Alasan Audit (Wajib)
            </label>
            <input
              id="camp-reason"
              required
              value={campReason}
              onChange={(e) => setCampReason(e.target.value)}
              placeholder="Contoh: Aktivasi kampanye kolaborasi komunitas bulan ini"
              className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => setCampaignModalOpen(false)}
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold hover:bg-[var(--color-paper-3)] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={
                createCampaignMutation.isPending ||
                updateCampaignMutation.isPending
              }
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--color-accent)] px-4 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer disabled:opacity-50"
            >
              <Check className="size-4" aria-hidden="true" />
              <span>
                {createCampaignMutation.isPending ||
                updateCampaignMutation.isPending
                  ? "Menyimpan..."
                  : editingCampaign
                    ? "Simpan Perubahan"
                    : "Aktifkan Kampanye"}
              </span>
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
