import { Link } from "@tanstack/react-router";
import type { CategoryShelfDto } from "@starter/shared/types";
import { BookCover } from "@/features/books/components/book-cover";

export function CategoryShelfCard({ shelf }: { shelf: CategoryShelfDto }) {
  const books = shelf.previewBooks.slice(0, 3);

  return (
    <Link
      to="/app"
      search={{ tab: "explore", category: shelf.name, scope: "top" }}
      aria-label={`Buka rak kategori ${shelf.name}, ${shelf.bookCount} buku`}
      className="group flex flex-col w-full min-h-11 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] overflow-hidden text-left transition-colors hover:border-foreground/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {/* Fanned Book Covers Preview Stage */}
      <div className="relative flex items-end justify-center pt-5 px-4 h-[132px] bg-[var(--color-paper)] overflow-hidden">
        {books.length === 1 && books[0] ? (
          <div className="w-[74px] translate-y-2 transition-transform duration-200 group-hover:-translate-y-0.5 motion-reduce:transform-none">
            <BookCover
              book={books[0]}
              decorative
              className="w-full shadow-md"
            />
          </div>
        ) : books.length === 2 && books[0] && books[1] ? (
          <div className="flex items-end justify-center">
            <div className="w-[68px] -rotate-4 -mr-3 translate-y-2.5 transition-transform duration-200 group-hover:-translate-y-0.5 motion-reduce:transform-none">
              <BookCover
                book={books[0]}
                decorative
                className="w-full shadow-md"
              />
            </div>
            <div className="w-[68px] rotate-4 -ml-3 translate-y-2.5 transition-transform duration-200 group-hover:-translate-y-0.5 motion-reduce:transform-none">
              <BookCover
                book={books[1]}
                decorative
                className="w-full shadow-md"
              />
            </div>
          </div>
        ) : books.length >= 3 && books[0] && books[1] && books[2] ? (
          <div className="flex items-end justify-center">
            <div className="w-[62px] -rotate-6 -mr-4 translate-y-3.5 z-0 transition-transform duration-200 group-hover:-translate-y-0.5 motion-reduce:transform-none">
              <BookCover
                book={books[1]}
                decorative
                className="w-full shadow-sm"
              />
            </div>
            <div className="w-[72px] translate-y-2 z-10 transition-transform duration-200 group-hover:-translate-y-1 motion-reduce:transform-none">
              <BookCover
                book={books[0]}
                decorative
                className="w-full shadow-lg"
              />
            </div>
            <div className="w-[62px] rotate-6 -ml-4 translate-y-3.5 z-0 transition-transform duration-200 group-hover:-translate-y-0.5 motion-reduce:transform-none">
              <BookCover
                book={books[2]}
                decorative
                className="w-full shadow-sm"
              />
            </div>
          </div>
        ) : null}
      </div>

      {/* Tactile Furrow Index Pocket Lip */}
      <div className="relative z-20 border-t border-[var(--color-rule)] bg-[var(--color-paper-3)] px-3.5 py-3 text-center">
        <p className="font-serif text-sm font-bold text-foreground truncate group-hover:text-[var(--color-accent-text)] transition-colors">
          {shelf.name}
        </p>
        <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
          {shelf.bookCount} buku
        </p>
      </div>
    </Link>
  );
}
