import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  AlignCenter,
  AlignLeft,
  ArrowDown,
  BookOpen,
  Calendar,
  Eye,
  FileText,
  Heart,
  Highlighter,
  MessageCircle,
  ShieldCheck,
} from "lucide-react";
import type { BookSummaryDto } from "@starter/shared/types";
import { AnzaLogoMark } from "@/components/brand";
import { LaunchAnzaBookButton } from "@/components/launch-anzabook-button";
import { useSmoothScroll } from "@/components/motion/lenis-gsap-provider";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { VerifiedBadge } from "@/components/profile/verified-badge";
import { BookCover } from "@/features/books/components/book-cover";
import {
  BOOK_STORY_CHAPTERS,
  HIGHLIGHT_QUOTES,
  SAMPLE_STORY_THREAD,
} from "@/features/landing/data/landing-content";
import { scrollToLandingSection } from "@/features/landing/utils/scroll-to-section";
import { cn } from "@/lib/utils";

gsap.registerPlugin(ScrollTrigger);

type BookStoryJourneyProps = {
  featuredBook?: BookSummaryDto;
};

type CardThemeId = "obsidian" | "tangerine" | "manila";
type ReaderPreviewTheme = "manila" | "sepia" | "night";

const BEAT_LABELS = [
  { beat: 0, label: "Cover", progress: 0.01 },
  { beat: 1, label: "I · Stories", progress: 0.235 },
  { beat: 2, label: "II · Essays", progress: 0.425 },
  { beat: 3, label: "III · Books", progress: 0.615 },
  { beat: 4, label: "IV · Flex", progress: 0.805 },
  { beat: 5, label: "Close", progress: 0.985 },
] as const;

const MOBILE_LEAF_WINDOWS: readonly [number, number][] = [
  [0.05, 0.2], // Front cover opens left -> Chapter I
  [0.25, 0.4], // Chapter I opens left -> Chapter II
  [0.45, 0.6], // Chapter II opens left -> Chapter III
  [0.65, 0.8], // Chapter III opens left -> Chapter IV
];

const MOBILE_CLOSE_WINDOW: readonly [number, number] = [0.84, 0.96];

const MOBILE_BEAT_LABELS = [
  { beat: 0, label: "Cover", progress: 0.01 },
  { beat: 1, label: "I", progress: 0.225 },
  { beat: 2, label: "II", progress: 0.425 },
  { beat: 3, label: "III", progress: 0.625 },
  { beat: 4, label: "IV", progress: 0.82 },
  { beat: 5, label: "Close", progress: 0.985 },
] as const;

function computeMobileBeat(p: number): number {
  if (p < 0.14) return 0;
  if (p < 0.34) return 1;
  if (p < 0.54) return 2;
  if (p < 0.73) return 3;
  if (p < 0.9) return 4;
  return 5;
}

const LEAF_WINDOWS: readonly [number, number][] = [
  [0.06, 0.2], // Sheet 0: Front Cover opens -> Spread I
  [0.27, 0.39], // Sheet 1: turns -> Spread II
  [0.46, 0.58], // Sheet 2: turns -> Spread III
  [0.65, 0.77], // Sheet 3: turns -> Spread IV
  [0.84, 0.96], // Sheet 4: closes -> Back Cover
];

const CARD_THEMES: {
  id: CardThemeId;
  label: string;
  swatchClass: string;
  surfaceClass: string;
  textClass: string;
  metaClass: string;
  ruleClass: string;
}[] = [
  {
    id: "obsidian",
    label: "Dark",
    swatchClass: "bg-[#1A1613] border-black/30",
    surfaceClass:
      "bg-[radial-gradient(circle_at_22%_18%,#392C23_0%,#13110F_80%)] border-white/15",
    textClass: "text-[#F6F2E9]",
    metaClass: "text-[#C7BEB0]",
    ruleClass: "border-white/15",
  },
  {
    id: "tangerine",
    label: "Tangerine",
    swatchClass: "bg-[#F06A24] border-[#C95216]",
    surfaceClass: "bg-[#F06A24] border-[#C95216]",
    textClass: "text-[#13110F]",
    metaClass: "text-[#2E241E]",
    ruleClass: "border-[#13110F]/20",
  },
  {
    id: "manila",
    label: "Paper",
    swatchClass: "bg-[#F6F2E9] border-[#CFC6B4]",
    surfaceClass: "bg-[#F6F2E9] border-[#DDD6C7]",
    textClass: "text-[#13110F]",
    metaClass: "text-[#56514B]",
    ruleClass: "border-[#DDD6C7]",
  },
];

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}

function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function windowProgress(p: number, start: number, end: number) {
  return easeInOutCubic(clamp01((p - start) / (end - start)));
}

function computeActiveBeat(p: number): number {
  if (p < 0.13) return 0;
  if (p < 0.33) return 1;
  if (p < 0.52) return 2;
  if (p < 0.71) return 3;
  if (p < 0.9) return 4;
  return 5;
}

function ChapterPageCopy({
  chapterIndex,
  pageNumber,
  children,
}: {
  chapterIndex: number;
  pageNumber: string;
  children?: React.ReactNode;
}) {
  const chapter = BOOK_STORY_CHAPTERS[chapterIndex];
  return (
    <div className="anza-book-page-left relative flex h-full flex-col justify-between bg-[#FAF6EE] p-7 text-[#13110F] xl:p-9">
      <div className="flex items-center justify-between border-b border-[#DDD6C7] pb-3 font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#56514B]">
        <span>Chapter {chapter.roman}</span>
        <span>{chapter.tabLabel}</span>
      </div>

      <div className="my-auto py-4">
        <h3 className="font-serif text-[22px] font-semibold leading-[1.18] tracking-[-0.02em] text-[#13110F] xl:text-[26px]">
          {chapter.heading}
        </h3>
        <p className="mt-3 text-[13.5px] leading-[1.6] text-[#433E37] xl:text-[14px]">
          {chapter.body}
        </p>

        {children ? (
          <div className="mt-4">{children}</div>
        ) : (
          <ul className="mt-4 space-y-2 border-t border-[#E4DDD0] pt-4 text-[12.5px] leading-snug text-[#2B2825]">
            {chapter.points.map((point) => (
              <li key={point} className="flex items-start gap-2">
                <span
                  aria-hidden="true"
                  className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[#B34009]"
                />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex items-center justify-between font-mono text-[10.5px] tabular-nums text-[#766F63]">
        <span>AnzaBook</span>
        <span>{pageNumber}</span>
      </div>
    </div>
  );
}

function CoverBoardFace({
  variant,
  spineSide,
}: {
  variant: "front" | "back";
  spineSide?: "left" | "right";
}) {
  const spine = spineSide ?? (variant === "front" ? "left" : "right");
  return (
    <div
      className={cn(
        "relative flex h-full flex-col justify-between overflow-hidden border border-white/10 bg-[#191613] p-6 text-[#F6F2E9] shadow-[0_28px_60px_-24px_rgba(0,0,0,0.85)] sm:p-8 xl:p-10",
        spine === "left"
          ? "rounded-[4px_12px_12px_4px]"
          : "rounded-[12px_4px_4px_12px]",
      )}
    >
      {/* Cloth spine crease ridge */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-y-0 w-7",
          spine === "left"
            ? "left-0 bg-linear-to-r from-black/75 via-white/10 to-transparent"
            : "right-0 bg-linear-to-l from-black/75 via-white/10 to-transparent",
        )}
      />
      {/* Recessed debossed hairline frame */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-4 rounded-[4px] border border-[#F6F2E9]/14"
      />

      <div className="relative z-10 flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.18em] text-[#B8B0A3]">
        <span>{variant === "front" ? "Open Edition" : "End of Preview"}</span>
        <span>AnzaBook</span>
      </div>

      <div className="relative z-10 my-auto flex flex-col items-center text-center">
        <div className="mb-5 flex size-14 items-center justify-center rounded-2xl border border-[#F6F2E9]/15 bg-[#F6F2E9]">
          <AnzaLogoMark className="size-8 text-[#13110F]" />
        </div>
        <h3 className="font-serif text-[23px] font-semibold leading-[1.12] tracking-[-0.025em] text-[#F6F2E9] sm:text-[28px] xl:text-[32px]">
          {variant === "front"
            ? "Ideas Into Public Goods"
            : "Open the Next Chapter"}
        </h3>
        <p className="mt-3 max-w-[30ch] text-xs leading-relaxed text-[#B8B0A3]">
          {variant === "front"
            ? "Scroll to open the book and walk through stories, essays, digital books, and Flex Ur Literacy."
            : "Explore the full digital catalog below or step straight into the web app."}
        </p>

        {variant === "back" && (
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <LaunchAnzaBookButton surface="light" size="sm" />
          </div>
        )}
      </div>

      <div className="relative z-10 flex items-center justify-between border-t border-[#F6F2E9]/14 pt-3 font-mono text-[10px] uppercase tracking-[0.16em] text-[#B8B0A3]">
        <span>Stories &middot; Essays &middot; Books</span>
        <span>{variant === "front" ? "Scroll ↓" : "Fin."}</span>
      </div>
    </div>
  );
}

export function BookStoryJourney({ featuredBook }: BookStoryJourneyProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const bookWrapRef = useRef<HTMLDivElement>(null);
  const leftBoardRef = useRef<HTMLDivElement>(null);
  const rightBoardRef = useRef<HTMLDivElement>(null);
  const sheetRefs = useRef<(HTMLDivElement | null)[]>([]);
  const shadeRefs = useRef<(HTMLDivElement | null)[]>([]);
  const mobileSheetRefs = useRef<(HTMLDivElement | null)[]>([]);
  const mobileShadeRefs = useRef<(HTMLDivElement | null)[]>([]);
  const mobileCloseRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<ScrollTrigger | null>(null);
  const mobileTriggerRef = useRef<ScrollTrigger | null>(null);
  const { getLenis } = useSmoothScroll();

  const [activeBeat, setActiveBeat] = useState(0);
  const [mobileBeat, setMobileBeat] = useState(0);
  const [selectedQuoteId, setSelectedQuoteId] = useState(
    HIGHLIGHT_QUOTES[0].id,
  );
  const [cardTheme, setCardTheme] = useState<CardThemeId>("obsidian");
  const [quoteAlign, setQuoteAlign] = useState<"center" | "left">("center");
  const [readerTheme, setReaderTheme] = useState<ReaderPreviewTheme>("manila");

  const activeQuote =
    HIGHLIGHT_QUOTES.find((q) => q.id === selectedQuoteId) ??
    HIGHLIGHT_QUOTES[0];
  const activeCardStyle =
    CARD_THEMES.find((t) => t.id === cardTheme) ?? CARD_THEMES[0];

  useEffect(() => {
    const section = sectionRef.current;
    const bookWrap = bookWrapRef.current;
    if (!section || !bookWrap) return;

    const applyProgress = (p: number) => {
      const openFactor = windowProgress(
        p,
        LEAF_WINDOWS[0][0],
        LEAF_WINDOWS[0][1],
      );
      const closeFactor = windowProgress(
        p,
        LEAF_WINDOWS[4][0],
        LEAF_WINDOWS[4][1],
      );
      // Center closed front cover (-25%), wide open spread (0%), closed back cover (+25%)
      const shiftX = -25 + openFactor * 25 + closeFactor * 25;
      const arrivalScale = 0.96 + 0.04 * clamp01(p / 0.06);
      const exitScale = 1 - 0.03 * clamp01((p - 0.96) / 0.04);
      bookWrap.style.transform = `translate3d(${shiftX.toFixed(2)}%, 0, 0) scale(${(
        arrivalScale * exitScale
      ).toFixed(4)})`;

      if (rightBoardRef.current) {
        rightBoardRef.current.style.opacity = (1 - closeFactor).toFixed(3);
      }
      if (leftBoardRef.current) {
        leftBoardRef.current.style.opacity = openFactor.toFixed(3);
      }

      LEAF_WINDOWS.forEach(([start, end], idx) => {
        const sheet = sheetRefs.current[idx];
        const shade = shadeRefs.current[idx];
        if (!sheet) return;
        const t = windowProgress(p, start, end);
        const angle = -180 * t;
        sheet.style.transform = `rotateY(${angle.toFixed(2)}deg)`;
        sheet.style.zIndex = String(t < 0.5 ? (5 - idx) * 10 : (idx + 1) * 10);
        if (shade) {
          shade.style.opacity = (Math.sin(t * Math.PI) * 0.42).toFixed(3);
        }
      });

      const beat = computeActiveBeat(p);
      setActiveBeat((prev) => (prev === beat ? prev : beat));
    };

    const mm = gsap.matchMedia();
    let cancelled = false;

    mm.add(
      "(min-width: 1024px) and (prefers-reduced-motion: no-preference)",
      () => {
        applyProgress(0);
        const st = ScrollTrigger.create({
          trigger: section,
          start: "top top",
          end: "+=420%",
          pin: true,
          scrub: 0.55,
          anticipatePin: 1,
          onUpdate: (self) => applyProgress(self.progress),
        });
        triggerRef.current = st;

        void document.fonts?.ready.then(() => {
          if (!cancelled) {
            ScrollTrigger.refresh();
          }
        });

        return () => {
          triggerRef.current = null;
        };
      },
    );

    const applyMobileProgress = (p: number) => {
      MOBILE_LEAF_WINDOWS.forEach(([start, end], idx) => {
        const sheet = mobileSheetRefs.current[idx];
        const shade = mobileShadeRefs.current[idx];
        if (!sheet) return;
        const t = windowProgress(p, start, end);
        const angle = -124 * t;
        const fade = t <= 0.68 ? 1 : clamp01(1 - (t - 0.68) / 0.32);
        sheet.style.transform = `translate3d(0, 0, 0) rotateY(${angle.toFixed(2)}deg)`;
        sheet.style.opacity = fade.toFixed(3);
        if (shade) {
          shade.style.opacity = (Math.sin(t * Math.PI) * 0.4).toFixed(3);
        }
      });

      if (mobileCloseRef.current) {
        const closeT = windowProgress(
          p,
          MOBILE_CLOSE_WINDOW[0],
          MOBILE_CLOSE_WINDOW[1],
        );
        const angle = -124 * (1 - closeT);
        const fade = closeT <= 0.02 ? 0 : clamp01(closeT / 0.32);
        mobileCloseRef.current.style.transform = `translate3d(0, 0, 0) rotateY(${angle.toFixed(2)}deg)`;
        mobileCloseRef.current.style.opacity = fade.toFixed(3);
      }

      const beat = computeMobileBeat(p);
      setMobileBeat((prev) => (prev === beat ? prev : beat));
    };

    mm.add(
      "(max-width: 1023px) and (prefers-reduced-motion: no-preference)",
      () => {
        applyMobileProgress(0);
        const st = ScrollTrigger.create({
          trigger: section,
          start: "top 64px",
          end: "+=340%",
          pin: true,
          scrub: 0.45,
          anticipatePin: 1,
          onUpdate: (self) => applyMobileProgress(self.progress),
        });
        mobileTriggerRef.current = st;

        void document.fonts?.ready.then(() => {
          if (!cancelled) {
            ScrollTrigger.refresh();
          }
        });

        return () => {
          mobileTriggerRef.current = null;
        };
      },
    );

    return () => {
      cancelled = true;
      mm.revert();
    };
  }, []);

  const jumpToBeat = (beatIndex: number) => {
    const target = BEAT_LABELS[beatIndex];
    if (!target) return;
    const st = triggerRef.current;
    if (st) {
      const y = st.start + target.progress * (st.end - st.start);
      const lenis = getLenis();
      if (lenis) {
        lenis.scrollTo(y);
      } else {
        window.scrollTo({ top: y, behavior: "smooth" });
      }
      return;
    }
    // Fallback for reduced motion on desktop: snap sheets directly
    const bookWrap = bookWrapRef.current;
    if (bookWrap) {
      const openFactor = beatIndex === 0 ? 0 : 1;
      const closeFactor = beatIndex === 5 ? 1 : 0;
      const shiftX = -25 + openFactor * 25 + closeFactor * 25;
      bookWrap.style.transform = `translate3d(${shiftX}%, 0, 0)`;
    }
    if (rightBoardRef.current) {
      rightBoardRef.current.style.opacity = beatIndex === 5 ? "0" : "1";
    }
    if (leftBoardRef.current) {
      leftBoardRef.current.style.opacity = beatIndex === 0 ? "0" : "1";
    }
    sheetRefs.current.forEach((sheet, idx) => {
      if (!sheet) return;
      const turned = idx < beatIndex;
      sheet.style.transform = `rotateY(${turned ? -180 : 0}deg)`;
      sheet.style.zIndex = String(turned ? (idx + 1) * 10 : (5 - idx) * 10);
    });
    setActiveBeat(beatIndex);
  };

  const jumpToMobileBeat = (beatIndex: number) => {
    const target = MOBILE_BEAT_LABELS[beatIndex];
    if (!target) return;
    const st = mobileTriggerRef.current;
    if (st) {
      const y = st.start + target.progress * (st.end - st.start);
      window.scrollTo({ top: y, behavior: "smooth" });
      return;
    }
    setMobileBeat(beatIndex);
  };

  const renderStoriesVisual = () => (
    <div className="space-y-2.5 sm:space-y-3.5">
      {SAMPLE_STORY_THREAD.map((post, idx) => (
        <div key={post.id} className="relative flex gap-2.5 sm:gap-3">
          <div className="flex flex-col items-center">
            <EntityAvatar name={post.name} size="sm" />
            {idx === 0 && (
              <span
                aria-hidden="true"
                className="mt-1.5 w-px flex-1 bg-[#DDD6C7]"
              />
            )}
          </div>
          <div className="min-w-0 flex-1 rounded-xl border border-[#DDD6C7] bg-[#FEFDFB] p-3 text-left sm:p-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-[#13110F]">
                {post.name}
              </span>
              {post.verified && (
                <VerifiedBadge entityType={post.entityType} size="xs" />
              )}
              <span className="font-mono text-[10px] text-[#766F63]">
                {post.handle} &middot; {post.timeAgo}
              </span>
            </div>
            <p className="mt-2 text-[12.5px] leading-relaxed text-[#2B2825]">
              {post.body}
            </p>
            <div className="mt-2.5 flex items-center gap-4 border-t border-[#EAE3D5] pt-2 font-mono text-[10.5px] text-[#56514B]">
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Heart className="size-3" aria-hidden="true" />
                {post.likes}
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <MessageCircle className="size-3" aria-hidden="true" />
                {post.replies}
              </span>
              <span className="ml-auto inline-flex items-center gap-1 tabular-nums">
                <Eye className="size-3" aria-hidden="true" />
                {post.views}
              </span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );

  const renderHighlightInteractiveLeft = () => (
    <div className="space-y-2.5 rounded-xl border border-[#DDD6C7] bg-[#FEFDFB] p-3.5 font-serif text-[12.5px] leading-[1.58] text-[#2B2825]">
      <div className="flex items-center justify-between border-b border-[#EAE3D5] pb-2 font-mono text-[10px] text-[#56514B]">
        <span className="inline-flex items-center gap-1">
          <Highlighter className="size-3 text-[#B34009]" aria-hidden="true" />
          Tap a sentence to Highlight
        </span>
        <span>{activeQuote.readingTime}</span>
      </div>
      {HIGHLIGHT_QUOTES.map((q) => {
        const selected = q.id === selectedQuoteId;
        return (
          <p key={q.id} className="leading-[1.68]">
            <button
              type="button"
              onClick={() => setSelectedQuoteId(q.id)}
              aria-pressed={selected}
              className="group inline cursor-pointer border-0 bg-transparent p-0 text-left font-inherit text-inherit focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] rounded-[2px]"
            >
              <mark
                className={cn(
                  "box-decoration-clone rounded-[3px] px-1 py-[1px] transition-colors",
                  selected
                    ? "bg-[#FDE68A] font-medium text-[#13110F]"
                    : "bg-[#EAE3D5]/80 text-[#2B2825] group-hover:bg-[#FDE68A]/70",
                )}
              >
                {q.excerpt}
              </mark>
            </button>
          </p>
        );
      })}
    </div>
  );

  const renderFlexCardRight = () => (
    <div className="flex h-full flex-col items-center justify-center gap-4">
      <div
        className={cn(
          "flex aspect-[4/5] w-full max-w-[238px] flex-col justify-between rounded-xl border p-5 shadow-[0_18px_36px_-18px_rgba(19,17,15,0.45)] transition-colors duration-200",
          activeCardStyle.surfaceClass,
        )}
      >
        <div
          className={cn(
            "flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.16em]",
            activeCardStyle.metaClass,
          )}
        >
          <span>Flex Ur Literacy</span>
          <AnzaLogoMark className={cn("size-3.5", activeCardStyle.textClass)} />
        </div>

        <blockquote
          className={cn(
            "my-auto font-serif text-[15.5px] leading-[1.42] tracking-tight",
            quoteAlign === "center" ? "text-center" : "text-left",
            activeCardStyle.textClass,
          )}
        >
          &ldquo;{activeQuote.excerpt}&rdquo;
        </blockquote>

        <div
          className={cn(
            "border-t pt-2.5 text-[10.5px]",
            activeCardStyle.ruleClass,
            quoteAlign === "center" ? "text-center" : "text-left",
          )}
        >
          <p className={cn("font-semibold", activeCardStyle.textClass)}>
            {activeQuote.sourceAuthor}
          </p>
          <p className={cn("truncate text-[10px]", activeCardStyle.metaClass)}>
            {activeQuote.sourceTitle}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5">
          {CARD_THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setCardTheme(t.id)}
              aria-label={`Card theme ${t.label}`}
              aria-pressed={cardTheme === t.id}
              className={cn(
                "inline-flex size-8 cursor-pointer items-center justify-center rounded-full border transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]",
                cardTheme === t.id
                  ? "border-[#13110F] scale-105"
                  : "border-transparent",
              )}
            >
              <span
                className={cn("size-5 rounded-full border", t.swatchClass)}
              />
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-0.5 rounded-md border border-[#DDD6C7] bg-[#FEFDFB] p-0.5">
          <button
            type="button"
            onClick={() => setQuoteAlign("center")}
            aria-label="Align center"
            aria-pressed={quoteAlign === "center"}
            className={cn(
              "inline-flex size-7 cursor-pointer items-center justify-center rounded-[4px]",
              quoteAlign === "center"
                ? "bg-[#13110F] text-[#F6F2E9]"
                : "text-[#56514B]",
            )}
          >
            <AlignCenter className="size-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setQuoteAlign("left")}
            aria-label="Align left"
            aria-pressed={quoteAlign === "left"}
            className={cn(
              "inline-flex size-7 cursor-pointer items-center justify-center rounded-[4px]",
              quoteAlign === "left"
                ? "bg-[#13110F] text-[#F6F2E9]"
                : "text-[#56514B]",
            )}
          >
            <AlignLeft className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );

  const renderBookReaderVisual = () => (
    <div className="flex h-full flex-col justify-center gap-2.5 sm:gap-4">
      <div className="flex items-center gap-3 sm:gap-4">
        {featuredBook && (
          <BookCover
            book={featuredBook}
            decorative
            className="w-[74px] shrink-0 shadow-[0_14px_26px_-10px_rgba(19,17,15,0.42)] sm:w-[104px]"
          />
        )}
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#B34009] sm:text-[10.5px]">
            Official Book Edition
          </p>
          <h4 className="mt-0.5 font-serif text-[15px] font-semibold leading-snug text-[#13110F] line-clamp-2 sm:mt-1 sm:text-base">
            {featuredBook?.title ?? "Curated Digital Book"}
          </h4>
          <p className="mt-0.5 text-xs text-[#56514B]">
            {featuredBook?.author ?? "AnzaBook Press"}
          </p>
          <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-[#DDD6C7] bg-[#FEFDFB] px-2 py-0.5 font-mono text-[10px] text-[#2B2825] sm:mt-2 sm:py-1">
            <ShieldCheck className="size-3 text-[#B34009]" aria-hidden="true" />
            Protected Edition
          </p>
        </div>
      </div>

      <div
        data-theme={readerTheme}
        className="rounded-xl border border-border bg-background p-3 text-foreground transition-colors duration-200 sm:p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 sm:pb-2.5">
          <span className="font-mono text-[10px] text-muted-foreground">
            Chapter 1 Preview
          </span>
          <div className="flex items-center gap-1">
            {(
              [
                { id: "manila", label: "Manila" },
                { id: "sepia", label: "Sepia" },
                { id: "night", label: "Night" },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setReaderTheme(mode.id)}
                aria-pressed={readerTheme === mode.id}
                className={cn(
                  "min-h-7 cursor-pointer rounded-[4px] border px-2 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]",
                  readerTheme === mode.id
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-2 font-serif text-[12px] leading-[1.6] text-foreground/95 line-clamp-3 sm:mt-3 sm:text-[12.5px] sm:leading-[1.68] sm:line-clamp-4">
          {featuredBook?.bulletinExcerpt ||
            featuredBook?.synopsis ||
            "Every chapter renders on calm reading paper with synced positions, Highlight notes, and server-side access protection."}
        </p>
      </div>
    </div>
  );

  const renderCommunityVisual = () => (
    <div className="space-y-3">
      <div className="rounded-xl border border-[#13110F]/15 bg-[#13110F] p-4 text-[#F6F2E9]">
        <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-[#B8B0A3]">
          <span>Flex Ur Literacy</span>
          <AnzaLogoMark className="size-3.5 text-[#F6F2E9]" />
        </div>
        <p className="mt-2.5 font-serif text-lg font-semibold leading-tight text-[#F6F2E9]">
          Reading Session Card
        </p>
        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/15 pt-3 font-mono text-[11px]">
          <div>
            <span className="block text-[9.5px] text-[#B8B0A3]">Format</span>
            <span className="font-semibold text-[#F6F2E9]">Story / Post</span>
          </div>
          <div>
            <span className="block text-[9.5px] text-[#B8B0A3]">Privacy</span>
            <span className="font-semibold text-[#F6F2E9]">Email hidden</span>
          </div>
          <div>
            <span className="block text-[9.5px] text-[#B8B0A3]">Export</span>
            <span className="font-semibold text-[#F06A24]">Ready</span>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[#DDD6C7] bg-[#FEFDFB] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen
              className="size-4 text-[#B34009] shrink-0"
              aria-hidden="true"
            />
            <span className="font-serif text-sm font-semibold text-[#13110F]">
              Nakama Access
            </span>
          </div>
          <span className="rounded-md bg-[#EAE3D5] px-2 py-0.5 font-mono text-[10px] text-[#2B2825]">
            3 / 6 / 12 mo
          </span>
        </div>
        <p className="mt-1.5 text-xs text-[#56514B]">
          Back writers directly and unlock full essays and digital books.
        </p>
      </div>

      <div className="rounded-xl border border-[#DDD6C7] bg-[#FEFDFB] p-3.5">
        <div className="flex items-center gap-2">
          <Calendar
            className="size-4 text-[#B34009] shrink-0"
            aria-hidden="true"
          />
          <span className="font-serif text-sm font-semibold text-[#13110F]">
            Book Circle &amp; Reading Spots
          </span>
        </div>
        <p className="mt-1.5 text-xs text-[#56514B]">
          Capped RSVP events connected to neighborhood reading rooms.
        </p>
      </div>
    </div>
  );

  return (
    <section
      id="story"
      ref={sectionRef}
      data-theme="night"
      className="anza-obsidian-grid scroll-mt-16 relative overflow-x-clip border-b border-[var(--surface-obsidian-rule)] text-[var(--surface-obsidian-ink)]"
    >
      <div className="mx-auto flex min-h-[calc(100svh-4rem)] max-w-7xl flex-col justify-center px-4 py-6 sm:px-6 sm:py-10 lg:min-h-[100svh] lg:px-8 lg:pt-20 lg:pb-10">
        {/* Compact Header Row */}
        <div className="relative z-30 flex items-end justify-between gap-3">
          <div>
            <h2
              className="font-serif font-semibold tracking-[-0.02em] leading-[1.12] text-[var(--surface-obsidian-ink)]"
              style={{ fontSize: "clamp(1.35rem, 2.8vw, 2.45rem)" }}
            >
              Scroll to read the AnzaBook story.
            </h2>
          </div>

          <a
            href="#katalog"
            onClick={(event) => {
              event.preventDefault();
              scrollToLandingSection("katalog", getLenis());
            }}
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md border border-[var(--surface-obsidian-rule)] px-2.5 font-mono text-[10.5px] text-[var(--surface-obsidian-muted)] transition-colors hover:border-white/40 hover:text-[var(--surface-obsidian-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] sm:min-h-10 sm:gap-1.5 sm:px-3.5 sm:text-[11px]"
          >
            <span className="hidden sm:inline">Skip to catalog</span>
            <span className="sm:hidden">Skip</span>
            <ArrowDown className="size-3.5" aria-hidden="true" />
          </a>
        </div>

        {/* DESKTOP (>= 1024px): Scroll-Scrubbed Physical 3D Hardcover Book */}
        <div className="mt-8 hidden flex-col items-center lg:flex">
          <div className="anza-perspective-stage relative flex h-[488px] w-full max-w-[1000px] items-center justify-center">
            <div
              ref={bookWrapRef}
              className="anza-preserve-3d relative h-[472px] w-full max-w-[960px]"
              style={{
                transform: "translate3d(-25%, 0, 0) scale(0.96)",
                willChange: "transform",
              }}
            >
              {/* Static spine shadow under open book */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-5 left-1/2 h-8 w-[88%] -translate-x-1/2 rounded-full bg-black/65 blur-xl"
              />

              {/* Cloth resting boards that appear/recede smoothly as the book opens and closes */}
              <div
                ref={leftBoardRef}
                aria-hidden="true"
                className="pointer-events-none absolute -inset-y-1.5 -left-1.5 right-1/2 rounded-[14px_0_0_14px] border border-white/10 bg-[#221D19] opacity-0"
                style={{ zIndex: 1 }}
              />
              <div
                ref={rightBoardRef}
                aria-hidden="true"
                className="pointer-events-none absolute -inset-y-1.5 left-1/2 -right-1.5 rounded-[0_14px_14px_0] border border-white/10 bg-[#221D19]"
                style={{ zIndex: 1 }}
              />

              {/* Sheet 0: Front Cover -> Inside Front Left Page (Chapter I) */}
              <div
                ref={(el) => {
                  sheetRefs.current[0] = el;
                }}
                className="anza-preserve-3d absolute inset-y-0 left-1/2 right-0 origin-left"
                style={{
                  zIndex: 50,
                  pointerEvents:
                    activeBeat === 0 || activeBeat === 1 ? "auto" : "none",
                }}
              >
                <div className="anza-backface-hidden absolute inset-0">
                  <CoverBoardFace variant="front" />
                </div>
                <div
                  className="anza-backface-hidden absolute inset-0 overflow-hidden rounded-[12px_0_0_12px] border border-[#DDD6C7]"
                  style={{ transform: "rotateY(180deg)" }}
                >
                  <ChapterPageCopy chapterIndex={0} pageNumber="02" />
                </div>
                <div
                  ref={(el) => {
                    shadeRefs.current[0] = el;
                  }}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-black opacity-0"
                />
              </div>

              {/* Sheet 1: Chapter I Right (Story Thread) -> Chapter II Left (Essays & Highlight) */}
              <div
                ref={(el) => {
                  sheetRefs.current[1] = el;
                }}
                className="anza-preserve-3d absolute inset-y-0 left-1/2 right-0 origin-left"
                style={{
                  zIndex: 40,
                  pointerEvents:
                    activeBeat === 1 || activeBeat === 2 ? "auto" : "none",
                }}
              >
                <div className="anza-backface-hidden anza-book-page-right absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[0_12px_12px_0] border border-[#DDD6C7] bg-[#FAF6EE] p-7 text-[#13110F] xl:p-9">
                  <div className="flex items-center justify-between border-b border-[#DDD6C7] pb-3 font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#56514B]">
                    <span>Live Thread Preview</span>
                    <MessageCircle
                      className="size-3.5 text-[#B34009]"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="my-auto">{renderStoriesVisual()}</div>
                  <div className="flex items-center justify-between font-mono text-[10.5px] tabular-nums text-[#766F63]">
                    <span>Short Stories</span>
                    <span>03</span>
                  </div>
                </div>
                <div
                  className="anza-backface-hidden absolute inset-0 overflow-hidden rounded-[12px_0_0_12px] border border-[#DDD6C7]"
                  style={{ transform: "rotateY(180deg)" }}
                >
                  <ChapterPageCopy chapterIndex={1} pageNumber="04">
                    {renderHighlightInteractiveLeft()}
                  </ChapterPageCopy>
                </div>
                <div
                  ref={(el) => {
                    shadeRefs.current[1] = el;
                  }}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-black opacity-0"
                />
              </div>

              {/* Sheet 2: Chapter II Right (Flex Ur Literacy Card) -> Chapter III Left (Digital Books) */}
              <div
                ref={(el) => {
                  sheetRefs.current[2] = el;
                }}
                className="anza-preserve-3d absolute inset-y-0 left-1/2 right-0 origin-left"
                style={{
                  zIndex: 30,
                  pointerEvents:
                    activeBeat === 2 || activeBeat === 3 ? "auto" : "none",
                }}
              >
                <div className="anza-backface-hidden anza-book-page-right absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[0_12px_12px_0] border border-[#DDD6C7] bg-[#FAF6EE] p-7 text-[#13110F] xl:p-9">
                  <div className="flex items-center justify-between border-b border-[#DDD6C7] pb-3 font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#56514B]">
                    <span>Live Quote Export</span>
                    <FileText
                      className="size-3.5 text-[#B34009]"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="my-auto">{renderFlexCardRight()}</div>
                  <div className="flex items-center justify-between font-mono text-[10.5px] tabular-nums text-[#766F63]">
                    <span>Flex Ur Literacy</span>
                    <span>05</span>
                  </div>
                </div>
                <div
                  className="anza-backface-hidden absolute inset-0 overflow-hidden rounded-[12px_0_0_12px] border border-[#DDD6C7]"
                  style={{ transform: "rotateY(180deg)" }}
                >
                  <ChapterPageCopy chapterIndex={2} pageNumber="06" />
                </div>
                <div
                  ref={(el) => {
                    shadeRefs.current[2] = el;
                  }}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-black opacity-0"
                />
              </div>

              {/* Sheet 3: Chapter III Right (Reader Preview) -> Chapter IV Left (Community & Flex) */}
              <div
                ref={(el) => {
                  sheetRefs.current[3] = el;
                }}
                className="anza-preserve-3d absolute inset-y-0 left-1/2 right-0 origin-left"
                style={{
                  zIndex: 20,
                  pointerEvents:
                    activeBeat === 3 || activeBeat === 4 ? "auto" : "none",
                }}
              >
                <div className="anza-backface-hidden anza-book-page-right absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[0_12px_12px_0] border border-[#DDD6C7] bg-[#FAF6EE] p-7 text-[#13110F] xl:p-9">
                  <div className="flex items-center justify-between border-b border-[#DDD6C7] pb-3 font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#56514B]">
                    <span>Reader Themes</span>
                    <BookOpen
                      className="size-3.5 text-[#B34009]"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="my-auto">{renderBookReaderVisual()}</div>
                  <div className="flex items-center justify-between font-mono text-[10.5px] tabular-nums text-[#766F63]">
                    <span>Protected Reader</span>
                    <span>07</span>
                  </div>
                </div>
                <div
                  className="anza-backface-hidden absolute inset-0 overflow-hidden rounded-[12px_0_0_12px] border border-[#DDD6C7]"
                  style={{ transform: "rotateY(180deg)" }}
                >
                  <ChapterPageCopy chapterIndex={3} pageNumber="08" />
                </div>
                <div
                  ref={(el) => {
                    shadeRefs.current[3] = el;
                  }}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-black opacity-0"
                />
              </div>

              {/* Sheet 4: Chapter IV Right (Flex Ur Literacy + Nakama + Events) -> Closing Back Cover */}
              <div
                ref={(el) => {
                  sheetRefs.current[4] = el;
                }}
                className="anza-preserve-3d absolute inset-y-0 left-1/2 right-0 origin-left"
                style={{
                  zIndex: 10,
                  pointerEvents:
                    activeBeat === 4 || activeBeat === 5 ? "auto" : "none",
                }}
              >
                <div className="anza-backface-hidden anza-book-page-right absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[0_12px_12px_0] border border-[#DDD6C7] bg-[#FAF6EE] p-7 text-[#13110F] xl:p-9">
                  <div className="flex items-center justify-between border-b border-[#DDD6C7] pb-3 font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#56514B]">
                    <span>Ecosystem Habit</span>
                    <ShieldCheck
                      className="size-3.5 text-[#B34009]"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="my-auto">{renderCommunityVisual()}</div>
                  <div className="flex items-center justify-between font-mono text-[10.5px] tabular-nums text-[#766F63]">
                    <span>Community</span>
                    <span>09</span>
                  </div>
                </div>
                <div
                  className="anza-backface-hidden absolute inset-0"
                  style={{ transform: "rotateY(180deg)" }}
                >
                  <CoverBoardFace variant="back" spineSide="right" />
                </div>
                <div
                  ref={(el) => {
                    shadeRefs.current[4] = el;
                  }}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-black opacity-0"
                />
              </div>
            </div>
          </div>

          {/* Clickable Chapter Jump Rail */}
          <nav
            aria-label="Book story chapters"
            className="mt-8 flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.03] p-1.5"
          >
            {BEAT_LABELS.map((item) => {
              const active = activeBeat === item.beat;
              return (
                <button
                  key={item.beat}
                  type="button"
                  onClick={() => jumpToBeat(item.beat)}
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "min-h-9 cursor-pointer rounded-lg px-3 font-mono text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]",
                    active
                      ? "bg-[var(--color-accent)] font-semibold text-[#13110F]"
                      : "text-[var(--surface-obsidian-muted)] hover:bg-white/10 hover:text-[var(--surface-obsidian-ink)]",
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* TABLET & MOBILE (< 1024px): Scroll-Driven Stacked Hardcover Folio */}
        <div className="mt-5 flex flex-col items-center lg:hidden">
          <div className="anza-perspective-stage relative mx-auto h-[480px] w-full max-w-[364px] sm:h-[516px] sm:max-w-[430px]">
            {/* Folio Spine Shadow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-4 left-1/2 h-6 w-[86%] -translate-x-1/2 rounded-full bg-black/70 blur-lg"
            />

            {/* Layer 4 (Base Page): Chapter IV Flex Ur Literacy */}
            <div
              className="absolute inset-0 overflow-hidden rounded-[4px_12px_12px_4px] border border-[#DDD6C7] bg-[#FAF6EE] p-4 text-[#13110F] shadow-[0_24px_48px_-20px_rgba(0,0,0,0.8)] sm:p-5"
              style={{
                zIndex: 20,
                pointerEvents: mobileBeat === 4 ? "auto" : "none",
              }}
            >
              <div className="flex h-full flex-col justify-between gap-3">
                <div className="flex items-center justify-between border-b border-[#DDD6C7] pb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[#56514B]">
                  <span>Chapter IV</span>
                  <span>Flex Ur Literacy</span>
                </div>
                <div className="my-auto space-y-3">
                  <h3 className="font-serif text-lg font-semibold leading-snug text-[#13110F] sm:text-xl">
                    {BOOK_STORY_CHAPTERS[3].heading}
                  </h3>
                  {renderCommunityVisual()}
                </div>
                <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-[#766F63]">
                  <span>Community</span>
                  <span>04 / 04</span>
                </div>
              </div>
            </div>

            {/* Layer 3: Chapter III Digital Books */}
            <div
              ref={(el) => {
                mobileSheetRefs.current[3] = el;
              }}
              className="absolute inset-0 origin-left overflow-hidden rounded-[4px_12px_12px_4px] border border-[#DDD6C7] bg-[#FAF6EE] p-4 text-[#13110F] shadow-[0_20px_44px_-20px_rgba(0,0,0,0.7)] sm:p-5"
              style={{
                zIndex: 30,
                willChange: "transform, opacity",
                pointerEvents: mobileBeat === 3 ? "auto" : "none",
              }}
            >
              <div className="flex h-full flex-col justify-between gap-3">
                <div className="flex items-center justify-between border-b border-[#DDD6C7] pb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[#56514B]">
                  <span>Chapter III</span>
                  <span>Digital Books</span>
                </div>
                <div className="my-auto space-y-3">
                  <h3 className="font-serif text-lg font-semibold leading-snug text-[#13110F] sm:text-xl">
                    {BOOK_STORY_CHAPTERS[2].heading}
                  </h3>
                  {renderBookReaderVisual()}
                </div>
                <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-[#766F63]">
                  <span>Protected Reader</span>
                  <span>03 / 04</span>
                </div>
              </div>
              <div
                ref={(el) => {
                  mobileShadeRefs.current[3] = el;
                }}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-black opacity-0"
              />
            </div>

            {/* Layer 2: Chapter II Articles & Highlight */}
            <div
              ref={(el) => {
                mobileSheetRefs.current[2] = el;
              }}
              className="absolute inset-0 origin-left overflow-hidden rounded-[4px_12px_12px_4px] border border-[#DDD6C7] bg-[#FAF6EE] p-3.5 text-[#13110F] shadow-[0_20px_44px_-20px_rgba(0,0,0,0.7)] sm:p-5"
              style={{
                zIndex: 40,
                willChange: "transform, opacity",
                pointerEvents: mobileBeat === 2 ? "auto" : "none",
              }}
            >
              <div className="flex h-full flex-col justify-between gap-2">
                <div className="flex items-center justify-between border-b border-[#DDD6C7] pb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[#56514B]">
                  <span>Chapter II</span>
                  <span>Articles &amp; Highlight</span>
                </div>
                <div className="my-auto space-y-2.5">
                  <h3 className="font-serif text-[16px] font-semibold leading-tight text-[#13110F] sm:text-lg">
                    Shape essays worth highlighting.
                  </h3>
                  {renderHighlightInteractiveLeft()}
                  <div className="flex flex-col items-center gap-2 pt-0.5">
                    <div
                      className={cn(
                        "flex w-full max-w-[260px] flex-col justify-between rounded-xl border px-4 py-3 shadow-[0_14px_28px_-16px_rgba(19,17,15,0.45)] transition-colors duration-200",
                        activeCardStyle.surfaceClass,
                      )}
                    >
                      <div
                        className={cn(
                          "flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.14em]",
                          activeCardStyle.metaClass,
                        )}
                      >
                        <span>Flex Ur Literacy</span>
                        <AnzaLogoMark className="size-3" />
                      </div>
                      <p
                        className={cn(
                          "my-2 font-serif text-[12.5px] leading-[1.4]",
                          quoteAlign === "center" ? "text-center" : "text-left",
                          activeCardStyle.textClass,
                        )}
                      >
                        &ldquo;{activeQuote.excerpt}&rdquo;
                      </p>
                      <div
                        className={cn(
                          "flex items-center justify-between border-t pt-1.5 font-mono text-[9px]",
                          activeCardStyle.ruleClass,
                          activeCardStyle.metaClass,
                        )}
                      >
                        <span>{activeQuote.sourceAuthor}</span>
                        <span>AnzaBook</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="flex items-center gap-1">
                        {CARD_THEMES.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setCardTheme(t.id)}
                            aria-label={`Card theme ${t.label}`}
                            aria-pressed={cardTheme === t.id}
                            className={cn(
                              "inline-flex size-8 cursor-pointer items-center justify-center rounded-full border",
                              cardTheme === t.id
                                ? "border-[#13110F]"
                                : "border-transparent",
                            )}
                          >
                            <span
                              className={cn(
                                "size-4 rounded-full border",
                                t.swatchClass,
                              )}
                            />
                          </button>
                        ))}
                      </div>
                      <div className="inline-flex items-center gap-0.5 rounded-md border border-[#DDD6C7] bg-[#FEFDFB] p-0.5">
                        <button
                          type="button"
                          onClick={() => setQuoteAlign("center")}
                          aria-label="Align center"
                          aria-pressed={quoteAlign === "center"}
                          className={cn(
                            "inline-flex size-7 cursor-pointer items-center justify-center rounded-[4px]",
                            quoteAlign === "center"
                              ? "bg-[#13110F] text-[#F6F2E9]"
                              : "text-[#56514B]",
                          )}
                        >
                          <AlignCenter
                            className="size-3.5"
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuoteAlign("left")}
                          aria-label="Align left"
                          aria-pressed={quoteAlign === "left"}
                          className={cn(
                            "inline-flex size-7 cursor-pointer items-center justify-center rounded-[4px]",
                            quoteAlign === "left"
                              ? "bg-[#13110F] text-[#F6F2E9]"
                              : "text-[#56514B]",
                          )}
                        >
                          <AlignLeft className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-[#766F63]">
                  <span>Flex Ur Literacy</span>
                  <span>02 / 04</span>
                </div>
              </div>
              <div
                ref={(el) => {
                  mobileShadeRefs.current[2] = el;
                }}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-black opacity-0"
              />
            </div>

            {/* Layer 1: Chapter I Stories */}
            <div
              ref={(el) => {
                mobileSheetRefs.current[1] = el;
              }}
              className="absolute inset-0 origin-left overflow-hidden rounded-[4px_12px_12px_4px] border border-[#DDD6C7] bg-[#FAF6EE] p-4 text-[#13110F] shadow-[0_20px_44px_-20px_rgba(0,0,0,0.7)] sm:p-5"
              style={{
                zIndex: 50,
                willChange: "transform, opacity",
                pointerEvents: mobileBeat === 1 ? "auto" : "none",
              }}
            >
              <div className="flex h-full flex-col justify-between gap-3">
                <div className="flex items-center justify-between border-b border-[#DDD6C7] pb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[#56514B]">
                  <span>Chapter I</span>
                  <span>Stories</span>
                </div>
                <div className="my-auto space-y-3">
                  <h3 className="font-serif text-lg font-semibold leading-snug text-[#13110F] sm:text-xl">
                    {BOOK_STORY_CHAPTERS[0].heading}
                  </h3>
                  {renderStoriesVisual()}
                </div>
                <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-[#766F63]">
                  <span>Short Stories</span>
                  <span>01 / 04</span>
                </div>
              </div>
              <div
                ref={(el) => {
                  mobileShadeRefs.current[1] = el;
                }}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-black opacity-0"
              />
            </div>

            {/* Layer 0: Hardcover Front Cover */}
            <div
              ref={(el) => {
                mobileSheetRefs.current[0] = el;
              }}
              className="absolute inset-0 origin-left"
              style={{
                zIndex: 60,
                willChange: "transform, opacity",
                pointerEvents: mobileBeat === 0 ? "auto" : "none",
              }}
            >
              <CoverBoardFace variant="front" />
              <div
                ref={(el) => {
                  mobileShadeRefs.current[0] = el;
                }}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-black opacity-0"
              />
            </div>

            {/* Layer 5: Closing Back Cover swings shut over Chapter IV */}
            <div
              ref={mobileCloseRef}
              className="absolute inset-0 origin-left opacity-0"
              style={{
                zIndex: 70,
                willChange: "transform, opacity",
                transform: "translate3d(0, 0, 0) rotateY(-124deg)",
                pointerEvents: mobileBeat === 5 ? "auto" : "none",
              }}
            >
              <CoverBoardFace variant="back" spineSide="left" />
            </div>
          </div>

          {/* Compact Scroll-Driven Chapter Indicator Strip (tappable jump targets) */}
          <nav
            aria-label="Book story chapters"
            className="mt-5 flex flex-wrap items-center justify-center gap-1 rounded-xl border border-white/12 bg-white/[0.04] p-1"
          >
            {MOBILE_BEAT_LABELS.map((item) => {
              const active = mobileBeat === item.beat;
              return (
                <button
                  key={item.beat}
                  type="button"
                  onClick={() => jumpToMobileBeat(item.beat)}
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "min-h-10 min-w-[44px] cursor-pointer rounded-lg px-2.5 font-mono text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]",
                    active
                      ? "bg-[var(--color-accent)] font-semibold text-[#13110F]"
                      : "text-[var(--surface-obsidian-muted)] hover:bg-white/10 hover:text-[var(--surface-obsidian-ink)]",
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      </div>
    </section>
  );
}
