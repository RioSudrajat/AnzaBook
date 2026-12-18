import { memo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Star, Users } from "lucide-react";
import type { BookSummaryDto } from "@starter/shared/types";
import { formatCompactMetric } from "@/features/books/book-metrics";
import { BookCover } from "@/features/books/components/book-cover";
import { booksListQuery } from "@/features/books/queries";
import { RecommendedPeopleList } from "@/features/creator/components/home-recommendation-rail";

function selectTopBooks(res: { data: BookSummaryDto[] }): BookSummaryDto[] {
  return [...res.data]
    .sort(
      (a, b) =>
        (b.readCount ?? 0) - (a.readCount ?? 0) ||
        (b.ratingAvg ?? 0) - (a.ratingAvg ?? 0) ||
        (b.ratingCount ?? 0) - (a.ratingCount ?? 0),
    )
    .slice(0, 5);
}

export const ExploreLeaderboardCard = memo(function ExploreLeaderboardCard({
  topBooks: providedTopBooks,
  isSignedIn = false,
}: {
  topBooks?: BookSummaryDto[];
  isSignedIn?: boolean;
}) {
  const [mode, setMode] = useState<"books" | "people">("books");

  const { data: fetchedTopBooks, isPending } = useQuery({
    ...booksListQuery(),
    enabled: providedTopBooks === undefined,
    select: selectTopBooks,
  });

  const topBooks = providedTopBooks ?? fetchedTopBooks ?? [];
  const isLoadingBooks =
    providedTopBooks === undefined && isPending && topBooks.length === 0;

  return (
    <section
      aria-label="Rekomendasi untukmu"
      className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-serif text-base font-bold text-foreground">
          Rekomendasi untukmu
        </h2>
        <Link
          to="/app"
          search={{
            tab: "explore",
            scope: mode === "books" ? "books" : "people",
          }}
          className="text-xs font-medium text-muted-foreground hover:text-foreground shrink-0"
        >
          Lihat semua
        </Link>
      </div>

      {/* Segmented Toggle */}
      <div
        role="tablist"
        aria-label="Pilih rekomendasi"
        className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "books"}
          onClick={() => setMode("books")}
          className={`min-h-9 rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer ${
            mode === "books"
              ? "bg-[var(--color-paper-3)] text-foreground font-semibold"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Buku Terpopuler
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "people"}
          onClick={() => setMode("people")}
          className={`min-h-9 rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer ${
            mode === "people"
              ? "bg-[var(--color-paper-3)] text-foreground font-semibold"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Orang
        </button>
      </div>

      {mode === "books" ? (
        isLoadingBooks ? (
          <div className="space-y-3 py-1" aria-label="Memuat buku terpopuler">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="flex items-center gap-2.5">
                <div className="h-3.5 w-4 rounded bg-muted animate-pulse motion-reduce:animate-none shrink-0" />
                <div className="h-12 w-9 rounded bg-muted animate-pulse motion-reduce:animate-none shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3.5 w-36 rounded bg-muted animate-pulse motion-reduce:animate-none" />
                  <div className="h-3 w-24 rounded bg-muted/70 animate-pulse motion-reduce:animate-none" />
                </div>
              </div>
            ))}
          </div>
        ) : topBooks.length === 0 ? (
          <p className="text-xs text-muted-foreground py-2">
            Belum ada data buku terpopuler saat ini.
          </p>
        ) : (
          <ol className="divide-y divide-[var(--color-rule)]">
            {topBooks.slice(0, 5).map((book, idx) => (
              <li key={book.id} className="py-2.5 first:pt-0 last:pb-0">
                <Link
                  to="/books/$slug"
                  params={{ slug: book.slug }}
                  className="group flex items-center gap-2.5 min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="w-4 shrink-0 font-mono text-xs font-bold text-muted-foreground tabular-nums">
                    {idx + 1}
                  </span>
                  <BookCover
                    book={book}
                    decorative
                    className="w-9 shrink-0 shadow-xs"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-serif text-xs font-semibold text-foreground line-clamp-1 group-hover:text-[var(--color-accent-text)] transition-colors">
                      {book.title}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {book.author}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-muted-foreground tabular-nums">
                      <span
                        className="inline-flex items-center gap-1"
                        aria-label={`Dibaca ${(book.readCount ?? 0).toLocaleString("id-ID")} kali`}
                        title={`${(book.readCount ?? 0).toLocaleString("id-ID")} kali dibaca`}
                      >
                        <Users className="size-3 shrink-0" aria-hidden="true" />
                        <span>{formatCompactMetric(book.readCount ?? 0)}</span>
                      </span>
                      {book.ratingAvg > 0 ? (
                        <span
                          className="inline-flex items-center gap-1"
                          aria-label={`Rating ${Math.min(5, Math.max(0, book.ratingAvg)).toFixed(1)} dari 5`}
                        >
                          <span aria-hidden="true">·</span>
                          <Star
                            className="size-3 fill-amber-500 text-amber-500 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            {Math.min(5, Math.max(0, book.ratingAvg)).toFixed(
                              1,
                            )}
                          </span>
                        </span>
                      ) : null}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ol>
        )
      ) : (
        <RecommendedPeopleList
          isSignedIn={isSignedIn}
          redirectTo="/app?tab=explore"
        />
      )}
    </section>
  );
});
