import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  Download,
  Loader2,
  RotateCcw,
  Search,
  Shield,
  UserPlus,
  X,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  formatStaffRolesSummary,
  roleHasPermission,
  STAFF_ROLE_METADATA,
} from "@starter/shared/permissions";
import type {
  AdminAuditLogDto,
  AdminStaffMemberDto,
} from "@starter/shared/types";
import type { StaffRoleValue } from "@starter/shared/validators/admin";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { ApiError } from "@/lib/api/client";
import { getAdminAuditLogs } from "../api";
import {
  useAdminAuditLogs,
  useAdminStaff,
  useAdminStaffCandidates,
  useUpdateAdminStaffRoles,
} from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";

type SystemSubTab = "team" | "audit";

const VALID_ASSIGNABLE_ROLES = new Set<string>(
  STAFF_ROLE_METADATA.map((m) => m.role),
);

const AUDIT_TARGET_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "", label: "Semua tipe target" },
  { value: "user", label: "Pengguna & Staf" },
  { value: "book", label: "Katalog Buku" },
  { value: "publisher", label: "Penerbit Mitra" },
  { value: "author_application", label: "Pengajuan Penulis" },
  { value: "community_calendar", label: "Komunitas Literasi" },
  { value: "community_event", label: "Agenda Acara" },
  { value: "event_report", label: "Laporan Acara" },
  { value: "reading_spot", label: "Sudut Baca" },
  { value: "book_review", label: "Ulasan Buku" },
  { value: "paragraph_comment", label: "Komentar Paragraf" },
  { value: "creator_post", label: "Catatan & Artikel" },
  { value: "membership_order", label: "Order Nakama" },
  { value: "economic_config", label: "Konfigurasi Ekonomi" },
  { value: "affiliate_campaign", label: "Kampanye Afiliasi" },
  { value: "royalty_settlement", label: "Royalti Bulanan" },
  { value: "escrow", label: "Kliring Escrow" },
  { value: "payout_bank_account", label: "Rekening Bank Mitra" },
  { value: "payout_disbursement", label: "Pencairan WD" },
  { value: "claim_batch", label: "Batch Kode Klaim" },
  { value: "drm_suspension", label: "Pembekuan DRM" },
];

const AUDIT_TARGET_LABELS = new Map(
  AUDIT_TARGET_OPTIONS.filter((o) => o.value).map((o) => [o.value, o.label]),
);

const AUDIT_VOLUME_CHART_CONFIG = {
  users: { label: "Pengguna", color: "var(--color-water)" },
  partners: { label: "Mitra & Katalog", color: "var(--color-green)" },
  finance: { label: "Keuangan", color: "var(--color-accent-text)" },
  moderation: { label: "Moderasi & DRM", color: "var(--color-error)" },
  system: { label: "Tim & Sistem", color: "var(--evt-accent-am)" },
} satisfies ChartConfig;

function formatShortAxisDate(raw: string): string {
  const parts = raw.split("-");
  if (parts.length !== 3) return raw;
  return `${Number(parts[2])}/${Number(parts[1])}`;
}

export function AdminSystemView({
  currentUserId,
  currentUserRole,
  initialTab,
}: {
  currentUserId: string;
  currentUserRole?: string | null;
  initialTab?: SystemSubTab;
}) {
  const navigate = useNavigate();
  const canManageTeam = roleHasPermission(currentUserRole, {
    team: ["manage"],
  });
  const canReadTeam = roleHasPermission(currentUserRole, { team: ["read"] });
  const [localSubTab, setLocalSubTab] = useState<SystemSubTab>(
    canReadTeam ? "team" : "audit",
  );
  const subTab: SystemSubTab =
    initialTab === "audit"
      ? "audit"
      : initialTab === "team" && canReadTeam
        ? "team"
        : localSubTab;

  const handleSelectSubTab = (next: SystemSubTab) => {
    setLocalSubTab(next);
    void navigate({
      to: "/admin/system",
      search: { tab: next },
      replace: true,
    });
  };

  const [editingStaff, setEditingStaff] = useState<AdminStaffMemberDto | null>(
    null,
  );
  const [addStaffOpen, setAddStaffOpen] = useState(false);

  const [auditSearchInput, setAuditSearchInput] = useState("");
  const [debouncedAuditSearch, setDebouncedAuditSearch] = useState("");
  const [auditTargetType, setAuditTargetType] = useState("");
  const [auditActorId, setAuditActorId] = useState("");
  const [auditFrom, setAuditFrom] = useState("");
  const [auditTo, setAuditTo] = useState("");
  const [auditOffset, setAuditOffset] = useState(0);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [selectedLog, setSelectedLog] = useState<AdminAuditLogDto | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedAuditSearch(auditSearchInput.trim());
      setAuditOffset(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [auditSearchInput]);

  const staffQuery = useAdminStaff(canReadTeam);
  const auditFilterParams = {
    search: debouncedAuditSearch || undefined,
    targetType: auditTargetType || undefined,
    actorUserId: auditActorId || undefined,
    from: auditFrom || undefined,
    to: auditTo || undefined,
  };
  const auditQuery = useAdminAuditLogs(
    {
      ...auditFilterParams,
      limit: 25,
      offset: auditOffset,
    },
    subTab === "audit",
  );

  const hasActiveAuditFilters = Boolean(
    auditSearchInput.trim() ||
    auditTargetType ||
    auditActorId ||
    auditFrom ||
    auditTo,
  );

  const resetAuditFilters = () => {
    setAuditSearchInput("");
    setDebouncedAuditSearch("");
    setAuditTargetType("");
    setAuditActorId("");
    setAuditFrom("");
    setAuditTo("");
    setAuditOffset(0);
  };

  const staffColumns: AdminTableColumn<AdminStaffMemberDto>[] = [
    {
      id: "name",
      header: "Anggota Staf",
      render: (row) => (
        <div className="min-w-0">
          <p className="font-semibold text-foreground truncate">{row.name}</p>
          <p className="text-xs text-muted-foreground truncate">
            {row.email}
            {row.username ? ` · @${row.username}` : ""}
          </p>
        </div>
      ),
    },
    {
      id: "roles",
      header: "Peran Aktif",
      render: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.roles.map((r) => (
            <span
              key={r}
              className="rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 text-[11px] font-medium text-foreground"
            >
              {formatStaffRolesSummary(r)}
            </span>
          ))}
        </div>
      ),
    },
    {
      id: "updatedAt",
      header: "Diperbarui",
      numeric: true,
      render: (row) => (
        <span className="text-xs text-muted-foreground">
          {new Date(row.updatedAt).toLocaleDateString("id-ID", {
            timeZone: "Asia/Jakarta",
            day: "2-digit",
            month: "short",
            year: "numeric",
          })}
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
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingStaff(row);
                }}
                className="min-h-9 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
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
          {new Date(row.createdAt).toLocaleString("id-ID", {
            timeZone: "Asia/Jakarta",
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
      ),
    },
    {
      id: "actor",
      header: "Aktor Staf",
      render: (row) => (
        <div className="min-w-0">
          <p className="text-xs font-semibold text-foreground truncate">
            {row.actorName}
          </p>
          <p className="text-[11px] text-muted-foreground truncate">
            {formatStaffRolesSummary(row.actorRole)}
          </p>
        </div>
      ),
    },
    {
      id: "action",
      header: "Aksi",
      render: (row) => (
        <span className="rounded-md bg-[var(--color-paper)] border border-[var(--color-rule)] px-2 py-0.5 font-mono text-xs font-semibold text-foreground">
          {row.action}
        </span>
      ),
    },
    {
      id: "target",
      header: "Target",
      render: (row) => (
        <div className="min-w-0">
          <p className="text-xs font-medium text-foreground">
            {AUDIT_TARGET_LABELS.get(row.targetType) ?? row.targetType}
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
    setExportingCsv(true);
    try {
      const fullRes = await getAdminAuditLogs({
        ...auditFilterParams,
        limit: 500,
        offset: 0,
      });
      const rows = fullRes.data;
      if (rows.length === 0) return;
      const csvRows = [
        [
          "Waktu",
          "Nama Staf",
          "Email Staf",
          "Peran",
          "Aksi",
          "Tipe Target",
          "ID Target",
          "Alasan",
          "Request ID",
        ],
        ...rows.map((r) => [
          r.createdAt,
          r.actorName,
          r.actorEmail,
          r.actorRole,
          r.action,
          r.targetType,
          r.targetId ?? "",
          r.reason ?? "",
          r.reqId ?? "",
        ]),
      ];
      const csv = csvRows
        .map((cols) =>
          cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","),
        )
        .join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `anzabook-audit-logs${auditFrom ? `-${auditFrom}` : ""}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportingCsv(false);
    }
  };

  const handleBarDateClick = (dateStr: string | undefined) => {
    if (!dateStr) return;
    if (auditFrom === dateStr && auditTo === dateStr) {
      setAuditFrom("");
      setAuditTo("");
    } else {
      setAuditFrom(dateStr);
      setAuditTo(dateStr);
    }
    setAuditOffset(0);
  };

  return (
    <div className="space-y-6">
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
              onClick={() => handleSelectSubTab("team")}
              className={`min-h-11 border-b-[3px] text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                subTab === "team"
                  ? "border-[var(--color-accent)] text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Anggota Tim &amp; RBAC
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "audit"}
            onClick={() => handleSelectSubTab("audit")}
            className={`min-h-11 border-b-[3px] text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              subTab === "audit"
                ? "border-[var(--color-accent)] text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Jejak Audit Sistem
          </button>
        </div>

        {subTab === "team" && canManageTeam && (
          <button
            type="button"
            onClick={() => setAddStaffOpen(true)}
            className="mb-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--color-accent)] px-3.5 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer"
          >
            <UserPlus className="size-3.5" aria-hidden="true" />
            <span>Tambah Staf Internal</span>
          </button>
        )}

        {subTab === "audit" && (
          <button
            type="button"
            onClick={() => void handleExportAuditCsv()}
            disabled={exportingCsv || !auditQuery.data?.meta.total}
            className="mb-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
          >
            {exportingCsv ? (
              <Loader2
                className="size-3.5 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : (
              <Download className="size-3.5" aria-hidden="true" />
            )}
            <span>Ekspor CSV (Hingga 500 Baris)</span>
          </button>
        )}
      </div>

      {subTab === "team" && canReadTeam && (
        <div className="space-y-6">
          <AdminDataTable
            caption="Daftar anggota tim internal AnzaBook"
            columns={staffColumns}
            rows={staffQuery.data ?? []}
            getRowKey={(r) => r.id}
            isLoading={staffQuery.isLoading}
            isError={staffQuery.isError}
            onRetry={() => void staffQuery.refetch()}
            emptyTitle="Belum ada staf terdaftar"
            emptyDescription="Tambahkan akun pengguna yang sudah terdaftar untuk diberi peran staf."
          />

          <section className="space-y-3">
            <h2 className="font-serif text-base font-bold text-foreground flex items-center gap-2">
              <Shield
                className="size-4 text-[var(--color-accent-text)]"
                aria-hidden="true"
              />
              <span>Matriks Peran RBAC (6 Role Staf Internal)</span>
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
                        <span className="text-[var(--color-accent-text)]">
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
        </div>
      )}

      {subTab === "audit" && (
        <div className="space-y-4">
          {/* Chart 6: Interactive 14-day Audit Activity Volume */}
          {auditQuery.data?.dailyVolume && (
            <figure className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <figcaption className="text-xs font-semibold text-foreground">
                    Aktivitas Audit 14 Hari Terakhir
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
                    tickFormatter={formatShortAxisDate}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tickLine={false}
                    axisLine={false}
                    width={36}
                  />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar
                    dataKey="users"
                    stackId="audit"
                    fill="var(--color-users)"
                    className="cursor-pointer"
                  />
                  <Bar
                    dataKey="partners"
                    stackId="audit"
                    fill="var(--color-partners)"
                    className="cursor-pointer"
                  />
                  <Bar
                    dataKey="finance"
                    stackId="audit"
                    fill="var(--color-finance)"
                    className="cursor-pointer"
                  />
                  <Bar
                    dataKey="moderation"
                    stackId="audit"
                    fill="var(--color-moderation)"
                    className="cursor-pointer"
                  />
                  <Bar
                    dataKey="system"
                    stackId="audit"
                    fill="var(--color-system)"
                    radius={[3, 3, 0, 0]}
                    className="cursor-pointer"
                  />
                </BarChart>
              </ChartContainer>
            </figure>
          )}

          {/* Filter Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-1 min-w-56 items-center gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 focus-within:ring-2 focus-within:ring-ring">
              <Search
                className="size-4 text-muted-foreground shrink-0"
                aria-hidden="true"
              />
              <input
                value={auditSearchInput}
                onChange={(e) => setAuditSearchInput(e.target.value)}
                aria-label="Cari catatan audit"
                placeholder="Cari aksi, alasan, atau nama staf…"
                className="min-h-10 w-full bg-transparent text-xs focus-visible:outline-none placeholder:text-muted-foreground"
              />
            </div>

            <select
              value={auditTargetType}
              onChange={(e) => {
                setAuditTargetType(e.target.value);
                setAuditOffset(0);
              }}
              aria-label="Filter tipe target"
              className="min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs text-foreground"
            >
              {AUDIT_TARGET_OPTIONS.map((opt) => (
                <option key={opt.value || "all"} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {canReadTeam && (staffQuery.data?.length ?? 0) > 0 && (
              <select
                value={auditActorId}
                onChange={(e) => {
                  setAuditActorId(e.target.value);
                  setAuditOffset(0);
                }}
                aria-label="Filter aktor staf"
                className="min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs text-foreground"
              >
                <option value="">Semua aktor staf</option>
                {(staffQuery.data ?? []).map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={auditFrom}
                onChange={(e) => {
                  setAuditFrom(e.target.value);
                  setAuditOffset(0);
                }}
                aria-label="Tanggal awal audit"
                className="min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 text-xs text-foreground"
              />
              <span className="text-xs text-muted-foreground">s/d</span>
              <input
                type="date"
                value={auditTo}
                onChange={(e) => {
                  setAuditTo(e.target.value);
                  setAuditOffset(0);
                }}
                aria-label="Tanggal akhir audit"
                className="min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 text-xs text-foreground"
              />
            </div>

            {hasActiveAuditFilters && (
              <button
                type="button"
                onClick={resetAuditFilters}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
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
            emptyDescription="Setiap tindakan sensitif staf akan tercatat otomatis di sini."
            pagination={
              auditQuery.data
                ? {
                    total: auditQuery.data.meta.total,
                    limit: auditQuery.data.meta.limit,
                    offset: auditQuery.data.meta.offset,
                    onOffsetChange: setAuditOffset,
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

function StaffRoleDialog({
  member,
  isSelf,
  onClose,
}: {
  member: AdminStaffMemberDto;
  isSelf: boolean;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const updateMutation = useUpdateAdminStaffRoles();

  const initialRoles = member.roles
    .map((r) => (r === "admin" ? "super_admin" : r))
    .filter((r): r is StaffRoleValue => VALID_ASSIGNABLE_ROLES.has(r));

  const [selectedRoles, setSelectedRoles] = useState<StaffRoleValue[]>(() => [
    ...new Set(initialRoles),
  ]);
  const [reason, setReason] = useState("");
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isRevokingAllStaffAccess =
    initialRoles.length > 0 && selectedRoles.length === 0;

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
        input: { roles: selectedRoles, reason: reason.trim() },
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Gagal memperbarui peran staf.",
      );
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-label="Atur Peran Staf Internal"
      onCancel={onClose}
      className="m-auto w-[min(94vw,30rem)] max-h-[90dvh] overflow-y-auto rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 sm:p-6 text-foreground shadow-2xl backdrop:bg-black/55"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-serif text-base font-bold">
              Atur Peran Staf Internal
            </h3>
            <p className="text-xs text-muted-foreground">
              {member.name} ({member.email})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted cursor-pointer"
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
                } ${lockedSelfSuper ? "opacity-70 cursor-not-allowed" : "cursor-pointer"}`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={lockedSelfSuper}
                  onChange={() => toggleRole(item.role)}
                  className="mt-0.5 accent-[var(--color-accent)]"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">{item.label}</p>
                  <p className="text-muted-foreground">{item.summary}</p>
                </div>
              </label>
            );
          })}
        </div>

        {isRevokingAllStaffAccess && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 space-y-2 text-xs">
            <div className="flex items-start gap-2 text-destructive font-semibold">
              <AlertTriangle
                className="size-4 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                Seluruh peran staf akan dicabut dan akun dikembalikan menjadi
                pembaca biasa.
              </span>
            </div>
            <label className="flex items-start gap-2 cursor-pointer text-foreground">
              <input
                type="checkbox"
                checked={confirmRevokeAll}
                onChange={(e) => setConfirmRevokeAll(e.target.checked)}
                className="mt-0.5 accent-[var(--color-error)]"
              />
              <span>
                Saya paham akun {member.name} tidak lagi dapat membuka konsol
                admin.
              </span>
            </label>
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
            onClick={onClose}
            className="min-h-10 rounded-xl border border-[var(--color-rule)] px-4 text-xs font-semibold hover:bg-muted cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={updateMutation.isPending}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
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
  const candidatesQuery = useAdminStaffCandidates(query);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-label="Cari Akun untuk Dijadikan Staf"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="m-auto w-[min(94vw,28rem)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 text-foreground shadow-2xl backdrop:bg-black/55"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-base font-bold">
            Cari Akun untuk Dijadikan Staf
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 focus-within:ring-2 focus-within:ring-ring">
          <Search className="size-4 text-muted-foreground" aria-hidden="true" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Cari nama, email, atau username kandidat staf"
            placeholder="Cari nama, email, atau @username…"
            className="min-h-10 w-full bg-transparent text-xs focus-visible:outline-none placeholder:text-muted-foreground"
          />
        </div>

        <div className="max-h-72 overflow-y-auto divide-y divide-[var(--color-rule)]">
          {candidatesQuery.isLoading ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Mencari akun…
            </p>
          ) : (candidatesQuery.data ?? []).length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Akun tidak ditemukan.
            </p>
          ) : (
            (candidatesQuery.data ?? []).map((candidate) => (
              <button
                key={candidate.id}
                type="button"
                onClick={() => onSelectCandidate(candidate)}
                className="flex w-full items-center justify-between gap-2 py-2.5 text-left hover:bg-muted/50 px-2 rounded-lg cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground truncate">
                    {candidate.name}
                  </p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {candidate.email}
                  </p>
                </div>
                <span className="rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 text-[10px] text-muted-foreground shrink-0">
                  {formatStaffRolesSummary(candidate.role)}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </dialog>
  );
}

function AuditLogDetailDrawer({
  log,
  onClose,
}: {
  log: AdminAuditLogDto;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-label="Detail Log Audit"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="m-0 ml-auto h-dvh max-h-dvh w-full max-w-md border-l border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-2xl backdrop:bg-black/45"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-[var(--color-rule)] px-5 py-4 shrink-0">
          <div>
            <h3 className="font-serif text-base font-bold text-foreground">
              Detail Log Audit
            </h3>
            <p className="font-mono text-xs text-muted-foreground">
              {log.action}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel detail"
            className="inline-flex size-10 items-center justify-center rounded-lg hover:bg-muted cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          <DetailRow
            label="Waktu"
            value={new Date(log.createdAt).toLocaleString("id-ID", {
              timeZone: "Asia/Jakarta",
              dateStyle: "medium",
              timeStyle: "medium",
            })}
          />
          <DetailRow
            label="Aktor Staf"
            value={`${log.actorName} (${log.actorEmail})`}
          />
          <DetailRow
            label="Peran Saat Aksi"
            value={formatStaffRolesSummary(log.actorRole)}
          />
          <DetailRow
            label="Target"
            value={`${AUDIT_TARGET_LABELS.get(log.targetType) ?? log.targetType}${log.targetId ? ` / ${log.targetId}` : ""}`}
            mono
          />
          <DetailRow label="Alasan" value={log.reason || "-"} />
          <DetailRow label="Request ID" value={log.reqId || "-"} mono />
          <DetailRow label="Alamat IP" value={log.ipAddress || "-"} mono />

          <div className="space-y-1.5">
            <p className="font-semibold text-muted-foreground">
              Metadata Perubahan (Disanitasi)
            </p>
            <pre className="overflow-x-auto rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 font-mono text-[11px] leading-relaxed text-foreground">
              {JSON.stringify(log.metadataJson ?? {}, null, 2)}
            </pre>
          </div>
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
