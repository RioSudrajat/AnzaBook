import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import { ArrowRight, Check, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ROLE_PATHWAYS,
  WORKFLOW_STEPS,
  type RolePathway,
} from "@/features/landing/data/landing-content";
import { cn } from "@/lib/utils";

const LazyHomeSpotsBanner = lazy(() =>
  import("@/features/spots/components/home-spots-banner").then((mod) => ({
    default: mod.HomeSpotsBanner,
  })),
);

function SpotsMapSkeleton() {
  return (
    <div
      role="status"
      aria-label="Memuat peta Sudut Baca"
      className="flex h-[175px] w-full flex-col items-center justify-center gap-2 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-3)]/70 px-4 text-center sm:h-[300px]"
    >
      <MapPin className="size-5 text-muted-foreground" aria-hidden="true" />
      <p className="text-xs font-mono text-muted-foreground">
        Menyiapkan peta Sudut Baca...
      </p>
    </div>
  );
}

export function RoleAndSpotsSection() {
  const [activeRoleId, setActiveRoleId] = useState<RolePathway["id"]>("reader");
  const [shouldLoadMap, setShouldLoadMap] = useState(false);
  const mapSentinelRef = useRef<HTMLDivElement>(null);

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
      className="scroll-mt-20 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] py-16 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-16 lg:space-y-20">
        {/* Part A: 4-step workflow & role switcher */}
        <div>
          <div className="max-w-2xl">
            <h2
              className="font-serif font-semibold tracking-[-0.02em] leading-[1.14] text-foreground"
              style={{ fontSize: "clamp(1.75rem, 3vw, 2.75rem)" }}
            >
              Dirancang untuk pembaca, penulis, dan komunitas.
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Satu alur kerja dari ide pertama hingga pertemuan bedah buku di
              kota Anda.
            </p>
          </div>

          <ol className="mt-8 grid grid-cols-1 gap-4 border-y border-[var(--color-rule)] py-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
            {WORKFLOW_STEPS.map((item) => (
              <li key={item.step} className="space-y-1.5">
                <span className="font-mono text-xs font-semibold tabular-nums text-[var(--color-accent-text)]">
                  {item.step}
                </span>
                <h3 className="font-serif text-base font-semibold text-foreground">
                  {item.title}
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {item.description}
                </p>
              </li>
            ))}
          </ol>

          <div className="mt-8">
            <div
              role="tablist"
              aria-label="Pilih peran di AnzaBook"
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

            <div
              role="tabpanel"
              id={`role-panel-${activeRole.id}`}
              aria-labelledby={`role-tab-${activeRole.id}`}
              className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center"
            >
              <div className="space-y-4 lg:col-span-5">
                <h3 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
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
                <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-rule)] pb-3">
                    <h4 className="font-serif text-base font-semibold text-foreground">
                      {activeRole.previewHeading}
                    </h4>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {activeRole.previewMeta}
                    </span>
                  </div>

                  <div className="divide-y divide-[var(--color-rule)]">
                    {activeRole.previewItems.map((item) => (
                      <div
                        key={item.title}
                        className="flex flex-wrap items-center justify-between gap-3 py-4"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground">
                            {item.title}
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {item.meta}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-md border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 py-1 font-mono text-[11px] text-foreground/85">
                          {item.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Part B: Always-mounted Nakama membership band (preserves direct 375x812 discovery) */}
        <div
          id="keanggotaan"
          className="scroll-mt-20 grid gap-5 border-y border-[var(--color-rule)] py-8 sm:grid-cols-[1fr_auto] sm:items-center"
        >
          <div className="max-w-xl">
            <h3 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Baca Premium dengan Nakama
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Pilih durasi 3, 6, atau 12 bulan untuk membuka seluruh buku dan
              artikel Premium. Paket juga dapat dibeli sebagai hadiah untuk
              teman baca Anda.
            </p>
          </div>
          <Button asChild size="lg" className="w-full sm:w-auto">
            <Link to="/membership" search={{}}>
              Lihat paket Nakama
            </Link>
          </Button>
        </div>

        {/* Part C: Reading Spots map (deferred lazy mount to protect initial LCP) */}
        <div id="sudut-baca" className="scroll-mt-20 space-y-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <h2
                className="font-serif font-semibold tracking-[-0.02em] leading-[1.15] text-foreground"
                style={{ fontSize: "clamp(1.6rem, 2.7vw, 2.35rem)" }}
              >
                Temukan Sudut Baca di Indonesia
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
                Jelajahi kafe buku, perpustakaan, dan Taman Bacaan Masyarakat
                terkurasi yang siap menjadi tempat temu komunitas literasi.
              </p>
            </div>

            <Button
              asChild
              variant="outline"
              size="default"
              className="w-full shrink-0 sm:w-auto"
            >
              <Link to="/app" search={{ tab: "events" }}>
                <span>Lihat Agenda Komunitas</span>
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
      </div>
    </section>
  );
}
