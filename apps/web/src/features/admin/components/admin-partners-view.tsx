import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { roleHasPermission } from "@starter/shared/permissions";
import type {
  AdminAuthorApplicationDto,
  AdminPartnerCommunityRowDto,
  AdminPartnerPublisherRowDto,
} from "@starter/shared/types";
import { ApiError } from "@/lib/api/client";
import {
  useAddAdminCommunityMember,
  useAddAdminPublisherMember,
  useAdminAuthorApplications,
  useAdminCommunityMembers,
  useAdminPartnerCommunities,
  useAdminPartnerPublishers,
  useAdminPublisherMembers,
  useRemoveAdminCommunityMember,
  useRemoveAdminPublisherMember,
  useReviewAuthorApplication,
  useVerifyCalendar,
  useVerifyPublisher,
} from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";

type PartnerPillar = "publishers" | "authors" | "communities";

function getErr(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Gagal memproses tindakan mitra.";
}

type AdminPartnersViewProps = {
  currentUserRole: string | null | undefined;
};

export function AdminPartnersView({ currentUserRole }: AdminPartnersViewProps) {
  const canManagePubAuthor = roleHasPermission(currentUserRole, {
    partners: ["verify-publisher-author"],
  });
  const canManageCommunity = roleHasPermission(currentUserRole, {
    partners: ["verify-community"],
  });
  const canManage = canManagePubAuthor || canManageCommunity;
  const [pillar, setPillar] = useState<PartnerPillar>("publishers");
  const [statusFilter, setStatusFilter] = useState("all");
  const [offset, setOffset] = useState(0);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Reject confirmation dialog
  const [rejectTarget, setRejectTarget] = useState<
    | { kind: "publisher"; id: string; label: string }
    | { kind: "author"; id: string; label: string }
    | { kind: "community"; id: string; label: string }
    | null
  >(null);
  const [rejectReason, setRejectReason] = useState("");

  // Member management drawer/dialog
  const [memberTarget, setMemberTarget] = useState<
    | { kind: "publisher"; id: string; label: string }
    | { kind: "community"; id: string; label: string }
    | null
  >(null);
  const [newMemberEmail, setNewMemberEmail] = useState("");
  const [newMemberRole, setNewMemberRole] = useState("editor");
  const [newMemberReason, setNewMemberReason] = useState("");

  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const publishersQuery = useAdminPartnerPublishers({
    status: statusFilter === "all" ? undefined : statusFilter,
    limit: 25,
    offset,
  });
  const authorsQuery = useAdminAuthorApplications({
    status: statusFilter === "all" ? undefined : statusFilter,
  });
  const communitiesQuery = useAdminPartnerCommunities({
    status: statusFilter === "all" ? undefined : statusFilter,
    limit: 25,
    offset,
  });

  const pubMembersQuery = useAdminPublisherMembers(
    memberTarget?.kind === "publisher" ? memberTarget.id : "",
  );
  const comMembersQuery = useAdminCommunityMembers(
    memberTarget?.kind === "community" ? memberTarget.id : "",
  );

  const verifyPublisherMutation = useVerifyPublisher();
  const reviewAuthorMutation = useReviewAuthorApplication();
  const verifyCalendarMutation = useVerifyCalendar();
  const addPubMemberMutation = useAddAdminPublisherMember();
  const removePubMemberMutation = useRemoveAdminPublisherMember();
  const addComMemberMutation = useAddAdminCommunityMember();
  const removeComMemberMutation = useRemoveAdminCommunityMember();

  const dialogOpen = Boolean(rejectTarget || memberTarget);
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (dialogOpen) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [dialogOpen]);

  const handleQuickApprovePublisher = useCallback(
    async (row: AdminPartnerPublisherRowDto) => {
      setErrorMsg(null);
      setFeedback(null);
      try {
        await verifyPublisherMutation.mutateAsync({
          id: row.id,
          input: { verificationStatus: "verified" },
        });
        setFeedback(`Penerbit "${row.name}" berhasil diverifikasi.`);
      } catch (err) {
        setErrorMsg(getErr(err));
      }
    },
    [verifyPublisherMutation],
  );

  const handleQuickApproveAuthor = useCallback(
    async (row: AdminAuthorApplicationDto) => {
      setErrorMsg(null);
      setFeedback(null);
      try {
        await reviewAuthorMutation.mutateAsync({
          id: row.id,
          input: { status: "verified" },
        });
        setFeedback(`Penulis "${row.penName}" berhasil disetujui.`);
      } catch (err) {
        setErrorMsg(getErr(err));
      }
    },
    [reviewAuthorMutation],
  );

  const handleSetCommunityStatus = useCallback(
    async (
      row: AdminPartnerCommunityRowDto,
      nextStatus: "verified" | "trusted",
    ) => {
      setErrorMsg(null);
      setFeedback(null);
      try {
        await verifyCalendarMutation.mutateAsync({
          id: row.id,
          input: { verificationStatus: nextStatus },
        });
        setFeedback(
          `Komunitas "${row.name}" diubah menjadi ${nextStatus === "trusted" ? "Trusted" : "Terverifikasi"}.`,
        );
      } catch (err) {
        setErrorMsg(getErr(err));
      }
    },
    [verifyCalendarMutation],
  );

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setErrorMsg(null);
    const reason = rejectReason.trim();
    try {
      if (rejectTarget.kind === "publisher") {
        await verifyPublisherMutation.mutateAsync({
          id: rejectTarget.id,
          input: { verificationStatus: "rejected", rejectionReason: reason },
        });
      } else if (rejectTarget.kind === "author") {
        await reviewAuthorMutation.mutateAsync({
          id: rejectTarget.id,
          input: { status: "rejected", rejectionReason: reason },
        });
      } else {
        await verifyCalendarMutation.mutateAsync({
          id: rejectTarget.id,
          input: { verificationStatus: "rejected", rejectionReason: reason },
        });
      }
      setFeedback(`Pengajuan "${rejectTarget.label}" telah ditolak.`);
      setRejectTarget(null);
      setRejectReason("");
    } catch (err) {
      setErrorMsg(getErr(err));
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberTarget) return;
    setErrorMsg(null);
    try {
      if (memberTarget.kind === "publisher") {
        await addPubMemberMutation.mutateAsync({
          publisherId: memberTarget.id,
          input: {
            email: newMemberEmail.trim(),
            role: newMemberRole as "owner" | "editor" | "finance",
            reason: newMemberReason.trim(),
          },
        });
      } else {
        await addComMemberMutation.mutateAsync({
          calendarId: memberTarget.id,
          input: {
            email: newMemberEmail.trim(),
            role: newMemberRole as
              "owner" | "admin" | "checkin_staff" | "member",
            reason: newMemberReason.trim(),
          },
        });
      }
      setNewMemberEmail("");
      setNewMemberReason("");
      setFeedback("Pengurus berhasil ditambahkan.");
    } catch (err) {
      setErrorMsg(getErr(err));
    }
  };

  const publisherColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminPartnerPublisherRowDto>>
  >(
    () => [
      {
        id: "name",
        header: "Penerbit & Legalitas",
        render: (row) => (
          <div>
            <p className="font-semibold text-foreground">{row.name}</p>
            <p className="text-xs text-muted-foreground">
              /p/{row.slug} · {row.countryCode}
              {row.registrationType ? ` · ${row.registrationType}` : ""}
              {row.registrationNumber || row.ikapiNumber
                ? ` · ${row.registrationNumber || row.ikapiNumber}`
                : ""}
            </p>
          </div>
        ),
      },
      {
        id: "counts",
        header: "Buku / Pengurus",
        align: "right",
        numeric: true,
        render: (row) => `${row.booksCount} / ${row.membersCount}`,
      },
      {
        id: "status",
        header: "Status",
        render: (row) => (
          <span className="inline-flex rounded-full border border-[var(--color-rule)] bg-muted px-2.5 py-0.5 text-xs font-semibold capitalize">
            {row.verificationStatus}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) => (
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setNewMemberRole("editor");
                setMemberTarget({
                  kind: "publisher",
                  id: row.id,
                  label: row.name,
                });
              }}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-xs font-medium cursor-pointer"
            >
              <Users className="size-3.5" aria-hidden="true" />
              Pengurus
            </button>
            {canManagePubAuthor && row.verificationStatus !== "verified" && (
              <button
                type="button"
                onClick={() => void handleQuickApprovePublisher(row)}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white cursor-pointer"
              >
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                Setujui
              </button>
            )}
            {canManagePubAuthor && row.verificationStatus !== "rejected" && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setRejectReason("");
                  setRejectTarget({
                    kind: "publisher",
                    id: row.id,
                    label: row.name,
                  });
                }}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 text-xs font-semibold text-red-700 dark:text-red-300 cursor-pointer"
              >
                <XCircle className="size-3.5" aria-hidden="true" />
                Tolak
              </button>
            )}
          </div>
        ),
      },
    ],
    [canManagePubAuthor, handleQuickApprovePublisher],
  );

  const authorColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminAuthorApplicationDto>>
  >(
    () => [
      {
        id: "author",
        header: "Nama Penulis & Akun",
        render: (row) => (
          <div>
            <p className="font-semibold text-foreground">{row.penName}</p>
            <p className="text-xs text-muted-foreground">
              {row.userName || "-"} · {row.userEmail || row.userId}
            </p>
          </div>
        ),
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
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) =>
          canManage ? (
            <div className="inline-flex items-center gap-1.5">
              {row.status !== "verified" && (
                <button
                  type="button"
                  onClick={() => void handleQuickApproveAuthor(row)}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white cursor-pointer"
                >
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  Setujui
                </button>
              )}
              {row.status !== "rejected" && (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setRejectReason("");
                    setRejectTarget({
                      kind: "author",
                      id: row.id,
                      label: row.penName,
                    });
                  }}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 text-xs font-semibold text-red-700 dark:text-red-300 cursor-pointer"
                >
                  <XCircle className="size-3.5" aria-hidden="true" />
                  Tolak
                </button>
              )}
            </div>
          ) : null,
      },
    ],
    [canManage, handleQuickApproveAuthor],
  );

  const communityColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminPartnerCommunityRowDto>>
  >(
    () => [
      {
        id: "name",
        header: "Komunitas Literasi",
        render: (row) => (
          <div>
            <p className="font-semibold text-foreground">{row.name}</p>
            <p className="text-xs text-muted-foreground">
              /c/{row.slug} · {row.city || "Global"}
            </p>
          </div>
        ),
      },
      {
        id: "counts",
        header: "Acara / Pengurus",
        align: "right",
        numeric: true,
        render: (row) => `${row.eventsCount} / ${row.membersCount}`,
      },
      {
        id: "status",
        header: "Status",
        render: (row) => (
          <span className="inline-flex rounded-full border border-[var(--color-rule)] bg-muted px-2.5 py-0.5 text-xs font-semibold capitalize">
            {row.verificationStatus}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) => (
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setNewMemberRole("admin");
                setMemberTarget({
                  kind: "community",
                  id: row.id,
                  label: row.name,
                });
              }}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-xs font-medium cursor-pointer"
            >
              <Users className="size-3.5" aria-hidden="true" />
              Pengurus
            </button>
            {canManageCommunity && row.verificationStatus === "pending" && (
              <button
                type="button"
                onClick={() => void handleSetCommunityStatus(row, "verified")}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white cursor-pointer"
              >
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                Verifikasi
              </button>
            )}
            {canManageCommunity && row.verificationStatus !== "trusted" && (
              <button
                type="button"
                onClick={() => void handleSetCommunityStatus(row, "trusted")}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-foreground px-2.5 text-xs font-semibold text-background cursor-pointer"
              >
                <ShieldCheck className="size-3.5" aria-hidden="true" />
                Trusted
              </button>
            )}
            {canManageCommunity && row.verificationStatus !== "rejected" && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setRejectReason("");
                  setRejectTarget({
                    kind: "community",
                    id: row.id,
                    label: row.name,
                  });
                }}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 text-xs font-semibold text-red-700 dark:text-red-300 cursor-pointer"
              >
                <XCircle className="size-3.5" aria-hidden="true" />
                Tolak
              </button>
            )}
          </div>
        ),
      },
    ],
    [canManageCommunity, handleSetCommunityStatus],
  );

  const activeMembers =
    memberTarget?.kind === "publisher"
      ? (pubMembersQuery.data ?? [])
      : (comMembersQuery.data ?? []);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-serif text-xl font-bold text-foreground">
          Mitra Ekosistem (3 Pilar Partner Program)
        </h2>
        <p className="text-sm text-muted-foreground">
          Verifikasi legalitas global Penerbit Mitra, Penulis Resmi, dan
          Komunitas Literasi serta kelola pengurus langsung dari konsol.
        </p>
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

      {errorMsg && !dialogOpen && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {errorMsg}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-rule)] pb-1">
        <div
          role="tablist"
          className="flex items-center gap-1.5 overflow-x-auto"
        >
          {(
            [
              { id: "publishers", label: "Penerbit Mitra" },
              { id: "authors", label: "Penulis Resmi" },
              { id: "communities", label: "Komunitas Literasi" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={pillar === tab.id}
              onClick={() => {
                setPillar(tab.id);
                setOffset(0);
              }}
              className={`min-h-10 shrink-0 whitespace-nowrap rounded-t-xl px-4 text-xs font-semibold cursor-pointer ${
                pillar === tab.id
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter status verifikasi"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setOffset(0);
          }}
          className="min-h-9 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium"
        >
          <option value="all">Semua Status</option>
          <option value="pending">Menunggu</option>
          <option value="verified">Terverifikasi</option>
          {pillar === "communities" && <option value="trusted">Trusted</option>}
          <option value="rejected">Ditolak</option>
        </select>
      </div>

      {pillar === "publishers" && (
        <AdminDataTable
          caption="Daftar Penerbit Mitra"
          columns={publisherColumns}
          rows={publishersQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={publishersQuery.isLoading}
          emptyTitle="Belum ada penerbit terdaftar"
          pagination={
            publishersQuery.data
              ? {
                  total: publishersQuery.data.meta.total,
                  limit: publishersQuery.data.meta.limit,
                  offset: publishersQuery.data.meta.offset,
                  onOffsetChange: setOffset,
                }
              : undefined
          }
        />
      )}

      {pillar === "authors" && (
        <AdminDataTable
          caption="Daftar Pengajuan Penulis Resmi"
          columns={authorColumns}
          rows={authorsQuery.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={authorsQuery.isLoading}
          emptyTitle="Belum ada pengajuan penulis"
        />
      )}

      {pillar === "communities" && (
        <AdminDataTable
          caption="Daftar Komunitas Literasi"
          columns={communityColumns}
          rows={communitiesQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          isLoading={communitiesQuery.isLoading}
          emptyTitle="Belum ada komunitas literasi terdaftar"
          pagination={
            communitiesQuery.data
              ? {
                  total: communitiesQuery.data.meta.total,
                  limit: communitiesQuery.data.meta.limit,
                  offset: communitiesQuery.data.meta.offset,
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
          setRejectTarget(null);
          setMemberTarget(null);
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) {
            setRejectTarget(null);
            setMemberTarget(null);
          }
        }}
        className="m-auto w-[min(94vw,480px)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        {rejectTarget && (
          <form onSubmit={handleRejectSubmit} className="p-5 sm:p-6 space-y-4">
            <h3 className="font-serif text-lg font-bold">
              Tolak Pengajuan {rejectTarget.label}
            </h3>
            <div>
              <label
                htmlFor="reject-reason"
                className="block text-xs font-semibold mb-1"
              >
                Alasan penolakan (wajib, minimal 5 karakter)
              </label>
              <textarea
                id="reject-reason"
                rows={3}
                required
                minLength={5}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Jelaskan dokumen atau persyaratan yang perlu dilengkapi..."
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
                onClick={() => setRejectTarget(null)}
                className="min-h-10 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-10 rounded-xl bg-red-600 px-4 text-xs font-semibold text-white cursor-pointer"
              >
                Konfirmasi Tolak
              </button>
            </div>
          </form>
        )}

        {memberTarget && (
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-serif text-lg font-bold">
                  Kelola Pengurus: {memberTarget.label}
                </h3>
                <p className="text-xs text-muted-foreground">
                  Tambahkan atau cabut akses pengurus via email terdaftar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMemberTarget(null)}
                aria-label="Tutup dialog"
                className="p-1 cursor-pointer"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <ul className="divide-y divide-[var(--color-rule)] max-h-48 overflow-y-auto text-xs">
              {activeMembers.length === 0 ? (
                <li className="py-3 text-muted-foreground">
                  Belum ada pengurus terdaftar.
                </li>
              ) : (
                activeMembers.map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center justify-between gap-2 py-2"
                  >
                    <div>
                      <p className="font-semibold text-foreground">{m.name}</p>
                      <p className="text-muted-foreground">
                        {m.email} · <span className="capitalize">{m.role}</span>
                      </p>
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => {
                          if (memberTarget.kind === "publisher") {
                            void removePubMemberMutation.mutateAsync({
                              publisherId: memberTarget.id,
                              memberId: m.id,
                            });
                          } else {
                            void removeComMemberMutation.mutateAsync({
                              calendarId: memberTarget.id,
                              memberId: m.id,
                            });
                          }
                        }}
                        aria-label={`Hapus ${m.name}`}
                        className="p-1.5 rounded-lg text-red-600 hover:bg-red-500/10 cursor-pointer"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))
              )}
            </ul>

            {canManage && (
              <form
                onSubmit={handleAddMember}
                className="space-y-3 border-t border-[var(--color-rule)] pt-4"
              >
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="email"
                    required
                    value={newMemberEmail}
                    onChange={(e) => setNewMemberEmail(e.target.value)}
                    placeholder="email@pengurus.com"
                    aria-label="Email pengurus"
                    className="col-span-2 min-h-9 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs"
                  />
                  <select
                    aria-label="Peran pengurus"
                    value={newMemberRole}
                    onChange={(e) => setNewMemberRole(e.target.value)}
                    className="min-h-9 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 text-xs"
                  >
                    {memberTarget.kind === "publisher" ? (
                      <>
                        <option value="owner">Owner</option>
                        <option value="editor">Editor</option>
                        <option value="finance">Finance</option>
                      </>
                    ) : (
                      <>
                        <option value="owner">Owner</option>
                        <option value="admin">Admin</option>
                        <option value="checkin_staff">Check-in</option>
                      </>
                    )}
                  </select>
                </div>
                <input
                  required
                  minLength={5}
                  value={newMemberReason}
                  onChange={(e) => setNewMemberReason(e.target.value)}
                  placeholder="Catatan audit penambahan pengurus..."
                  aria-label="Catatan audit"
                  className="w-full min-h-9 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs"
                />
                {errorMsg && (
                  <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                    {errorMsg}
                  </p>
                )}
                <button
                  type="submit"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-foreground px-3.5 text-xs font-semibold text-background cursor-pointer"
                >
                  <UserPlus className="size-3.5" aria-hidden="true" />
                  Tambah Pengurus
                </button>
              </form>
            )}
          </div>
        )}
      </dialog>
    </div>
  );
}
