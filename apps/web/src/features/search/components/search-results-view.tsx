import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, FileText, Hash, Search, X } from "lucide-react";
import type {
  CreatorPostDto,
  ExplorePostItemDto,
  ExploreUserItemDto,
  ManagedCommunitySummaryDto,
  ManagedPublisherSummaryDto,
} from "@starter/shared/types";
import type { ListBooksInput } from "@starter/shared/validators/books";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  BookGridSkeleton,
  ExploreSkeleton,
} from "@/components/ui/page-skeletons";
import { BookCatalogCard } from "@/features/books/components/book-catalog-card";
import { useCatalogBooks, useCategories } from "@/features/books/hooks";
import {
  ArticleFeedCard,
  NoteFeedCard,
} from "@/features/creator/components/feed-cards";
import { HomeRecommendationRail } from "@/features/creator/components/home-recommendation-rail";
import { useRecentSearches } from "@/features/discovery/hooks";
import { TrendingTopicsCard } from "@/features/explore/components/trending-topics-card";
import type { UnifiedExploreScope } from "@/features/social/api";
import {
  useMySocialProfile,
  useUnifiedExplore,
  useVerifiedPublishers,
} from "@/features/social/hooks";
import { unifiedExploreQuery } from "@/features/social/queries";
import { ExplorePostCard } from "./explore-post-card";
import {
  CommunitySearchRow,
  PublisherSearchRow,
  UserSearchRow,
} from "./search-entity-rows";

export type SearchResultsViewProps = {
  q?: string;
  topic?: string;
  category?: string;
  collection?: string;
  scope?: UnifiedExploreScope;
  isSignedIn?: boolean;
  showBackToExplore?: boolean;
};

type SearchTabDef = {
  scope: UnifiedExploreScope;
  label: string;
};

const SEARCH_TABS: SearchTabDef[] = [
  { scope: "top", label: "Teratas" },
  { scope: "latest", label: "Terbaru" },
  { scope: "posts", label: "Utasan & Postingan" },
  { scope: "books", label: "Buku" },
  { scope: "articles", label: "Artikel" },
  { scope: "groups", label: "Penerbit & Komunitas" },
  { scope: "people", label: "Orang & Penulis" },
];

type MergedFeedItem =
  | { kind: "creator"; sortTime: number; id: string; post: CreatorPostDto }
  | { kind: "social"; sortTime: number; id: string; post: ExplorePostItemDto };

type RankedEntityPreviewItem =
  | {
      kind: "user";
      key: string;
      tier: number;
      isVerified: boolean;
      followerCount: number;
      kindPriority: 0;
      user: ExploreUserItemDto;
    }
  | {
      kind: "publisher";
      key: string;
      tier: number;
      isVerified: boolean;
      followerCount: number;
      kindPriority: 1;
      publisher: ManagedPublisherSummaryDto;
    }
  | {
      kind: "community";
      key: string;
      tier: number;
      isVerified: boolean;
      followerCount: number;
      kindPriority: 2;
      community: ManagedCommunitySummaryDto;
    };

function scoreEntityRelevance(
  rawQuery: string,
  handleOrSlug: string | null | undefined,
  name: string,
): number {
  const q = rawQuery.trim().replace(/^@+/, "").trim().toLowerCase();
  if (!q) return 0;
  const h = (handleOrSlug ?? "").trim().toLowerCase();
  const n = name.trim().toLowerCase();
  if (h && h === q) return 0;
  if (h && h.startsWith(q)) return 1;
  if (n === q) return 2;
  if (n.startsWith(q)) return 3;
  if (h && h.includes(q)) return 4;
  if (n.includes(q)) return 5;
  return 6;
}

function toTimestamp(iso: string | null | undefined): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function mergeFeedItems(
  creatorPosts: CreatorPostDto[],
  socialPosts: ExplorePostItemDto[],
  options?: { excludeArticles?: boolean },
): MergedFeedItem[] {
  const combined: MergedFeedItem[] = [];

  for (const post of creatorPosts) {
    if (options?.excludeArticles && post.postType === "article") continue;
    combined.push({
      kind: "creator",
      sortTime: toTimestamp(post.publishedAt ?? post.createdAt),
      id: post.id,
      post,
    });
  }

  for (const post of socialPosts) {
    combined.push({
      kind: "social",
      sortTime: toTimestamp(post.createdAt),
      id: post.id,
      post,
    });
  }

  combined.sort((a, b) => {
    if (b.sortTime !== a.sortTime) return b.sortTime - a.sortTime;
    return b.id.localeCompare(a.id);
  });

  return combined;
}

const PAGE_SIZE = 12;
const SELECT_CLASS =
  "min-h-10 w-full rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-ring";

export function SearchResultsView({
  q,
  topic,
  category,
  collection,
  scope,
  isSignedIn = true,
  showBackToExplore = true,
}: SearchResultsViewProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const activeScope: UnifiedExploreScope = scope ?? "top";
  const [searchInput, setSearchInput] = useState(q ?? "");
  const [debouncedQuery, setDebouncedQuery] = useState((q ?? "").trim());
  const [prevPropQ, setPrevPropQ] = useState(q ?? "");

  if ((q ?? "") !== prevPropQ) {
    const incoming = q ?? "";
    setPrevPropQ(incoming);
    setSearchInput(incoming);
    setDebouncedQuery(incoming.trim());
  }

  const [language, setLanguage] = useState("");
  const [accessTier, setAccessTier] =
    useState<ListBooksInput["accessTier"]>("all");
  const [digitalPolicy, setDigitalPolicy] =
    useState<ListBooksInput["digitalPolicy"]>("all");
  const [selectedPublisher, setSelectedPublisher] = useState("");
  const [bookPageOffset, setBookPageOffset] = useState(0);

  const { data: myProfile } = useMySocialProfile(isSignedIn);
  const currentUserId = myProfile?.id;
  const { addSearch } = useRecentSearches(currentUserId);
  const categories = useCategories();
  const publishers = useVerifiedPublishers(activeScope === "books");

  const updateSearchParams = (
    next: Partial<{
      q: string | undefined;
      topic: string | undefined;
      category: string | undefined;
      scope: UnifiedExploreScope | undefined;
    }>,
    options?: { replace?: boolean },
  ) => {
    void navigate({
      to: "/app",
      search: {
        tab: "explore",
        q: "q" in next ? next.q : debouncedQuery || undefined,
        topic: "topic" in next ? next.topic : topic,
        category: "category" in next ? next.category : category,
        collection,
        scope: "scope" in next ? next.scope : activeScope,
      },
      replace: options?.replace ?? false,
      resetScroll: false,
    });
  };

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
            q: trimmed || undefined,
            topic,
            category,
            collection,
            scope: activeScope,
          },
          replace: true,
          resetScroll: false,
        });
      }
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [activeScope, category, collection, navigate, q, searchInput, topic]);

  const exploreParams = useMemo(
    () => ({
      q: debouncedQuery || undefined,
      category,
      topic,
      sort: (activeScope === "latest" ? "latest" : "top") as "top" | "latest",
      scope: activeScope === "books" ? undefined : activeScope,
    }),
    [activeScope, category, debouncedQuery, topic],
  );

  const exploreQuery = useUnifiedExplore(
    exploreParams,
    activeScope !== "books",
  );

  // Warm the opposite sort between "top" and "latest" for snappy switching.
  useEffect(() => {
    if (
      !exploreQuery.data ||
      (activeScope !== "top" && activeScope !== "latest")
    ) {
      return;
    }
    const oppositeScope: UnifiedExploreScope =
      activeScope === "latest" ? "top" : "latest";
    void queryClient.prefetchQuery(
      unifiedExploreQuery({
        q: debouncedQuery || undefined,
        category,
        topic,
        sort: oppositeScope === "latest" ? "latest" : "top",
        scope: oppositeScope,
      }),
    );
  }, [
    activeScope,
    category,
    debouncedQuery,
    exploreQuery.data,
    queryClient,
    topic,
  ]);

  const catalog = useCatalogBooks(
    {
      category: category || undefined,
      topic: topic || undefined,
      collection,
      search: debouncedQuery || undefined,
      language: language || undefined,
      accessTier,
      digitalPolicy: digitalPolicy === "all" ? undefined : digitalPolicy,
      publisher: selectedPublisher || undefined,
      limit: PAGE_SIZE,
      offset: bookPageOffset,
    },
    activeScope === "books",
  );

  const result = exploreQuery.data;

  const mergedLatestItems = useMemo(
    () => mergeFeedItems(result?.creatorPosts ?? [], result?.posts ?? []),
    [result?.creatorPosts, result?.posts],
  );

  const mergedNonArticleItems = useMemo(
    () =>
      mergeFeedItems(result?.creatorPosts ?? [], result?.posts ?? [], {
        excludeArticles: true,
      }),
    [result?.creatorPosts, result?.posts],
  );

  const articles = result?.articles ?? [];

  // Rank users, publishers, and communities together by username/slug -> name -> related,
  // and cap the "Teratas" preview block strictly at 3 items total.
  const topEntityPreview = useMemo<RankedEntityPreviewItem[]>(() => {
    if (!result) return [];
    const combined: RankedEntityPreviewItem[] = [
      ...result.users.map((user) => ({
        kind: "user" as const,
        key: `u-${user.id}`,
        tier: scoreEntityRelevance(debouncedQuery, user.username, user.name),
        isVerified: user.authorStatus === "verified",
        followerCount: user.followerCount ?? 0,
        kindPriority: 0 as const,
        user,
      })),
      ...result.publishers.map((publisher) => ({
        kind: "publisher" as const,
        key: `p-${publisher.id}`,
        tier: scoreEntityRelevance(
          debouncedQuery,
          publisher.slug,
          publisher.name,
        ),
        isVerified: publisher.verificationStatus === "verified",
        followerCount: publisher.followerCount ?? 0,
        kindPriority: 1 as const,
        publisher,
      })),
      ...result.communities.map((community) => ({
        kind: "community" as const,
        key: `c-${community.id}`,
        tier: scoreEntityRelevance(
          debouncedQuery,
          community.slug,
          community.name,
        ),
        isVerified: community.verificationStatus === "verified",
        followerCount: community.followerCount ?? 0,
        kindPriority: 2 as const,
        community,
      })),
    ];

    combined.sort((a, b) => {
      if (a.tier !== b.tier) return a.tier - b.tier;
      if (a.isVerified !== b.isVerified) return a.isVerified ? -1 : 1;
      if (b.followerCount !== a.followerCount) {
        return b.followerCount - a.followerCount;
      }
      return a.kindPriority - b.kindPriority;
    });

    return combined.slice(0, 3);
  }, [debouncedQuery, result]);

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter") {
      const trimmed = searchInput.trim();
      if (trimmed) {
        addSearch(trimmed);
        setDebouncedQuery(trimmed);
        updateSearchParams({ q: trimmed }, { replace: true });
      }
    }
  };

  const renderFeedItem = (item: MergedFeedItem) => {
    if (item.kind === "creator") {
      if (item.post.postType === "article") {
        return (
          <ArticleFeedCard
            key={`article-${item.id}`}
            post={item.post}
            likedByMe={Boolean(item.post.likedByMe)}
            isSignedIn={isSignedIn}
          />
        );
      }
      return (
        <NoteFeedCard
          key={`note-${item.id}`}
          post={item.post}
          likedByMe={Boolean(item.post.likedByMe)}
          isSignedIn={isSignedIn}
        />
      );
    }

    return (
      <ExplorePostCard
        key={`${item.post.type}-${item.id}`}
        post={item.post}
        isSignedIn={isSignedIn}
      />
    );
  };

  const hasActiveFilter = Boolean(
    debouncedQuery || topic || category || (scope && scope !== "top"),
  );

  return (
    <div className="pb-20 lg:grid lg:grid-cols-[minmax(0,1fr)_312px] xl:grid-cols-[minmax(0,1fr)_336px] lg:gap-8">
      {/* Main Column */}
      <div className="min-w-0 space-y-5">
        {/* Search Bar + Back to Explore */}
        <div className="flex items-center gap-2.5">
          {showBackToExplore && hasActiveFilter ? (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                setDebouncedQuery("");
                void navigate({
                  to: "/app",
                  search: { tab: "explore" },
                });
              }}
              aria-label="Kembali ke beranda Jelajahi"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-muted-foreground hover:text-foreground hover:bg-[var(--color-paper-3)] transition-colors cursor-pointer"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
            </button>
          ) : null}

          <div className="relative flex-1 flex items-center">
            <Search
              className="absolute left-4 size-4 text-muted-foreground pointer-events-none"
              aria-hidden="true"
            />
            <Input
              id="explore-search-input"
              name="exploreSearch"
              type="search"
              value={searchInput}
              onChange={(event) => {
                const value = event.target.value;
                setSearchInput(value);
                if (!value.trim()) {
                  setDebouncedQuery("");
                  setBookPageOffset(0);
                }
              }}
              onKeyDown={handleInputKeyDown}
              placeholder="Cari buku, utasan, artikel, penulis, penerbit, komunitas, atau topik..."
              className="w-full h-11 pl-11 pr-10 rounded-full bg-[var(--color-paper-2)] border border-[var(--color-rule)] text-sm focus-visible:ring-2 focus-visible:ring-ring transition-colors"
              aria-label="Cari di AnzaBook"
            />
            {searchInput ? (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setDebouncedQuery("");
                  setBookPageOffset(0);
                  updateSearchParams({ q: undefined }, { replace: true });
                }}
                className="absolute right-2.5 inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-[var(--color-paper-3)] transition-colors cursor-pointer"
                aria-label="Bersihkan pencarian"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Active Topic / Category Chips */}
        {topic || category ? (
          <div className="flex flex-wrap items-center gap-2">
            {topic ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)] px-3 py-1 text-xs font-medium text-foreground">
                <Hash className="size-3.5" aria-hidden="true" />
                <span>Topik: {topic}</span>
                <button
                  type="button"
                  onClick={() => updateSearchParams({ topic: undefined })}
                  aria-label={`Hapus filter topik ${topic}`}
                  className="ml-0.5 inline-flex size-5 items-center justify-center rounded-full hover:bg-black/10 cursor-pointer"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              </span>
            ) : null}

            {category ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-3)] px-3 py-1 text-xs font-medium text-foreground">
                <span>Kategori: {category}</span>
                <button
                  type="button"
                  onClick={() => {
                    setBookPageOffset(0);
                    updateSearchParams({ category: undefined });
                  }}
                  aria-label={`Hapus filter kategori ${category}`}
                  className="ml-0.5 inline-flex size-5 items-center justify-center rounded-full hover:bg-black/10 cursor-pointer"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              </span>
            ) : null}
          </div>
        ) : null}

        {/* 7 Horizontal Search Tabs */}
        <nav
          aria-label="Filter Hasil Pencarian"
          className="flex items-center gap-1 border-b border-[var(--color-rule)] overflow-x-auto scrollbar-none scroll-smooth"
        >
          {SEARCH_TABS.map((tab) => {
            const isActive = activeScope === tab.scope;
            return (
              <button
                key={tab.scope}
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={() =>
                  updateSearchParams({ scope: tab.scope }, { replace: true })
                }
                className={`relative min-h-11 px-3.5 py-2.5 text-sm whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? "text-foreground font-semibold"
                    : "text-muted-foreground hover:text-foreground font-medium"
                }`}
              >
                {tab.label}
                {isActive ? (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--color-accent)] rounded-full" />
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Category Pills */}
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none py-0.5">
          <button
            type="button"
            onClick={() => {
              setBookPageOffset(0);
              updateSearchParams({ category: undefined, topic: undefined });
            }}
            className={`min-h-9 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors shrink-0 cursor-pointer ${
              !category && !topic
                ? "bg-foreground text-background font-semibold"
                : "bg-[var(--color-paper-2)] hover:bg-[var(--color-paper-3)] text-muted-foreground hover:text-foreground border border-[var(--color-rule)]"
            }`}
          >
            Semua Topik
          </button>
          {categories.data?.map((cat) => (
            <button
              key={cat.name}
              type="button"
              onClick={() => {
                setBookPageOffset(0);
                updateSearchParams({
                  category: category === cat.name ? undefined : cat.name,
                });
              }}
              className={`min-h-9 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors shrink-0 cursor-pointer ${
                category === cat.name
                  ? "bg-foreground text-background font-semibold"
                  : "bg-[var(--color-paper-2)] hover:bg-[var(--color-paper-3)] text-muted-foreground hover:text-foreground border border-[var(--color-rule)]"
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* Main Result Area */}
        {activeScope !== "books" && exploreQuery.isPending && !result ? (
          <ExploreSkeleton />
        ) : activeScope !== "books" && exploreQuery.isError ? (
          <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] py-12 px-6 text-center space-y-3">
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
            {/* TAB: TERATAS */}
            {activeScope === "top" ? (
              <div className="space-y-8">
                {/* People, Publishers & Communities Preview */}
                {result &&
                (result.users.length > 0 ||
                  result.publishers.length > 0 ||
                  result.communities.length > 0) ? (
                  <section
                    aria-label="Orang, Penulis, Penerbit dan Komunitas"
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-muted-foreground">
                        Orang, Penulis, Penerbit &amp; Komunitas
                      </h2>
                      <div className="flex items-center gap-3 text-xs">
                        {result.users.length > 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              updateSearchParams({ scope: "people" })
                            }
                            className="text-[var(--color-accent-text)] hover:underline font-medium cursor-pointer"
                          >
                            Lihat orang ({result.users.length})
                          </button>
                        ) : null}
                        {result.publishers.length + result.communities.length >
                        0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              updateSearchParams({ scope: "groups" })
                            }
                            className="text-[var(--color-accent-text)] hover:underline font-medium cursor-pointer"
                          >
                            Lihat penerbit &amp; komunitas (
                            {result.publishers.length +
                              result.communities.length}
                            )
                          </button>
                        ) : null}
                      </div>
                    </div>

                    <div className="divide-y divide-[var(--color-rule)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] overflow-hidden">
                      {topEntityPreview.map((item) => {
                        if (item.kind === "user") {
                          return (
                            <UserSearchRow
                              key={item.key}
                              user={item.user}
                              isSelf={Boolean(
                                currentUserId && currentUserId === item.user.id,
                              )}
                              isSignedIn={isSignedIn}
                            />
                          );
                        }
                        if (item.kind === "publisher") {
                          return (
                            <PublisherSearchRow
                              key={item.key}
                              publisher={item.publisher}
                              isSignedIn={isSignedIn}
                            />
                          );
                        }
                        return (
                          <CommunitySearchRow
                            key={item.key}
                            community={item.community}
                            isSignedIn={isSignedIn}
                          />
                        );
                      })}
                    </div>
                  </section>
                ) : null}

                {/* Books Preview */}
                {result && result.books.length > 0 ? (
                  <section aria-label="Buku Terkait" className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-muted-foreground">
                        Buku &amp; Naskah
                      </h2>
                      {result.books.length > 4 ? (
                        <button
                          type="button"
                          onClick={() => updateSearchParams({ scope: "books" })}
                          className="text-xs text-[var(--color-accent-text)] hover:underline font-medium cursor-pointer"
                        >
                          Lihat semua ({result.books.length})
                        </button>
                      ) : null}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                      {result.books.slice(0, 4).map((book) => (
                        <BookCatalogCard key={book.id} book={book} />
                      ))}
                    </div>
                  </section>
                ) : null}

                {/* Combined Notes, Articles, Quotes, Sessions, Reviews */}
                {mergedLatestItems.length > 0 ? (
                  <section
                    aria-label="Utasan, Artikel, dan Kutipan"
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-muted-foreground">
                        Utasan, Artikel &amp; Kutipan
                      </h2>
                      {mergedLatestItems.length > 5 ? (
                        <button
                          type="button"
                          onClick={() => updateSearchParams({ scope: "posts" })}
                          className="text-xs text-[var(--color-accent-text)] hover:underline font-medium cursor-pointer"
                        >
                          Lihat semua ({mergedLatestItems.length})
                        </button>
                      ) : null}
                    </div>
                    <div className="space-y-4">
                      {mergedLatestItems.slice(0, 5).map(renderFeedItem)}
                    </div>
                  </section>
                ) : null}

                {/* Overall Empty State */}
                {result &&
                result.users.length === 0 &&
                result.publishers.length === 0 &&
                result.communities.length === 0 &&
                result.books.length === 0 &&
                mergedLatestItems.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper-2)] p-10 text-center space-y-2.5">
                    <p className="font-serif text-base font-semibold text-foreground">
                      {debouncedQuery
                        ? `Tidak ditemukan hasil untuk "${debouncedQuery}"`
                        : topic
                          ? `Belum ada kiriman untuk topik "${topic}"`
                          : "Belum ada hasil yang cocok."}
                    </p>
                    <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                      Coba kata kunci lain, nama penulis, penerbit, atau pilih
                      kategori buku di atas.
                    </p>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* TAB: TERBARU */}
            {activeScope === "latest" ? (
              <div className="space-y-4">
                {mergedLatestItems.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--color-rule)] p-8 text-center text-sm text-muted-foreground">
                    Belum ada utasan, artikel, kutipan, atau ulasan terbaru saat
                    ini.
                  </div>
                ) : (
                  mergedLatestItems.map(renderFeedItem)
                )}
              </div>
            ) : null}

            {/* TAB: UTASAN & POSTINGAN */}
            {activeScope === "posts" ? (
              <div className="space-y-4">
                {mergedNonArticleItems.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--color-rule)] p-8 text-center text-sm text-muted-foreground">
                    Tidak ada utasan, kutipan, sesi baca, atau ulasan yang cocok
                    dengan filter ini.
                  </div>
                ) : (
                  mergedNonArticleItems.map(renderFeedItem)
                )}
              </div>
            ) : null}

            {/* TAB: BUKU */}
            {activeScope === "books" ? (
              <section aria-label="Buku Terkait" className="space-y-6">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="space-y-1 text-xs font-mono text-muted-foreground">
                    <span className="text-foreground font-semibold">
                      Bahasa
                    </span>
                    <select
                      className={SELECT_CLASS}
                      value={language}
                      onChange={(event) => {
                        setLanguage(event.target.value);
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
                      className={SELECT_CLASS}
                      value={accessTier}
                      onChange={(event) => {
                        const val = event.target.value;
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
                      className={SELECT_CLASS}
                      value={digitalPolicy}
                      onChange={(event) => {
                        setDigitalPolicy(
                          event.target.value as ListBooksInput["digitalPolicy"],
                        );
                        setBookPageOffset(0);
                      }}
                    >
                      <option value="all">Semua Skema</option>
                      <option value="nakama_subscription">
                        Langganan Nakama
                      </option>
                      <option value="single_purchase">
                        Beli Satuan Digital
                      </option>
                      <option value="free_open">Gratis Terbuka</option>
                    </select>
                  </label>

                  <label className="space-y-1 text-xs font-mono text-muted-foreground">
                    <span className="text-foreground font-semibold">
                      Mitra Penerbit
                    </span>
                    <select
                      className={SELECT_CLASS}
                      value={selectedPublisher}
                      onChange={(event) => {
                        setSelectedPublisher(event.target.value);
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

                {catalog.isPending ? (
                  <BookGridSkeleton count={8} />
                ) : catalog.isError ? (
                  <div className="space-y-2 py-6 text-center">
                    <p className="text-sm text-muted-foreground">
                      Katalog buku gagal dimuat.
                    </p>
                    <Button
                      variant="outline"
                      onClick={() => void catalog.refetch()}
                    >
                      Coba lagi
                    </Button>
                  </div>
                ) : catalog.data.data.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-[var(--color-rule)] p-8 text-center text-sm text-muted-foreground">
                    Belum ada buku yang cocok dengan filter ini.
                  </p>
                ) : (
                  <>
                    <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                      {catalog.data.data.map((book) => (
                        <li key={book.id}>
                          <BookCatalogCard book={book} />
                        </li>
                      ))}
                    </ul>

                    {(bookPageOffset > 0 || catalog.data.meta.hasMore) && (
                      <div className="flex flex-wrap gap-2 pt-2">
                        <Button
                          className="min-h-11"
                          variant="outline"
                          disabled={bookPageOffset === 0}
                          onClick={() =>
                            setBookPageOffset(
                              Math.max(0, bookPageOffset - PAGE_SIZE),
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
                            setBookPageOffset(bookPageOffset + PAGE_SIZE)
                          }
                        >
                          Halaman berikutnya
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </section>
            ) : null}

            {/* TAB: ARTIKEL */}
            {activeScope === "articles" ? (
              <div className="space-y-4">
                {articles.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper-2)] p-8 text-center space-y-3">
                    <FileText
                      className="size-7 mx-auto text-muted-foreground"
                      aria-hidden="true"
                    />
                    <div className="space-y-1">
                      <p className="font-serif text-base font-semibold text-foreground">
                        Belum ada artikel yang cocok
                      </p>
                      <p className="text-xs text-muted-foreground max-w-md mx-auto">
                        Ruang penulisan esai dan artikel panjang sedang dibuka
                        secara bertahap. Sementara itu, telusuri Utasan atau
                        katalog Buku terkait.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-10"
                        onClick={() => updateSearchParams({ scope: "posts" })}
                      >
                        Lihat Utasan &amp; Postingan
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-10"
                        onClick={() => updateSearchParams({ scope: "books" })}
                      >
                        Lihat Katalog Buku
                      </Button>
                    </div>
                  </div>
                ) : (
                  articles.map((article) => (
                    <ArticleFeedCard
                      key={article.id}
                      post={article}
                      likedByMe={Boolean(article.likedByMe)}
                      isSignedIn={isSignedIn}
                    />
                  ))
                )}
              </div>
            ) : null}

            {/* TAB: PENERBIT & KOMUNITAS */}
            {activeScope === "groups" ? (
              <div>
                {result &&
                result.publishers.length === 0 &&
                result.communities.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--color-rule)] p-8 text-center text-sm text-muted-foreground">
                    Tidak ada penerbit atau komunitas yang cocok dengan
                    pencarian ini.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--color-rule)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] overflow-hidden">
                    {result?.publishers.map((pub) => (
                      <PublisherSearchRow
                        key={`p-${pub.id}`}
                        publisher={pub}
                        isSignedIn={isSignedIn}
                      />
                    ))}
                    {result?.communities.map((comm) => (
                      <CommunitySearchRow
                        key={`c-${comm.id}`}
                        community={comm}
                        isSignedIn={isSignedIn}
                      />
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            {/* TAB: ORANG & PENULIS */}
            {activeScope === "people" ? (
              <div>
                {result && result.users.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--color-rule)] p-8 text-center text-sm text-muted-foreground">
                    Tidak ada pembaca atau penulis yang cocok dengan pencarian
                    ini.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--color-rule)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] overflow-hidden">
                    {result?.users.map((user) => (
                      <UserSearchRow
                        key={`u-${user.id}`}
                        user={user}
                        isSelf={Boolean(
                          currentUserId && currentUserId === user.id,
                        )}
                        isSignedIn={isSignedIn}
                      />
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* Right Rail */}
      <aside
        aria-label="Topik populer dan rekomendasi"
        className="hidden lg:block sticky top-20 self-start space-y-4"
      >
        <TrendingTopicsCard
          topics={
            result?.topics && result.topics.length > 0
              ? result.topics
              : undefined
          }
          limit={6}
        />
        <HomeRecommendationRail isSignedIn={isSignedIn} />
      </aside>
    </div>
  );
}
