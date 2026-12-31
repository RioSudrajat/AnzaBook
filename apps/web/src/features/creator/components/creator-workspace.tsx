import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  BarChart3,
  Bookmark,
  BookOpen,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Heart,
  Lock,
  MessageCircle,
  Pencil,
  PenTool,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { estimateArticleReadingMinutes } from "@starter/shared/article-content";
import type {
  BookSummaryDto,
  CreatorPostDto,
  CreatorPostStatus,
  ManuscriptSubmissionDto,
} from "@starter/shared/types";
import type { ListStudioPostsQuery } from "@starter/shared/validators/creator";
import {
  ProfileTabs,
  type ProfileTabItem,
} from "@/components/profile/profile-tabs";
import { Button } from "@/components/ui/button";
import { ConfirmDeleteDialog } from "@/components/ui/confirm-delete-dialog";
import {
  ItemActionDrawer,
  type ItemActionOption,
} from "@/components/ui/item-action-drawer";
import { formatCompactMetric } from "@/features/books/book-metrics";
import { BookAccessBadge } from "@/features/books/components/book-access-badge";
import { BookCover } from "@/features/books/components/book-cover";
import { ManuscriptCoverPlaceholder } from "@/features/books/components/manuscript-cover-placeholder";
import { PartnerFinancePanel } from "@/features/partner-finance/components/partner-finance-panel";
import { getManuscriptStatusBadgeClass } from "@/features/publisher/publisher-helpers";
import {
  useDeleteAuthorManuscript,
  useMyManuscripts,
  useMySocialProfile,
  useWithdrawManuscript,
} from "@/features/social/hooks";
import { ApiError } from "@/lib/api/client";
import { authClient } from "@/lib/auth-client";
import { formatDigitalPolicy, formatManuscriptStatus } from "@/lib/formatters";
import { isUsableAssetUrl } from "@/lib/media-url";
import {
  useDeleteCreatorPost,
  useStudioCreatorPosts,
  useUpdateCreatorPost,
} from "../hooks";
import { ArticleShareDialog } from "./article-share-dialog";
import { useDebouncedValue } from "./creator-pickers";
import { StudioAnalyticsPanel } from "./studio-analytics-panel";

export type StudioModuleTab = "posts" | "manuscripts" | "analytics" | "finance";
export type StudioPostStatusTab = "published" | "unpublished" | "draft";
export type StudioWorkKindFilter = "all" | "article" | "book";
export type StudioSortOption = ListStudioPostsQuery["sort"];

export type CreatorWorkspaceSearchState = {
  module?: StudioModuleTab;
  status?: StudioPostStatusTab;
  access?: "all" | "free" | "paid";
  q?: string;
  sort?: StudioSortOption;
};

type CreatorWorkspaceProps = {
  userId?: string;
  canCreateBook: boolean;
  canUsePaidTier: boolean;
  onStartBookManuscript?: () => void;
  manuscriptReturnTo?: string;
  initialState?: CreatorWorkspaceSearchState;
  onStateChange?: (next: CreatorWorkspaceSearchState) => void;
};

const STATUS_TABS: ReadonlyArray<{ id: StudioPostStatusTab; label: string }> = [
  { id: "published", label: "Publish" },
  { id: "unpublished", label: "Disembunyikan" },
  { id: "draft", label: "Draf" },
];

const SORT_OPTIONS: ReadonlyArray<{ id: StudioSortOption; label: string }> = [
  { id: "updated_desc", label: "Terbaru Diperbarui" },
  { id: "published_desc", label: "Terbaru Publish" },
  { id: "popular_desc", label: "Paling Populer" },
];

const ACCESS_OPTIONS: ReadonlyArray<{
  id: "all" | "free" | "paid";
  label: string;
}> = [
  { id: "all", label: "Semua" },
  { id: "free", label: "Gratis" },
  { id: "paid", label: "Khusus Nakama" },
];

const KIND_OPTIONS: ReadonlyArray<{
  id: StudioWorkKindFilter;
  label: string;
}> = [
  { id: "all", label: "Semua" },
  { id: "article", label: "Artikel" },
  { id: "book", label: "Buku" },
];

function matchesBookAccessFilter(
  book: BookSummaryDto,
  accessFilter: "all" | "free" | "paid",
): boolean {
  if (accessFilter === "all") return true;
  if (accessFilter === "free") return book.digitalPolicy === "free_open";
  return book.digitalPolicy !== "free_open";
}

const PAGE_STEP = 20;

function mapManuscriptToStatusTab(
  status: ManuscriptSubmissionDto["status"],
): StudioPostStatusTab {
  if (status === "published") return "published";
  if (status === "draft") return "draft";
  return "unpublished";
}

export function CreatorWorkspace({
  userId,
  canCreateBook,
  canUsePaidTier,
  onStartBookManuscript,
  manuscriptReturnTo = "/studio",
  initialState,
  onStateChange,
}: CreatorWorkspaceProps) {
  const navigate = useNavigate();
  // Legacy ?module=manuscripts maps cleanly into the unified "Tulisan" tab.
  const initialModule: StudioModuleTab =
    initialState?.module === "manuscripts"
      ? "posts"
      : (initialState?.module ?? "posts");
  const [moduleTab, setModuleTab] = useState<StudioModuleTab>(initialModule);
  const [statusTab, setStatusTab] = useState<StudioPostStatusTab>(
    initialState?.status ?? "published",
  );
  const [kindFilter, setKindFilter] = useState<StudioWorkKindFilter>("all");
  const [accessFilter, setAccessFilter] = useState<"all" | "free" | "paid">(
    initialState?.access ?? "all",
  );
  const [searchInput, setSearchInput] = useState(initialState?.q ?? "");
  const [sortBy, setSortBy] = useState<StudioSortOption>(
    initialState?.sort ?? "updated_desc",
  );
  const [limit, setLimit] = useState(PAGE_STEP);

  const [filterOpen, setFilterOpen] = useState(false);
  const [sharingArticle, setSharingArticle] = useState<CreatorPostDto | null>(
    null,
  );
  const [deletingPost, setDeletingPost] = useState<CreatorPostDto | null>(null);
  const [deletingManuscript, setDeletingManuscript] =
    useState<ManuscriptSubmissionDto | null>(null);
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const filterMenuRef = useRef<HTMLDivElement>(null);

  const { data: session } = authClient.useSession();
  const { data: myProfile, isLoading: isProfileLoading } = useMySocialProfile(
    Boolean(session?.user),
  );
  const debouncedQuery = useDebouncedValue(searchInput.trim(), 250);

  const manuscriptsQuery = useMyManuscripts(
    Boolean(session?.user) && canCreateBook,
  );
  const manuscripts = useMemo(
    () => manuscriptsQuery.data ?? [],
    [manuscriptsQuery.data],
  );
  const publishedCatalogBooks = useMemo(() => {
    const linkedBookIds = new Set(
      manuscripts
        .map((item) => item.publishedBookId)
        .filter((id): id is string => Boolean(id)),
    );
    return (myProfile?.publishedBooks ?? []).filter(
      (book) => !linkedBookIds.has(book.id),
    );
  }, [manuscripts, myProfile?.publishedBooks]);
  const hasAnyBooks =
    canCreateBook || manuscripts.length > 0 || publishedCatalogBooks.length > 0;

  useEffect(() => {
    if (!filterOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        filterMenuRef.current &&
        !filterMenuRef.current.contains(event.target as Node)
      ) {
        setFilterOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFilterOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [filterOpen]);

  const syncSearchState = (patch: Partial<CreatorWorkspaceSearchState>) => {
    const next: CreatorWorkspaceSearchState = {
      module: patch.module ?? moduleTab,
      status: patch.status ?? statusTab,
      access: patch.access ?? accessFilter,
      q: patch.q !== undefined ? patch.q : searchInput.trim() || undefined,
      sort: patch.sort ?? sortBy,
    };
    onStateChange?.(next);
  };

  // Studio "Tulisan" tab holds Articles and Book Manuscripts together; Gagasan posts live on Profile Aktivitas.
  const postsQuery = useStudioCreatorPosts(
    {
      status: statusTab,
      postType: "article",
      accessTier: accessFilter,
      q: debouncedQuery || undefined,
      sort: sortBy,
      limit,
      offset: 0,
    },
    moduleTab === "posts" && kindFilter !== "book",
  );
  const updateMutation = useUpdateCreatorPost();
  const deleteMutation = useDeleteCreatorPost();
  const withdrawMutation = useWithdrawManuscript();
  const deleteManuscriptMutation = useDeleteAuthorManuscript();

  const posts = useMemo(
    () => (kindFilter === "book" ? [] : (postsQuery.data?.items ?? [])),
    [kindFilter, postsQuery.data?.items],
  );
  const articleCounts = postsQuery.data?.counts ?? {
    published: 0,
    draft: 0,
    unpublished: 0,
  };
  const hasMore = kindFilter !== "book" && Boolean(postsQuery.data?.hasMore);

  const manuscriptCounts = useMemo(() => {
    const counts = { published: 0, unpublished: 0, draft: 0 };
    for (const ms of manuscripts) {
      counts[mapManuscriptToStatusTab(ms.status)] += 1;
    }
    return counts;
  }, [manuscripts]);

  const publishedBooksMatchingAccess = useMemo(
    () =>
      publishedCatalogBooks.filter((book) =>
        matchesBookAccessFilter(book, accessFilter),
      ),
    [accessFilter, publishedCatalogBooks],
  );

  const combinedCounts = {
    published:
      (kindFilter === "book" ? 0 : articleCounts.published) +
      (kindFilter === "article"
        ? 0
        : manuscriptCounts.published + publishedBooksMatchingAccess.length),
    unpublished:
      (kindFilter === "book" ? 0 : articleCounts.unpublished) +
      (kindFilter === "article" ? 0 : manuscriptCounts.unpublished),
    draft:
      (kindFilter === "book" ? 0 : articleCounts.draft) +
      (kindFilter === "article" ? 0 : manuscriptCounts.draft),
  };

  const filteredManuscripts = useMemo(() => {
    if (kindFilter === "article" || accessFilter === "paid") return [];
    const q = debouncedQuery.toLowerCase();
    return manuscripts.filter((item) => {
      if (mapManuscriptToStatusTab(item.status) !== statusTab) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.synopsis.toLowerCase().includes(q) ||
        (item.category ?? "").toLowerCase().includes(q)
      );
    });
  }, [accessFilter, debouncedQuery, kindFilter, manuscripts, statusTab]);

  const filteredPublishedBooks = useMemo(() => {
    if (statusTab !== "published" || kindFilter === "article") return [];
    const q = debouncedQuery.toLowerCase();
    const matched = publishedBooksMatchingAccess.filter((book) => {
      if (!q) return true;
      return (
        book.title.toLowerCase().includes(q) ||
        book.synopsis.toLowerCase().includes(q) ||
        book.author.toLowerCase().includes(q) ||
        (book.genres ?? []).some((genre) => genre.toLowerCase().includes(q))
      );
    });
    return [...matched].sort((a, b) =>
      sortBy === "popular_desc"
        ? b.readCount - a.readCount
        : b.publishedYear - a.publishedYear,
    );
  }, [
    debouncedQuery,
    kindFilter,
    publishedBooksMatchingAccess,
    sortBy,
    statusTab,
  ]);

  const unifiedWorks = useMemo(() => {
    const parseTs = (iso?: string | null): number => {
      if (!iso) return 0;
      const ms = Date.parse(iso);
      return Number.isFinite(ms) ? ms : 0;
    };

    type UnifiedWorkItem =
      | {
          key: string;
          kind: "article";
          timestamp: number;
          popularity: number;
          post: CreatorPostDto;
        }
      | {
          key: string;
          kind: "book";
          timestamp: number;
          popularity: number;
          book: BookSummaryDto;
        }
      | {
          key: string;
          kind: "manuscript";
          timestamp: number;
          popularity: number;
          item: ManuscriptSubmissionDto;
        };

    const items: UnifiedWorkItem[] = [
      ...posts.map((post) => ({
        key: `art-${post.id}`,
        kind: "article" as const,
        timestamp: parseTs(
          sortBy === "published_desc"
            ? (post.publishedAt ?? post.createdAt)
            : post.updatedAt,
        ),
        popularity:
          post.viewCount +
          post.likeCount +
          post.commentCount +
          post.bookmarkCount,
        post,
      })),
      ...filteredPublishedBooks.map((book) => ({
        key: `book-${book.id}`,
        kind: "book" as const,
        // Use createdAt (not updatedAt) so read/share count bumps never reorder books above newer articles.
        timestamp: book.createdAt
          ? parseTs(book.createdAt)
          : book.publishedYear > 0
            ? Date.UTC(book.publishedYear, 0, 1)
            : 0,
        popularity: book.readCount,
        book,
      })),
      ...filteredManuscripts.map((item) => ({
        key: `ms-${item.id}`,
        kind: "manuscript" as const,
        timestamp: parseTs(item.updatedAt),
        popularity: 0,
        item,
      })),
    ];

    items.sort((a, b) => {
      if (sortBy === "popular_desc" && b.popularity !== a.popularity) {
        return b.popularity - a.popularity;
      }
      return b.timestamp - a.timestamp;
    });

    return items;
  }, [filteredManuscripts, filteredPublishedBooks, posts, sortBy]);

  const activeFilterCount =
    (kindFilter !== "all" ? 1 : 0) +
    (accessFilter !== "all" ? 1 : 0) +
    (sortBy !== "updated_desc" ? 1 : 0);

  const openEditor = (post: CreatorPostDto) => {
    void navigate({
      to: "/studio/articles/$id",
      params: { id: post.id },
    });
  };

  const handleStatusChange = async (
    post: CreatorPostDto,
    nextStatus: CreatorPostStatus,
  ) => {
    setActionError(null);
    try {
      await updateMutation.mutateAsync({
        id: post.id,
        input: { status: nextStatus, expectedVersion: post.version },
      });
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Gagal memperbarui status artikel. Coba lagi.",
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingPost) return;
    setDeleteError(null);
    try {
      await deleteMutation.mutateAsync(deletingPost.id);
      setDeletingPost(null);
    } catch (err) {
      setDeleteError(
        err instanceof ApiError
          ? err.message
          : "Gagal menghapus artikel. Coba lagi.",
      );
    }
  };

  const handleConfirmDeleteManuscript = async () => {
    if (!deletingManuscript) return;
    setDeleteError(null);
    try {
      await deleteManuscriptMutation.mutateAsync({
        idOrSlug: deletingManuscript.id,
        withdrawFirst: deletingManuscript.status === "pending_review",
      });
      setDeletingManuscript(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : "Gagal menghapus naskah. Silakan coba lagi.",
      );
    }
  };

  const moduleTabs: ProfileTabItem<StudioModuleTab>[] = [
    {
      id: "posts",
      label: "Tulisan",
      icon: <FileText className="size-4" aria-hidden="true" />,
    },
    {
      id: "analytics",
      label: "Analitik",
      icon: <BarChart3 className="size-4" aria-hidden="true" />,
    },
    ...(userId
      ? [
          {
            id: "finance" as const,
            label: "Keuangan",
            icon: <Wallet className="size-4" aria-hidden="true" />,
          },
        ]
      : []),
  ];

  const activeModule = moduleTabs.some((t) => t.id === moduleTab)
    ? moduleTab
    : "posts";

  const handleResetFilters = () => {
    setKindFilter("all");
    setAccessFilter("all");
    setSortBy("updated_desc");
    setLimit(PAGE_STEP);
    syncSearchState({ access: "all", sort: "updated_desc" });
  };

  const isLoadingWorks =
    (kindFilter !== "book" && postsQuery.isLoading) ||
    (canCreateBook && kindFilter !== "article" && manuscriptsQuery.isLoading) ||
    (kindFilter !== "article" && isProfileLoading && !myProfile);
  const totalVisibleItems =
    posts.length + filteredManuscripts.length + filteredPublishedBooks.length;
  const authorDisplayName =
    myProfile?.name || session?.user?.name || "Penulis AnzaBook";

  return (
    <div className="space-y-5">
      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-2.5 text-xs text-destructive"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Tutup pesan kesalahan"
            className="inline-flex size-7 items-center justify-center rounded-full hover:bg-destructive/10 cursor-pointer"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <ProfileTabs
        tabs={moduleTabs}
        activeTab={activeModule}
        onChange={(nextTab) => {
          setModuleTab(nextTab);
          syncSearchState({ module: nextTab });
        }}
        ariaLabel="Modul studio penulis"
        idPrefix="creator-studio"
      />

      {activeModule === "analytics" ? (
        <div role="tabpanel" aria-labelledby="creator-studio-tab-analytics">
          <StudioAnalyticsPanel
            entityType={canCreateBook ? "author" : "user"}
            heading={
              canCreateBook ? "Analitik Studio Penulis" : "Analitik Ruang Karya"
            }
          />
        </div>
      ) : activeModule === "finance" && userId ? (
        <div role="tabpanel" aria-labelledby="creator-studio-tab-finance">
          <PartnerFinancePanel
            ownerType="author"
            ownerId={userId}
            heading="Dompet & Royalti Penulis"
            subtitle="Pantau royalti Nakama, bagi hasil penjualan buku, rekening tujuan, dan pengajuan pencairan dana."
            canManageAffiliates={false}
          />
        </div>
      ) : (
        <div
          role="tabpanel"
          aria-labelledby="creator-studio-tab-posts"
          className="space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Status tulisan"
              className="inline-flex flex-wrap items-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-1 text-xs"
            >
              {STATUS_TABS.map((tab) => {
                const count = combinedCounts[tab.id];
                const active = statusTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setStatusTab(tab.id);
                      setLimit(PAGE_STEP);
                      syncSearchState({ status: tab.id });
                    }}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3.5 font-semibold transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] ${
                      active
                        ? "bg-[var(--color-ink)] text-[var(--color-paper)]"
                        : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-[11px] tabular-nums opacity-80">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {canCreateBook && onStartBookManuscript && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={onStartBookManuscript}
                  className="min-h-11 gap-2 rounded-xl border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 text-xs sm:text-sm font-semibold text-foreground hover:bg-muted cursor-pointer"
                >
                  <BookOpen className="size-4" aria-hidden="true" />
                  <span>Tulis Buku</span>
                </Button>
              )}

              <Link
                to="/studio/articles/new"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--color-accent)] px-4 text-xs sm:text-sm font-semibold text-[var(--color-accent-ink)] hover:brightness-95 transition-[filter] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <PenTool className="size-4" aria-hidden="true" />
                <span>Tulis Artikel</span>
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3">
              <Search
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setLimit(PAGE_STEP);
                  syncSearchState({ q: e.target.value.trim() || undefined });
                }}
                placeholder="Cari judul, ringkasan, atau topik tulisan…"
                aria-label="Cari tulisan di studio"
                className="min-h-11 w-full bg-transparent text-xs sm:text-sm text-foreground outline-none placeholder:text-muted-foreground"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput("");
                    syncSearchState({ q: undefined });
                  }}
                  aria-label="Bersihkan pencarian"
                  className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted cursor-pointer"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div ref={filterMenuRef} className="relative shrink-0">
              <button
                type="button"
                aria-expanded={filterOpen}
                aria-label={
                  activeFilterCount > 0
                    ? `Filter dan urutan tulisan (${activeFilterCount} aktif)`
                    : "Filter dan urutan tulisan"
                }
                onClick={() => setFilterOpen((prev) => !prev)}
                className={`relative inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                  filterOpen || activeFilterCount > 0
                    ? "border-[var(--color-ink)] bg-[var(--color-paper-2)] text-[var(--color-ink)]"
                    : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                }`}
              >
                <SlidersHorizontal className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">Filter</span>
                {activeFilterCount > 0 && (
                  <span className="inline-flex size-5 items-center justify-center rounded-full bg-[var(--color-accent)] font-mono text-[10px] font-bold text-[var(--color-accent-ink)]">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              {filterOpen && (
                <div
                  role="region"
                  aria-label="Pengaturan filter tulisan"
                  className="absolute right-0 top-full z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 shadow-xl space-y-4"
                >
                  {hasAnyBooks && (
                    <div className="space-y-2">
                      <span className="block text-xs font-semibold text-foreground">
                        Jenis Tulisan
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {KIND_OPTIONS.map((opt) => {
                          const active = kindFilter === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setKindFilter(opt.id)}
                              className={`min-h-9 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
                                active
                                  ? "border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-paper)]"
                                  : "border-[var(--color-rule)] bg-[var(--color-paper)] text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {canUsePaidTier && (
                    <div className="space-y-2">
                      <span className="block text-xs font-semibold text-foreground">
                        Akses Pembaca
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {ACCESS_OPTIONS.map((opt) => {
                          const active = accessFilter === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                setAccessFilter(opt.id);
                                setLimit(PAGE_STEP);
                                syncSearchState({ access: opt.id });
                              }}
                              className={`min-h-9 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
                                active
                                  ? "border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-paper)]"
                                  : "border-[var(--color-rule)] bg-[var(--color-paper)] text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <span className="block text-xs font-semibold text-foreground">
                      Urutkan
                    </span>
                    <div className="flex flex-col gap-1">
                      {SORT_OPTIONS.map((opt) => {
                        const active = sortBy === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              setSortBy(opt.id);
                              setLimit(PAGE_STEP);
                              syncSearchState({ sort: opt.id });
                              setFilterOpen(false);
                            }}
                            className={`flex min-h-10 items-center justify-between rounded-lg px-3 text-left text-xs font-medium transition-colors cursor-pointer ${
                              active
                                ? "bg-[var(--color-accent-soft)] text-foreground font-semibold"
                                : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                            }`}
                          >
                            <span>{opt.label}</span>
                            {active && (
                              <span
                                aria-hidden="true"
                                className="size-2 rounded-full bg-[var(--color-accent)]"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {activeFilterCount > 0 && (
                    <div className="border-t border-[var(--color-rule)] pt-3">
                      <button
                        type="button"
                        onClick={() => {
                          handleResetFilters();
                          setFilterOpen(false);
                        }}
                        className="w-full min-h-9 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                      >
                        Reset Filter
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {isLoadingWorks ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-24 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] animate-pulse motion-reduce:animate-none"
                />
              ))}
            </div>
          ) : postsQuery.isError && kindFilter !== "book" ? (
            <div
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-center space-y-3"
            >
              <p className="text-sm font-medium text-foreground">
                Gagal memuat daftar tulisan Anda.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void postsQuery.refetch()}
                className="min-h-10"
              >
                Coba Lagi
              </Button>
            </div>
          ) : totalVisibleItems === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper-2)]/60 p-8 sm:p-10 text-center space-y-3">
              <FileText
                className="size-7 mx-auto text-muted-foreground"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <p className="font-serif text-base font-semibold text-foreground">
                  {debouncedQuery || activeFilterCount > 0
                    ? "Tidak ada tulisan yang cocok"
                    : statusTab === "published"
                      ? "Belum ada tulisan yang dipublish"
                      : statusTab === "unpublished"
                        ? "Belum ada tulisan yang disembunyikan atau dalam tinjauan"
                        : "Belum ada draf tulisan"}
                </p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  {debouncedQuery || activeFilterCount > 0
                    ? "Coba ubah kata kunci atau reset filter di atas."
                    : "Kelola artikel dan naskah buku di sini. Cerita singkat kini tampil di tab Aktivitas pada profil Anda."}
                </p>
              </div>
              {!debouncedQuery && activeFilterCount === 0 && (
                <div className="pt-1 flex flex-wrap justify-center gap-2">
                  <Link
                    to="/studio/articles/new"
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--color-accent)] px-4 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95"
                  >
                    <PenTool className="size-3.5" aria-hidden="true" />
                    <span>
                      {statusTab === "draft"
                        ? "Mulai Draf Artikel"
                        : "Tulis Artikel Pertama"}
                    </span>
                  </Link>
                  {canCreateBook && onStartBookManuscript && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={onStartBookManuscript}
                      className="min-h-10 text-xs cursor-pointer"
                    >
                      <BookOpen className="size-3.5" aria-hidden="true" />
                      <span>Tulis Naskah Buku</span>
                    </Button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {unifiedWorks.map((entry) => {
                if (entry.kind === "manuscript") {
                  const { item } = entry;
                  const hasTitle = item.title.trim().length > 0;
                  const displayTitle = hasTitle
                    ? item.title
                    : "Naskah Tanpa Judul";
                  const hasRealCover =
                    item.coverUrl === "template" ||
                    isUsableAssetUrl(item.coverUrl);
                  const isLockedByPublisher =
                    item.status === "in_editing" || item.status === "published";
                  const editorialMode =
                    item.status === "draft" ? "edit" : "preview";

                  const manuscriptActions: ItemActionOption[] = [
                    {
                      id: "edit",
                      label: "Edit Naskah",
                      icon: <PenTool className="size-4" aria-hidden="true" />,
                      onSelect: () => {
                        void navigate({
                          to: "/read/$slug",
                          params: { slug: `manuscript-${item.id}` },
                          search: {
                            editorial: editorialMode,
                            returnTo: manuscriptReturnTo,
                          } as never,
                        });
                      },
                    },
                    ...(item.status === "pending_review"
                      ? [
                          {
                            id: "withdraw",
                            label:
                              withdrawingId === item.id
                                ? "Menarik Pengajuan…"
                                : "Tarik Pengajuan",
                            icon: (
                              <RotateCcw
                                className="size-4"
                                aria-hidden="true"
                              />
                            ),
                            disabled: withdrawingId === item.id,
                            onSelect: () => {
                              void (async () => {
                                setActionError(null);
                                setWithdrawingId(item.id);
                                try {
                                  await withdrawMutation.mutateAsync(item.id);
                                } catch (err) {
                                  setActionError(
                                    err instanceof Error
                                      ? err.message
                                      : "Gagal menarik kembali naskah.",
                                  );
                                } finally {
                                  setWithdrawingId(null);
                                }
                              })();
                            },
                          } satisfies ItemActionOption,
                        ]
                      : []),
                    {
                      id: "delete",
                      label: "Hapus Naskah",
                      variant: "destructive",
                      icon: <Trash2 className="size-4" aria-hidden="true" />,
                      disabled: isLockedByPublisher,
                      onSelect: () => {
                        setDeleteError(null);
                        setDeletingManuscript(item);
                      },
                    },
                  ];

                  return (
                    <div
                      key={entry.key}
                      className="relative rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 flex items-start justify-between gap-3.5 transition-colors hover:border-foreground/25 hover:z-20 focus-within:z-20"
                    >
                      <Link
                        to="/read/$slug"
                        params={{ slug: `manuscript-${item.id}` }}
                        search={
                          {
                            editorial: editorialMode,
                            returnTo: manuscriptReturnTo,
                          } as never
                        }
                        aria-label={`Buka naskah ${displayTitle}`}
                        className="absolute inset-0 z-[1] rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
                      />

                      <div className="relative z-[2] pointer-events-none flex items-start gap-3.5 min-w-0 flex-1">
                        <div className="hidden sm:block w-12 shrink-0">
                          {hasRealCover ? (
                            <BookCover
                              book={{
                                title: displayTitle,
                                author: item.authorName || authorDisplayName,
                                coverUrl: item.coverUrl,
                                coverColor: item.coverColor,
                                genres: item.category
                                  ? [item.category]
                                  : undefined,
                              }}
                              className="w-12"
                              decorative
                            />
                          ) : (
                            <ManuscriptCoverPlaceholder
                              title={item.title}
                              compact
                              className="w-12"
                            />
                          )}
                        </div>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-muted-foreground">
                            <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 text-foreground">
                              <BookOpen
                                className="size-2.5"
                                aria-hidden="true"
                              />
                              Naskah Buku
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase border ${getManuscriptStatusBadgeClass(
                                item.status,
                              )}`}
                            >
                              {formatManuscriptStatus(item.status)}
                            </span>
                            <span className="tabular-nums">
                              {item.chapters?.length || item.totalChapters || 1}{" "}
                              bab
                            </span>
                            {item.updatedAt && (
                              <span className="tabular-nums">
                                ·{" "}
                                {new Date(item.updatedAt).toLocaleDateString(
                                  "id-ID",
                                  {
                                    day: "numeric",
                                    month: "short",
                                    year: "numeric",
                                  },
                                )}
                              </span>
                            )}
                          </div>

                          <p
                            className={`font-serif text-base line-clamp-1 ${
                              hasTitle
                                ? "font-bold text-foreground"
                                : "italic text-muted-foreground"
                            }`}
                          >
                            {displayTitle}
                          </p>

                          <p className="line-clamp-1 text-xs text-muted-foreground">
                            {item.synopsis.trim() ||
                              `Skema: ${formatDigitalPolicy(item.proposedDigitalPolicy)}`}
                          </p>

                          {item.editorialNotes && (
                            <div className="mt-1.5 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 py-2 text-xs text-[var(--color-ink-2)]">
                              <span className="font-semibold text-foreground">
                                Catatan Redaksi Penerbit:{" "}
                              </span>
                              {item.editorialNotes}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="relative z-[3] pointer-events-auto flex items-center shrink-0">
                        <ItemActionDrawer
                          ariaLabel={`Tindakan untuk ${displayTitle}`}
                          title={displayTitle}
                          iconVariant="vertical"
                          items={manuscriptActions}
                        />
                      </div>
                    </div>
                  );
                }

                if (entry.kind === "book") {
                  const { book } = entry;
                  const bookActions: ItemActionOption[] = [
                    {
                      id: "view-book",
                      label: "Lihat Halaman Buku",
                      icon: (
                        <ExternalLink className="size-4" aria-hidden="true" />
                      ),
                      onSelect: () => {
                        void navigate({
                          to: "/books/$slug",
                          params: { slug: book.slug },
                        });
                      },
                    },
                    {
                      id: "read-book",
                      label: "Baca Buku",
                      icon: <BookOpen className="size-4" aria-hidden="true" />,
                      onSelect: () => {
                        void navigate({
                          to: "/read/$slug",
                          params: { slug: book.slug },
                        });
                      },
                    },
                  ];

                  return (
                    <div
                      key={entry.key}
                      className="relative rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 flex items-start justify-between gap-3.5 transition-colors hover:border-foreground/25 hover:z-20 focus-within:z-20"
                    >
                      <Link
                        to="/books/$slug"
                        params={{ slug: book.slug }}
                        aria-label={`Lihat detail buku ${book.title}`}
                        className="absolute inset-0 z-[1] rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
                      />

                      <div className="relative z-[2] pointer-events-none flex items-start gap-3.5 min-w-0 flex-1">
                        <BookCover
                          book={book}
                          className="w-11 sm:w-12 shrink-0"
                          decorative
                        />

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-muted-foreground">
                            <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 text-foreground">
                              <BookOpen
                                className="size-2.5"
                                aria-hidden="true"
                              />
                              Buku
                            </span>
                            <BookAccessBadge book={book} className="size-5" />
                            <span className="tabular-nums">
                              {book.totalChapters} bab
                            </span>
                            {book.publishedYear > 0 && (
                              <span className="tabular-nums">
                                · {book.publishedYear}
                              </span>
                            )}
                            <span className="tabular-nums">
                              · {book.readCount} dibaca
                            </span>
                          </div>

                          <p className="font-serif text-base font-bold text-foreground line-clamp-1">
                            {book.title}
                          </p>

                          <p className="line-clamp-1 text-xs text-muted-foreground">
                            {book.synopsis.trim() ||
                              `Skema: ${formatDigitalPolicy(book.digitalPolicy)}`}
                          </p>
                        </div>
                      </div>

                      <div className="relative z-[3] pointer-events-auto flex items-center shrink-0">
                        <ItemActionDrawer
                          ariaLabel={`Tindakan untuk ${book.title}`}
                          title={book.title}
                          iconVariant="vertical"
                          items={bookActions}
                        />
                      </div>
                    </div>
                  );
                }

                const { post } = entry;
                const hasThumb = isUsableAssetUrl(post.coverUrl);
                const readMin =
                  post.readingTimeMinutes ??
                  estimateArticleReadingMinutes(
                    post.wordCount > 0
                      ? post.wordCount
                      : post.excerpt || post.bodyText || "",
                  );
                const displayTitle =
                  post.title?.trim() || "Artikel Tanpa Judul";

                const actionItems: ItemActionOption[] = [
                  {
                    id: "open",
                    label:
                      post.status === "published"
                        ? "Lihat Halaman Publik"
                        : "Pratinjau Artikel",
                    icon: (
                      <ExternalLink className="size-4" aria-hidden="true" />
                    ),
                    onSelect: () => {
                      void navigate({
                        to: "/articles/$id",
                        params: { id: post.id },
                      });
                    },
                  },
                  {
                    id: "edit",
                    label: "Sunting di Editor",
                    icon: <Pencil className="size-4" aria-hidden="true" />,
                    onSelect: () => openEditor(post),
                  },
                  ...(post.status === "published"
                    ? [
                        {
                          id: "share",
                          label: "Bagikan Artikel",
                          icon: <Globe className="size-4" aria-hidden="true" />,
                          onSelect: () => setSharingArticle(post),
                        } satisfies ItemActionOption,
                        {
                          id: "unpublish",
                          label: "Sembunyikan dari Publik",
                          icon: (
                            <EyeOff className="size-4" aria-hidden="true" />
                          ),
                          disabled: updateMutation.isPending,
                          onSelect: () =>
                            void handleStatusChange(post, "unpublished"),
                        } satisfies ItemActionOption,
                      ]
                    : [
                        {
                          id: "publish",
                          label: "Publish Sekarang",
                          icon: <Globe className="size-4" aria-hidden="true" />,
                          disabled: updateMutation.isPending,
                          onSelect: () => {
                            if (!post.title?.trim() || post.wordCount < 3) {
                              openEditor(post);
                              return;
                            }
                            void handleStatusChange(post, "published");
                          },
                        } satisfies ItemActionOption,
                      ]),
                  {
                    id: "delete",
                    label: "Hapus Permanen",
                    variant: "destructive",
                    icon: <Trash2 className="size-4" aria-hidden="true" />,
                    onSelect: () => {
                      setDeleteError(null);
                      setDeletingPost(post);
                    },
                  },
                ];

                return (
                  <div
                    key={entry.key}
                    className="relative rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 flex items-start justify-between gap-3.5 transition-colors hover:border-foreground/25 hover:z-20 focus-within:z-20"
                  >
                    <Link
                      to="/articles/$id"
                      params={{ id: post.id }}
                      aria-label={`Baca artikel ${displayTitle}`}
                      className="absolute inset-0 z-[1] rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
                    />

                    <div className="relative z-[2] pointer-events-none flex items-start gap-3.5 min-w-0 flex-1">
                      {hasThumb ? (
                        <div className="hidden sm:block h-[54px] w-[86px] shrink-0 overflow-hidden rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-3)]">
                          <img
                            src={post.coverUrl!}
                            alt=""
                            className="size-full object-cover"
                            loading="lazy"
                          />
                        </div>
                      ) : (
                        <div
                          aria-hidden="true"
                          className="hidden sm:flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] text-muted-foreground"
                        >
                          <FileText className="size-4" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono text-muted-foreground">
                          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 text-foreground">
                            <FileText className="size-2.5" aria-hidden="true" />
                            Artikel
                          </span>
                          {post.accessTier === "paid" && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)] px-2 py-0.5 text-foreground">
                              <Lock className="size-2.5" aria-hidden="true" />
                              Nakama
                            </span>
                          )}
                          {post.topicTag && (
                            <span className="text-[var(--color-accent-text)] font-sans font-medium">
                              {post.topicTag}
                            </span>
                          )}
                          <span className="tabular-nums">
                            {readMin} mnt baca
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {new Date(
                              post.publishedAt ?? post.updatedAt,
                            ).toLocaleDateString("id-ID", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                              timeZone: "Asia/Jakarta",
                            })}
                          </span>
                        </div>

                        <p className="font-serif text-base font-bold text-foreground line-clamp-1">
                          {displayTitle}
                        </p>

                        {(post.excerpt || post.bodyText) && (
                          <p className="line-clamp-1 text-xs text-muted-foreground">
                            {post.excerpt || post.bodyText}
                          </p>
                        )}

                        {post.status === "published" && (
                          <div className="flex items-center gap-3.5 pt-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                            <span
                              className="inline-flex items-center gap-1 text-foreground"
                              title={`${post.viewCount.toLocaleString("id-ID")} tayangan`}
                              aria-label={`${post.viewCount.toLocaleString("id-ID")} tayangan`}
                            >
                              <Eye className="size-3" aria-hidden="true" />
                              {formatCompactMetric(post.viewCount)}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Heart className="size-3" aria-hidden="true" />
                              {post.likeCount}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <MessageCircle
                                className="size-3"
                                aria-hidden="true"
                              />
                              {post.commentCount}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Bookmark className="size-3" aria-hidden="true" />
                              {post.bookmarkCount}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="relative z-[3] pointer-events-auto flex items-center shrink-0">
                      <ItemActionDrawer
                        ariaLabel={`Tindakan untuk ${displayTitle}`}
                        title={displayTitle}
                        iconVariant="vertical"
                        items={actionItems}
                      />
                    </div>
                  </div>
                );
              })}

              {hasMore && (
                <div className="pt-2 text-center">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={postsQuery.isFetching}
                    onClick={() =>
                      setLimit((prev) => Math.min(100, prev + PAGE_STEP))
                    }
                    className="min-h-10"
                  >
                    {postsQuery.isFetching
                      ? "Memuat artikel…"
                      : "Muat artikel lainnya"}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {sharingArticle && (
        <ArticleShareDialog
          open={Boolean(sharingArticle)}
          onClose={() => setSharingArticle(null)}
          article={{
            id: sharingArticle.id,
            title: sharingArticle.title || "Artikel AnzaBook",
            excerpt: sharingArticle.excerpt,
            coverUrl: isUsableAssetUrl(sharingArticle.coverUrl)
              ? sharingArticle.coverUrl
              : null,
            topicTag: sharingArticle.topicTag,
            readingTimeMinutes:
              sharingArticle.readingTimeMinutes ??
              estimateArticleReadingMinutes(
                sharingArticle.wordCount > 0
                  ? sharingArticle.wordCount
                  : sharingArticle.excerpt || sharingArticle.bodyText || "",
              ),
            authorName: sharingArticle.author.name,
          }}
          viewerName={myProfile?.name ?? session?.user?.name ?? null}
        />
      )}

      <ConfirmDeleteDialog
        open={Boolean(deletingPost)}
        title={`Hapus "${deletingPost?.title?.trim() || "Artikel Tanpa Judul"}"?`}
        description="Artikel beserta seluruh balasan dan interaksi di dalamnya akan dihapus permanen dan tidak dapat dikembalikan."
        confirmLabel="Hapus Permanen"
        isPending={deleteMutation.isPending}
        errorMessage={deleteError}
        onConfirm={handleConfirmDelete}
        onClose={() => {
          if (!deleteMutation.isPending) {
            setDeletingPost(null);
            setDeleteError(null);
          }
        }}
      />

      <ConfirmDeleteDialog
        open={Boolean(deletingManuscript)}
        title={
          deletingManuscript?.title.trim()
            ? `Hapus "${deletingManuscript.title}"?`
            : "Hapus Naskah Tanpa Judul?"
        }
        description="Naskah dan seluruh bab di dalamnya akan dihapus permanen dan tidak dapat dikembalikan."
        confirmLabel="Hapus Naskah"
        isPending={deleteManuscriptMutation.isPending}
        errorMessage={deleteError}
        onConfirm={handleConfirmDeleteManuscript}
        onClose={() => {
          if (!deleteManuscriptMutation.isPending) {
            setDeletingManuscript(null);
            setDeleteError(null);
          }
        }}
      />
    </div>
  );
}
