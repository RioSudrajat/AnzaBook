import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import {
  AlignCenter,
  AlignLeft,
  ArrowRight,
  BookOpen,
  Eye,
  FileText,
  Heart,
  Highlighter,
  MessageCircle,
} from "lucide-react";
import type { BookSummaryDto } from "@starter/shared/types";
import { AnzaLogoMark } from "@/components/brand";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { VerifiedBadge } from "@/components/profile/verified-badge";
import { Button } from "@/components/ui/button";
import { BookCover } from "@/features/books/components/book-cover";
import {
  HIGHLIGHT_QUOTES,
  SAMPLE_STORIES,
  type EcosystemTabId,
} from "@/features/landing/data/landing-content";
import { cn } from "@/lib/utils";

type EcosystemPreviewSectionProps = {
  featuredBook?: BookSummaryDto;
};

type CardThemeId = "obsidian" | "tangerine" | "manila";
type ReaderPreviewTheme = "manila" | "sepia" | "night";

const TABS: {
  id: EcosystemTabId;
  label: string;
  shortLabel: string;
  summary: string;
  icon: typeof MessageCircle;
}[] = [
  {
    id: "stories",
    label: "Cerita Singkat",
    shortLabel: "Cerita",
    summary:
      "Catatan harian dan opini literasi pendek untuk memantik diskusi terbuka antar pembaca.",
    icon: MessageCircle,
  },
  {
    id: "articles",
    label: "Artikel & Stabilo",
    shortLabel: "Artikel",
    summary:
      "Esai panjang bebas gangguan lengkap dengan stabilo kalimat dan pratinjau kartu kutipan.",
    icon: Highlighter,
  },
  {
    id: "books",
    label: "Buku Digital",
    shortLabel: "Buku",
    summary:
      "Pembeda utama AnzaBook: buku resmi berbab dengan tiga tema baca nyaman yang menyatu dengan linimasa.",
    icon: BookOpen,
  },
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
    label: "Gelap",
    swatchClass: "bg-[#1A1613] border-black/20",
    surfaceClass:
      "bg-[radial-gradient(circle_at_20%_15%,#3B2D23_0%,#14110F_78%)] border-white/15",
    textClass: "text-[#F6F2E9]",
    metaClass: "text-[#C7BEB0]",
    ruleClass: "border-white/15",
  },
  {
    id: "tangerine",
    label: "Tangerine",
    swatchClass: "bg-[#F06A24] border-[#C95216]",
    surfaceClass: "bg-[#F06A24] border-[#D45716]",
    textClass: "text-[#13110F]",
    metaClass: "text-[#2E241E]",
    ruleClass: "border-[#13110F]/20",
  },
  {
    id: "manila",
    label: "Manila",
    swatchClass: "bg-[#F6F2E9] border-[#CFC6B4]",
    surfaceClass: "bg-[#F6F2E9] border-[#DDD6C7]",
    textClass: "text-[#13110F]",
    metaClass: "text-[#56514B]",
    ruleClass: "border-[#DDD6C7]",
  },
];

export function EcosystemPreviewSection({
  featuredBook,
}: EcosystemPreviewSectionProps) {
  const [activeTab, setActiveTab] = useState<EcosystemTabId>("stories");
  const [selectedQuoteId, setSelectedQuoteId] = useState(
    HIGHLIGHT_QUOTES[0].id,
  );
  const [cardTheme, setCardTheme] = useState<CardThemeId>("obsidian");
  const [quoteAlign, setQuoteAlign] = useState<"center" | "left">("center");
  const [readerTheme, setReaderTheme] = useState<ReaderPreviewTheme>("manila");

  const activeTabMeta = TABS.find((tab) => tab.id === activeTab) ?? TABS[0];
  const activeQuote =
    HIGHLIGHT_QUOTES.find((item) => item.id === selectedQuoteId) ??
    HIGHLIGHT_QUOTES[0];
  const activeCardStyle =
    CARD_THEMES.find((item) => item.id === cardTheme) ?? CARD_THEMES[0];

  return (
    <section
      id="ekosistem"
      className="scroll-mt-20 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] py-16 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2
            className="font-serif font-semibold tracking-[-0.02em] leading-[1.15] text-foreground"
            style={{ fontSize: "clamp(1.75rem, 3vw, 2.75rem)" }}
          >
            Tiga format baca dan tulis, menyatu dalam satu ruang.
          </h2>
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">
            Coba langsung bagaimana percakapan singkat, esai dengan stabilo
            kutipan, dan buku digital resmi saling terhubung tanpa berpindah
            aplikasi.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10 items-start">
          {/* Tab Switcher */}
          <div className="lg:col-span-4">
            <div
              role="tablist"
              aria-label="Pilih format ekosistem AnzaBook"
              className="grid grid-cols-3 gap-2 lg:flex lg:flex-col lg:gap-2.5"
            >
              {TABS.map((tab) => {
                const isSelected = tab.id === activeTab;
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`ecosystem-tab-${tab.id}`}
                    aria-selected={isSelected}
                    aria-controls={`ecosystem-panel-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "relative flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 py-2.5 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] sm:gap-2 sm:px-4 lg:w-full lg:flex-col lg:items-start lg:justify-start lg:gap-1.5 lg:p-4 lg:text-left",
                      isSelected
                        ? "border-transparent bg-[var(--color-paper)] text-foreground"
                        : "border-[var(--color-rule)] bg-transparent text-muted-foreground hover:bg-[var(--color-paper)]/60 hover:text-foreground",
                    )}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="ecosystem-active-tab"
                        transition={{
                          type: "spring",
                          stiffness: 420,
                          damping: 34,
                        }}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-lg border border-foreground/20 shadow-xs"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-1.5 text-xs font-semibold text-foreground sm:gap-2 sm:text-sm">
                      <Icon
                        className={cn(
                          "size-4 shrink-0",
                          isSelected
                            ? "text-[var(--color-accent-text)]"
                            : "text-muted-foreground",
                        )}
                        aria-hidden="true"
                      />
                      <span className="sm:hidden">{tab.shortLabel}</span>
                      <span className="hidden sm:inline">{tab.label}</span>
                    </span>
                    <span className="relative z-10 hidden text-xs leading-relaxed text-muted-foreground lg:block">
                      {tab.summary}
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="mt-3 text-sm leading-relaxed text-muted-foreground lg:hidden">
              {activeTabMeta.summary}
            </p>
          </div>

          {/* Interactive App-Frame (fixed min-height on desktop to protect scroll geometry below) */}
          <div className="lg:col-span-8">
            <div className="overflow-hidden rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper)] shadow-[0_18px_38px_-22px_rgba(19,17,15,0.28)] lg:min-h-[468px] flex flex-col">
              {/* App-Frame Chrome Header */}
              <div className="flex items-center justify-between gap-3 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3 sm:px-5">
                <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
                  <AnzaLogoMark className="size-4 text-foreground" />
                  <span className="font-medium text-foreground">
                    {activeTabMeta.label}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-muted-foreground">
                  Pratinjau interaktif
                </span>
              </div>

              {/* Panel 1: Cerita Singkat */}
              {activeTab === "stories" && (
                <div
                  role="tabpanel"
                  id="ecosystem-panel-stories"
                  aria-labelledby="ecosystem-tab-stories"
                  className="flex flex-1 flex-col justify-between p-4 sm:p-6"
                >
                  <div className="space-y-4">
                    {SAMPLE_STORIES.map((story) => (
                      <article
                        key={story.id}
                        className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <EntityAvatar name={story.name} size="sm" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1">
                                <span className="truncate text-sm font-semibold text-foreground">
                                  {story.name}
                                </span>
                                {story.verified && (
                                  <VerifiedBadge
                                    entityType={story.entityType}
                                    size="xs"
                                  />
                                )}
                              </div>
                              <p className="truncate font-mono text-[11px] text-muted-foreground">
                                {story.handle} &middot; {story.timeAgo}
                              </p>
                            </div>
                          </div>
                          <span className="shrink-0 rounded-md bg-[var(--color-paper-3)] px-2 py-0.5 font-mono text-[11px] text-foreground/80">
                            {story.topic}
                          </span>
                        </div>

                        <p className="mt-3 text-sm leading-relaxed text-foreground/90">
                          {story.body}
                        </p>

                        <div className="mt-3.5 flex flex-wrap items-center gap-4 border-t border-[var(--color-rule)] pt-3 font-mono text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5 tabular-nums">
                            <Heart className="size-3.5" aria-hidden="true" />
                            {story.likes}
                          </span>
                          <span className="inline-flex items-center gap-1.5 tabular-nums">
                            <MessageCircle
                              className="size-3.5"
                              aria-hidden="true"
                            />
                            {story.replies}
                          </span>
                          <span className="ml-auto inline-flex items-center gap-1.5 tabular-nums">
                            <Eye className="size-3.5" aria-hidden="true" />
                            {story.views}
                          </span>
                        </div>
                      </article>
                    ))}
                  </div>

                  <div className="mt-6 flex flex-col items-start justify-between gap-3 border-t border-[var(--color-rule)] pt-4 sm:flex-row sm:items-center">
                    <p className="text-xs text-muted-foreground">
                      Tampilan ilustrasi percakapan di linimasa AnzaBook.
                    </p>
                    <Button asChild size="sm" className="w-full sm:w-auto">
                      <Link to="/app" search={{ tab: "home" }}>
                        <span>Buka Linimasa</span>
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                </div>
              )}

              {/* Panel 2: Artikel & Lab Stabilo */}
              {activeTab === "articles" && (
                <div
                  role="tabpanel"
                  id="ecosystem-panel-articles"
                  aria-labelledby="ecosystem-tab-articles"
                  className="grid flex-1 grid-cols-1 gap-6 p-4 sm:p-6 md:grid-cols-12 md:items-center"
                >
                  {/* Quote Card Preview (first on mobile so visual feedback is instant) */}
                  <div className="order-1 md:order-2 md:col-span-5 flex flex-col items-center">
                    <div
                      className={cn(
                        "flex aspect-[4/5] w-full max-w-[260px] flex-col justify-between rounded-xl border p-5 shadow-[0_18px_36px_-18px_rgba(19,17,15,0.42)] transition-colors duration-200",
                        activeCardStyle.surfaceClass,
                      )}
                    >
                      <div
                        className={cn(
                          "flex items-center justify-between font-mono text-[10px] uppercase tracking-wider",
                          activeCardStyle.metaClass,
                        )}
                      >
                        <span>Kutipan AnzaBook</span>
                        <AnzaLogoMark
                          className={cn("size-3.5", activeCardStyle.textClass)}
                        />
                      </div>

                      <blockquote
                        className={cn(
                          "my-auto font-serif text-[16px] leading-[1.45] tracking-tight",
                          quoteAlign === "center" ? "text-center" : "text-left",
                          activeCardStyle.textClass,
                        )}
                      >
                        &ldquo;{activeQuote.excerpt}&rdquo;
                      </blockquote>

                      <div
                        className={cn(
                          "border-t pt-3 text-[11px]",
                          activeCardStyle.ruleClass,
                          quoteAlign === "center" ? "text-center" : "text-left",
                        )}
                      >
                        <p
                          className={cn(
                            "font-semibold leading-snug",
                            activeCardStyle.textClass,
                          )}
                        >
                          {activeQuote.sourceAuthor}
                        </p>
                        <p
                          className={cn(
                            "truncate text-[10.5px]",
                            activeCardStyle.metaClass,
                          )}
                        >
                          {activeQuote.sourceTitle}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Interactive Mini Reader & Controls */}
                  <div className="order-2 md:order-1 md:col-span-7 space-y-4">
                    <div className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5">
                      <div className="flex items-center justify-between gap-2 text-xs font-mono text-muted-foreground pb-3 border-b border-[var(--color-rule)]">
                        <span className="inline-flex items-center gap-1.5">
                          <FileText className="size-3.5" aria-hidden="true" />
                          Esai Pilihan
                        </span>
                        <span>{activeQuote.readingTime}</span>
                      </div>

                      <h3 className="mt-3 font-serif text-lg font-semibold text-foreground leading-snug">
                        {activeQuote.sourceTitle}
                      </h3>

                      <div className="mt-3 space-y-3 font-serif text-sm leading-relaxed text-foreground/90">
                        {HIGHLIGHT_QUOTES.map((item) => {
                          const isSelected = item.id === selectedQuoteId;
                          return (
                            <p key={item.id}>
                              <span>{item.contextBefore}</span>
                              <button
                                type="button"
                                onClick={() => setSelectedQuoteId(item.id)}
                                aria-pressed={isSelected}
                                className={cn(
                                  "cursor-pointer rounded-[3px] px-1 py-0.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]",
                                  isSelected
                                    ? "bg-[var(--highlight-paper-yellow)] text-foreground font-medium"
                                    : "bg-[var(--color-paper-3)]/70 text-foreground/85 hover:bg-[var(--highlight-paper-yellow)]/60",
                                )}
                              >
                                {item.excerpt}
                              </button>
                              <span>{item.contextAfter}</span>
                            </p>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono text-muted-foreground">
                          Latar:
                        </span>
                        {CARD_THEMES.map((theme) => {
                          const active = cardTheme === theme.id;
                          return (
                            <button
                              key={theme.id}
                              type="button"
                              onClick={() => setCardTheme(theme.id)}
                              aria-label={`Pilih latar kartu ${theme.label}`}
                              aria-pressed={active}
                              className={cn(
                                "inline-flex size-10 cursor-pointer items-center justify-center rounded-full border transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]",
                                active
                                  ? "border-foreground scale-105"
                                  : "border-transparent hover:scale-105",
                              )}
                            >
                              <span
                                className={cn(
                                  "size-6 rounded-full border",
                                  theme.swatchClass,
                                )}
                              />
                            </button>
                          );
                        })}
                      </div>

                      <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-1">
                        <button
                          type="button"
                          onClick={() => setQuoteAlign("center")}
                          aria-label="Rata tengah"
                          aria-pressed={quoteAlign === "center"}
                          className={cn(
                            "inline-flex size-9 cursor-pointer items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]",
                            quoteAlign === "center"
                              ? "bg-foreground text-background"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <AlignCenter className="size-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuoteAlign("left")}
                          aria-label="Rata kiri"
                          aria-pressed={quoteAlign === "left"}
                          className={cn(
                            "inline-flex size-9 cursor-pointer items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]",
                            quoteAlign === "left"
                              ? "bg-foreground text-background"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <AlignLeft className="size-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-muted-foreground">
                      Ketuk kalimat berwarna di atas untuk mengubah isi kartu
                      kutipan tanpa menyertakan data pribadi pembaca.
                    </p>
                  </div>
                </div>
              )}

              {/* Panel 3: Buku Digital Resmi */}
              {activeTab === "books" && (
                <div
                  role="tabpanel"
                  id="ecosystem-panel-books"
                  aria-labelledby="ecosystem-tab-books"
                  className="grid flex-1 grid-cols-1 gap-6 p-4 sm:p-6 md:grid-cols-12 md:items-center"
                >
                  <div className="md:col-span-4 flex flex-col items-center text-center">
                    {featuredBook && (
                      <>
                        <BookCover
                          book={featuredBook}
                          className="w-[144px] sm:w-[164px] shadow-[0_16px_32px_-12px_rgba(19,17,15,0.34)]"
                        />
                        <h3 className="mt-3 font-serif text-base font-semibold text-foreground line-clamp-2">
                          {featuredBook.title}
                        </h3>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {featuredBook.author}
                        </p>
                      </>
                    )}
                  </div>

                  <div className="md:col-span-8 space-y-4">
                    <div
                      data-theme={readerTheme}
                      className="rounded-xl border border-border bg-background p-5 text-foreground transition-colors duration-200"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                        <span className="font-mono text-[11px] text-muted-foreground">
                          Bab 1 &middot; Pratinjau Bacaan
                        </span>
                        <div className="flex items-center gap-1.5">
                          {(
                            [
                              { id: "manila", label: "Manila" },
                              { id: "sepia", label: "Sepia" },
                              { id: "night", label: "Malam" },
                            ] as const
                          ).map((mode) => (
                            <button
                              key={mode.id}
                              type="button"
                              onClick={() => setReaderTheme(mode.id)}
                              aria-pressed={readerTheme === mode.id}
                              className={cn(
                                "min-h-8 cursor-pointer rounded-md border px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]",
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

                      <p className="mt-4 font-serif text-[15px] leading-[1.75] text-foreground/95 line-clamp-5">
                        {featuredBook?.bulletinExcerpt ||
                          featuredBook?.synopsis ||
                          "Setiap bab disusun untuk sesi membaca panjang yang tenang, lengkap dengan sinkronisasi posisi terakhir, catatan pinggir, dan perlindungan hak cipta bagi penulis."}
                      </p>
                    </div>

                    {featuredBook && (
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                        <span className="font-mono text-xs text-muted-foreground">
                          {featuredBook.pageCount} halaman &middot;{" "}
                          {featuredBook.readingMinutes} mnt baca
                        </span>
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="w-full sm:w-auto"
                          >
                            <Link
                              to="/books/$slug"
                              params={{ slug: featuredBook.slug }}
                            >
                              Detail Buku
                            </Link>
                          </Button>
                          <Button
                            asChild
                            size="sm"
                            className="w-full sm:w-auto"
                          >
                            <Link
                              to="/read/$slug"
                              params={{ slug: featuredBook.slug }}
                              search={{ chapter: 1 }}
                            >
                              <span>Baca Bab 1</span>
                              <ArrowRight
                                className="size-3.5"
                                aria-hidden="true"
                              />
                            </Link>
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
