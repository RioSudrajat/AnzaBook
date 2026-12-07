import { useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw, Search, X } from "lucide-react";
import { roleHasPermission } from "@starter/shared/permissions";
import type {
  AdminBookPurchaseRowDto,
  AdminMembershipOrderRowDto,
} from "@starter/shared/types";
import { ApiError } from "@/lib/api/client";
import {
  useAdminBookPurchases,
  useAdminMembershipOrders,
  useAdminTransactionsSummary,
  useRefundAdminMembershipOrder,
} from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";

function formatIdr(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

type AdminTransactionsViewProps = {
  currentUserRole: string | null | undefined;
};

export function AdminTransactionsView({
  currentUserRole,
}: AdminTransactionsViewProps) {
  const canManage = roleHasPermission(currentUserRole, { finance: ["manage"] });
  const [subTab, setSubTab] = useState<"memberships" | "books">("memberships");
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [offset, setOffset] = useState(0);

  const [refundTarget, setRefundTarget] =
    useState<AdminMembershipOrderRowDto | null>(null);
  const [refundReason, setRefundReason] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const summaryQuery = useAdminTransactionsSummary();
  const membershipOrdersQuery = useAdminMembershipOrders({
    status: statusFilter === "all" ? undefined : statusFilter,
    search: submittedSearch || undefined,
    limit: 25,
    offset,
  });
  const bookPurchasesQuery = useAdminBookPurchases({
    status: statusFilter === "all" ? undefined : statusFilter,
    search: submittedSearch || undefined,
    limit: 25,
    offset,
  });
  const refundMutation = useRefundAdminMembershipOrder();

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (refundTarget) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [refundTarget]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittedSearch(searchInput.trim());
    setOffset(0);
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    setErrorMsg(null);
    try {
      await refundMutation.mutateAsync({
        orderId: refundTarget.id,
        input: { reason: refundReason.trim() },
      });
      setRefundTarget(null);
      setRefundReason("");
      setFeedback("Order berhasil di-refund dan akses terkait telah dicabut.");
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Gagal memproses refund order.",
      );
    }
  };

  const membershipColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminMembershipOrderRowDto>>
  >(
    () => [
      {
        id: "buyer",
        header: "Pembeli & Paket",
        render: (row) => (
          <div>
            <p className="font-semibold text-foreground">{row.buyerName}</p>
            <p className="text-xs text-muted-foreground">
              {row.buyerEmail} · {row.planId}
              {row.isGift ? " (Hadiah)" : ""}
            </p>
          </div>
        ),
      },
      {
        id: "gross",
        header: "Kotor",
        align: "right",
        numeric: true,
        render: (row) => formatIdr(row.priceIdr),
      },
      {
        id: "net",
        header: "Bersih",
        align: "right",
        numeric: true,
        render: (row) => formatIdr(row.subtotalIdr ?? row.priceIdr),
      },
      {
        id: "status",
        header: "Status",
        render: (row) => (
          <span
            className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
              row.status === "paid"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : row.status === "refunded"
                  ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                  : "border-[var(--color-rule)] bg-muted text-muted-foreground"
            }`}
          >
            {row.status}
          </span>
        ),
      },
      {
        id: "date",
        header: "Waktu",
        align: "right",
        numeric: true,
        render: (row) => (
          <span className="text-xs text-muted-foreground whitespace-nowrap">
            {formatDateTime(row.paidAt ?? row.createdAt)}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) =>
          canManage && row.status === "paid" ? (
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setRefundReason("");
                setRefundTarget(row);
              }}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-500/20 cursor-pointer"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Refund
            </button>
          ) : null,
      },
    ],
    [canManage],
  );

  const bookColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminBookPurchaseRowDto>>
  >(
    () => [
      {
        id: "book",
        header: "Buku & Pembeli",
        render: (row) => (
          <div>
            <p className="font-semibold text-foreground">{row.bookTitle}</p>
            <p className="text-xs text-muted-foreground">
              {row.buyerName} ({row.buyerEmail})
            </p>
          </div>
        ),
      },
      {
        id: "price",
        header: "Harga",
        align: "right",
        numeric: true,
        render: (row) => formatIdr(row.priceIdr),
      },
      {
        id: "fee",
        header: "Fee Platform",
        align: "right",
        numeric: true,
        render: (row) => formatIdr(row.platformFeeIdr),
      },
      {
        id: "partner",
        header: "Hak Mitra",
        align: "right",
        numeric: true,
        render: (row) => formatIdr(row.netPublisherIdr),
      },
      {
        id: "status",
        header: "Status",
        render: (row) => (
          <span className="inline-flex rounded-full border border-[var(--color-rule)] bg-muted px-2.5 py-0.5 text-xs font-semibold capitalize">
            {row.status}
          </span>
        ),
      },
      {
        id: "date",
        header: "Waktu",
        align: "right",
        numeric: true,
        render: (row) => (
          <span className="text-xs text-muted-foreground whitespace-nowrap">
            {formatDateTime(row.paidAt ?? row.createdAt)}
          </span>
        ),
      },
    ],
    [],
  );

  const summary = summaryQuery.data;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-serif text-xl font-bold text-foreground">
            Transaksi &amp; Order Masuk
          </h2>
          <p className="text-sm text-muted-foreground">
            Pantau arus pembayaran langganan Nakama, hadiah keanggotaan, dan
            pembelian buku satuan.
          </p>
        </div>

        <form onSubmit={handleSearch} className="flex w-full sm:w-auto gap-2">
          <div className="relative flex-1 sm:w-72">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari ID order, pembeli, atau judul..."
              aria-label="Cari transaksi"
              className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] pl-9 pr-3 text-sm"
            />
          </div>
          <button
            type="submit"
            className="min-h-10 rounded-xl bg-foreground px-4 text-xs font-semibold text-background cursor-pointer"
          >
            Cari
          </button>
        </form>
      </div>

      {feedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200"
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Tutup pemberitahuan"
            className="p-1 cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: "Total Nilai Kotor",
            value: summary ? formatIdr(summary.grossIdr) : "-",
          },
          {
            label: "Pendapatan Bersih (Non-PPN)",
            value: summary ? formatIdr(summary.netIdr) : "-",
          },
          {
            label: "Total PPN Tercatat",
            value: summary ? formatIdr(summary.taxIdr) : "-",
          },
          {
            label: "Sukses / Menunggu / Refund",
            value: summary
              ? `${summary.paidCount} / ${summary.pendingCount} / ${summary.refundedCount}`
              : "-",
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4"
          >
            <p className="text-xs text-muted-foreground">{card.label}</p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-foreground">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-rule)] pb-1">
        <div
          role="tablist"
          className="flex items-center gap-1.5 overflow-x-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "memberships"}
            onClick={() => {
              setSubTab("memberships");
              setOffset(0);
            }}
            className={`min-h-10 shrink-0 whitespace-nowrap rounded-t-xl px-4 text-xs font-semibold cursor-pointer ${
              subTab === "memberships"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Langganan &amp; Gift Nakama
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "books"}
            onClick={() => {
              setSubTab("books");
              setOffset(0);
            }}
            className={`min-h-10 shrink-0 whitespace-nowrap rounded-t-xl px-4 text-xs font-semibold cursor-pointer ${
              subTab === "books"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Pembelian Buku Satuan
          </button>
        </div>

        <select
          aria-label="Filter status pembayaran"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setOffset(0);
          }}
          className="min-h-9 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium"
        >
          <option value="all">Semua Status</option>
          <option value="paid">Lunas (Paid)</option>
          <option value="pending">Menunggu (Pending)</option>
          <option value="refunded">Refund</option>
          <option value="expired">Kedaluwarsa</option>
        </select>
      </div>

      {subTab === "memberships" ? (
        <AdminDataTable
          caption="Daftar order langganan dan gift Nakama"
          columns={membershipColumns}
          rows={membershipOrdersQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={membershipOrdersQuery.isLoading}
          emptyTitle="Belum ada transaksi langganan"
          pagination={
            membershipOrdersQuery.data
              ? {
                  total: membershipOrdersQuery.data.meta.total,
                  limit: membershipOrdersQuery.data.meta.limit,
                  offset: membershipOrdersQuery.data.meta.offset,
                  onOffsetChange: setOffset,
                }
              : undefined
          }
        />
      ) : (
        <AdminDataTable
          caption="Daftar pembelian buku digital satuan"
          columns={bookColumns}
          rows={bookPurchasesQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={bookPurchasesQuery.isLoading}
          emptyTitle="Belum ada pembelian buku satuan"
          pagination={
            bookPurchasesQuery.data
              ? {
                  total: bookPurchasesQuery.data.meta.total,
                  limit: bookPurchasesQuery.data.meta.limit,
                  offset: bookPurchasesQuery.data.meta.offset,
                  onOffsetChange: setOffset,
                }
              : undefined
          }
        />
      )}

      <dialog
        ref={dialogRef}
        onCancel={(e) => {
          e.preventDefault();
          setRefundTarget(null);
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) setRefundTarget(null);
        }}
        className="m-auto w-[min(92vw,440px)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        {refundTarget && (
          <form onSubmit={handleRefundSubmit} className="p-5 sm:p-6 space-y-4">
            <h3 className="font-serif text-lg font-bold">
              Refund &amp; Cabut Akses Order
            </h3>
            <p className="text-xs text-muted-foreground">
              Order milik <strong>{refundTarget.buyerName}</strong> senilai{" "}
              <strong className="font-mono">
                {formatIdr(refundTarget.priceIdr)}
              </strong>{" "}
              akan ditandai refund dan entri escrow yang belum kliring akan
              dibalik.
            </p>

            <div>
              <label
                htmlFor="refund-reason"
                className="block text-xs font-semibold mb-1"
              >
                Alasan refund (wajib, minimal 5 karakter)
              </label>
              <textarea
                id="refund-reason"
                rows={3}
                required
                minLength={5}
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Tuliskan nomor tiket bantuan dan alasan refund..."
                className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-sm"
              />
            </div>

            {errorMsg && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {errorMsg}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                className="min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={refundMutation.isPending}
                className="min-h-10 rounded-xl bg-red-600 px-4 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {refundMutation.isPending
                  ? "Memproses..."
                  : "Konfirmasi Refund"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
