import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  Calendar,
  Compass,
  FileText,
  MapPin,
  TrendingUp,
  Users,
} from "lucide-react";
import type { CreatorPostDto, ExplorePostItemDto } from "@starter/shared/types";
import { Button } from "@/components/ui/button";
import { ExploreSkeleton } from "@/components/ui/page-skeletons";
import { BookCover } from "@/features/books/components/book-cover";
import { useCategories } from "@/features/books/hooks";
import {
  ArticleFeedCard,
  NoteFeedCard,
} from "@/features/creator/components/feed-cards";
import { FollowingActivityWidget } from "@/features/creator/components/following-activity-widget";
import { useExploreOverview } from "@/features/discovery/hooks";
import { ExplorePostCard } from "@/features/search/components/explore-post-card";
import { useGlobalSearchModal } from "@/features/search/components/global-search-dialog";
import { GlobalSearchTrigger } from "@/features/search/components/global-search-trigger";
import { isUsableAssetUrl } from "@/lib/media-url";
import { CategoryShelfCard } from "./category-shelf-card";
import { ExploreLeaderboardCard } from "./explore-leaderboard-card";

type CuratedStreamItem =
  | { kind: "note"; sortTime: number; id: string; post: CreatorPostDto }
  | { kind: "social"; sortTime: number; id: string; post: ExplorePostItemDto };

function parseTime(iso: string | null | undefined): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
}

function formatEventDate(iso: string): string {
  return new Date(iso).toLocaleDateString("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const SELECT_CLASS =
  "min-h-10 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-ring";

export function ExploreDiscoveryView({
  isSignedIn = false,
}: {
  isSignedIn?: boolean;
}) {
  const navigate = useNavigate();
  const searchModal = useGlobalSearchModal();

  const [language, setLanguage] = useState<"" | "id" | "en">("");
  const [accessTier, setAccessTier] = useState<"all" | "free" | "premium">(
    "all",
  );

  const overviewQuery = useExploreOverview({
    language: language || undefined,
    accessTier,
  });
  const categoriesQuery = useCategories();

  const overview = overviewQuery.data;

  // Build top category pills preserving catalog categories (e.g., Antropologi, Berpikir Kritis)
  const categoryPills = useMemo(() => {
    const seen = new Set<string>();
    const names: string[] = [];
    for (const cat of categoriesQuery.data ?? []) {
      const trimmed = cat.name.trim();
      if (!trimmed || seen.has(trimmed.toLowerCase())) continue;
      seen.add(trimmed.toLowerCase());
      names.push(trimmed);
    }
    for (const shelf of overview?.categoryShelves ?? []) {
      const trimmed = shelf.name.trim();
      if (!trimmed || seen.has(trimmed.toLowerCase())) continue;
      seen.add(trimmed.toLowerCase());
      names.push(trimmed);
    }
    return names;
  }, [categoriesQuery.data, overview?.categoryShelves]);

  // Interleave featured notes and public social posts chronologically so recent quotes/sessions appear immediately.
  const curatedStream = useMemo<CuratedStreamItem[]>(() => {
    if (!overview) return [];
    const list: CuratedStreamItem[] = [
      ...overview.featuredNotes.map((post) => ({
        kind: "note" as const,
        sortTime: parseTime(post.publishedAt ?? post.createdAt),
        id: post.id,
        post,
      })),
      ...overview.featuredSocialPosts.map((post) => ({
        kind: "social" as const,
        sortTime: parseTime(post.createdAt),
        id: post.id,
        post,
      })),
    ];
    list.sort((a, b) => {
      if (b.sortTime !== a.sortTime) return b.sortTime - a.sortTime;
      return b.id.localeCompare(a.id);
    });
    return list;
  }, [overview]);

  const handleOpenSearch = () => {
    if (searchModal) {
      searchModal.openSearch();
      return;
    }
    void navigate({ to: "/app", search: { tab: "explore", scope: "books" } });
  };

  return (
    <div className="pb-20 lg:grid lg:grid-cols-[minmax(0,1fr)_312px] xl:grid-cols-[minmax(0,1fr)_336px] lg:gap-8">
      {/* Center Column */}
      <div className="min-w-0 flex flex-col gap-6">
        {/* Top Quick Navigation & Category Strip (bounded to center column) */}
        <nav
          aria-label="Filter Hasil Pencarian"
          className="flex items-center gap-2 overflow-x-auto scrollbar-none py-0.5"
        >
          <button
            type="button"
            aria-current="page"
            onClick={() =>
              void navigate({ to: "/app", search: { tab: "explore" } })
            }
            className="min-h-10 px-4 py-1.5 rounded-full text-xs font-semibold bg-foreground text-background shrink-0 cursor-pointer"
          >
            Semua Topik
          </button>

          <button
            type="button"
            onClick={() =>
              void navigate({
                to: "/app",
                search: { tab: "explore", scope: "latest" },
              })
            }
            className="min-h-10 px-4 py-1.5 rounded-full text-xs font-medium bg-[var(--color-paper-2)] hover:bg-[var(--color-paper-3)] text-foreground border border-[var(--color-rule)] transition-colors shrink-0 cursor-pointer"
          >
            Terbaru
          </button>

          <button
            type="button"
            onClick={() =>
              void navigate({
                to: "/app",
                search: { tab: "explore", scope: "books" },
              })
            }
            className="min-h-10 px-3.5 py-1.5 rounded-full text-xs font-medium bg-[var(--color-paper-2)] hover:bg-[var(--color-paper-3)] text-muted-foreground hover:text-foreground border border-[var(--color-rule)] transition-colors shrink-0 cursor-pointer"
          >
            Buku
          </button>

          <button
            type="button"
            onClick={() =>
              void navigate({
                to: "/app",
                search: { tab: "explore", scope: "posts" },
              })
            }
            className="min-h-10 px-3.5 py-1.5 rounded-full text-xs font-medium bg-[var(--color-paper-2)] hover:bg-[var(--color-paper-3)] text-muted-foreground hover:text-foreground border border-[var(--color-rule)] transition-colors shrink-0 cursor-pointer"
          >
            Utasan
          </button>

          <button
            type="button"
            onClick={() =>
              void navigate({
                to: "/app",
                search: { tab: "explore", scope: "articles" },
              })
            }
            className="min-h-10 px-3.5 py-1.5 rounded-full text-xs font-medium bg-[var(--color-paper-2)] hover:bg-[var(--color-paper-3)] text-muted-foreground hover:text-foreground border border-[var(--color-rule)] transition-colors shrink-0 cursor-pointer"
          >
            Artikel
          </button>

          <button
            type="button"
            onClick={() =>
              void navigate({ to: "/app", search: { tab: "events" } })
            }
            className="min-h-10 px-3.5 py-1.5 rounded-full text-xs font-medium bg-[var(--color-paper-2)] hover:bg-[var(--color-paper-3)] text-muted-foreground hover:text-foreground border border-[var(--color-rule)] transition-colors shrink-0 cursor-pointer"
          >
            Komunitas &amp; Agenda
          </button>

          {categoryPills.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() =>
                void navigate({
                  to: "/app",
                  search: { tab: "explore", category: name, scope: "top" },
                })
              }
              className="min-h-10 px-3.5 py-1.5 rounded-full text-xs font-medium bg-[var(--color-paper-2)] hover:bg-[var(--color-paper-3)] text-muted-foreground hover:text-foreground border border-[var(--color-rule)] transition-colors shrink-0 cursor-pointer"
            >
              {name}
            </button>
          ))}
        </nav>

        {/* Mobile Search Trigger */}
        <div className="lg:hidden">
          <GlobalSearchTrigger variant="bar" onClick={handleOpenSearch} />
        </div>

        <div className="space-y-10">
          {overviewQuery.isPending && !overview ? (
            <ExploreSkeleton />
          ) : overviewQuery.isError || !overview ? (
            <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] py-12 px-6 text-center space-y-3">
              <p className="text-sm text-muted-foreground">
                Gagal memuat halaman Jelajahi.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void overviewQuery.refetch()}
              >
                Coba lagi
              </Button>
            </div>
          ) : (
            <>
              {/* BAND 1: Sorotan Literasi */}
              {overview.spotlight || overview.trendingTopics.length > 0 ? (
                <section aria-label="Sorotan Literasi" className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-serif text-lg font-bold text-foreground">
                      Sorotan Literasi
                    </h2>
                    <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                      Kurasi AnzaBook
                    </span>
                  </div>

                  <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] overflow-hidden">
                    {overview.spotlight ? (
                      <Link
                        to={overview.spotlight.href as never}
                        className="group grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_132px] gap-4 p-5 items-center hover:bg-[var(--color-paper-3)]/40 transition-colors"
                      >
                        <div className="min-w-0 space-y-2">
                          <span className="inline-flex items-center rounded-full border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--color-accent-text)]">
                            {overview.spotlight.badgeLabel}
                          </span>
                          <h3 className="font-serif text-xl sm:text-2xl font-bold leading-snug text-foreground group-hover:text-[var(--color-accent-text)] transition-colors line-clamp-2">
                            {overview.spotlight.title}
                          </h3>
                          <p className="text-sm leading-relaxed text-muted-foreground line-clamp-2">
                            {overview.spotlight.subtitle}
                          </p>
                        </div>

                        {overview.spotlight.coverBook ? (
                          <div className="w-[104px] sm:w-[116px] justify-self-start sm:justify-self-end">
                            <BookCover
                              book={overview.spotlight.coverBook}
                              decorative
                              className="w-full shadow-md"
                            />
                          </div>
                        ) : isUsableAssetUrl(overview.spotlight.imageUrl) ? (
                          <div className="aspect-[16/10] w-full overflow-hidden rounded-xl border border-[var(--color-rule)] bg-muted">
                            <img
                              src={overview.spotlight.imageUrl!}
                              alt={overview.spotlight.title}
                              className="size-full object-cover"
                              loading="lazy"
                            />
                          </div>
                        ) : null}
                      </Link>
                    ) : null}

                    {overview.trendingTopics.length > 0 ? (
                      <ul className="divide-y divide-[var(--color-rule)] border-t border-[var(--color-rule)]">
                        {overview.trendingTopics.slice(0, 3).map((topic) => {
                          const meta =
                            topic.postCount > 0 && topic.bookCount > 0
                              ? `${topic.postCount} kiriman · ${topic.bookCount} buku`
                              : topic.postCount > 0
                                ? `${topic.postCount} kiriman`
                                : `${topic.bookCount} buku`;
                          return (
                            <li key={`${topic.kind}:${topic.slug}`}>
                              <Link
                                to="/app"
                                search={
                                  topic.kind === "category"
                                    ? {
                                        tab: "explore",
                                        category: topic.label,
                                        scope: "top",
                                      }
                                    : {
                                        tab: "explore",
                                        topic: topic.label,
                                        scope: "top",
                                      }
                                }
                                className="flex min-h-12 items-center justify-between gap-3 px-5 py-3 hover:bg-[var(--color-paper-3)]/50 transition-colors"
                              >
                                <span className="flex items-center gap-2.5 min-w-0">
                                  <TrendingUp
                                    className="size-4 text-[var(--color-accent-text)] shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span className="truncate text-sm font-medium text-foreground">
                                    {topic.label}
                                  </span>
                                </span>
                                <span className="font-mono text-[11px] text-muted-foreground shrink-0">
                                  {meta}
                                </span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </div>
                </section>
              ) : null}

              {/* BAND 2: Rak Kategori Buku */}
              <section aria-label="Rak Kategori Buku" className="space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h2 className="font-serif text-lg font-bold text-foreground">
                      Rak Kategori Buku
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Pilih rak untuk menelusuri katalog buku dan bacaan
                      terkait.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="sr-only" htmlFor="explore-shelf-lang">
                      Filter bahasa rak buku
                    </label>
                    <select
                      id="explore-shelf-lang"
                      value={language}
                      onChange={(event) => {
                        const val = event.target.value;
                        setLanguage(val === "id" || val === "en" ? val : "");
                      }}
                      className={SELECT_CLASS}
                    >
                      <option value="">Semua bahasa</option>
                      <option value="id">Bahasa Indonesia</option>
                      <option value="en">Bahasa Inggris</option>
                    </select>

                    <label className="sr-only" htmlFor="explore-shelf-access">
                      Filter tingkat akses rak buku
                    </label>
                    <select
                      id="explore-shelf-access"
                      value={accessTier}
                      onChange={(event) => {
                        const val = event.target.value;
                        setAccessTier(
                          val === "free" || val === "premium" ? val : "all",
                        );
                      }}
                      className={SELECT_CLASS}
                    >
                      <option value="all">Semua akses</option>
                      <option value="free">Gratis Terbuka</option>
                      <option value="premium">Nakama Premium</option>
                    </select>
                  </div>
                </div>

                {overview.categoryShelves.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-[var(--color-rule)] p-8 text-center text-sm text-muted-foreground">
                    Belum ada rak buku yang cocok dengan filter bahasa dan akses
                    ini.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                    {overview.categoryShelves.map((shelf) => (
                      <CategoryShelfCard key={shelf.name} shelf={shelf} />
                    ))}
                  </div>
                )}

                <div className="flex justify-end">
                  <Link
                    to="/app"
                    search={{ tab: "explore", scope: "books" }}
                    className="inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-[var(--color-accent-text)] hover:underline"
                  >
                    <span>Lihat seluruh katalog buku</span>
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </section>

              {/* BAND 3: Utasan, Kutipan & Sesi Baca Pilihan */}
              {curatedStream.length > 0 ? (
                <section
                  aria-label="Utasan, Kutipan, dan Sesi Baca Pilihan"
                  className="space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-serif text-lg font-bold text-foreground">
                        Utasan, Kutipan &amp; Sesi Baca Pilihan
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        Catatan singkat, kutipan paragraf, dan jejak baca
                        terbaru dari komunitas.
                      </p>
                    </div>
                    <Link
                      to="/app"
                      search={{ tab: "explore", scope: "posts" }}
                      className="text-xs font-semibold text-[var(--color-accent-text)] hover:underline shrink-0"
                    >
                      Lihat semua
                    </Link>
                  </div>

                  <div className="space-y-4">
                    {curatedStream.map((item) =>
                      item.kind === "note" ? (
                        <NoteFeedCard
                          key={`note-${item.id}`}
                          post={item.post}
                          likedByMe={Boolean(item.post.likedByMe)}
                          isSignedIn={isSignedIn}
                        />
                      ) : (
                        <ExplorePostCard
                          key={`${item.post.type}-${item.id}`}
                          post={item.post}
                          isSignedIn={isSignedIn}
                        />
                      ),
                    )}
                  </div>
                </section>
              ) : null}

              {/* BAND 4: Ruang Esai & Artikel */}
              <section
                aria-label="Ruang Esai dan Artikel"
                className="space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-serif text-lg font-bold text-foreground">
                    Ruang Esai &amp; Artikel
                  </h2>
                  {overview.featuredArticles.length > 0 ? (
                    <Link
                      to="/app"
                      search={{ tab: "explore", scope: "articles" }}
                      className="text-xs font-semibold text-[var(--color-accent-text)] hover:underline shrink-0"
                    >
                      Lihat semua
                    </Link>
                  ) : null}
                </div>

                {overview.featuredArticles.length > 0 ? (
                  <div className="space-y-4">
                    {overview.featuredArticles.map((article) => (
                      <ArticleFeedCard
                        key={article.id}
                        post={article}
                        likedByMe={Boolean(article.likedByMe)}
                        isSignedIn={isSignedIn}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3.5">
                    <div className="flex items-start gap-3 min-w-0">
                      <FileText
                        className="mt-0.5 size-4 text-muted-foreground shrink-0"
                        aria-hidden="true"
                      />
                      <p className="text-xs sm:text-sm leading-relaxed text-muted-foreground">
                        Ruang Esai &amp; Buletin Panjang segera dibuka.
                        Sementara itu, ikuti penulis favoritmu atau mulai dari
                        Utasan dan Buku.
                      </p>
                    </div>
                    <Link
                      to="/app"
                      search={{ tab: "explore", scope: "posts" }}
                      className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 text-xs font-semibold text-foreground hover:bg-[var(--color-paper-3)] transition-colors"
                    >
                      Buka Utasan
                    </Link>
                  </div>
                )}
              </section>

              {/* BAND 5: Komunitas, Agenda & Sudut Baca */}
              <section
                aria-label="Komunitas, Agenda, dan Sudut Baca"
                className="space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-serif text-lg font-bold text-foreground">
                    Komunitas, Agenda &amp; Sudut Baca
                  </h2>
                  <div className="flex items-center gap-3 text-xs">
                    <Link
                      to="/app"
                      search={{ tab: "events" }}
                      className="font-semibold text-[var(--color-accent-text)] hover:underline"
                    >
                      Semua agenda
                    </Link>
                    <Link
                      to="/spots"
                      className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-[var(--color-accent-text)]"
                    >
                      <Compass className="size-3.5" aria-hidden="true" />
                      <span>Peta Sudut Baca</span>
                    </Link>
                  </div>
                </div>

                {overview.upcomingEvents.length === 0 ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-4">
                    <p className="text-xs sm:text-sm text-muted-foreground">
                      Belum ada agenda terbuka terdekat. Jelajahi kafe literasi,
                      toko buku independen, dan ruang baca di Peta Sudut Baca.
                    </p>
                    <Link
                      to="/spots"
                      className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--color-accent)] px-4 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95"
                    >
                      <MapPin className="size-3.5" aria-hidden="true" />
                      <span>Buka Peta Sudut Baca</span>
                    </Link>
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--color-rule)] rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] overflow-hidden">
                    {overview.upcomingEvents.map((ev) => {
                      const remaining =
                        ev.capacity !== null
                          ? Math.max(0, ev.capacity - ev.attendeeCount)
                          : null;
                      return (
                        <Link
                          key={ev.id}
                          to="/events/$slug"
                          params={{ slug: ev.slug }}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:bg-[var(--color-paper-3)]/50 transition-colors"
                        >
                          <div className="min-w-0 space-y-1">
                            <p className="flex items-center gap-1.5 font-mono text-[11px] text-[var(--color-accent-text)]">
                              <Calendar
                                className="size-3 shrink-0"
                                aria-hidden="true"
                              />
                              <span>{formatEventDate(ev.startsAt)}</span>
                            </p>
                            <h3 className="font-serif text-sm sm:text-base font-bold text-foreground truncate">
                              {ev.title}
                            </h3>
                            <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                              <span className="font-medium text-foreground/90">
                                {ev.calendarName}
                              </span>
                              <span>
                                ·{" "}
                                {ev.format === "online"
                                  ? "Daring"
                                  : ev.city || "Luring"}
                              </span>
                            </p>
                          </div>

                          <div className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground shrink-0">
                            <Users className="size-3.5" aria-hidden="true" />
                            <span>
                              {ev.attendeeCount} peserta
                              {remaining !== null ? ` · sisa ${remaining}` : ""}
                            </span>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>

      {/* Desktop Right Rail */}
      <aside
        aria-label="Pencarian, akun diikuti, dan rekomendasi untukmu"
        className="hidden lg:block sticky top-20 self-start space-y-4"
      >
        <GlobalSearchTrigger variant="bar" onClick={handleOpenSearch} />
        <FollowingActivityWidget isSignedIn={isSignedIn} variant="card" />
        {overview ? (
          <ExploreLeaderboardCard
            topBooks={overview.topBooks}
            topCreators={overview.topCreators}
            isSignedIn={isSignedIn}
          />
        ) : null}
      </aside>
    </div>
  );
}
