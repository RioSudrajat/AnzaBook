import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowRight, BookOpen, Clock, Search, Star } from "lucide-react";
import type { BookSummaryDto } from "@starter/shared/types";
import { Button } from "@/components/ui/button";
import { BookAccessBadge } from "@/features/books/components/book-access-badge";
import { BookCard } from "@/features/books/components/book-card";
import { BookCover } from "@/features/books/components/book-cover";
import { cn } from "@/lib/utils";

gsap.registerPlugin(ScrollTrigger);

type LandingCatalogSectionProps = {
  books: BookSummaryDto[];
  bulletin: BookSummaryDto | null;
};

const INITIAL_VISIBLE = 12;

export function LandingCatalogSection({
  books,
  bulletin,
}: LandingCatalogSectionProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    const mm = gsap.matchMedia();
    mm.add(
      "(min-width: 1024px) and (prefers-reduced-motion: no-preference)",
      () => {
        const targets = section.querySelectorAll("[data-reveal-block]");
        targets.forEach((el) => {
          gsap.fromTo(
            el,
            { y: 24, opacity: 0.72 },
            {
              y: 0,
              opacity: 1,
              duration: 0.65,
              ease: "power3.out",
              scrollTrigger: {
                trigger: el,
                start: "top 88%",
                once: true,
              },
            },
          );
        });
      },
    );

    return () => mm.revert();
  }, []);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const book of books) {
      for (const genre of book.genres) {
        const cleaned = genre.trim();
        if (!cleaned) continue;
        counts.set(cleaned, (counts.get(cleaned) ?? 0) + 1);
      }
    }
    const topGenres = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 7)
      .map(([name]) => name);
    return ["All", ...topGenres];
  }, [books]);

  const filteredBooks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return books.filter((book) => {
      const matchesSearch =
        query.length === 0 ||
        book.title.toLowerCase().includes(query) ||
        book.author.toLowerCase().includes(query) ||
        book.synopsis.toLowerCase().includes(query);

      const matchesCategory =
        selectedCategory === "All" ||
        book.genres.some(
          (genre) => genre.toLowerCase() === selectedCategory.toLowerCase(),
        );

      return matchesSearch && matchesCategory;
    });
  }, [books, searchQuery, selectedCategory]);

  const displayedBooks = filteredBooks.slice(0, visibleCount);
  const remainingCount = Math.max(
    0,
    filteredBooks.length - displayedBooks.length,
  );

  return (
    <section
      id="katalog"
      ref={sectionRef}
      className="scroll-mt-20 border-b border-[var(--color-rule)] bg-[var(--color-paper)] py-16 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {bulletin && (
          <div
            data-reveal-block
            className="mb-12 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 sm:p-7"
          >
            <div className="grid grid-cols-1 items-center gap-6 sm:grid-cols-12">
              <div className="sm:col-span-3 md:col-span-2 flex justify-center sm:justify-start">
                <BookCover
                  book={bulletin}
                  decorative
                  className="w-[120px] sm:w-[132px] shadow-[0_14px_28px_-12px_rgba(19,17,15,0.34)]"
                />
              </div>

              <div className="sm:col-span-9 md:col-span-10 space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-muted-foreground">
                  <span className="font-semibold text-[var(--color-accent-text)]">
                    Featured This Week
                  </span>
                  <BookAccessBadge book={bulletin} />
                  <span className="inline-flex items-center gap-1 ml-auto tabular-nums">
                    <Clock className="size-3.5" aria-hidden="true" />
                    {bulletin.readingMinutes} min read
                  </span>
                </div>

                <h3 className="font-serif text-xl sm:text-2xl font-semibold tracking-tight text-foreground">
                  {bulletin.title}
                </h3>

                <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground line-clamp-2">
                  {bulletin.bulletinExcerpt || bulletin.synopsis}
                </p>

                <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-muted-foreground">
                    <span>{bulletin.author}</span>
                    {bulletin.ratingCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                        <Star
                          className="size-3.5 fill-current"
                          aria-hidden="true"
                        />
                        <span className="font-semibold text-foreground tabular-nums">
                          {bulletin.ratingAvg.toFixed(1)}
                        </span>
                        <span className="text-muted-foreground">
                          ({bulletin.ratingCount})
                        </span>
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="w-full sm:w-auto min-h-11 sm:min-h-9"
                    >
                      <Link
                        to="/read/$slug"
                        params={{ slug: bulletin.slug }}
                        search={{ chapter: 1 }}
                      >
                        <BookOpen className="size-3.5" aria-hidden="true" />
                        <span>Read Chapter 1</span>
                      </Link>
                    </Button>
                    <Button
                      asChild
                      size="sm"
                      className="w-full sm:w-auto min-h-11 sm:min-h-9"
                    >
                      <Link to="/books/$slug" params={{ slug: bulletin.slug }}>
                        <span>View Book Details</span>
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        <div
          data-reveal-block
          className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between"
        >
          <div className="max-w-xl">
            <h2
              className="font-serif font-semibold tracking-[-0.02em] leading-[1.14] text-foreground"
              style={{ fontSize: "clamp(1.75rem, 3vw, 2.75rem)" }}
            >
              Official digital books, published without borders.
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Read free chapter previews, purchase single titles, or unlock full
              access with Nakama membership.
            </p>
          </div>

          <div className="relative w-full md:w-72">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              id="catalog-search-input"
              name="catalogSearch"
              type="search"
              aria-label="Search titles, authors, or topics"
              placeholder="Search titles, authors, topics..."
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setVisibleCount(INITIAL_VISIBLE);
              }}
              className="min-h-11 w-full rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] py-2 pl-9 pr-3 text-sm font-sans text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
            />
          </div>
        </div>

        <div
          className="mt-6 flex items-center gap-2 overflow-x-auto pb-2"
          role="tablist"
          aria-label="Filter book categories"
        >
          {categories.map((cat) => {
            const isSelected = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => {
                  setSelectedCategory(cat);
                  setVisibleCount(INITIAL_VISIBLE);
                }}
                className={cn(
                  "min-h-11 sm:min-h-9 shrink-0 cursor-pointer rounded-md border px-3.5 text-xs font-mono whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]",
                  isSelected
                    ? "border-foreground bg-foreground font-semibold text-background"
                    : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-foreground/80 hover:bg-muted",
                )}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {displayedBooks.length === 0 ? (
          <div className="mt-8 rounded-xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper-2)] py-14 text-center px-4">
            <p className="font-serif text-lg font-medium text-foreground">
              No books match your search yet.
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Try another keyword or switch category filters to browse the
              catalog.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={() => {
                setSearchQuery("");
                setSelectedCategory("All");
                setVisibleCount(INITIAL_VISIBLE);
              }}
            >
              Reset Filters
            </Button>
          </div>
        ) : (
          <div className="mt-8 space-y-10">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4">
              {displayedBooks.map((book) => (
                <BookCard key={book.id} book={book} mobileLayout="row" />
              ))}
            </div>

            <div className="flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
              {remainingCount > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => setVisibleCount((prev) => prev + 12)}
                  className="w-full sm:w-auto"
                >
                  Load More ({remainingCount} more)
                </Button>
              )}

              <Button
                asChild
                variant={remainingCount > 0 ? "ghost" : "outline"}
                size="lg"
                className="w-full sm:w-auto"
              >
                <Link to="/app" search={{ tab: "explore" }}>
                  <span>Explore All in App</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
