import { useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowRight } from "lucide-react";
import { LaunchAnzaBookButton } from "@/components/launch-anzabook-button";
import { Button } from "@/components/ui/button";
import { LANDING_FAQS } from "@/features/landing/data/landing-content";

gsap.registerPlugin(ScrollTrigger);

export function LandingFaqAndCta() {
  const faqRef = useRef<HTMLElement>(null);
  const ctaRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const mm = gsap.matchMedia();
    mm.add(
      "(min-width: 1024px) and (prefers-reduced-motion: no-preference)",
      () => {
        if (faqRef.current) {
          gsap.fromTo(
            faqRef.current.firstElementChild,
            { y: 24, opacity: 0.72 },
            {
              y: 0,
              opacity: 1,
              duration: 0.65,
              ease: "power3.out",
              scrollTrigger: {
                trigger: faqRef.current,
                start: "top 86%",
                once: true,
              },
            },
          );
        }
        if (ctaRef.current) {
          gsap.fromTo(
            ctaRef.current.firstElementChild,
            { y: 28, opacity: 0.72 },
            {
              y: 0,
              opacity: 1,
              duration: 0.7,
              ease: "power3.out",
              scrollTrigger: {
                trigger: ctaRef.current,
                start: "top 86%",
                once: true,
              },
            },
          );
        }
      },
    );
    return () => mm.revert();
  }, []);

  return (
    <>
      <section
        id="faq"
        ref={faqRef}
        className="scroll-mt-20 border-b border-[var(--color-rule)] bg-[var(--color-paper)] py-16 sm:py-20 lg:py-24"
      >
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <h2
            className="font-serif font-semibold tracking-[-0.02em] leading-[1.15] text-foreground text-center"
            style={{ fontSize: "clamp(1.75rem, 3vw, 2.5rem)" }}
          >
            Frequently asked questions
          </h2>

          <div className="mt-10 divide-y divide-[var(--color-rule)] border-y border-[var(--color-rule)]">
            {LANDING_FAQS.map((item) => (
              <details
                key={item.id}
                className="editorial-disclosure group py-5"
              >
                <summary className="min-h-11 font-serif text-base font-semibold leading-snug text-foreground sm:text-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-focus)] rounded-xs">
                  {item.question}
                </summary>
                <p className="mt-3 pl-5 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section
        ref={ctaRef}
        data-theme="night"
        className="bg-[var(--surface-obsidian)] py-16 text-[var(--surface-obsidian-ink)] sm:py-20"
      >
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
          <h2
            className="font-serif font-semibold tracking-[-0.025em] leading-[1.1] text-balance text-[var(--surface-obsidian-ink)]"
            style={{ fontSize: "clamp(1.9rem, 3.6vw, 3.1rem)" }}
          >
            Start reading or publish your first work.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-[var(--surface-obsidian-muted)] sm:text-base">
            Open AnzaBook straight from your browser or install it to your home
            screen as a lightweight web app.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <LaunchAnzaBookButton
              surface="light"
              className="w-full justify-center sm:w-auto"
            />
            <Button
              asChild
              variant="outline"
              size="lg"
              className="min-h-[60px] w-full rounded-full border-[var(--surface-obsidian-rule)] bg-transparent px-7 text-[var(--surface-obsidian-ink)] hover:bg-white/10 hover:text-[var(--surface-obsidian-ink)] sm:w-auto"
            >
              <Link to="/sign-up">
                <span>Create Free Account</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}
