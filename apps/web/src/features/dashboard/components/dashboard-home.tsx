import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, ChevronRight, Loader2 } from "lucide-react";
import type {
  BookSummaryDto,
  HomeFeedItemDto,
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
import { FollowingActivityWidget } from "@/features/creator/components/following-activity-widget";
import { useInfiniteHomeFeed } from "@/features/creator/hooks";
import { ExploreLeaderboardCard } from "@/features/explore/components/explore-leaderboard-card";
import { HomeSpotsBanner } from "@/features/spots/components/home-spots-banner";

type DashboardHomeProps = {
  books: BookSummaryDto[];
  currentlyReading?: ShelfItemDto | ShelfItemDto[];
  currentlyReadingList?: ShelfItemDto[];
  isSignedIn?: boolean;
  isLoading?: boolean;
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

export function DashboardHome({
  books,
  currentlyReading,
  currentlyReadingList,
  isSignedIn = true,
  isLoading = false,
}: DashboardHomeProps) {
  const feedQuery = useInfiniteHomeFeed(12);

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

  const readingList: ShelfItemDto[] = Array.isArray(currentlyReading)
    ? currentlyReading
    : currentlyReading
      ? [currentlyReading]
      : currentlyReadingList || [];

  if (isLoading && books.length === 0 && readingList.length === 0) {
    return <DashboardHomeSkeleton />;
  }

  const openingPost = feedItems.slice(0, 1);
  const middlePosts = feedItems.slice(1, 3);
  const remainingPosts = feedItems.slice(3);

  return (
    <div className="min-w-0 space-y-8">
      {/* Strip Mengikuti pada layar kecil/tablet */}
      <div className="lg:hidden">
        <FollowingActivityWidget isSignedIn={isSignedIn} variant="strip" />
      </div>

      {/* 1. Peta Sudut Baca di bagian paling atas */}
      <HomeSpotsBanner />

      {/* 2. Slot Postingan Pembuka (1 item) */}
      {openingPost.length > 0 && (
        <section aria-label="Postingan terbaru" className="space-y-4">
          {openingPost.map((item) => renderFeedItem(item, isSignedIn))}
        </section>
      )}

      {/* 3. Seksi Lanjutkan Membaca */}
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
      {middlePosts.length > 0 && (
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
      {remainingPosts.length > 0 && (
        <section aria-label="Postingan lainnya" className="space-y-4">
          {remainingPosts.map((item) => renderFeedItem(item, isSignedIn))}
        </section>
      )}

      {feedQuery.isLoading && feedItems.length === 0 && (
        <div role="status" aria-live="polite" className="space-y-4">
          <span className="sr-only">Memuat postingan linimasa…</span>
          {[1, 2].map((n) => (
            <div
              key={n}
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
      )}

      {feedQuery.isError && (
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
      )}

      {!feedQuery.isLoading && !feedQuery.isError && feedItems.length === 0 && (
        <div className="rounded-2xl border border-dashed border-[var(--color-rule)] p-6 text-center space-y-2">
          <p className="font-serif text-base font-bold text-foreground">
            Belum ada postingan di linimasa
          </p>
          <p className="text-xs text-muted-foreground">
            Bagikan catatan bacaan, kutipan buku, atau sesi baca untuk mulai
            menghidupkan feed literasi.
          </p>
        </div>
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

      {/* Rail Rekomendasi pada layar kecil/tablet */}
      <div className="lg:hidden pt-2">
        <ExploreLeaderboardCard isSignedIn={isSignedIn} />
      </div>
    </div>
  );
}
