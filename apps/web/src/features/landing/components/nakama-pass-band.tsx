import { useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowRight } from "lucide-react";
import type { MembershipPlanDto } from "@starter/shared/validators/membership";
import { AnzaLogoMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { NakamaPassCard } from "@/features/membership/components/nakama-pass-card";

gsap.registerPlugin(ScrollTrigger);

type NakamaPassBandProps = {
  plans: MembershipPlanDto[];
};

export function NakamaPassBand({ plans }: NakamaPassBandProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const emblemRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    const mm = gsap.matchMedia();
    mm.add(
      "(min-width: 1024px) and (prefers-reduced-motion: no-preference)",
      () => {
        if (emblemRef.current) {
          gsap.fromTo(
            emblemRef.current,
            { y: 28, rotate: -14 },
            {
              y: -28,
              rotate: -6,
              ease: "none",
              scrollTrigger: {
                trigger: section,
                start: "top bottom",
                end: "bottom top",
                scrub: 0.6,
              },
            },
          );
        }

        const header = section.querySelector("[data-nakama-header]");
        if (header) {
          gsap.fromTo(
            header,
            { y: 22, opacity: 0.35 },
            {
              y: 0,
              opacity: 1,
              duration: 0.65,
              ease: "power3.out",
              scrollTrigger: {
                trigger: header,
                start: "top 86%",
                once: true,
              },
            },
          );
        }

        const cards = section.querySelectorAll("[data-nakama-card]");
        if (cards.length > 0) {
          gsap.fromTo(
            cards,
            { y: 28, opacity: 0.35 },
            {
              y: 0,
              opacity: 1,
              duration: 0.68,
              stagger: 0.1,
              ease: "power3.out",
              scrollTrigger: {
                trigger: cards[0],
                start: "top 88%",
                once: true,
              },
            },
          );
        }
      },
    );

    return () => mm.revert();
  }, [plans.length]);

  return (
    <section
      id="keanggotaan"
      ref={sectionRef}
      data-theme="night"
      className="scroll-mt-16 relative flex min-h-[calc(100svh-4rem)] flex-col justify-center overflow-hidden border-b border-[var(--surface-obsidian-rule)] bg-[var(--surface-obsidian)] py-16 text-[var(--surface-obsidian-ink)] sm:py-20 lg:py-16"
    >
      {/* Subtle oversized tilted hardcover relief anchored to left edge */}
      <div
        ref={emblemRef}
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 top-1/2 hidden h-[440px] w-[300px] -translate-y-1/2 items-center justify-center rounded-r-3xl border border-white/10 bg-[#1B1815] shadow-[0_32px_70px_-24px_rgba(0,0,0,0.85)] lg:flex"
      >
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-8 bg-linear-to-r from-black/70 via-white/10 to-transparent"
        />
        <AnzaLogoMark className="size-24 text-[#F6F2E9]/30" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <div
          data-nakama-header
          className="flex flex-col gap-4 lg:ml-16 lg:flex-row lg:items-end lg:justify-between"
        >
          <div className="max-w-2xl">
            <h2
              className="font-serif font-semibold tracking-[-0.02em] leading-[1.12] text-[var(--surface-obsidian-ink)]"
              style={{ fontSize: "clamp(1.85rem, 3.2vw, 2.85rem)" }}
            >
              Read Premium with Nakama
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--surface-obsidian-muted)] sm:text-base">
              Back independent authors directly and unlock every premium book
              and essay during your pass. Choose a duration for yourself or gift
              a pass to a fellow reader.
            </p>
          </div>

          <Link
            to="/membership"
            search={{}}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 self-start rounded-md font-mono text-xs font-medium text-[var(--surface-obsidian-ink)] underline decoration-white/30 underline-offset-4 transition-colors hover:decoration-[var(--color-accent)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-focus)] lg:self-end"
          >
            <span>View Nakama plans</span>
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>

        {plans.length > 0 ? (
          <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-3 lg:ml-16 lg:gap-6">
            {plans.map((item) => (
              <NakamaPassCard key={item.id} plan={item} lang="en" landingMode />
            ))}
          </div>
        ) : (
          <div className="mt-8 lg:ml-16">
            <Button asChild size="lg" className="rounded-full">
              <Link to="/membership" search={{}}>
                <span>View Nakama plans</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        )}

        <p className="mt-8 text-xs leading-relaxed text-[var(--surface-obsidian-muted)] sm:text-sm lg:ml-16">
          One-time payment via QRIS with manual renewal. Every pass grants full
          access to Nakama books and essays while active.
        </p>
      </div>
    </section>
  );
}
