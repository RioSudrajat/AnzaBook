import { useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, RefreshCw } from "lucide-react";

type MobilePullToRefreshProps = {
  onRefresh?: () => Promise<void> | void;
  enabled?: boolean;
  children: ReactNode;
};

type WindowWithLenis = Window & {
  __lenis?: { stop?: () => void; start?: () => void } | null;
};

type PullPhase = "idle" | "pulling" | "ready" | "refreshing";

const PULL_THRESHOLD_PX = 62;
const MAX_PULL_PX = 104;
const REFRESH_HOLD_PX = 56;
const MIN_SPINNER_MS = 480;
const RELEASE_DURATION_MS = 300;
const SPRING_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

const IGNORED_TARGET_SELECTOR = [
  ".maplibregl-map",
  ".maplibregl-canvas",
  '[aria-label="Peta interaktif sudut baca"]',
  "[data-pull-refresh-ignore]",
  "dialog",
  "[popover]",
  "input",
  "textarea",
  "select",
  '[contenteditable="true"]',
].join(",");

/**
 * Exponential ease-out rubber-band damping: responsive at initial drag and
 * gradually increases resistance without hitting a sudden hard wall.
 */
function computeRubberBand(dy: number): number {
  if (dy <= 0) return 0;
  return MAX_PULL_PX * (1 - Math.exp(-dy / 165));
}

function shouldIgnoreTouchStart(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest(IGNORED_TARGET_SELECTOR)) return true;

  // Ignore when touch starts inside an already-scrolled vertical element
  let node: Element | null = target;
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.scrollTop > 1) return true;
    node = node.parentElement;
  }
  return false;
}

/**
 * 60/120fps GPU-composited mobile pull-to-refresh.
 * Drives indicator and content transforms directly via rAF DOM refs during drag
 * (zero React re-renders per touchmove frame) and clears transform at rest so
 * sticky children remain unaffected.
 */
export function MobilePullToRefresh({
  onRefresh,
  enabled = true,
  children,
}: MobilePullToRefreshProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLDivElement>(null);
  const iconWrapRef = useRef<HTMLSpanElement>(null);
  const onRefreshRef = useRef(onRefresh);

  const [pullState, setPullState] = useState<{
    phase: PullPhase;
    label: string;
  }>({
    phase: "idle",
    label: "Tarik untuk perbarui",
  });

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  const hasRefresh = Boolean(onRefresh);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !enabled || !hasRefresh) return;

    const gesture = {
      active: false,
      lockedDirection: null as "vertical" | "horizontal" | null,
      startX: 0,
      startY: 0,
      currentPull: 0,
      phase: "idle" as PullPhase,
      lenisPaused: false,
      cleanupTimer: 0,
    };

    const pauseLenisIfNeeded = () => {
      if (gesture.lenisPaused) return;
      const lenis = (window as WindowWithLenis).__lenis;
      if (lenis && typeof lenis.stop === "function") {
        lenis.stop();
        gesture.lenisPaused = true;
      }
    };

    const resumeLenisIfPaused = () => {
      if (!gesture.lenisPaused) return;
      gesture.lenisPaused = false;
      const lenis = (window as WindowWithLenis).__lenis;
      if (lenis && typeof lenis.start === "function") {
        lenis.start();
      }
    };

    const isMobileViewport = () => window.innerWidth < 768;
    const prefersReducedMotion = () =>
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const setPhaseIfChanged = (next: PullPhase) => {
      if (gesture.phase === next) return;
      gesture.phase = next;
      setPullState((prev) => ({
        phase: next,
        label:
          next === "refreshing"
            ? "Memperbarui..."
            : next === "ready"
              ? "Lepas untuk perbarui"
              : next === "pulling"
                ? "Tarik untuk perbarui"
                : prev.label,
      }));
    };

    const applyVisuals = (pullPx: number, animate: boolean) => {
      const contentEl = contentRef.current;
      const indicatorEl = indicatorRef.current;
      const iconEl = iconWrapRef.current;
      const reduced = prefersReducedMotion();
      const progress = Math.min(1, pullPx / PULL_THRESHOLD_PX);
      const visible = pullPx > 2 || gesture.phase === "refreshing";

      if (contentEl) {
        if (reduced) {
          contentEl.style.transform = "";
          contentEl.style.transition = "";
          contentEl.style.willChange = "";
        } else if (pullPx > 0 || animate) {
          contentEl.style.willChange = "transform";
          contentEl.style.transition = animate
            ? `transform ${RELEASE_DURATION_MS}ms ${SPRING_EASING}`
            : "none";
          contentEl.style.transform = `translate3d(0, ${pullPx.toFixed(1)}px, 0)`;
        }
      }

      if (indicatorEl) {
        const indicatorY = reduced
          ? 0
          : visible
            ? Math.min(24, pullPx * 0.34)
            : -18;
        const scale = reduced ? 1 : visible ? 0.88 + progress * 0.12 : 0.85;
        const opacity = visible ? Math.min(1, progress * 1.35 + 0.1) : 0;

        if (visible) {
          indicatorEl.style.visibility = "visible";
        }
        indicatorEl.style.willChange =
          visible || animate ? "transform, opacity" : "";
        indicatorEl.style.transition =
          animate && !reduced
            ? `transform ${RELEASE_DURATION_MS}ms ${SPRING_EASING}, opacity 200ms ease-out`
            : "none";
        indicatorEl.style.opacity = String(Number(opacity.toFixed(3)));
        indicatorEl.style.transform = `translate3d(0, ${indicatorY.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
      }

      if (iconEl && !reduced && gesture.phase !== "refreshing") {
        iconEl.style.transform = `rotate(${(progress * 260).toFixed(1)}deg)`;
      }
    };

    const scheduleIdleCleanup = () => {
      window.clearTimeout(gesture.cleanupTimer);
      gesture.cleanupTimer = window.setTimeout(() => {
        if (gesture.phase !== "idle") return;
        const contentEl = contentRef.current;
        const indicatorEl = indicatorRef.current;
        if (contentEl) {
          contentEl.style.transform = "";
          contentEl.style.transition = "";
          contentEl.style.willChange = "";
        }
        if (indicatorEl) {
          indicatorEl.style.visibility = "hidden";
          indicatorEl.style.willChange = "";
        }
      }, RELEASE_DURATION_MS + 40);
    };

    const handleTouchStart = (event: TouchEvent) => {
      if (!isMobileViewport() || !onRefreshRef.current) return;
      if (gesture.phase === "refreshing") return;
      if (event.touches.length !== 1) return;
      if (window.scrollY > 1) return;
      if (shouldIgnoreTouchStart(event.target)) return;

      window.clearTimeout(gesture.cleanupTimer);
      const touch = event.touches[0]!;
      gesture.active = true;
      gesture.lockedDirection = null;
      gesture.startX = touch.clientX;
      gesture.startY = touch.clientY;
      gesture.currentPull = 0;
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (
        !gesture.active ||
        gesture.phase === "refreshing" ||
        event.touches.length !== 1
      ) {
        return;
      }

      const touch = event.touches[0]!;
      const dx = touch.clientX - gesture.startX;
      const dy = touch.clientY - gesture.startY;

      if (!gesture.lockedDirection) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        if (Math.abs(dx) >= Math.abs(dy) || dy <= 0 || window.scrollY > 1) {
          gesture.active = false;
          gesture.lockedDirection = "horizontal";
          return;
        }
        gesture.lockedDirection = "vertical";
        pauseLenisIfNeeded();
      }

      if (dy <= 0) {
        gesture.currentPull = 0;
        setPhaseIfChanged("idle");
        applyVisuals(0, false);
        return;
      }

      if (event.cancelable) {
        event.preventDefault();
      }

      const damped = computeRubberBand(dy);
      gesture.currentPull = damped;
      setPhaseIfChanged(damped >= PULL_THRESHOLD_PX ? "ready" : "pulling");
      // touchmove is already vsync-aligned by the compositor; direct GPU transform avoids 1-frame rAF lag.
      applyVisuals(damped, false);
    };

    const finishPull = async () => {
      if (!gesture.active) return;

      const shouldRefresh = gesture.currentPull >= PULL_THRESHOLD_PX;
      gesture.active = false;
      gesture.lockedDirection = null;
      resumeLenisIfPaused();

      if (!shouldRefresh || !onRefreshRef.current) {
        gesture.currentPull = 0;
        setPhaseIfChanged("idle");
        applyVisuals(0, true);
        scheduleIdleCleanup();
        return;
      }

      gesture.currentPull = REFRESH_HOLD_PX;
      setPhaseIfChanged("refreshing");
      applyVisuals(REFRESH_HOLD_PX, true);

      try {
        await Promise.all([
          Promise.resolve(onRefreshRef.current()),
          new Promise<void>((resolve) =>
            window.setTimeout(resolve, MIN_SPINNER_MS),
          ),
        ]);
      } finally {
        gesture.currentPull = 0;
        setPhaseIfChanged("idle");
        applyVisuals(0, true);
        scheduleIdleCleanup();
      }
    };

    const handleTouchEnd = () => {
      void finishPull();
    };

    container.addEventListener("touchstart", handleTouchStart, {
      passive: true,
    });
    container.addEventListener("touchmove", handleTouchMove, {
      passive: false,
    });
    container.addEventListener("touchend", handleTouchEnd, { passive: true });
    container.addEventListener("touchcancel", handleTouchEnd, {
      passive: true,
    });

    return () => {
      resumeLenisIfPaused();
      window.clearTimeout(gesture.cleanupTimer);
      container.removeEventListener("touchstart", handleTouchStart);
      container.removeEventListener("touchmove", handleTouchMove);
      container.removeEventListener("touchend", handleTouchEnd);
      container.removeEventListener("touchcancel", handleTouchEnd);
    };
  }, [enabled, hasRefresh]);

  const isVisible = pullState.phase !== "idle";

  return (
    <div
      ref={containerRef}
      data-testid="mobile-pull-refresh"
      className="relative flex-1 min-h-0 flex flex-col min-w-0"
    >
      {/* GPU-composited floating pull-to-refresh indicator (mobile only) */}
      <div
        ref={indicatorRef}
        aria-live="polite"
        aria-hidden={!isVisible}
        role="status"
        style={{ visibility: "hidden", opacity: 0 }}
        className="md:hidden pointer-events-none fixed inset-x-0 top-[4.4rem] z-20 flex justify-center"
      >
        <div className="inline-flex items-center gap-2 rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)]/95 px-3.5 py-1.5 text-xs font-medium text-foreground shadow-md backdrop-blur-md">
          {pullState.phase === "refreshing" ? (
            <Loader2
              className="size-3.5 text-[var(--color-accent-text)] animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : (
            <span
              ref={iconWrapRef}
              className="inline-flex items-center justify-center"
            >
              <RefreshCw
                className="size-3.5 text-[var(--color-accent-text)]"
                aria-hidden="true"
              />
            </span>
          )}
          <span>{pullState.label}</span>
        </div>
      </div>

      {/* Content wrapper driven via rAF ref transforms during drag; clean at rest */}
      <div ref={contentRef} className="flex-1 min-h-0 flex flex-col min-w-0">
        {children}
      </div>
    </div>
  );
}
