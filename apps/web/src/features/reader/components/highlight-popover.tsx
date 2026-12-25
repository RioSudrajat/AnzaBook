import { useEffect, useRef, useState } from "react";
import { MessageSquare, Share2 } from "lucide-react";
import { stripZeroWidthCharacters } from "@starter/shared/drm-steganography";
import type { HighlightColor } from "@starter/shared/types";

type HighlightPopoverProps = {
  containerRef: React.RefObject<HTMLDivElement | null>;
  hideNote?: boolean;
  shareLabel?: string;
  onSaveHighlight: (data: {
    selectedText: string;
    color: HighlightColor;
    note?: string;
    chapterNumber?: number;
    paragraphIndex?: number;
    openComposer?: boolean;
    selectionRange?: Range | null;
  }) => Promise<void>;
};

export function HighlightPopover({
  containerRef,
  hideNote = false,
  shareLabel = "Bagikan / Post",
  onSaveHighlight,
}: HighlightPopoverProps) {
  const [selectedText, setSelectedText] = useState("");
  const [selectedChapterNumber, setSelectedChapterNumber] = useState<
    number | undefined
  >(undefined);
  const [selectedParagraphIndex, setSelectedParagraphIndex] = useState<
    number | undefined
  >(undefined);
  const [position, setPosition] = useState<{
    x: number;
    y: number;
    placement: "above" | "docked-bottom";
  } | null>(null);
  const [note, setNote] = useState("");
  const [showNoteInput, setShowNoteInput] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const popoverRef = useRef<HTMLDivElement>(null);
  const selectedRangeRef = useRef<Range | null>(null);

  useEffect(() => {
    let selectionTimer: ReturnType<typeof setTimeout> | null = null;

    const inspectSelection = () => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed) {
        return;
      }

      const text = stripZeroWidthCharacters(selection.toString()).trim();
      if (text.length < 2) {
        return;
      }

      // Check if selection is within the reader container
      if (
        containerRef.current &&
        !containerRef.current.contains(selection.anchorNode)
      ) {
        return;
      }

      // Detect chapter number and paragraph index from the DOM hierarchy
      let detectedChapter: number | undefined;
      let detectedParagraph: number | undefined;
      let node: Node | null = selection.anchorNode;
      while (node) {
        if (node instanceof HTMLElement) {
          if (
            detectedParagraph === undefined &&
            node.dataset.readerParagraph !== undefined
          ) {
            const pNum = parseInt(node.dataset.readerParagraph, 10);
            if (!isNaN(pNum)) {
              detectedParagraph = pNum;
            }
          }
          if (
            detectedChapter === undefined &&
            node.dataset.chapterNumber !== undefined
          ) {
            const num = parseInt(node.dataset.chapterNumber, 10);
            if (!isNaN(num)) {
              detectedChapter = num;
            }
          }
          if (
            detectedChapter !== undefined &&
            detectedParagraph !== undefined
          ) {
            break;
          }
        }
        node = node.parentNode;
      }

      if (selection.rangeCount === 0) return;
      const range = selection.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      const viewportWidth =
        typeof window !== "undefined" ? window.innerWidth : 390;
      const viewportHeight =
        typeof window !== "undefined" ? window.innerHeight : 844;
      const safeMarginX = Math.min(136, Math.floor(viewportWidth / 2) - 12);
      const clampedX = Math.min(
        Math.max(safeMarginX, rect.left + rect.width / 2),
        Math.max(safeMarginX, viewportWidth - safeMarginX),
      );
      const isCoarsePointer =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(pointer: coarse)").matches;
      const maxAboveY = Math.max(120, viewportHeight - 88);
      const clampedY = Math.min(maxAboveY, Math.max(120, rect.top - 10));

      selectedRangeRef.current = range.cloneRange();
      setSelectedText(text);
      setSelectedChapterNumber(detectedChapter);
      setSelectedParagraphIndex(detectedParagraph);
      setPosition({
        x: clampedX,
        y: clampedY,
        placement: isCoarsePointer ? "docked-bottom" : "above",
      });
    };

    const scheduleInspect = (delayMs: number) => {
      if (selectionTimer) clearTimeout(selectionTimer);
      selectionTimer = setTimeout(inspectSelection, delayMs);
    };

    const handlePointerEnd = () => scheduleInspect(50);
    const handleSelectionChange = () => scheduleInspect(120);

    const handleOutsideStart = (e: MouseEvent | TouchEvent) => {
      if (popoverRef.current && popoverRef.current.contains(e.target as Node)) {
        return;
      }
      selectedRangeRef.current = null;
      setPosition(null);
      setShowNoteInput(false);
      setNote("");
    };

    document.addEventListener("mouseup", handlePointerEnd);
    document.addEventListener("touchend", handlePointerEnd);
    document.addEventListener("selectionchange", handleSelectionChange);
    document.addEventListener("mousedown", handleOutsideStart);
    document.addEventListener("touchstart", handleOutsideStart, {
      passive: true,
    });

    return () => {
      if (selectionTimer) clearTimeout(selectionTimer);
      document.removeEventListener("mouseup", handlePointerEnd);
      document.removeEventListener("touchend", handlePointerEnd);
      document.removeEventListener("selectionchange", handleSelectionChange);
      document.removeEventListener("mousedown", handleOutsideStart);
      document.removeEventListener("touchstart", handleOutsideStart);
    };
  }, [containerRef]);

  if (!position || !selectedText) return null;

  const handlePickColor = async (
    color: HighlightColor,
    openComposer = false,
  ) => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await onSaveHighlight({
        selectedText,
        color,
        note: note.trim() || undefined,
        chapterNumber: selectedChapterNumber,
        paragraphIndex: selectedParagraphIndex,
        openComposer,
        selectionRange: selectedRangeRef.current?.cloneRange() ?? null,
      });
      selectedRangeRef.current = null;
      setPosition(null);
      setShowNoteInput(false);
      setNote("");
      window.getSelection()?.removeAllRanges();
    } finally {
      setIsSaving(false);
    }
  };

  const colors: { id: HighlightColor; bg: string; label: string }[] = [
    {
      id: "yellow",
      bg: "bg-amber-400 hover:bg-amber-300 ring-amber-500",
      label: "Kuning",
    },
    {
      id: "green",
      bg: "bg-emerald-400 hover:bg-emerald-300 ring-emerald-500",
      label: "Hijau",
    },
    {
      id: "coral",
      bg: "bg-rose-400 hover:bg-rose-300 ring-rose-500",
      label: "Karang",
    },
    {
      id: "blue",
      bg: "bg-sky-400 hover:bg-sky-300 ring-sky-500",
      label: "Biru",
    },
  ];

  const isDockedBottom = position.placement === "docked-bottom";

  return (
    <div
      ref={popoverRef}
      style={
        isDockedBottom
          ? undefined
          : {
              left: `${position.x}px`,
              top: `${position.y}px`,
              transform: "translate(-50%, -100%)",
            }
      }
      className={
        isDockedBottom
          ? "fixed inset-x-3 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 mx-auto max-w-sm bg-[#1C1917] text-[#EDE8DF] border border-white/15 rounded-2xl p-2.5 shadow-2xl flex flex-col-reverse gap-2 select-none [-webkit-touch-callout:none] animate-in fade-in slide-in-from-bottom-2 duration-150"
          : "fixed z-50 bg-[#1C1917] text-[#EDE8DF] border border-white/15 rounded-[12px] p-2 shadow-2xl flex flex-col gap-2 min-w-[200px] select-none [-webkit-touch-callout:none] animate-in fade-in zoom-in-95 duration-100"
      }
    >
      <div className="flex items-center justify-between gap-3 px-1">
        {/* Color Palette (Clicking directly highlights and saves) */}
        <div className="flex items-center gap-2.5">
          {colors.map((c) => (
            <button
              key={c.id}
              type="button"
              disabled={isSaving}
              onClick={() => handlePickColor(c.id)}
              className={`${isDockedBottom ? "size-8" : "size-6"} rounded-full ${c.bg} transition-all duration-150 hover:scale-110 active:scale-95 shadow-sm focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-white cursor-pointer`}
              title={`Stabilo ${c.label}`}
              aria-label={`Stabilo ${c.label}`}
            />
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {/* Note button */}
          {!hideNote && (
            <button
              type="button"
              onClick={() => setShowNoteInput(!showNoteInput)}
              className={`${isDockedBottom ? "min-h-10 min-w-10 inline-flex items-center justify-center" : "p-1.5"} rounded-lg text-xs transition-colors cursor-pointer ${
                showNoteInput
                  ? "bg-white/20 text-white"
                  : "text-white/70 hover:text-white hover:bg-white/10"
              }`}
              title="Tambah Catatan Pribadi"
              aria-label="Tambah Catatan Pribadi"
            >
              <MessageSquare className="size-4" />
            </button>
          )}

          {/* Quick Share / Post Composer */}
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handlePickColor("yellow", true)}
            className={`inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-accent)] ${isDockedBottom ? "min-h-10 px-3 text-xs" : "px-2 py-1 text-[11px]"} font-semibold text-[var(--color-accent-ink)] transition-colors hover:brightness-95 disabled:opacity-50 cursor-pointer`}
            title="Simpan stabilo lalu buka dialog bagikan kutipan"
          >
            <Share2 className="size-3.5" />
            <span>{shareLabel}</span>
          </button>
        </div>
      </div>

      {/* Note input field if toggled */}
      {showNoteInput && (
        <div
          className={`${isDockedBottom ? "pb-2 border-b" : "pt-1.5 border-t"} border-white/10 px-1`}
        >
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Tulis catatan kecil..."
            className="w-full text-xs bg-white/5 border border-white/15 rounded-lg px-3 py-2 text-white placeholder:text-white/40 focus:outline-none focus:border-amber-400"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                handlePickColor("yellow");
              }
            }}
          />
        </div>
      )}
    </div>
  );
}
