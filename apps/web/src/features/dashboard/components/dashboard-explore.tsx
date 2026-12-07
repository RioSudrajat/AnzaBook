import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  BookOpen,
  Building2,
  ExternalLink,
  Search,
  Share2,
  Star,
  Users,
  X,
} from "lucide-react";
import type { ListBooksInput } from "@starter/shared/validators/books";
import type {
  ExplorePostItemDto,
  ExploreUserItemDto,
  ManagedCommunitySummaryDto,
  ManagedPublisherSummaryDto,
} from "@starter/shared/types";
import { AuthGateDialog } from "@/components/auth-gate-dialog";
import { VerifiedBadge } from "@/components/profile/verified-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  BookGridSkeleton,
  ExploreSkeleton,
} from "@/components/ui/page-skeletons";
import { isUsableAssetUrl } from "@/lib/media-url";
import { BookCatalogCard } from "@/features/books/components/book-catalog-card";
import { useCatalogBooks, useCategories } from "@/features/books/hooks";
import { PostShareDialog } from "@/features/share/components/post-share-dialog";
import { SocialPostFeedCard } from "@/features/creator/components/feed-cards";
import {
  useFollowUser,
  useMySocialProfile,
  useUnfollowUser,
  useUnifiedExplore,
  useVerifiedPublishers,
} from "@/features/social/hooks";
import { unifiedExploreQuery } from "@/features/social/queries";

type ExploreFilters = Pick<ListBooksInput, "category" | "collection"> & {
  q?: string;
  scope?: "top" | "latest" | "posts" | "books" | "people" | "groups";
  isSignedIn?: boolean;
};
type UnifiedSubTab = "teratas" | "terbaru" | "postingan" | "buku" | "orang";

function resolveScopeToSubTab(scope?: ExploreFilters["scope"]): UnifiedSubTab {
  if (scope === "people" || scope === "groups") return "orang";
  if (scope === "books") return "buku";
  if (scope === "posts") return "postingan";
  if (scope === "latest") return "terbaru";
  return "teratas";
}

function resolveSubTabToScope(
  tab: UnifiedSubTab,
): Exclude<ExploreFilters["scope"], undefined | "groups"> {
  if (tab === "orang") return "people";
  if (tab === "buku") return "books";
  if (tab === "postingan") return "posts";
  if (tab === "terbaru") return "latest";
  return "top";
}

const pageSize = 12;
const selectClassName =
  "min-h-10 w-full rounded-md border border-input bg-background px-3 text-xs focus-visible:outline-2 focus-visible:outline-ring";

export function DashboardExplore({
  category,
  collection,
  q,
  scope,
  isSignedIn = true,
}: ExploreFilters) {
  const navigate = useNavigate();
  const [isAuthGateOpen, setIsAuthGateOpen] = useState(false);

  // Search Engine input state synced with URL `q`
  const [searchInput, setSearchInput] = useState(q ?? "");
  const [debouncedQuery, setDebouncedQuery] = useState((q ?? "").trim());
  const [tabOverride, setTabOverride] = useState<{
    scope: ExploreFilters["scope"];
    tab: UnifiedSubTab;
  } | null>(null);
  const activeTab: UnifiedSubTab =
    tabOverride && tabOverride.scope === scope
      ? tabOverride.tab
      : resolveScopeToSubTab(scope);
  const setActiveTab = (tab: UnifiedSubTab) => {
    setTabOverride({ scope, tab });
    void navigate({
      to: "/app",
      search: {
        tab: "explore",
        category: selectedCategory,
        collection,
        q: debouncedQuery.trim() || undefined,
        scope: resolveSubTabToScope(tab),
      },
      replace: true,
      resetScroll: false,
    });
  };
  const [selectedCategory, setSelectedCategory] = useState<string | undefined>(
    category,
  );

  // Books tab specific filters
  const [language, setLanguage] = useState("");
  const [accessTier, setAccessTier] =
    useState<ListBooksInput["accessTier"]>("all");
  const [digitalPolicy, setDigitalPolicy] =
    useState<ListBooksInput["digitalPolicy"]>("all");
  const [selectedPublisher, setSelectedPublisher] = useState("");
  const [bookPageOffset, setBookPageOffset] = useState(0);

  const [prevPropQ, setPrevPropQ] = useState(q ?? "");
  if ((q ?? "") !== prevPropQ) {
    const incoming = q ?? "";
    setPrevPropQ(incoming);
    setSearchInput(incoming);
    setDebouncedQuery(incoming.trim());
  }

  useEffect(() => {
    const trimmed = searchInput.trim();
    const delayMs = trimmed ? 250 : 0;
    const timer = window.setTimeout(() => {
      setDebouncedQuery(trimmed);
      setBookPageOffset(0);
      if (trimmed !== (q ?? "").trim()) {
        void navigate({
          to: "/app",
          search: {
            tab: "explore",
            category: selectedCategory,
            collection,
            q: trimmed || undefined,
            scope: resolveSubTabToScope(activeTab),
          },
          replace: true,
          resetScroll: false,
        });
      }
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [activeTab, collection, navigate, q, searchInput, selectedCategory]);

  const queryClient = useQueryClient();
  const categories = useCategories();
  const publishers = useVerifiedPublishers(activeTab === "buku");
  const { data: myProfile } = useMySocialProfile(isSignedIn);
  const currentUserId = myProfile?.id;

  // Unified Explore Hook (paused on dedicated "buku" catalog tab to avoid duplicate work)
  const exploreQuery = useUnifiedExplore(
    {
      q: debouncedQuery.trim() || undefined,
      category: selectedCategory,
      sort: activeTab === "terbaru" ? "latest" : "top",
    },
    activeTab !== "buku",
  );

  // Warm the opposite sort ("terbaru" <-> "teratas") in the background so switching tabs is instant.
  useEffect(() => {
    if (!exploreQuery.data || activeTab === "buku") return;
    const oppositeSort = activeTab === "terbaru" ? "top" : "latest";
    void queryClient.prefetchQuery(
      unifiedExploreQuery({
        q: debouncedQuery.trim() || undefined,
        category: selectedCategory,
        sort: oppositeSort,
      }),
    );
  }, [
    activeTab,
    debouncedQuery,
    exploreQuery.data,
    queryClient,
    selectedCategory,
  ]);

  // Dedicated catalog query for full catalog browsing under "buku" tab
  const catalog = useCatalogBooks(
    {
      category: selectedCategory,
      collection,
      search: debouncedQuery.trim() || undefined,
      language: language || undefined,
      accessTier,
      digitalPolicy: digitalPolicy === "all" ? undefined : digitalPolicy,
      publisher: selectedPublisher || undefined,
      limit: pageSize,
      offset: bookPageOffset,
    },
    activeTab === "buku",
  );

  // Mutations
  const followUserMutation = useFollowUser();
  const unfollowUserMutation = useUnfollowUser();

  function handleSearchChange(value: string) {
    setSearchInput(value);
    if (!value.trim()) {
      setDebouncedQuery("");
      setBookPageOffset(0);
    }
  }

  function handleClearSearch() {
    setSearchInput("");
    setDebouncedQuery("");
    setBookPageOffset(0);
  }

  function handleCategorySelect(catName?: string) {
    const next = catName === selectedCategory ? undefined : catName;
    setSelectedCategory(next);
    setBookPageOffset(0);
    void navigate({
      to: "/app",
      search: {
        tab: "explore",
        category: next,
        collection,
        q: debouncedQuery.trim() || undefined,
        scope: resolveSubTabToScope(activeTab),
      },
    });
  }

  function handleFollowToggle(user: ExploreUserItemDto) {
    if (!isSignedIn) {
      setIsAuthGateOpen(true);
      return;
    }
    if (user.isFollowing) {
      unfollowUserMutation.mutate(user.id);
    } else {
      followUserMutation.mutate({ targetUserId: user.id });
    }
  }

  const result = exploreQuery.data;
  const isSearching = debouncedQuery.trim().length > 0;

  return (
    <div className="space-y-6 pb-20 max-w-5xl mx-auto">
      {/* 1. Global Search Engine Input Bar */}
      <div className="relative">
        <div className="relative flex items-center">
          <Search className="absolute left-4 size-5 text-muted-foreground pointer-events-none" />
          <Input
            id="explore-search-input"
            name="exploreSearch"
            type="search"
            value={searchInput}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Cari buku, penulis, @username, kutipan, penerbit..."
            className="w-full h-12 pl-12 pr-11 rounded-full bg-muted/50 border border-border/80 text-sm focus-visible:ring-2 focus-visible:ring-[var(--color-focus)] focus-visible:border-[var(--color-accent)] transition-colors shadow-xs"
            aria-label="Cari di AnzaBook"
          />
          {searchInput && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="absolute right-3.5 size-6 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              aria-label="Bersihkan pencarian"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      </div>

      {/* 2. Sub-tab Navigation (Teratas, Terbaru, Postingan, Buku, Orang, Komunitas & Penerbit) */}
      <nav
        aria-label="Filter Hasil Pencarian"
        className="flex items-center gap-1 border-b border-border/80 overflow-x-auto no-scrollbar scrollbar-none scroll-smooth"
      >
        <button
          type="button"
          onClick={() => setActiveTab("teratas")}
          className={`relative px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
            activeTab === "teratas"
              ? "text-foreground font-semibold"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Teratas
          {activeTab === "teratas" && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--color-accent)] rounded-full" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("terbaru")}
          className={`relative px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
            activeTab === "terbaru"
              ? "text-foreground font-semibold"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Terbaru
          {activeTab === "terbaru" && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--color-accent)] rounded-full" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("postingan")}
          className={`relative px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
            activeTab === "postingan"
              ? "text-foreground font-semibold"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Kutipan &amp; Ulasan
          {activeTab === "postingan" && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--color-accent)] rounded-full" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("buku")}
          className={`relative px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
            activeTab === "buku"
              ? "text-foreground font-semibold"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Buku
          {activeTab === "buku" && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--color-accent)] rounded-full" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("orang")}
          className={`relative px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
            activeTab === "orang"
              ? "text-foreground font-semibold"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Orang, Penerbit &amp; Komunitas
          {activeTab === "orang" && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--color-accent)] rounded-full" />
          )}
        </button>
      </nav>

      {/* 3. Category Topic Pills */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar scrollbar-none py-1">
        <button
          type="button"
          onClick={() => handleCategorySelect(undefined)}
          className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors shrink-0 ${
            !selectedCategory
              ? "bg-foreground text-background font-semibold"
              : "bg-muted/80 hover:bg-muted text-muted-foreground hover:text-foreground border border-border/60"
          }`}
        >
          Semua Topik
        </button>
        {categories.data?.map((cat) => (
          <button
            key={cat.name}
            type="button"
            onClick={() => handleCategorySelect(cat.name)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors shrink-0 ${
              selectedCategory === cat.name
                ? "bg-foreground text-background font-semibold"
                : "bg-muted/80 hover:bg-muted text-muted-foreground hover:text-foreground border border-border/60"
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* 4. Tab Content Rendering */}
      {activeTab !== "buku" && exploreQuery.isPending && !result ? (
        <ExploreSkeleton />
      ) : activeTab !== "buku" && exploreQuery.isError ? (
        <div className="py-12 text-center space-y-3">
          <p className="text-sm text-muted-foreground">
            Gagal memuat hasil pencarian.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void exploreQuery.refetch()}
          >
            Coba lagi
          </Button>
        </div>
      ) : (
        <div className="space-y-8">
          {/* TAB: TERATAS (TOP RESULTS) */}
          {activeTab === "teratas" && (
            <div className="space-y-8">
              {/* Unified People, Authors, Publishers & Communities preview */}
              {result &&
                (result.users.length > 0 ||
                  result.publishers.length > 0 ||
                  result.communities.length > 0) && (
                  <section
                    aria-label="Orang, Penulis, Penerbit dan Komunitas"
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-muted-foreground">
                        Orang, Penulis, Penerbit &amp; Komunitas
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab("orang")}
                        className="text-xs text-orange-600 dark:text-orange-400 hover:underline font-medium cursor-pointer"
                      >
                        Lihat semua (
                        {result.users.length +
                          result.publishers.length +
                          result.communities.length}
                        )
                      </button>
                    </div>
                    <div className="divide-y divide-border/60 rounded-xl border border-border/80 bg-card/60 backdrop-blur-xs overflow-hidden">
                      {result.users.slice(0, 3).map((user) => (
                        <UserSearchRow
                          key={`u-${user.id}`}
                          user={user}
                          isSelf={Boolean(
                            currentUserId && currentUserId === user.id,
                          )}
                          onFollowToggle={() => handleFollowToggle(user)}
                          isMutationPending={
                            followUserMutation.isPending ||
                            unfollowUserMutation.isPending
                          }
                        />
                      ))}
                      {result.publishers.slice(0, 2).map((p) => (
                        <PublisherSearchRow key={`p-${p.id}`} publisher={p} />
                      ))}
                      {result.communities.slice(0, 2).map((c) => (
                        <CommunitySearchRow key={`c-${c.id}`} community={c} />
                      ))}
                    </div>
                  </section>
                )}

              {/* Books preview */}
              {result && result.books.length > 0 && (
                <section aria-label="Buku Terkait" className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-muted-foreground">
                      Buku & Naskah
                    </h2>
                    {result.books.length > 4 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab("buku")}
                        className="text-xs text-orange-600 dark:text-orange-400 hover:underline font-medium"
                      >
                        Lihat semua ({result.books.length})
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
                    {result.books.slice(0, 4).map((book) => (
                      <BookCatalogCard key={book.id} book={book} />
                    ))}
                  </div>
                </section>
              )}

              {/* Quotes & Reviews Posts */}
              {result && result.posts.length > 0 && (
                <section aria-label="Kutipan & Ulasan" className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-muted-foreground">
                      Kutipan & Ulasan Literasi
                    </h2>
                    {result.posts.length > 4 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab("postingan")}
                        className="text-xs text-orange-600 dark:text-orange-400 hover:underline font-medium"
                      >
                        Lihat semua ({result.posts.length})
                      </button>
                    )}
                  </div>
                  <div className="space-y-4 max-w-2xl">
                    {result.posts.slice(0, 5).map((post) => (
                      <PostFeedItem
                        key={post.id}
                        post={post}
                        isSignedIn={isSignedIn}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Communities & Publishers are unified inside the top section above */}

              {/* Empty state for search */}
              {isSearching &&
                result &&
                result.users.length === 0 &&
                result.books.length === 0 &&
                result.posts.length === 0 &&
                result.communities.length === 0 &&
                result.publishers.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-border/80 p-12 text-center space-y-3">
                    <p className="font-serif text-base font-medium">
                      Tidak ditemukan hasil untuk &ldquo;{debouncedQuery}&rdquo;
                    </p>
                    <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                      Coba cari dengan nama penulis, judul buku lain, atau pilih
                      salah satu kategori topik di atas.
                    </p>
                  </div>
                )}
            </div>
          )}

          {/* TAB: TERBARU (LATEST STREAM) */}
          {activeTab === "terbaru" && (
            <div className="space-y-6 max-w-2xl">
              {result?.posts.length === 0 ? (
                <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                  Belum ada kutipan atau ulasan terbaru saat ini.
                </div>
              ) : (
                <div className="space-y-4">
                  {result?.posts.map((post) => (
                    <PostFeedItem
                      key={post.id}
                      post={post}
                      isSignedIn={isSignedIn}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB: POSTINGAN (KUTIPAN & ULASAN) */}
          {activeTab === "postingan" && (
            <div className="space-y-6 max-w-2xl">
              {result?.posts.length === 0 ? (
                <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                  Tidak ada kutipan atau ulasan yang sesuai dengan pencarian.
                </div>
              ) : (
                <div className="space-y-4">
                  {result?.posts.map((post) => (
                    <PostFeedItem
                      key={post.id}
                      post={post}
                      isSignedIn={isSignedIn}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB: BUKU (CATALOG + FULL FILTERS) */}
          {activeTab === "buku" && (
            <div className="space-y-6">
              {/* Filter Toolbar */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="space-y-1 text-xs font-mono text-muted-foreground">
                  <span className="text-foreground font-semibold">Bahasa</span>
                  <select
                    className={selectClassName}
                    value={language}
                    onChange={(e) => {
                      setLanguage(e.target.value);
                      setBookPageOffset(0);
                    }}
                  >
                    <option value="">Semua bahasa</option>
                    <option value="id">Bahasa Indonesia</option>
                    <option value="en">Bahasa Inggris</option>
                  </select>
                </label>

                <label className="space-y-1 text-xs font-mono text-muted-foreground">
                  <span className="text-foreground font-semibold">
                    Tingkat Akses
                  </span>
                  <select
                    className={selectClassName}
                    value={accessTier}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAccessTier(
                        val === "free" || val === "premium" ? val : "all",
                      );
                      setBookPageOffset(0);
                    }}
                  >
                    <option value="all">Semua jenis akses</option>
                    <option value="free">Gratis Terbuka</option>
                    <option value="premium">Nakama Premium</option>
                  </select>
                </label>

                <label className="space-y-1 text-xs font-mono text-muted-foreground">
                  <span className="text-foreground font-semibold">
                    Skema Distribusi
                  </span>
                  <select
                    className={selectClassName}
                    value={digitalPolicy}
                    onChange={(e) => {
                      setDigitalPolicy(
                        e.target.value as ListBooksInput["digitalPolicy"],
                      );
                      setBookPageOffset(0);
                    }}
                  >
                    <option value="all">Semua Skema</option>
                    <option value="nakama_subscription">
                      Langganan Nakama
                    </option>
                    <option value="single_purchase">Beli Satuan Digital</option>
                    <option value="free_open">Gratis Terbuka</option>
                  </select>
                </label>

                <label className="space-y-1 text-xs font-mono text-muted-foreground">
                  <span className="text-foreground font-semibold">
                    Mitra Penerbit
                  </span>
                  <select
                    className={selectClassName}
                    value={selectedPublisher}
                    onChange={(e) => {
                      setSelectedPublisher(e.target.value);
                      setBookPageOffset(0);
                    }}
                  >
                    <option value="">Semua Penerbit</option>
                    {publishers.data?.map((pub) => (
                      <option key={pub.id} value={pub.id}>
                        {pub.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Books Grid */}
              {catalog.isPending ? (
                <BookGridSkeleton count={8} />
              ) : catalog.isError ? (
                <div className="space-y-2 py-6 text-center">
                  <p className="text-sm text-muted-foreground">
                    Katalog gagal dimuat.
                  </p>
                  <Button
                    variant="outline"
                    onClick={() => void catalog.refetch()}
                  >
                    Coba lagi
                  </Button>
                </div>
              ) : catalog.data.data.length === 0 ? (
                <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                  Belum ada buku yang cocok dengan filter ini.
                </p>
              ) : (
                <>
                  <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
                    {catalog.data.data.map((book) => (
                      <li key={book.id}>
                        <BookCatalogCard book={book} />
                      </li>
                    ))}
                  </ul>

                  {(bookPageOffset > 0 || catalog.data.meta.hasMore) && (
                    <div className="flex flex-wrap gap-2 pt-4">
                      <Button
                        className="min-h-11"
                        variant="outline"
                        disabled={bookPageOffset === 0}
                        onClick={() =>
                          setBookPageOffset(
                            Math.max(0, bookPageOffset - pageSize),
                          )
                        }
                      >
                        Halaman sebelumnya
                      </Button>
                      <Button
                        className="min-h-11"
                        variant="outline"
                        disabled={!catalog.data.meta.hasMore}
                        onClick={() =>
                          setBookPageOffset(bookPageOffset + pageSize)
                        }
                      >
                        Halaman berikutnya
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB: ORANG, PENULIS, PENERBIT & KOMUNITAS (UNIFIED DIRECTORY) */}
          {activeTab === "orang" && (
            <div className="space-y-4 max-w-3xl">
              {result &&
              result.users.length === 0 &&
              result.publishers.length === 0 &&
              result.communities.length === 0 ? (
                <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                  Tidak ada pembaca, penulis, penerbit, atau komunitas yang
                  cocok.
                </div>
              ) : (
                <div className="divide-y divide-border/60 rounded-xl border border-border/80 bg-card overflow-hidden">
                  {result?.users.map((user) => (
                    <UserSearchRow
                      key={`u-${user.id}`}
                      user={user}
                      isSelf={Boolean(
                        currentUserId && currentUserId === user.id,
                      )}
                      onFollowToggle={() => handleFollowToggle(user)}
                      isMutationPending={
                        followUserMutation.isPending ||
                        unfollowUserMutation.isPending
                      }
                    />
                  ))}
                  {result?.publishers.map((p) => (
                    <PublisherSearchRow key={`p-${p.id}`} publisher={p} />
                  ))}
                  {result?.communities.map((c) => (
                    <CommunitySearchRow key={`c-${c.id}`} community={c} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      <AuthGateDialog
        isOpen={isAuthGateOpen}
        onClose={() => setIsAuthGateOpen(false)}
        title="Masuk untuk mengikuti pengguna"
        description="Masuk atau daftar akun AnzaBook agar Anda dapat mengikuti penulis, penerbit, dan pembaca lain."
        returnTo="/app?tab=explore"
      />
    </div>
  );
}

// Sub-component: UserSearchRow
function UserSearchRow({
  user,
  isSelf = false,
  onFollowToggle,
  isMutationPending,
}: {
  user: ExploreUserItemDto;
  isSelf?: boolean;
  onFollowToggle: () => void;
  isMutationPending: boolean;
}) {
  const profileLink = `/u/${encodeURIComponent(user.username || user.id)}`;
  const isAuthor = user.authorStatus === "verified";

  return (
    <div className="flex items-center justify-between gap-4 p-4 hover:bg-muted/40 transition-colors">
      <Link
        to={profileLink}
        className="flex items-center gap-3.5 min-w-0 flex-1 group"
      >
        {isUsableAssetUrl(user.image) ? (
          <img
            src={user.image}
            alt={user.name}
            className="size-12 rounded-full object-cover border border-border shrink-0"
          />
        ) : (
          <div className="size-12 rounded-full bg-[var(--color-accent-soft)] text-[var(--color-ink)] font-serif font-bold text-base flex items-center justify-center shrink-0 border border-[var(--color-accent)]/30">
            {user.name.slice(0, 1).toUpperCase()}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-sm text-foreground group-hover:text-[var(--color-accent)] transition-colors truncate">
              {user.name}
            </span>
            {isAuthor && <VerifiedBadge entityType="author" size="sm" />}
          </div>

          <div className="flex flex-wrap items-center gap-x-2 text-xs font-mono text-muted-foreground truncate">
            <span>@{user.username || "reader"}</span>
            {user.locationCity && <span>{user.locationCity}</span>}
          </div>

          {user.bio && (
            <p className="text-xs text-muted-foreground/80 line-clamp-1 mt-0.5">
              {user.bio}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-x-3 text-[11px] text-muted-foreground/70 mt-1">
            <span>{user.followerCount ?? 0} pengikut</span>
            {(user.booksReadCount ?? 0) > 0 && (
              <span>{user.booksReadCount} tamat</span>
            )}
            {(user.bookCount ?? 0) > 0 && (
              <span>{user.bookCount} buku terbit</span>
            )}
          </div>
        </div>
      </Link>

      <div className="shrink-0">
        {isSelf ? (
          <span className="inline-flex min-h-9 items-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-[11px] font-mono text-[var(--color-muted)]">
            Akun Anda
          </span>
        ) : (
          <button
            type="button"
            onClick={onFollowToggle}
            disabled={isMutationPending}
            className={`min-h-10 px-4 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
              user.isFollowing
                ? "border border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink)] hover:bg-[var(--color-paper-3)] font-medium"
                : "bg-[var(--color-accent)] hover:brightness-95 text-[var(--color-accent-ink)]"
            }`}
          >
            {user.isFollowing ? "Mengikuti" : "Ikuti"}
          </button>
        )}
      </div>
    </div>
  );
}

function PostFeedItem({
  post,
  isSignedIn = false,
}: {
  post: ExplorePostItemDto;
  isSignedIn?: boolean;
}) {
  const [isShareOpen, setIsShareOpen] = useState(false);

  if (post.type === "quote" || post.type === "session") {
    return (
      <SocialPostFeedCard
        kind={post.type}
        post={post}
        isSignedIn={isSignedIn}
      />
    );
  }

  const formattedDate = new Date(post.createdAt).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
  });

  const isShareablePost = false;

  return (
    <article className="rounded-xl border border-border/80 bg-card p-4 space-y-3 shadow-xs hover:border-foreground/30 transition-colors">
      {/* Header: User Info */}
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/u/$username"
          params={{ username: post.author.username || post.author.id }}
          className="flex items-center gap-2.5 min-w-0 group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] rounded-md"
        >
          {isUsableAssetUrl(post.author.image) ? (
            <img
              src={post.author.image}
              alt={post.author.name}
              className="size-8 rounded-full object-cover border border-border shrink-0"
            />
          ) : (
            <div className="size-8 rounded-full bg-muted text-muted-foreground font-bold text-xs flex items-center justify-center shrink-0">
              {post.author.name.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <span className="text-xs font-semibold text-foreground group-hover:underline truncate block">
              {post.author.name}
            </span>
            <span className="text-[11px] font-mono text-[var(--color-muted)]">
              @{post.author.username || "reader"} · {formattedDate}
            </span>
          </div>
        </Link>

        {post.type === "review" && post.rating && (
          <div className="flex items-center gap-0.5 text-amber-500 text-xs">
            {Array.from({ length: 5 }).map((_, i) => (
              <Star
                key={i}
                className={`size-3.5 ${
                  i < (post.rating ?? 0)
                    ? "fill-amber-500 text-amber-500"
                    : "text-muted-foreground/30"
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Content: Review Paragraph */}
      <div className="space-y-3">
        <p className="text-xs sm:text-sm leading-relaxed text-foreground/90 whitespace-pre-line">
          {post.content}
        </p>

        <Link
          to="/books/$slug"
          params={{ slug: post.book.slug }}
          className="flex items-center gap-2.5 p-2 rounded-lg bg-muted/50 hover:bg-muted border border-border/60 transition-colors w-fit max-w-full"
        >
          <BookOpen className="size-3.5 text-muted-foreground shrink-0" />
          <span className="text-xs font-medium text-foreground truncate">
            {post.book.title}
          </span>
          <span className="text-[11px] text-muted-foreground truncate">
            oleh {post.book.author}
          </span>
        </Link>
      </div>

      {/* Social interaction footer */}
      <div className="flex flex-wrap items-center gap-2 pt-1 text-muted-foreground text-xs">
        <div className="ml-auto flex items-center gap-1.5">
          {isShareablePost && (
            <Link
              to="/post/$type/$id"
              params={{ type: post.type, id: post.id }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
            >
              <ExternalLink className="size-3.5" aria-hidden="true" />
              <span>Detail</span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => setIsShareOpen(true)}
            className="inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-md px-2.5 hover:bg-muted hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] cursor-pointer"
            aria-label="Bagikan ulasan"
          >
            <Share2 className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Bagikan</span>
          </button>
        </div>
      </div>

      <PostShareDialog
        post={isShareOpen ? post : null}
        onClose={() => setIsShareOpen(false)}
      />
    </article>
  );
}

// Sub-component: PublisherSearchRow matching UserSearchRow anatomy with clear entity pill
function PublisherSearchRow({
  publisher,
}: {
  publisher: ManagedPublisherSummaryDto;
}) {
  return (
    <div className="flex items-center justify-between gap-4 p-4 hover:bg-muted/40 transition-colors">
      <Link
        to="/p/$slug"
        params={{ slug: publisher.slug }}
        className="flex items-center gap-3.5 min-w-0 flex-1 group"
      >
        {isUsableAssetUrl(publisher.logoUrl) ? (
          <img
            src={publisher.logoUrl}
            alt={publisher.name}
            className="size-12 rounded-full object-cover border border-border shrink-0"
          />
        ) : (
          <div className="size-12 rounded-full bg-[var(--color-accent-soft)] text-[var(--color-ink)] font-serif font-bold text-base flex items-center justify-center shrink-0 border border-[var(--color-accent)]/30">
            {publisher.name.slice(0, 1).toUpperCase()}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-sm text-foreground group-hover:text-[var(--color-accent)] transition-colors truncate">
              {publisher.name}
            </span>
            {publisher.verificationStatus === "verified" && (
              <VerifiedBadge entityType="publisher" size="sm" />
            )}
            <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 text-[10px] font-mono font-medium text-foreground">
              <Building2 className="size-3" aria-hidden="true" />
              Penerbit
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 text-xs font-mono text-muted-foreground truncate">
            <span>/p/{publisher.slug}</span>
            {publisher.city && <span>· {publisher.city}</span>}
          </div>

          {publisher.description && (
            <p className="text-xs text-muted-foreground/80 line-clamp-1 mt-0.5">
              {publisher.description}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-x-3 text-[11px] text-muted-foreground/70 mt-1">
            <span>{publisher.followerCount ?? 0} pengikut</span>
          </div>
        </div>
      </Link>

      <div className="shrink-0">
        <Link
          to="/p/$slug"
          params={{ slug: publisher.slug }}
          className="inline-flex min-h-10 items-center px-4 rounded-xl bg-[var(--color-accent)] hover:brightness-95 text-xs font-semibold text-[var(--color-accent-ink)] transition-colors"
        >
          Katalog
        </Link>
      </div>
    </div>
  );
}

// Sub-component: CommunitySearchRow matching UserSearchRow anatomy with clear entity pill
function CommunitySearchRow({
  community,
}: {
  community: ManagedCommunitySummaryDto;
}) {
  return (
    <div className="flex items-center justify-between gap-4 p-4 hover:bg-muted/40 transition-colors">
      <Link
        to="/c/$slug"
        params={{ slug: community.slug }}
        className="flex items-center gap-3.5 min-w-0 flex-1 group"
      >
        {isUsableAssetUrl(community.avatarUrl) ? (
          <img
            src={community.avatarUrl}
            alt={community.name}
            className="size-12 rounded-full object-cover border border-border shrink-0"
          />
        ) : (
          <div className="size-12 rounded-full bg-[var(--color-accent-soft)] text-[var(--color-ink)] font-serif font-bold text-base flex items-center justify-center shrink-0 border border-[var(--color-accent)]/30">
            {community.name.slice(0, 1).toUpperCase()}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-sm text-foreground group-hover:text-[var(--color-accent)] transition-colors truncate">
              {community.name}
            </span>
            {(community.verificationStatus === "verified" ||
              community.verificationStatus === "trusted") && (
              <VerifiedBadge entityType="community" size="sm" />
            )}
            <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-0.5 text-[10px] font-mono font-medium text-foreground">
              <Users className="size-3" aria-hidden="true" />
              Komunitas
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 text-xs font-mono text-muted-foreground truncate">
            <span>/c/{community.slug}</span>
            {community.city && <span>· {community.city}</span>}
          </div>

          {community.description && (
            <p className="text-xs text-muted-foreground/80 line-clamp-1 mt-0.5">
              {community.description}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-x-3 text-[11px] text-muted-foreground/70 mt-1">
            <span>{community.followerCount ?? 0} pengikut</span>
          </div>
        </div>
      </Link>

      <div className="shrink-0">
        <Link
          to="/c/$slug"
          params={{ slug: community.slug }}
          className="inline-flex min-h-10 items-center px-4 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] hover:bg-[var(--color-paper-3)] text-xs font-semibold text-foreground transition-colors"
        >
          Lihat
        </Link>
      </div>
    </div>
  );
}
