import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Archive,
  BookOpen,
  ExternalLink,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { roleHasPermission } from "@starter/shared/permissions";
import type {
  AdminCatalogBookRowDto,
  BookDistributionModel,
} from "@starter/shared/types";
import { ApiError } from "@/lib/api/client";
import {
  useAdminCatalogBooks,
  useAdminCatalogSummary,
  useUpdateAdminCatalogBook,
} from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";

function formatIdr(amount: number | null): string {
  if (amount === null || amount === 0) return "Gratis";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function policyLabel(policy: BookDistributionModel): string {
  if (policy === "free_open") return "Gratis Terbuka";
  if (policy === "single_purchase") return "Beli Putus";
  return "Langganan Nakama";
}

type AdminCatalogViewProps = {
  currentUserRole: string | null | undefined;
};

export function AdminCatalogView({ currentUserRole }: AdminCatalogViewProps) {
  const canManage = roleHasPermission(currentUserRole, { catalog: ["manage"] });

  const [policy, setPolicy] = useState<
    "all" | "free_open" | "nakama_subscription" | "single_purchase"
  >("all");
  const [status, setStatus] = useState<
    "all" | "active" | "archived" | "bulletin" | "orphan"
  >("all");
  const [searchInput, setSearchInput] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [offset, setOffset] = useState(0);

  const [editingBook, setEditingBook] = useState<AdminCatalogBookRowDto | null>(
    null,
  );
  const [editPolicy, setEditPolicy] = useState<BookDistributionModel>(
    "nakama_subscription",
  );
  const [editPrice, setEditPrice] = useState("");
  const [editCoSplitPct, setEditCoSplitPct] = useState("");
  const [editBulletin, setEditBulletin] = useState(false);
  const [editExcerpt, setEditExcerpt] = useState("");
  const [editArchived, setEditArchived] = useState(false);
  const [editReason, setEditReason] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const summaryQuery = useAdminCatalogSummary();
  const booksQuery = useAdminCatalogBooks({
    policy,
    status,
    search: submittedSearch || undefined,
    limit: 25,
    offset,
  });
  const updateBookMutation = useUpdateAdminCatalogBook();

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (editingBook) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [editingBook]);

  const openEditor = (book: AdminCatalogBookRowDto) => {
    setErrorMsg(null);
    setEditPolicy(book.digitalPolicy);
    setEditPrice(
      book.digitalPriceIdr !== null ? String(book.digitalPriceIdr) : "",
    );
    setEditCoSplitPct(
      book.authorRoyaltyShareBps !== null
        ? String(book.authorRoyaltyShareBps / 100)
        : "",
    );
    setEditBulletin(book.isWeeklyBulletin);
    setEditExcerpt(book.bulletinExcerpt ?? "");
    setEditArchived(book.isArchived);
    setEditReason("");
    setEditingBook(book);
  };

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBook) return;
    setErrorMsg(null);
    try {
      await updateBookMutation.mutateAsync({
        bookId: editingBook.id,
        input: {
          digitalPolicy: editPolicy,
          digitalPriceIdr: editPrice.trim()
            ? Number.parseInt(editPrice, 10)
            : null,
          authorRoyaltyShareBps: editCoSplitPct.trim()
            ? Math.round(Number.parseFloat(editCoSplitPct) * 100)
            : null,
          isWeeklyBulletin: editBulletin,
          bulletinExcerpt: editExcerpt.trim() || null,
          isArchived: editArchived,
          reason: editReason.trim(),
        },
      });
      setEditingBook(null);
      setFeedback(`Perubahan buku "${editingBook.title}" berhasil disimpan.`);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Gagal menyimpan perubahan buku.",
      );
    }
  };

  const columns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminCatalogBookRowDto>>
  >(
    () => [
      {
        id: "book",
        header: "Judul & Penulis",
        render: (row) => (
          <div className="flex items-center gap-3 min-w-[230px]">
            <img
              src={row.coverUrl}
              alt={row.title}
              className="h-11 w-8 rounded object-cover border border-[var(--color-rule)] shrink-0"
            />
            <div className="min-w-0">
              <p className="font-semibold text-foreground truncate max-w-[220px]">
                {row.title}
              </p>
              <p className="text-xs text-muted-foreground truncate max-w-[220px]">
                {row.author} · {row.publisherName || "Penulis Independen"}
              </p>
            </div>
          </div>
        ),
      },
      {
        id: "policy",
        header: "Skema & Harga",
        render: (row) => (
          <div>
            <p className="text-xs font-medium text-foreground">
              {policyLabel(row.digitalPolicy)}
            </p>
            {row.digitalPolicy === "single_purchase" && (
              <p className="font-mono text-xs text-muted-foreground tabular-nums">
                {formatIdr(row.digitalPriceIdr)}
              </p>
            )}
          </div>
        ),
      },
      {
        id: "status",
        header: "Status & Sorotan",
        render: (row) => (
          <div className="flex flex-wrap gap-1.5">
            {row.isArchived ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/10 px-2.5 py-0.5 text-xs font-semibold text-red-700 dark:text-red-300">
                <Archive className="size-3" aria-hidden="true" />
                Arsip
              </span>
            ) : (
              <span className="inline-flex rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                Tayang
              </span>
            )}
            {row.isWeeklyBulletin && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                <Sparkles className="size-3" aria-hidden="true" />
                Buletin
              </span>
            )}
          </div>
        ),
      },
      {
        id: "metrics",
        header: "Dibaca / Rating",
        align: "right",
        numeric: true,
        render: (row) => (
          <span className="text-xs text-muted-foreground">
            {row.readCount.toLocaleString("id-ID")} ·{" "}
            {row.ratingAvg > 0 ? row.ratingAvg.toFixed(1) : "-"}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) =>
          canManage ? (
            <button
              type="button"
              onClick={() => openEditor(row)}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
            >
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              Kelola
            </button>
          ) : null,
      },
    ],
    [canManage],
  );

  const summary = summaryQuery.data;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-serif text-xl font-bold text-foreground">
            Katalog Buku &amp; Buletin Mingguan
          </h2>
          <p className="text-sm text-muted-foreground">
            Kelola katalog buku digital lintas penerbit, atur sorotan Buletin
            Mingguan, dan arsipkan judul bermasalah.
          </p>
        </div>

        <Link
          to="/p/$slug/studio"
          params={{ slug: "anzabook" }}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted shrink-0"
        >
          <BookOpen className="size-4" aria-hidden="true" />
          Studio Redaksi AnzaBook
          <ExternalLink className="size-3.5 opacity-70" aria-hidden="true" />
        </Link>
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

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: "Total Buku", value: summary?.totalBooks ?? "-" },
          { label: "Gratis Terbuka", value: summary?.freeOpenCount ?? "-" },
          { label: "Nakama", value: summary?.nakamaCount ?? "-" },
          { label: "Beli Putus", value: summary?.singlePurchaseCount ?? "-" },
          {
            label: "Buletin Mingguan",
            value: summary?.weeklyBulletinCount ?? "-",
          },
          { label: "Terarsip", value: summary?.archivedCount ?? "-" },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3.5"
          >
            <p className="text-[11px] text-muted-foreground">{card.label}</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          className="flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          {(
            [
              { value: "all", label: "Semua" },
              { value: "active", label: "Tayang" },
              { value: "bulletin", label: "Buletin Mingguan" },
              { value: "archived", label: "Terarsip" },
              { value: "orphan", label: "Tanpa Penerbit" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={status === tab.value}
              onClick={() => {
                setStatus(tab.value);
                setOffset(0);
              }}
              className={`min-h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold cursor-pointer ${
                status === tab.value
                  ? "bg-foreground text-background"
                  : "border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Filter skema distribusi"
            value={policy}
            onChange={(e) => {
              setPolicy(e.target.value as typeof policy);
              setOffset(0);
            }}
            className="min-h-9 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium"
          >
            <option value="all">Semua Skema</option>
            <option value="free_open">Gratis Terbuka</option>
            <option value="nakama_subscription">Langganan Nakama</option>
            <option value="single_purchase">Beli Putus</option>
          </select>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSubmittedSearch(searchInput.trim());
              setOffset(0);
            }}
            className="flex items-center gap-1.5"
          >
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Cari judul/penulis..."
                aria-label="Cari buku"
                className="min-h-9 w-44 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] pl-8 pr-2.5 text-xs"
              />
            </div>
            <button
              type="submit"
              className="min-h-9 rounded-xl bg-foreground px-3 text-xs font-semibold text-background cursor-pointer"
            >
              Cari
            </button>
          </form>
        </div>
      </div>

      <AdminDataTable
        caption="Katalog buku digital AnzaBook"
        columns={columns}
        rows={booksQuery.data?.data ?? []}
        getRowKey={(row) => row.id}
        isLoading={booksQuery.isLoading}
        emptyTitle="Tidak ada buku yang cocok"
        pagination={
          booksQuery.data
            ? {
                total: booksQuery.data.meta.total,
                limit: booksQuery.data.meta.limit,
                offset: booksQuery.data.meta.offset,
                onOffsetChange: setOffset,
              }
            : undefined
        }
      />

      <dialog
        ref={dialogRef}
        onCancel={(e) => {
          e.preventDefault();
          setEditingBook(null);
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) setEditingBook(null);
        }}
        className="m-auto w-[min(94vw,500px)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        {editingBook && (
          <form onSubmit={handleSaveBook} className="p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-serif text-lg font-bold">
                  Kelola Buku Digital
                </h3>
                <p className="text-xs text-muted-foreground">
                  {editingBook.title} · {editingBook.author}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingBook(null)}
                aria-label="Tutup dialog"
                className="p-1 cursor-pointer"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="edit-policy"
                  className="block text-xs font-semibold mb-1"
                >
                  Skema Distribusi
                </label>
                <select
                  id="edit-policy"
                  value={editPolicy}
                  onChange={(e) =>
                    setEditPolicy(e.target.value as BookDistributionModel)
                  }
                  className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs"
                >
                  <option value="free_open">Gratis Terbuka</option>
                  <option value="nakama_subscription">Langganan Nakama</option>
                  <option value="single_purchase">Beli Putus Satuan</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="edit-price"
                  className="block text-xs font-semibold mb-1"
                >
                  Harga Beli Putus (IDR)
                </label>
                <input
                  id="edit-price"
                  type="number"
                  min={0}
                  value={editPrice}
                  onChange={(e) => setEditPrice(e.target.value)}
                  placeholder="Kosongkan jika bukan beli putus"
                  className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="edit-cosplit"
                className="block text-xs font-semibold mb-1"
              >
                Porsi Auto Co-Split Penulis (%, opsional)
              </label>
              <input
                id="edit-cosplit"
                type="number"
                step="0.5"
                min={0}
                max={100}
                value={editCoSplitPct}
                onChange={(e) => setEditCoSplitPct(e.target.value)}
                placeholder="Kosongkan untuk default ke dompet penerbit"
                className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-mono tabular-nums"
              />
            </div>

            <div className="flex flex-wrap gap-4 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editBulletin}
                  onChange={(e) => setEditBulletin(e.target.checked)}
                />
                <span className="font-semibold">Sorotan Buletin Mingguan</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer text-red-700 dark:text-red-300">
                <input
                  type="checkbox"
                  checked={editArchived}
                  onChange={(e) => setEditArchived(e.target.checked)}
                />
                <span className="font-semibold">Arsipkan / Takedown</span>
              </label>
            </div>

            {editBulletin && (
              <div>
                <label
                  htmlFor="edit-excerpt"
                  className="block text-xs font-semibold mb-1"
                >
                  Ringkasan Buletin Mingguan
                </label>
                <textarea
                  id="edit-excerpt"
                  rows={2}
                  value={editExcerpt}
                  onChange={(e) => setEditExcerpt(e.target.value)}
                  placeholder="Teks pengantar singkat untuk halaman utama..."
                  className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-xs"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="edit-reason"
                className="block text-xs font-semibold mb-1"
              >
                Alasan perubahan (wajib, minimal 5 karakter)
              </label>
              <textarea
                id="edit-reason"
                rows={2}
                required
                minLength={5}
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Catat konteks kurasi atau koreksi kebijakan..."
                className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-xs"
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
                onClick={() => setEditingBook(null)}
                className="min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={updateBookMutation.isPending}
                className="min-h-10 rounded-xl bg-foreground px-4 text-xs font-semibold text-background cursor-pointer disabled:opacity-50"
              >
                {updateBookMutation.isPending ? "Menyimpan..." : "Simpan"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
