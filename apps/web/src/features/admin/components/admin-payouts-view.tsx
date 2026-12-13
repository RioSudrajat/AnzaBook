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
  ArrowDownToLine,
  Building2,
  Check,
  Clock,
  Download,
  Eye,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Unlock,
  Wallet,
  X,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from "recharts";
import { roleHasPermission } from "@starter/shared/permissions";
import type {
  AdminPayoutBankAccountDto,
  AdminPayoutDisbursementDto,
  AdminRoyaltyAllocationRowDto,
  AdminWalletAccountDto,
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
  formatBankStatus,
  formatCompactIdr,
  formatDateTimeId,
  formatDisbursementStatus,
  formatExecutionMode,
  formatIdr,
  formatWalletBucket,
  formatWalletEntryType,
  formatWalletOwnerType,
  previousWibPeriodMonth,
  triggerFileDownload,
} from "../admin-finance-formatters";
import { exportAdminDisbursementsCsv, exportAdminRoyaltiesCsv } from "../api";
import {
  useAdminCashReconciliation,
  useAdminEconomicConfig,
  useAdminPayoutBanks,
  useAdminPayoutDisbursements,
  useAdminRoyaltyPreview,
  useAdminWalletAccounts,
  useAdminWalletEntries,
  useLockAdminRoyaltyPeriod,
  useProcessAdminPayoutDisbursement,
  useReleaseAdminMaturedEscrow,
  useVerifyAdminPayoutBank,
} from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";

export type AdminPayoutsSearchState = {
  subtab?: "royalties" | "wallets" | "banks" | "disbursements";
  periodMonth?: string;
  ownerType?:
    | "all"
    | "platform"
    | "nakama_pool"
    | "publisher"
    | "author"
    | "community_calendar";
  bankStatus?: "all" | "pending" | "verified" | "rejected";
  disbursementStatus?:
    "all" | "pending" | "approved" | "processing" | "completed" | "rejected";
  q?: string;
  offset?: number;
};

const PAGE_LIMIT = 20;

const CUSTODY_CHART_CONFIG = {
  platform: { label: "Pendapatan Platform", color: "var(--color-ink)" },
  nakamaPool: { label: "Cadangan Nakama Pool", color: "var(--color-accent)" },
  pendingEscrow: { label: "Kliring Escrow Mitra", color: "var(--color-water)" },
  available: { label: "Siap Tarik Mitra", color: "var(--color-green)" },
  held: { label: "Tertahan Pencairan WD", color: "var(--color-error)" },
} satisfies ChartConfig;

const ROYALTY_CHART_CONFIG = {
  nakamaShareIdr: {
    label: "Estimasi Royalti (IDR)",
    color: "var(--color-accent)",
  },
} satisfies ChartConfig;

const MATURITY_CHART_CONFIG = {
  amountIdr: {
    label: "Nominal Escrow (IDR)",
    color: "var(--color-green)",
  },
} satisfies ChartConfig;

export function AdminPayoutsView({
  currentUserId,
  currentUserRole,
  search = {},
  onSearchChange,
}: {
  currentUserId: string;
  currentUserRole?: string | null;
  search?: AdminPayoutsSearchState;
  onSearchChange?: (patch: Partial<AdminPayoutsSearchState>) => void;
}) {
  const activeTab = search.subtab ?? "royalties";
  const periodMonth = search.periodMonth ?? previousWibPeriodMonth();

  const canSettleRoyalty = roleHasPermission(currentUserRole, {
    finance: ["settle-royalty"],
  });
  const canVerifyBank = roleHasPermission(currentUserRole, {
    finance: ["verify-bank"],
  });
  const canDisbursePayout = roleHasPermission(currentUserRole, {
    finance: ["disburse-payout"],
  });

  const [searchInput, setSearchInput] = useState(search.q ?? "");
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Lock royalty modal
  const [lockModalOpen, setLockModalOpen] = useState(false);
  const [lockReason, setLockReason] = useState("");
  const [lockError, setLockError] = useState<string | null>(null);
  const lockRequestIdRef = useRef<string | null>(null);
  const lockDialogRef = useRef<HTMLDialogElement>(null);
  const lockTitleId = useId();

  // Escrow release modal
  const [escrowModalOpen, setEscrowModalOpen] = useState(false);
  const [escrowReason, setEscrowReason] = useState("");
  const [escrowError, setEscrowError] = useState<string | null>(null);
  const escrowDialogRef = useRef<HTMLDialogElement>(null);
  const escrowTitleId = useId();

  // Wallet ledger drawer
  const [inspectedWallet, setInspectedWallet] =
    useState<AdminWalletAccountDto | null>(null);
  const [walletEntriesOffset, setWalletEntriesOffset] = useState(0);
  const walletDrawerRef = useRef<HTMLDialogElement>(null);
  const walletDrawerTitleId = useId();

  // Verify/Reject bank modal
  const [bankActionTarget, setBankActionTarget] = useState<{
    bank: AdminPayoutBankAccountDto;
    status: "verified" | "rejected";
  } | null>(null);
  const [bankReason, setBankReason] = useState("");
  const [bankError, setBankError] = useState<string | null>(null);
  const bankDialogRef = useRef<HTMLDialogElement>(null);
  const bankTitleId = useId();

  // Process disbursement modal
  const [payoutActionTarget, setPayoutActionTarget] = useState<{
    row: AdminPayoutDisbursementDto;
    action: "approve" | "complete" | "reject" | "recover_failed";
  } | null>(null);
  const [payoutRefNumber, setPayoutRefNumber] = useState("");
  const [payoutTransferFee, setPayoutTransferFee] = useState("0");
  const [payoutReason, setPayoutReason] = useState("");
  const [payoutError, setPayoutError] = useState<string | null>(null);
  const payoutRequestIdRef = useRef<string | null>(null);
  const payoutDialogRef = useRef<HTMLDialogElement>(null);
  const payoutTitleId = useId();

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Queries (active-tab gated so inactive tabs do not waste network calls)
  const reconQuery = useAdminCashReconciliation(true);
  const configQuery = useAdminEconomicConfig(true);
  const royaltyQuery = useAdminRoyaltyPreview(
    periodMonth,
    activeTab === "royalties",
  );
  const walletsQuery = useAdminWalletAccounts(
    {
      ownerType:
        search.ownerType && search.ownerType !== "all"
          ? search.ownerType
          : undefined,
      search: search.q || undefined,
      limit: PAGE_LIMIT,
      offset: search.offset ?? 0,
    },
    activeTab === "wallets",
  );
  const walletEntriesQuery = useAdminWalletEntries(
    inspectedWallet?.id ?? "",
    { limit: 25, offset: walletEntriesOffset },
    Boolean(inspectedWallet),
  );
  const banksQuery = useAdminPayoutBanks(
    {
      status:
        search.bankStatus && search.bankStatus !== "all"
          ? search.bankStatus
          : undefined,
      search: search.q || undefined,
      limit: PAGE_LIMIT,
      offset: search.offset ?? 0,
    },
    activeTab === "banks",
  );
  const disbursementsQuery = useAdminPayoutDisbursements(
    {
      status:
        search.disbursementStatus && search.disbursementStatus !== "all"
          ? search.disbursementStatus
          : undefined,
      search: search.q || undefined,
      limit: PAGE_LIMIT,
      offset: search.offset ?? 0,
    },
    activeTab === "disbursements",
  );

  // Mutations
  const lockRoyaltyMutation = useLockAdminRoyaltyPeriod();
  const releaseEscrowMutation = useReleaseAdminMaturedEscrow();
  const verifyBankMutation = useVerifyAdminPayoutBank();
  const processPayoutMutation = useProcessAdminPayoutDisbursement();

  // Sync dialogs
  useEffect(() => {
    const dialog = lockDialogRef.current;
    if (!dialog) return;
    if (lockModalOpen && !dialog.open) dialog.showModal();
    else if (!lockModalOpen && dialog.open) dialog.close();
  }, [lockModalOpen]);

  useEffect(() => {
    const dialog = escrowDialogRef.current;
    if (!dialog) return;
    if (escrowModalOpen && !dialog.open) dialog.showModal();
    else if (!escrowModalOpen && dialog.open) dialog.close();
  }, [escrowModalOpen]);

  useEffect(() => {
    const dialog = walletDrawerRef.current;
    if (!dialog) return;
    if (inspectedWallet && !dialog.open) dialog.showModal();
    else if (!inspectedWallet && dialog.open) dialog.close();
  }, [inspectedWallet]);

  useEffect(() => {
    const dialog = bankDialogRef.current;
    if (!dialog) return;
    if (bankActionTarget && !dialog.open) dialog.showModal();
    else if (!bankActionTarget && dialog.open) dialog.close();
  }, [bankActionTarget]);

  useEffect(() => {
    const dialog = payoutDialogRef.current;
    if (!dialog) return;
    if (payoutActionTarget && !dialog.open) dialog.showModal();
    else if (!payoutActionTarget && dialog.open) dialog.close();
  }, [payoutActionTarget]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const recon = reconQuery.data;
  const makerCheckerThreshold =
    configQuery.data?.makerCheckerThresholdIdr ?? 5_000_000;

  const custodyChartData = useMemo(() => {
    if (!recon || recon.totalCustodyIdr <= 0) return [];
    return [
      {
        label: "Komposisi Kas",
        platform: recon.platformRevenueIdr,
        nakamaPool: recon.nakamaPoolReserveIdr,
        pendingEscrow: recon.partnerPendingEscrowIdr,
        available: recon.partnerAvailableBalanceIdr,
        held: recon.partnerHeldForPayoutIdr,
      },
    ];
  }, [recon]);

  const topRoyaltyChartData = useMemo(() => {
    const rows = royaltyQuery.data?.allocations ?? [];
    return rows.slice(0, 10).map((r) => ({
      recipientLabel:
        r.recipientLabel.length > 22
          ? `${r.recipientLabel.slice(0, 21)}…`
          : r.recipientLabel,
      nakamaShareIdr: r.nakamaShareIdr,
    }));
  }, [royaltyQuery.data?.allocations]);

  const maturityChartData = useMemo(() => {
    if (!recon) return [];
    return [
      {
        bucket: "Siap Rilis Sekarang",
        amountIdr: recon.escrowMaturity.maturedNowIdr,
        color: "var(--color-green)",
      },
      {
        bucket: "Jatuh Tempo <= 24 Jam",
        amountIdr: recon.escrowMaturity.dueWithin24hIdr,
        color: "var(--color-accent)",
      },
      {
        bucket: "Jatuh Tempo > 24 Jam",
        amountIdr: recon.escrowMaturity.dueLaterIdr,
        color: "var(--color-water)",
      },
    ];
  }, [recon]);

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
    const order: Array<"royalties" | "wallets" | "banks" | "disbursements"> = [
      "royalties",
      "wallets",
      "banks",
      "disbursements",
    ];
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % order.length;
    else if (e.key === "ArrowLeft")
      nextIdx = (idx - 1 + order.length) % order.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = order.length - 1;
    else return;
    e.preventDefault();
    setSearchInput("");
    onSearchChange?.({ subtab: order[nextIdx], q: undefined, offset: 0 });
    tabRefs.current[nextIdx]?.focus();
  };

  const handleConfirmLockRoyalty = async (e: FormEvent) => {
    e.preventDefault();
    if (lockReason.trim().length < 3) {
      setLockError("Alasan audit penguncian wajib diisi minimal 3 karakter.");
      return;
    }
    if (!lockRequestIdRef.current) {
      lockRequestIdRef.current = crypto.randomUUID();
    }
    setLockError(null);
    try {
      await lockRoyaltyMutation.mutateAsync({
        periodMonth,
        reason: lockReason.trim(),
        requestId: lockRequestIdRef.current,
      });
      lockRequestIdRef.current = null;
      setLockModalOpen(false);
      setLockReason("");
      setFeedback({
        type: "success",
        text: `Periode royalti ${periodMonth} berhasil dikunci dan dikreditkan ke dompet mitra.`,
      });
    } catch (err) {
      setLockError(
        err instanceof ApiError
          ? err.message
          : "Gagal mengunci periode royalti.",
      );
    }
  };

  const handleConfirmEscrowRelease = async (e: FormEvent) => {
    e.preventDefault();
    setEscrowError(null);
    try {
      const res = await releaseEscrowMutation.mutateAsync(
        escrowReason.trim() || undefined,
      );
      setEscrowModalOpen(false);
      setEscrowReason("");
      setFeedback({
        type: "success",
        text:
          res.releasedEntriesCount > 0
            ? `Berhasil merilis ${res.releasedEntriesCount} entri escrow matang sebesar ${formatIdr(res.releasedAmountIdr)}${res.hasMore ? " (masih ada batch tersisa, jalankan lagi)." : "."}`
            : "Tidak ada entri escrow yang sudah jatuh tempo saat ini.",
      });
    } catch (err) {
      setEscrowError(
        err instanceof ApiError
          ? err.message
          : "Gagal menjalankan kliring escrow.",
      );
    }
  };

  const handleConfirmBankAction = async (e: FormEvent) => {
    e.preventDefault();
    if (!bankActionTarget) return;
    if (bankReason.trim().length < 3) {
      setBankError("Alasan audit wajib diisi minimal 3 karakter.");
      return;
    }
    setBankError(null);
    try {
      await verifyBankMutation.mutateAsync({
        bankId: bankActionTarget.bank.id,
        input: {
          status: bankActionTarget.status,
          reason: bankReason.trim(),
        },
      });
      setBankActionTarget(null);
      setBankReason("");
      setFeedback({
        type: "success",
        text:
          bankActionTarget.status === "verified"
            ? `Rekening ${bankActionTarget.bank.bankName} ••••${bankActionTarget.bank.accountNumberLast4} berhasil diverifikasi.`
            : `Rekening ${bankActionTarget.bank.bankName} ••••${bankActionTarget.bank.accountNumberLast4} telah ditolak.`,
      });
    } catch (err) {
      setBankError(
        err instanceof ApiError
          ? err.message
          : "Gagal memperbarui verifikasi rekening bank.",
      );
    }
  };

  const handleConfirmPayoutAction = async (e: FormEvent) => {
    e.preventDefault();
    if (!payoutActionTarget) return;
    if (payoutReason.trim().length < 3) {
      setPayoutError("Alasan audit wajib diisi minimal 3 karakter.");
      return;
    }
    if (
      payoutActionTarget.action === "complete" &&
      payoutActionTarget.row.executionMode === "manual_ref" &&
      payoutRefNumber.trim().length < 3
    ) {
      setPayoutError(
        "Nomor referensi mutasi bank wajib diisi untuk transfer manual.",
      );
      return;
    }
    const feeIdr = Number.parseInt(payoutTransferFee.trim() || "0", 10);
    if (!Number.isFinite(feeIdr) || feeIdr < 0) {
      setPayoutError("Biaya transfer tidak valid.");
      return;
    }
    if (!payoutRequestIdRef.current) {
      payoutRequestIdRef.current = crypto.randomUUID();
    }
    setPayoutError(null);
    try {
      const res = await processPayoutMutation.mutateAsync({
        disbursementId: payoutActionTarget.row.id,
        input: {
          action: payoutActionTarget.action,
          referenceNumber:
            payoutActionTarget.action === "complete" && payoutRefNumber.trim()
              ? payoutRefNumber.trim()
              : undefined,
          transferFeeIdr:
            payoutActionTarget.action === "complete" ? feeIdr : undefined,
          reason: payoutReason.trim(),
          requestId: payoutRequestIdRef.current,
        },
      });
      payoutRequestIdRef.current = null;
      setPayoutActionTarget(null);
      setPayoutReason("");
      setPayoutRefNumber("");
      setPayoutTransferFee("0");
      setFeedback({
        type: "success",
        text: `Pengajuan pencairan diperbarui menjadi ${formatDisbursementStatus(res.status).label}${res.referenceNumber ? ` (Ref: ${res.referenceNumber})` : ""}.`,
      });
    } catch (err) {
      setPayoutError(
        err instanceof ApiError
          ? err.message
          : "Gagal memproses antrean pencairan dana.",
      );
    }
  };

  const handleExportRoyaltiesCsv = async () => {
    setExportingCsv(true);
    try {
      const blob = await exportAdminRoyaltiesCsv(periodMonth);
      triggerFileDownload(blob, `anzabook-royalti-nakama-${periodMonth}.csv`);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Gagal mengunduh CSV royalti.",
      });
    } finally {
      setExportingCsv(false);
    }
  };

  const handleExportDisbursementsCsv = async () => {
    setExportingCsv(true);
    try {
      const blob = await exportAdminDisbursementsCsv({
        status:
          search.disbursementStatus && search.disbursementStatus !== "all"
            ? search.disbursementStatus
            : undefined,
        search: search.q || undefined,
      });
      triggerFileDownload(blob, "anzabook-pencairan-mitra.csv");
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Gagal mengunduh CSV pencairan.",
      });
    } finally {
      setExportingCsv(false);
    }
  };

  // Table Columns
  const royaltyColumns: ReadonlyArray<
    AdminTableColumn<AdminRoyaltyAllocationRowDto>
  > = [
    {
      id: "recipient",
      header: "Penerima Royalti",
      render: (row) => (
        <div className="space-y-0.5 min-w-44">
          <p className="text-xs font-semibold text-foreground">
            {row.recipientLabel}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {row.recipientType === "publisher"
              ? "Penerbit Mitra"
              : "Penulis Independen"}
          </p>
        </div>
      ),
    },
    {
      id: "minutes",
      header: "Menit Baca Valid",
      align: "right",
      numeric: true,
      render: (row) => (
        <span className="font-mono text-xs tabular-nums">
          {row.validMinutesRecipient.toLocaleString("id-ID")} mnt
        </span>
      ),
    },
    {
      id: "share",
      header: "Proporsi",
      align: "right",
      numeric: true,
      render: (row) => (
        <span className="font-mono text-xs tabular-nums">
          {row.sharePercent.toFixed(2)}%
        </span>
      ),
    },
    {
      id: "amount",
      header: "Alokasi Royalti",
      align: "right",
      numeric: true,
      render: (row) => (
        <span className="font-mono text-xs font-bold tabular-nums text-[var(--color-green)]">
          {formatIdr(row.nakamaShareIdr)}
        </span>
      ),
    },
    {
      id: "status",
      header: "Status",
      render: (row) => (
        <span
          className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
            row.status === "locked" || row.status === "paid"
              ? adminBadgeToneClass("success")
              : adminBadgeToneClass("warning")
          }`}
        >
          {row.status === "locked" || row.status === "paid"
            ? "Terkunci"
            : "Pratinjau"}
        </span>
      ),
    },
  ];

  const walletColumns: ReadonlyArray<AdminTableColumn<AdminWalletAccountDto>> =
    [
      {
        id: "owner",
        header: "Pemilik Dompet",
        render: (row) => (
          <div className="space-y-0.5 min-w-44">
            <p className="text-xs font-semibold text-foreground">
              {row.ownerLabel ?? row.ownerId}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {formatWalletOwnerType(row.ownerType)}
            </p>
          </div>
        ),
      },
      {
        id: "escrow",
        header: "Kliring (Escrow)",
        align: "right",
        numeric: true,
        render: (row) => (
          <span className="font-mono text-xs tabular-nums">
            {formatIdr(row.pendingEscrowIdr)}
          </span>
        ),
      },
      {
        id: "available",
        header: "Siap Tarik",
        align: "right",
        numeric: true,
        render: (row) => (
          <span className="font-mono text-xs font-bold tabular-nums text-[var(--color-green)]">
            {formatIdr(row.availableBalanceIdr)}
          </span>
        ),
      },
      {
        id: "held",
        header: "Tertahan WD",
        align: "right",
        numeric: true,
        render: (row) => (
          <span className="font-mono text-xs tabular-nums">
            {formatIdr(row.heldForPayoutIdr)}
          </span>
        ),
      },
      {
        id: "updated",
        header: "Mutasi Terakhir",
        render: (row) => (
          <span className="font-mono text-[11px] text-muted-foreground whitespace-nowrap">
            {formatDateTimeId(row.updatedAt)}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) => (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setWalletEntriesOffset(0);
              setInspectedWallet(row);
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium hover:bg-[var(--color-paper-3)] cursor-pointer"
          >
            <Eye className="size-3.5" aria-hidden="true" />
            <span>Mutasi</span>
          </button>
        ),
      },
    ];

  const bankColumns: ReadonlyArray<
    AdminTableColumn<AdminPayoutBankAccountDto>
  > = [
    {
      id: "owner",
      header: "Mitra Pemilik",
      render: (row) => (
        <div className="space-y-0.5 min-w-44">
          <p className="text-xs font-semibold text-foreground">
            {row.ownerLabel ?? row.ownerId}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {formatWalletOwnerType(row.ownerType)}
          </p>
        </div>
      ),
    },
    {
      id: "bank",
      header: "Rekening Tujuan (Terenkripsi)",
      render: (row) => (
        <div className="space-y-0.5 min-w-48">
          <p className="text-xs font-semibold text-foreground">
            {row.bankName}{" "}
            <span className="font-mono text-muted-foreground">
              ••••{row.accountNumberLast4}
            </span>
          </p>
          <p className="text-[11px] text-muted-foreground">
            a.n. {row.accountHolderName}
          </p>
        </div>
      ),
    },
    {
      id: "status",
      header: "Status Verifikasi",
      render: (row) => {
        const badge = formatBankStatus(row.verificationStatus);
        return (
          <div className="space-y-0.5">
            <span
              className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${adminBadgeToneClass(badge.tone)}`}
            >
              {badge.label}
            </span>
            {row.rejectionReason && (
              <p className="text-[11px] text-[var(--color-error)] max-w-48 truncate">
                {row.rejectionReason}
              </p>
            )}
          </div>
        );
      },
    },
    {
      id: "created",
      header: "Terdaftar",
      render: (row) => (
        <span className="font-mono text-[11px] text-muted-foreground whitespace-nowrap">
          {formatDateTimeId(row.createdAt)}
        </span>
      ),
    },
    {
      id: "actions",
      header: "Aksi",
      align: "right",
      render: (row) =>
        canVerifyBank ? (
          <div className="flex items-center justify-end gap-1.5">
            {row.verificationStatus !== "verified" && (
              <button
                type="button"
                onClick={() => {
                  setBankReason("");
                  setBankError(null);
                  setBankActionTarget({ bank: row, status: "verified" });
                }}
                className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-green)]/50 bg-[var(--color-green-soft)] px-3 text-xs font-semibold text-foreground hover:brightness-95 cursor-pointer"
              >
                <Check className="size-3.5" aria-hidden="true" />
                <span>Verifikasi</span>
              </button>
            )}
            {row.verificationStatus !== "rejected" && (
              <button
                type="button"
                onClick={() => {
                  setBankReason("");
                  setBankError(null);
                  setBankActionTarget({ bank: row, status: "rejected" });
                }}
                className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] px-3 text-xs font-semibold text-foreground hover:brightness-95 cursor-pointer"
              >
                <X className="size-3.5" aria-hidden="true" />
                <span>Tolak</span>
              </button>
            )}
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Hanya baca</span>
        ),
    },
  ];

  const disbursementColumns: ReadonlyArray<
    AdminTableColumn<AdminPayoutDisbursementDto>
  > = [
    {
      id: "partner",
      header: "Mitra & Rekening",
      render: (row) => (
        <div className="space-y-0.5 min-w-48">
          <p className="text-xs font-semibold text-foreground">
            {row.walletOwnerLabel ?? row.walletOwnerType}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {row.bankName} ••••{row.accountNumberLast4} ·{" "}
            {row.accountHolderName}
          </p>
        </div>
      ),
    },
    {
      id: "amount",
      header: "Nominal & Kontrol",
      align: "right",
      numeric: true,
      render: (row) => {
        const needsTwoStaff =
          row.requiresMakerChecker || row.amountIdr >= makerCheckerThreshold;
        return (
          <div className="space-y-1 text-right whitespace-nowrap">
            <p className="font-mono text-xs font-bold tabular-nums text-foreground">
              {formatIdr(row.amountIdr)}
            </p>
            {row.transferFeeIdr > 0 && (
              <p className="font-mono text-[10px] text-muted-foreground">
                Biaya transfer: {formatIdr(row.transferFeeIdr)}
              </p>
            )}
            {needsTwoStaff && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-accent)]/50 bg-[var(--color-accent-soft)] px-2 py-0.5 text-[10px] font-semibold">
                <ShieldCheck className="size-3" aria-hidden="true" />
                Perlu 2 Staf
              </span>
            )}
          </div>
        );
      },
    },
    {
      id: "mode",
      header: "Metode & Referensi",
      render: (row) => (
        <div className="space-y-0.5 text-xs whitespace-nowrap">
          <p className="font-medium text-foreground">
            {formatExecutionMode(row.executionMode)}
          </p>
          <p className="font-mono text-[11px] text-muted-foreground">
            {row.referenceNumber ?? row.gatewayTransactionId ?? "-"}
          </p>
        </div>
      ),
    },
    {
      id: "status",
      header: "Status & Waktu",
      render: (row) => {
        const badge = formatDisbursementStatus(row.status);
        return (
          <div className="space-y-0.5 whitespace-nowrap">
            <span
              className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${adminBadgeToneClass(badge.tone)}`}
            >
              {badge.label}
            </span>
            <p className="font-mono text-[10px] text-muted-foreground">
              {formatDateTimeId(row.processedAt ?? row.createdAt)}
            </p>
          </div>
        );
      },
    },
    {
      id: "actions",
      header: "Aksi Maker-Checker",
      align: "right",
      render: (row) => {
        if (!canDisbursePayout) {
          return (
            <span className="text-xs text-muted-foreground">Hanya baca</span>
          );
        }
        if (row.status === "completed" || row.status === "rejected") {
          return <span className="text-xs text-muted-foreground">Selesai</span>;
        }
        const isSelfRequester = row.requestedByUserId === currentUserId;
        const isSameApprover = row.approvedByUserId === currentUserId;
        const needsTwoStaff =
          row.requiresMakerChecker || row.amountIdr >= makerCheckerThreshold;

        if (isSelfRequester) {
          return (
            <span className="text-[11px] text-muted-foreground">
              Pengaju tidak dapat memproses sendiri
            </span>
          );
        }

        if (row.status === "processing") {
          return (
            <button
              type="button"
              onClick={() => {
                payoutRequestIdRef.current = crypto.randomUUID();
                setPayoutReason("");
                setPayoutError(null);
                setPayoutActionTarget({ row, action: "recover_failed" });
              }}
              className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-accent)]/50 bg-[var(--color-accent-soft)] px-3 text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>Pulihkan Status</span>
            </button>
          );
        }

        const canApproveStep = row.status === "pending";
        const canCompleteDirect =
          (row.status === "pending" && !needsTwoStaff) ||
          (row.status === "approved" && !isSameApprover);

        return (
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {canApproveStep && needsTwoStaff && (
              <button
                type="button"
                onClick={() => {
                  payoutRequestIdRef.current = crypto.randomUUID();
                  setPayoutReason("");
                  setPayoutError(null);
                  setPayoutActionTarget({ row, action: "approve" });
                }}
                className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-accent)]/50 bg-[var(--color-accent-soft)] px-3 text-xs font-semibold cursor-pointer"
              >
                <ShieldCheck className="size-3.5" aria-hidden="true" />
                <span>Setujui (1/2)</span>
              </button>
            )}

            {canCompleteDirect ? (
              <button
                type="button"
                onClick={() => {
                  payoutRequestIdRef.current = crypto.randomUUID();
                  setPayoutRefNumber("");
                  setPayoutTransferFee("0");
                  setPayoutReason("");
                  setPayoutError(null);
                  setPayoutActionTarget({ row, action: "complete" });
                }}
                className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-[var(--color-accent)] px-3 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer"
              >
                <Check className="size-3.5" aria-hidden="true" />
                <span>Selesaikan</span>
              </button>
            ) : row.status === "approved" && isSameApprover ? (
              <span className="text-[11px] text-muted-foreground">
                Menunggu staf ke-2
              </span>
            ) : null}

            <button
              type="button"
              onClick={() => {
                payoutRequestIdRef.current = crypto.randomUUID();
                setPayoutReason("");
                setPayoutError(null);
                setPayoutActionTarget({ row, action: "reject" });
              }}
              className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] px-3 text-xs font-semibold cursor-pointer"
            >
              <X className="size-3.5" aria-hidden="true" />
              <span>Tolak</span>
            </button>
          </div>
        );
      },
    },
  ];

  const pendingBankCount = recon?.pendingCounts.pendingBankAccounts ?? 0;
  const pendingWdCount =
    (recon?.pendingCounts.pendingDisbursements ?? 0) +
    (recon?.pendingCounts.processingDisbursements ?? 0);

  return (
    <div className="space-y-6">
      {/* Context Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground max-w-2xl leading-relaxed">
          Rekonsiliasi dana kustodian, kunci distribusi royalti Nakama Pool
          bulanan, rilis kliring escrow, verifikasi rekening bank, dan eksekusi
          pencairan mitra dengan kontrol 2 staf.
        </p>
        <button
          type="button"
          onClick={() => {
            void reconQuery.refetch();
            if (activeTab === "royalties") void royaltyQuery.refetch();
            if (activeTab === "wallets") void walletsQuery.refetch();
            if (activeTab === "banks") void banksQuery.refetch();
            if (activeTab === "disbursements")
              void disbursementsQuery.refetch();
          }}
          className="inline-flex min-h-11 items-center gap-1.5 self-start sm:self-auto rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 text-xs font-medium hover:bg-[var(--color-paper-3)] cursor-pointer"
        >
          <RefreshCw
            className={`size-3.5 ${reconQuery.isFetching ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <span>Muat Ulang</span>
        </button>
      </div>

      {/* Cash Reconciliation 5-Bucket Custody Card + Chart P1 */}
      {reconQuery.isLoading ? (
        <div className="h-44 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] animate-pulse motion-reduce:animate-none" />
      ) : reconQuery.isError || !recon ? (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] p-5 flex items-center justify-between gap-3 text-xs"
        >
          <span>Gagal memuat rekonsiliasi saldo kas kustodian.</span>
          <button
            type="button"
            onClick={() => void reconQuery.refetch()}
            className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 font-semibold cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      ) : (
        <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--color-rule)] pb-3">
            <div>
              <h3 className="font-serif text-base font-bold text-foreground">
                Rekonsiliasi Saldo Kustodian (5 Pos Kas)
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Total Kas PJP = Platform + Nakama Pool + Kliring Escrow + Siap
                Tarik + Tertahan Pencairan
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-muted-foreground">
                Total Dana Kustodian
              </p>
              <p className="font-serif text-2xl font-bold font-mono tabular-nums text-foreground">
                {formatIdr(recon.totalCustodyIdr)}
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {[
              {
                label: "Pendapatan Platform",
                val: recon.platformRevenueIdr,
                dot: "bg-[var(--color-ink)]",
              },
              {
                label: "Cadangan Nakama Pool",
                val: recon.nakamaPoolReserveIdr,
                dot: "bg-[var(--color-accent)]",
              },
              {
                label: "Kliring Escrow Mitra",
                val: recon.partnerPendingEscrowIdr,
                dot: "bg-[var(--color-water)]",
              },
              {
                label: "Siap Tarik Mitra",
                val: recon.partnerAvailableBalanceIdr,
                dot: "bg-[var(--color-green)]",
              },
              {
                label: "Tertahan Pencairan WD",
                val: recon.partnerHeldForPayoutIdr,
                dot: "bg-[var(--color-error)]",
              },
            ].map((bucket) => (
              <div
                key={bucket.label}
                className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-1"
              >
                <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                  <span className={`size-2 rounded-full ${bucket.dot}`} />
                  <span>{bucket.label}</span>
                </p>
                <p className="font-mono text-sm font-bold tabular-nums text-foreground">
                  {formatIdr(bucket.val)}
                </p>
              </div>
            ))}
          </div>

          {/* Chart P1: Custody Composition */}
          {custodyChartData.length > 0 && (
            <ChartContainer
              config={CUSTODY_CHART_CONFIG}
              className="h-14 w-full aspect-auto"
            >
              <BarChart
                data={custodyChartData}
                layout="vertical"
                margin={{ top: 0, right: 0, left: 0, bottom: 0 }}
              >
                <XAxis type="number" hide domain={[0, recon.totalCustodyIdr]} />
                <YAxis type="category" dataKey="label" hide />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      formatter={(val, name) => (
                        <span className="font-mono font-semibold">
                          {CUSTODY_CHART_CONFIG[
                            name as keyof typeof CUSTODY_CHART_CONFIG
                          ]?.label ?? String(name)}
                          : {formatIdr(Number(val))}
                        </span>
                      )}
                    />
                  }
                />
                <Bar
                  dataKey="platform"
                  stackId="c"
                  fill="var(--color-platform)"
                />
                <Bar
                  dataKey="nakamaPool"
                  stackId="c"
                  fill="var(--color-nakamaPool)"
                />
                <Bar
                  dataKey="pendingEscrow"
                  stackId="c"
                  fill="var(--color-pendingEscrow)"
                />
                <Bar
                  dataKey="available"
                  stackId="c"
                  fill="var(--color-available)"
                />
                <Bar dataKey="held" stackId="c" fill="var(--color-held)" />
              </BarChart>
            </ChartContainer>
          )}
        </section>
      )}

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

      {/* MWG 3px Underline Sub-tabs */}
      <div
        role="tablist"
        aria-label="Bagian escrow, royalti, dan pencairan"
        className="flex gap-1 border-b border-[var(--color-rule)] overflow-x-auto"
      >
        {(
          [
            {
              id: "royalties",
              label: "Royalti Nakama Pool",
              icon: Lock,
              badge: 0,
            },
            {
              id: "wallets",
              label: "Buku Besar Escrow",
              icon: Wallet,
              badge: recon?.escrowMaturity.maturedNowCount ?? 0,
            },
            {
              id: "banks",
              label: "Rekening Bank Mitra",
              icon: Building2,
              badge: pendingBankCount,
            },
            {
              id: "disbursements",
              label: "Antrean Pencairan WD",
              icon: ArrowDownToLine,
              badge: pendingWdCount,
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
              id={`payouts-tab-${tab.id}`}
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => {
                setSearchInput("");
                onSearchChange?.({
                  subtab: tab.id,
                  q: undefined,
                  offset: 0,
                });
              }}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`inline-flex min-h-11 items-center gap-2 border-b-[3px] px-4 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring ${
                isSelected
                  ? "border-[var(--color-accent)] text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="size-4" aria-hidden="true" />
              <span>{tab.label}</span>
              {tab.badge > 0 && (
                <span className="rounded-full bg-[var(--color-accent)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--color-accent-ink)] tabular-nums">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* SUB-TAB 1: ROYALTI NAKAMA POOL */}
      {activeTab === "royalties" && (
        <section
          role="tabpanel"
          aria-labelledby="payouts-tab-royalties"
          className="space-y-5"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-1">
              <label
                htmlFor="royalty-period-month"
                className="block text-xs font-semibold"
              >
                Periode Bulan (WIB)
              </label>
              <input
                id="royalty-period-month"
                type="month"
                value={periodMonth}
                onChange={(e) => {
                  const val = e.target.value;
                  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(val)) {
                    onSearchChange?.({ periodMonth: val });
                  }
                }}
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-mono"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={exportingCsv}
                onClick={() => void handleExportRoyaltiesCsv()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 text-xs font-semibold hover:bg-[var(--color-paper-3)] cursor-pointer disabled:opacity-50"
              >
                <Download className="size-3.5" aria-hidden="true" />
                <span>Unduh Slip CSV</span>
              </button>

              {canSettleRoyalty && (
                <button
                  type="button"
                  disabled={!royaltyQuery.data?.canLock}
                  onClick={() => {
                    lockRequestIdRef.current = crypto.randomUUID();
                    setLockReason("");
                    setLockError(null);
                    setLockModalOpen(true);
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--color-accent)] px-4 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer disabled:cursor-not-allowed disabled:bg-[var(--color-paper-3)] disabled:text-muted-foreground disabled:border disabled:border-[var(--color-rule)]"
                >
                  <Lock className="size-4" aria-hidden="true" />
                  <span>
                    {royaltyQuery.data?.isLocked
                      ? "Periode Sudah Terkunci"
                      : "Kunci & Kreditkan Royalti"}
                  </span>
                </button>
              )}
            </div>
          </div>

          {royaltyQuery.data?.lockBlockedReason &&
            !royaltyQuery.data.isLocked && (
              <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3 text-xs text-muted-foreground">
                {royaltyQuery.data.lockBlockedReason}
              </div>
            )}

          {royaltyQuery.data && (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-1">
                  <p className="text-xs text-muted-foreground">
                    Neto Langganan Nakama
                  </p>
                  <p className="font-serif text-lg font-bold font-mono tabular-nums">
                    {formatIdr(royaltyQuery.data.netNakamaRevenueIdr)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)]/50 p-4 space-y-1">
                  <p className="text-xs font-semibold">
                    Creator Pool (
                    {(
                      (10_000 - royaltyQuery.data.nakamaPlatformFeeBps) /
                      100
                    ).toFixed(0)}
                    %)
                  </p>
                  <p className="font-serif text-lg font-bold font-mono tabular-nums">
                    {formatIdr(royaltyQuery.data.creatorPoolIdr)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-1">
                  <p className="text-xs text-muted-foreground">
                    Total Menit Baca Valid
                  </p>
                  <p className="font-serif text-lg font-bold font-mono tabular-nums">
                    {royaltyQuery.data.validMinutesPlatform.toLocaleString(
                      "id-ID",
                    )}{" "}
                    mnt
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-1">
                  <p className="text-xs text-muted-foreground">
                    Menit Buku Tanpa Pemilik
                  </p>
                  <p className="font-serif text-lg font-bold font-mono tabular-nums">
                    {royaltyQuery.data.orphanMinutesExcluded.toLocaleString(
                      "id-ID",
                    )}{" "}
                    mnt
                  </p>
                </div>
              </div>

              {/* Chart P2: Top 10 Royalty Recipients */}
              {topRoyaltyChartData.length > 0 && (
                <details
                  open
                  className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5"
                >
                  <summary className="cursor-pointer text-xs font-semibold text-foreground select-none">
                    10 Penerima Royalti Terbesar ({periodMonth})
                  </summary>
                  <div className="mt-4">
                    <ChartContainer
                      config={ROYALTY_CHART_CONFIG}
                      className="h-64 w-full aspect-auto"
                    >
                      <BarChart
                        data={topRoyaltyChartData}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                      >
                        <CartesianGrid
                          horizontal={false}
                          strokeDasharray="3 3"
                        />
                        <XAxis
                          type="number"
                          tickFormatter={(v) => formatCompactIdr(Number(v))}
                          tick={{ fontSize: 10 }}
                        />
                        <YAxis
                          type="category"
                          dataKey="recipientLabel"
                          width={140}
                          tick={{ fontSize: 11 }}
                        />
                        <ChartTooltip
                          content={
                            <ChartTooltipContent
                              formatter={(val) => (
                                <span className="font-mono font-semibold">
                                  {formatIdr(Number(val))}
                                </span>
                              )}
                            />
                          }
                        />
                        <Bar
                          dataKey="nakamaShareIdr"
                          fill="var(--color-nakamaShareIdr)"
                          radius={[0, 4, 4, 0]}
                        />
                      </BarChart>
                    </ChartContainer>
                  </div>
                </details>
              )}
            </>
          )}

          <AdminDataTable
            caption={`Pratinjau distribusi royalti Nakama Pool periode ${periodMonth}`}
            columns={royaltyColumns}
            rows={royaltyQuery.data?.allocations ?? []}
            getRowKey={(row) => row.recipientKey}
            isLoading={royaltyQuery.isLoading}
            isError={royaltyQuery.isError}
            onRetry={() => void royaltyQuery.refetch()}
            emptyTitle="Belum ada alokasi royalti pada periode ini"
            emptyDescription="Belum terdapat sesi baca valid atau pendapatan Nakama pada bulan yang dipilih."
          />
        </section>
      )}

      {/* SUB-TAB 2: BUKU BESAR ESCROW */}
      {activeTab === "wallets" && (
        <section
          role="tabpanel"
          aria-labelledby="payouts-tab-wallets"
          className="space-y-5"
        >
          {/* Chart P3: Escrow Maturity + Release Action */}
          {recon && (
            <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="font-serif text-sm font-bold text-foreground flex items-center gap-1.5">
                    <Clock
                      className="size-4 text-[var(--color-accent)]"
                      aria-hidden="true"
                    />
                    <span>Profil Jatuh Tempo Escrow</span>
                  </h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Siap rilis sekarang:{" "}
                    <strong className="font-mono text-foreground">
                      {recon.escrowMaturity.maturedNowCount} entri (
                      {formatIdr(recon.escrowMaturity.maturedNowIdr)})
                    </strong>
                  </p>
                </div>

                {canSettleRoyalty && (
                  <button
                    type="button"
                    disabled={recon.escrowMaturity.maturedNowCount === 0}
                    onClick={() => {
                      setEscrowReason("");
                      setEscrowError(null);
                      setEscrowModalOpen(true);
                    }}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--color-accent)] px-4 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer disabled:cursor-not-allowed disabled:bg-[var(--color-paper-3)] disabled:text-muted-foreground disabled:border disabled:border-[var(--color-rule)]"
                  >
                    <Unlock className="size-4" aria-hidden="true" />
                    <span>Rilis Escrow Matang</span>
                  </button>
                )}
              </div>

              <ChartContainer
                config={MATURITY_CHART_CONFIG}
                className="h-36 w-full aspect-auto"
              >
                <BarChart
                  data={maturityChartData}
                  layout="vertical"
                  margin={{ top: 2, right: 16, left: 8, bottom: 2 }}
                >
                  <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                  <XAxis
                    type="number"
                    tickFormatter={(v) => formatCompactIdr(Number(v))}
                    tick={{ fontSize: 10 }}
                  />
                  <YAxis
                    type="category"
                    dataKey="bucket"
                    width={136}
                    tick={{ fontSize: 11 }}
                  />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        formatter={(val) => (
                          <span className="font-mono font-semibold">
                            {formatIdr(Number(val))}
                          </span>
                        )}
                      />
                    }
                  />
                  <Bar dataKey="amountIdr" radius={[0, 4, 4, 0]}>
                    {maturityChartData.map((m) => (
                      <Cell key={m.bucket} fill={m.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ChartContainer>
            </div>
          )}

          {/* Wallet Filter Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-56">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Cari nama pemilik dompet"
                value={searchInput}
                onChange={(e) => handleSearchInput(e.target.value)}
                placeholder="Cari nama penerbit, penulis, atau komunitas..."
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
              aria-label="Filter tipe pemilik dompet"
              value={search.ownerType ?? "all"}
              onChange={(e) =>
                onSearchChange?.({
                  ownerType: e.target
                    .value as AdminPayoutsSearchState["ownerType"],
                  offset: 0,
                })
              }
              className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs"
            >
              <option value="all">Semua Tipe Dompet</option>
              <option value="platform">Platform AnzaBook</option>
              <option value="nakama_pool">Cadangan Nakama Pool</option>
              <option value="publisher">Penerbit</option>
              <option value="author">Penulis</option>
              <option value="community_calendar">Komunitas</option>
            </select>
          </div>

          <AdminDataTable
            caption="Daftar dompet escrow dan saldo mitra"
            columns={walletColumns}
            rows={walletsQuery.data?.data ?? []}
            getRowKey={(row) => row.id}
            isLoading={walletsQuery.isLoading}
            isError={walletsQuery.isError}
            onRetry={() => void walletsQuery.refetch()}
            onRowClick={(row) => {
              setWalletEntriesOffset(0);
              setInspectedWallet(row);
            }}
            emptyTitle="Belum ada dompet tercatat"
            emptyDescription="Dompet otomatis dibuat saat mitra menerima penjualan, royalti, atau komisi."
            pagination={
              walletsQuery.data
                ? {
                    total: walletsQuery.data.meta.total,
                    limit: walletsQuery.data.meta.limit,
                    offset: walletsQuery.data.meta.offset,
                    onOffsetChange: (nextOffset) =>
                      onSearchChange?.({ offset: nextOffset }),
                  }
                : undefined
            }
          />
        </section>
      )}

      {/* SUB-TAB 3: REKENING BANK MITRA */}
      {activeTab === "banks" && (
        <section
          role="tabpanel"
          aria-labelledby="payouts-tab-banks"
          className="space-y-5"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-56">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Cari rekening bank mitra"
                value={searchInput}
                onChange={(e) => handleSearchInput(e.target.value)}
                placeholder="Cari nama bank, pemilik rekening, atau 4 digit terakhir..."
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
              aria-label="Filter status verifikasi rekening"
              value={search.bankStatus ?? "all"}
              onChange={(e) =>
                onSearchChange?.({
                  bankStatus: e.target
                    .value as AdminPayoutsSearchState["bankStatus"],
                  offset: 0,
                })
              }
              className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs"
            >
              <option value="all">Semua Status</option>
              <option value="pending">Menunggu Verifikasi</option>
              <option value="verified">Terverifikasi</option>
              <option value="rejected">Ditolak</option>
            </select>
          </div>

          <AdminDataTable
            caption="Daftar rekening bank tujuan pencairan mitra"
            columns={bankColumns}
            rows={banksQuery.data?.data ?? []}
            getRowKey={(row) => row.id}
            isLoading={banksQuery.isLoading}
            isError={banksQuery.isError}
            onRetry={() => void banksQuery.refetch()}
            emptyTitle="Belum ada rekening bank terdaftar"
            emptyDescription="Mitra dapat mendaftarkan rekening pencairan melalui panel Keuangan di Studio masing-masing."
            pagination={
              banksQuery.data
                ? {
                    total: banksQuery.data.meta.total,
                    limit: banksQuery.data.meta.limit,
                    offset: banksQuery.data.meta.offset,
                    onOffsetChange: (nextOffset) =>
                      onSearchChange?.({ offset: nextOffset }),
                  }
                : undefined
            }
          />
        </section>
      )}

      {/* SUB-TAB 4: ANTREAN PENCAIRAN WD */}
      {activeTab === "disbursements" && (
        <section
          role="tabpanel"
          aria-labelledby="payouts-tab-disbursements"
          className="space-y-5"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-56">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Cari pengajuan pencairan"
                value={searchInput}
                onChange={(e) => handleSearchInput(e.target.value)}
                placeholder="Cari nama mitra, rekening, atau nomor referensi..."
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
              aria-label="Filter status pencairan"
              value={search.disbursementStatus ?? "all"}
              onChange={(e) =>
                onSearchChange?.({
                  disbursementStatus: e.target
                    .value as AdminPayoutsSearchState["disbursementStatus"],
                  offset: 0,
                })
              }
              className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs"
            >
              <option value="all">Semua Status</option>
              <option value="pending">Menunggu Review</option>
              <option value="approved">Disetujui (1/2)</option>
              <option value="processing">Diproses Gateway</option>
              <option value="completed">Selesai</option>
              <option value="rejected">Ditolak</option>
            </select>

            <button
              type="button"
              disabled={exportingCsv}
              onClick={() => void handleExportDisbursementsCsv()}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 text-xs font-semibold hover:bg-[var(--color-paper-3)] cursor-pointer disabled:opacity-50"
            >
              <Download className="size-3.5" aria-hidden="true" />
              <span>Unduh Slip CSV</span>
            </button>
          </div>

          <AdminDataTable
            caption="Antrean pencairan dana mitra"
            columns={disbursementColumns}
            rows={disbursementsQuery.data?.data ?? []}
            getRowKey={(row) => row.id}
            isLoading={disbursementsQuery.isLoading}
            isError={disbursementsQuery.isError}
            onRetry={() => void disbursementsQuery.refetch()}
            emptyTitle="Belum ada antrean pencairan"
            emptyDescription="Pengajuan pencairan dari Penerbit, Penulis, dan Komunitas akan muncul di sini."
            pagination={
              disbursementsQuery.data
                ? {
                    total: disbursementsQuery.data.meta.total,
                    limit: disbursementsQuery.data.meta.limit,
                    offset: disbursementsQuery.data.meta.offset,
                    onOffsetChange: (nextOffset) =>
                      onSearchChange?.({ offset: nextOffset }),
                  }
                : undefined
            }
          />
        </section>
      )}

      {/* Slide-Over Wallet Ledger Drawer */}
      <dialog
        ref={walletDrawerRef}
        aria-labelledby={walletDrawerTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setInspectedWallet(null);
        }}
        className="ml-auto mr-0 my-0 h-dvh max-h-dvh w-[min(94vw,38rem)] rounded-none sm:rounded-l-2xl border-l border-[var(--color-rule)] bg-[var(--color-paper)] p-0 text-foreground shadow-2xl backdrop:bg-black/50"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-[var(--color-rule)] px-5 py-4">
            <div className="min-w-0">
              <h3
                id={walletDrawerTitleId}
                className="font-serif text-lg font-bold truncate"
              >
                Mutasi Dompet · {inspectedWallet?.ownerLabel ?? "-"}
              </h3>
              <p className="text-xs text-muted-foreground">
                {inspectedWallet
                  ? formatWalletOwnerType(inspectedWallet.ownerType)
                  : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setInspectedWallet(null)}
              aria-label="Tutup drawer mutasi dompet"
              className="inline-flex min-h-11 min-w-11 -mr-2 -mt-1 items-center justify-center rounded-lg hover:bg-[var(--color-paper-3)] cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
            {inspectedWallet && (
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3">
                  <p className="text-[11px] text-muted-foreground">Kliring</p>
                  <p className="font-mono font-bold tabular-nums">
                    {formatIdr(inspectedWallet.pendingEscrowIdr)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-green)]/40 bg-[var(--color-green-soft)] p-3">
                  <p className="text-[11px]">Siap Tarik</p>
                  <p className="font-mono font-bold tabular-nums">
                    {formatIdr(inspectedWallet.availableBalanceIdr)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3">
                  <p className="text-[11px] text-muted-foreground">
                    Tertahan WD
                  </p>
                  <p className="font-mono font-bold tabular-nums">
                    {formatIdr(inspectedWallet.heldForPayoutIdr)}
                  </p>
                </div>
              </div>
            )}

            {walletEntriesQuery.isLoading ? (
              <div className="h-32 rounded-xl bg-[var(--color-paper-2)] animate-pulse motion-reduce:animate-none" />
            ) : walletEntriesQuery.isError ? (
              <div
                role="alert"
                className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] p-4 text-center space-y-2"
              >
                <AlertCircle
                  className="mx-auto size-5 text-[var(--color-error)]"
                  aria-hidden="true"
                />
                <p>Gagal memuat riwayat mutasi dompet.</p>
                <button
                  type="button"
                  onClick={() => void walletEntriesQuery.refetch()}
                  className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 font-semibold cursor-pointer"
                >
                  Coba Lagi
                </button>
              </div>
            ) : (walletEntriesQuery.data?.data ?? []).length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--color-rule)] p-6 text-center text-muted-foreground">
                Belum ada entri buku besar pada dompet ini.
              </p>
            ) : (
              <>
                <ul className="divide-y divide-[var(--color-rule)] rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
                  {(walletEntriesQuery.data?.data ?? []).map((entry) => (
                    <li key={entry.id} className="p-3.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">
                          {formatWalletEntryType(entry.entryType)}
                        </span>
                        <span
                          className={`font-mono font-bold tabular-nums ${
                            entry.amountIdr >= 0
                              ? "text-[var(--color-green)]"
                              : "text-[var(--color-error)]"
                          }`}
                        >
                          {entry.amountIdr >= 0 ? "+" : ""}
                          {formatIdr(entry.amountIdr)}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Pos: {formatWalletBucket(entry.bucket)} · Ref:{" "}
                        <span className="font-mono">
                          {entry.referenceId.slice(0, 14)}
                        </span>
                      </p>
                      {entry.note && (
                        <p className="text-[11px] text-muted-foreground">
                          {entry.note}
                        </p>
                      )}
                      <p className="font-mono text-[10px] text-muted-foreground">
                        {formatDateTimeId(entry.createdAt)}
                        {entry.releaseEligibleAt && !entry.releasedAt
                          ? ` · Kliring: ${formatDateTimeId(entry.releaseEligibleAt)}`
                          : entry.releasedAt
                            ? ` · Dirilis: ${formatDateTimeId(entry.releasedAt)}`
                            : ""}
                      </p>
                    </li>
                  ))}
                </ul>

                {walletEntriesQuery.data &&
                  walletEntriesQuery.data.meta.total > 25 && (
                    <div className="flex items-center justify-between gap-2 pt-2">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        Total {walletEntriesQuery.data.meta.total} mutasi
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={walletEntriesOffset === 0}
                          onClick={() =>
                            setWalletEntriesOffset((o) => Math.max(0, o - 25))
                          }
                          className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-rule)] px-3 text-xs font-medium cursor-pointer disabled:opacity-50"
                        >
                          Sebelumnya
                        </button>
                        <button
                          type="button"
                          disabled={!walletEntriesQuery.data.meta.hasMore}
                          onClick={() => setWalletEntriesOffset((o) => o + 25)}
                          className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-rule)] px-3 text-xs font-medium cursor-pointer disabled:opacity-50"
                        >
                          Berikutnya
                        </button>
                      </div>
                    </div>
                  )}
              </>
            )}
          </div>
        </div>
      </dialog>

      {/* Dialog: Lock Monthly Royalty */}
      <dialog
        ref={lockDialogRef}
        aria-labelledby={lockTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setLockModalOpen(false);
        }}
        className="m-auto w-[min(92vw,30rem)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        <form onSubmit={handleConfirmLockRoyalty} className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 id={lockTitleId} className="font-serif text-lg font-bold">
                Kunci &amp; Kreditkan Royalti {periodMonth}
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Total{" "}
                <strong className="font-mono text-foreground">
                  {formatIdr(royaltyQuery.data?.creatorPoolIdr ?? 0)}
                </strong>{" "}
                akan didebit dari Cadangan Nakama Pool dan dikreditkan ke{" "}
                {royaltyQuery.data?.allocations.length ?? 0} dompet mitra.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLockModalOpen(false)}
              aria-label="Tutup dialog kunci royalti"
              className="inline-flex min-h-11 min-w-11 -mr-2 -mt-2 items-center justify-center rounded-lg hover:bg-[var(--color-paper-3)] cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          {lockError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] p-3 text-xs"
            >
              {lockError}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="royalty-lock-reason"
              className="block text-xs font-semibold"
            >
              Alasan Audit Penguncian (Wajib)
            </label>
            <textarea
              id="royalty-lock-reason"
              rows={3}
              required
              value={lockReason}
              onChange={(e) => setLockReason(e.target.value)}
              placeholder={`Contoh: Penutupan buku dan distribusi royalti Nakama periode ${periodMonth}`}
              className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3 text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => setLockModalOpen(false)}
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={lockRoyaltyMutation.isPending}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--color-accent)] px-4 text-xs font-semibold text-[var(--color-accent-ink)] cursor-pointer disabled:opacity-50"
            >
              <Lock className="size-4" aria-hidden="true" />
              <span>
                {lockRoyaltyMutation.isPending
                  ? "Mengunci..."
                  : "Kunci & Kreditkan"}
              </span>
            </button>
          </div>
        </form>
      </dialog>

      {/* Dialog: Release Matured Escrow */}
      <dialog
        ref={escrowDialogRef}
        aria-labelledby={escrowTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setEscrowModalOpen(false);
        }}
        className="m-auto w-[min(92vw,28rem)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        <form onSubmit={handleConfirmEscrowRelease} className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 id={escrowTitleId} className="font-serif text-lg font-bold">
                Rilis Kliring Escrow Matang
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                {recon?.escrowMaturity.maturedNowCount ?? 0} entri dengan total{" "}
                <strong className="font-mono text-foreground">
                  {formatIdr(recon?.escrowMaturity.maturedNowIdr ?? 0)}
                </strong>{" "}
                akan dipindahkan dari Kliring ke Saldo Siap Tarik mitra.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEscrowModalOpen(false)}
              aria-label="Tutup dialog escrow"
              className="inline-flex min-h-11 min-w-11 -mr-2 -mt-2 items-center justify-center rounded-lg hover:bg-[var(--color-paper-3)] cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          {escrowError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] p-3 text-xs"
            >
              {escrowError}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="escrow-release-reason"
              className="block text-xs font-semibold"
            >
              Catatan Audit (Opsional)
            </label>
            <input
              id="escrow-release-reason"
              value={escrowReason}
              onChange={(e) => setEscrowReason(e.target.value)}
              placeholder="Contoh: Kliring manual harian sebelum jadwal pencairan"
              className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => setEscrowModalOpen(false)}
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={releaseEscrowMutation.isPending}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--color-accent)] px-4 text-xs font-semibold text-[var(--color-accent-ink)] cursor-pointer disabled:opacity-50"
            >
              <Unlock className="size-4" aria-hidden="true" />
              <span>
                {releaseEscrowMutation.isPending
                  ? "Memproses..."
                  : "Rilis Sekarang"}
              </span>
            </button>
          </div>
        </form>
      </dialog>

      {/* Dialog: Verify / Reject Bank Account */}
      <dialog
        ref={bankDialogRef}
        aria-labelledby={bankTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setBankActionTarget(null);
        }}
        className="m-auto w-[min(92vw,30rem)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        <form onSubmit={handleConfirmBankAction} className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 id={bankTitleId} className="font-serif text-lg font-bold">
                {bankActionTarget?.status === "verified"
                  ? "Verifikasi Rekening Bank Mitra"
                  : "Tolak Rekening Bank Mitra"}
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                {bankActionTarget?.bank.bankName} ••••
                {bankActionTarget?.bank.accountNumberLast4} a.n.{" "}
                {bankActionTarget?.bank.accountHolderName}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setBankActionTarget(null)}
              aria-label="Tutup dialog verifikasi bank"
              className="inline-flex min-h-11 min-w-11 -mr-2 -mt-2 items-center justify-center rounded-lg hover:bg-[var(--color-paper-3)] cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          {bankError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] p-3 text-xs"
            >
              {bankError}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="bank-action-reason"
              className="block text-xs font-semibold"
            >
              {bankActionTarget?.status === "verified"
                ? "Catatan Verifikasi Audit (Wajib)"
                : "Alasan Penolakan (Wajib, tampil ke mitra)"}
            </label>
            <textarea
              id="bank-action-reason"
              rows={3}
              required
              value={bankReason}
              onChange={(e) => setBankReason(e.target.value)}
              placeholder={
                bankActionTarget?.status === "verified"
                  ? "Contoh: Nama pemilik rekening cocok dengan dokumen legal penerbit"
                  : "Contoh: Nama pemilik rekening tidak sesuai dengan identitas badan usaha"
              }
              className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3 text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => setBankActionTarget(null)}
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={verifyBankMutation.isPending}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                bankActionTarget?.status === "rejected"
                  ? "bg-[var(--color-error)] text-white"
                  : "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
              }`}
            >
              <span>
                {verifyBankMutation.isPending
                  ? "Menyimpan..."
                  : bankActionTarget?.status === "verified"
                    ? "Konfirmasi Verifikasi"
                    : "Tolak Rekening"}
              </span>
            </button>
          </div>
        </form>
      </dialog>

      {/* Dialog: Process Payout Disbursement */}
      <dialog
        ref={payoutDialogRef}
        aria-labelledby={payoutTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setPayoutActionTarget(null);
        }}
        className="m-auto w-[min(92vw,32rem)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        <form onSubmit={handleConfirmPayoutAction} className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 id={payoutTitleId} className="font-serif text-lg font-bold">
                {payoutActionTarget?.action === "approve"
                  ? "Persetujuan Tahap 1/2 Pencairan"
                  : payoutActionTarget?.action === "complete"
                    ? "Selesaikan Pencairan Dana Mitra"
                    : payoutActionTarget?.action === "recover_failed"
                      ? "Pulihkan Status Pencairan Tertunda"
                      : "Tolak & Kembalikan Dana Pencairan"}
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                {payoutActionTarget?.row.walletOwnerLabel} ·{" "}
                <strong className="font-mono text-foreground">
                  {formatIdr(payoutActionTarget?.row.amountIdr ?? 0)}
                </strong>{" "}
                ke {payoutActionTarget?.row.bankName} ••••
                {payoutActionTarget?.row.accountNumberLast4}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPayoutActionTarget(null)}
              aria-label="Tutup dialog pencairan"
              className="inline-flex min-h-11 min-w-11 -mr-2 -mt-2 items-center justify-center rounded-lg hover:bg-[var(--color-paper-3)] cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          {payoutError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] p-3 text-xs"
            >
              {payoutError}
            </div>
          )}

          {payoutActionTarget?.action === "complete" && (
            <div className="space-y-3">
              <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 py-2.5 text-xs text-muted-foreground">
                Metode eksekusi:{" "}
                <strong className="text-foreground">
                  {formatExecutionMode(payoutActionTarget.row.executionMode)}
                </strong>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="payout-ref-number"
                  className="block text-xs font-semibold"
                >
                  Nomor Referensi Mutasi Bank (
                  {payoutActionTarget.row.executionMode === "manual_ref"
                    ? "Wajib, Unik"
                    : "Opsional"}
                  )
                </label>
                <input
                  id="payout-ref-number"
                  required={
                    payoutActionTarget.row.executionMode === "manual_ref"
                  }
                  value={payoutRefNumber}
                  onChange={(e) => setPayoutRefNumber(e.target.value)}
                  placeholder="Contoh: BCA-20261212-00184"
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="payout-transfer-fee"
                  className="block text-xs font-semibold"
                >
                  Biaya Transfer Bank (IDR, Opsional)
                </label>
                <input
                  id="payout-transfer-fee"
                  type="number"
                  min={0}
                  max={100000}
                  value={payoutTransferFee}
                  onChange={(e) => setPayoutTransferFee(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-mono"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="payout-action-reason"
              className="block text-xs font-semibold"
            >
              Alasan Audit (Wajib)
            </label>
            <textarea
              id="payout-action-reason"
              rows={3}
              required
              value={payoutReason}
              onChange={(e) => setPayoutReason(e.target.value)}
              placeholder="Tuliskan catatan pemeriksaan dan bukti tindakan..."
              className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3 text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => setPayoutActionTarget(null)}
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={processPayoutMutation.isPending}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                payoutActionTarget?.action === "reject"
                  ? "bg-[var(--color-error)] text-white"
                  : "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
              }`}
            >
              <span>
                {processPayoutMutation.isPending
                  ? "Memproses..."
                  : payoutActionTarget?.action === "approve"
                    ? "Setujui Tahap 1/2"
                    : payoutActionTarget?.action === "complete"
                      ? "Selesaikan Pencairan"
                      : payoutActionTarget?.action === "recover_failed"
                        ? "Pulihkan ke Disetujui"
                        : "Tolak & Kembalikan Saldo"}
              </span>
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
