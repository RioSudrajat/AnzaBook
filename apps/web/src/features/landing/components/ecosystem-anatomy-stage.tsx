import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  ArrowDown,
  BookOpen,
  Layers,
  MessageCircle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useSmoothScroll } from "@/components/motion/lenis-gsap-provider";
import { ANATOMY_LAYERS } from "@/features/landing/data/landing-content";
import { scrollToLandingSection } from "@/features/landing/utils/scroll-to-section";
import { cn } from "@/lib/utils";

gsap.registerPlugin(ScrollTrigger);

const LAYER_ICONS = [MessageCircle, Layers, ShieldCheck, Sparkles];

export function EcosystemAnatomyStage() {
  const sectionRef = useRef<HTMLElement>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const { getLenis } = useSmoothScroll();

  useEffect(() => {
    const section = sectionRef.current;
    const stack = stackRef.current;
    if (!section || !stack) return;

    const mm = gsap.matchMedia();
    let cancelled = false;

    mm.add(
      "(min-width: 1024px) and (prefers-reduced-motion: no-preference)",
      () => {
        const plates = gsap.utils.toArray<HTMLElement>(
          "[data-anatomy-plate]",
          stack,
        );
        if (plates.length === 0) return;

        const baseOffsets = [-36, -12, 12, 36];
        const expandedOffsets = [-116, -38, 38, 116];

        gsap.set(plates, {
          y: (idx) => baseOffsets[idx] ?? 0,
        });

        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: section,
            start: "top top",
            end: "+=140%",
            pin: true,
            scrub: 0.6,
            anticipatePin: 1,
            onUpdate: (self) => {
              const nextIndex = Math.min(
                ANATOMY_LAYERS.length - 1,
                Math.floor(self.progress * ANATOMY_LAYERS.length),
              );
              setActiveIndex(nextIndex);
            },
          },
        });

        plates.forEach((plate, idx) => {
          tl.to(
            plate,
            {
              y: expandedOffsets[idx] ?? 0,
              ease: "none",
            },
            0,
          );
        });

        void document.fonts?.ready.then(() => {
          if (!cancelled) {
            ScrollTrigger.refresh();
          }
        });
      },
    );

    return () => {
      cancelled = true;
      mm.revert();
    };
  }, []);

  const activeLayer = ANATOMY_LAYERS[activeIndex] ?? ANATOMY_LAYERS[0];

  return (
    <section
      id="anatomi"
      ref={sectionRef}
      data-theme="night"
      className="anza-obsidian-grid scroll-mt-20 relative border-b border-[var(--surface-obsidian-rule)] text-[var(--surface-obsidian-ink)]"
    >
      <div className="mx-auto flex max-w-7xl flex-col justify-center px-4 py-16 sm:px-6 sm:py-20 lg:min-h-[100svh] lg:px-8 lg:pt-24 lg:pb-16">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <h2
              className="font-serif font-semibold tracking-[-0.02em] leading-[1.12] text-[var(--surface-obsidian-ink)]"
              style={{ fontSize: "clamp(1.75rem, 3.1vw, 2.9rem)" }}
            >
              Empat lapisan yang menjaga karya dan kebiasaan membaca.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--surface-obsidian-muted)] sm:text-base">
              Setiap interaksi di permukaan tersambung ke studio penerbitan,
              perlindungan hak cipta di server, dan dukungan langsung ke
              kreator.
            </p>
          </div>

          <a
            href="#katalog"
            onClick={(event) => {
              event.preventDefault();
              scrollToLandingSection("katalog", getLenis());
            }}
            className="hidden lg:inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border border-[var(--surface-obsidian-rule)] px-3.5 text-xs font-mono text-[var(--surface-obsidian-muted)] transition-colors hover:border-[var(--surface-obsidian-ink)]/40 hover:text-[var(--surface-obsidian-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
          >
            <span>Lewati ke katalog</span>
            <ArrowDown className="size-3.5" aria-hidden="true" />
          </a>
        </div>

        {/* Desktop (>= 1024px): Isometric stacked architectural plates + accessible step rail */}
        <div className="mt-10 hidden items-center gap-12 lg:grid lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-2.5">
            {ANATOMY_LAYERS.map((layer, index) => {
              const isActive = index === activeIndex;
              const Icon = LAYER_ICONS[index] ?? BookOpen;
              return (
                <button
                  key={layer.id}
                  type="button"
                  aria-current={isActive ? "step" : undefined}
                  onClick={() => setActiveIndex(index)}
                  className={cn(
                    "w-full cursor-pointer rounded-xl border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]",
                    isActive
                      ? "border-[var(--color-accent)] bg-[var(--surface-obsidian-2)] text-[var(--surface-obsidian-ink)]"
                      : "border-[var(--surface-obsidian-rule)] bg-transparent text-[var(--surface-obsidian-muted)] hover:border-[var(--surface-obsidian-ink)]/30 hover:text-[var(--surface-obsidian-ink)]",
                  )}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        "mt-0.5 font-mono text-xs font-semibold tabular-nums",
                        isActive
                          ? "text-[var(--color-accent)]"
                          : "text-[var(--surface-obsidian-muted)]",
                      )}
                    >
                      {layer.step}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Icon
                          className={cn(
                            "size-4 shrink-0",
                            isActive
                              ? "text-[var(--color-accent)]"
                              : "text-[var(--surface-obsidian-muted)]",
                          )}
                          aria-hidden="true"
                        />
                        <h3 className="font-serif text-base font-semibold text-[var(--surface-obsidian-ink)]">
                          {layer.title}
                        </h3>
                      </div>
                      <p className="mt-1.5 text-sm leading-relaxed text-[var(--surface-obsidian-muted)]">
                        {layer.description}
                      </p>
                      <p className="mt-2 font-mono text-[11px] text-[var(--surface-obsidian-muted)]/90">
                        {layer.detail}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7 flex items-center justify-center">
            <div
              ref={stackRef}
              className="relative flex h-[440px] w-full max-w-[540px] items-center justify-center"
              aria-hidden="true"
            >
              {ANATOMY_LAYERS.map((layer, index) => {
                const isActive = index === activeIndex;
                const Icon = LAYER_ICONS[index] ?? BookOpen;
                return (
                  <div
                    key={layer.id}
                    data-anatomy-plate={layer.id}
                    className={cn(
                      "absolute flex h-[190px] w-[420px] flex-col justify-between rounded-2xl border p-6 transition-colors duration-200",
                      isActive
                        ? "border-[var(--color-accent)] bg-[#28201A] shadow-[0_24px_50px_-18px_rgba(240,106,36,0.42)]"
                        : "border-white/20 bg-[#1B1815] shadow-[0_20px_40px_-24px_rgba(0,0,0,0.85)]",
                    )}
                    style={{
                      transform: `translateY(${[-36, -12, 12, 36][index] ?? 0}px) perspective(1200px) rotateX(54deg) rotateZ(-32deg)`,
                      zIndex: ANATOMY_LAYERS.length - index,
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={cn(
                          "font-mono text-xs font-semibold tabular-nums",
                          isActive
                            ? "text-[var(--color-accent)]"
                            : "text-[var(--surface-obsidian-muted)]",
                        )}
                      >
                        {layer.step} &middot; {layer.shortLabel}
                      </span>
                      <Icon
                        className={cn(
                          "size-4",
                          isActive
                            ? "text-[var(--color-accent)]"
                            : "text-[var(--surface-obsidian-muted)]",
                        )}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div
                        className={cn(
                          "h-1.5 w-3/4 rounded-full",
                          isActive ? "bg-[var(--color-accent)]" : "bg-white/20",
                        )}
                      />
                      <div className="h-1.5 w-1/2 rounded-full bg-white/10" />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Tablet & Mobile (< 1024px): clean non-pinned 2D plate graphic + single 2x2 legend */}
        <div className="mt-8 space-y-5 lg:hidden">
          <div
            aria-hidden="true"
            className="relative mx-auto w-full max-w-[300px] space-y-2.5"
          >
            {ANATOMY_LAYERS.map((layer, index) => {
              const isActive = index === activeIndex;
              return (
                <div
                  key={layer.id}
                  style={{
                    transform: `translateX(${(index - 1.5) * 4}px) ${isActive ? "scale(1.03)" : "scale(1)"}`,
                  }}
                  className={cn(
                    "flex h-11 items-center justify-between rounded-xl border px-4 transition-transform duration-200",
                    isActive
                      ? "border-[var(--color-accent)] bg-[#2A211A] shadow-[0_12px_24px_-12px_rgba(240,106,36,0.45)]"
                      : "border-white/18 bg-[#191613]",
                  )}
                >
                  <span
                    className={cn(
                      "h-1.5 w-24 rounded-full",
                      isActive ? "bg-[var(--color-accent)]" : "bg-white/20",
                    )}
                  />
                  <span
                    className={cn(
                      "font-mono text-[11px] tabular-nums",
                      isActive
                        ? "text-[var(--color-accent)] font-semibold"
                        : "text-[var(--surface-obsidian-muted)]",
                    )}
                  >
                    {layer.step}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-[var(--surface-obsidian-rule)] bg-[var(--surface-obsidian-2)] p-4 sm:p-5">
            <p className="font-mono text-xs text-[var(--color-accent)] tabular-nums">
              Lapisan {activeLayer.step} &middot; {activeLayer.shortLabel}
            </p>
            <h3 className="mt-1 font-serif text-lg font-semibold text-[var(--surface-obsidian-ink)]">
              {activeLayer.title}
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--surface-obsidian-muted)]">
              {activeLayer.description}
            </p>
            <p className="mt-2 font-mono text-[11px] text-[var(--surface-obsidian-muted)]">
              {activeLayer.detail}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {ANATOMY_LAYERS.map((layer, index) => {
              const isActive = index === activeIndex;
              return (
                <button
                  key={layer.id}
                  type="button"
                  aria-current={isActive ? "step" : undefined}
                  onClick={() => setActiveIndex(index)}
                  className={cn(
                    "min-h-12 cursor-pointer rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]",
                    isActive
                      ? "border-[var(--color-accent)] bg-[#2A211A] text-[var(--surface-obsidian-ink)]"
                      : "border-[var(--surface-obsidian-rule)] bg-transparent text-[var(--surface-obsidian-muted)]",
                  )}
                >
                  <span className="block font-mono text-[11px] tabular-nums text-[var(--color-accent)]">
                    {layer.step}
                  </span>
                  <span className="block truncate text-xs font-semibold text-[var(--surface-obsidian-ink)]">
                    {layer.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
