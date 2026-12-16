import { useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, RefreshCw } from "lucide-react";

type MobilePullToRefreshProps = {
  onRefresh?: () => Promise<void> | void;
  enabled?: boolean;
  children: ReactNode;
};

const PULL_THRESHOLD_PX = 64;
const MAX_PULL_PX = 96;
const REFRESH_HOLD_PX = 52;
const MIN_SPINNER_MS = 450;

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

function shouldIgnoreTouchStart(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest(IGNORED_TARGET_SELECTOR)) return true;

  // Ignore if touch starts inside a scrolled vertical container
  let node: Element | null = target;
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.scrollTop > 0) return true;
    node = node.parentElement;
  }
  return false;
}

export function MobilePullToRefresh({
  onRefresh,
  enabled = true,
  children,
}: MobilePullToRefreshProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  const [pullPx, setPullPx] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const stateRef = useRef({
    active: false,
    lockedDirection: null as "vertical" | "horizontal" | null,
    startX: 0,
    startY: 0,
    currentPull: 0,
    refreshing: false,
  });

  const hasRefresh = Boolean(onRefresh);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !enabled || !hasRefresh) return;

    const isMobileViewport = () => window.innerWidth < 768;

    const handleTouchStart = (event: TouchEvent) => {
      if (!isMobileViewport() || !onRefreshRef.current) return;
      if (stateRef.current.refreshing) return;
      if (event.touches.length !== 1) return;
      if (window.scrollY > 0) return;
      if (shouldIgnoreTouchStart(event.target)) return;

      const touch = event.touches[0]!;
      stateRef.current.active = true;
      stateRef.current.lockedDirection = null;
      stateRef.current.startX = touch.clientX;
      stateRef.current.startY = touch.clientY;
      stateRef.current.currentPull = 0;
    };

    const handleTouchMove = (event: TouchEvent) => {
      const s = stateRef.current;
      if (!s.active || s.refreshing || event.touches.length !== 1) return;

      const touch = event.touches[0]!;
      const dx = touch.clientX - s.startX;
      const dy = touch.clientY - s.startY;

      if (!s.lockedDirection) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dx) >= Math.abs(dy) || dy <= 0 || window.scrollY > 0) {
          s.active = false;
          s.lockedDirection = "horizontal";
          return;
        }
        s.lockedDirection = "vertical";
        setIsDragging(true);
      }

      if (dy <= 0) {
        s.currentPull = 0;
        setPullPx(0);
        return;
      }

      if (event.cancelable) {
        event.preventDefault();
      }
      // Smooth rubber-band damping
      const damped = Math.min(MAX_PULL_PX, Math.round(dy * 0.48));
      s.currentPull = damped;
      setPullPx(damped);
    };

    const finishPull = async () => {
      const s = stateRef.current;
      if (!s.active) return;
      const reachedThreshold = s.currentPull >= PULL_THRESHOLD_PX;
      s.active = false;
      s.lockedDirection = null;
      setIsDragging(false);

      if (!reachedThreshold || !onRefreshRef.current) {
        s.currentPull = 0;
        setPullPx(0);
        return;
      }

      s.refreshing = true;
      setIsRefreshing(true);
      setPullPx(REFRESH_HOLD_PX);

      try {
        await Promise.all([
          Promise.resolve(onRefreshRef.current()),
          new Promise<void>((resolve) =>
            window.setTimeout(resolve, MIN_SPINNER_MS),
          ),
        ]);
      } finally {
        s.refreshing = false;
        s.currentPull = 0;
        setIsRefreshing(false);
        setPullPx(0);
      }
    };

    const handleTouchEnd = () => {
      void finishPull();
    };

    el.addEventListener("touchstart", handleTouchStart, { passive: true });
    el.addEventListener("touchmove", handleTouchMove, { passive: false });
    el.addEventListener("touchend", handleTouchEnd, { passive: true });
    el.addEventListener("touchcancel", handleTouchEnd, { passive: true });

    return () => {
      el.removeEventListener("touchstart", handleTouchStart);
      el.removeEventListener("touchmove", handleTouchMove);
      el.removeEventListener("touchend", handleTouchEnd);
      el.removeEventListener("touchcancel", handleTouchEnd);
    };
  }, [enabled, hasRefresh]);

  const progress = Math.min(1, pullPx / PULL_THRESHOLD_PX);
  const isReady = pullPx >= PULL_THRESHOLD_PX;
  const showIndicator = pullPx > 4 || isRefreshing;

  return (
    <div
      ref={containerRef}
      data-testid="mobile-pull-refresh"
      className="relative flex-1 flex flex-col min-w-0"
    >
      {/* Floating pull-to-refresh indicator (mobile only, transform + opacity only) */}
      <div
        aria-live="polite"
        aria-hidden={!showIndicator}
        role="status"
        className="md:hidden pointer-events-none fixed inset-x-0 top-[4.4rem] z-20 flex justify-center"
        style={{
          opacity: showIndicator ? Math.max(0.25, progress) : 0,
          transform: `translateY(${showIndicator ? Math.round(Math.min(28, pullPx * 0.35)) : -16}px)`,
          transition: isDragging
            ? "none"
            : "transform 180ms ease-out, opacity 180ms ease-out",
        }}
      >
        {showIndicator && (
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)]/95 px-3.5 py-1.5 text-xs font-medium text-foreground shadow-md backdrop-blur-md">
            {isRefreshing ? (
              <Loader2
                className="size-3.5 text-[var(--color-accent-text)] animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : (
              <RefreshCw
                className="size-3.5 text-[var(--color-accent-text)] motion-reduce:transition-none"
                style={{
                  transform: `rotate(${Math.round(progress * 210)}deg)`,
                }}
                aria-hidden="true"
              />
            )}
            <span>
              {isRefreshing
                ? "Memperbarui..."
                : isReady
                  ? "Lepas untuk perbarui"
                  : "Tarik untuk perbarui"}
            </span>
          </div>
        )}
      </div>

      {/* Only apply transform during active pull/refresh so sticky children work normally at rest */}
      <div
        className="flex-1 flex flex-col min-w-0"
        style={
          pullPx > 0
            ? {
                transform: `translateY(${pullPx}px)`,
                transition: isDragging
                  ? "none"
                  : "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)",
              }
            : undefined
        }
      >
        {children}
      </div>
    </div>
  );
}
