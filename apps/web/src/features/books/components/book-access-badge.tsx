import { Crown } from "lucide-react";
import type { BookSummaryDto } from "@starter/shared/types";
import { resolveBookAccessMeta } from "@/features/books/book-card-helpers";
import { cn } from "@/lib/utils";

type BookAccessBadgeProps = {
  book: Pick<
    BookSummaryDto,
    "digitalPolicy" | "accessTier" | "digitalPriceIdr"
  >;
  className?: string;
};

export function BookAccessBadge({ book, className }: BookAccessBadgeProps) {
  const { isFree } = resolveBookAccessMeta(book);

  if (isFree) {
    return null;
  }

  return (
    <span
      role="img"
      aria-label="Buku premium"
      title="Buku premium"
      className={cn(
        "inline-flex size-6 shrink-0 items-center justify-center rounded-md border border-amber-500/40 bg-amber-300/35 text-amber-950 dark:border-amber-400/70 dark:bg-amber-400 dark:text-neutral-950",
        className,
      )}
    >
      <Crown className="size-3.5 shrink-0" aria-hidden="true" />
    </span>
  );
}
