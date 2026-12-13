import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  Handshake,
  RefreshCw,
  RotateCcw,
  Search,
  X,
  XCircle,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { roleHasPermission } from "@starter/shared/permissions";
import type {
  AdminPartnerAuthorRowDto,
  AdminPartnerCommunityRowDto,
  AdminPartnerMemberDto,
  AdminPartnerPublisherRowDto,
} from "@starter/shared/types";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { ApiError } from "@/lib/api/client";
import {
  CountryFlagLabel,
  PartnerVerificationPill,
  SafePartnerAvatar,
  formatCommunityTypeLabel,
  formatCountryOptionLabel,
  formatRegistrationTypeLabel,
  usePrefersReducedMotion,
} from "../admin-catalog-partners-formatters";
import {
  adminBadgeToneClass,
  formatDateTimeId,
} from "../admin-finance-formatters";
import {
  useAddAdminCommunityMember,
  useAddAdminPublisherMember,
  useAdminPartnerAuthorDossier,
  useAdminPartnerAuthors,
  useAdminPartnerCommunities,
  useAdminPartnerCommunityDossier,
  useAdminPartnerPublisherDossier,
  useAdminPartnerPublishers,
  useAdminPartnersSummary,
  useRemoveAdminCommunityMember,
  useRemoveAdminPublisherMember,
  useReviewAuthorApplication,
  useUpdateAdminAuthorBookLink,
  useUpdateAdminCommunityMemberRole,
  useUpdateAdminPublisherLegality,
  useUpdateAdminPublisherMemberRole,
  useVerifyCalendar,
  useVerifyPublisher,
} from "../hooks";
import { AdminDataTable, type AdminTableColumn } from "./admin-data-table";
import {
  AuthorDossierBody,
  CommunityDossierBody,
  PublisherDossierBody,
} from "./admin-partners-dossier";

export type AdminPartnerPillar = "publishers" | "authors" | "communities";

export type AdminPartnersSearchState = {
  pillar?: AdminPartnerPillar;
  q?: string;
  status?: "all" | "pending" | "verified" | "rejected";
  countryCode?: string;
  registrationType?:
    | "all"
    | "isbn_prefix"
    | "association_member"
    | "business_entity"
    | "indie_imprint";
  type?: "all" | "community" | "author" | "publisher";
  sortBy?: "createdAt" | "name";
  sortDir?: "asc" | "desc";
  offset?: number;
  partnerId?: string;
};

type AdminPartnersViewProps = {
  currentUserRole: string | null | undefined;
  defaultPillar: AdminPartnerPillar;
  search: AdminPartnersSearchState;
  onSearchChange: (patch: Partial<AdminPartnersSearchState>) => void;
};

const PILLAR_TABS: ReadonlyArray<{ id: AdminPartnerPillar; label: string }> = [
  { id: "publishers", label: "Penerbit Mitra" },
  { id: "authors", label: "Penulis Resmi" },
  { id: "communities", label: "Komunitas Literasi" },
];

const partnersChartConfig = {
  pending: { label: "Menunggu", color: "var(--color-accent)" },
  verified: {
    label: "Terverifikasi",
    theme: { light: "#1d9bf0", dark: "#38a8f5" },
  },
  rejected: { label: "Ditolak", color: "var(--color-error)" },
} satisfies ChartConfig;

function getErr(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Gagal memproses tindakan mitra.";
}

export function AdminPartnersView({
  currentUserRole,
  defaultPillar,
  search,
  onSearchChange,
}: AdminPartnersViewProps) {
  const canManagePubAuthor = roleHasPermission(currentUserRole, {
    partners: ["verify-publisher-author"],
  });
  const canManageCommunity = roleHasPermission(currentUserRole, {
    partners: ["verify-community"],
  });
  const canManageCommunityMembers = roleHasPermission(currentUserRole, {
    partners: ["manage-community-members"],
  });
  const reducedMotion = usePrefersReducedMotion();

  const pillar: AdminPartnerPillar = search.pillar ?? defaultPillar;
  const statusFilter = search.status ?? "all";
  const countryCode = search.countryCode ?? "";
  const registrationType = search.registrationType ?? "all";
  const communityType = search.type ?? "all";
  const sortDir = search.sortDir ?? "desc";
  const offset = search.offset ?? 0;
  const selectedPartnerId = search.partnerId ?? "";

  const effectiveSortBy = search.sortBy === "name" ? "name" : "createdAt";

  const [searchInput, setSearchInput] = useState(search.q ?? "");
  const [prevQ, setPrevQ] = useState(search.q ?? "");
  if ((search.q ?? "") !== prevQ) {
    setPrevQ(search.q ?? "");
    setSearchInput(search.q ?? "");
  }

  const [chartOpen, setChartOpen] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [rejectTarget, setRejectTarget] = useState<{
    kind: "publisher" | "author" | "community";
    id: string;
    label: string;
    isRevoke: boolean;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectUnlinkBooks, setRejectUnlinkBooks] = useState(false);
  const [rejectError, setRejectError] = useState<string | null>(null);

  const [removeMemberTarget, setRemoveMemberTarget] = useState<{
    kind: "publisher" | "community";
    orgId: string;
    member: AdminPartnerMemberDto;
  } | null>(null);
  const [removeMemberReason, setRemoveMemberReason] = useState("");
  const [removeMemberError, setRemoveMemberError] = useState<string | null>(
    null,
  );

  const dossierDialogRef = useRef<HTMLDialogElement | null>(null);
  const actionDialogRef = useRef<HTMLDialogElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    const current = (search.q ?? "").trim();
    if (trimmed === current) return;
    const timer = window.setTimeout(() => {
      onSearchChange({ q: trimmed || undefined, offset: 0 });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, search.q, onSearchChange]);

  const summaryQuery = useAdminPartnersSummary();

  const publishersQuery = useAdminPartnerPublishers(
    {
      search: search.q || undefined,
      status: statusFilter as "all" | "pending" | "verified" | "rejected",
      countryCode: countryCode || undefined,
      registrationType,
      sortBy: effectiveSortBy === "name" ? "name" : "createdAt",
      sortDir,
      limit: 25,
      offset,
    },
    { enabled: pillar === "publishers" },
  );

  const authorsQuery = useAdminPartnerAuthors(
    {
      search: search.q || undefined,
      status: statusFilter as "all" | "pending" | "verified" | "rejected",
      sortBy: effectiveSortBy === "name" ? "name" : "createdAt",
      sortDir,
      limit: 25,
      offset,
    },
    { enabled: pillar === "authors" },
  );

  const communitiesQuery = useAdminPartnerCommunities(
    {
      search: search.q || undefined,
      status: statusFilter,
      type: communityType,
      sortBy: effectiveSortBy === "name" ? "name" : "createdAt",
      sortDir,
      limit: 25,
      offset,
    },
    { enabled: pillar === "communities" },
  );

  const publisherDossierQuery = useAdminPartnerPublisherDossier(
    pillar === "publishers" ? selectedPartnerId : "",
  );
  const authorDossierQuery = useAdminPartnerAuthorDossier(
    pillar === "authors" ? selectedPartnerId : "",
  );
  const communityDossierQuery = useAdminPartnerCommunityDossier(
    pillar === "communities" ? selectedPartnerId : "",
  );

  const verifyPublisherMutation = useVerifyPublisher();
  const updatePublisherLegalityMutation = useUpdateAdminPublisherLegality();
  const reviewAuthorMutation = useReviewAuthorApplication();
  const updateAuthorBookLinkMutation = useUpdateAdminAuthorBookLink();
  const verifyCalendarMutation = useVerifyCalendar();
  const addPubMemberMutation = useAddAdminPublisherMember();
  const updatePubMemberRoleMutation = useUpdateAdminPublisherMemberRole();
  const removePubMemberMutation = useRemoveAdminPublisherMember();
  const addComMemberMutation = useAddAdminCommunityMember();
  const updateComMemberRoleMutation = useUpdateAdminCommunityMemberRole();
  const removeComMemberMutation = useRemoveAdminCommunityMember();

  const isAnyMutating =
    verifyPublisherMutation.isPending ||
    updatePublisherLegalityMutation.isPending ||
    reviewAuthorMutation.isPending ||
    updateAuthorBookLinkMutation.isPending ||
    verifyCalendarMutation.isPending ||
    addPubMemberMutation.isPending ||
    updatePubMemberRoleMutation.isPending ||
    removePubMemberMutation.isPending ||
    addComMemberMutation.isPending ||
    updateComMemberRoleMutation.isPending ||
    removeComMemberMutation.isPending;

  const actionDialogOpen = Boolean(rejectTarget || removeMemberTarget);

  useEffect(() => {
    const dlg = dossierDialogRef.current;
    if (!dlg) return;
    if (selectedPartnerId) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [selectedPartnerId]);

  useEffect(() => {
    const dlg = actionDialogRef.current;
    if (!dlg) return;
    if (actionDialogOpen) {
      if (!dlg.open) dlg.showModal();
      dlg.querySelector<HTMLButtonElement>("[data-dialog-cancel]")?.focus();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [actionDialogOpen]);

  const closeDossier = useCallback(() => {
    onSearchChange({ partnerId: undefined });
  }, [onSearchChange]);

  const openDossier = useCallback(
    (partnerId: string) => {
      setErrorMsg(null);
      onSearchChange({ partnerId });
    },
    [onSearchChange],
  );

  const switchPillar = useCallback(
    (nextPillar: AdminPartnerPillar) => {
      onSearchChange({
        pillar: nextPillar,
        status: statusFilter,
        sortBy: "createdAt",
        sortDir: "desc",
        offset: 0,
        partnerId: undefined,
      });
    },
    [onSearchChange, statusFilter],
  );

  const handleTabKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % PILLAR_TABS.length;
    else if (e.key === "ArrowLeft")
      nextIdx = (idx - 1 + PILLAR_TABS.length) % PILLAR_TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = PILLAR_TABS.length - 1;
    else return;
    e.preventDefault();
    const target = PILLAR_TABS[nextIdx];
    if (target) {
      switchPillar(target.id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  const handleSortChange = useCallback(
    (columnId: string) => {
      const typedCol =
        columnId === "name" || columnId === "createdAt"
          ? columnId
          : "createdAt";
      if (effectiveSortBy === typedCol) {
        onSearchChange({
          sortBy: typedCol,
          sortDir: sortDir === "desc" ? "asc" : "desc",
          offset: 0,
        });
      } else {
        onSearchChange({ sortBy: typedCol, sortDir: "desc", offset: 0 });
      }
    },
    [effectiveSortBy, sortDir, onSearchChange],
  );

  const handleQuickApprovePublisher = useCallback(
    async (id: string, name: string) => {
      setErrorMsg(null);
      setFeedback(null);
      try {
        await verifyPublisherMutation.mutateAsync({
          id,
          input: { verificationStatus: "verified" },
        });
        setFeedback(`Penerbit "${name}" berhasil diverifikasi.`);
      } catch (err) {
        setErrorMsg(getErr(err));
      }
    },
    [verifyPublisherMutation],
  );

  const handleQuickApproveAuthor = useCallback(
    async (id: string, name: string) => {
      setErrorMsg(null);
      setFeedback(null);
      try {
        await reviewAuthorMutation.mutateAsync({
          id,
          input: { status: "verified" },
        });
        setFeedback(
          `Penulis "${name}" berhasil disetujui sebagai Penulis Resmi.`,
        );
      } catch (err) {
        setErrorMsg(getErr(err));
      }
    },
    [reviewAuthorMutation],
  );

  const handleQuickApproveCommunity = useCallback(
    async (id: string, name: string) => {
      setErrorMsg(null);
      setFeedback(null);
      try {
        await verifyCalendarMutation.mutateAsync({
          id,
          input: { verificationStatus: "verified" },
        });
        setFeedback(`Komunitas "${name}" berhasil diverifikasi.`);
      } catch (err) {
        setErrorMsg(getErr(err));
      }
    },
    [verifyCalendarMutation],
  );

  const openRejectDialog = useCallback(
    (target: {
      kind: "publisher" | "author" | "community";
      id: string;
      label: string;
      isRevoke: boolean;
    }) => {
      setRejectError(null);
      setRejectReason("");
      setRejectUnlinkBooks(false);
      setRejectTarget(target);
    },
    [],
  );

  const handleRejectSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setRejectError(null);
    const trimmed = rejectReason.trim();
    if (trimmed.length < 5) {
      setRejectError("Alasan penolakan atau pencabutan minimal 5 karakter.");
      return;
    }
    try {
      if (rejectTarget.kind === "publisher") {
        await verifyPublisherMutation.mutateAsync({
          id: rejectTarget.id,
          input: { verificationStatus: "rejected", rejectionReason: trimmed },
        });
      } else if (rejectTarget.kind === "author") {
        await reviewAuthorMutation.mutateAsync({
          id: rejectTarget.id,
          input: {
            status: "rejected",
            rejectionReason: trimmed,
            unlinkBooks: rejectTarget.isRevoke ? rejectUnlinkBooks : undefined,
          },
        });
      } else {
        await verifyCalendarMutation.mutateAsync({
          id: rejectTarget.id,
          input: { verificationStatus: "rejected", rejectionReason: trimmed },
        });
      }
      setFeedback(
        rejectTarget.isRevoke
          ? `Verifikasi "${rejectTarget.label}" berhasil dicabut.`
          : `Pengajuan "${rejectTarget.label}" telah ditolak.`,
      );
      setRejectTarget(null);
      setRejectReason("");
      setRejectUnlinkBooks(false);
    } catch (err) {
      setRejectError(getErr(err));
    }
  };

  const handleConfirmRemoveMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!removeMemberTarget) return;
    setRemoveMemberError(null);
    const trimmed = removeMemberReason.trim();
    if (trimmed.length < 5) {
      setRemoveMemberError("Alasan penghapusan pengurus minimal 5 karakter.");
      return;
    }
    try {
      if (removeMemberTarget.kind === "publisher") {
        await removePubMemberMutation.mutateAsync({
          publisherId: removeMemberTarget.orgId,
          memberId: removeMemberTarget.member.id,
          reason: trimmed,
        });
      } else {
        await removeComMemberMutation.mutateAsync({
          calendarId: removeMemberTarget.orgId,
          memberId: removeMemberTarget.member.id,
          reason: trimmed,
        });
      }
      setFeedback(
        `Pengurus "${removeMemberTarget.member.name}" berhasil dihapus.`,
      );
      setRemoveMemberTarget(null);
      setRemoveMemberReason("");
    } catch (err) {
      setRemoveMemberError(getErr(err));
    }
  };

  const publisherColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminPartnerPublisherRowDto>>
  >(
    () => [
      {
        id: "name",
        header: "Penerbit & Legalitas",
        sortable: true,
        render: (row) => (
          <div className="flex items-center gap-3 min-w-[240px]">
            <SafePartnerAvatar src={row.logoUrl} name={row.name} />
            <div className="min-w-0">
              <p className="font-semibold text-foreground truncate max-w-[230px]">
                {row.name}
              </p>
              <p className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground max-w-[260px]">
                <span className="truncate">/p/{row.slug}</span>
                <span aria-hidden="true">·</span>
                <CountryFlagLabel
                  code={row.countryCode}
                  size="sm"
                  className="font-sans text-foreground/85 shrink-0"
                />
                {row.city && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate font-sans">{row.city}</span>
                  </>
                )}
              </p>
              <p className="text-[11px] text-muted-foreground truncate max-w-[230px]">
                {formatRegistrationTypeLabel(row.registrationType)}
                {row.registrationNumber || row.ikapiNumber
                  ? ` · ${row.registrationNumber || row.ikapiNumber}`
                  : ""}
              </p>
            </div>
          </div>
        ),
      },
      {
        id: "counts",
        header: "Buku / Pengurus",
        align: "right",
        numeric: true,
        render: (row) => (
          <div className="font-mono text-xs tabular-nums">
            <p className="text-foreground">
              {row.activeBooksCount.toLocaleString("id-ID")} /{" "}
              {row.membersCount.toLocaleString("id-ID")}
            </p>
            {row.booksCount > row.activeBooksCount && (
              <p className="text-[11px] text-muted-foreground">
                ({row.booksCount} total)
              </p>
            )}
          </div>
        ),
      },
      {
        id: "status",
        header: "Status",
        render: (row) => (
          <PartnerVerificationPill
            status={row.verificationStatus}
            entityType="publisher"
          />
        ),
      },
      {
        id: "createdAt",
        header: "Terdaftar",
        align: "right",
        numeric: true,
        sortable: true,
        render: (row) => (
          <span className="font-mono text-xs text-muted-foreground whitespace-nowrap">
            {formatDateTimeId(row.createdAt)}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) => (
          <div
            className="inline-flex items-center justify-end gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => openDossier(row.id)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Eye className="size-3.5" aria-hidden="true" />
              Dossier
            </button>
            {canManagePubAuthor && row.verificationStatus !== "verified" && (
              <button
                type="button"
                disabled={isAnyMutating}
                onClick={() =>
                  void handleQuickApprovePublisher(row.id, row.name)
                }
                className={`inline-flex min-h-11 items-center gap-1 rounded-xl border px-3 text-xs font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring ${adminBadgeToneClass("verified")}`}
              >
                <CheckCircle2
                  className="size-3.5 text-[var(--color-verified)]"
                  aria-hidden="true"
                />
                Setujui
              </button>
            )}
            {canManagePubAuthor && row.verificationStatus !== "rejected" && (
              <button
                type="button"
                disabled={isAnyMutating}
                onClick={() =>
                  openRejectDialog({
                    kind: "publisher",
                    id: row.id,
                    label: row.name,
                    isRevoke: row.verificationStatus === "verified",
                  })
                }
                className={`inline-flex min-h-11 items-center gap-1 rounded-xl border px-3 text-xs font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring ${adminBadgeToneClass("danger")}`}
              >
                <XCircle className="size-3.5" aria-hidden="true" />
                {row.verificationStatus === "verified" ? "Cabut" : "Tolak"}
              </button>
            )}
          </div>
        ),
      },
    ],
    [
      canManagePubAuthor,
      handleQuickApprovePublisher,
      isAnyMutating,
      openDossier,
      openRejectDialog,
    ],
  );

  const authorColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminPartnerAuthorRowDto>>
  >(
    () => [
      {
        id: "name",
        header: "Penulis & Akun",
        sortable: true,
        render: (row) => (
          <div className="flex items-center gap-3 min-w-[230px]">
            <SafePartnerAvatar src={row.avatarUrl} name={row.displayName} />
            <div className="min-w-0">
              <p className="font-semibold text-foreground truncate max-w-[220px]">
                {row.displayName}
              </p>
              <p className="text-xs text-muted-foreground truncate max-w-[220px]">
                {row.userName || "-"} · {row.userEmail || row.userId}
              </p>
              {row.locationCity && (
                <p className="text-[11px] text-muted-foreground">
                  {row.locationCity}
                </p>
              )}
            </div>
          </div>
        ),
      },
      {
        id: "claimedBook",
        header: "Klaim & Buku Tertaut",
        render: (row) => (
          <div className="min-w-[160px] text-xs">
            {row.claimedBookTitle ? (
              <>
                <p className="font-medium text-foreground truncate max-w-[200px]">
                  {row.claimedBookTitle}
                </p>
                <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  {row.linkedBooksCount.toLocaleString("id-ID")} buku tertaut
                </p>
              </>
            ) : (
              <>
                <p className="font-mono font-semibold text-foreground tabular-nums">
                  {row.linkedBooksCount.toLocaleString("id-ID")} buku tertaut
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {row.status === "verified"
                    ? "Penulis resmi aktif"
                    : "Belum ada klaim buku"}
                </p>
              </>
            )}
          </div>
        ),
      },
      {
        id: "status",
        header: "Status & Peninjau",
        render: (row) => (
          <div className="space-y-1">
            <PartnerVerificationPill status={row.status} entityType="author" />
            {row.reviewerName && (
              <p className="text-[11px] text-muted-foreground">
                Oleh {row.reviewerName}
              </p>
            )}
          </div>
        ),
      },
      {
        id: "createdAt",
        header: "Diajukan",
        align: "right",
        numeric: true,
        sortable: true,
        render: (row) => (
          <span className="font-mono text-xs text-muted-foreground whitespace-nowrap">
            {formatDateTimeId(row.createdAt)}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) => (
          <div
            className="inline-flex items-center justify-end gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => openDossier(row.id)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Eye className="size-3.5" aria-hidden="true" />
              Dossier
            </button>
            {canManagePubAuthor && row.status !== "verified" && (
              <button
                type="button"
                disabled={isAnyMutating || row.userBanned}
                onClick={() =>
                  void handleQuickApproveAuthor(row.id, row.displayName)
                }
                className={`inline-flex min-h-11 items-center gap-1 rounded-xl border px-3 text-xs font-semibold cursor-pointer disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-ring ${adminBadgeToneClass("verified")}`}
              >
                <CheckCircle2
                  className="size-3.5 text-[var(--color-verified)]"
                  aria-hidden="true"
                />
                Setujui
              </button>
            )}
            {canManagePubAuthor && row.status !== "rejected" && (
              <button
                type="button"
                disabled={isAnyMutating}
                onClick={() =>
                  openRejectDialog({
                    kind: "author",
                    id: row.id,
                    label: row.displayName,
                    isRevoke: row.status === "verified",
                  })
                }
                className={`inline-flex min-h-11 items-center gap-1 rounded-xl border px-3 text-xs font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring ${adminBadgeToneClass("danger")}`}
              >
                <XCircle className="size-3.5" aria-hidden="true" />
                {row.status === "verified" ? "Cabut" : "Tolak"}
              </button>
            )}
          </div>
        ),
      },
    ],
    [
      canManagePubAuthor,
      handleQuickApproveAuthor,
      isAnyMutating,
      openDossier,
      openRejectDialog,
    ],
  );

  const communityColumns = useMemo<
    ReadonlyArray<AdminTableColumn<AdminPartnerCommunityRowDto>>
  >(
    () => [
      {
        id: "name",
        header: "Komunitas Literasi",
        sortable: true,
        render: (row) => (
          <div className="flex items-center gap-3 min-w-[240px]">
            <SafePartnerAvatar src={row.avatarUrl} name={row.name} />
            <div className="min-w-0">
              <p className="font-semibold text-foreground truncate max-w-[230px]">
                {row.name}
              </p>
              <p className="font-mono text-[11px] text-muted-foreground truncate max-w-[230px]">
                /c/{row.slug} · {row.city || "Global"}
              </p>
              <p className="text-[11px] text-muted-foreground truncate max-w-[230px]">
                {formatCommunityTypeLabel(row.type)}
                {row.creatorName ? ` · Oleh ${row.creatorName}` : ""}
              </p>
            </div>
          </div>
        ),
      },
      {
        id: "counts",
        header: "Acara / Pengikut / Pengurus",
        align: "right",
        numeric: true,
        render: (row) => (
          <span className="font-mono text-xs tabular-nums text-foreground">
            {row.eventsCount.toLocaleString("id-ID")} /{" "}
            {row.followersCount.toLocaleString("id-ID")} /{" "}
            {row.membersCount.toLocaleString("id-ID")}
          </span>
        ),
      },
      {
        id: "status",
        header: "Status",
        render: (row) => (
          <PartnerVerificationPill
            status={row.verificationStatus}
            entityType="community"
          />
        ),
      },
      {
        id: "createdAt",
        header: "Terdaftar",
        align: "right",
        numeric: true,
        sortable: true,
        render: (row) => (
          <span className="font-mono text-xs text-muted-foreground whitespace-nowrap">
            {formatDateTimeId(row.createdAt)}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        align: "right",
        render: (row) => (
          <div
            className="inline-flex items-center justify-end gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => openDossier(row.id)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Eye className="size-3.5" aria-hidden="true" />
              Dossier
            </button>
            {canManageCommunity && row.verificationStatus !== "verified" && (
              <button
                type="button"
                disabled={isAnyMutating}
                onClick={() =>
                  void handleQuickApproveCommunity(row.id, row.name)
                }
                className={`inline-flex min-h-11 items-center gap-1 rounded-xl border px-3 text-xs font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring ${adminBadgeToneClass("verified")}`}
              >
                <CheckCircle2
                  className="size-3.5 text-[var(--color-verified)]"
                  aria-hidden="true"
                />
                Verifikasi
              </button>
            )}
            {canManageCommunity && row.verificationStatus !== "rejected" && (
              <button
                type="button"
                disabled={isAnyMutating}
                onClick={() =>
                  openRejectDialog({
                    kind: "community",
                    id: row.id,
                    label: row.name,
                    isRevoke: row.verificationStatus === "verified",
                  })
                }
                className={`inline-flex min-h-11 items-center gap-1 rounded-xl border px-3 text-xs font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring ${adminBadgeToneClass("danger")}`}
              >
                <XCircle className="size-3.5" aria-hidden="true" />
                {row.verificationStatus === "verified" ? "Cabut" : "Tolak"}
              </button>
            )}
          </div>
        ),
      },
    ],
    [
      canManageCommunity,
      handleQuickApproveCommunity,
      isAnyMutating,
      openDossier,
      openRejectDialog,
    ],
  );

  const summary = summaryQuery.data;
  const hasActiveFilters =
    Boolean(search.q) ||
    statusFilter !== "all" ||
    Boolean(countryCode) ||
    registrationType !== "all" ||
    communityType !== "all";

  const resetFilters = () => {
    setSearchInput("");
    onSearchChange({
      q: undefined,
      status: "all",
      countryCode: undefined,
      registrationType: "all",
      type: "all",
      sortBy: "createdAt",
      sortDir: "desc",
      offset: 0,
    });
  };

  const pendingByPillar: Record<AdminPartnerPillar, number> = {
    publishers: summary?.publishers.pending ?? 0,
    authors: summary?.authors.pending ?? 0,
    communities: summary?.communities.pending ?? 0,
  };

  const countryOptions = useMemo(() => {
    const priority = [
      "ID",
      "MY",
      "SG",
      "US",
      "GB",
      "JP",
      "AU",
      "DE",
      "NL",
      "FR",
    ];
    const seen = new Set<string>(priority);
    const dynamic: string[] = [];
    for (const c of summary?.publisherCountries ?? []) {
      const code = c.countryCode?.trim().toUpperCase();
      if (code && !seen.has(code)) {
        seen.add(code);
        dynamic.push(code);
      }
    }
    return [...priority, ...dynamic.sort()];
  }, [summary?.publisherCountries]);

  const activeDossierLoading =
    (pillar === "publishers" && publisherDossierQuery.isLoading) ||
    (pillar === "authors" && authorDossierQuery.isLoading) ||
    (pillar === "communities" && communityDossierQuery.isLoading);

  const activeDossierError =
    (pillar === "publishers" && publisherDossierQuery.isError) ||
    (pillar === "authors" && authorDossierQuery.isError) ||
    (pillar === "communities" && communityDossierQuery.isError);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground max-w-2xl">
          Verifikasi legalitas global Penerbit Mitra, tinjau pengajuan Penulis
          Resmi beserta klaim buku, verifikasi Komunitas Literasi, dan kelola
          akses pengurus langsung dari dossier.
        </p>

        <button
          type="button"
          onClick={() => {
            void summaryQuery.refetch();
            if (pillar === "publishers") void publishersQuery.refetch();
            else if (pillar === "authors") void authorsQuery.refetch();
            else void communitiesQuery.refetch();
          }}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
        >
          <RefreshCw
            className={`size-3.5 ${summaryQuery.isFetching || publishersQuery.isFetching || authorsQuery.isFetching || communitiesQuery.isFetching ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          Muat Ulang
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm ${adminBadgeToneClass("success")}`}
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Tutup pemberitahuan"
            className="inline-flex size-9 items-center justify-center rounded-lg hover:bg-black/5 cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {(errorMsg || summaryQuery.isError) && !actionDialogOpen && (
        <div
          role="alert"
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${adminBadgeToneClass("danger")}`}
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            <span>
              {errorMsg ??
                "Gagal memuat ringkasan mitra. Periksa koneksi lalu coba lagi."}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              void summaryQuery.refetch();
            }}
            className="min-h-10 rounded-lg border border-current/25 px-3 text-xs font-semibold cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: "Antrean Menunggu",
            value: summary?.totalPendingQueue,
            sub: "Perlu ditinjau",
            active: statusFilter === "pending",
            onClick: () => onSearchChange({ status: "pending", offset: 0 }),
          },
          {
            label: "Penerbit Mitra",
            value: summary?.publishers.total,
            sub: `${summary?.publishers.verified ?? 0} terverifikasi · ${summary?.publishers.pending ?? 0} menunggu`,
            active: pillar === "publishers" && statusFilter !== "pending",
            onClick: () => switchPillar("publishers"),
          },
          {
            label: "Penulis Resmi",
            value: summary?.authors.total,
            sub: `${summary?.authors.verified ?? 0} terverifikasi · ${summary?.authors.pending ?? 0} menunggu`,
            active: pillar === "authors" && statusFilter !== "pending",
            onClick: () => switchPillar("authors"),
          },
          {
            label: "Komunitas Literasi",
            value: summary?.communities.total,
            sub: `${summary?.communities.verified ?? 0} terverifikasi · ${summary?.communities.pending ?? 0} menunggu`,
            active: pillar === "communities" && statusFilter !== "pending",
            onClick: () => switchPillar("communities"),
          },
        ].map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={card.onClick}
            className={`min-h-[84px] rounded-2xl border p-3.5 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
              card.active
                ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/45"
                : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:bg-[var(--color-paper-3)]"
            }`}
          >
            <p className="text-xs font-medium text-muted-foreground">
              {card.label}
            </p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
              {card.value !== undefined
                ? card.value.toLocaleString("id-ID")
                : "-"}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground truncate">
              {card.sub}
            </p>
          </button>
        ))}
      </div>

      <section className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
        <button
          type="button"
          onClick={() => setChartOpen((prev) => !prev)}
          aria-expanded={chartOpen}
          className="flex min-h-11 w-full items-center justify-between gap-2 px-4 py-3 text-left text-xs font-semibold text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span className="inline-flex items-center gap-2">
            <Handshake
              className="size-4 text-[var(--color-accent)]"
              aria-hidden="true"
            />
            Sebaran Status Verifikasi Mitra & Negara Penerbit
          </span>
          {chartOpen ? (
            <ChevronUp
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          ) : (
            <ChevronDown
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          )}
        </button>

        {chartOpen && (
          <div className="border-t border-[var(--color-rule)] p-4">
            {summary && summary.pillarStatusChart.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div className="lg:col-span-2">
                  <ChartContainer
                    config={partnersChartConfig}
                    className="h-56 w-full"
                  >
                    <BarChart
                      data={summary.pillarStatusChart}
                      margin={{ top: 10, right: 16, left: 0, bottom: 4 }}
                      barCategoryGap="32%"
                    >
                      <CartesianGrid vertical={false} strokeDasharray="3 3" />
                      <XAxis
                        dataKey="pillar"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={8}
                        fontSize={12}
                      />
                      <YAxis
                        allowDecimals={false}
                        tickLine={false}
                        axisLine={false}
                        width={32}
                        fontSize={12}
                      />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <ChartLegend content={<ChartLegendContent />} />
                      <Bar
                        dataKey="verified"
                        stackId="status"
                        fill="var(--color-verified)"
                        barSize={44}
                        radius={[6, 6, 0, 0]}
                        isAnimationActive={!reducedMotion}
                      />
                      <Bar
                        dataKey="pending"
                        stackId="status"
                        fill="var(--color-pending)"
                        barSize={44}
                        radius={[6, 6, 0, 0]}
                        isAnimationActive={!reducedMotion}
                      />
                      <Bar
                        dataKey="rejected"
                        stackId="status"
                        fill="var(--color-rejected)"
                        barSize={44}
                        radius={[6, 6, 0, 0]}
                        isAnimationActive={!reducedMotion}
                      />
                    </BarChart>
                  </ChartContainer>
                </div>

                <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3.5 space-y-2">
                  <p className="text-xs font-semibold text-foreground">
                    Negara Penerbit Terdaftar
                  </p>
                  {summary.publisherCountries.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Belum ada penerbit terdaftar.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--color-rule)] text-xs">
                      {summary.publisherCountries.map((item) => {
                        const isSelected =
                          pillar === "publishers" &&
                          countryCode.toUpperCase() ===
                            item.countryCode.toUpperCase();
                        return (
                          <li key={item.countryCode}>
                            <button
                              type="button"
                              onClick={() =>
                                onSearchChange({
                                  pillar: "publishers",
                                  countryCode: isSelected
                                    ? undefined
                                    : item.countryCode.toUpperCase(),
                                  offset: 0,
                                })
                              }
                              className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                                isSelected
                                  ? "bg-[var(--color-accent-soft)]/50 text-foreground"
                                  : "hover:bg-[var(--color-paper-2)]"
                              }`}
                            >
                              <CountryFlagLabel
                                code={item.countryCode}
                                size="md"
                                showCode
                                className="font-semibold text-foreground"
                              />
                              <span className="font-mono tabular-nums text-muted-foreground shrink-0">
                                {item.count.toLocaleString("id-ID")} penerbit
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            ) : (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Memuat ringkasan grafik mitra...
              </p>
            )}
          </div>
        )}
      </section>

      <div className="space-y-3">
        <div className="border-b border-[var(--color-rule)]">
          <div
            role="tablist"
            aria-label="Kategori mitra ekosistem"
            className="flex min-w-0 flex-nowrap items-center gap-1 overflow-x-auto"
          >
            {PILLAR_TABS.map((tab, idx) => {
              const active = pillar === tab.id;
              const pendingCount = pendingByPillar[tab.id];
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  onClick={() => switchPillar(tab.id)}
                  className={`inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-[3px] px-3.5 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                    active
                      ? "border-[var(--color-accent)] text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span>{tab.label}</span>
                  {pendingCount > 0 && (
                    <span
                      className={`rounded-full border px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${adminBadgeToneClass("warning")}`}
                    >
                      {pendingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="relative flex-1 min-w-[220px] sm:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={
                pillar === "publishers"
                  ? "Cari nama penerbit, IKAPI/registrasi, kota, email..."
                  : pillar === "authors"
                    ? "Cari nama penulis, email, kota, atau judul buku..."
                    : "Cari komunitas, slug, kota, atau pengaju..."
              }
              aria-label="Cari mitra ekosistem"
              className="min-h-11 w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] pl-9 pr-10 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  onSearchChange({ q: undefined, offset: 0 });
                }}
                aria-label="Bersihkan kata kunci"
                className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter status verifikasi"
              value={statusFilter}
              onChange={(e) =>
                onSearchChange({
                  status: e.target.value as AdminPartnersSearchState["status"],
                  offset: 0,
                })
              }
              className="min-h-11 flex-1 sm:flex-none rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <option value="all">Semua Status</option>
              <option value="pending">Menunggu</option>
              <option value="verified">Terverifikasi</option>
              <option value="rejected">Ditolak</option>
            </select>

            {pillar === "publishers" && (
              <>
                <select
                  aria-label="Filter negara penerbit"
                  value={countryCode}
                  onChange={(e) =>
                    onSearchChange({
                      countryCode: e.target.value || undefined,
                      offset: 0,
                    })
                  }
                  className="min-h-11 flex-1 sm:flex-none rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <option value="">Semua Negara</option>
                  {countryOptions.map((code) => (
                    <option key={code} value={code}>
                      {formatCountryOptionLabel(code)}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter jenis legalitas penerbit"
                  value={registrationType}
                  onChange={(e) =>
                    onSearchChange({
                      registrationType: e.target
                        .value as AdminPartnersSearchState["registrationType"],
                      offset: 0,
                    })
                  }
                  className="min-h-11 flex-1 sm:flex-none rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <option value="all">Semua Jenis Legalitas</option>
                  <option value="association_member">
                    {formatRegistrationTypeLabel("association_member")}
                  </option>
                  <option value="isbn_prefix">
                    {formatRegistrationTypeLabel("isbn_prefix")}
                  </option>
                  <option value="business_entity">
                    {formatRegistrationTypeLabel("business_entity")}
                  </option>
                  <option value="indie_imprint">
                    {formatRegistrationTypeLabel("indie_imprint")}
                  </option>
                </select>
              </>
            )}

            {pillar === "communities" && (
              <select
                aria-label="Filter tipe komunitas"
                value={communityType}
                onChange={(e) =>
                  onSearchChange({
                    type: e.target.value as AdminPartnersSearchState["type"],
                    offset: 0,
                  })
                }
                className="min-h-11 flex-1 sm:flex-none rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-medium text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <option value="all">Semua Tipe</option>
                <option value="community">
                  {formatCommunityTypeLabel("community")}
                </option>
                <option value="author">
                  {formatCommunityTypeLabel("author")}
                </option>
                <option value="publisher">
                  {formatCommunityTypeLabel("publisher")}
                </option>
              </select>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      <div role="tabpanel">
        {pillar === "publishers" && (
          <AdminDataTable
            caption="Daftar Penerbit Mitra"
            columns={publisherColumns}
            rows={publishersQuery.data?.data ?? []}
            getRowKey={(row) => row.id}
            isLoading={publishersQuery.isLoading}
            isError={publishersQuery.isError}
            errorMessage="Gagal memuat daftar penerbit mitra."
            onRetry={() => void publishersQuery.refetch()}
            emptyTitle="Belum ada penerbit terdaftar"
            emptyDescription="Coba ubah filter negara, status, atau kata kunci pencarian."
            sortBy={effectiveSortBy}
            sortDir={sortDir}
            onSortChange={handleSortChange}
            onRowClick={(row) => openDossier(row.id)}
            pagination={
              publishersQuery.data
                ? {
                    total: publishersQuery.data.meta.total,
                    limit: publishersQuery.data.meta.limit,
                    offset: publishersQuery.data.meta.offset,
                    onOffsetChange: (nextOffset) =>
                      onSearchChange({ offset: nextOffset }),
                  }
                : undefined
            }
          />
        )}

        {pillar === "authors" && (
          <AdminDataTable
            caption="Daftar Pengajuan Penulis Resmi"
            columns={authorColumns}
            rows={authorsQuery.data?.data ?? []}
            getRowKey={(row) => row.id}
            isLoading={authorsQuery.isLoading}
            isError={authorsQuery.isError}
            errorMessage="Gagal memuat daftar pengajuan penulis resmi."
            onRetry={() => void authorsQuery.refetch()}
            emptyTitle="Belum ada pengajuan penulis"
            emptyDescription="Coba ubah filter status atau kata kunci pencarian."
            sortBy={effectiveSortBy}
            sortDir={sortDir}
            onSortChange={handleSortChange}
            onRowClick={(row) => openDossier(row.id)}
            pagination={
              authorsQuery.data
                ? {
                    total: authorsQuery.data.meta.total,
                    limit: authorsQuery.data.meta.limit,
                    offset: authorsQuery.data.meta.offset,
                    onOffsetChange: (nextOffset) =>
                      onSearchChange({ offset: nextOffset }),
                  }
                : undefined
            }
          />
        )}

        {pillar === "communities" && (
          <AdminDataTable
            caption="Daftar Komunitas Literasi"
            columns={communityColumns}
            rows={communitiesQuery.data?.data ?? []}
            getRowKey={(row) => row.id}
            isLoading={communitiesQuery.isLoading}
            isError={communitiesQuery.isError}
            errorMessage="Gagal memuat daftar komunitas literasi."
            onRetry={() => void communitiesQuery.refetch()}
            emptyTitle="Belum ada komunitas literasi terdaftar"
            emptyDescription="Coba ubah filter tipe, status, atau kata kunci pencarian."
            sortBy={effectiveSortBy}
            sortDir={sortDir}
            onSortChange={handleSortChange}
            onRowClick={(row) => openDossier(row.id)}
            pagination={
              communitiesQuery.data
                ? {
                    total: communitiesQuery.data.meta.total,
                    limit: communitiesQuery.data.meta.limit,
                    offset: communitiesQuery.data.meta.offset,
                    onOffsetChange: (nextOffset) =>
                      onSearchChange({ offset: nextOffset }),
                  }
                : undefined
            }
          />
        )}
      </div>

      <dialog
        ref={dossierDialogRef}
        aria-labelledby="partner-dossier-title"
        onCancel={(e) => {
          e.preventDefault();
          closeDossier();
        }}
        onClick={(e) => {
          if (e.target === dossierDialogRef.current) closeDossier();
        }}
        className="m-0 ml-auto h-dvh max-h-dvh w-[min(96vw,44rem)] max-w-none border-l border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-2xl overscroll-contain backdrop:bg-black/50"
      >
        {selectedPartnerId &&
          (activeDossierLoading ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-xs text-muted-foreground">
              <RefreshCw className="size-5 animate-spin" aria-hidden="true" />
              <p id="partner-dossier-title">Memuat dossier mitra...</p>
            </div>
          ) : activeDossierError ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
              <AlertCircle
                className="size-6 text-[var(--color-error)]"
                aria-hidden="true"
              />
              <p
                id="partner-dossier-title"
                className="text-sm font-semibold text-foreground"
              >
                Gagal memuat dossier mitra.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (pillar === "publishers")
                      void publisherDossierQuery.refetch();
                    else if (pillar === "authors")
                      void authorDossierQuery.refetch();
                    else void communityDossierQuery.refetch();
                  }}
                  className="min-h-11 rounded-xl bg-foreground px-4 text-xs font-semibold text-background cursor-pointer"
                >
                  Coba Lagi
                </button>
                <button
                  type="button"
                  onClick={closeDossier}
                  className="min-h-11 rounded-xl border border-[var(--color-rule)] px-4 text-xs font-semibold cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          ) : pillar === "publishers" && publisherDossierQuery.data ? (
            <PublisherDossierBody
              key={publisherDossierQuery.data.id}
              dossier={publisherDossierQuery.data}
              canManage={canManagePubAuthor}
              isMutating={isAnyMutating}
              onApprove={() =>
                void handleQuickApprovePublisher(
                  publisherDossierQuery.data!.id,
                  publisherDossierQuery.data!.name,
                )
              }
              onOpenReject={() =>
                openRejectDialog({
                  kind: "publisher",
                  id: publisherDossierQuery.data!.id,
                  label: publisherDossierQuery.data!.name,
                  isRevoke:
                    publisherDossierQuery.data!.verificationStatus ===
                    "verified",
                })
              }
              onSaveLegality={async (payload) => {
                await updatePublisherLegalityMutation.mutateAsync({
                  publisherId: publisherDossierQuery.data!.id,
                  input: payload,
                });
                setFeedback(
                  `Legalitas "${publisherDossierQuery.data!.name}" berhasil diperbarui.`,
                );
              }}
              onAddMember={async (payload) => {
                await addPubMemberMutation.mutateAsync({
                  publisherId: publisherDossierQuery.data!.id,
                  input: {
                    email: payload.email,
                    role: payload.role as "owner" | "editor" | "finance",
                    reason: payload.reason,
                  },
                });
                setFeedback("Pengurus penerbit berhasil diperbarui.");
              }}
              onUpdateMemberRole={async (memberId, payload) => {
                await updatePubMemberRoleMutation.mutateAsync({
                  publisherId: publisherDossierQuery.data!.id,
                  memberId,
                  input: {
                    role: payload.role as "owner" | "editor" | "finance",
                    reason: payload.reason,
                  },
                });
                setFeedback("Peran pengurus penerbit berhasil diperbarui.");
              }}
              onRequestRemoveMember={(member) => {
                setRemoveMemberError(null);
                setRemoveMemberReason("");
                setRemoveMemberTarget({
                  kind: "publisher",
                  orgId: publisherDossierQuery.data!.id,
                  member,
                });
              }}
              onClose={closeDossier}
            />
          ) : pillar === "authors" && authorDossierQuery.data ? (
            <AuthorDossierBody
              key={authorDossierQuery.data.id}
              dossier={authorDossierQuery.data}
              canManage={canManagePubAuthor}
              isMutating={isAnyMutating}
              onApprove={() =>
                void handleQuickApproveAuthor(
                  authorDossierQuery.data!.id,
                  authorDossierQuery.data!.displayName,
                )
              }
              onOpenReject={() =>
                openRejectDialog({
                  kind: "author",
                  id: authorDossierQuery.data!.id,
                  label: authorDossierQuery.data!.displayName,
                  isRevoke: authorDossierQuery.data!.status === "verified",
                })
              }
              onLinkBook={async (payload) => {
                await updateAuthorBookLinkMutation.mutateAsync({
                  applicationId: authorDossierQuery.data!.id,
                  input: {
                    bookId: payload.bookId,
                    action: "link",
                    forceTransfer: payload.forceTransfer,
                    reason: payload.reason,
                  },
                });
                setFeedback("Buku berhasil ditautkan ke penulis resmi.");
              }}
              onUnlinkBook={async (bookId, reason) => {
                await updateAuthorBookLinkMutation.mutateAsync({
                  applicationId: authorDossierQuery.data!.id,
                  input: {
                    bookId,
                    action: "unlink",
                    reason,
                  },
                });
                setFeedback("Tautan buku berhasil dicabut.");
              }}
              onClose={closeDossier}
            />
          ) : pillar === "communities" && communityDossierQuery.data ? (
            <CommunityDossierBody
              key={communityDossierQuery.data.id}
              dossier={communityDossierQuery.data}
              canManage={canManageCommunity}
              canManageMembers={canManageCommunityMembers}
              isMutating={isAnyMutating}
              onApprove={() =>
                void handleQuickApproveCommunity(
                  communityDossierQuery.data!.id,
                  communityDossierQuery.data!.name,
                )
              }
              onOpenReject={() =>
                openRejectDialog({
                  kind: "community",
                  id: communityDossierQuery.data!.id,
                  label: communityDossierQuery.data!.name,
                  isRevoke:
                    communityDossierQuery.data!.verificationStatus ===
                    "verified",
                })
              }
              onAddMember={async (payload) => {
                await addComMemberMutation.mutateAsync({
                  calendarId: communityDossierQuery.data!.id,
                  input: {
                    email: payload.email,
                    role: payload.role as
                      "owner" | "admin" | "checkin_staff" | "member",
                    reason: payload.reason,
                  },
                });
                setFeedback("Pengurus komunitas berhasil diperbarui.");
              }}
              onUpdateMemberRole={async (memberId, payload) => {
                await updateComMemberRoleMutation.mutateAsync({
                  calendarId: communityDossierQuery.data!.id,
                  memberId,
                  input: {
                    role: payload.role as
                      "owner" | "admin" | "checkin_staff" | "member",
                    reason: payload.reason,
                  },
                });
                setFeedback("Peran pengurus komunitas berhasil diperbarui.");
              }}
              onRequestRemoveMember={(member) => {
                setRemoveMemberError(null);
                setRemoveMemberReason("");
                setRemoveMemberTarget({
                  kind: "community",
                  orgId: communityDossierQuery.data!.id,
                  member,
                });
              }}
              onClose={closeDossier}
            />
          ) : null)}
      </dialog>

      <dialog
        ref={actionDialogRef}
        aria-labelledby="partner-action-dialog-title"
        onCancel={(e) => {
          e.preventDefault();
          setRejectTarget(null);
          setRemoveMemberTarget(null);
        }}
        onClick={(e) => {
          if (e.target === actionDialogRef.current) {
            setRejectTarget(null);
            setRemoveMemberTarget(null);
          }
        }}
        className="m-auto w-[min(94vw,480px)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-foreground shadow-xl overscroll-contain backdrop:bg-black/50"
      >
        {rejectTarget && (
          <form onSubmit={handleRejectSubmit} className="p-5 sm:p-6 space-y-4">
            <h3
              id="partner-action-dialog-title"
              className="font-serif text-lg font-bold text-foreground"
            >
              {rejectTarget.isRevoke
                ? `Cabut Verifikasi ${rejectTarget.label}`
                : `Tolak Pengajuan ${rejectTarget.label}`}
            </h3>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {rejectTarget.kind === "author" && rejectTarget.isRevoke
                ? "Status Penulis Resmi akun ini akan langsung dicabut dari direktori publik."
                : "Catatan penolakan akan tercatat di log audit dan ditampilkan pada pengelola mitra agar dapat melengkapi perbaikan."}
            </p>

            <div>
              <label
                htmlFor="partner-reject-reason"
                className="block text-xs font-semibold mb-1"
              >
                Alasan Penolakan / Pencabutan (wajib, minimal 5 karakter)
              </label>
              <textarea
                id="partner-reject-reason"
                rows={3}
                required
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Jelaskan dokumen yang kurang, pelanggaran, atau dasar pencabutan..."
                className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-xs"
              />
            </div>

            {rejectTarget.kind === "author" && rejectTarget.isRevoke && (
              <label className="flex items-start gap-2.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={rejectUnlinkBooks}
                  onChange={(e) => setRejectUnlinkBooks(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  <strong className="text-foreground">
                    Sekaligus cabut tautan buku (authorUserId) terkait
                  </strong>
                  <span className="block text-[11px] text-muted-foreground mt-0.5">
                    Centang hanya jika terbukti terjadi sengketa atau pemalsuan
                    hak cipta. Jika tidak dicentang, riwayat tautan buku lama
                    tetap dipertahankan.
                  </span>
                </span>
              </label>
            )}

            {rejectError && (
              <p
                role="alert"
                className={`rounded-xl border px-3 py-2 text-xs font-medium ${adminBadgeToneClass("danger")}`}
              >
                {rejectError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                data-dialog-cancel=""
                autoFocus
                onClick={() => setRejectTarget(null)}
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isAnyMutating}
                className="min-h-11 rounded-xl bg-[var(--color-error)] px-4 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {isAnyMutating
                  ? "Memproses..."
                  : rejectTarget.isRevoke
                    ? "Konfirmasi Cabut"
                    : "Konfirmasi Tolak"}
              </button>
            </div>
          </form>
        )}

        {removeMemberTarget && (
          <form
            onSubmit={handleConfirmRemoveMember}
            className="p-5 sm:p-6 space-y-4"
          >
            <h3
              id="partner-action-dialog-title"
              className="font-serif text-lg font-bold text-foreground"
            >
              Hapus Pengurus: {removeMemberTarget.member.name}
            </h3>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Akses pengelolaan untuk{" "}
              <span className="font-mono text-foreground">
                {removeMemberTarget.member.email}
              </span>{" "}
              akan segera dicabut dan dicatat di log audit.
            </p>
            <div>
              <label
                htmlFor="partner-remove-member-reason"
                className="block text-xs font-semibold mb-1"
              >
                Alasan Audit Penghapusan (wajib, minimal 5 karakter)
              </label>
              <textarea
                id="partner-remove-member-reason"
                rows={2}
                required
                value={removeMemberReason}
                onChange={(e) => setRemoveMemberReason(e.target.value)}
                placeholder="Contoh: Pergantian struktur pengurus atas permintaan resmi"
                className="w-full rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 text-xs"
              />
            </div>
            {removeMemberError && (
              <p
                role="alert"
                className={`rounded-xl border px-3 py-2 text-xs font-medium ${adminBadgeToneClass("danger")}`}
              >
                {removeMemberError}
              </p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                data-dialog-cancel=""
                autoFocus
                onClick={() => setRemoveMemberTarget(null)}
                className="min-h-11 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isAnyMutating}
                className="min-h-11 rounded-xl bg-[var(--color-error)] px-4 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {isAnyMutating ? "Menghapus..." : "Konfirmasi Hapus"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
