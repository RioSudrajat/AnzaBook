import {
  ChevronRight,
  Maximize2,
  Minimize2,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { BookHighlightDto } from "@starter/shared/types";
import { Button } from "@/components/ui/button";

type HighlightsSidebarProps = {
  isOpen: boolean;
  onClose: () => void;
  highlights: BookHighlightDto[];
  allChapters: {
    id: string;
    chapterNumber: number;
    title: string;
  }[];
  headerTitle?: string;
  showChapter?: boolean;
  emptyDescription?: string;
  shareButtonLabel?: string;
  onSelectHighlight: (h: BookHighlightDto) => void;
  onFlexHighlight: (h: BookHighlightDto) => void;
  onDeleteHighlight?: (id: string) => void;
  focusedHighlightId?: string | null;
};

export function HighlightsSidebar({
  isOpen,
  onClose,
  highlights,
  allChapters,
  headerTitle = "Highlights",
  showChapter = true,
  emptyDescription = "Pilih teks di dalam naskah untuk memunculkan warna stabilo dan menyimpannya ke catatan.",
  shareButtonLabel = "Bagikan / Post",
  onSelectHighlight,
  onFlexHighlight,
  onDeleteHighlight,
  focusedHighlightId,
}: HighlightsSidebarProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !focusedHighlightId) return;
    const item = document.getElementById(
      `sidebar-highlight-${focusedHighlightId}`,
    );
    item?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [isOpen, focusedHighlightId]);

  if (!isOpen) return null;

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    } catch {
      return dateStr;
    }
  };

  const getChapterTitle = (chapterNum: number) => {
    const chap = allChapters.find((c) => c.chapterNumber === chapterNum);
    return chap ? chap.title : `Chapter ${chapterNum}`;
  };

  const getColorClasses = (color: string) => {
    switch (color) {
      case "green":
        return "bg-emerald-500/12 border-emerald-600/35 text-foreground dark:bg-emerald-950/30 dark:border-emerald-500/35";
      case "coral":
        return "bg-rose-500/12 border-rose-600/35 text-foreground dark:bg-rose-950/30 dark:border-rose-500/35";
      case "blue":
        return "bg-sky-500/12 border-sky-600/35 text-foreground dark:bg-sky-950/30 dark:border-sky-500/35";
      case "yellow":
      default:
        return "bg-amber-500/12 border-amber-600/35 text-foreground dark:bg-[#383321]/60 dark:border-[#6B5E38]/50";
    }
  };

  return (
    <aside
      aria-label="Panel Highlights"
      className={`fixed right-0 top-0 bottom-0 z-50 bg-card/95 text-card-foreground border-l border-border backdrop-blur-md flex flex-col shadow-2xl transition-all duration-300 ${
        isExpanded ? "w-full max-w-xl" : "w-full sm:w-[420px]"
      }`}
    >
      {/* Top Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-border">
        <div className="flex items-center gap-2">
          <h2 className="font-serif text-lg font-bold text-foreground">
            {headerTitle} ({highlights.length})
          </h2>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="min-h-10 min-w-10 inline-flex items-center justify-center text-muted-foreground hover:text-foreground rounded-[6px] hover:bg-muted transition-colors cursor-pointer"
            title={isExpanded ? "Perkecil Panel" : "Perluas Panel"}
            aria-label={isExpanded ? "Perkecil Panel" : "Perluas Panel"}
          >
            {isExpanded ? (
              <Minimize2 className="size-4" />
            ) : (
              <Maximize2 className="size-4" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 min-w-10 inline-flex items-center justify-center text-muted-foreground hover:text-foreground rounded-[6px] hover:bg-muted transition-colors cursor-pointer"
            title="Tutup Panel Highlights"
            aria-label="Tutup Panel Highlights"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      {/* List of Highlights */}
      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
        {highlights.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground space-y-3">
            <div className="size-10 rounded-full bg-muted mx-auto flex items-center justify-center text-muted-foreground">
              <Share2 className="size-5" />
            </div>
            <p className="font-serif text-sm text-foreground">
              Belum ada kutipan yang distabilo.
            </p>
            <p className="text-xs font-mono text-muted-foreground max-w-xs mx-auto">
              {emptyDescription}
            </p>
          </div>
        ) : (
          highlights.map((h, idx) => {
            const chapTitle = getChapterTitle(h.chapterNumber);
            const colorClass = getColorClasses(h.color);

            return (
              <div
                key={h.id}
                id={`sidebar-highlight-${h.id}`}
                className="flex items-start gap-3.5 group animate-in fade-in slide-in-from-right-2 duration-200"
              >
                {/* Index Number Badge */}
                <span className="font-mono text-sm font-bold text-muted-foreground pt-0.5 shrink-0 select-none">
                  {idx + 1}
                </span>

                <div className="flex-1 min-w-0 space-y-2">
                  {/* Chapter Link */}
                  {showChapter && (
                    <button
                      type="button"
                      onClick={() => onSelectHighlight(h)}
                      className="w-full text-left text-xs font-mono text-muted-foreground hover:text-foreground flex items-center justify-between gap-1 group/btn transition-colors cursor-pointer"
                    >
                      <span className="truncate">
                        Chapter {h.chapterNumber} &bull; {chapTitle}
                      </span>
                      <ChevronRight className="size-3.5 opacity-60 group-hover/btn:translate-x-0.5 group-hover/btn:opacity-100 transition-all shrink-0" />
                    </button>
                  )}

                  {/* Rounded quote card */}
                  <div
                    onClick={() => onSelectHighlight(h)}
                    className={`p-4 rounded-[10px] border cursor-pointer transition-all hover:brightness-105 shadow-sm space-y-2 ${colorClass} ${
                      focusedHighlightId === h.id
                        ? "ring-2 ring-[var(--color-accent)] ring-offset-2 ring-offset-card"
                        : ""
                    }`}
                  >
                    <p className="font-serif text-xs sm:text-[13px] leading-relaxed whitespace-pre-line">
                      &ldquo;{h.selectedText}&rdquo;
                    </p>

                    {h.note && (
                      <p className="text-xs font-sans opacity-85 pt-2 border-t border-current/15">
                        {h.note}
                      </p>
                    )}
                  </div>

                  {/* Footer Row: Date & Action Buttons (Flex, Delete) */}
                  <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground pt-0.5 px-0.5">
                    <span>{formatDate(h.createdAt)}</span>

                    <div className="flex items-center gap-1.5">
                      {onDeleteHighlight && (
                        <button
                          type="button"
                          onClick={() => onDeleteHighlight(h.id)}
                          className="min-h-8 min-w-8 inline-flex items-center justify-center rounded-md hover:text-destructive opacity-70 hover:opacity-100 transition-colors cursor-pointer"
                          title="Hapus Stabilo"
                          aria-label="Hapus Stabilo"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}

                      <Button
                        type="button"
                        size="xs"
                        variant="secondary"
                        onClick={() => onFlexHighlight(h)}
                        className={`h-8 px-2.5 text-[11px] font-mono gap-1.5 border rounded-[6px] cursor-pointer ${
                          h.isPosted
                            ? "bg-emerald-500/15 border-emerald-600/40 text-emerald-700 dark:text-emerald-300 font-semibold hover:bg-emerald-500/25"
                            : "bg-muted/70 hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)] text-foreground border-border"
                        }`}
                        title="Buka composer untuk bagikan kartu atau post kutipan ke feed"
                      >
                        <Share2 className="size-3" />
                        <span>
                          {h.isPosted ? "Dipost · Bagikan" : shareButtonLabel}
                        </span>
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
