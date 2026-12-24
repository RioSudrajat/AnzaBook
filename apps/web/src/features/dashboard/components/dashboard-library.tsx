import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Bookmark,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  Flame,
  Highlighter,
  Inbox,
} from "lucide-react";
import type {
  BookSummaryDto,
  ReadingSessionDto,
  ReadingTelemetrySummaryDto,
  ShelfItemDto,
} from "@starter/shared/types";
import { Button } from "@/components/ui/button";
import {
  LibrarySkeleton,
  ListRowsSkeleton,
} from "@/components/ui/page-skeletons";
import { BookAccessBadge } from "@/features/books/components/book-access-badge";
import { BookCard } from "@/features/books/components/book-card";
import { BookCover } from "@/features/books/components/book-cover";
import { useBookSessions } from "@/features/books/hooks";
import { ArticleFeedCard } from "@/features/creator/components/feed-cards";
import { useMyBookmarkedPosts } from "@/features/creator/hooks";
import { CompletedBookDialog } from "./completed-book-dialog";

type DashboardLibraryProps = {
  shelves: ShelfItemDto[];
  readingSummary?: ReadingTelemetrySummaryDto | null;
  isLoading?: boolean;
  onOpenAllHighlights: () => void;
  onOpenFlexStory: (session: ReadingSessionDto, bookTitle: string) => void;
};

export function DashboardLibrary({
  shelves,
  readingSummary,
  isLoading = false,
  onOpenAllHighlights,
  onOpenFlexStory,
}: DashboardLibraryProps) {
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [completedBookModal, setCompletedBookModal] =
    useState<BookSummaryDto | null>(null);
  const bookmarksQuery = useMyBookmarkedPosts({ limit: 20 });
  const savedArticles = bookmarksQuery.data?.items ?? [];

  if (isLoading && shelves.length === 0) {
    return <LibrarySkeleton />;
  }
  const currentlyReading = shelves.filter(
    (item) => item.shelfStatus === "reading",
  );
  const wantToRead = shelves.filter(
    (item) => item.shelfStatus === "want_to_read" || Boolean(item.favorite),
  );
  const completed = shelves.filter((item) => item.shelfStatus === "finished");
  const booksCompleted = readingSummary?.booksCompleted ?? completed.length;
  const totalMinutesRead = readingSummary?.totalMinutesRead ?? 0;
  const currentStreakDays = readingSummary?.currentStreakDays ?? 0;
  const totalPagesRead = readingSummary?.totalPagesRead ?? 0;
  const rawAvgWpm = readingSummary?.avgWpm ?? 0;
  const avgWpm = totalMinutesRead >= 1 && rawAvgWpm <= 900 ? rawAvgWpm : 0;

  return (
    <div className="space-y-10 pb-16">
      {/* Top Header & Highlights Button */}
      <div className="space-y-4 pb-5 border-b border-[var(--color-rule)]">
        <div className="flex items-center justify-between gap-4">
          <p className="text-xs text-muted-foreground font-sans">
            Kelola progres bacaan dan koleksi bukumu.
          </p>

          <Button
            onClick={onOpenAllHighlights}
            variant="outline"
            size="sm"
            className="font-mono text-xs gap-1.5 min-h-10 bg-card hover:bg-muted ml-auto cursor-pointer"
          >
            <Highlighter className="size-3.5 text-amber-500" />
            <span>Highlights</span>
          </Button>
        </div>

        {/* Reading Metrics Strip */}
        <dl
          aria-label="Ringkasan aktivitas membaca"
          className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3"
        >
          <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 py-3">
            <dt className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--color-muted)]">
              <BookOpen className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Sedang Dibaca</span>
            </dt>
            <dd className="mt-1 font-serif text-xl sm:text-2xl font-bold tabular-nums text-[var(--color-ink)]">
              {currentlyReading.length}
            </dd>
          </div>
          <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 py-3">
            <dt className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--color-muted)]">
              <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Buku Tamat</span>
            </dt>
            <dd className="mt-1 font-serif text-xl sm:text-2xl font-bold tabular-nums text-[var(--color-ink)]">
              {booksCompleted}
            </dd>
          </div>
          <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 py-3">
            <dt className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--color-muted)]">
              <Clock className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Total Menit Baca</span>
            </dt>
            <dd className="mt-1 font-serif text-xl sm:text-2xl font-bold tabular-nums text-[var(--color-ink)]">
              {totalMinutesRead}
              <span className="ml-1 font-mono text-xs font-normal text-[var(--color-muted)]">
                menit
              </span>
            </dd>
          </div>
          <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 py-3">
            <dt className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--color-muted)]">
              <Flame className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Runtutan Baca</span>
            </dt>
            <dd className="mt-1 font-serif text-xl sm:text-2xl font-bold tabular-nums text-[var(--color-ink)]">
              {currentStreakDays}
              <span className="ml-1 font-mono text-xs font-normal text-[var(--color-muted)]">
                hari
              </span>
            </dd>
          </div>
        </dl>

        {(totalPagesRead > 0 || avgWpm > 0) && (
          <p className="font-mono text-xs tabular-nums text-[var(--color-muted)]">
            {totalPagesRead > 0 && `${totalPagesRead} halaman terbaca`}
            {totalPagesRead > 0 && avgWpm > 0 && " · "}
            {avgWpm > 0 && `rata-rata ${avgWpm} kata/menit`}
          </p>
        )}
      </div>

      {/* 1. Subseksi: Sedang Dibaca */}
      <section aria-labelledby="reading-heading" className="space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen className="size-4 text-[var(--color-accent)]" />
          <h2 id="reading-heading" className="font-serif text-lg font-bold">
            Sedang Dibaca
          </h2>
        </div>

        {currentlyReading.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
            Buku yang mulai kamu baca akan muncul di sini.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {currentlyReading.map(
              ({
                book,
                bookId,
                progressPercent,
                previewProgressPercent,
                previewBookPercent,
              }) => {
                const expanded = selectedBookId === bookId;
                const historyId = `reading-history-${bookId}`;
                return (
                  <li key={bookId} className="px-3 py-3 sm:px-4">
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={historyId}
                        onClick={() =>
                          setSelectedBookId(expanded ? null : bookId)
                        }
                        className="flex min-h-11 max-w-full items-center gap-3 rounded-md text-left focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <ChevronDown
                          aria-hidden="true"
                          className={
                            expanded
                              ? "size-4 shrink-0"
                              : "size-4 shrink-0 -rotate-90"
                          }
                        />
                        <BookCover
                          book={book}
                          className="w-14 shrink-0"
                          decorative
                        />
                        <span className="min-w-0 space-y-0.5">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="font-serif font-semibold">
                              {book.title}
                            </span>
                            <BookAccessBadge book={book} />
                          </span>
                          <span
                            className="block text-sm text-muted-foreground"
                            aria-hidden="true"
                          >
                            {book.author}
                          </span>
                        </span>
                      </button>
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-sm tabular-nums text-muted-foreground">
                          {previewProgressPercent == null
                            ? `${progressPercent}%`
                            : `Cuplikan ${previewBookPercent ?? previewProgressPercent}%`}
                        </span>
                        <Button asChild variant="outline" className="min-h-11">
                          <Link to="/read/$slug" params={{ slug: book.slug }}>
                            Lanjut Baca
                          </Link>
                        </Button>
                      </div>
                    </div>
                    <div id={historyId} hidden={!expanded}>
                      {expanded && (
                        <BookSessionHistory
                          bookId={bookId}
                          onOpenFlexStory={onOpenFlexStory}
                        />
                      )}
                    </div>
                  </li>
                );
              },
            )}
          </ul>
        )}
      </section>

      {/* 2. Subseksi: Tersimpan */}
      <section aria-labelledby="saved-heading" className="space-y-4">
        <div className="flex items-center gap-2">
          <BookMarked className="size-4 text-muted-foreground" />
          <h2 id="saved-heading" className="font-serif text-lg font-bold">
            Tersimpan
          </h2>
        </div>

        {wantToRead.length === 0 ? (
          /* Empty state */
          <div className="py-16 rounded-[12px] border border-dashed border-border/80 flex flex-col items-center justify-center text-center p-6 space-y-2 text-muted-foreground">
            <div className="size-12 rounded-full bg-muted/40 flex items-center justify-center mb-1">
              <Inbox className="size-6 opacity-60" />
            </div>
            <p className="font-sans text-xs font-semibold text-foreground/80">
              Belum ada buku yang tersimpan
            </p>
            <p className="font-sans text-xs max-w-sm leading-relaxed opacity-70">
              Simpan buku ke daftar bacaan untuk melihatnya di sini.
            </p>
            <div className="pt-2">
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="font-mono text-xs text-[var(--color-accent)]"
              >
                <Link to="/app" search={{ tab: "explore" }}>
                  <Compass className="size-3.5 mr-1.5" />
                  Eksplorasi Buku
                </Link>
              </Button>
            </div>
          </div>
        ) : (
          <ShelfBookLinks shelves={wantToRead} />
        )}
      </section>

      {/* 3. Subseksi: Selesai Dibaca */}
      <section aria-labelledby="completed-heading" className="space-y-4">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="size-4 text-emerald-600" />
          <h2 id="completed-heading" className="font-serif text-lg font-bold">
            Selesai Dibaca
          </h2>
        </div>

        {completed.length === 0 ? (
          /* Empty state */
          <div className="py-16 rounded-[12px] border border-dashed border-border/80 flex flex-col items-center justify-center text-center p-6 space-y-2 text-muted-foreground">
            <div className="size-12 rounded-full bg-muted/40 flex items-center justify-center mb-1">
              <Inbox className="size-6 opacity-60" />
            </div>
            <p className="font-sans text-xs font-semibold text-foreground/80">
              Belum ada buku yang selesai dibaca
            </p>
            <p className="font-sans text-xs max-w-sm leading-relaxed opacity-70">
              Selesaikan pembacaan buku untuk melihatnya di sini.
            </p>
          </div>
        ) : (
          <CompletedShelfBooks
            shelves={completed}
            onSelectBook={setCompletedBookModal}
          />
        )}
      </section>

      {/* 4. Subseksi: Artikel Tersimpan */}
      <section aria-labelledby="saved-articles-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bookmark className="size-4 text-[var(--color-accent-text)]" />
            <h2
              id="saved-articles-heading"
              className="font-serif text-lg font-bold"
            >
              Artikel Tersimpan
            </h2>
          </div>
          {savedArticles.length > 0 && (
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              {savedArticles.length} artikel
            </span>
          )}
        </div>

        {bookmarksQuery.isLoading ? (
          <div className="space-y-3">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-32 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] animate-pulse motion-reduce:animate-none"
              />
            ))}
          </div>
        ) : bookmarksQuery.isError ? (
          <div
            role="alert"
            className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-center space-y-2.5"
          >
            <p className="text-sm font-medium text-foreground">
              Gagal memuat daftar artikel tersimpan.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void bookmarksQuery.refetch()}
              className="min-h-10"
            >
              Coba Lagi
            </Button>
          </div>
        ) : savedArticles.length === 0 ? (
          <div className="py-14 rounded-[12px] border border-dashed border-border/80 flex flex-col items-center justify-center text-center p-6 space-y-2 text-muted-foreground">
            <div className="size-12 rounded-full bg-muted/40 flex items-center justify-center mb-1">
              <Bookmark className="size-5 opacity-60" />
            </div>
            <p className="font-sans text-xs font-semibold text-foreground/80">
              Belum ada artikel yang disimpan
            </p>
            <p className="font-sans text-xs max-w-sm leading-relaxed opacity-70">
              Ketuk ikon simpan pada kartu atau halaman artikel agar mudah
              dibaca kembali kapan saja.
            </p>
            <div className="pt-2">
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="font-mono text-xs text-[var(--color-accent-text)]"
              >
                <Link to="/app" search={{ tab: "explore" }}>
                  <Compass className="size-3.5 mr-1.5" />
                  Jelajahi Artikel
                </Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {savedArticles.map((article) => (
              <ArticleFeedCard
                key={article.id}
                post={article}
                likedByMe={article.likedByMe}
                isSignedIn
              />
            ))}
          </div>
        )}
      </section>

      {/* Completed Book & Re-read Modal */}
      <CompletedBookDialog
        book={completedBookModal}
        isOpen={Boolean(completedBookModal)}
        onClose={() => setCompletedBookModal(null)}
        onOpenFlexStory={onOpenFlexStory}
      />
    </div>
  );
}

function CompletedShelfBooks({
  shelves,
  onSelectBook,
}: {
  shelves: ShelfItemDto[];
  onSelectBook: (book: BookSummaryDto) => void;
}) {
  return (
    <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
      {shelves.map(({ id, book }) => (
        <li key={id}>
          <BookCard
            book={book}
            variant="shelf"
            showCompletedBadge
            onClick={() => onSelectBook(book)}
          />
        </li>
      ))}
    </ul>
  );
}

function ShelfBookLinks({ shelves }: { shelves: ShelfItemDto[] }) {
  return (
    <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
      {shelves.map(({ id, book }) => (
        <li key={id}>
          <BookCard book={book} variant="shelf" showPrice />
        </li>
      ))}
    </ul>
  );
}

const sessionDateFormat = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

function BookSessionHistory({
  bookId,
  onOpenFlexStory,
}: {
  bookId: string;
  onOpenFlexStory: DashboardLibraryProps["onOpenFlexStory"];
}) {
  const sessions = useBookSessions(bookId);

  return (
    <div className="mt-3 border-t border-border pt-3 pl-3 sm:pl-7">
      <h3 className="text-sm font-semibold">Riwayat sesi</h3>
      {sessions.isPending ? (
        <div className="mt-2">
          <ListRowsSkeleton rows={2} label="Memuat riwayat baca…" />
        </div>
      ) : sessions.isError ? (
        <div className="mt-2 space-y-2">
          <p role="alert" className="text-sm text-muted-foreground">
            Riwayat baca gagal dimuat.
          </p>
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => void sessions.refetch()}
          >
            Coba lagi
          </Button>
        </div>
      ) : sessions.data.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Belum ada sesi baca untuk buku ini.
        </p>
      ) : (
        <ul className="mt-1 divide-y divide-border">
          {sessions.data.map((session) => (
            <li
              key={session.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <div className="space-y-1 text-sm">
                <time dateTime={session.createdAt}>
                  {sessionDateFormat.format(new Date(session.createdAt))} WIB
                </time>
                <p className="text-muted-foreground">
                  {session.pagesRead} halaman ·{" "}
                  {Math.max(1, Math.round(session.durationSeconds / 60))} menit
                  · {session.avgWpm} kata/menit
                </p>
              </div>
              <Button
                variant="ghost"
                className="min-h-11"
                onClick={() => onOpenFlexStory(session, session.bookTitle)}
              >
                Bagikan sesi
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
