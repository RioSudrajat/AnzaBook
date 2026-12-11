import type { ReactNode } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  RefreshCw,
} from "lucide-react";

export type AdminTableColumn<T> = {
  id: string;
  header: string;
  align?: "left" | "right";
  numeric?: boolean;
  sortable?: boolean;
  render: (row: T) => ReactNode;
};

type AdminDataTableProps<T> = {
  caption: string;
  columns: ReadonlyArray<AdminTableColumn<T>>;
  rows: ReadonlyArray<T>;
  getRowKey: (row: T) => string;
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  sortBy?: string;
  sortDir?: "asc" | "desc";
  onSortChange?: (columnId: string) => void;
  onRowClick?: (row: T) => void;
  pagination?: {
    total: number;
    limit: number;
    offset: number;
    onOffsetChange: (nextOffset: number) => void;
  };
};

export function AdminDataTable<T>({
  caption,
  columns,
  rows,
  getRowKey,
  isLoading = false,
  isError = false,
  errorMessage = "Data gagal dimuat dari server. Periksa koneksi lalu coba lagi.",
  onRetry,
  emptyTitle = "Belum ada data",
  emptyDescription = "Coba ubah filter atau kata kunci pencarian.",
  sortBy,
  sortDir = "desc",
  onSortChange,
  onRowClick,
  pagination,
}: AdminDataTableProps<T>) {
  const startItem = pagination
    ? Math.min(pagination.offset + 1, pagination.total)
    : 0;
  const endItem = pagination
    ? Math.min(pagination.offset + rows.length, pagination.total)
    : 0;

  const activeSortColumn = sortBy
    ? columns.find((col) => col.id === sortBy)
    : undefined;
  const sortAnnouncement = activeSortColumn
    ? `Tabel diurutkan berdasarkan ${activeSortColumn.header} secara ${sortDir === "asc" ? "menaik" : "menurun"}.`
    : "";

  return (
    <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] overflow-hidden">
      <div role="status" aria-live="polite" className="sr-only">
        {sortAnnouncement}
      </div>
      <div
        role="region"
        aria-label={caption}
        tabIndex={0}
        className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-ring"
      >
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 z-10 border-b border-[var(--color-rule)] bg-[var(--color-paper)] text-xs font-semibold text-muted-foreground">
            <tr>
              {columns.map((col) => {
                const isSorted = sortBy === col.id;
                const ariaSort = col.sortable
                  ? isSorted
                    ? sortDir === "asc"
                      ? "ascending"
                      : "descending"
                    : "none"
                  : undefined;

                return (
                  <th
                    key={col.id}
                    scope="col"
                    aria-sort={ariaSort}
                    className={`px-4 py-3 whitespace-nowrap ${
                      col.align === "right" ? "text-right" : "text-left"
                    }`}
                  >
                    {col.sortable && onSortChange ? (
                      <button
                        type="button"
                        onClick={() => onSortChange(col.id)}
                        className="inline-flex min-h-11 -my-2 items-center gap-1.5 rounded-lg px-1 -mx-1 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
                      >
                        <span>{col.header}</span>
                        {isSorted ? (
                          sortDir === "asc" ? (
                            <ArrowUp className="size-3.5" aria-hidden="true" />
                          ) : (
                            <ArrowDown
                              className="size-3.5"
                              aria-hidden="true"
                            />
                          )
                        ) : (
                          <ArrowUpDown
                            className="size-3.5 opacity-60"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-[var(--color-rule)]">
            {isLoading ? (
              Array.from({ length: 5 }).map((_, idx) => (
                <tr key={`skeleton-${idx}`}>
                  {columns.map((col) => (
                    <td
                      key={col.id}
                      className={`px-4 py-3.5 ${
                        col.align === "right" ? "text-right" : "text-left"
                      }`}
                    >
                      <div
                        className={`h-4 w-24 animate-pulse motion-reduce:animate-none rounded bg-muted ${
                          col.align === "right" ? "ml-auto" : ""
                        }`}
                      />
                    </td>
                  ))}
                </tr>
              ))
            ) : isError ? (
              <tr>
                <td colSpan={columns.length} className="px-6 py-10 text-center">
                  <div className="mx-auto max-w-sm space-y-2.5">
                    <AlertCircle
                      className="mx-auto size-6 text-destructive"
                      aria-hidden="true"
                    />
                    <p className="text-sm font-semibold text-foreground">
                      Gagal Memuat Data
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {errorMessage}
                    </p>
                    {onRetry && (
                      <button
                        type="button"
                        onClick={onRetry}
                        className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
                      >
                        <RefreshCw className="size-3.5" aria-hidden="true" />
                        <span>Coba Lagi</span>
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-6 py-12 text-center space-y-1"
                >
                  <p className="text-sm font-semibold text-foreground">
                    {emptyTitle}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {emptyDescription}
                  </p>
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={getRowKey(row)}
                  tabIndex={onRowClick ? 0 : undefined}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  onKeyDown={
                    onRowClick
                      ? (e) => {
                          if (
                            (e.key === "Enter" || e.key === " ") &&
                            e.target === e.currentTarget
                          ) {
                            e.preventDefault();
                            onRowClick(row);
                          }
                        }
                      : undefined
                  }
                  className={`transition-colors ${
                    onRowClick
                      ? "hover:bg-muted/40 focus-visible:bg-muted/50 cursor-pointer"
                      : "hover:bg-muted/20"
                  }`}
                >
                  {columns.map((col) => (
                    <td
                      key={col.id}
                      className={`px-4 py-3 align-middle ${
                        col.align === "right" ? "text-right" : "text-left"
                      } ${col.numeric ? "font-mono tabular-nums" : ""}`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {pagination && pagination.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-rule)] bg-[var(--color-paper)] px-4 py-2.5 text-xs text-muted-foreground">
          <p className="font-mono tabular-nums">
            Menampilkan {startItem}–{endItem} dari {pagination.total} data
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pagination.offset <= 0}
              onClick={() =>
                pagination.onOffsetChange(
                  Math.max(0, pagination.offset - pagination.limit),
                )
              }
              className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={
                pagination.offset + pagination.limit >= pagination.total
              }
              onClick={() =>
                pagination.onOffsetChange(pagination.offset + pagination.limit)
              }
              className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              Berikutnya
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
