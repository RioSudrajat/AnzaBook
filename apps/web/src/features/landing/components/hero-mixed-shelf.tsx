import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { FileText, MessageCircle } from "lucide-react";
import type { BookSummaryDto } from "@starter/shared/types";
import { AnzaLogoMark } from "@/components/brand";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { VerifiedBadge } from "@/components/profile/verified-badge";
import { BookCover } from "@/features/books/components/book-cover";
import {
  HERO_ARTICLE_ITEMS,
  HERO_STORY_ITEMS,
  type ShelfArticleItem,
  type ShelfStoryItem,
} from "@/features/landing/data/landing-content";
import { cn } from "@/lib/utils";

type ShelfEntry =
  | { kind: "book"; id: string; book: BookSummaryDto; heightClass: string }
  | ShelfStoryItem
  | ShelfArticleItem;

const BOOK_HEIGHTS = [
  "w-[168px] sm:w-[186px]",
  "w-[156px] sm:w-[172px]",
  "w-[176px] sm:w-[196px]",
  "w-[162px] sm:w-[178px]",
  "w-[172px] sm:w-[190px]",
];

function ShelfBracket({ side }: { side: "left" | "right" }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "anza-shelf-bracket pointer-events-none absolute top-full -mt-px",
        side === "left"
          ? "left-[17%] sm:left-[20%] lg:left-[22%]"
          : "right-[17%] sm:right-[20%] lg:right-[22%]",
      )}
    >
      <svg
        width="44"
        height="34"
        viewBox="0 0 44 34"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-[28px] w-[36px] sm:h-[34px] sm:w-[44px]"
      >
        {/* Subtle cast wall shadow falling down-right from bracket */}
        <path
          d="M3 0H41V4.5H27L26.5 31H17.5L17 4.5H3V0Z"
          fill="#000000"
          opacity="0.16"
          transform="translate(2, 2)"
        />
        {/* Clean flat steel mounting strap tucked under the shelf */}
        <rect
          x="2"
          y="0"
          width="40"
          height="4.5"
          rx="0.75"
          fill="currentColor"
        />
        {/* Center forged flat-bar vertical wall arm */}
        <rect
          x="16"
          y="3.5"
          width="12"
          height="28.5"
          rx="1.5"
          fill="currentColor"
        />
        {/* Subtle brushed highlight along the top bevel */}
        <rect x="2" y="0" width="40" height="1" fill="#FFFFFF" opacity="0.22" />
        {/* Twin angled gusset shoulders */}
        <path
          d="M5 4.5L16.5 19V11.5L10.5 4.5H5Z"
          fill="currentColor"
          opacity="0.9"
        />
        <path
          d="M39 4.5L27.5 19V11.5L33.5 4.5H39Z"
          fill="currentColor"
          opacity="0.9"
        />
        {/* Recessed matte screw heads */}
        <circle cx="22" cy="11.5" r="1.4" fill="#000000" opacity="0.38" />
        <circle cx="22" cy="24.5" r="1.4" fill="#000000" opacity="0.38" />
        <circle cx="21.7" cy="11.2" r="0.6" fill="#FFFFFF" opacity="0.22" />
        <circle cx="21.7" cy="24.2" r="0.6" fill="#FFFFFF" opacity="0.22" />
      </svg>
    </div>
  );
}

type HeroMixedShelfProps = {
  books: BookSummaryDto[];
};

function StoryShelfCard({ item }: { item: ShelfStoryItem }) {
  return (
    <Link
      to="/app"
      search={{ tab: "home" }}
      className={cn(
        "group relative flex w-[184px] shrink-0 flex-col justify-between rounded-[4px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 text-left shadow-[0_14px_26px_-14px_rgba(19,17,15,0.38)] transition-transform duration-200 hover:-translate-y-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] sm:w-[208px]",
        item.heightClass,
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--color-rule)] pb-2.5">
        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          <MessageCircle
            className="size-3 text-[var(--color-accent-text)]"
            aria-hidden="true"
          />
          {item.meta}
        </span>
        <AnzaLogoMark className="size-3.5 text-foreground/80" />
      </div>

      <p className="my-auto font-serif text-[13.5px] leading-[1.48] text-foreground line-clamp-5 sm:text-[14.5px]">
        &ldquo;{item.excerpt}&rdquo;
      </p>

      <div className="flex items-center gap-2 border-t border-[var(--color-rule)] pt-2.5">
        <EntityAvatar name={item.name} size="xs" />
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <span className="truncate text-xs font-semibold text-foreground">
              {item.name}
            </span>
            {item.verified && (
              <VerifiedBadge entityType={item.entityType} size="xs" />
            )}
          </div>
          <span className="block truncate font-mono text-[10px] text-muted-foreground">
            {item.handle}
          </span>
        </div>
      </div>
    </Link>
  );
}

function ArticleShelfCard({ item }: { item: ShelfArticleItem }) {
  const isObsidian = item.tone === "obsidian";
  return (
    <Link
      to="/app"
      search={{ tab: "explore", scope: "articles" }}
      data-theme={isObsidian ? "night" : undefined}
      className={cn(
        "group relative flex w-[186px] shrink-0 flex-col justify-between rounded-[4px] border p-4 text-left shadow-[0_14px_26px_-14px_rgba(19,17,15,0.4)] transition-transform duration-200 hover:-translate-y-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] sm:w-[214px]",
        item.heightClass,
        isObsidian
          ? "border-white/15 bg-[var(--surface-obsidian)] text-[var(--surface-obsidian-ink)]"
          : "border-[var(--color-rule)] bg-[#EFE9DC] text-[#13110F]",
      )}
    >
      <div
        className={cn(
          "flex items-center justify-between gap-2 border-b pb-2.5 font-mono text-[10px] uppercase tracking-wider",
          isObsidian
            ? "border-white/15 text-[var(--surface-obsidian-muted)]"
            : "border-[#13110F]/12 text-[#56514B]",
        )}
      >
        <span className="inline-flex items-center gap-1.5">
          <FileText
            className="size-3 text-[var(--color-accent)]"
            aria-hidden="true"
          />
          Article
        </span>
        <span>{item.readTime}</span>
      </div>

      <div className="my-auto space-y-2.5">
        <h3
          className={cn(
            "font-serif text-[15px] font-semibold leading-[1.24] tracking-tight sm:text-[16.5px]",
            isObsidian
              ? "text-[var(--surface-obsidian-ink)]"
              : "text-[#13110F]",
          )}
        >
          {item.title}
        </h3>
        <p
          className={cn(
            "rounded-[3px] px-2 py-1 font-serif text-[11.5px] leading-snug",
            isObsidian
              ? "bg-[var(--color-accent)]/20 text-[#F6F2E9]"
              : "bg-[#FDE68A]/85 text-[#1C1917]",
          )}
        >
          {item.highlightLine}
        </p>
      </div>

      <div
        className={cn(
          "flex items-center justify-between border-t pt-2.5 font-mono text-[10.5px]",
          isObsidian
            ? "border-white/15 text-[var(--surface-obsidian-muted)]"
            : "border-[#13110F]/12 text-[#56514B]",
        )}
      >
        <span className="truncate">{item.author}</span>
        <AnzaLogoMark
          className={cn(
            "size-3.5 shrink-0",
            isObsidian ? "text-[#F6F2E9]" : "text-[#13110F]",
          )}
        />
      </div>
    </Link>
  );
}

export function HeroMixedShelf({ books }: HeroMixedShelfProps) {
  // Interleave real books, short stories, and article posts into one cohesive gallery rail
  const entries = useMemo<ShelfEntry[]>(() => {
    const pickedBooks = books.slice(0, 6);
    const rail: ShelfEntry[] = [];
    const maxLen = Math.max(
      pickedBooks.length,
      HERO_STORY_ITEMS.length,
      HERO_ARTICLE_ITEMS.length,
    );
    for (let i = 0; i < maxLen; i++) {
      if (pickedBooks[i]) {
        rail.push({
          kind: "book",
          id: `book-${pickedBooks[i].id}`,
          book: pickedBooks[i],
          heightClass: BOOK_HEIGHTS[i % BOOK_HEIGHTS.length],
        });
      }
      if (i % 2 === 0 && HERO_STORY_ITEMS[i / 2]) {
        rail.push(HERO_STORY_ITEMS[i / 2]);
      }
      if (i % 2 === 1 && HERO_ARTICLE_ITEMS[(i - 1) / 2]) {
        rail.push(HERO_ARTICLE_ITEMS[(i - 1) / 2]);
      }
    }
    return rail;
  }, [books]);

  if (entries.length === 0) return null;

  const renderItem = (entry: ShelfEntry, keySuffix: string) => {
    if (entry.kind === "book") {
      return (
        <Link
          key={`${entry.id}-${keySuffix}`}
          to="/books/$slug"
          params={{ slug: entry.book.slug }}
          aria-label={`Open book ${entry.book.title}`}
          className="group block shrink-0 transition-transform duration-200 hover:-translate-y-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-focus)] rounded-[4px]"
        >
          <BookCover
            book={entry.book}
            decorative
            imageLoading={keySuffix === "a" ? "eager" : "lazy"}
            imageFetchPriority={
              keySuffix === "a" && entry.book === books[0] ? "high" : undefined
            }
            className={cn(
              entry.heightClass,
              "shadow-[0_14px_26px_-12px_rgba(19,17,15,0.44)]",
            )}
          />
        </Link>
      );
    }
    if (entry.kind === "story") {
      return <StoryShelfCard key={`${entry.id}-${keySuffix}`} item={entry} />;
    }
    return <ArticleShelfCard key={`${entry.id}-${keySuffix}`} item={entry} />;
  };

  return (
    <div
      role="region"
      aria-label="AnzaBook Showcase Shelf"
      className="relative w-full pb-11 pt-2 sm:pb-14 sm:pt-3"
    >
      {/* Items rest directly onto the top perspective surface of the shelf */}
      <div className="anza-shelf-viewport relative z-10 -mb-[10px] overflow-x-clip sm:-mb-[13px]">
        {/* Soft horizontal edge fades so entering/exiting works glide naturally */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-20 w-8 bg-linear-to-r from-[var(--color-paper)] to-transparent sm:w-20"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-20 w-8 bg-linear-to-l from-[var(--color-paper)] to-transparent sm:w-20"
        />

        <div className="anza-shelf-track items-end gap-4 px-2 pb-0 sm:gap-6">
          <div className="flex items-end gap-4 sm:gap-6">
            {entries.map((entry) => renderItem(entry, "a"))}
          </div>
          <div className="flex items-end gap-4 sm:gap-6" aria-hidden="true">
            {entries.map((entry) => renderItem(entry, "b"))}
          </div>
        </div>
      </div>

      {/* 3D Architectural floating shelf (receding top plane + crisp front fascia + 2 steel brackets) */}
      <div
        aria-hidden="true"
        className="relative z-0 mx-auto max-w-[1440px] px-3 sm:px-6 lg:px-8"
      >
        <div className="anza-shelf-surface w-full" />
        <div className="anza-shelf-front relative w-full rounded-b-[2px]">
          <ShelfBracket side="left" />
          <ShelfBracket side="right" />
        </div>
      </div>
    </div>
  );
}
