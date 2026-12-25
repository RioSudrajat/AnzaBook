import { useEffect, useRef, type PointerEvent } from "react";
import { Heart, MessageCircle } from "lucide-react";
import type { BookSummaryDto } from "@starter/shared/types";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { VerifiedBadge } from "@/components/profile/verified-badge";
import { BookCover } from "@/features/books/components/book-cover";

type HeroEcosystemStageProps = {
  book?: BookSummaryDto;
};

export function HeroEcosystemStage({ book }: HeroEcosystemStageProps) {
  const bookRef = useRef<HTMLDivElement>(null);
  const satOneRef = useRef<HTMLDivElement>(null);
  const satTwoRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotionRef.current = mql.matches;
    const handleChange = (event: MediaQueryListEvent) => {
      reducedMotionRef.current = event.matches;
      if (event.matches) {
        bookRef.current?.style.setProperty("--hero-rx", "6deg");
        bookRef.current?.style.setProperty("--hero-ry", "-20deg");
        satOneRef.current?.style.setProperty("transform", "translate3d(0,0,0)");
        satTwoRef.current?.style.setProperty("transform", "translate3d(0,0,0)");
      }
    };
    mql.addEventListener("change", handleChange);
    return () => {
      mql.removeEventListener("change", handleChange);
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
      }
    };
  }, []);

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (reducedMotionRef.current || event.pointerType !== "mouse") return;
    const el = bookRef.current;
    if (!el) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;

    if (frameRef.current !== null)
      window.cancelAnimationFrame(frameRef.current);
    frameRef.current = window.requestAnimationFrame(() => {
      const ry = -20 + px * 12;
      const rx = 6 - py * 8;
      el.style.setProperty("--hero-ry", `${ry.toFixed(2)}deg`);
      el.style.setProperty("--hero-rx", `${rx.toFixed(2)}deg`);
      satOneRef.current?.style.setProperty(
        "transform",
        `translate3d(${(px * 10).toFixed(1)}px, ${(py * 8).toFixed(1)}px, 0)`,
      );
      satTwoRef.current?.style.setProperty(
        "transform",
        `translate3d(${(px * -12).toFixed(1)}px, ${(py * -9).toFixed(1)}px, 0)`,
      );
    });
  };

  const handlePointerLeave = () => {
    if (frameRef.current !== null)
      window.cancelAnimationFrame(frameRef.current);
    bookRef.current?.style.setProperty("--hero-ry", "-20deg");
    bookRef.current?.style.setProperty("--hero-rx", "6deg");
    satOneRef.current?.style.setProperty("transform", "translate3d(0,0,0)");
    satTwoRef.current?.style.setProperty("transform", "translate3d(0,0,0)");
  };

  if (!book) return null;

  return (
    <div
      role="region"
      aria-label="Panggung Ekosistem AnzaBook"
      className="relative w-full"
    >
      {/* Desktop (>= 1024px): physically correct CSS 3D hardcover volume + separate foreground UI layer */}
      <div
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className="hidden lg:flex relative min-h-[430px] w-full items-center justify-center py-6"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-12 bottom-9 h-12 rounded-full bg-black/18 blur-2xl dark:bg-black/55"
        />

        {/* Isolated 3D scene solely for the book geometry */}
        <div className="anza-perspective-stage relative z-10 flex h-[360px] w-[360px] items-center justify-center">
          <div
            ref={bookRef}
            className="anza-preserve-3d relative h-[328px] w-[228px] transition-transform duration-300 ease-out motion-reduce:transition-none"
            style={
              {
                "--hero-rx": "6deg",
                "--hero-ry": "-20deg",
                transform: "rotateX(var(--hero-rx)) rotateY(var(--hero-ry))",
              } as React.CSSProperties
            }
          >
            {/* Front cover plane: BookCover strictly as a leaf element */}
            <div
              className="absolute inset-0"
              style={{ transform: "translateZ(15px)" }}
            >
              <BookCover
                book={book}
                imageLoading="eager"
                imageFetchPriority="high"
                className="size-full shadow-[0_26px_48px_-20px_rgba(19,17,15,0.45)]"
              />
            </div>

            {/* Right page-block fore-edge extending backward toward -Z */}
            <div
              aria-hidden="true"
              className="absolute inset-y-[4px] right-0 w-[30px] origin-right border-y border-r border-black/15"
              style={{
                transform: "translateZ(15px) rotateY(-90deg)",
                backgroundImage:
                  "repeating-linear-gradient(to right, #EFE8DA 0px, #EFE8DA 2px, #DCD2C0 2px, #DCD2C0 3px)",
              }}
            />

            {/* Left hardcover spine extending backward toward -Z */}
            <div
              aria-hidden="true"
              className="absolute inset-y-0 left-0 w-[30px] origin-left rounded-l-[2px]"
              style={{
                transform: "translateZ(15px) rotateY(90deg)",
                backgroundColor: book.coverColor || "#221D1A",
                filter: "brightness(0.72)",
              }}
            />

            {/* Top paper-block edge extending backward toward -Z */}
            <div
              aria-hidden="true"
              className="absolute inset-x-[4px] top-0 h-[30px] origin-top border border-black/10"
              style={{
                transform: "translateZ(15px) rotateX(-90deg)",
                backgroundColor: "#EAE1D1",
              }}
            />

            {/* Back cover plane */}
            <div
              aria-hidden="true"
              className="absolute inset-0 rounded-[4px]"
              style={{
                transform: "translateZ(-15px)",
                backgroundColor: book.coverColor || "#1B1714",
                filter: "brightness(0.62)",
              }}
            />
          </div>
        </div>

        {/* Separate 2D foreground overlay layer so satellite cards never clip into 3D planes */}
        <div
          ref={satOneRef}
          className="absolute left-0 top-5 z-20 w-[206px] rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3.5 text-left shadow-[0_18px_36px_-14px_rgba(19,17,15,0.26)] transition-transform duration-300 ease-out motion-reduce:transition-none"
        >
          <div className="flex items-center gap-2">
            <EntityAvatar name="Nadia Prasetya" size="xs" />
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <span className="truncate text-xs font-semibold text-foreground">
                  Nadia
                </span>
                <VerifiedBadge entityType="author" size="xs" />
              </div>
              <span className="block font-mono text-[10px] text-muted-foreground">
                Cerita singkat
              </span>
            </div>
          </div>
          <p className="mt-2.5 text-[11.5px] leading-snug text-foreground/90">
            Bab pembuka buku ini terasa hidup saat dibahas bareng.
          </p>
          <div className="mt-2.5 flex items-center gap-3 font-mono text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Heart className="size-3" aria-hidden="true" />
              42
            </span>
            <span className="inline-flex items-center gap-1">
              <MessageCircle className="size-3" aria-hidden="true" />9
            </span>
          </div>
        </div>

        <div
          ref={satTwoRef}
          className="absolute bottom-5 right-0 z-20 w-[206px] rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3.5 text-left shadow-[0_18px_36px_-14px_rgba(19,17,15,0.26)] transition-transform duration-300 ease-out motion-reduce:transition-none"
        >
          <p className="font-serif text-[12px] leading-relaxed text-foreground">
            <mark className="rounded-[3px] bg-[var(--highlight-paper-yellow)] px-1 py-0.5 text-foreground">
              Satu kalimat bagus
            </mark>{" "}
            bertahan lebih lama saat punya teman bercakap.
          </p>
          <div className="mt-2.5 flex items-center justify-between border-t border-[var(--color-rule)] pt-2 font-mono text-[10px] text-muted-foreground">
            <span>Stabilo</span>
            <span className="font-semibold text-[var(--color-accent-text)]">
              Siap bagikan
            </span>
          </div>
        </div>
      </div>

      {/* Tablet & Mobile (< 1024px): crisp flat 2D composition (no preserve-3d blur) */}
      <div className="flex lg:hidden items-center justify-center gap-4 sm:gap-7 pt-2 pb-1">
        <div className="relative w-[132px] shrink-0 sm:w-[168px]">
          <BookCover
            book={book}
            imageLoading="eager"
            imageFetchPriority="high"
            className="w-full shadow-[0_16px_32px_-12px_rgba(19,17,15,0.34)]"
          />
        </div>

        <div className="flex min-w-0 max-w-[230px] flex-col gap-2.5 sm:max-w-[270px]">
          <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3 text-left shadow-xs">
            <div className="flex items-center gap-2">
              <EntityAvatar name="Nadia Prasetya" size="xs" />
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <span className="truncate text-xs font-semibold text-foreground">
                    Nadia
                  </span>
                  <VerifiedBadge entityType="author" size="xs" />
                </div>
                <span className="block font-mono text-[10px] text-muted-foreground">
                  Cerita &amp; diskusi
                </span>
              </div>
            </div>
            <p className="mt-2 text-xs leading-snug text-foreground/90">
              Mulai dari catatan pendek, lanjut ke esai dan buku utuh.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 py-2.5 text-left shadow-xs">
            <p className="font-serif text-xs leading-relaxed text-foreground">
              <mark className="rounded-[3px] bg-[var(--highlight-paper-yellow)] px-1 py-0.5 text-foreground">
                Stabilo kalimat favorit
              </mark>{" "}
              lalu bagikan sebagai kartu kutipan rapi.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
