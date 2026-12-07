import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  CheckCircle2,
  Crown,
  Search,
  ShieldAlert,
  UserCheck,
  UserX,
} from "lucide-react";
import {
  formatStaffRolesSummary,
  hasStaffAccess,
} from "@starter/shared/permissions";
import type { AdminUserListItemDto } from "@starter/shared/types";
import type { AdminUsersFilter } from "@starter/shared/validators/admin";
import { useAdminUsers } from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";

const FILTER_OPTIONS: ReadonlyArray<{
  value: AdminUsersFilter;
  label: string;
}> = [
  { value: "all", label: "Semua" },
  { value: "nakama_active", label: "Nakama Aktif" },
  { value: "verified_author", label: "Penulis Resmi" },
  { value: "partner_manager", label: "Pengurus Mitra" },
  { value: "drm_suspended", label: "Dibekukan DRM" },
  { value: "banned", label: "Akun Dibatasi" },
  { value: "email_unverified", label: "Email Belum Verifikasi" },
];

const PAGE_LIMIT = 25;

function formatShortDate(iso: string | null): string {
  if (!iso) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || "U";
}

export function AdminUsersView({
  initialSearch = "",
}: {
  initialSearch?: string;
} = {}) {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<AdminUsersFilter>("all");
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [submittedSearch, setSubmittedSearch] = useState(initialSearch);
  const [offset, setOffset] = useState(0);

  const usersQuery = useAdminUsers({
    filter,
    search: submittedSearch || undefined,
    limit: PAGE_LIMIT,
    offset,
  });

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittedSearch(searchInput.trim());
    setOffset(0);
  };

  const handleFilterChange = (next: AdminUsersFilter) => {
    setFilter(next);
    setOffset(0);
  };

  const columns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminUserListItemDto>>
  >(
    () => [
      {
        id: "user",
        header: "Pengguna",
        render: (row) => (
          <div className="flex items-center gap-3 min-w-[210px]">
            {row.image ? (
              <img
                src={row.image}
                alt={row.name}
                className="size-9 rounded-full object-cover border border-[var(--color-rule)] shrink-0"
              />
            ) : (
              <div className="size-9 rounded-full bg-muted border border-[var(--color-rule)] flex items-center justify-center text-xs font-semibold text-foreground shrink-0">
                {getInitials(row.name)}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-foreground truncate max-w-[180px]">
                  {row.name}
                </span>
                {row.emailVerified ? (
                  <CheckCircle2
                    className="size-3.5 text-emerald-600 shrink-0"
                    aria-label="Email terverifikasi"
                  />
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground truncate max-w-[220px]">
                {row.username ? `@${row.username} · ` : ""}
                {row.email}
              </p>
            </div>
          </div>
        ),
      },
      {
        id: "membership",
        header: "Keanggotaan",
        render: (row) =>
          row.isNakamaActive ? (
            <div className="space-y-0.5">
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                <Crown className="size-3" aria-hidden="true" />
                Nakama Aktif
              </span>
              <p className="text-[11px] text-muted-foreground font-mono tabular-nums">
                s.d. {formatShortDate(row.nakamaExpiresAt)}
              </p>
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">Reguler</span>
          ),
      },
      {
        id: "ecosystem",
        header: "Peran Ekosistem",
        render: (row) => (
          <div className="flex flex-wrap gap-1.5">
            {hasStaffAccess(row.role) && (
              <span className="inline-flex items-center rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 text-[11px] font-semibold text-foreground">
                {formatStaffRolesSummary(row.role)}
              </span>
            )}
            {row.authorStatus === "verified" && (
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <UserCheck className="size-3" aria-hidden="true" />
                Penulis Resmi
              </span>
            )}
            {row.isPartnerManager && (
              <span className="inline-flex items-center rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300">
                Pengurus Mitra
              </span>
            )}
            {!hasStaffAccess(row.role) &&
              row.authorStatus !== "verified" &&
              !row.isPartnerManager && (
                <span className="text-xs text-muted-foreground">Pembaca</span>
              )}
          </div>
        ),
      },
      {
        id: "status",
        header: "Status Akun",
        render: (row) => (
          <div className="flex flex-wrap gap-1.5">
            {row.banned && (
              <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/10 px-2.5 py-0.5 text-xs font-semibold text-red-700 dark:text-red-300">
                <UserX className="size-3" aria-hidden="true" />
                Dibatasi
              </span>
            )}
            {row.isDrmSuspended && (
              <span className="inline-flex items-center gap-1 rounded-full border border-orange-500/30 bg-orange-500/10 px-2.5 py-0.5 text-xs font-semibold text-orange-700 dark:text-orange-300">
                <ShieldAlert className="size-3" aria-hidden="true" />
                Beku DRM
              </span>
            )}
            {!row.emailVerified && (
              <span className="inline-flex items-center rounded-full border border-[var(--color-rule)] bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                Belum Verifikasi
              </span>
            )}
            {!row.banned && !row.isDrmSuspended && row.emailVerified && (
              <span className="inline-flex items-center rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                Normal
              </span>
            )}
          </div>
        ),
      },
      {
        id: "joined",
        header: "Bergabung",
        align: "right",
        numeric: true,
        render: (row) => (
          <span className="text-xs text-muted-foreground whitespace-nowrap">
            {formatShortDate(row.createdAt)}
          </span>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-serif text-xl font-bold text-foreground">
            Pengguna &amp; Pelanggan
          </h2>
          <p className="text-sm text-muted-foreground">
            Cari pembaca, periksa keanggotaan Nakama, riwayat order, dan kelola
            keamanan akun dalam satu tempat.
          </p>
        </div>

        <form
          onSubmit={handleSearchSubmit}
          className="flex w-full sm:w-auto items-center gap-2"
        >
          <div className="relative flex-1 sm:w-72">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari nama, email, atau username..."
              aria-label="Cari pengguna"
              className="w-full min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
            />
          </div>
          <button
            type="submit"
            className="min-h-10 rounded-xl bg-foreground px-4 text-sm font-semibold text-background hover:opacity-90 cursor-pointer shrink-0"
          >
            Cari
          </button>
        </form>
      </div>

      <div
        role="tablist"
        aria-label="Filter direktori pengguna"
        className="flex items-center gap-1.5 overflow-x-auto pb-1"
      >
        {FILTER_OPTIONS.map((opt) => {
          const active = filter === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleFilterChange(opt.value)}
              className={`min-h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? "bg-foreground text-background"
                  : "border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-muted-foreground hover:text-foreground"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {usersQuery.isError ? (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-5 text-sm text-red-700 dark:text-red-300">
          Gagal memuat daftar pengguna. Muat ulang halaman atau coba lagi
          beberapa saat lagi.
        </div>
      ) : (
        <AdminDataTable
          caption="Direktori pengguna AnzaBook"
          columns={columns}
          rows={usersQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={usersQuery.isLoading}
          emptyTitle="Tidak ada pengguna yang cocok"
          emptyDescription="Coba ganti filter atau gunakan kata kunci nama, email, atau username lain."
          onRowClick={(row) => {
            void navigate({
              to: "/admin/users/$userId",
              params: { userId: row.id },
            });
          }}
          pagination={
            usersQuery.data
              ? {
                  total: usersQuery.data.meta.total,
                  limit: usersQuery.data.meta.limit,
                  offset: usersQuery.data.meta.offset,
                  onOffsetChange: setOffset,
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
