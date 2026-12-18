import { useEffect, useState, type MouseEventHandler } from "react";
import {
  Check,
  Eye,
  Headphones,
  Languages,
  Lock,
  Moon,
  MoreHorizontal,
  MoveRight,
  PenTool,
  Save,
  Send,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Sun,
  Type,
  Unlock,
  X,
} from "lucide-react";
import { AnzaLogoMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { FlagIcon } from "@/components/ui/flag-icon";
import {
  IosArrowLeft,
  IosHighlighter,
  IosList,
  IosShare,
} from "@/components/ui/ios-icons";

export type ReaderTheme = "manila" | "sepia" | "night";
export type ReaderFont = "serif" | "sans" | "dyslexia";
export type LanguageView = "id" | "en" | "split";
export type ReadingLayout = "scroll" | "slide";

type ReaderToolbarProps = {
  bookTitle: string;
  readingLayout: ReadingLayout;
  onReadingLayoutChange: (l: ReadingLayout) => void;
  languageView: LanguageView;
  onLanguageViewChange: (l: LanguageView) => void;
  theme: ReaderTheme;
  onThemeChange: (t: ReaderTheme) => void;
  fontFamily: ReaderFont;
  onFontFamilyChange: (f: ReaderFont) => void;
  fontSize: number;
  onFontSizeChange: (s: number) => void;
  currentChapter: number;
  currentPage?: number;
  allChapters: {
    id: string;
    chapterNumber: number;
    title: string;
    isSample: boolean;
  }[];
  onSelectChapter: (ch: number) => void;
  onFinishSession?: () => void;
  onExit: () => void;
  isSaving: boolean;
  isAudioOpen?: boolean;
  onToggleAudio?: () => void;
  isDrmEnabled?: boolean;
  onToggleDrm?: () => void;
  isHighlightsOpen?: boolean;
  onToggleHighlights?: () => void;
  highlightCount?: number;
  onShare?: MouseEventHandler<HTMLButtonElement>;
  isAuthorOrPublisher?: boolean;
  editMode?: "preview" | "edit";
  onEditModeChange?: (mode: "preview" | "edit") => void;
  showPreviewLockToggle?: boolean;
  previewLockState?: "unlocked" | "locked";
  onPreviewLockStateChange?: (state: "unlocked" | "locked") => void;
  previewLockNote?: string | null;
  onSaveDraft?: () => void;
  onSubmitDraft?: () => void;
  submitDraftLabel?: string;
  isSavingDraft?: boolean;
  draftSaveStatus?: "idle" | "saving" | "saved" | "error";
  hasUnsavedChanges?: boolean;
  onMenuOpenChange?: (isOpen: boolean) => void;
};

export function ReaderToolbar({
  bookTitle,
  readingLayout,
  onReadingLayoutChange,
  languageView,
  onLanguageViewChange,
  theme,
  onThemeChange,
  fontFamily,
  onFontFamilyChange,
  fontSize,
  onFontSizeChange,
  currentChapter,
  currentPage,
  allChapters,
  onSelectChapter,
  onExit,
  isSaving,
  isAudioOpen,
  onToggleAudio,
  isDrmEnabled = false,
  onToggleDrm,
  isHighlightsOpen = false,
  onToggleHighlights,
  highlightCount = 0,
  onShare,
  isAuthorOrPublisher = false,
  editMode = "preview",
  onEditModeChange,
  showPreviewLockToggle = false,
  previewLockState = "unlocked",
  onPreviewLockStateChange,
  previewLockNote,
  onSaveDraft,
  onSubmitDraft,
  submitDraftLabel = "Ajukan Naskah",
  isSavingDraft = false,
  draftSaveStatus = "idle",
  hasUnsavedChanges = false,
  onMenuOpenChange,
}: ReaderToolbarProps) {
  const [activeMenu, setActiveMenu] = useState<
    "settings" | "toc" | "language" | "more" | null
  >(null);

  const isSettingsOpen = activeMenu === "settings";
  const isTocOpen = activeMenu === "toc";
  const isLanguageOpen = activeMenu === "language";
  const isMoreOpen = activeMenu === "more";

  const setMenu = (next: "settings" | "toc" | "language" | "more" | null) => {
    setActiveMenu(next);
    onMenuOpenChange?.(next !== null);
  };

  const toggleMenu = (target: "settings" | "toc" | "language" | "more") => {
    const next = activeMenu === target ? null : target;
    setMenu(next);
  };

  useEffect(() => {
    if (!activeMenu) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setActiveMenu(null);
        onMenuOpenChange?.(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeMenu, onMenuOpenChange]);

  const isSlideMode = readingLayout === "slide";
  const displayBookTitle = bookTitle.trim();

  return (
    <header
      className={`w-full px-2 sm:px-4 py-1.5 md:py-2 transition-colors ${
        isSlideMode ? "pointer-events-none" : ""
      }`}
    >
      {/* Mobile Single-Row Compact Toolbar (< md) */}
      <div
        role="toolbar"
        aria-label="Kontrol pembaca"
        className={`flex md:hidden items-center justify-between gap-1.5 min-h-11 ${
          isSlideMode ? "pointer-events-auto" : ""
        }`}
      >
        <div className="flex items-center gap-1 min-w-0 flex-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onExit}
            disabled={isSaving}
            className="min-h-11 min-w-11 shrink-0 p-1 rounded-full hover:bg-muted/60"
            aria-label="Kembali"
          >
            <IosArrowLeft className="size-4" aria-hidden="true" />
          </Button>

          <div className="min-w-0 flex-1">
            <h1 className="font-serif text-[13px] font-bold text-foreground truncate leading-tight">
              {displayBookTitle || (
                <span className="italic text-muted-foreground font-normal">
                  Naskah Tanpa Judul
                </span>
              )}
            </h1>
            <div className="flex items-center gap-1 whitespace-nowrap text-[10px] font-mono text-muted-foreground tabular-nums">
              <span>
                Ch {currentChapter}/{allChapters.length}
              </span>
              {currentPage !== undefined && editMode === "edit" && (
                <>
                  <span>&bull;</span>
                  <span>Hal. {currentPage}</span>
                </>
              )}
              <span>&bull;</span>
              <span>{isSlideMode ? "Slide" : "Scroll"}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isAuthorOrPublisher && editMode === "edit" && onSaveDraft && (
            <button
              type="button"
              onClick={onSaveDraft}
              disabled={isSavingDraft}
              className={`min-h-11 min-w-11 px-2.5 text-[11px] font-mono rounded-full border transition-all inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] ${
                draftSaveStatus === "error"
                  ? "border-[var(--color-error)]/70 bg-[var(--color-error-soft)] text-[var(--color-ink)]"
                  : "border-border/80 bg-background hover:bg-muted text-foreground"
              }`}
              aria-label={
                isSavingDraft || draftSaveStatus === "saving"
                  ? "Menyimpan draf"
                  : draftSaveStatus === "saved" && !hasUnsavedChanges
                    ? "Draf tersimpan"
                    : "Simpan draf"
              }
              title="Simpan Draf Naskah (Ctrl+S)"
            >
              {draftSaveStatus === "saved" && !hasUnsavedChanges ? (
                <Check
                  className="size-3.5 text-[var(--color-green)]"
                  aria-hidden="true"
                />
              ) : (
                <Save className="size-3.5" aria-hidden="true" />
              )}
              <span className="hidden min-[400px]:inline">
                {isSavingDraft || draftSaveStatus === "saving"
                  ? "..."
                  : draftSaveStatus === "saved" && !hasUnsavedChanges
                    ? "Tersimpan"
                    : "Simpan"}
              </span>
              {hasUnsavedChanges &&
                !isSavingDraft &&
                draftSaveStatus !== "saving" && (
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-[var(--color-accent)]"
                  />
                )}
            </button>
          )}

          <div className="inline-flex items-center rounded-full border border-border/50 bg-muted/60 p-0.5">
            <button
              type="button"
              onClick={() => toggleMenu("toc")}
              className={`size-10 min-h-11 min-w-11 rounded-full flex items-center justify-center transition-all ${
                isTocOpen
                  ? "bg-background text-foreground shadow-xs font-bold"
                  : "text-muted-foreground hover:text-foreground hover:bg-background/50"
              }`}
              title="Daftar Chapter"
              aria-label="Daftar Chapter"
              aria-expanded={isTocOpen}
            >
              <IosList className="size-4" />
            </button>

            <button
              type="button"
              onClick={() => toggleMenu("settings")}
              className={`size-10 min-h-11 min-w-11 rounded-full flex items-center justify-center transition-all ${
                isSettingsOpen
                  ? "bg-background text-foreground shadow-xs font-bold"
                  : "text-muted-foreground hover:text-foreground hover:bg-background/50"
              }`}
              title="Pengaturan Tipografi"
              aria-label="Pengaturan Tipografi dan Tampilan"
              aria-expanded={isSettingsOpen}
            >
              <span className="font-serif font-bold text-xs leading-none">
                Aa
              </span>
            </button>

            <button
              type="button"
              onClick={() => toggleMenu("more")}
              className={`relative size-10 min-h-11 min-w-11 rounded-full flex items-center justify-center transition-all ${
                isMoreOpen
                  ? "bg-background text-foreground shadow-xs font-bold"
                  : "text-muted-foreground hover:text-foreground hover:bg-background/50"
              }`}
              title="Menu pembaca lainnya"
              aria-label="Menu pembaca lainnya"
              aria-expanded={isMoreOpen}
            >
              <MoreHorizontal className="size-4" aria-hidden="true" />
              {(highlightCount > 0 || isAudioOpen) && (
                <span
                  aria-hidden="true"
                  className="absolute top-2.5 right-2.5 size-1.5 rounded-full bg-[var(--color-accent)]"
                />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Desktop & Tablet Full Toolbar (>= md) */}
      <div
        className={`relative mx-auto hidden md:flex w-full gap-2 ${
          isAuthorOrPublisher
            ? "flex-wrap items-center justify-between xl:flex-nowrap"
            : "md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:items-center"
        }`}
      >
        {/* Top / Main Row: Back & Title on Left (unboxed, directly blends onto canvas) */}
        <div
          className={`flex items-center gap-1.5 sm:gap-2 min-w-0 ${
            isAuthorOrPublisher
              ? "max-w-[200px] sm:max-w-[240px] shrink"
              : "max-w-[220px] sm:max-w-xs justify-self-start"
          } ${isSlideMode ? "pointer-events-auto" : ""}`}
        >
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onExit}
            disabled={isSaving}
            className="min-h-11 min-w-11 shrink-0 p-1 sm:px-2.5 rounded-full hover:bg-muted/60"
            aria-label="Kembali"
          >
            <IosArrowLeft className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline font-sans text-xs">
              {isSaving ? "Menyimpan…" : "Keluar"}
            </span>
          </Button>

          <AnzaLogoMark className="size-5 hidden md:block shrink-0 text-foreground" />

          <div className="min-w-0">
            <h1 className="font-serif text-xs sm:text-sm font-bold text-foreground truncate">
              {displayBookTitle || (
                <span className="italic text-muted-foreground font-normal">
                  Naskah Tanpa Judul
                </span>
              )}
            </h1>
            <div className="flex items-center gap-1.5 whitespace-nowrap text-[10px] sm:text-[11px] font-mono text-muted-foreground">
              <span>Chapter {currentChapter}</span>
              {currentPage !== undefined && editMode === "edit" && (
                <>
                  <span>&bull;</span>
                  <span>Hal. {currentPage}</span>
                </>
              )}
              <span>&bull;</span>
              <span>{allChapters.length} Chapter</span>
            </div>
          </div>
        </div>

        {/* Center: Scroll vs Slide Toggle */}
        <div
          className={`flex items-center justify-center shrink-0 order-3 md:order-2 w-full md:w-auto ${
            isSlideMode ? "pointer-events-auto" : ""
          }`}
        >
          <div className="flex items-center justify-center gap-1 bg-muted/75 backdrop-blur-md p-1 rounded-full border border-border/60 text-xs font-mono shadow-xs">
            <button
              type="button"
              onClick={() => onReadingLayoutChange("scroll")}
              aria-pressed={readingLayout === "scroll"}
              className={`min-h-8 sm:min-h-9 px-2.5 sm:px-3 rounded-full font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                readingLayout === "scroll"
                  ? "bg-background text-foreground shadow-xs font-bold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="Mode Baca Gulir Bebas (Continuous Scroll)"
            >
              <Smartphone className="hidden lg:block size-3.5" />
              <span>Scroll</span>
            </button>
            <button
              type="button"
              onClick={() => onReadingLayoutChange("slide")}
              aria-pressed={readingLayout === "slide"}
              className={`min-h-8 sm:min-h-9 px-2.5 sm:px-3 rounded-full font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                readingLayout === "slide"
                  ? "bg-background text-foreground shadow-xs font-bold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="Mode Baca Halaman Geser (Slide Paginated)"
            >
              <MoveRight className="hidden lg:block size-3.5" />
              <span>Slide</span>
            </button>
          </div>
        </div>

        {/* Desktop & Tablet Right Controls */}
        <div
          className={`flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 shrink-0 order-2 md:order-3 ${
            isAuthorOrPublisher ? "" : "md:justify-self-end"
          } ${isSlideMode ? "pointer-events-auto" : ""}`}
        >
          {/* Editorial Mode Segmented Toggle: [Preview] vs [Edit] */}
          {isAuthorOrPublisher && onEditModeChange && (
            <div className="flex items-center gap-1 bg-muted/75 backdrop-blur-md p-1 rounded-full border border-border/70 text-xs font-mono shadow-xs">
              <button
                type="button"
                onClick={() => onEditModeChange("preview")}
                aria-pressed={editMode === "preview"}
                className={`min-h-8 sm:min-h-9 px-2.5 sm:px-3 rounded-full font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                  editMode === "preview"
                    ? "bg-background text-foreground shadow-xs font-bold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title="Mode Pratinjau Tampilan Pembaca"
              >
                <Eye className="size-3.5" />
                <span>Preview</span>
              </button>
              <button
                type="button"
                onClick={() => onEditModeChange("edit")}
                aria-pressed={editMode === "edit"}
                className={`min-h-8 sm:min-h-9 px-2.5 sm:px-3 rounded-full font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                  editMode === "edit"
                    ? "bg-foreground text-background shadow-xs font-bold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title="Mode Editorial Naskah"
              >
                <PenTool className="size-3.5" />
                <span>Edit</span>
              </button>
            </div>
          )}

          {/* Preview Lock / Unlock Toggle for Paid Manuscripts in Preview Mode */}
          {isAuthorOrPublisher &&
            editMode === "preview" &&
            showPreviewLockToggle &&
            onPreviewLockStateChange && (
              <div
                role="group"
                aria-label="Simulasi akses pratinjau pembaca"
                className="flex items-center gap-1 bg-muted/75 backdrop-blur-md p-1 rounded-full border border-border/70 text-xs font-mono shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => onPreviewLockStateChange("unlocked")}
                  aria-pressed={previewLockState === "unlocked"}
                  className={`min-h-8 sm:min-h-9 px-2.5 rounded-full font-medium transition-all flex items-center gap-1 cursor-pointer ${
                    previewLockState === "unlocked"
                      ? "bg-background text-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  title="Tampilkan seluruh bab (sudah memiliki akses)"
                >
                  <Unlock className="size-3.5" aria-hidden="true" />
                  <span>Terbuka</span>
                </button>
                <button
                  type="button"
                  onClick={() => onPreviewLockStateChange("locked")}
                  aria-pressed={previewLockState === "locked"}
                  className={`min-h-8 sm:min-h-9 px-2.5 rounded-full font-medium transition-all flex items-center gap-1 cursor-pointer ${
                    previewLockState === "locked"
                      ? "bg-foreground text-background shadow-xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  title="Simulasikan batas cuplikan dan dinding pembayaran"
                >
                  <Lock className="size-3.5" aria-hidden="true" />
                  <span>Terkunci</span>
                </button>
              </div>
            )}

          {isAuthorOrPublisher &&
            editMode === "preview" &&
            !showPreviewLockToggle &&
            previewLockNote && (
              <span className="hidden xl:inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/60 px-3 py-1.5 text-[11px] font-mono text-muted-foreground">
                <Unlock className="size-3 shrink-0" aria-hidden="true" />
                <span>{previewLockNote}</span>
              </span>
            )}

          {/* Quick Editorial Actions: Save & Submit */}
          {isAuthorOrPublisher && editMode === "edit" && onSaveDraft && (
            <button
              type="button"
              onClick={onSaveDraft}
              disabled={isSavingDraft}
              className={`min-h-11 px-3.5 text-xs font-mono rounded-full border transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] ${
                draftSaveStatus === "error"
                  ? "border-[var(--color-error)]/70 bg-[var(--color-error-soft)] text-[var(--color-ink)]"
                  : "border-border/80 bg-background hover:bg-muted text-foreground"
              }`}
              aria-label="Simpan"
              title={
                hasUnsavedChanges
                  ? "Ada perubahan belum disimpan (Ctrl+S)"
                  : "Simpan Draf Naskah (Ctrl+S)"
              }
            >
              {draftSaveStatus === "saved" && !hasUnsavedChanges ? (
                <Check
                  className="size-3.5 text-[var(--color-green)]"
                  aria-hidden="true"
                />
              ) : (
                <Save className="size-3.5" aria-hidden="true" />
              )}
              <span>
                {isSavingDraft || draftSaveStatus === "saving"
                  ? "Menyimpan..."
                  : draftSaveStatus === "saved" && !hasUnsavedChanges
                    ? "Tersimpan"
                    : "Simpan"}
              </span>
              {hasUnsavedChanges &&
                !isSavingDraft &&
                draftSaveStatus !== "saving" && (
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-[var(--color-accent)]"
                  />
                )}
            </button>
          )}

          {isAuthorOrPublisher && onSubmitDraft && (
            <button
              type="button"
              onClick={onSubmitDraft}
              disabled={isSavingDraft}
              className="min-h-11 px-4 text-xs font-semibold rounded-full bg-[var(--color-accent)] hover:opacity-90 text-[var(--color-accent-ink)] shadow-xs transition-all flex items-center gap-1.5 cursor-pointer active:scale-95 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
              title={submitDraftLabel}
            >
              <Send className="size-3.5" aria-hidden="true" />
              <span>{submitDraftLabel}</span>
            </button>
          )}

          {/* DRM On/Off Toggle (quiet neutral editorial style) */}
          {onToggleDrm && (
            <button
              type="button"
              onClick={onToggleDrm}
              className={`min-h-11 min-w-11 justify-center text-[11px] font-mono gap-1.5 px-3 rounded-full border transition-all inline-flex items-center cursor-pointer ${
                isDrmEnabled
                  ? "text-foreground border-border/80 bg-card/85 backdrop-blur-md hover:bg-muted/70"
                  : "text-muted-foreground border-border/50 bg-transparent hover:text-foreground hover:bg-muted/50"
              }`}
              title={
                isDrmEnabled
                  ? "Perlindungan Hak Cipta Aktif (Dev/Staging Toggle)"
                  : "DRM Nonaktif (Mode Dev/Staging)"
              }
            >
              {isDrmEnabled ? (
                <ShieldCheck className="size-3.5 text-foreground/80" />
              ) : (
                <ShieldOff className="size-3.5 text-muted-foreground" />
              )}
              <span className="hidden lg:inline">
                DRM {isDrmEnabled ? "ON" : "OFF"}
              </span>
            </button>
          )}

          {/* Audio Player Toggle */}
          {onToggleAudio && (
            <button
              type="button"
              onClick={onToggleAudio}
              className={`min-h-11 min-w-11 justify-center text-xs font-mono gap-1.5 px-2.5 rounded-full border transition-all inline-flex items-center ${
                isAudioOpen
                  ? "bg-[var(--color-accent)]/15 text-[var(--color-accent)] border-[var(--color-accent)]/40"
                  : "border-border/60 text-muted-foreground hover:text-foreground"
              }`}
              title="Buka Audio Book"
            >
              <Headphones className="size-3.5" />
              <span className="hidden lg:inline">Audio</span>
            </button>
          )}

          {/* Unified Fluid iOS-Style Pill Wrapper: [Bab Icon, Stabilo, Aa, Flag, Share] */}
          <div className="inline-flex items-center rounded-full border border-border/50 bg-muted/60 p-1">
            {/* 1. TOC (Daftar Bab) - Icon Only */}
            <button
              type="button"
              onClick={() => toggleMenu("toc")}
              className={`size-11 rounded-full flex items-center justify-center transition-all ${
                isTocOpen
                  ? "bg-background text-foreground shadow-xs font-bold"
                  : "text-muted-foreground hover:text-foreground hover:bg-background/50"
              }`}
              title="Daftar Chapter"
              aria-label="Daftar Chapter"
            >
              <IosList className="size-4" />
            </button>

            {/* 2. Highlights / Stabilo */}
            {onToggleHighlights && (
              <button
                type="button"
                onClick={onToggleHighlights}
                className={`size-11 rounded-full flex items-center justify-center transition-all ${
                  isHighlightsOpen
                    ? "bg-amber-500/20 text-amber-500 font-bold"
                    : "text-muted-foreground hover:text-foreground hover:bg-background/50"
                }`}
                title="Buka Catatan & Stabilo"
                aria-label="Catatan & Stabilo"
                aria-expanded={isHighlightsOpen}
              >
                <IosHighlighter className="size-4 text-black dark:rounded-sm dark:bg-[var(--book-cover-text)]" />
                {highlightCount > 0 && (
                  <span className="sr-only">({highlightCount})</span>
                )}
              </button>
            )}

            {/* 3. Typography & Appearance Settings (Aa) */}
            <button
              type="button"
              onClick={() => toggleMenu("settings")}
              className={`size-11 rounded-full flex items-center justify-center transition-all ${
                isSettingsOpen
                  ? "bg-background text-foreground shadow-xs font-bold"
                  : "text-muted-foreground hover:text-foreground hover:bg-background/50"
              }`}
              title="Pengaturan Tipografi"
              aria-label="Pengaturan Tipografi dan Tampilan"
            >
              <span className="font-serif font-bold text-xs leading-none">
                Aa
              </span>
            </button>

            {/* 4. Flag Language Switcher */}
            <button
              type="button"
              onClick={() => toggleMenu("language")}
              className={`size-11 rounded-full flex items-center justify-center transition-all overflow-hidden ${
                isLanguageOpen
                  ? "ring-2 ring-[var(--color-accent)] bg-background"
                  : "hover:bg-background/50"
              }`}
              title="Pilih Bahasa Naskah"
              aria-label="Pilih Bahasa Naskah"
            >
              {languageView === "id" ? (
                <FlagIcon
                  lang="id"
                  size="sm"
                  className="rounded-full overflow-hidden w-4.5 h-4.5 object-cover"
                />
              ) : languageView === "en" ? (
                <FlagIcon
                  lang="en"
                  size="sm"
                  className="rounded-full overflow-hidden w-4.5 h-4.5 object-cover"
                />
              ) : (
                <Languages className="size-4 text-foreground" />
              )}
            </button>

            {/* 5. Share Action Button */}
            {onShare && (
              <button
                type="button"
                onClick={(event) => {
                  setMenu(null);
                  onShare(event);
                }}
                className="size-11 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background/50 transition-all"
                title="Bagikan tautan buku"
                aria-label="Bagikan tautan buku"
              >
                <IosShare className="size-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Universal Floating Dropdown Sheets (Mobile-safe & Desktop-anchored) */}
      {/* 1. TOC Sheet */}
      {isTocOpen && (
        <div className="pointer-events-auto fixed inset-x-3 top-14 sm:absolute sm:inset-x-auto sm:right-6 sm:top-14 sm:w-68 bg-card border border-border rounded-[14px] shadow-2xl p-2.5 z-50 animate-in fade-in zoom-in-95 max-h-[calc(100dvh-5rem)] sm:max-h-[75vh] flex flex-col">
          <div className="flex items-center justify-between px-2 py-1 text-[11px] font-mono uppercase tracking-wider text-muted-foreground border-b border-border/60">
            <span>Daftar Chapter &amp; Sampel</span>
            <button
              type="button"
              onClick={() => setMenu(null)}
              className="min-h-8 min-w-8 flex items-center justify-center p-1 text-muted-foreground hover:text-foreground cursor-pointer rounded-full"
              aria-label="Tutup"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <div className="mt-1.5 overflow-y-auto space-y-1">
            {allChapters.map((ch) => {
              const isChapterLocked =
                showPreviewLockToggle &&
                previewLockState === "locked" &&
                !ch.isSample;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    onSelectChapter(ch.chapterNumber);
                    setMenu(null);
                  }}
                  className={`w-full min-h-10 text-left px-2.5 py-2 rounded-[8px] text-xs font-sans transition-colors flex items-center justify-between cursor-pointer ${
                    ch.chapterNumber === currentChapter
                      ? "bg-[var(--color-accent)]/10 text-[var(--color-accent)] font-semibold"
                      : isChapterLocked
                        ? "text-muted-foreground hover:bg-muted/40 opacity-75"
                        : "text-foreground hover:bg-muted/50"
                  }`}
                >
                  <span className="truncate pr-2">
                    {ch.chapterNumber}.{" "}
                    {ch.title || `Chapter ${ch.chapterNumber}`}
                  </span>
                  {isChapterLocked ? (
                    <Lock
                      className="size-3 shrink-0 text-muted-foreground"
                      aria-label="Terkunci"
                    />
                  ) : (
                    ch.isSample && (
                      <span className="shrink-0 text-[9px] font-mono uppercase px-1 py-0.2 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 rounded-[3px]">
                        Sampel
                      </span>
                    )
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. Typography & Appearance Sheet */}
      {isSettingsOpen && (
        <div className="pointer-events-auto fixed inset-x-3 top-14 sm:absolute sm:inset-x-auto sm:right-6 sm:top-14 sm:w-72 bg-card border border-border rounded-[14px] shadow-2xl p-4 z-50 space-y-4 animate-in fade-in zoom-in-95 max-h-[calc(100dvh-5rem)] sm:max-h-[80vh] overflow-y-auto">
          <div className="flex items-center justify-between border-b border-border/60 pb-2">
            <span className="text-xs font-mono font-semibold uppercase text-foreground">
              Tampilan &amp; Tipografi
            </span>
            <button
              type="button"
              onClick={() => setMenu(null)}
              className="min-h-8 min-w-8 flex items-center justify-center p-1 text-muted-foreground hover:text-foreground cursor-pointer rounded-full"
              aria-label="Tutup"
            >
              <X className="size-3.5" />
            </button>
          </div>

          {/* Theme Mode */}
          <div>
            <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block mb-2">
              Kertas &amp; Pencahayaan
            </span>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onThemeChange("manila")}
                className={`p-2 rounded-[8px] border text-xs flex flex-col items-center gap-1 transition-all ${
                  theme === "manila"
                    ? "border-[var(--color-accent)] bg-[#FAF6EE] text-[#1C1917] font-bold"
                    : "border-border bg-[#FAF6EE] text-[#1C1917]"
                }`}
              >
                <Sun className="size-3.5" />
                <span>Manila</span>
              </button>
              <button
                type="button"
                onClick={() => onThemeChange("sepia")}
                className={`p-2 rounded-[8px] border text-xs flex flex-col items-center gap-1 transition-all ${
                  theme === "sepia"
                    ? "border-[var(--color-accent)] bg-[#F4ECD8] text-[#2A2218] font-bold"
                    : "border-border bg-[#F4ECD8] text-[#2A2218]"
                }`}
              >
                <Type className="size-3.5" />
                <span>Sepia</span>
              </button>
              <button
                type="button"
                onClick={() => onThemeChange("night")}
                className={`p-2 rounded-[8px] border text-xs flex flex-col items-center gap-1 transition-all ${
                  theme === "night"
                    ? "border-[var(--color-accent)] bg-[#13110F] text-[#EDE8DF] font-bold"
                    : "border-border bg-[#13110F] text-[#EDE8DF]"
                }`}
              >
                <Moon className="size-3.5" />
                <span>Malam</span>
              </button>
            </div>
          </div>

          {/* Font Selection */}
          <div>
            <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block mb-2">
              Tipografi Naskah
            </span>
            <div className="grid grid-cols-3 gap-1.5 font-sans">
              <button
                type="button"
                onClick={() => onFontFamilyChange("serif")}
                className={`px-2 py-1.5 rounded-[6px] border text-xs font-serif ${
                  fontFamily === "serif"
                    ? "border-[var(--color-accent)] bg-[var(--color-accent)]/10 text-foreground font-bold"
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                Literata
              </button>
              <button
                type="button"
                onClick={() => onFontFamilyChange("sans")}
                className={`px-2 py-1.5 rounded-[6px] border text-xs font-sans ${
                  fontFamily === "sans"
                    ? "border-[var(--color-accent)] bg-[var(--color-accent)]/10 text-foreground font-bold"
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                Jakarta
              </button>
              <button
                type="button"
                onClick={() => onFontFamilyChange("dyslexia")}
                className={`px-2 py-1.5 rounded-[6px] border text-[11px] font-sans ${
                  fontFamily === "dyslexia"
                    ? "border-[var(--color-accent)] bg-[var(--color-accent)]/10 text-foreground font-bold"
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                Disleksia
              </button>
            </div>
          </div>

          {/* Font Size Stepper */}
          <div>
            <div className="flex items-center justify-between text-xs font-mono text-muted-foreground mb-2">
              <span>Ukuran Huruf</span>
              <span>{fontSize}px</span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onFontSizeChange(Math.max(14, fontSize - 1))}
                className="flex-1 min-h-11 text-xs font-mono rounded-[8px]"
              >
                A-
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onFontSizeChange(18)}
                className="flex-1 min-h-11 text-xs font-mono rounded-[8px]"
              >
                Reset
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onFontSizeChange(Math.min(26, fontSize + 1))}
                className="flex-1 min-h-11 text-xs font-mono rounded-[8px]"
              >
                A+
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Language Switcher Sheet */}
      {isLanguageOpen && (
        <div className="pointer-events-auto fixed inset-x-3 top-14 sm:absolute sm:inset-x-auto sm:right-6 sm:top-14 sm:w-52 bg-popover/95 text-popover-foreground border border-border rounded-[14px] shadow-2xl p-2 z-50 animate-in fade-in zoom-in-95 backdrop-blur-md">
          <div className="flex items-center justify-between px-2 py-1 text-[11px] font-mono uppercase tracking-wider text-muted-foreground border-b border-border/80 mb-1">
            <span>Bahasa Naskah</span>
            <button
              type="button"
              onClick={() => setMenu(null)}
              className="p-1 text-muted-foreground hover:text-foreground cursor-pointer"
              aria-label="Tutup"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              onLanguageViewChange("id");
              setMenu(null);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-[8px] text-xs font-sans transition-colors cursor-pointer ${
              languageView === "id"
                ? "bg-muted text-foreground font-semibold"
                : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
            }`}
          >
            <span className="flex items-center gap-2.5">
              <FlagIcon lang="id" size="sm" />
              <span>Indonesian</span>
            </span>
            {languageView === "id" && (
              <Check className="size-3.5 text-foreground" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              onLanguageViewChange("en");
              setMenu(null);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-[8px] text-xs font-sans transition-colors cursor-pointer ${
              languageView === "en"
                ? "bg-muted text-foreground font-semibold"
                : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
            }`}
          >
            <span className="flex items-center gap-2.5">
              <FlagIcon lang="en" size="sm" />
              <span>English</span>
            </span>
            {languageView === "en" && (
              <Check className="size-3.5 text-foreground" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              onLanguageViewChange("split");
              setMenu(null);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-[8px] text-xs font-sans transition-colors cursor-pointer ${
              languageView === "split"
                ? "bg-muted text-foreground font-semibold"
                : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Languages className="size-3.5 opacity-80" />
              <span>Bilingual Mode</span>
            </span>
            {languageView === "split" && (
              <Check className="size-3.5 text-foreground" />
            )}
          </button>
        </div>
      )}

      {/* 4. Mobile Overflow Menu Sheet (Mode Baca, Bahasa, Stabilo, Audio, Bagikan, DRM, Editorial) */}
      {isMoreOpen && (
        <div
          role="region"
          aria-label="Menu pembaca lainnya"
          className="md:hidden pointer-events-auto fixed inset-x-3 top-14 bg-card border border-border rounded-[14px] shadow-2xl p-3.5 z-50 space-y-4 animate-in fade-in zoom-in-95 max-h-[calc(100dvh-5rem)] overflow-y-auto"
        >
          <div className="flex items-center justify-between border-b border-border/60 pb-2">
            <span className="text-xs font-mono font-semibold uppercase text-foreground">
              Menu Pembaca
            </span>
            <button
              type="button"
              onClick={() => setMenu(null)}
              className="min-h-8 min-w-8 flex items-center justify-center p-1 text-muted-foreground hover:text-foreground cursor-pointer rounded-full"
              aria-label="Tutup"
            >
              <X className="size-3.5" />
            </button>
          </div>

          {/* Mode Baca: Scroll vs Slide */}
          <div className="space-y-1.5">
            <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block">
              Mode Baca
            </span>
            <div className="grid grid-cols-2 gap-1.5 bg-muted/70 p-1 rounded-xl border border-border/60 text-xs font-mono">
              <button
                type="button"
                onClick={() => {
                  onReadingLayoutChange("scroll");
                  setMenu(null);
                }}
                aria-pressed={readingLayout === "scroll"}
                className={`min-h-11 rounded-lg font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  readingLayout === "scroll"
                    ? "bg-background text-foreground shadow-xs font-bold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Smartphone className="size-3.5" aria-hidden="true" />
                <span>Scroll</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onReadingLayoutChange("slide");
                  setMenu(null);
                }}
                aria-pressed={readingLayout === "slide"}
                className={`min-h-11 rounded-lg font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  readingLayout === "slide"
                    ? "bg-background text-foreground shadow-xs font-bold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <MoveRight className="size-3.5" aria-hidden="true" />
                <span>Slide</span>
              </button>
            </div>
          </div>

          {/* Bahasa Naskah */}
          <div className="space-y-1.5">
            <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block">
              Bahasa Naskah
            </span>
            <div className="grid grid-cols-3 gap-1.5 text-xs font-sans">
              <button
                type="button"
                onClick={() => {
                  onLanguageViewChange("id");
                  setMenu(null);
                }}
                aria-pressed={languageView === "id"}
                className={`min-h-11 px-2 rounded-lg border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  languageView === "id"
                    ? "border-[var(--color-accent)] bg-[var(--color-accent)]/10 text-foreground font-semibold"
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                <FlagIcon lang="id" size="sm" />
                <span>ID</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onLanguageViewChange("en");
                  setMenu(null);
                }}
                aria-pressed={languageView === "en"}
                className={`min-h-11 px-2 rounded-lg border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  languageView === "en"
                    ? "border-[var(--color-accent)] bg-[var(--color-accent)]/10 text-foreground font-semibold"
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                <FlagIcon lang="en" size="sm" />
                <span>EN</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onLanguageViewChange("split");
                  setMenu(null);
                }}
                aria-pressed={languageView === "split"}
                className={`min-h-11 px-2 rounded-lg border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  languageView === "split"
                    ? "border-[var(--color-accent)] bg-[var(--color-accent)]/10 text-foreground font-semibold"
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                <Languages className="size-3.5" aria-hidden="true" />
                <span>2 Bahasa</span>
              </button>
            </div>
          </div>

          {/* Alat Baca */}
          {(onToggleHighlights || onToggleAudio || onShare || onToggleDrm) && (
            <div className="space-y-1.5">
              <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block">
                Alat Baca
              </span>
              <div className="grid grid-cols-2 gap-2 text-xs font-sans">
                {onToggleHighlights && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenu(null);
                      onToggleHighlights();
                    }}
                    className={`min-h-11 px-3 rounded-lg border flex items-center gap-2 cursor-pointer transition-colors ${
                      isHighlightsOpen
                        ? "border-amber-500/50 bg-amber-500/15 text-foreground font-semibold"
                        : "border-border text-foreground hover:bg-muted/60"
                    }`}
                  >
                    <IosHighlighter className="size-4 shrink-0 text-black dark:rounded-sm dark:bg-[var(--book-cover-text)]" />
                    <span className="truncate">
                      Stabilo{highlightCount > 0 ? ` (${highlightCount})` : ""}
                    </span>
                  </button>
                )}

                {onToggleAudio && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenu(null);
                      onToggleAudio();
                    }}
                    className={`min-h-11 px-3 rounded-lg border flex items-center gap-2 cursor-pointer transition-colors ${
                      isAudioOpen
                        ? "border-[var(--color-accent)]/50 bg-[var(--color-accent)]/15 text-[var(--color-accent)] font-semibold"
                        : "border-border text-foreground hover:bg-muted/60"
                    }`}
                  >
                    <Headphones
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">Audio Book</span>
                  </button>
                )}

                {onShare && (
                  <button
                    type="button"
                    onClick={(event) => {
                      setMenu(null);
                      onShare(event);
                    }}
                    className="min-h-11 px-3 rounded-lg border border-border text-foreground hover:bg-muted/60 flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <IosShare className="size-3.5 shrink-0" />
                    <span className="truncate">Bagikan</span>
                  </button>
                )}

                {onToggleDrm && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleDrm();
                    }}
                    className={`min-h-11 px-3 rounded-lg border flex items-center gap-2 cursor-pointer transition-colors ${
                      isDrmEnabled
                        ? "border-border bg-muted/60 text-foreground font-semibold"
                        : "border-border/70 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {isDrmEnabled ? (
                      <ShieldCheck
                        className="size-4 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <ShieldOff
                        className="size-4 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate font-mono text-[11px]">
                      DRM {isDrmEnabled ? "ON" : "OFF"}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Editorial Controls (Author / Publisher) */}
          {isAuthorOrPublisher && (
            <div className="space-y-2 border-t border-border/60 pt-3">
              <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block">
                Studio Penulis &amp; Penerbit
              </span>

              {onEditModeChange && (
                <div className="grid grid-cols-2 gap-1.5 bg-muted/70 p-1 rounded-xl border border-border/60 text-xs font-mono">
                  <button
                    type="button"
                    onClick={() => {
                      onEditModeChange("preview");
                      setMenu(null);
                    }}
                    aria-pressed={editMode === "preview"}
                    className={`min-h-11 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer ${
                      editMode === "preview"
                        ? "bg-background text-foreground shadow-xs font-bold"
                        : "text-muted-foreground"
                    }`}
                  >
                    <Eye className="size-3.5" aria-hidden="true" />
                    <span>Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onEditModeChange("edit");
                      setMenu(null);
                    }}
                    aria-pressed={editMode === "edit"}
                    className={`min-h-11 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer ${
                      editMode === "edit"
                        ? "bg-foreground text-background shadow-xs font-bold"
                        : "text-muted-foreground"
                    }`}
                  >
                    <PenTool className="size-3.5" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                </div>
              )}

              {editMode === "preview" &&
                showPreviewLockToggle &&
                onPreviewLockStateChange && (
                  <div className="grid grid-cols-2 gap-1.5 bg-muted/70 p-1 rounded-xl border border-border/60 text-xs font-mono">
                    <button
                      type="button"
                      onClick={() => onPreviewLockStateChange("unlocked")}
                      aria-pressed={previewLockState === "unlocked"}
                      className={`min-h-11 rounded-lg flex items-center justify-center gap-1 cursor-pointer ${
                        previewLockState === "unlocked"
                          ? "bg-background text-foreground shadow-xs font-bold"
                          : "text-muted-foreground"
                      }`}
                    >
                      <Unlock className="size-3.5" aria-hidden="true" />
                      <span>Terbuka</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onPreviewLockStateChange("locked")}
                      aria-pressed={previewLockState === "locked"}
                      className={`min-h-11 rounded-lg flex items-center justify-center gap-1 cursor-pointer ${
                        previewLockState === "locked"
                          ? "bg-foreground text-background shadow-xs font-bold"
                          : "text-muted-foreground"
                      }`}
                    >
                      <Lock className="size-3.5" aria-hidden="true" />
                      <span>Terkunci</span>
                    </button>
                  </div>
                )}

              {(onSaveDraft || onSubmitDraft) && (
                <div className="grid grid-cols-2 gap-2">
                  {editMode === "edit" && onSaveDraft && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenu(null);
                        onSaveDraft();
                      }}
                      disabled={isSavingDraft}
                      className="min-h-11 px-3 text-xs font-mono rounded-lg border border-border bg-background hover:bg-muted text-foreground flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
                    >
                      {draftSaveStatus === "saved" && !hasUnsavedChanges ? (
                        <Check
                          className="size-3.5 text-[var(--color-green)]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Save className="size-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {isSavingDraft || draftSaveStatus === "saving"
                          ? "Menyimpan..."
                          : draftSaveStatus === "saved" && !hasUnsavedChanges
                            ? "Tersimpan"
                            : hasUnsavedChanges
                              ? "Simpan*"
                              : "Simpan"}
                      </span>
                    </button>
                  )}
                  {onSubmitDraft && (
                    <button
                      type="button"
                      disabled={isSavingDraft}
                      onClick={() => {
                        setMenu(null);
                        onSubmitDraft();
                      }}
                      className={`min-h-11 px-3 text-xs font-semibold rounded-lg bg-[var(--color-accent)] text-[var(--color-accent-ink)] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] ${
                        editMode === "edit" && onSaveDraft ? "" : "col-span-2"
                      }`}
                    >
                      <Send className="size-3.5" aria-hidden="true" />
                      <span className="truncate">{submitDraftLabel}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </header>
  );
}
