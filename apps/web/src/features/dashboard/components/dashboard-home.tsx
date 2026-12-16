import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  BookOpen,
  ChevronRight,
  Compass,
  Loader2,
  LogIn,
  Pin,
  PinOff,
  Users,
  X,
} from "lucide-react";
import {
  findCuratedFeedTopic,
  normalizeFeedTopicSlug,
} from "@starter/shared/feed-topics";
import type {
  BookSummaryDto,
  HomeFeedItemDto,
  HomeFeedMode,
  ShelfItemDto,
} from "@starter/shared/types";
import { Button } from "@/components/ui/button";
import { DashboardHomeSkeleton } from "@/components/ui/page-skeletons";
import { BookCard } from "@/features/books/components/book-card";
import {
  ArticleFeedCard,
  NoteFeedCard,
  SocialPostFeedCard,
} from "@/features/creator/components/feed-cards";
import { FeedTopicIcon } from "@/features/creator/components/feed-topic-icon";
import { FollowingActivityWidget } from "@/features/creator/components/following-activity-widget";
import {
  useFeedPreferences,
  useInfiniteHomeFeed,
  usePinFeedTopic,
  useUnpinFeedTopic,
} from "@/features/creator/hooks";
import { ApiError } from "@/lib/api/client";
import { ExploreLeaderboardCard } from "@/features/explore/components/explore-leaderboard-card";
import { HomeSpotsBanner } from "@/features/spots/components/home-spots-banner";

type DashboardHomeProps = {
  books: BookSummaryDto[];
  currentlyReading?: ShelfItemDto | ShelfItemDto[];
  currentlyReadingList?: ShelfItemDto[];
  isSignedIn?: boolean;
  isLoading?: boolean;
  feedMode?: HomeFeedMode;
  feedTopic?: string | null;
  onSelectTimeline?: (next: {
    mode: HomeFeedMode;
    topic?: string | null;
  }) => void;
  onRequireAuth?: () => void;
};

function renderFeedItem(item: HomeFeedItemDto, isSignedIn: boolean) {
  if (item.kind === "quote") {
    return (
      <SocialPostFeedCard
        key={`quote-${item.id}`}
        kind="quote"
        post={item.post}
        likeCount={item.likeCount}
        commentCount={item.commentCount}
        likedByMe={item.likedByMe}
        isSignedIn={isSignedIn}
      />
    );
  }
  if (item.kind === "session") {
    return (
      <SocialPostFeedCard
        key={`session-${item.id}`}
        kind="session"
        post={item.post}
        likeCount={item.likeCount}
        commentCount={item.commentCount}
        likedByMe={item.likedByMe}
        isSignedIn={isSignedIn}
      />
    );
  }
  if (item.kind === "article") {
    return (
      <ArticleFeedCard
        key={`article-${item.id}`}
        post={item.creatorPost}
        likedByMe={item.likedByMe}
        isSignedIn={isSignedIn}
      />
    );
  }
  return (
    <NoteFeedCard
      key={`note-${item.id}`}
      post={item.creatorPost}
      likedByMe={item.likedByMe}
      isSignedIn={isSignedIn}
    />
  );
}

function FeedLoadingCards({ count = 2 }: { count?: number }) {
  return (
    <div role="status" aria-live="polite" className="space-y-4">
      <span className="sr-only">Memuat postingan linimasa...</span>
      {Array.from({ length: count }, (_, idx) => (
        <div
          key={idx}
          className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-3"
        >
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-full bg-[var(--color-paper-3)]/85 animate-pulse motion-reduce:animate-none shrink-0" />
            <div className="flex-1 space-y-1.5">
              <div className="h-3.5 w-36 rounded bg-[var(--color-paper-3)]/85 animate-pulse motion-reduce:animate-none" />
              <div className="h-2.5 w-24 rounded bg-[var(--color-paper-3)]/70 animate-pulse motion-reduce:animate-none" />
            </div>
          </div>
          <div className="space-y-2">
            <div className="h-4 w-full rounded bg-[var(--color-paper-3)]/85 animate-pulse motion-reduce:animate-none" />
            <div className="h-4 w-4/5 rounded bg-[var(--color-paper-3)]/75 animate-pulse motion-reduce:animate-none" />
          </div>
        </div>
      ))}
    </div>
  );
}

type HomeFeedStreamProps = {
  books: BookSummaryDto[];
  readingList: ShelfItemDto[];
  isSignedIn: boolean;
  feedMode: HomeFeedMode;
  feedTopic: string | null;
  onSelectTimeline?: (next: {
    mode: HomeFeedMode;
    topic?: string | null;
  }) => void;
  onRequireAuth?: () => void;
};

/**
 * Isolated feed stream mounted below HomeSpotsBanner so changing the timeline
 * algorithm only re-renders and refreshes content after Peta Sudut Baca.
 */
function HomeFeedStream({
  books,
  readingList,
  isSignedIn,
  feedMode,
  feedTopic,
  onSelectTimeline,
  onRequireAuth,
}: HomeFeedStreamProps) {
  const feedQuery = useInfiniteHomeFeed({
    mode: feedMode,
    topic: feedTopic,
    limit: 12,
  });

  const { data: preferences } = useFeedPreferences(isSignedIn);
  const pinMutation = usePinFeedTopic();
  const unpinMutation = useUnpinFeedTopic();
  const [pinError, setPinError] = useState<string | null>(null);

  const feedItems = useMemo(() => {
    const pages = feedQuery.data?.pages ?? [];
    const seen = new Set<string>();
    const deduped: HomeFeedItemDto[] = [];
    for (const page of pages) {
      for (const item of page.items) {
        const key = `${item.kind}:${item.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        deduped.push(item);
      }
    }
    return deduped;
  }, [feedQuery.data]);

  const firstPage = feedQuery.data?.pages[0];
  const requiresAuth =
    feedMode === "following" &&
    (!isSignedIn || Boolean(firstPage?.requiresAuth));

  const topicSlug = feedTopic ? normalizeFeedTopicSlug(feedTopic) : null;
  const pinnedTopic = topicSlug
    ? preferences?.pinnedTimelines.find((p) => p.topicSlug === topicSlug)
    : undefined;
  const curatedTopic = feedTopic ? findCuratedFeedTopic(feedTopic) : undefined;
  const topicIconKey = pinnedTopic?.iconKey ?? curatedTopic?.iconKey ?? "hash";
  const displayTopicLabel =
    pinnedTopic?.topicLabel ?? curatedTopic?.label ?? feedTopic ?? "";

  const handleTogglePinTopic = async () => {
    if (!feedTopic || !topicSlug) return;
    if (!isSignedIn) {
      onRequireAuth?.();
      return;
    }
    setPinError(null);
    try {
      if (pinnedTopic) {
        await unpinMutation.mutateAsync(topicSlug);
      } else {
        await pinMutation.mutateAsync({
          label: displayTopicLabel,
          iconKey: curatedTopic?.iconKey,
        });
      }
    } catch (error) {
      if (error instanceof ApiError) {
        setPinError(error.message);
      } else {
        setPinError("Gagal memperbarui topik tersemat. Coba lagi.");
      }
    }
  };

  const openingPost = feedItems.slice(0, 1);
  const middlePosts = feedItems.slice(1, 3);
  const remainingPosts = feedItems.slice(3);

  const isSwitchingOrRefreshing =
    feedQuery.isFetching &&
    !feedQuery.isPending &&
    !feedQuery.isFetchingNextPage;

  return (
    <div
      data-testid="home-feed-stream"
      data-feed-mode={feedMode}
      className="space-y-8"
    >
      {/* Contextual topic strip directly below Peta Sudut Baca */}
      {feedMode === "topic" && feedTopic && (
        <section
          aria-label={`Linimasa topik ${displayTopicLabel}`}
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-paper-3)] text-foreground">
              <FeedTopicIcon iconKey={topicIconKey} className="size-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate font-serif text-base font-bold text-foreground">
                  {displayTopicLabel}
                </span>
                {!feedQuery.isPending &&
                  typeof firstPage?.total === "number" && (
                    <span className="text-xs text-muted-foreground shrink-0">
                      · {firstPage.total} kiriman
                    </span>
                  )}
              </div>
              <p className="text-xs text-muted-foreground">
                Menampilkan catatan, artikel, dan ulasan terkait topik ini
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={pinMutation.isPending || unpinMutation.isPending}
              onClick={() => void handleTogglePinTopic()}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                pinnedTopic
                  ? "border-[var(--color-accent)]/40 bg-[var(--color-accent)]/10 text-[var(--color-accent-text)]"
                  : "border-[var(--color-rule)] bg-[var(--color-paper)] text-foreground hover:bg-muted/60"
              }`}
            >
              {pinnedTopic ? (
                <>
                  <PinOff className="size-3.5" aria-hidden="true" />
                  <span>Disematkan</span>
                </>
              ) : (
                <>
                  <Pin className="size-3.5" aria-hidden="true" />
                  <span>Sematkan</span>
                </>
              )}
            </button>

            {onSelectTimeline && (
              <button
                type="button"
                onClick={() => {
                  setPinError(null);
                  onSelectTimeline({ mode: "for_you" });
                }}
                aria-label="Kembali ke Untuk Anda"
                className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
              >
                <X className="size-3.5" aria-hidden="true" />
                <span>Untuk Anda</span>
              </button>
            )}
          </div>
          {pinError && (
            <p
              role="alert"
              className="w-full text-xs text-red-700 dark:text-red-300"
            >
              {pinError}
            </p>
          )}
        </section>
      )}

      {/* Subtle inline sync indicator when refetching active feed */}
      {isSwitchingOrRefreshing && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-center gap-2 text-xs text-muted-foreground"
        >
          <Loader2
            className="size-3.5 animate-spin motion-reduce:animate-none text-[var(--color-accent-text)]"
            aria-hidden="true"
          />
          <span>Menyelaraskan linimasa...</span>
        </div>
      )}

      {/* 2. Slot Postingan Pembuka / Loading / Empty State */}
      {feedQuery.isPending ? (
        <FeedLoadingCards count={2} />
      ) : feedQuery.isError ? (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center space-y-3"
        >
          <p className="font-serif text-base font-bold text-foreground">
            Gagal memuat linimasa
          </p>
          <p className="text-xs text-muted-foreground">
            Terjadi kendala saat mengambil postingan terbaru. Coba muat ulang
            sebentar lagi.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void feedQuery.refetch()}
            className="min-h-10"
          >
            Coba Lagi
          </Button>
        </div>
      ) : requiresAuth ? (
        <div className="rounded-2xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper-2)]/60 p-6 text-center space-y-3">
          <div className="mx-auto inline-flex size-11 items-center justify-center rounded-full bg-[var(--color-paper-3)] text-foreground">
            <Users className="size-5" aria-hidden="true" />
          </div>
          <p className="font-serif text-base font-bold text-foreground">
            Masuk untuk melihat linimasa Mengikuti
          </p>
          <p className="mx-auto max-w-sm text-xs leading-relaxed text-muted-foreground">
            Ikuti pembaca, penulis, dan penerbit pilihan Anda agar kiriman
            terbaru mereka terkumpul di sini.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <Button
              type="button"
              onClick={() => onRequireAuth?.()}
              className="min-h-10 gap-1.5"
            >
              <LogIn className="size-4" aria-hidden="true" />
              <span>Masuk ke AnzaBook</span>
            </Button>
            {onSelectTimeline && (
              <Button
                type="button"
                variant="outline"
                onClick={() => onSelectTimeline({ mode: "for_you" })}
                className="min-h-10"
              >
                Kembali ke Untuk Anda
              </Button>
            )}
          </div>
        </div>
      ) : feedItems.length === 0 ? (
        feedMode === "following" ? (
          <div className="rounded-2xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper-2)]/50 p-6 text-center space-y-3">
            <div className="mx-auto inline-flex size-11 items-center justify-center rounded-full bg-[var(--color-paper-3)] text-foreground">
              <Users className="size-5" aria-hidden="true" />
            </div>
            <p className="font-serif text-base font-bold text-foreground">
              Linimasa Mengikuti masih kosong
            </p>
            <p className="mx-auto max-w-sm text-xs leading-relaxed text-muted-foreground">
              Ikuti pembaca, penulis, atau penerbit favorit Anda untuk melihat
              catatan dan artikel terbaru mereka di sini.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Button asChild className="min-h-10 gap-1.5">
                <Link to="/app" search={{ tab: "explore" }}>
                  <Compass className="size-4" aria-hidden="true" />
                  <span>Jelajahi Kreator</span>
                </Link>
              </Button>
              {onSelectTimeline && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onSelectTimeline({ mode: "for_you" })}
                  className="min-h-10"
                >
                  Kembali ke Untuk Anda
                </Button>
              )}
            </div>
          </div>
        ) : feedMode === "topic" && feedTopic ? (
          <div className="rounded-2xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper-2)]/50 p-6 text-center space-y-3">
            <div className="mx-auto inline-flex size-11 items-center justify-center rounded-full bg-[var(--color-paper-3)] text-foreground">
              <FeedTopicIcon iconKey={topicIconKey} className="size-5" />
            </div>
            <p className="font-serif text-base font-bold text-foreground">
              Belum ada kiriman untuk topik &ldquo;{displayTopicLabel}&rdquo;
            </p>
            <p className="mx-auto max-w-sm text-xs leading-relaxed text-muted-foreground">
              Belum ada catatan atau artikel yang membahas topik ini. Telusuri
              buku dan diskusi terkait di Jelajahi atau kembali ke Untuk Anda.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Button asChild className="min-h-10 gap-1.5">
                <Link
                  to="/app"
                  search={{ tab: "explore", q: displayTopicLabel }}
                >
                  <Compass className="size-4" aria-hidden="true" />
                  <span>Cari di Jelajahi</span>
                </Link>
              </Button>
              {onSelectTimeline && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onSelectTimeline({ mode: "for_you" })}
                  className="min-h-10"
                >
                  Kembali ke Untuk Anda
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-[var(--color-rule)] p-6 text-center space-y-2">
            <p className="font-serif text-base font-bold text-foreground">
              Belum ada postingan di linimasa
            </p>
            <p className="text-xs text-muted-foreground">
              Bagikan catatan bacaan, kutipan buku, atau sesi baca untuk mulai
              menghidupkan feed literasi.
            </p>
          </div>
        )
      ) : (
        openingPost.length > 0 && (
          <section aria-label="Postingan terbaru" className="space-y-4">
            {openingPost.map((item) => renderFeedItem(item, isSignedIn))}
          </section>
        )
      )}

      {/* 3. Seksi Lanjutkan Membaca (tetap tampil di semua mode linimasa) */}
      {isSignedIn && (
        <section aria-labelledby="continue-heading" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="continue-heading"
              className="flex items-center gap-2 font-serif text-lg font-bold"
            >
              <BookOpen
                className="size-4 text-[var(--color-accent)]"
                aria-hidden="true"
              />
              Lanjutkan Membaca
              {readingList.length > 0 && (
                <span className="text-xs font-mono font-normal text-muted-foreground">
                  ({readingList.length})
                </span>
              )}
            </h2>
            <Link
              to="/app"
              search={{ tab: "library" }}
              className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              Rak Saya <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          </div>

          {readingList.length > 0 ? (
            <ul className="flex gap-4 overflow-x-auto pb-3 pt-1 scrollbar-none snap-x snap-mandatory">
              {readingList.map((item) => (
                <li
                  key={item.id}
                  className="w-[195px] sm:w-[215px] shrink-0 snap-start"
                >
                  <BookCard
                    book={item.book}
                    variant="reading"
                    hrefMode="read"
                    progressPercent={item.progressPercent}
                    previewProgressPercent={item.previewProgressPercent}
                    previewBookPercent={item.previewBookPercent}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[var(--color-rule)] p-4">
              <p className="text-sm text-muted-foreground">
                Belum ada bacaan yang sedang kamu lanjutkan.
              </p>
              <Button asChild variant="outline" className="min-h-10">
                <Link to="/app" search={{ tab: "explore" }}>
                  Jelajahi katalog
                </Link>
              </Button>
            </div>
          )}
        </section>
      )}

      {/* 4. Slot Postingan Tengah (2 item) */}
      {!feedQuery.isPending && middlePosts.length > 0 && (
        <section aria-label="Postingan linimasa" className="space-y-4">
          {middlePosts.map((item) => renderFeedItem(item, isSignedIn))}
        </section>
      )}

      {/* 5. Seksi Katalog Buku */}
      {books.length > 0 && (
        <section aria-labelledby="catalog-heading" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="catalog-heading" className="font-serif text-lg font-bold">
              Katalog Buku
            </h2>
            <Link
              to="/app"
              search={{ tab: "explore" }}
              className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              Jelajahi Semua{" "}
              <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
          <ul className="flex gap-4 overflow-x-auto pb-3 pt-1 scrollbar-none snap-x snap-mandatory">
            {books.slice(0, 10).map((book) => (
              <li
                key={book.id}
                className="w-[195px] sm:w-[215px] shrink-0 snap-start"
              >
                <BookCard book={book} variant="catalog" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 6. Slot Postingan Lanjutan */}
      {!feedQuery.isPending && remainingPosts.length > 0 && (
        <section aria-label="Postingan lainnya" className="space-y-4">
          {remainingPosts.map((item) => renderFeedItem(item, isSignedIn))}
        </section>
      )}

      {feedQuery.hasNextPage && (
        <div className="flex justify-center pt-2">
          <Button
            type="button"
            variant="outline"
            disabled={feedQuery.isFetchingNextPage}
            onClick={() => void feedQuery.fetchNextPage()}
            className="min-h-11 px-6 gap-2"
          >
            {feedQuery.isFetchingNextPage && (
              <Loader2
                className="size-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            )}
            <span>
              {feedQuery.isFetchingNextPage
                ? "Memuat postingan..."
                : "Muat postingan lainnya"}
            </span>
          </Button>
        </div>
      )}
    </div>
  );
}

export function DashboardHome({
  books,
  currentlyReading,
  currentlyReadingList,
  isSignedIn = true,
  isLoading = false,
  feedMode = "for_you",
  feedTopic = null,
  onSelectTimeline,
  onRequireAuth,
}: DashboardHomeProps) {
  const readingList: ShelfItemDto[] = Array.isArray(currentlyReading)
    ? currentlyReading
    : currentlyReading
      ? [currentlyReading]
      : currentlyReadingList || [];

  if (
    isLoading &&
    books.length === 0 &&
    readingList.length === 0 &&
    feedMode === "for_you"
  ) {
    return <DashboardHomeSkeleton />;
  }

  return (
    <div className="min-w-0 space-y-8">
      {/* Strip Mengikuti pada layar kecil/tablet */}
      <div className="lg:hidden">
        <FollowingActivityWidget isSignedIn={isSignedIn} variant="strip" />
      </div>

      {/* 1. Peta Sudut Baca persisten — tidak pernah unmount saat ganti algoritma linimasa */}
      <HomeSpotsBanner />

      {/* 2..6. Aliran konten terisolasi mulai setelah Peta Sudut Baca */}
      <HomeFeedStream
        books={books}
        readingList={readingList}
        isSignedIn={isSignedIn}
        feedMode={feedMode}
        feedTopic={feedTopic}
        onSelectTimeline={onSelectTimeline}
        onRequireAuth={onRequireAuth}
      />

      {/* Rail Rekomendasi pada layar kecil/tablet */}
      <div className="lg:hidden pt-2">
        <ExploreLeaderboardCard isSignedIn={isSignedIn} />
      </div>
    </div>
  );
}
