import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  UserPlus,
  X,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from "recharts";
import {
  DEFAULT_ROLE,
  formatStaffRolesSummary,
  isSuperAdminRole,
  roleHasPermission,
  STAFF_ROLE_METADATA,
  type Permissions,
} from "@starter/shared/permissions";
import type {
  AdminAuditLogDto,
  AdminStaffMemberDto,
} from "@starter/shared/types";
import type {
  AdminAuditCategory,
  StaffRoleValue,
} from "@starter/shared/validators/admin";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { ApiError } from "@/lib/api/client";
import type { AdminSystemSearch } from "@/routes/_protected/admin.system";
import { exportAdminAuditLogsCsv } from "../api";
import {
  useAdminAuditLogs,
  useAdminStaff,
  useAdminStaffCandidates,
  useUpdateAdminStaffRoles,
} from "../hooks";
import {
  adminBadgeToneClass,
  triggerFileDownload,
} from "../admin-finance-formatters";
import {
  AUDIT_CATEGORY_OPTIONS,
  AUDIT_TARGET_TYPE_OPTIONS,
  formatAuditActionLabel,
  formatAuditTargetLabel,
  formatAxisShortDate,
  formatIdDateTime,
  formatShortIdDate,
} from "../admin-user-formatters";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";

type SystemSubTab = "team" | "audit";

const VALID_ASSIGNABLE_ROLES = new Set<string>(
  STAFF_ROLE_METADATA.map((m) => m.role),
);

const AUDIT_VOLUME_CHART_CONFIG = {
  users: { label: "Pengguna", color: "var(--color-water)" },
  partners: { label: "Mitra & Katalog", color: "var(--color-green)" },
  finance: { label: "Keuangan", color: "var(--color-accent-text)" },
  moderation: { label: "Moderasi & DRM", color: "var(--color-error)" },
  system: { label: "Tim & Sistem", color: "var(--evt-accent-am)" },
} satisfies ChartConfig;

const RBAC_MATRIX_CAPABILITIES: ReadonlyArray<{
  id: string;
  label: string;
  read?: Permissions;
  write?: Permissions;
}> = [
  {
    id: "dashboard",
    label: "Dashboard Operasional",
    read: { dashboard: ["read"] },
  },
  {
    id: "users",
    label: "Pengguna & Moderasi Akun",
    read: { users: ["read"] },
    write: { users: ["ban"] },
  },
  {
    id: "catalog_manage",
    label: "Katalog Buku & Buletin",
    read: { catalog: ["read"] },
    write: { catalog: ["manage"] },
  },
  {
    id: "catalog_takedown",
    label: "Takedown Buku",
    write: { catalog: ["takedown"] },
  },
  {
    id: "partners_pub",
    label: "Penerbit & Penulis Resmi",
    read: { partners: ["read"] },
    write: { partners: ["verify-publisher-author"] },
  },
  {
    id: "partners_com",
    label: "Verifikasi Komunitas",
    read: { partners: ["read"] },
    write: { partners: ["verify-community"] },
  },
  {
    id: "partners_com_members",
    label: "Pengurus Komunitas",
    write: { partners: ["manage-community-members"] },
  },
  {
    id: "economics_fees",
    label: "Tarif Ekonomi Platform",
    read: { economics: ["read"] },
    write: { economics: ["manage-fees"] },
  },
  {
    id: "affiliates",
    label: "Kampanye Afiliasi",
    read: { economics: ["read"] },
    write: { economics: ["manage-affiliates"] },
  },
  {
    id: "finance_orders",
    label: "Transaksi, Escrow & WD",
    read: { finance: ["read-orders"] },
    write: { finance: ["disburse-payout"] },
  },
  {
    id: "events",
    label: "Agenda & Laporan Acara",
    read: { events: ["read"] },
    write: { events: ["manage-any"] },
  },
  {
    id: "spots",
    label: "Peta Sudut Baca",
    read: { spots: ["read"] },
    write: { spots: ["manage-any"] },
  },
  {
    id: "moderation",
    label: "Moderasi Konten",
    read: { moderation: ["read"] },
    write: { moderation: ["manage"] },
  },
  {
    id: "drm",
    label: "Keamanan DRM & Forensik",
    read: { drm: ["read"] },
    write: { drm: ["manage"] },
  },
  {
    id: "team_audit",
    label: "Tim Internal & Log Audit",
    read: { audit: ["read"] },
    write: { team: ["manage"] },
  },
];

function resolveTargetDeepLink(
  targetType: string,
  targetId: string | null,
): {
  label: string;
  to: string;
  params?: Record<string, string>;
  search?: Record<string, string>;
} | null {
  if (!targetId) return null;
  switch (targetType) {
    case "user":
      return {
        label: "Buka Profil Pengguna",
        to: "/admin/users/$userId",
        params: { userId: targetId },
      };
    case "book":
      return {
        label: "Buka di Katalog Buku",
        to: "/admin/catalog",
        search: { bookId: targetId },
      };
    case "publisher":
    case "publisher_member":
      return {
        label: "Buka Dossier Penerbit",
        to: "/admin/partners",
        search: { pillar: "publishers", partnerId: targetId },
      };
    case "author_application":
      return {
        label: "Buka Dossier Penulis",
        to: "/admin/partners",
        search: { pillar: "authors", partnerId: targetId },
      };
    case "community_calendar":
    case "community_member":
      return {
        label: "Buka Dossier Komunitas",
        to: "/admin/partners",
        search: { pillar: "communities", partnerId: targetId },
      };
    case "membership_order":
    case "book_purchase":
      return {
        label: "Cari di Transaksi & Order",
        to: "/admin/transactions",
        search: { q: targetId },
      };
    case "payout_bank_account":
      return {
        label: "Buka Rekening Bank Mitra",
        to: "/admin/payouts",
        search: { subtab: "banks" },
      };
    case "payout_disbursement":
      return {
        label: "Buka Pencairan Dana (WD)",
        to: "/admin/payouts",
        search: { subtab: "disbursements" },
      };
    case "community_event":
    case "event_report":
      return {
        label: "Buka Agenda & Laporan Acara",
        to: "/admin/events",
        search: { q: targetId },
      };
    case "reading_spot":
    case "reading_spot_report":
    case "reading_spot_review":
      return {
        label: "Buka Peta Sudut Baca",
        to: "/admin/spots",
        search: { q: targetId },
      };
    case "creator_content_report":
    case "book_review":
    case "paragraph_comment":
    case "creator_post":
    case "book_highlight":
    case "reading_session":
      return {
        label: "Buka Moderasi Konten",
        to: "/admin/moderation",
      };
    case "drm_suspension":
      return {
        label: "Buka Keamanan DRM",
        to: "/admin/drm",
      };
    case "drm_watermark":
      return {
        label: "Lacak Watermark DRM",
        to: "/admin/drm",
        search: { trace: targetId },
      };
    default:
      return null;
  }
}

export function AdminSystemView({
  currentUserId,
  currentUserRole,
  search,
  onSearchChange,
}: {
  currentUserId: string;
  currentUserRole?: string | null;
  search: AdminSystemSearch;
  onSearchChange: (patch: Partial<AdminSystemSearch>) => void;
}) {
  const reducedMotion = usePrefersReducedMotion();
  const canManageTeam = roleHasPermission(currentUserRole, {
    team: ["manage"],
  });
  const canReadTeam = roleHasPermission(currentUserRole, { team: ["read"] });
  const canReadAudit = roleHasPermission(currentUserRole, { audit: ["read"] });
  const isSuperAdmin = isSuperAdminRole(currentUserRole);

  const subTab: SystemSubTab =
    search.tab === "audit" && canReadAudit
      ? "audit"
      : search.tab === "team" && canReadTeam
        ? "team"
        : canReadTeam
          ? "team"
          : "audit";

  const [editingStaff, setEditingStaff] = useState<AdminStaffMemberDto | null>(
    null,
  );
  const [addStaffOpen, setAddStaffOpen] = useState(false);
  const [selectedLog, setSelectedLog] = useState<AdminAuditLogDto | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState(search.q ?? "");
  const [prevSearchQ, setPrevSearchQ] = useState(search.q ?? "");
  if ((search.q ?? "") !== prevSearchQ) {
    setPrevSearchQ(search.q ?? "");
    setSearchInput(search.q ?? "");
  }

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === (search.q ?? "")) return;
    const timer = window.setTimeout(() => {
      onSearchChange({ q: trimmed || undefined, offset: undefined });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, search.q, onSearchChange]);

  const auditFrom = search.from ?? "";
  const auditTo = search.to ?? "";
  const isDateRangeInvalid = Boolean(
    auditFrom && auditTo && auditFrom > auditTo,
  );

  const staffQuery = useAdminStaff(canReadTeam && subTab === "team");
  const auditFilterParams = useMemo(
    () => ({
      search: search.q || undefined,
      category: search.category || undefined,
      action: search.action || undefined,
      targetType: search.targetType || undefined,
      actorUserId: search.actorUserId || undefined,
      from: !isDateRangeInvalid ? auditFrom || undefined : undefined,
      to: !isDateRangeInvalid ? auditTo || undefined : undefined,
    }),
    [
      search.q,
      search.category,
      search.action,
      search.targetType,
      search.actorUserId,
      auditFrom,
      auditTo,
      isDateRangeInvalid,
    ],
  );

  const auditQuery = useAdminAuditLogs(
    {
      ...auditFilterParams,
      limit: 25,
      offset: search.offset ?? 0,
    },
    subTab === "audit" && canReadAudit && !isDateRangeInvalid,
  );

  const hasActiveAuditFilters = Boolean(
    searchInput.trim() ||
    search.category ||
    search.action ||
    search.targetType ||
    search.actorUserId ||
    auditFrom ||
    auditTo,
  );

  const activeFilterCount = [
    search.q,
    search.category,
    search.action,
    search.targetType,
    search.actorUserId,
    auditFrom || auditTo ? "date" : "",
  ].filter(Boolean).length;

  const resetAuditFilters = () => {
    setSearchInput("");
    onSearchChange({
      q: undefined,
      category: undefined,
      action: undefined,
      targetType: undefined,
      actorUserId: undefined,
      from: undefined,
      to: undefined,
      offset: undefined,
    });
  };

  const staffRows = useMemo(() => staffQuery.data ?? [], [staffQuery.data]);
  const teamStats = useMemo(() => {
    const totalStaff = staffRows.length;
    const superAdmins = staffRows.filter(
      (m) => !m.banned && isSuperAdminRole(m.role),
    ).length;
    const totalActiveSessions = staffRows.reduce(
      (sum, m) => sum + (m.activeSessionsCount ?? 0),
      0,
    );
    const scopedDivisions = staffRows.filter(
      (m) => !isSuperAdminRole(m.role),
    ).length;
    return { totalStaff, superAdmins, totalActiveSessions, scopedDivisions };
  }, [staffRows]);

  const auditVolume14dTotal = useMemo(
    () =>
      (auditQuery.data?.dailyVolume ?? []).reduce(
        (sum, pt) => sum + pt.total,
        0,
      ),
    [auditQuery.data?.dailyVolume],
  );

  const actorOptions = useMemo(() => {
    if (auditQuery.data?.availableActors?.length) {
      return auditQuery.data.availableActors;
    }
    return staffRows.map((m) => ({
      id: m.id,
      name: m.name,
      email: isSuperAdmin ? m.email : "",
      image: m.image,
      role: m.role,
    }));
  }, [auditQuery.data?.availableActors, staffRows, isSuperAdmin]);

  const visibleCategoryOptions = useMemo(
    () =>
      AUDIT_CATEGORY_OPTIONS.filter(
        (opt) => !opt.superAdminOnly || isSuperAdmin,
      ),
    [isSuperAdmin],
  );

  const staffColumns: AdminTableColumn<AdminStaffMemberDto>[] = [
    {
      id: "name",
      header: "Anggota Staf",
      render: (row) => (
        <div className="flex items-center gap-2.5 min-w-0">
          <EntityAvatar name={row.name} src={row.image} size="sm" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <p className="font-semibold text-foreground truncate">
                {row.name}
              </p>
              {row.id === currentUserId && (
                <span className="rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground shrink-0">
                  Anda
                </span>
              )}
              {row.banned && (
                <span
                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold shrink-0 ${adminBadgeToneClass("danger")}`}
                >
                  Diblokir
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground truncate">
              {row.email}
              {row.username ? ` · @${row.username}` : ""}
            </p>
          </div>
        </div>
      ),
    },
    {
      id: "roles",
      header: "Peran Aktif",
      render: (row) => {
        const staffOnlyRoles = row.roles.filter((r) => r !== DEFAULT_ROLE);
        return (
          <div className="flex flex-wrap gap-1">
            {staffOnlyRoles.map((r) => (
              <span
                key={r}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                  r === "super_admin" || r === "admin"
                    ? adminBadgeToneClass("warning")
                    : "border-[var(--color-rule)] bg-[var(--color-paper)] text-foreground"
                }`}
              >
                {formatStaffRolesSummary(r)}
              </span>
            ))}
          </div>
        );
      },
    },
    {
      id: "sessions",
      header: "Status Sesi",
      render: (row) => {
        const count = row.activeSessionsCount ?? 0;
        return (
          <div className="min-w-0 text-xs">
            <span
              className={`inline-flex items-center gap-1 font-medium ${
                count > 0 ? "text-foreground" : "text-muted-foreground"
              }`}
            >
              <span
                className={`size-2 rounded-full shrink-0 ${
                  count > 0
                    ? "bg-[var(--color-green)]"
                    : "bg-[var(--color-rule)]"
                }`}
                aria-hidden="true"
              />
              <span className="font-mono tabular-nums">{count}</span> sesi aktif
            </span>
            {row.lastSessionAt && (
              <p className="text-[11px] text-muted-foreground font-mono">
                {formatIdDateTime(row.lastSessionAt)}
              </p>
            )}
          </div>
        );
      },
    },
    {
      id: "updatedAt",
      header: "Diperbarui",
      numeric: true,
      render: (row) => (
        <span className="text-xs text-muted-foreground whitespace-nowrap">
          {formatShortIdDate(row.updatedAt)}
        </span>
      ),
    },
    ...(canManageTeam
      ? [
          {
            id: "actions",
            header: "Aksi",
            align: "right" as const,
            render: (row: AdminStaffMemberDto) => (
              <button
                type="button"
                aria-label={`Ubah peran ${row.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingStaff(row);
                }}
                className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
              >
                Ubah Peran
              </button>
            ),
          },
        ]
      : []),
  ];

  const auditColumns: AdminTableColumn<AdminAuditLogDto>[] = [
    {
      id: "createdAt",
      header: "Waktu",
      numeric: true,
      render: (row) => (
        <span className="text-xs text-muted-foreground whitespace-nowrap">
          {formatIdDateTime(row.createdAt)}
        </span>
      ),
    },
    {
      id: "actor",
      header: "Aktor Staf",
      render: (row) => (
        <div className="flex items-center gap-2 min-w-0">
          <EntityAvatar name={row.actorName} src={row.actorImage} size="xs" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground truncate">
              {row.actorName}
            </p>
            <p className="text-[11px] text-muted-foreground truncate">
              {formatStaffRolesSummary(row.actorRole)}
            </p>
          </div>
        </div>
      ),
    },
    {
      id: "action",
      header: "Aksi",
      render: (row) => (
        <div className="min-w-0">
          <span className="inline-block rounded-md bg-[var(--color-paper)] border border-[var(--color-rule)] px-2 py-0.5 text-xs font-semibold text-foreground">
            {formatAuditActionLabel(row.action)}
          </span>
        </div>
      ),
    },
    {
      id: "target",
      header: "Target",
      render: (row) => (
        <div className="min-w-0">
          <p className="text-xs font-medium text-foreground">
            {formatAuditTargetLabel(row.targetType)}
          </p>
          {row.targetId && (
            <p className="font-mono text-[11px] text-muted-foreground">
              {row.targetId.slice(0, 8)}
            </p>
          )}
        </div>
      ),
    },
    {
      id: "reason",
      header: "Alasan",
      render: (row) => (
        <span className="text-xs text-foreground line-clamp-1 max-w-xs">
          {row.reason || "-"}
        </span>
      ),
    },
  ];

  const handleExportAuditCsv = async () => {
    if (isDateRangeInvalid) {
      setErrorMessage(
        "Rentang tanggal tidak valid. Pastikan tanggal awal tidak lebih besar dari tanggal akhir.",
      );
      return;
    }
    setExportingCsv(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const result = await exportAdminAuditLogsCsv(auditFilterParams);
      triggerFileDownload(result.blob, result.filename);
      setStatusMessage(
        result.truncated
          ? `CSV berhasil diunduh (5.000 baris terbaru dari total ${result.total.toLocaleString("id-ID")} catatan). Persempit rentang tanggal untuk mengunduh sisanya.`
          : `CSV log audit berhasil diunduh (${result.total.toLocaleString("id-ID")} catatan) dan tercatat di jejak audit.`,
      );
      void auditQuery.refetch();
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : "Gagal mengekspor CSV log audit. Periksa koneksi lalu coba lagi.",
      );
    } finally {
      setExportingCsv(false);
    }
  };

  const handleBarDateClick = (dateStr: string | undefined) => {
    if (!dateStr) return;
    if (auditFrom === dateStr && auditTo === dateStr) {
      onSearchChange({ from: undefined, to: undefined, offset: undefined });
    } else {
      onSearchChange({ from: dateStr, to: dateStr, offset: undefined });
    }
  };

  const activeSingleDay =
    auditFrom && auditTo && auditFrom === auditTo ? auditFrom : null;

  const isCurrentRefetching =
    subTab === "team" ? staffQuery.isFetching : auditQuery.isFetching;

  return (
    <div className="space-y-6">
      {/* Intro & Primary Utility Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground max-w-2xl">
          {canReadTeam
            ? "Kelola penugasan 6 peran staf internal, tinjau matriks hak akses aktual, dan audit seluruh mutasi operasional secara kronologis."
            : "Pantau jejak audit tindakan operasional lintas modul dan ekspor catatan tersanitasi untuk keperluan pemeriksaan."}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (subTab === "team") {
                void staffQuery.refetch();
              } else {
                void auditQuery.refetch();
              }
            }}
            disabled={isCurrentRefetching}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`size-3.5 ${isCurrentRefetching ? "animate-spin motion-reduce:animate-none" : ""}`}
              aria-hidden="true"
            />
            <span>Muat Ulang</span>
          </button>

          {subTab === "team" && canManageTeam && (
            <button
              type="button"
              onClick={() => setAddStaffOpen(true)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--color-accent)] px-4 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer"
            >
              <UserPlus className="size-3.5" aria-hidden="true" />
              <span>Tambah Staf Internal</span>
            </button>
          )}

          {subTab === "audit" && canReadAudit && (
            <button
              type="button"
              onClick={() => void handleExportAuditCsv()}
              disabled={
                exportingCsv ||
                isDateRangeInvalid ||
                !auditQuery.data?.meta.total
              }
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
            >
              {exportingCsv ? (
                <Loader2
                  className="size-3.5 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <Download className="size-3.5" aria-hidden="true" />
              )}
              <span>Ekspor CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* Feedback & Error Banners */}
      {statusMessage && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${adminBadgeToneClass("success")}`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            <span>{statusMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            aria-label="Tutup pesan status"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg hover:bg-black/5 cursor-pointer"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${adminBadgeToneClass("danger")}`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            aria-label="Tutup pesan kesalahan"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg hover:bg-black/5 cursor-pointer"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-rule)]">
        <div
          role="tablist"
          aria-label="Sub-tab sistem dan audit"
          className="flex flex-nowrap overflow-x-auto gap-5"
        >
          {canReadTeam && (
            <button
              type="button"
              role="tab"
              aria-selected={subTab === "team"}
              onClick={() => onSearchChange({ tab: "team" })}
              className={`min-h-11 border-b-[3px] text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                subTab === "team"
                  ? "border-[var(--color-accent)] text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Anggota Tim &amp; Hak Akses
            </button>
          )}
          {canReadAudit && (
            <button
              type="button"
              role="tab"
              aria-selected={subTab === "audit"}
              onClick={() => onSearchChange({ tab: "audit" })}
              className={`min-h-11 border-b-[3px] text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                subTab === "audit"
                  ? "border-[var(--color-accent)] text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Jejak Audit Sistem
            </button>
          )}
        </div>
      </div>

      {/* Tab 1: Team & Permissions */}
      {subTab === "team" && canReadTeam && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <SystemKpiCard
              label="Total Staf Internal"
              value={teamStats.totalStaff.toLocaleString("id-ID")}
              sub="Akun dengan akses konsol"
            />
            <SystemKpiCard
              label="Super Admin Aktif"
              value={teamStats.superAdmins.toLocaleString("id-ID")}
              sub="Minimal 1 akun wajib aktif"
            />
            <SystemKpiCard
              label="Peran Khusus Divisi"
              value={teamStats.scopedDivisions.toLocaleString("id-ID")}
              sub="Staf non-Super Admin"
            />
            <SystemKpiCard
              label="Sesi Login Aktif"
              value={teamStats.totalActiveSessions.toLocaleString("id-ID")}
              sub="Perangkat staf sedang masuk"
            />
          </div>

          <AdminDataTable
            caption="Daftar anggota tim internal AnzaBook"
            columns={staffColumns}
            rows={staffRows}
            getRowKey={(r) => r.id}
            isLoading={staffQuery.isLoading}
            isError={staffQuery.isError}
            onRetry={() => void staffQuery.refetch()}
            emptyTitle="Belum ada staf terdaftar"
            emptyDescription="Tambahkan akun pengguna terverifikasi untuk diberi peran staf internal."
          />

          {/* Role Descriptions */}
          <section className="space-y-3">
            <h2 className="font-serif text-base font-bold text-foreground flex items-center gap-2">
              <Shield
                className="size-4 text-[var(--color-accent-text)]"
                aria-hidden="true"
              />
              <span>Ringkasan 6 Peran Staf Internal</span>
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {STAFF_ROLE_METADATA.map((item) => (
                <div
                  key={item.role}
                  className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-foreground">
                      {item.label}
                    </h3>
                    <span className="rounded-md bg-[var(--color-paper)] border border-[var(--color-rule)] px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                      {item.role}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {item.summary}
                  </p>
                  <ul className="space-y-1 pt-1 text-xs text-foreground">
                    {item.capabilities.map((cap) => (
                      <li key={cap} className="flex items-start gap-1.5">
                        <span
                          className="text-[var(--color-accent-text)]"
                          aria-hidden="true"
                        >
                          •
                        </span>
                        <span>{cap}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>

          {/* Live Computed Permission Matrix */}
          <section className="space-y-3">
            <div>
              <h2 className="font-serif text-base font-bold text-foreground">
                Matriks Hak Akses Aktual per Modul
              </h2>
              <p className="text-xs text-muted-foreground">
                Dihitung langsung dari definisi izin sistem (Kelola = baca +
                ubah, Baca = hanya lihat).
              </p>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
              <table className="w-full min-w-[700px] border-collapse text-xs">
                <caption className="sr-only">
                  Matriks perbandingan izin antar 6 peran staf internal AnzaBook
                </caption>
                <thead>
                  <tr className="border-b border-[var(--color-rule)] bg-[var(--color-paper)] text-left text-[11px] font-semibold text-muted-foreground">
                    <th scope="col" className="px-4 py-3">
                      Modul / Kemampuan
                    </th>
                    {STAFF_ROLE_METADATA.map((item) => (
                      <th
                        key={item.role}
                        scope="col"
                        className="px-3 py-3 text-center whitespace-nowrap"
                      >
                        {item.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-rule)]">
                  {RBAC_MATRIX_CAPABILITIES.map((cap) => (
                    <tr key={cap.id} className="hover:bg-muted/30">
                      <th
                        scope="row"
                        className="px-4 py-2.5 text-left font-medium text-foreground whitespace-nowrap"
                      >
                        {cap.label}
                      </th>
                      {STAFF_ROLE_METADATA.map((item) => {
                        const canWrite = cap.write
                          ? roleHasPermission(item.role, cap.write)
                          : false;
                        const canRead = cap.read
                          ? roleHasPermission(item.role, cap.read)
                          : false;
                        return (
                          <td
                            key={item.role}
                            className="px-3 py-2.5 text-center"
                          >
                            {canWrite ? (
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${adminBadgeToneClass("success")}`}
                              >
                                Kelola
                              </span>
                            ) : canRead ? (
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${adminBadgeToneClass("info")}`}
                              >
                                Baca
                              </span>
                            ) : (
                              <span className="text-muted-foreground/45">
                                —
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Tab 2: Audit Logs */}
      {subTab === "audit" && canReadAudit && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <SystemKpiCard
              label="Total Catatan Cocok"
              value={
                auditQuery.data
                  ? auditQuery.data.meta.total.toLocaleString("id-ID")
                  : "…"
              }
              sub="Sesuai filter aktif saat ini"
            />
            <SystemKpiCard
              label="Aktivitas 14 Hari"
              value={auditVolume14dTotal.toLocaleString("id-ID")}
              sub="Total tindakan tercatat"
            />
            <SystemKpiCard
              label="Aktor Tercatat"
              value={actorOptions.length.toLocaleString("id-ID")}
              sub={
                isSuperAdmin
                  ? "Staf internal pada log"
                  : "Tanpa aksi manajemen tim"
              }
            />
            <SystemKpiCard
              label="Filter Aktif"
              value={String(activeFilterCount)}
              sub={
                activeFilterCount > 0
                  ? "Klik Reset untuk semua log"
                  : "Menampilkan seluruh log"
              }
            />
          </div>

          {/* Chart 6: Interactive 14-day Audit Activity Volume */}
          {auditQuery.data?.dailyVolume && (
            <figure className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <figcaption className="text-xs font-semibold text-foreground flex items-center gap-2">
                    <span>Aktivitas Audit 14 Hari Terakhir</span>
                    {activeSingleDay && (
                      <button
                        type="button"
                        onClick={() =>
                          onSearchChange({
                            from: undefined,
                            to: undefined,
                            offset: undefined,
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${adminBadgeToneClass("warning")}`}
                      >
                        <span>
                          Tanggal: {formatAxisShortDate(activeSingleDay)}
                        </span>
                        <X className="size-3" aria-hidden="true" />
                      </button>
                    )}
                  </figcaption>
                  <p className="text-[11px] text-muted-foreground">
                    Klik batang tanggal untuk menyaring tabel log pada hari
                    tersebut.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                  {Object.entries(AUDIT_VOLUME_CHART_CONFIG).map(
                    ([key, cfg]) => (
                      <span
                        key={key}
                        className="inline-flex items-center gap-1"
                      >
                        <span
                          className="size-2 rounded-full"
                          style={{ backgroundColor: cfg.color }}
                          aria-hidden="true"
                        />
                        <span>{cfg.label}</span>
                      </span>
                    ),
                  )}
                </div>
              </div>

              <ChartContainer
                config={AUDIT_VOLUME_CHART_CONFIG}
                className="h-36 w-full aspect-auto"
              >
                <BarChart
                  data={auditQuery.data.dailyVolume}
                  margin={{ top: 4, right: 8, left: -20, bottom: 0 }}
                  onClick={(state) => {
                    const clickedDate =
                      typeof state?.activeLabel === "string"
                        ? state.activeLabel
                        : undefined;
                    handleBarDateClick(clickedDate);
                  }}
                >
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={formatAxisShortDate}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tickLine={false}
                    axisLine={false}
                    width={36}
                  />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        labelFormatter={(val) =>
                          formatAxisShortDate(String(val))
                        }
                      />
                    }
                  />
                  {(
                    [
                      ["users", "var(--color-users)", [0, 0, 0, 0]],
                      ["partners", "var(--color-partners)", [0, 0, 0, 0]],
                      ["finance", "var(--color-finance)", [0, 0, 0, 0]],
                      ["moderation", "var(--color-moderation)", [0, 0, 0, 0]],
                      ["system", "var(--color-system)", [3, 3, 0, 0]],
                    ] as const
                  ).map(([key, fill, radius]) => (
                    <Bar
                      key={key}
                      dataKey={key}
                      stackId="audit"
                      fill={fill}
                      radius={radius as [number, number, number, number]}
                      isAnimationActive={!reducedMotion}
                      className="cursor-pointer"
                    >
                      {auditQuery.data.dailyVolume.map((entry) => (
                        <Cell
                          key={entry.date}
                          fillOpacity={
                            !activeSingleDay || activeSingleDay === entry.date
                              ? 1
                              : 0.35
                          }
                        />
                      ))}
                    </Bar>
                  ))}
                </BarChart>
              </ChartContainer>
            </figure>
          )}

          {/* Filter Toolbar */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-1 min-w-56 items-center gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 focus-within:ring-2 focus-within:ring-ring">
                <Search
                  className="size-4 text-muted-foreground shrink-0"
                  aria-hidden="true"
                />
                <input
                  id="audit-search-input"
                  name="auditSearch"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  aria-label="Cari catatan audit"
                  placeholder="Cari aksi, alasan, ID target, Request ID, atau staf…"
                  className="min-h-11 w-full bg-transparent text-xs focus-visible:outline-none placeholder:text-muted-foreground"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput("");
                      onSearchChange({ q: undefined, offset: undefined });
                    }}
                    aria-label="Hapus kata kunci pencarian"
                    className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted cursor-pointer"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <select
                id="audit-category-select"
                name="auditCategory"
                value={search.category ?? ""}
                onChange={(e) =>
                  onSearchChange({
                    category: (e.target.value || undefined) as
                      AdminAuditCategory | undefined,
                    offset: undefined,
                  })
                }
                aria-label="Filter kategori aksi"
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs text-foreground"
              >
                {visibleCategoryOptions.map((opt) => (
                  <option key={opt.value || "all"} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <select
                id="audit-target-select"
                name="auditTargetType"
                value={search.targetType ?? ""}
                onChange={(e) =>
                  onSearchChange({
                    targetType: e.target.value || undefined,
                    offset: undefined,
                  })
                }
                aria-label="Filter tipe target"
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs text-foreground"
              >
                {AUDIT_TARGET_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value || "all"} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {actorOptions.length > 0 && (
                <select
                  id="audit-actor-select"
                  name="auditActorUserId"
                  value={search.actorUserId ?? ""}
                  onChange={(e) =>
                    onSearchChange({
                      actorUserId: e.target.value || undefined,
                      offset: undefined,
                    })
                  }
                  aria-label="Filter aktor staf"
                  className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs text-foreground"
                >
                  <option value="">Semua aktor staf</option>
                  {actorOptions.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
              )}

              <div className="flex items-center gap-1.5">
                <input
                  id="audit-from-date"
                  name="auditFrom"
                  type="date"
                  value={auditFrom}
                  onChange={(e) =>
                    onSearchChange({
                      from: e.target.value || undefined,
                      offset: undefined,
                    })
                  }
                  aria-label="Tanggal awal audit"
                  className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 text-xs text-foreground"
                />
                <span className="text-xs text-muted-foreground">s/d</span>
                <input
                  id="audit-to-date"
                  name="auditTo"
                  type="date"
                  value={auditTo}
                  onChange={(e) =>
                    onSearchChange({
                      to: e.target.value || undefined,
                      offset: undefined,
                    })
                  }
                  aria-label="Tanggal akhir audit"
                  className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 text-xs text-foreground"
                />
              </div>

              {hasActiveAuditFilters && (
                <button
                  type="button"
                  onClick={resetAuditFilters}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            {isDateRangeInvalid && (
              <p role="alert" className="text-xs font-medium text-destructive">
                Tanggal awal tidak boleh lebih besar dari tanggal akhir.
              </p>
            )}
          </div>

          <AdminDataTable
            caption="Jejak audit aktivitas staf internal"
            columns={auditColumns}
            rows={auditQuery.data?.data ?? []}
            getRowKey={(r) => r.id}
            isLoading={auditQuery.isLoading}
            isError={auditQuery.isError}
            onRetry={() => void auditQuery.refetch()}
            onRowClick={(row) => setSelectedLog(row)}
            emptyTitle="Belum ada log audit"
            emptyDescription={
              hasActiveAuditFilters
                ? "Tidak ada catatan audit yang cocok dengan filter saat ini."
                : "Setiap tindakan sensitif staf akan tercatat otomatis di sini."
            }
            pagination={
              auditQuery.data
                ? {
                    total: auditQuery.data.meta.total,
                    limit: auditQuery.data.meta.limit,
                    offset: auditQuery.data.meta.offset,
                    onOffsetChange: (nextOffset) =>
                      onSearchChange({
                        offset: nextOffset > 0 ? nextOffset : undefined,
                      }),
                  }
                : undefined
            }
          />
        </div>
      )}

      {editingStaff && (
        <StaffRoleDialog
          member={editingStaff}
          isSelf={editingStaff.id === currentUserId}
          onSuccess={(msg) => {
            setEditingStaff(null);
            setErrorMessage(null);
            setStatusMessage(msg);
          }}
          onClose={() => setEditingStaff(null)}
        />
      )}

      {addStaffOpen && (
        <AddStaffDialog
          onSelectCandidate={(candidate) => {
            setAddStaffOpen(false);
            setEditingStaff(candidate);
          }}
          onClose={() => setAddStaffOpen(false)}
        />
      )}

      {selectedLog && (
        <AuditLogDetailDrawer
          log={selectedLog}
          onClose={() => setSelectedLog(null)}
        />
      )}
    </div>
  );
}

function SystemKpiCard({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-1">
      <p className="text-xs font-medium text-muted-foreground truncate">
        {label}
      </p>
      <p className="font-mono text-xl font-bold text-foreground tabular-nums">
        {value}
      </p>
      {sub && (
        <p className="text-[11px] text-muted-foreground truncate">{sub}</p>
      )}
    </div>
  );
}

function StaffRoleDialog({
  member,
  isSelf,
  onSuccess,
  onClose,
}: {
  member: AdminStaffMemberDto;
  isSelf: boolean;
  onSuccess: (message: string) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const updateMutation = useUpdateAdminStaffRoles();

  const initialRoles = useMemo(
    () =>
      [
        ...new Set(
          member.roles
            .map((r) => (r === "admin" ? "super_admin" : r))
            .filter((r): r is StaffRoleValue => VALID_ASSIGNABLE_ROLES.has(r)),
        ),
      ].sort(),
    [member.roles],
  );

  const [selectedRoles, setSelectedRoles] =
    useState<StaffRoleValue[]>(initialRoles);
  const [reason, setReason] = useState("");
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalizedSelected = useMemo(
    () => [...new Set(selectedRoles)].sort(),
    [selectedRoles],
  );
  const hasRoleChanges =
    normalizedSelected.join(",") !== initialRoles.join(",");

  const isRevokingAllStaffAccess =
    initialRoles.length > 0 && normalizedSelected.length === 0;
  const isDemotingSuperAdmin =
    initialRoles.includes("super_admin") &&
    !normalizedSelected.includes("super_admin");
  const willAutoRevokeSessions =
    isRevokingAllStaffAccess || isDemotingSuperAdmin;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const toggleRole = (role: StaffRoleValue) => {
    setConfirmRevokeAll(false);
    setSelectedRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role],
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!hasRoleChanges) {
      setError("Belum ada perubahan peran yang dipilih.");
      return;
    }
    if (reason.trim().length < 5) {
      setError("Alasan perubahan peran minimal 5 karakter.");
      return;
    }
    if (isRevokingAllStaffAccess && !confirmRevokeAll) {
      setError(
        "Centang kotak konfirmasi pencabutan seluruh akses staf terlebih dahulu.",
      );
      return;
    }
    try {
      await updateMutation.mutateAsync({
        userId: member.id,
        input: { roles: normalizedSelected, reason: reason.trim() },
      });
      onSuccess(
        isRevokingAllStaffAccess
          ? `Seluruh peran staf untuk ${member.name} berhasil dicabut dan sesi loginnya telah diakhiri.`
          : `Peran staf untuk ${member.name} berhasil diperbarui menjadi ${formatStaffRolesSummary(normalizedSelected.join(","))}.`,
      );
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Gagal memperbarui peran staf.",
      );
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="staff-role-dialog-title"
      onCancel={(e) => {
        if (updateMutation.isPending) {
          e.preventDefault();
          return;
        }
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current && !updateMutation.isPending) {
          onClose();
        }
      }}
      className="m-auto w-[min(94vw,30rem)] max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 sm:p-6 text-foreground shadow-2xl backdrop:bg-black/55"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <EntityAvatar name={member.name} src={member.image} size="sm" />
            <div className="min-w-0">
              <h3
                id="staff-role-dialog-title"
                className="font-serif text-base font-bold"
              >
                Atur Peran Staf Internal
              </h3>
              <p className="text-xs text-muted-foreground truncate">
                {member.name} ({member.email})
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={updateMutation.isPending}
            onClick={onClose}
            aria-label="Tutup dialog"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-1.5">
          {STAFF_ROLE_METADATA.map((item) => {
            const checked = selectedRoles.includes(item.role);
            const lockedSelfSuper = isSelf && item.role === "super_admin";
            return (
              <label
                key={item.role}
                className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-xs ${
                  checked
                    ? "border-foreground bg-[var(--color-paper)]"
                    : "border-[var(--color-rule)]"
                } ${lockedSelfSuper ? "opacity-75 cursor-not-allowed" : "cursor-pointer"}`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={lockedSelfSuper || updateMutation.isPending}
                  onChange={() => toggleRole(item.role)}
                  className="mt-0.5 size-4 accent-[var(--color-accent)]"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">{item.label}</p>
                  <p className="text-muted-foreground">{item.summary}</p>
                  {lockedSelfSuper && (
                    <p className="mt-1 text-[11px] font-medium text-[var(--color-accent-text)]">
                      Terkunci untuk akun Anda sendiri agar akses Super Admin
                      tidak terputus.
                    </p>
                  )}
                </div>
              </label>
            );
          })}
        </div>

        {!isSelf &&
          initialRoles.length > 0 &&
          normalizedSelected.length > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={updateMutation.isPending}
                onClick={() => {
                  setSelectedRoles([]);
                  setConfirmRevokeAll(false);
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-destructive/30 px-3 text-xs font-semibold text-destructive hover:bg-destructive/10 cursor-pointer disabled:opacity-50"
              >
                Cabut Semua Peran Staf
              </button>
            </div>
          )}

        {willAutoRevokeSessions && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 space-y-2 text-xs">
            <div className="flex items-start gap-2 text-destructive font-semibold">
              <AlertTriangle
                className="size-4 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                {isRevokingAllStaffAccess
                  ? "Seluruh peran staf akan dicabut, akun kembali menjadi pembaca biasa, dan semua sesi login aktif akan otomatis dihentikan."
                  : "Menurunkan peran Super Admin akan menghentikan seluruh sesi login aktif akun ini di semua perangkat."}
              </span>
            </div>
            {isRevokingAllStaffAccess && (
              <label className="flex items-start gap-2 cursor-pointer text-foreground">
                <input
                  type="checkbox"
                  checked={confirmRevokeAll}
                  onChange={(e) => setConfirmRevokeAll(e.target.checked)}
                  className="mt-0.5 size-4 accent-[var(--color-error)]"
                />
                <span>
                  Saya paham akun {member.name} tidak lagi dapat membuka konsol
                  admin.
                </span>
              </label>
            )}
          </div>
        )}

        <div className="space-y-1">
          <label
            htmlFor="staff-role-reason"
            className="text-xs font-semibold text-foreground"
          >
            Alasan Perubahan (Wajib untuk Log Audit)
          </label>
          <textarea
            id="staff-role-reason"
            rows={2}
            value={reason}
            disabled={updateMutation.isPending}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Contoh: Penugasan kurator komunitas wilayah Yogyakarta…"
            required
            className="block w-full resize-none rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 py-2 text-xs focus-visible:outline-2 focus-visible:outline-ring"
          />
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            autoFocus
            disabled={updateMutation.isPending}
            onClick={onClose}
            className="min-h-11 rounded-xl border border-[var(--color-rule)] px-4 text-xs font-semibold hover:bg-muted cursor-pointer disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={updateMutation.isPending || !hasRoleChanges}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
              isRevokingAllStaffAccess
                ? "bg-destructive text-destructive-foreground hover:brightness-95"
                : "bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95"
            }`}
          >
            {updateMutation.isPending && (
              <Loader2
                className="size-3.5 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            )}
            <span>
              {isRevokingAllStaffAccess ? "Cabut Semua Akses" : "Simpan Peran"}
            </span>
          </button>
        </div>
      </form>
    </dialog>
  );
}

function AddStaffDialog({
  onSelectCandidate,
  onClose,
}: {
  onSelectCandidate: (candidate: AdminStaffMemberDto) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const candidatesQuery = useAdminStaffCandidates(debouncedQuery, true);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="add-staff-dialog-title"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="m-auto w-[min(94vw,30rem)] max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 text-foreground shadow-2xl backdrop:bg-black/55"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3
            id="add-staff-dialog-title"
            className="font-serif text-base font-bold"
          >
            Cari Akun untuk Dijadikan Staf
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 focus-within:ring-2 focus-within:ring-ring">
          <Search
            className="size-4 text-muted-foreground shrink-0"
            aria-hidden="true"
          />
          <input
            id="add-staff-search-input"
            name="staffCandidateSearch"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Cari nama, email, atau username kandidat staf"
            placeholder="Cari nama, email, atau @username…"
            className="min-h-11 w-full bg-transparent text-xs focus-visible:outline-none placeholder:text-muted-foreground"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Hapus pencarian kandidat"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted cursor-pointer"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="max-h-72 overflow-y-auto overscroll-contain divide-y divide-[var(--color-rule)]">
          {candidatesQuery.isLoading ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Mencari akun…
            </p>
          ) : candidatesQuery.isError ? (
            <div className="py-6 text-center space-y-2">
              <p className="text-xs text-destructive">
                Gagal memuat daftar kandidat akun.
              </p>
              <button
                type="button"
                onClick={() => void candidatesQuery.refetch()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] px-3 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                <span>Coba Lagi</span>
              </button>
            </div>
          ) : (candidatesQuery.data ?? []).length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Akun tidak ditemukan.
            </p>
          ) : (
            (candidatesQuery.data ?? []).map((candidate) => {
              const isBanned = Boolean(candidate.banned);
              const isUnverified = candidate.emailVerified === false;
              const isBlockedForPromotion = isBanned || isUnverified;

              return (
                <div
                  key={candidate.id}
                  className="flex items-center justify-between gap-2 py-2.5 px-1"
                >
                  <button
                    type="button"
                    disabled={isBlockedForPromotion}
                    onClick={() => onSelectCandidate(candidate)}
                    className="flex flex-1 min-w-0 min-h-11 items-center gap-2.5 rounded-xl px-2 text-left hover:bg-muted/50 cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed"
                  >
                    <EntityAvatar
                      name={candidate.name}
                      src={candidate.image}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-foreground truncate">
                        {candidate.name}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {candidate.email}
                      </p>
                      {isBanned ? (
                        <p className="text-[10.5px] font-medium text-destructive">
                          Akun sedang diblokir
                        </p>
                      ) : isUnverified ? (
                        <p className="text-[10.5px] font-medium text-[var(--color-accent-text)]">
                          Email belum terverifikasi
                        </p>
                      ) : null}
                    </div>
                  </button>
                  {isBlockedForPromotion ? (
                    <Link
                      to="/admin/users/$userId"
                      params={{ userId: candidate.id }}
                      onClick={onClose}
                      className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-[11px] font-semibold text-foreground hover:bg-muted shrink-0"
                    >
                      <span>Kelola</span>
                      <ArrowUpRight className="size-3" aria-hidden="true" />
                    </Link>
                  ) : (
                    <span className="rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 text-[10px] text-muted-foreground shrink-0">
                      {formatStaffRolesSummary(candidate.role)}
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </dialog>
  );
}

type DiffPair = {
  field: string;
  before: string;
  after: string;
};

function formatScalarValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "Ya" : "Tidak";
  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }
  return JSON.stringify(value);
}

function extractMetadataSummary(metadata: Record<string, unknown> | null): {
  diffs: DiffPair[];
  fields: Array<{ key: string; value: string }>;
} {
  if (!metadata) return { diffs: [], fields: [] };
  const diffs: DiffPair[] = [];
  const consumed = new Set<string>();

  if (
    metadata.before &&
    metadata.after &&
    typeof metadata.before === "object" &&
    typeof metadata.after === "object" &&
    !Array.isArray(metadata.before) &&
    !Array.isArray(metadata.after)
  ) {
    consumed.add("before");
    consumed.add("after");
    const bObj = metadata.before as Record<string, unknown>;
    const aObj = metadata.after as Record<string, unknown>;
    const allKeys = [...new Set([...Object.keys(bObj), ...Object.keys(aObj)])];
    for (const k of allKeys) {
      const bVal = formatScalarValue(bObj[k]);
      const aVal = formatScalarValue(aObj[k]);
      if (bVal !== aVal) {
        diffs.push({ field: k, before: bVal, after: aVal });
      }
    }
  }

  for (const key of Object.keys(metadata)) {
    if (consumed.has(key)) continue;
    if (key.startsWith("before") && key.length > 6) {
      const suffix = key.slice(6);
      const afterKey = `after${suffix}`;
      if (afterKey in metadata) {
        consumed.add(key);
        consumed.add(afterKey);
        diffs.push({
          field: suffix.charAt(0).toLowerCase() + suffix.slice(1),
          before: formatScalarValue(metadata[key]),
          after: formatScalarValue(metadata[afterKey]),
        });
      }
    }
  }

  const fields = Object.entries(metadata)
    .filter(([k]) => !consumed.has(k))
    .slice(0, 20)
    .map(([key, val]) => ({
      key,
      value: formatScalarValue(val),
    }));

  return { diffs, fields };
}

function AuditLogDetailDrawer({
  log,
  onClose,
}: {
  log: AdminAuditLogDto;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const copyText = async (field: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  };

  const targetLink = resolveTargetDeepLink(log.targetType, log.targetId);
  const { diffs, fields } = useMemo(
    () => extractMetadataSummary(log.metadataJson),
    [log.metadataJson],
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="audit-detail-drawer-title"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="m-0 ml-auto h-dvh max-h-dvh w-full max-w-md border-l border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-2xl overscroll-contain backdrop:bg-black/45"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-start justify-between gap-2 border-b border-[var(--color-rule)] px-5 py-4 shrink-0">
          <div className="min-w-0">
            <h3
              id="audit-detail-drawer-title"
              className="font-serif text-base font-bold text-foreground"
            >
              {formatAuditActionLabel(log.action)}
            </h3>
            <p className="font-mono text-[11px] text-muted-foreground truncate">
              {log.action}
            </p>
          </div>
          <button
            type="button"
            autoFocus
            onClick={onClose}
            aria-label="Tutup panel detail"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg hover:bg-muted cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4 text-xs">
          <div className="flex items-center gap-3 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3">
            <EntityAvatar name={log.actorName} src={log.actorImage} size="sm" />
            <div className="min-w-0">
              <p className="font-semibold text-foreground truncate">
                {log.actorName}
              </p>
              <p className="text-[11px] text-muted-foreground truncate">
                {formatStaffRolesSummary(log.actorRole)}
                {log.actorEmail ? ` · ${log.actorEmail}` : ""}
              </p>
            </div>
          </div>

          <DetailRow
            label="Waktu (WIB)"
            value={formatIdDateTime(log.createdAt)}
          />

          <div className="space-y-1">
            <p className="text-[11px] font-medium text-muted-foreground">
              Target
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-foreground">
                  {formatAuditTargetLabel(log.targetType)}
                </p>
                {log.targetId && (
                  <p className="font-mono text-[11px] text-muted-foreground break-all">
                    {log.targetId}
                  </p>
                )}
              </div>
              {log.targetId && (
                <button
                  type="button"
                  onClick={() => void copyText("targetId", log.targetId!)}
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-[11px] font-semibold text-foreground hover:bg-muted cursor-pointer shrink-0"
                >
                  {copiedField === "targetId" ? (
                    <Check
                      className="size-3.5 text-[var(--color-green)]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Copy className="size-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {copiedField === "targetId" ? "Tersalin" : "Salin ID"}
                  </span>
                </button>
              )}
            </div>
            {targetLink && (
              <div className="pt-1">
                <Link
                  to={targetLink.to as "/admin"}
                  params={targetLink.params as never}
                  search={targetLink.search as never}
                  onClick={onClose}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  <span>{targetLink.label}</span>
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
            )}
          </div>

          <DetailRow label="Alasan" value={log.reason || "-"} />

          <div className="space-y-1">
            <p className="text-[11px] font-medium text-muted-foreground">
              Request ID
            </p>
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-xs text-foreground break-all">
                {log.reqId || "-"}
              </p>
              {log.reqId && (
                <button
                  type="button"
                  onClick={() => void copyText("reqId", log.reqId!)}
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-[11px] font-semibold text-foreground hover:bg-muted cursor-pointer shrink-0"
                >
                  {copiedField === "reqId" ? (
                    <Check
                      className="size-3.5 text-[var(--color-green)]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Copy className="size-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedField === "reqId" ? "Tersalin" : "Salin"}</span>
                </button>
              )}
            </div>
          </div>

          <DetailRow label="Alamat IP" value={log.ipAddress || "-"} mono />

          {diffs.length > 0 && (
            <div className="space-y-1.5">
              <p className="font-semibold text-muted-foreground">
                Perubahan (Sebelum → Sesudah)
              </p>
              <div className="divide-y divide-[var(--color-rule)] rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)]">
                {diffs.map((d) => (
                  <div key={d.field} className="p-2.5 space-y-1">
                    <p className="font-mono text-[10.5px] font-semibold text-muted-foreground">
                      {d.field}
                    </p>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="rounded-lg bg-destructive/10 px-2 py-1 text-destructive break-all">
                        <span className="block text-[9.5px] opacity-75">
                          Sebelum
                        </span>
                        <span className="font-mono">{d.before}</span>
                      </div>
                      <div className="rounded-lg bg-[var(--color-green-soft)] px-2 py-1 text-[var(--color-green)] break-all">
                        <span className="block text-[9.5px] opacity-75">
                          Sesudah
                        </span>
                        <span className="font-mono">{d.after}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {fields.length > 0 && (
            <div className="space-y-1.5">
              <p className="font-semibold text-muted-foreground">
                Ringkasan Metadata
              </p>
              <dl className="divide-y divide-[var(--color-rule)] rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3">
                {fields.map((f) => (
                  <div
                    key={f.key}
                    className="flex items-start justify-between gap-3 py-2"
                  >
                    <dt className="font-mono text-[11px] text-muted-foreground shrink-0">
                      {f.key}
                    </dt>
                    <dd className="font-mono text-[11px] text-foreground text-right break-all">
                      {f.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          <details className="editorial-disclosure">
            <summary className="text-xs font-semibold text-muted-foreground hover:text-foreground">
              Lihat JSON Mentah (Disanitasi)
            </summary>
            <pre className="mt-2 overflow-x-auto rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 font-mono text-[11px] leading-relaxed text-foreground">
              {JSON.stringify(log.metadataJson ?? {}, null, 2)}
            </pre>
          </details>
        </div>
      </div>
    </dialog>
  );
}

function DetailRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="space-y-0.5">
      <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
      <p
        className={`text-xs text-foreground break-all ${mono ? "font-mono" : ""}`}
      >
        {value}
      </p>
    </div>
  );
}
