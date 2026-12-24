import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowUpRight,
  BookOpen,
  CalendarPlus,
  ChevronDown,
  FileText,
  Lock,
  MessageSquarePlus,
  PenTool,
  Plus,
} from "lucide-react";
import { CreateEventDialog } from "@/features/events/components/create-event-dialog";
import { NoteComposerDialog } from "./note-composer-dialog";

type ComposerMenuProps = {
  isSignedIn: boolean;
  canCreateBook: boolean;
  canCreateEvent?: boolean;
  /** Reserved for paid articles once the article editor ships. */
  canUsePaidTier?: boolean;
  compact?: boolean;
  floating?: boolean;
  variant?: "primary" | "outline";
  onStartBookManuscript?: () => void;
  onStartCreateEvent?: () => void;
  onRequireSignIn?: () => void;
};

export function ComposerMenu({
  isSignedIn,
  canCreateBook,
  canCreateEvent = false,
  compact = false,
  floating = false,
  variant = "primary",
  onStartBookManuscript,
  onStartCreateEvent,
  onRequireSignIn,
}: ComposerMenuProps) {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [isNoteOpen, setIsNoteOpen] = useState(false);
  const [isEventOpen, setIsEventOpen] = useState(false);
  const [eventSessionKey, setEventSessionKey] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const handleSelectType = (choice: "note" | "article" | "book" | "event") => {
    setMenuOpen(false);
    if (!isSignedIn) {
      onRequireSignIn?.();
      return;
    }
    if (choice === "article") {
      void navigate({ to: "/studio/articles/new" });
      return;
    }
    if (choice === "book") {
      if (canCreateBook && onStartBookManuscript) {
        onStartBookManuscript();
      }
      return;
    }
    if (choice === "event") {
      if (!canCreateEvent) return;
      if (onStartCreateEvent) {
        onStartCreateEvent();
        return;
      }
      setEventSessionKey((k) => k + 1);
      setIsEventOpen(true);
      return;
    }
    setIsNoteOpen(true);
  };

  const needsPartnerProgram = !canCreateBook || !canCreateEvent;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={floating ? "Buat karya baru" : undefined}
        onClick={() => setMenuOpen((prev) => !prev)}
        className={
          floating
            ? "inline-flex size-13 sm:size-14 items-center justify-center rounded-full bg-[var(--color-accent)] text-[var(--color-accent-ink)] shadow-lg ring-1 ring-black/10 transition-[transform,filter] duration-150 hover:brightness-95 active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            : `inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                variant === "outline"
                  ? "border border-[var(--color-rule)] bg-[var(--color-paper)] text-foreground hover:bg-muted"
                  : "bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:opacity-90 shadow-xs"
              } ${compact ? "size-11 mx-auto p-0" : "min-h-11 w-full px-4 py-2 text-sm"}`
        }
        title="Buat karya baru"
      >
        {floating ? (
          <Plus
            className={`size-6 transition-transform duration-150 ${
              menuOpen ? "rotate-45" : ""
            }`}
            aria-hidden="true"
          />
        ) : (
          <>
            <PenTool className="size-4 shrink-0" aria-hidden="true" />
            {!compact && (
              <>
                <span>Buat</span>
                <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
              </>
            )}
          </>
        )}
      </button>

      {menuOpen && (
        <div
          role="menu"
          className={
            floating
              ? "absolute right-0 bottom-full mb-3 z-50 w-64 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-1.5 shadow-xl"
              : "absolute left-0 top-full mt-2 z-50 w-64 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-1.5 shadow-lg"
          }
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelectType("note")}
            className="flex w-full min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-foreground hover:bg-muted/70 cursor-pointer"
          >
            <MessageSquarePlus
              className="size-4 shrink-0 text-[var(--color-accent-text)]"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="font-medium leading-tight">Cerita</p>
              <p className="text-[11px] text-muted-foreground">
                Tulisan singkat ke feed
              </p>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelectType("article")}
            className="flex w-full min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-foreground hover:bg-muted/70 cursor-pointer"
          >
            <FileText
              className="size-4 shrink-0 text-[var(--color-accent-text)]"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="font-medium leading-tight">Artikel</p>
              <p className="text-[11px] text-muted-foreground">
                Esai panjang &amp; buletin
              </p>
            </div>
          </button>

          <hr className="my-1 border-[var(--color-rule)]" />

          {canCreateBook ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => handleSelectType("book")}
              className="flex w-full min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-foreground hover:bg-muted/70 cursor-pointer"
            >
              <BookOpen
                className="size-4 shrink-0 text-[var(--color-accent-text)]"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="font-medium leading-tight">Buku</p>
                <p className="text-[11px] text-muted-foreground">
                  Editor naskah berbab
                </p>
              </div>
            </button>
          ) : (
            <div
              role="menuitem"
              aria-disabled="true"
              className="flex w-full min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground/70 cursor-not-allowed select-none"
            >
              <BookOpen className="size-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-medium leading-tight flex items-center gap-1.5">
                  <span>Buku</span>
                  <Lock className="size-3 shrink-0" aria-hidden="true" />
                </p>
                <p className="text-[11px]">Khusus Penulis Resmi</p>
              </div>
            </div>
          )}

          {canCreateEvent ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => handleSelectType("event")}
              className="flex w-full min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-foreground hover:bg-muted/70 cursor-pointer"
            >
              <CalendarPlus
                className="size-4 shrink-0 text-[var(--color-accent-text)]"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="font-medium leading-tight">Buat Acara</p>
                <p className="text-[11px] text-muted-foreground">
                  Bedah buku &amp; temu komunitas
                </p>
              </div>
            </button>
          ) : (
            <div
              role="menuitem"
              aria-disabled="true"
              className="flex w-full min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground/70 cursor-not-allowed select-none"
            >
              <CalendarPlus className="size-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-medium leading-tight flex items-center gap-1.5">
                  <span>Buat Acara</span>
                  <Lock className="size-3 shrink-0" aria-hidden="true" />
                </p>
                <p className="text-[11px]">Khusus Komunitas Terverifikasi</p>
              </div>
            </div>
          )}

          {needsPartnerProgram && (
            <div className="px-1 pt-1.5 pb-1">
              <Link
                to="/partner-program"
                onClick={() => setMenuOpen(false)}
                className="flex w-full min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted transition-colors"
              >
                <span>Gabung Partner Program</span>
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}
        </div>
      )}

      {isNoteOpen && (
        <NoteComposerDialog onClose={() => setIsNoteOpen(false)} />
      )}

      {isEventOpen && (
        <CreateEventDialog
          key={eventSessionKey}
          open
          onClose={() => setIsEventOpen(false)}
          onSuccess={(slug) => {
            setIsEventOpen(false);
            void navigate({ to: "/events/$slug", params: { slug } });
          }}
        />
      )}
    </div>
  );
}
