import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ROLE_PATHWAYS,
  WORKFLOW_STEPS,
  type RolePathway,
} from "@/features/landing/data/landing-content";
import { cn } from "@/lib/utils";

gsap.registerPlugin(ScrollTrigger);

const LazyHomeSpotsBanner = lazy(() =>
  import("@/features/spots/components/home-spots-banner").then((mod) => ({
    default: mod.HomeSpotsBanner,
  })),
);

const STEP_ROLE_MAP: Record<string, RolePathway["id"]> = {
  "01": "creator",
  "02": "reader",
  "03": "reader",
  "04": "community",
};

function SpotsMapSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Reading Spots map"
      className="flex h-[175px] w-full flex-col items-center justify-center gap-2 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-3)]/70 px-4 text-center sm:h-[300px]"
    >
      <MapPin className="size-5 text-muted-foreground" aria-hidden="true" />
      <p className="text-xs font-mono text-muted-foreground">
        Preparing Reading Spots map...
      </p>
    </div>
  );
}

export function RoleJourneySection() {
  const sectionRef = useRef<HTMLElement>(null);
  const [activeRoleId, setActiveRoleId] = useState<RolePathway["id"]>("reader");

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    const mm = gsap.matchMedia();
    mm.add(
      "(min-width: 1024px) and (prefers-reduced-motion: no-preference)",
      () => {
        const heading = section.querySelector("[data-journey-heading]");
        if (heading) {
          gsap.fromTo(
            heading,
            { y: 24, opacity: 0.28 },
            {
              y: 0,
              opacity: 1,
              duration: 0.65,
              ease: "power3.out",
              scrollTrigger: {
                trigger: heading,
                start: "top 86%",
                once: true,
              },
            },
          );
        }

        const stepItems = section.querySelectorAll("[data-journey-step]");
        const connectors = section.querySelectorAll("[data-journey-connector]");
        if (stepItems.length > 0) {
          const tl = gsap.timeline({
            scrollTrigger: {
              trigger: section.querySelector("[data-journey-rail]"),
              start: "top 82%",
              once: true,
            },
          });

          tl.fromTo(
            stepItems,
            { y: 18, opacity: 0.25 },
            {
              y: 0,
              opacity: 1,
              duration: 0.52,
              stagger: 0.11,
              ease: "power3.out",
            },
            0,
          );

          if (connectors.length > 0) {
            tl.fromTo(
              connectors,
              { scaleX: 0 },
              {
                scaleX: 1,
                duration: 0.42,
                stagger: 0.12,
                ease: "power2.out",
              },
              0.12,
            );
          }
        }

        const roleExplorer = section.querySelector("[data-role-explorer]");
        if (roleExplorer) {
          gsap.fromTo(
            roleExplorer,
            { y: 26, opacity: 0.35 },
            {
              y: 0,
              opacity: 1,
              duration: 0.68,
              ease: "power3.out",
              scrollTrigger: {
                trigger: roleExplorer,
                start: "top 88%",
                once: true,
              },
            },
          );
        }
      },
    );

    return () => mm.revert();
  }, []);

  const activeRole =
    ROLE_PATHWAYS.find((role) => role.id === activeRoleId) ?? ROLE_PATHWAYS[0];

  const renderRoleCta = (role: RolePathway) => {
    if (role.ctaKind === "partner") {
      return (
        <Button asChild size="default" className="w-full sm:w-auto">
          <Link to="/partner-program">
            <span>{role.ctaLabel}</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </Button>
      );
    }
    if (role.ctaKind === "events") {
      return (
        <Button asChild size="default" className="w-full sm:w-auto">
          <Link to="/app" search={{ tab: "events" }}>
            <span>{role.ctaLabel}</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </Button>
      );
    }
    return (
      <Button asChild size="default" className="w-full sm:w-auto">
        <Link to="/app">
          <span>{role.ctaLabel}</span>
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </Button>
    );
  };

  return (
    <section
      id="peran"
      ref={sectionRef}
      className="scroll-mt-20 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] py-16 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-12 lg:space-y-14">
        <div data-journey-heading className="max-w-2xl">
          <h2
            className="font-serif font-semibold tracking-[-0.02em] leading-[1.12] text-foreground"
            style={{ fontSize: "clamp(1.8rem, 3.1vw, 2.8rem)" }}
          >
            Built for readers, authors, and communities.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Follow how one idea moves from a first note into a living reading
            circle. Select any step or role to explore its workspace.
          </p>
        </div>

        {/* Connected 4-step editorial journey rail with segment-by-segment scroll connectors */}
        <div
          data-journey-rail
          className="relative border-y border-[var(--color-rule)] py-7"
        >
          <ol className="relative z-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
            {WORKFLOW_STEPS.map((item, idx) => {
              const linkedRole = STEP_ROLE_MAP[item.step] ?? "reader";
              const isLinked = activeRoleId === linkedRole;

              return (
                <li key={item.step} data-journey-step className="relative">
                  {idx < WORKFLOW_STEPS.length - 1 && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-11 -right-4 top-[30px] hidden h-px bg-[var(--color-rule)] lg:block"
                    >
                      <span
                        data-journey-connector
                        className="block h-full w-full origin-left bg-[var(--color-accent)]"
                      />
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => setActiveRoleId(linkedRole)}
                    className={cn(
                      "group relative z-10 flex h-full w-full cursor-pointer flex-col items-start rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]",
                      isLinked
                        ? "border-[var(--color-rule)] bg-[var(--color-paper)]"
                        : "border-transparent hover:bg-[var(--color-paper)]/65",
                    )}
                  >
                    <span
                      className={cn(
                        "inline-flex h-8 min-w-8 items-center justify-center rounded-full border font-mono text-xs font-semibold tabular-nums transition-colors duration-200",
                        isLinked
                          ? "border-[var(--color-accent)] bg-[var(--color-accent)] text-[#13110F]"
                          : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-accent-text)] group-hover:border-[var(--color-accent)]",
                      )}
                    >
                      {item.step}
                    </span>
                    <h3 className="mt-4 font-serif text-base font-semibold text-foreground">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                      {item.description}
                    </p>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        {/* Animated Role Explorer */}
        <div data-role-explorer>
          <div
            role="tablist"
            aria-label="Choose your role on AnzaBook"
            className="inline-flex w-full gap-1.5 overflow-x-auto rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] p-1.5 sm:w-auto"
          >
            {ROLE_PATHWAYS.map((role) => {
              const isSelected = role.id === activeRoleId;
              return (
                <button
                  key={role.id}
                  type="button"
                  role="tab"
                  id={`role-tab-${role.id}`}
                  aria-selected={isSelected}
                  aria-controls={`role-panel-${role.id}`}
                  onClick={() => setActiveRoleId(role.id)}
                  className={cn(
                    "relative min-h-11 shrink-0 cursor-pointer rounded-md px-4 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]",
                    isSelected
                      ? "text-background"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="role-active-pill"
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 34,
                      }}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-md bg-foreground"
                    />
                  )}
                  <span className="relative z-10">{role.label}</span>
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeRole.id}
              role="tabpanel"
              id={`role-panel-${activeRole.id}`}
              aria-labelledby={`role-tab-${activeRole.id}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="mt-7 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center"
            >
              <div className="space-y-4 lg:col-span-5">
                <h3 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[1.7rem]">
                  {activeRole.title}
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                  {activeRole.description}
                </p>
                <ul className="space-y-2.5 text-sm text-foreground/90">
                  {activeRole.points.map((point) => (
                    <li key={point} className="flex items-start gap-2.5">
                      <Check
                        className="mt-0.5 size-4 shrink-0 text-[var(--color-accent-text)]"
                        aria-hidden="true"
                      />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
                <div className="pt-2">{renderRoleCta(activeRole)}</div>
              </div>

              <div className="lg:col-span-7">
                <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-5 shadow-[0_14px_32px_-24px_rgba(19,17,15,0.28)] sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-rule)] pb-3.5">
                    <div className="flex items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className="size-2 rounded-full bg-[var(--color-accent)]"
                      />
                      <h4 className="font-serif text-base font-semibold text-foreground">
                        {activeRole.previewHeading}
                      </h4>
                    </div>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {activeRole.previewMeta}
                    </span>
                  </div>

                  <div className="divide-y divide-[var(--color-rule)]">
                    {activeRole.previewItems.map((item, idx) => (
                      <motion.div
                        key={item.title}
                        initial={{ opacity: 0, x: 8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{
                          duration: 0.24,
                          delay: idx * 0.055,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        className="flex flex-wrap items-center justify-between gap-3 py-4 transition-colors hover:bg-[var(--color-paper-2)]/60 sm:px-2 sm:-mx-2 sm:rounded-lg"
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <span className="mt-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                            0{idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground">
                              {item.title}
                            </p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {item.meta}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-md border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 py-1 font-mono text-[11px] text-foreground/85">
                          {item.status}
                        </span>
                      </motion.div>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}

export function ReadingSpotsSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const [shouldLoadMap, setShouldLoadMap] = useState(false);
  const mapSentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    const mm = gsap.matchMedia();
    mm.add(
      "(min-width: 1024px) and (prefers-reduced-motion: no-preference)",
      () => {
        const block = section.querySelector("[data-spots-reveal]");
        if (block) {
          gsap.fromTo(
            block,
            { y: 22, opacity: 0.35 },
            {
              y: 0,
              opacity: 1,
              duration: 0.65,
              ease: "power3.out",
              scrollTrigger: {
                trigger: block,
                start: "top 88%",
                once: true,
              },
            },
          );
        }
      },
    );

    return () => mm.revert();
  }, []);

  useEffect(() => {
    if (shouldLoadMap) return;
    if (typeof IntersectionObserver === "undefined") {
      const id = window.requestAnimationFrame(() => setShouldLoadMap(true));
      return () => window.cancelAnimationFrame(id);
    }

    const node = mapSentinelRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldLoadMap(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px 0px" },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [shouldLoadMap]);

  return (
    <section
      id="sudut-baca"
      ref={sectionRef}
      className="scroll-mt-20 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] py-16 sm:py-20 lg:py-24"
    >
      <div
        data-spots-reveal
        className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <h2
              className="font-serif font-semibold tracking-[-0.02em] leading-[1.15] text-foreground"
              style={{ fontSize: "clamp(1.6rem, 2.7vw, 2.35rem)" }}
            >
              Discover Reading Spots Nearby
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Explore curated book cafes, libraries, and neighborhood reading
              rooms built for literary conversations.
            </p>
          </div>

          <Button
            asChild
            variant="outline"
            size="default"
            className="w-full shrink-0 sm:w-auto"
          >
            <Link to="/app" search={{ tab: "events" }}>
              <span>Browse Community Events</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>

        <div ref={mapSentinelRef}>
          {shouldLoadMap ? (
            <Suspense fallback={<SpotsMapSkeleton />}>
              <LazyHomeSpotsBanner headingAs="h3" />
            </Suspense>
          ) : (
            <SpotsMapSkeleton />
          )}
        </div>
      </div>
    </section>
  );
}
