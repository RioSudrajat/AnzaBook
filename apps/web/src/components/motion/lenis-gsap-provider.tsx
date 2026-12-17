import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

gsap.registerPlugin(ScrollTrigger);

type SmoothScrollContextValue = {
  getLenis: () => Lenis | null;
  velocity: number;
  isPaused: boolean;
  pauseScroll: () => void;
  resumeScroll: () => void;
};

const SmoothScrollContext = createContext<SmoothScrollContextValue>({
  getLenis: () => null,
  velocity: 0,
  isPaused: false,
  pauseScroll: () => {},
  resumeScroll: () => {},
});

export function useSmoothScroll() {
  return useContext(SmoothScrollContext);
}

export function LenisGsapProvider({ children }: { children: ReactNode }) {
  const [isPaused, setIsPaused] = useState(false);
  const lenisRef = useRef<Lenis | null>(null);
  const router = useRouter();

  const isReaderRoute = useRouterState({
    select: (state) => state.location.pathname.startsWith("/read/"),
  });

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    if (prefersReducedMotion || isReaderRoute) {
      if (lenisRef.current) {
        lenisRef.current.destroy();
        lenisRef.current = null;
      }
      return;
    }

    const lenis = new Lenis({
      autoRaf: false,
      duration: 1.1,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      orientation: "vertical",
      gestureOrientation: "vertical",
      smoothWheel: true,
      wheelMultiplier: 1.0,
      touchMultiplier: 1.5,
      // Let native modal dialogs & explicitly opted-in scroll regions handle wheel/touch directly
      // so scrolling inside a modal never leaks into or locks against Lenis on the page behind it.
      prevent: (node) =>
        Boolean(
          node.closest(
            'dialog[open], [role="dialog"][aria-modal="true"], [data-lenis-prevent]',
          ),
        ),
    });

    lenisRef.current = lenis;
    if (typeof window !== "undefined") {
      (window as Window & { __lenis?: Lenis | null }).__lenis = lenis;
    }

    lenis.on("scroll", () => {
      ScrollTrigger.update();
    });

    const updateTicker = (time: number) => {
      lenis.raf(time * 1000);
    };

    gsap.ticker.add(updateTicker);
    gsap.ticker.lagSmoothing(0);

    let resizeRafId: number | null = null;
    const cancelInertiaAndSync = () => {
      lenis.scrollTo(window.scrollY, { immediate: true, force: true });
    };

    // Cancel stale wheel momentum before route/tab transitions and sync with
    // TanStack Router scroll restoration after commit so pages never bounce.
    const unsubBeforeNavigate = router.subscribe("onBeforeNavigate", () => {
      cancelInertiaAndSync();
    });

    const unsubRendered = router.subscribe("onRendered", () => {
      cancelInertiaAndSync();
      lenis.resize();
      if (resizeRafId !== null) window.cancelAnimationFrame(resizeRafId);
      resizeRafId = window.requestAnimationFrame(() => {
        resizeRafId = null;
        lenis.resize();
      });
    });

    return () => {
      unsubBeforeNavigate();
      unsubRendered();
      if (resizeRafId !== null) window.cancelAnimationFrame(resizeRafId);
      gsap.ticker.remove(updateTicker);
      lenis.destroy();
      lenisRef.current = null;
      if (typeof window !== "undefined") {
        (window as Window & { __lenis?: Lenis | null }).__lenis = null;
      }
    };
  }, [isReaderRoute, router]);

  const pauseScroll = useCallback(() => {
    if (lenisRef.current) {
      lenisRef.current.stop();
      setIsPaused(true);
    }
  }, []);

  const resumeScroll = useCallback(() => {
    if (lenisRef.current) {
      lenisRef.current.start();
      setIsPaused(false);
    }
  }, []);

  const getLenis = useCallback(() => lenisRef.current, []);

  const contextValue = useMemo<SmoothScrollContextValue>(
    () => ({
      getLenis,
      velocity: 0,
      isPaused,
      pauseScroll,
      resumeScroll,
    }),
    [getLenis, isPaused, pauseScroll, resumeScroll],
  );

  return (
    <SmoothScrollContext.Provider value={contextValue}>
      {children}
    </SmoothScrollContext.Provider>
  );
}
