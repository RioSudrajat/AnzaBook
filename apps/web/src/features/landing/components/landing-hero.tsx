import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { motion } from "motion/react";
import type { BookSummaryDto } from "@starter/shared/types";
import { LaunchAnzaBookButton } from "@/components/launch-anzabook-button";
import { HeroMixedShelf } from "@/features/landing/components/hero-mixed-shelf";

gsap.registerPlugin(ScrollTrigger);

type LandingHeroProps = {
  books: BookSummaryDto[];
};

export function LandingHero({ books }: LandingHeroProps) {
  const heroRef = useRef<HTMLElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const shelfRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const hero = heroRef.current;
    const copy = copyRef.current;
    const shelf = shelfRef.current;
    if (!hero || !copy || !shelf) return;

    const mm = gsap.matchMedia();
    mm.add(
      "(min-width: 1024px) and (prefers-reduced-motion: no-preference)",
      () => {
        gsap.to(copy, {
          y: -44,
          opacity: 0.45,
          ease: "none",
          scrollTrigger: {
            trigger: hero,
            start: "top top",
            end: "bottom top",
            scrub: 0.5,
          },
        });

        gsap.fromTo(
          shelf,
          { y: 24 },
          {
            y: -26,
            ease: "none",
            scrollTrigger: {
              trigger: hero,
              start: "top top",
              end: "bottom top",
              scrub: 0.5,
            },
          },
        );
      },
    );

    return () => mm.revert();
  }, []);

  return (
    <section
      id="hero"
      ref={heroRef}
      className="relative flex min-h-[calc(100svh-4rem)] flex-col justify-center gap-6 overflow-x-clip border-b border-[var(--color-rule)] bg-[var(--color-paper)] py-8 sm:gap-9 sm:py-12 lg:gap-11 lg:py-12"
    >
      <div
        ref={copyRef}
        className="mx-auto w-full max-w-4xl px-4 text-center sm:px-6 lg:px-8"
      >
        <motion.div
          initial={{ opacity: 1, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
        >
          <h1
            className="font-serif font-semibold tracking-[-0.03em] leading-[1.06] text-balance text-foreground"
            style={{ fontSize: "clamp(2.45rem, 5.4vw, 4.75rem)" }}
          >
            Turn Ideas Into Public Goods.
          </h1>

          <p className="mx-auto mt-4 max-w-[54ch] text-base leading-relaxed text-muted-foreground text-balance sm:mt-5 sm:text-lg lg:text-xl">
            Write short stories, publish long-form essays, and read official
            digital books in one connected literacy ecosystem.
          </p>

          <div className="mt-6 flex justify-center sm:mt-7">
            <LaunchAnzaBookButton />
          </div>
        </motion.div>
      </div>

      <div ref={shelfRef} className="w-full">
        <HeroMixedShelf books={books} />
      </div>
    </section>
  );
}
