import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  BookOpen,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  Gift,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
} from "recharts";
import { roleHasPermission } from "@starter/shared/permissions";
import type {
  AdminBookPurchaseRowDto,
  AdminMembershipOrderRowDto,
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
  formatCompactIdr,
  formatDateTimeId,
  formatIdr,
  formatPlanId,
  formatShortDateId,
  formatTransactionStatus,
  formatWalletBucket,
  formatWalletEntryType,
  formatWalletOwnerType,
  triggerFileDownload,
} from "../admin-finance-formatters";
import { exportAdminTransactionsCsv } from "../api";
import {
  useAdminBookPurchases,
  useAdminMembershipOrders,
  useAdminTransactionDetail,
  useAdminTransactionsSummary,
  useReconcileAdminTransaction,
  useRefundAdminBookPurchase,
  useRefundAdminMembershipOrder,
} from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";

export type AdminTransactionsSearchState = {
  subtab?: "memberships" | "books";
  q?: string;
  status?:
    "all" | "pending" | "paid" | "failed" | "expired" | "canceled" | "refunded";
  type?: "all" | "self" | "gift";
  range?: "14d" | "30d" | "90d" | "all";
  from?: string;
  to?: string;
  sortBy?: "created_at" | "paid_at" | "amount";
  sortDir?: "asc" | "desc";
  offset?: number;
};

const PAGE_LIMIT = 20;

const TREND_CHART_CONFIG = {
  nakamaNetIdr: {
    label: "Neto Nakama",
    color: "var(--color-accent)",
  },
  bookNetIdr: {
    label: "Neto Buku Satuan",
    color: "var(--color-green)",
  },
  taxIdr: {
    label: "PPN Terkumpul",
    color: "var(--color-water)",
  },
  issueCount: {
    label: "Gagal / Pending",
    color: "var(--color-error)",
  },
} satisfies ChartConfig;

const STATUS_CHART_CONFIG = {
  count: {
    label: "Jumlah Order",
    color: "var(--color-accent)",
  },
} satisfies ChartConfig;

export function AdminTransactionsView({
  currentUserRole,
  search = {},
  onSearchChange,
}: {
  currentUserRole?: string | null;
  search?: AdminTransactionsSearchState;
  onSearchChange?: (patch: Partial<AdminTransactionsSearchState>) => void;
}) {
  const activeTab = search.subtab ?? "memberships";
  const range = search.range ?? "30d";
  const sortBy = search.sortBy ?? "created_at";
  const sortDir = search.sortDir ?? "desc";

  const canReadSummary = roleHasPermission(currentUserRole, {
    finance: ["read-summary"],
  });
  const canReconcile = roleHasPermission(currentUserRole, {
    finance: ["reconcile"],
  });
  const canRefund = roleHasPermission(currentUserRole, {
    finance: ["manage"],
  });
  const canReadUsers = roleHasPermission(currentUserRole, {
    users: ["read"],
  });

  const [searchInput, setSearchInput] = useState(search.q ?? "");
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Slide-over inspector state
  const [inspected, setInspected] = useState<{
    kind: "membership" | "book";
    orderId: string;
  } | null>(null);
  const inspectorDialogRef = useRef<HTMLDialogElement>(null);
  const inspectorTitleId = useId();

  // Refund confirmation dialog state
  const [refundTarget, setRefundTarget] = useState<{
    kind: "membership" | "book";
    id: string;
    label: string;
    amountIdr: number;
  } | null>(null);
  const [refundReason, setRefundReason] = useState("");
  const [refundError, setRefundError] = useState<string | null>(null);
  const refundRequestIdRef = useRef<string | null>(null);
  const refundDialogRef = useRef<HTMLDialogElement>(null);
  const refundTitleId = useId();

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const summaryQuery = useAdminTransactionsSummary(
    {
      range,
      from: search.from || undefined,
      to: search.to || undefined,
    },
    canReadSummary,
  );

  const listParams = useMemo(
    () => ({
      search: search.q || undefined,
      status:
        search.status && search.status !== "all" ? search.status : undefined,
      type:
        activeTab === "memberships" && search.type && search.type !== "all"
          ? search.type
          : undefined,
      from: search.from || undefined,
      to: search.to || undefined,
      sortBy,
      sortDir,
      limit: PAGE_LIMIT,
      offset: search.offset ?? 0,
    }),
    [
      activeTab,
      search.from,
      search.offset,
      search.q,
      search.status,
      search.to,
      search.type,
      sortBy,
      sortDir,
    ],
  );

  const membershipsQuery = useAdminMembershipOrders(
    listParams,
    activeTab === "memberships",
  );
  const booksQuery = useAdminBookPurchases(listParams, activeTab === "books");
  const detailQuery = useAdminTransactionDetail(
    inspected?.kind ?? "membership",
    inspected?.orderId ?? "",
    Boolean(inspected),
  );

  const reconcileMutation = useReconcileAdminTransaction();
  const refundMembershipMutation = useRefundAdminMembershipOrder();
  const refundBookMutation = useRefundAdminBookPurchase();

  useEffect(() => {
    const dialog = inspectorDialogRef.current;
    if (!dialog) return;
    if (inspected && !dialog.open) dialog.showModal();
    else if (!inspected && dialog.open) dialog.close();
  }, [inspected]);

  useEffect(() => {
    const dialog = refundDialogRef.current;
    if (!dialog) return;
    if (refundTarget && !dialog.open) dialog.showModal();
    else if (!refundTarget && dialog.open) dialog.close();
  }, [refundTarget]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const handleSearchInput = (nextVal: string) => {
    setSearchInput(nextVal);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      onSearchChange?.({ q: nextVal.trim() || undefined, offset: 0 });
    }, 300);
  };

  const handleSortChange = (colId: string) => {
    const nextSortBy: "created_at" | "paid_at" | "amount" =
      colId === "amount"
        ? "amount"
        : colId === "paid_at"
          ? "paid_at"
          : "created_at";
    const nextDir: "asc" | "desc" =
      sortBy === nextSortBy && sortDir === "desc" ? "asc" : "desc";
    onSearchChange?.({ sortBy: nextSortBy, sortDir: nextDir, offset: 0 });
  };

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    const order: Array<"memberships" | "books"> = ["memberships", "books"];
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

  const handleReconcile = async (
    kind: "membership" | "book",
    orderId: string,
  ) => {
    setFeedback(null);
    try {
      const res = await reconcileMutation.mutateAsync({ kind, orderId });
      setFeedback({
        type: "success",
        text: res.reconciled
          ? `Status order ${orderId.slice(0, 8)} diperbarui: ${formatTransactionStatus(res.previousStatus).label} → ${formatTransactionStatus(res.currentStatus).label}.`
          : `Status order ${orderId.slice(0, 8)} di gateway masih sama (${formatTransactionStatus(res.currentStatus).label}).`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof ApiError
            ? err.message
            : "Gagal memeriksa status ke gateway pembayaran.",
      });
    }
  };

  const openRefundModal = (target: {
    kind: "membership" | "book";
    id: string;
    label: string;
    amountIdr: number;
  }) => {
    refundRequestIdRef.current = crypto.randomUUID();
    setRefundReason("");
    setRefundError(null);
    setRefundTarget(target);
  };

  const handleConfirmRefund = async (e: FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    if (refundReason.trim().length < 3) {
      setRefundError("Alasan refund wajib diisi minimal 3 karakter.");
      return;
    }
    if (!refundRequestIdRef.current) {
      refundRequestIdRef.current = crypto.randomUUID();
    }
    setRefundError(null);

    try {
      const res =
        refundTarget.kind === "membership"
          ? await refundMembershipMutation.mutateAsync({
              orderId: refundTarget.id,
              input: {
                reason: refundReason.trim(),
                requestId: refundRequestIdRef.current,
              },
            })
          : await refundBookMutation.mutateAsync({
              purchaseId: refundTarget.id,
              input: {
                reason: refundReason.trim(),
                requestId: refundRequestIdRef.current,
              },
            });

      refundRequestIdRef.current = null;
      setRefundTarget(null);
      const shortfallNote =
        res.clawbackShortfallIdr && res.clawbackShortfallIdr > 0
          ? ` Perhatian: ada kekurangan clawback ${formatIdr(res.clawbackShortfallIdr)} karena dana sudah dicairkan mitra.`
          : "";
      setFeedback({
        type: "success",
        text: `Refund & pencabutan akses untuk ${refundTarget.label} berhasil diproses.${shortfallNote}`,
      });
    } catch (err) {
      setRefundError(
        err instanceof ApiError ? err.message : "Gagal memproses refund.",
      );
    }
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    setFeedback(null);
    try {
      const blob = await exportAdminTransactionsCsv({
        kind: activeTab === "books" ? "book" : "membership",
        search: search.q || undefined,
        status:
          search.status && search.status !== "all" ? search.status : undefined,
        type:
          activeTab === "memberships" && search.type && search.type !== "all"
            ? search.type
            : undefined,
        from: search.from || undefined,
        to: search.to || undefined,
      });
      triggerFileDownload(blob, `anzabook-transaksi-${activeTab}-${range}.csv`);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal mengekspor CSV transaksi.",
      });
    } finally {
      setExportingCsv(false);
    }
  };

  const statusBarData = useMemo(() => {
    const s = summaryQuery.data;
    if (!s) return [];
    return [
      {
        status: "paid",
        label: "Lunas",
        count: s.paidCount,
        color: "var(--color-green)",
      },
      {
        status: "pending",
        label: "Menunggu",
        count: s.pendingCount,
        color: "var(--color-accent)",
      },
      {
        status: "failed",
        label: "Gagal",
        count: s.failedCount,
        color: "var(--color-error)",
      },
      {
        status: "expired",
        label: "Kedaluwarsa",
        count: s.expiredCount,
        color: "var(--color-muted)",
      },
      {
        status: "canceled",
        label: "Dibatalkan",
        count: s.canceledCount,
        color: "var(--color-muted)",
      },
      {
        status: "refunded",
        label: "Dikembalikan",
        count: s.refundedCount,
        color: "var(--color-water)",
      },
    ];
  }, [summaryQuery.data]);

  const membershipColumns: ReadonlyArray<
    AdminTableColumn<AdminMembershipOrderRowDto>
  > = [
    {
      id: "created_at",
      header: "Order & Waktu",
      sortable: true,
      render: (row) => (
        <div className="space-y-0.5 whitespace-nowrap">
          <p className="font-mono text-xs font-semibold text-foreground">
            {row.id.slice(0, 12)}
          </p>
          <p className="font-mono text-[11px] text-muted-foreground">
            {formatDateTimeId(row.createdAt)}
          </p>
        </div>
      ),
    },
    {
      id: "buyer",
      header: "Pembeli & Penerima",
      render: (row) => (
        <div className="space-y-0.5 min-w-44">
          <p className="text-xs font-semibold text-foreground">
            {row.buyerName}
          </p>
          <p className="text-[11px] text-muted-foreground truncate max-w-52">
            {row.buyerEmail}
          </p>
          {row.isGift && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)] px-2 py-0.5 text-[10px] font-medium">
              <Gift className="size-3" aria-hidden="true" />
              Hadiah ke{" "}
              {row.beneficiaryUsername
                ? `@${row.beneficiaryUsername}`
                : (row.beneficiaryName ?? "Penerima")}
            </span>
          )}
        </div>
      ),
    },
    {
      id: "plan",
      header: "Paket & Afiliasi",
      render: (row) => (
        <div className="space-y-1 text-xs whitespace-nowrap">
          <p className="font-medium text-foreground">
            {formatPlanId(row.planId)}
          </p>
          {row.affiliateCampaignCode ? (
            <p className="font-mono text-[11px] text-[var(--color-green)]">
              Ref: {row.affiliateCampaignCode} (
              {formatIdr(row.affiliateCommissionIdr)})
            </p>
          ) : (
            <p className="text-[11px] text-muted-foreground">Tanpa afiliasi</p>
          )}
        </div>
      ),
    },
    {
      id: "amount",
      header: "Bruto / PPN / Neto",
      align: "right",
      numeric: true,
      sortable: true,
      render: (row) => (
        <div className="space-y-0.5 font-mono text-right whitespace-nowrap tabular-nums">
          <p className="text-xs font-bold text-foreground">
            {formatIdr(row.priceIdr)}
          </p>
          <p className="text-[11px] text-muted-foreground">
            Neto {formatIdr(row.subtotalIdr ?? row.priceIdr)} · PPN{" "}
            {formatIdr(row.taxIdr ?? 0)}
          </p>
        </div>
      ),
    },
    {
      id: "status",
      header: "Status",
      render: (row) => {
        const badge = formatTransactionStatus(row.status);
        return (
          <div className="space-y-0.5 whitespace-nowrap">
            <span
              className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${adminBadgeToneClass(badge.tone)}`}
            >
              {badge.label}
            </span>
            {row.paidAt && (
              <p className="font-mono text-[10px] text-muted-foreground">
                Lunas: {formatDateTimeId(row.paidAt)}
              </p>
            )}
          </div>
        );
      },
    },
    {
      id: "actions",
      header: "Aksi",
      align: "right",
      render: (row) => (
        <div
          className="flex items-center justify-end gap-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() =>
              setInspected({ kind: "membership", orderId: row.id })
            }
            className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium hover:bg-[var(--color-paper-3)] cursor-pointer"
          >
            <Eye className="size-3.5" aria-hidden="true" />
            <span>Detail</span>
          </button>
          {canReconcile &&
            (row.status === "pending" ||
              row.status === "failed" ||
              row.status === "expired") && (
              <button
                type="button"
                disabled={reconcileMutation.isPending}
                onClick={() => void handleReconcile("membership", row.id)}
                className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium hover:bg-[var(--color-paper-3)] cursor-pointer"
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                <span>Cek Gateway</span>
              </button>
            )}
          {canRefund && row.status === "paid" && (
            <button
              type="button"
              onClick={() =>
                openRefundModal({
                  kind: "membership",
                  id: row.id,
                  label: `Order Nakama ${row.id.slice(0, 10)} (${row.buyerName})`,
                  amountIdr: row.priceIdr,
                })
              }
              className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] px-3 text-xs font-semibold text-foreground hover:brightness-95 cursor-pointer"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>Refund</span>
            </button>
          )}
        </div>
      ),
    },
  ];

  const bookColumns: ReadonlyArray<AdminTableColumn<AdminBookPurchaseRowDto>> =
    [
      {
        id: "created_at",
        header: "Order & Waktu",
        sortable: true,
        render: (row) => (
          <div className="space-y-0.5 whitespace-nowrap">
            <p className="font-mono text-xs font-semibold text-foreground">
              {row.id.slice(0, 12)}
            </p>
            <p className="font-mono text-[11px] text-muted-foreground">
              {formatDateTimeId(row.createdAt)}
            </p>
          </div>
        ),
      },
      {
        id: "buyer",
        header: "Pembeli",
        render: (row) => (
          <div className="space-y-0.5 min-w-40">
            <p className="text-xs font-semibold text-foreground">
              {row.buyerName}
            </p>
            <p className="text-[11px] text-muted-foreground truncate max-w-48">
              {row.buyerEmail}
            </p>
          </div>
        ),
      },
      {
        id: "book",
        header: "Judul Buku & Afiliasi",
        render: (row) => (
          <div className="space-y-0.5 min-w-44">
            <p className="text-xs font-semibold text-foreground line-clamp-1">
              {row.bookTitle}
            </p>
            {row.affiliateCampaignCode ? (
              <p className="font-mono text-[11px] text-[var(--color-green)]">
                Ref: {row.affiliateCampaignCode} (
                {formatIdr(row.affiliateFeeIdr)})
              </p>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                Tanpa afiliasi
              </p>
            )}
          </div>
        ),
      },
      {
        id: "amount",
        header: "Bruto & Bagi Hasil",
        align: "right",
        numeric: true,
        sortable: true,
        render: (row) => (
          <div className="space-y-0.5 font-mono text-right whitespace-nowrap tabular-nums">
            <p className="text-xs font-bold text-foreground">
              {formatIdr(row.priceIdr)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Mitra {formatIdr(row.netPublisherIdr + row.authorShareIdr)} · Fee{" "}
              {formatIdr(row.platformFeeIdr)}
            </p>
          </div>
        ),
      },
      {
        id: "status",
        header: "Status",
        render: (row) => {
          const badge = formatTransactionStatus(row.status);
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
        render: (row) => (
          <div
            className="flex items-center justify-end gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setInspected({ kind: "book", orderId: row.id })}
              className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium hover:bg-[var(--color-paper-3)] cursor-pointer"
            >
              <Eye className="size-3.5" aria-hidden="true" />
              <span>Detail</span>
            </button>
            {canReconcile &&
              (row.status === "pending" ||
                row.status === "failed" ||
                row.status === "expired") && (
                <button
                  type="button"
                  disabled={reconcileMutation.isPending}
                  onClick={() => void handleReconcile("book", row.id)}
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium hover:bg-[var(--color-paper-3)] cursor-pointer"
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  <span>Cek Gateway</span>
                </button>
              )}
            {canRefund && row.status === "paid" && (
              <button
                type="button"
                onClick={() =>
                  openRefundModal({
                    kind: "book",
                    id: row.id,
                    label: `Pembelian "${row.bookTitle}" (${row.buyerName})`,
                    amountIdr: row.priceIdr,
                  })
                }
                className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] px-3 text-xs font-semibold text-foreground hover:brightness-95 cursor-pointer"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                <span>Refund</span>
              </button>
            )}
          </div>
        ),
      },
    ];

  return (
    <div className="space-y-6">
      {/* Context Strip & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground max-w-2xl leading-relaxed">
          Pantau seluruh transaksi langganan Nakama dan pembelian buku satuan,
          rekonsiliasi status gateway pembayaran, dan audit pembukuan per order.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          {canReadSummary && (
            <select
              aria-label="Rentang waktu ringkasan transaksi"
              value={range}
              onChange={(e) =>
                onSearchChange?.({
                  range: e.target
                    .value as AdminTransactionsSearchState["range"],
                })
              }
              className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium"
            >
              <option value="14d">14 Hari Terakhir</option>
              <option value="30d">30 Hari Terakhir</option>
              <option value="90d">90 Hari Terakhir</option>
              <option value="all">Semua Waktu</option>
            </select>
          )}

          <button
            type="button"
            onClick={() => {
              if (canReadSummary) void summaryQuery.refetch();
              if (activeTab === "memberships") void membershipsQuery.refetch();
              else void booksQuery.refetch();
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 text-xs font-medium hover:bg-[var(--color-paper-3)] cursor-pointer"
          >
            <RefreshCw
              className={`size-3.5 ${
                summaryQuery.isFetching ||
                membershipsQuery.isFetching ||
                booksQuery.isFetching
                  ? "animate-spin"
                  : ""
              }`}
              aria-hidden="true"
            />
            <span>Muat Ulang</span>
          </button>

          {canReadSummary && (
            <button
              type="button"
              disabled={exportingCsv}
              onClick={() => void handleExportCsv()}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 text-xs font-semibold hover:bg-[var(--color-paper-3)] cursor-pointer disabled:opacity-50"
            >
              <Download className="size-3.5" aria-hidden="true" />
              <span>{exportingCsv ? "Mengekspor..." : "Ekspor CSV"}</span>
            </button>
          )}
        </div>
      </div>

      {/* RBAC Notice for support_viewer (Zero 403!) */}
      {!canReadSummary ? (
        <div className="flex items-start gap-3 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 text-xs text-muted-foreground">
          <ShieldAlert
            className="size-4 shrink-0 text-[var(--color-accent)] mt-0.5"
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            Ringkasan omzet agregat dan ekspor CSV keuangan khusus untuk{" "}
            <strong className="text-foreground">Tim Keuangan</strong> dan{" "}
            <strong className="text-foreground">Super Admin</strong>. Anda tetap
            dapat mencari transaksi, membuka inspektor detail, dan melakukan
            rekonsiliasi status gateway pembayaran.
          </p>
        </div>
      ) : summaryQuery.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-24 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] animate-pulse motion-reduce:animate-none"
            />
          ))}
        </div>
      ) : summaryQuery.isError ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] p-4 flex items-center justify-between gap-3 text-xs"
        >
          <span>Gagal memuat ringkasan keuangan transaksi.</span>
          <button
            type="button"
            onClick={() => void summaryQuery.refetch()}
            className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 font-semibold cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      ) : (
        summaryQuery.data && (
          <div className="space-y-4">
            {/* 4 KPI Strip */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-1">
                <p className="text-xs text-muted-foreground">
                  Omzet Kotor (Bruto)
                </p>
                <p className="font-serif text-xl font-bold tabular-nums text-foreground">
                  {formatIdr(summaryQuery.data.grossIdr)}
                </p>
                <p className="text-[11px] font-mono text-muted-foreground">
                  {summaryQuery.data.paidCount} order lunas
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)]/50 p-4 space-y-1">
                <p className="text-xs font-semibold text-foreground">
                  Pendapatan Bersih (Non-PPN)
                </p>
                <p className="font-serif text-xl font-bold tabular-nums text-foreground">
                  {formatIdr(summaryQuery.data.netIdr)}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Basis pembagian royalti &amp; platform
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-1">
                <p className="text-xs text-muted-foreground">PPN Terkumpul</p>
                <p className="font-serif text-xl font-bold tabular-nums text-foreground">
                  {formatIdr(summaryQuery.data.taxIdr)}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Disisihkan terpisah di luar bagi hasil
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-1">
                <p className="text-xs text-muted-foreground">
                  Komisi Afiliasi Tercatat
                </p>
                <p className="font-serif text-xl font-bold tabular-nums text-foreground">
                  {formatIdr(summaryQuery.data.affiliateCommissionIdr)}
                </p>
                <p className="text-[11px] font-mono text-muted-foreground">
                  Pending: {summaryQuery.data.pendingCount} · Refund:{" "}
                  {summaryQuery.data.refundedCount}
                </p>
              </div>
            </div>

            {/* Collapsible Charts T1 & T2 */}
            <details
              open
              className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5"
            >
              <summary className="cursor-pointer text-xs font-semibold text-foreground select-none">
                Tren Transaksi Harian (WIB) &amp; Distribusi Status Order
              </summary>
              <div className="mt-4 grid gap-5 lg:grid-cols-[1.5fr_1fr]">
                {/* Chart T1 */}
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold text-muted-foreground">
                    Omzet Harian (Neto Nakama, Buku Satuan, PPN) &amp;
                    Gagal/Pending
                  </p>
                  <ChartContainer
                    config={TREND_CHART_CONFIG}
                    className="h-56 w-full aspect-auto"
                  >
                    <ComposedChart
                      data={summaryQuery.data.dailySeries}
                      margin={{ top: 6, right: 10, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid vertical={false} strokeDasharray="3 3" />
                      <XAxis
                        dataKey="date"
                        tickFormatter={formatShortDateId}
                        tick={{ fontSize: 10 }}
                      />
                      <YAxis
                        yAxisId="idr"
                        tickFormatter={(v) => formatCompactIdr(Number(v))}
                        tick={{ fontSize: 10 }}
                        width={64}
                      />
                      <YAxis
                        yAxisId="cnt"
                        orientation="right"
                        allowDecimals={false}
                        tick={{ fontSize: 10 }}
                        width={30}
                      />
                      <ChartTooltip
                        content={
                          <ChartTooltipContent
                            formatter={(val, name) => {
                              const n = Number(val);
                              if (name === "issueCount") {
                                return (
                                  <span className="font-mono font-semibold">
                                    Gagal/Pending: {n} order
                                  </span>
                                );
                              }
                              const label =
                                name === "nakamaNetIdr"
                                  ? "Neto Nakama"
                                  : name === "bookNetIdr"
                                    ? "Neto Buku"
                                    : "PPN";
                              return (
                                <span className="font-mono font-semibold">
                                  {label}: {formatIdr(n)}
                                </span>
                              );
                            }}
                          />
                        }
                      />
                      <Bar
                        yAxisId="idr"
                        dataKey="nakamaNetIdr"
                        stackId="rev"
                        fill="var(--color-nakamaNetIdr)"
                      />
                      <Bar
                        yAxisId="idr"
                        dataKey="bookNetIdr"
                        stackId="rev"
                        fill="var(--color-bookNetIdr)"
                      />
                      <Bar
                        yAxisId="idr"
                        dataKey="taxIdr"
                        stackId="rev"
                        fill="var(--color-taxIdr)"
                        radius={[3, 3, 0, 0]}
                      />
                      <Line
                        yAxisId="cnt"
                        type="monotone"
                        dataKey="issueCount"
                        stroke="var(--color-issueCount)"
                        strokeWidth={2}
                        dot={false}
                      />
                    </ComposedChart>
                  </ChartContainer>
                </div>

                {/* Chart T2: Clickable Status Distribution */}
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold text-muted-foreground">
                    Distribusi Status (klik batang untuk filter tabel)
                  </p>
                  <ChartContainer
                    config={STATUS_CHART_CONFIG}
                    className="h-56 w-full aspect-auto"
                  >
                    <BarChart
                      data={statusBarData}
                      layout="vertical"
                      margin={{ top: 6, right: 16, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tick={{ fontSize: 10 }}
                      />
                      <YAxis
                        type="category"
                        dataKey="label"
                        width={86}
                        tick={{ fontSize: 11 }}
                      />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Bar
                        dataKey="count"
                        radius={[0, 4, 4, 0]}
                        className="cursor-pointer"
                        onClick={(entry) => {
                          const clickedStatus = (entry as { status?: string })
                            ?.status as
                            AdminTransactionsSearchState["status"] | undefined;
                          if (!clickedStatus) return;
                          onSearchChange?.({
                            status:
                              search.status === clickedStatus
                                ? "all"
                                : clickedStatus,
                            offset: 0,
                          });
                        }}
                      >
                        {statusBarData.map((item) => (
                          <Cell key={item.status} fill={item.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ChartContainer>
                </div>
              </div>
            </details>
          </div>
        )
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

      {/* MWG 3px Underline Tabs */}
      <div
        role="tablist"
        aria-label="Kategori transaksi"
        className="flex gap-1 border-b border-[var(--color-rule)] overflow-x-auto"
      >
        {(
          [
            {
              id: "memberships",
              label: "Langganan Nakama",
              icon: CreditCard,
            },
            {
              id: "books",
              label: "Beli Satuan Buku",
              icon: BookOpen,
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
              id={`tx-tab-${tab.id}`}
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

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-56">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Cari transaksi berdasarkan nama, email, ID order, atau judul buku"
            value={searchInput}
            onChange={(e) => handleSearchInput(e.target.value)}
            placeholder="Cari nama, email, ID order, atau judul buku..."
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
          aria-label="Filter status transaksi"
          value={search.status ?? "all"}
          onChange={(e) =>
            onSearchChange?.({
              status: e.target.value as AdminTransactionsSearchState["status"],
              offset: 0,
            })
          }
          className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs"
        >
          <option value="all">Semua Status</option>
          <option value="paid">Lunas</option>
          <option value="pending">Menunggu</option>
          <option value="failed">Gagal</option>
          <option value="expired">Kedaluwarsa</option>
          <option value="canceled">Dibatalkan</option>
          <option value="refunded">Dikembalikan</option>
        </select>

        {activeTab === "memberships" && (
          <select
            aria-label="Filter tipe langganan"
            value={search.type ?? "all"}
            onChange={(e) =>
              onSearchChange?.({
                type: e.target.value as AdminTransactionsSearchState["type"],
                offset: 0,
              })
            }
            className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs"
          >
            <option value="all">Semua Tipe</option>
            <option value="self">Untuk Sendiri</option>
            <option value="gift">Hadiah (Gift)</option>
          </select>
        )}

        <input
          type="date"
          aria-label="Tanggal mulai"
          value={search.from ?? ""}
          onChange={(e) =>
            onSearchChange?.({ from: e.target.value || undefined, offset: 0 })
          }
          className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-mono"
        />
        <input
          type="date"
          aria-label="Tanggal akhir"
          value={search.to ?? ""}
          onChange={(e) =>
            onSearchChange?.({ to: e.target.value || undefined, offset: 0 })
          }
          className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-mono"
        />
      </div>

      {/* Data Tables */}
      {activeTab === "memberships" ? (
        <AdminDataTable
          caption="Daftar order langganan Nakama"
          columns={membershipColumns}
          rows={membershipsQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={membershipsQuery.isLoading}
          isError={membershipsQuery.isError}
          onRetry={() => void membershipsQuery.refetch()}
          sortBy={sortBy}
          sortDir={sortDir}
          onSortChange={handleSortChange}
          onRowClick={(row) =>
            setInspected({ kind: "membership", orderId: row.id })
          }
          emptyTitle="Belum ada transaksi langganan Nakama"
          emptyDescription="Coba perluas filter status atau rentang tanggal."
          pagination={
            membershipsQuery.data
              ? {
                  total: membershipsQuery.data.meta.total,
                  limit: membershipsQuery.data.meta.limit,
                  offset: membershipsQuery.data.meta.offset,
                  onOffsetChange: (nextOffset) =>
                    onSearchChange?.({ offset: nextOffset }),
                }
              : undefined
          }
        />
      ) : (
        <AdminDataTable
          caption="Daftar transaksi beli satuan buku digital"
          columns={bookColumns}
          rows={booksQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={booksQuery.isLoading}
          isError={booksQuery.isError}
          onRetry={() => void booksQuery.refetch()}
          sortBy={sortBy}
          sortDir={sortDir}
          onSortChange={handleSortChange}
          onRowClick={(row) => setInspected({ kind: "book", orderId: row.id })}
          emptyTitle="Belum ada pembelian buku satuan"
          emptyDescription="Coba perluas filter status atau rentang tanggal."
          pagination={
            booksQuery.data
              ? {
                  total: booksQuery.data.meta.total,
                  limit: booksQuery.data.meta.limit,
                  offset: booksQuery.data.meta.offset,
                  onOffsetChange: (nextOffset) =>
                    onSearchChange?.({ offset: nextOffset }),
                }
              : undefined
          }
        />
      )}

      {/* Slide-Over Transaction Inspector Drawer */}
      <dialog
        ref={inspectorDialogRef}
        aria-labelledby={inspectorTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setInspected(null);
        }}
        className="ml-auto mr-0 my-0 h-dvh max-h-dvh w-[min(94vw,38rem)] rounded-none sm:rounded-l-2xl border-l border-[var(--color-rule)] bg-[var(--color-paper)] p-0 text-foreground shadow-2xl backdrop:bg-black/50"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-[var(--color-rule)] px-5 py-4">
            <div className="min-w-0">
              <h3
                id={inspectorTitleId}
                className="font-serif text-lg font-bold truncate"
              >
                Inspektor Transaksi{" "}
                {inspected?.kind === "book" ? "Buku Satuan" : "Nakama"}
              </h3>
              <p className="font-mono text-[11px] text-muted-foreground truncate">
                ID: {inspected?.orderId ?? "-"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setInspected(null)}
              aria-label="Tutup inspektor transaksi"
              className="inline-flex min-h-11 min-w-11 -mr-2 -mt-1 items-center justify-center rounded-lg hover:bg-[var(--color-paper-3)] cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
            {detailQuery.isLoading ? (
              <div className="space-y-3">
                <div className="h-24 rounded-xl bg-[var(--color-paper-2)] animate-pulse motion-reduce:animate-none" />
                <div className="h-32 rounded-xl bg-[var(--color-paper-2)] animate-pulse motion-reduce:animate-none" />
              </div>
            ) : detailQuery.isError || !detailQuery.data ? (
              <div
                role="alert"
                className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] p-4 text-center space-y-2"
              >
                <AlertCircle
                  className="mx-auto size-5 text-[var(--color-error)]"
                  aria-hidden="true"
                />
                <p className="font-semibold">Gagal memuat detail transaksi.</p>
                <button
                  type="button"
                  onClick={() => void detailQuery.refetch()}
                  className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 font-semibold cursor-pointer"
                >
                  Coba Lagi
                </button>
              </div>
            ) : (
              <>
                {/* Core Summary */}
                <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${adminBadgeToneClass(formatTransactionStatus(detailQuery.data.order.status).tone)}`}
                    >
                      {
                        formatTransactionStatus(detailQuery.data.order.status)
                          .label
                      }
                    </span>
                    <span className="font-mono text-base font-bold tabular-nums">
                      {formatIdr(detailQuery.data.order.priceIdr)}
                    </span>
                  </div>

                  <dl className="grid grid-cols-2 gap-y-2 gap-x-3 pt-2 border-t border-[var(--color-rule)]">
                    <div>
                      <dt className="text-[11px] text-muted-foreground">
                        Pembeli
                      </dt>
                      <dd className="font-semibold text-foreground">
                        {detailQuery.data.order.buyerName}
                      </dd>
                      <dd className="text-[11px] text-muted-foreground truncate">
                        {detailQuery.data.order.buyerEmail}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-muted-foreground">
                        Gateway ID
                      </dt>
                      <dd className="font-mono text-[11px] break-all">
                        {detailQuery.data.order.paidTransactionId ?? "-"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-muted-foreground">
                        Neto / PPN
                      </dt>
                      <dd className="font-mono tabular-nums">
                        {formatIdr(
                          detailQuery.data.order.subtotalIdr ??
                            detailQuery.data.order.priceIdr,
                        )}{" "}
                        / {formatIdr(detailQuery.data.order.taxIdr ?? 0)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-muted-foreground">
                        Dibuat / Lunas
                      </dt>
                      <dd className="font-mono text-[11px]">
                        {formatDateTimeId(detailQuery.data.order.createdAt)}
                        <br />
                        {detailQuery.data.order.paidAt
                          ? formatDateTimeId(detailQuery.data.order.paidAt)
                          : "-"}
                      </dd>
                    </div>
                  </dl>

                  {canReadUsers &&
                    (("buyerId" in detailQuery.data.order &&
                      detailQuery.data.order.buyerId) ||
                      ("userId" in detailQuery.data.order &&
                        detailQuery.data.order.userId)) && (
                      <div className="pt-2 border-t border-[var(--color-rule)]">
                        <Link
                          to="/admin/users/$userId"
                          params={{
                            userId:
                              ("buyerId" in detailQuery.data.order
                                ? detailQuery.data.order.buyerId
                                : detailQuery.data.order.userId) ?? "",
                          }}
                          onClick={() => setInspected(null)}
                          className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-[var(--color-accent)] hover:underline"
                        >
                          <span>Buka Profil Pembeli 360°</span>
                          <ExternalLink
                            className="size-3.5"
                            aria-hidden="true"
                          />
                        </Link>
                      </div>
                    )}
                </div>

                {/* Ledger Entries */}
                <div className="space-y-2">
                  <h4 className="font-semibold text-foreground">
                    Jurnal Pembukuan Escrow &amp; Dompet (
                    {detailQuery.data.ledgerEntries.length})
                  </h4>
                  {detailQuery.data.ledgerEntries.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-[var(--color-rule)] p-4 text-center text-muted-foreground">
                      Belum ada entri buku besar untuk transaksi ini.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--color-rule)] rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
                      {detailQuery.data.ledgerEntries.map((entry) => (
                        <li key={entry.id} className="p-3 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-foreground">
                              {entry.walletOwnerLabel ??
                                formatWalletOwnerType(entry.walletOwnerType)}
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
                            {formatWalletEntryType(entry.entryType)} ·{" "}
                            {formatWalletBucket(entry.bucket)}
                          </p>
                          {entry.note && (
                            <p className="text-[11px] text-muted-foreground">
                              {entry.note}
                            </p>
                          )}
                          <p className="font-mono text-[10px] text-muted-foreground">
                            {formatDateTimeId(entry.createdAt)}
                            {entry.releaseEligibleAt && !entry.releasedAt
                              ? ` · Rilis: ${formatDateTimeId(entry.releaseEligibleAt)}`
                              : entry.releasedAt
                                ? ` · Dirilis: ${formatDateTimeId(entry.releasedAt)}`
                                : ""}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Gateway Payment Events */}
                <div className="space-y-2">
                  <h4 className="font-semibold text-foreground">
                    Riwayat Event Gateway (
                    {detailQuery.data.paymentEvents.length})
                  </h4>
                  {detailQuery.data.paymentEvents.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-[var(--color-rule)] p-4 text-center text-muted-foreground">
                      Belum ada notifikasi gateway tercatat.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--color-rule)] rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
                      {detailQuery.data.paymentEvents.map((ev, idx) => (
                        <li
                          key={`${ev.transactionId}-${idx}`}
                          className="flex items-center justify-between gap-2 p-3 font-mono text-[11px]"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground truncate">
                              {ev.transactionId}
                            </p>
                            <p className="text-muted-foreground">
                              {formatDateTimeId(ev.createdAt)}
                            </p>
                          </div>
                          <span className="rounded border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5">
                            {formatTransactionStatus(ev.status).label}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </dialog>

      {/* Refund Confirmation Dialog */}
      <dialog
        ref={refundDialogRef}
        aria-labelledby={refundTitleId}
        onCancel={(e) => {
          e.preventDefault();
          setRefundTarget(null);
        }}
        className="m-auto w-[min(92vw,30rem)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        <form onSubmit={handleConfirmRefund} className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 id={refundTitleId} className="font-serif text-lg font-bold">
                Konfirmasi Refund &amp; Cabut Akses
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                {refundTarget?.label} ·{" "}
                <strong className="font-mono text-foreground">
                  {formatIdr(refundTarget?.amountIdr ?? 0)}
                </strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRefundTarget(null)}
              aria-label="Tutup dialog refund"
              className="inline-flex min-h-11 min-w-11 -mr-2 -mt-2 items-center justify-center rounded-lg hover:bg-[var(--color-paper-3)] cursor-pointer"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          <div className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] p-3 text-xs leading-relaxed">
            Tindakan ini akan mencabut akses pembaca secara langsung dan menarik
            kembali entri saldo escrow atau saldo tersedia milik mitra/platform
            yang terkait dengan transaksi ini.
          </div>

          {refundError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] p-3 text-xs font-medium"
            >
              {refundError}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="tx-refund-reason"
              className="block text-xs font-semibold"
            >
              Alasan Audit Refund (Wajib)
            </label>
            <textarea
              id="tx-refund-reason"
              rows={3}
              required
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="Contoh: Permintaan pembatalan pembeli dalam 24 jam via tiket CS #1042"
              className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3 text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => setRefundTarget(null)}
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold hover:bg-[var(--color-paper-3)] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={
                refundMembershipMutation.isPending ||
                refundBookMutation.isPending
              }
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--color-error)] px-4 text-xs font-semibold text-white hover:brightness-95 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              <span>
                {refundMembershipMutation.isPending ||
                refundBookMutation.isPending
                  ? "Memproses..."
                  : "Proses Refund & Cabut Akses"}
              </span>
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
