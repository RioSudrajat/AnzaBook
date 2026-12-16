import { Search } from "lucide-react";

type GlobalSearchTriggerProps = {
  variant?: "bar" | "icon";
  placeholder?: string;
  onClick: () => void;
  className?: string;
};

export function GlobalSearchTrigger({
  variant = "bar",
  placeholder = "Cari di AnzaBook...",
  onClick,
  className = "",
}: GlobalSearchTriggerProps) {
  if (variant === "icon") {
    return (
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label="Buka pencarian AnzaBook"
        onClick={onClick}
        className={`inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${className}`}
      >
        <Search className="size-5" aria-hidden="true" />
      </button>
    );
  }

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label="Buka pencarian AnzaBook"
      onClick={onClick}
      className={`w-full min-h-11 px-3.5 rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-foreground/30 flex items-center justify-between gap-2 text-xs text-muted-foreground transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${className}`}
    >
      <span className="flex items-center gap-2.5 min-w-0">
        <Search className="size-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{placeholder}</span>
      </span>
      <kbd className="hidden sm:inline-flex items-center rounded border border-[var(--color-rule)] bg-[var(--color-paper)] px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground shrink-0">
        ⌘K
      </kbd>
    </button>
  );
}
