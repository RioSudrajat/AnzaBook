import { Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import { ArrowRight, BookOpen } from "lucide-react";
import type { BookSummaryDto } from "@starter/shared/types";
import { useSmoothScroll } from "@/components/motion/lenis-gsap-provider";
import { Button } from "@/components/ui/button";
import { BookCover } from "@/features/books/components/book-cover";
import { HeroEcosystemStage } from "@/features/landing/components/hero-ecosystem-stage";
import { scrollToLandingSection } from "@/features/landing/utils/scroll-to-section";

type LandingHeroProps = {
  books: BookSummaryDto[];
};

export function LandingHero({ books }: LandingHeroProps) {
  const { getLenis } = useSmoothScroll();
  const featuredBook = books[0];
  const shelfBooks = books.slice(0, 5);

  return (
    <section
      id="hero"
      className="relative overflow-x-clip border-b border-[var(--color-rule)] bg-[var(--color-paper)]"
    >
      <div className="mx-auto max-w-7xl px-4 pt-10 pb-10 sm:px-6 sm:pt-14 sm:pb-12 lg:px-8 lg:pt-16 lg:pb-0">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-8">
          <motion.div
            initial={{ opacity: 1, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="text-center lg:col-span-7 lg:text-left lg:pb-12"
          >
            <h1
              className="font-serif font-semibold tracking-[-0.028em] leading-[1.07] text-balance text-foreground"
              style={{ fontSize: "clamp(2.2rem, 4.6vw, 4.2rem)" }}
            >
              Tempat Cerita, Esai, dan Buku Digital Bertemu.
            </h1>

            <p className="mx-auto mt-5 max-w-[54ch] text-base leading-relaxed text-muted-foreground text-balance sm:text-lg lg:mx-0">
              Tulis catatan harian, terbitkan artikel panjang, dan baca buku
              digital resmi dari penulis Indonesia dalam satu ekosistem
              literasi.
            </p>

            <div className="mt-7 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center lg:justify-start">
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link to="/app">
                  <BookOpen className="size-4" aria-hidden="true" />
                  <span>Buka Aplikasi</span>
                </Link>
              </Button>

              <Button
                asChild
                variant="outline"
                size="lg"
                className="w-full sm:w-auto"
              >
                <a
                  href="#katalog"
                  onClick={(event) => {
                    event.preventDefault();
                    scrollToLandingSection("katalog", getLenis());
                  }}
                >
                  <span>Jelajahi Katalog</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
              </Button>
            </div>

            <p className="mt-6 font-mono text-xs tracking-wide text-muted-foreground">
              Cerita Singkat &middot; Artikel &amp; Stabilo &middot; Buku
              Digital Resmi
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 1, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: 0.52,
              delay: 0.06,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="lg:col-span-5 lg:pb-8"
          >
            <HeroEcosystemStage book={featuredBook} />
          </motion.div>
        </div>

        {/* Peeking shelf of real catalog covers at hero floor (tablet & desktop) */}
        {shelfBooks.length > 0 && (
          <div className="mt-10 hidden items-end justify-center gap-5 overflow-hidden pt-4 sm:flex md:gap-7 lg:mt-6 lg:justify-between lg:px-4">
            {shelfBooks.map((book, index) => (
              <Link
                key={book.id}
                to="/books/$slug"
                params={{ slug: book.slug }}
                aria-label={`Lihat buku ${book.title}`}
                className={`group block shrink-0 transition-transform duration-200 hover:-translate-y-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-focus)] rounded-[4px] ${
                  index === 4 ? "hidden lg:block" : ""
                }`}
              >
                <BookCover
                  book={book}
                  decorative
                  imageLoading="eager"
                  className="w-[116px] md:w-[132px] lg:w-[144px] translate-y-6 shadow-[0_14px_26px_-10px_rgba(19,17,15,0.35)] transition-transform duration-200 group-hover:translate-y-3"
                />
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
