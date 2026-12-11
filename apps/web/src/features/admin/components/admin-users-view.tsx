import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Crown,
  RefreshCw,
  Search,
  ShieldAlert,
  UserCheck,
  Users,
  UserX,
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
import {
  formatStaffRolesSummary,
  hasStaffAccess,
} from "@starter/shared/permissions";
import type { AdminUserListItemDto } from "@starter/shared/types";
import type {
  AdminUsersFilter,
  AdminUsersSortBy,
  AdminUsersSortDir,
} from "@starter/shared/validators/admin";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  formatAxisShortDate,
  formatShortIdDate,
} from "../admin-user-formatters";
import { useAdminUsers, useAdminUsersSummary } from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";

const PAGE_LIMIT = 25;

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

const ACQUISITION_CHART_CONFIG = {
  verifiedSignups: {
    label: "Pendaftar Terverifikasi",
    color: "var(--color-green)",
  },
  unverifiedSignups: {
    label: "Belum Verifikasi Email",
    color: "var(--color-accent)",
  },
  nakamaActivations: {
    label: "Aktivasi Nakama Baru",
    color: "var(--color-water)",
  },
} satisfies ChartConfig;

const SEGMENT_CHART_CONFIG = {
  count: {
    label: "Jumlah Akun",
    color: "var(--color-accent-text)",
  },
} satisfies ChartConfig;

const COLUMN_TO_SORT_BY: Record<string, AdminUsersSortBy> = {
  user: "name",
  membership: "nakama_expires_at",
  joined: "created_at",
};

const SORT_BY_TO_COLUMN: Record<AdminUsersSortBy, string> = {
  name: "user",
  nakama_expires_at: "membership",
  created_at: "joined",
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || "U";
}

function formatPercent(part: number, total: number): string {
  if (total <= 0) return "0%";
  return `${Math.round((part / total) * 100)}%`;
}

export type AdminUsersSearchState = {
  q: string;
  filter: AdminUsersFilter;
  sortBy: AdminUsersSortBy;
  sortDir: AdminUsersSortDir;
  offset: number;
  range: "14d" | "30d";
};

export function AdminUsersView({ search }: { search: AdminUsersSearchState }) {
  const navigate = useNavigate();
  const [searchInput, setSearchInput] = useState(search.q);
  const [prevUrlQuery, setPrevUrlQuery] = useState(search.q);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const isFirstRenderRef = useRef(true);

  if (prevUrlQuery !== search.q) {
    setPrevUrlQuery(search.q);
    setSearchInput(search.q);
  }

  const updateSearch = (
    patch: Partial<AdminUsersSearchState>,
    options: { replace?: boolean } = {},
  ) => {
    const next: AdminUsersSearchState = { ...search, ...patch };
    void navigate({
      to: "/admin/users",
      search: {
        q: next.q.trim() || undefined,
        filter: next.filter === "all" ? undefined : next.filter,
        sortBy: next.sortBy === "created_at" ? undefined : next.sortBy,
        sortDir:
          next.sortBy === "created_at" && next.sortDir === "desc"
            ? undefined
            : next.sortDir,
        offset: next.offset > 0 ? next.offset : undefined,
        range: next.range === "30d" ? undefined : next.range,
      },
      replace: options.replace ?? false,
      resetScroll: false,
    });
  };

  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    const trimmed = searchInput.trim();
    if (trimmed === search.q.trim()) return;
    const timer = window.setTimeout(() => {
      updateSearch({ q: trimmed, offset: 0 }, { replace: true });
    }, 300);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const usersQuery = useAdminUsers({
    filter: search.filter,
    search: search.q.trim() || undefined,
    sortBy: search.sortBy,
    sortDir: search.sortDir,
    limit: PAGE_LIMIT,
    offset: search.offset,
  });

  const summaryQuery = useAdminUsersSummary(search.range);
  const counts = summaryQuery.data?.counts;

  const filterBadgeCounts: Partial<Record<AdminUsersFilter, number>> = counts
    ? {
        all: counts.all,
        nakama_active: counts.nakamaActive,
        verified_author: counts.verifiedAuthor,
        partner_manager: counts.partnerManager,
        drm_suspended: counts.drmSuspended,
        banned: counts.banned,
        email_unverified: counts.emailUnverified,
      }
    : {};

  const attentionCount = counts
    ? counts.emailUnverified + counts.drmSuspended + counts.banned
    : 0;

  const attentionDefaultFilter: AdminUsersFilter = counts
    ? counts.banned > 0
      ? "banned"
      : counts.drmSuspended > 0
        ? "drm_suspended"
        : "email_unverified"
    : "email_unverified";

  const segmentBars = useMemo(() => {
    if (!counts) return [];
    const regularCount = Math.max(0, counts.all - counts.nakamaActive);
    return [
      {
        label: "Reguler",
        filter: "all" as AdminUsersFilter,
        count: regularCount,
        fill: "var(--color-muted)",
      },
      {
        label: "Nakama Aktif",
        filter: "nakama_active" as AdminUsersFilter,
        count: counts.nakamaActive,
        fill: "var(--color-accent)",
      },
      {
        label: "Penulis Resmi",
        filter: "verified_author" as AdminUsersFilter,
        count: counts.verifiedAuthor,
        fill: "var(--color-green)",
      },
      {
        label: "Pengurus Mitra",
        filter: "partner_manager" as AdminUsersFilter,
        count: counts.partnerManager,
        fill: "var(--color-water)",
      },
      {
        label: "Belum Verifikasi",
        filter: "email_unverified" as AdminUsersFilter,
        count: counts.emailUnverified,
        fill: "var(--color-accent-text)",
      },
      {
        label: "Beku DRM",
        filter: "drm_suspended" as AdminUsersFilter,
        count: counts.drmSuspended,
        fill: "var(--color-error)",
      },
      {
        label: "Dibatasi",
        filter: "banned" as AdminUsersFilter,
        count: counts.banned,
        fill: "var(--color-error)",
      },
    ];
  }, [counts]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateSearch({ q: searchInput.trim(), offset: 0 });
  };

  const handleFilterChange = (next: AdminUsersFilter) => {
    updateSearch({ filter: next, offset: 0 });
  };

  const handleSortChange = (columnId: string) => {
    const nextSortBy = COLUMN_TO_SORT_BY[columnId];
    if (!nextSortBy) return;
    if (search.sortBy === nextSortBy) {
      updateSearch({
        sortDir: search.sortDir === "asc" ? "desc" : "asc",
        offset: 0,
      });
    } else {
      updateSearch({
        sortBy: nextSortBy,
        sortDir: nextSortBy === "name" ? "asc" : "desc",
        offset: 0,
      });
    }
  };

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    const len = FILTER_OPTIONS.length;
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % len;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + len) % len;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = len - 1;

    if (nextIdx === null) return;
    e.preventDefault();
    const targetOption = FILTER_OPTIONS[nextIdx];
    const targetButton = tabRefs.current[nextIdx];
    if (targetOption) {
      handleFilterChange(targetOption.value);
    }
    targetButton?.focus();
    targetButton?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  const columns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminUserListItemDto>>
  >(
    () => [
      {
        id: "user",
        header: "Pengguna",
        sortable: true,
        render: (row) => (
          <div className="flex items-center gap-3 min-w-[210px]">
            {row.image ? (
              <img
                src={row.image}
                alt={row.name}
                className="size-9 rounded-full object-cover border border-[var(--color-rule)] shrink-0"
              />
            ) : (
              <div className="size-9 rounded-full bg-[var(--color-paper-3)] border border-[var(--color-rule)] flex items-center justify-center text-xs font-semibold text-foreground shrink-0">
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
                    className="size-3.5 text-[var(--color-green)] shrink-0"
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
        sortable: true,
        render: (row) =>
          row.isNakamaActive ? (
            <div className="space-y-0.5">
              <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-accent)]/35 bg-[var(--color-accent-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--color-ink)]">
                <Crown
                  className="size-3 text-[var(--color-accent-text)]"
                  aria-hidden="true"
                />
                Nakama Aktif
              </span>
              <p className="text-[11px] text-muted-foreground font-mono tabular-nums">
                s.d. {formatShortIdDate(row.nakamaExpiresAt)}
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
              <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-green)]/35 bg-[var(--color-green-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-ink)]">
                <UserCheck
                  className="size-3 text-[var(--color-green)]"
                  aria-hidden="true"
                />
                Penulis Resmi
              </span>
            )}
            {row.isPartnerManager && (
              <span className="inline-flex items-center rounded-md border border-[var(--color-water)]/35 bg-[var(--color-water-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-ink)]">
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
              <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--color-ink)]">
                <UserX
                  className="size-3 text-[var(--color-error)]"
                  aria-hidden="true"
                />
                Dibatasi
              </span>
            )}
            {row.isDrmSuspended && (
              <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-error)]/35 bg-[var(--color-accent-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--color-ink)]">
                <ShieldAlert
                  className="size-3 text-[var(--color-error)]"
                  aria-hidden="true"
                />
                Beku DRM
              </span>
            )}
            {!row.emailVerified && (
              <span className="inline-flex items-center rounded-md border border-[var(--color-rule)] bg-[var(--color-paper-3)] px-2 py-0.5 text-xs font-medium text-muted-foreground">
                Belum Verifikasi
              </span>
            )}
            {!row.banned && !row.isDrmSuspended && row.emailVerified && (
              <span className="inline-flex items-center rounded-md border border-[var(--color-green)]/30 bg-[var(--color-green-soft)] px-2 py-0.5 text-xs font-medium text-[var(--color-ink)]">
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
        sortable: true,
        render: (row) => (
          <span className="text-xs text-muted-foreground whitespace-nowrap">
            {formatShortIdDate(row.createdAt)}
          </span>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-5">
      {/* Operational Toolbar & Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground max-w-xl">
          Kelola direktori pembaca, pantau konversi keanggotaan Nakama, dan
          tangani pemulihan akun maupun keamanan perangkat.
        </p>

        <form
          onSubmit={handleSearchSubmit}
          className="flex w-full sm:w-auto items-center gap-2"
        >
          <div className="relative flex-1 sm:w-80">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari nama, email, atau @username…"
              aria-label="Cari pengguna berdasarkan nama, email, atau username"
              className="w-full min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] pl-10 pr-11 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  updateSearch({ q: "", offset: 0 });
                }}
                aria-label="Hapus kata kunci pencarian"
                className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex size-11 items-center justify-center rounded-r-xl text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="min-h-11 rounded-xl bg-foreground px-4 text-sm font-semibold text-background hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring cursor-pointer shrink-0"
          >
            Cari
          </button>
        </form>
      </div>

      {/* U0: Strip 4 Kartu KPI Operasional (Klik = Filter Cepat) */}
      <section
        aria-label="Ringkasan KPI pengguna"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"
      >
        <button
          type="button"
          onClick={() => handleFilterChange("all")}
          className={`rounded-2xl border p-4 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
            search.filter === "all"
              ? "border-[var(--color-accent)] bg-[var(--color-paper-2)]"
              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-foreground/40"
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Total Pembaca</span>
            <Users className="size-4 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-foreground">
            {counts ? counts.all.toLocaleString("id-ID") : "—"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground font-mono tabular-nums">
            {counts
              ? `+${counts.newLast30d.toLocaleString("id-ID")} baru 30 hari`
              : "Memuat ringkasan…"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => handleFilterChange("nakama_active")}
          className={`rounded-2xl border p-4 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
            search.filter === "nakama_active"
              ? "border-[var(--color-accent)] bg-[var(--color-paper-2)]"
              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-foreground/40"
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Member Nakama Aktif</span>
            <Crown
              className="size-4 shrink-0 text-[var(--color-accent-text)]"
              aria-hidden="true"
            />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
              {counts ? counts.nakamaActive.toLocaleString("id-ID") : "—"}
            </p>
            {counts && (
              <span className="font-mono text-xs tabular-nums text-[var(--color-accent-text)]">
                {formatPercent(counts.nakamaActive, counts.all)}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground font-mono tabular-nums">
            {counts
              ? `${counts.nakamaExpiring7d.toLocaleString("id-ID")} segera habis ≤ 7 hari`
              : "Memuat ringkasan…"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => handleFilterChange("verified_author")}
          className={`rounded-2xl border p-4 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
            search.filter === "verified_author" ||
            search.filter === "partner_manager"
              ? "border-[var(--color-accent)] bg-[var(--color-paper-2)]"
              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-foreground/40"
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Penulis Resmi</span>
            <UserCheck
              className="size-4 shrink-0 text-[var(--color-green)]"
              aria-hidden="true"
            />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-foreground">
            {counts ? counts.verifiedAuthor.toLocaleString("id-ID") : "—"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground font-mono tabular-nums">
            {counts
              ? `${counts.partnerManager.toLocaleString("id-ID")} pengurus mitra ekosistem`
              : "Memuat ringkasan…"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => handleFilterChange(attentionDefaultFilter)}
          className={`rounded-2xl border p-4 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
            search.filter === "email_unverified" ||
            search.filter === "drm_suspended" ||
            search.filter === "banned"
              ? "border-[var(--color-accent)] bg-[var(--color-paper-2)]"
              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-foreground/40"
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Perlu Tindak Lanjut</span>
            <AlertTriangle
              className="size-4 shrink-0 text-[var(--color-error)]"
              aria-hidden="true"
            />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-foreground">
            {counts ? attentionCount.toLocaleString("id-ID") : "—"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground font-mono tabular-nums">
            {counts
              ? `${counts.emailUnverified} belum verif · ${counts.drmSuspended} DRM · ${counts.banned} ban`
              : "Memuat ringkasan…"}
          </p>
        </button>
      </section>

      {/* U1 & U2: Panel Ringkasan Visual Analitik (Collapsible) */}
      <details
        open
        className="group rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]"
      >
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-sm font-semibold text-foreground select-none focus-visible:outline-2 focus-visible:outline-ring rounded-2xl">
          <span className="inline-flex items-center gap-2">
            <BarChart3
              className="size-4 text-[var(--color-accent-text)]"
              aria-hidden="true"
            />
            <span>Analitik Akuisisi &amp; Kesehatan Segmen</span>
          </span>
          <ChevronDown
            className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>

        <div className="border-t border-[var(--color-rule)] p-5">
          {summaryQuery.isError ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-error)]/35 bg-[var(--color-error-soft)] px-4 py-3 text-xs text-[var(--color-ink)]">
              <span>Gagal memuat grafik ringkasan pengguna.</span>
              <button
                type="button"
                onClick={() => void summaryQuery.refetch()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                Coba Lagi
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Chart U1: Tren Akuisisi & Aktivasi Nakama */}
              <figure
                aria-label="Grafik tren pendaftaran terverifikasi, belum verifikasi, dan aktivasi Nakama harian"
                className="lg:col-span-7 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <figcaption className="text-sm font-semibold text-foreground">
                      Tren Akuisisi &amp; Aktivasi Nakama
                    </figcaption>
                    <p className="text-xs text-muted-foreground">
                      Pantau rasio verifikasi email harian dan konversi Nakama
                      (WIB).
                    </p>
                  </div>
                  <div
                    role="group"
                    aria-label="Rentang waktu grafik akuisisi"
                    className="inline-flex rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-0.5"
                  >
                    {(["14d", "30d"] as const).map((r) => {
                      const active = search.range === r;
                      return (
                        <button
                          key={r}
                          type="button"
                          aria-pressed={active}
                          onClick={() => updateSearch({ range: r })}
                          className={`min-h-11 rounded-lg px-3 text-xs font-semibold cursor-pointer transition-colors ${
                            active
                              ? "bg-foreground text-background"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {r === "14d" ? "14 Hari" : "30 Hari"}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {summaryQuery.isLoading ? (
                  <div className="h-56 w-full animate-pulse motion-reduce:animate-none rounded-xl bg-muted" />
                ) : (
                  <ChartContainer
                    config={ACQUISITION_CHART_CONFIG}
                    className="h-56 w-full aspect-auto"
                  >
                    <ComposedChart
                      data={summaryQuery.data?.acquisitionSeries ?? []}
                      margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tickFormatter={formatAxisShortDate}
                        tickLine={false}
                        axisLine={false}
                        minTickGap={24}
                        fontSize={11}
                      />
                      <YAxis
                        allowDecimals={false}
                        tickLine={false}
                        axisLine={false}
                        fontSize={11}
                      />
                      <ChartTooltip
                        content={
                          <ChartTooltipContent
                            className="min-w-52 gap-2"
                            labelFormatter={(value) =>
                              typeof value === "string"
                                ? `${formatAxisShortDate(value)} (WIB)`
                                : String(value ?? "")
                            }
                          />
                        }
                      />
                      <Bar
                        dataKey="verifiedSignups"
                        stackId="signups"
                        fill="var(--color-verifiedSignups)"
                        radius={[0, 0, 0, 0]}
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="unverifiedSignups"
                        stackId="signups"
                        fill="var(--color-unverifiedSignups)"
                        radius={[4, 4, 0, 0]}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="nakamaActivations"
                        stroke="var(--color-nakamaActivations)"
                        strokeWidth={2}
                        dot={false}
                        isAnimationActive={false}
                      />
                    </ComposedChart>
                  </ChartContainer>
                )}

                <div className="flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="size-2.5 rounded-xs"
                      style={{ backgroundColor: "var(--color-green)" }}
                    />
                    Terverifikasi
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="size-2.5 rounded-xs"
                      style={{ backgroundColor: "var(--color-accent)" }}
                    />
                    Belum Verifikasi
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="h-0.5 w-3"
                      style={{ backgroundColor: "var(--color-water)" }}
                    />
                    Aktivasi Nakama
                  </span>
                </div>
              </figure>

              {/* Chart U2: Komposisi Segmen & Kesehatan Akun (Klik Bar = Filter) */}
              <figure
                aria-label="Grafik distribusi segmen dan kesehatan akun pengguna AnzaBook"
                className="lg:col-span-5 space-y-3 lg:border-l lg:border-[var(--color-rule)] lg:pl-6"
              >
                <div>
                  <figcaption className="text-sm font-semibold text-foreground">
                    Komposisi Segmen &amp; Kesehatan Akun
                  </figcaption>
                  <p className="text-xs text-muted-foreground">
                    Klik batang segmen untuk langsung memfilter tabel di bawah.
                  </p>
                </div>

                {summaryQuery.isLoading ? (
                  <div className="h-56 w-full animate-pulse motion-reduce:animate-none rounded-xl bg-muted" />
                ) : (
                  <ChartContainer
                    config={SEGMENT_CHART_CONFIG}
                    className="h-56 w-full aspect-auto"
                  >
                    <BarChart
                      data={segmentBars}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tickLine={false}
                        axisLine={false}
                        fontSize={11}
                      />
                      <YAxis
                        type="category"
                        dataKey="label"
                        width={96}
                        tickLine={false}
                        axisLine={false}
                        fontSize={11}
                      />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Bar
                        dataKey="count"
                        radius={[0, 4, 4, 0]}
                        isAnimationActive={false}
                        className="cursor-pointer"
                        onClick={(entry) => {
                          const clicked = entry?.payload as
                            { filter?: AdminUsersFilter } | undefined;
                          if (clicked?.filter) {
                            handleFilterChange(clicked.filter);
                          }
                        }}
                      >
                        {segmentBars.map((seg) => (
                          <Cell key={seg.label} fill={seg.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ChartContainer>
                )}
              </figure>
            </div>
          )}
        </div>
      </details>

      {/* Accessible Underline Filter Tabs (WCAG 1.4.1 + Roving TabIndex + 44px Touch Target) */}
      <div className="relative border-b border-[var(--color-rule)]">
        <div
          role="tablist"
          aria-label="Filter direktori pengguna"
          className="flex items-center gap-1 overflow-x-auto scrollbar-none"
        >
          {FILTER_OPTIONS.map((opt, idx) => {
            const active = search.filter === opt.value;
            const badgeCount = filterBadgeCounts[opt.value];
            return (
              <button
                key={opt.value}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={`users-filter-tab-${opt.value}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls="users-directory-panel"
                tabIndex={active ? 0 : -1}
                onClick={() => handleFilterChange(opt.value)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-[3px] px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring cursor-pointer ${
                  active
                    ? "border-[var(--color-accent)] text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <span>{opt.label}</span>
                {badgeCount !== undefined && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                      active
                        ? "bg-[var(--color-accent-soft)] text-[var(--color-ink)]"
                        : "bg-[var(--color-paper-3)] text-muted-foreground"
                    }`}
                  >
                    {badgeCount.toLocaleString("id-ID")}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Directory Table Panel */}
      <div
        id="users-directory-panel"
        role="tabpanel"
        aria-labelledby={`users-filter-tab-${search.filter}`}
      >
        <AdminDataTable
          caption="Direktori pengguna AnzaBook"
          columns={columns}
          rows={usersQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={usersQuery.isLoading}
          isError={usersQuery.isError}
          errorMessage="Gagal memuat daftar pengguna dari server. Periksa koneksi lalu coba lagi."
          onRetry={() => void usersQuery.refetch()}
          emptyTitle="Tidak ada pengguna yang cocok"
          emptyDescription="Coba ganti filter segmen atau gunakan kata kunci nama, email, atau @username lain."
          sortBy={SORT_BY_TO_COLUMN[search.sortBy]}
          sortDir={search.sortDir}
          onSortChange={handleSortChange}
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
                  onOffsetChange: (nextOffset) =>
                    updateSearch({ offset: nextOffset }),
                }
              : undefined
          }
        />
      </div>
    </div>
  );
}
