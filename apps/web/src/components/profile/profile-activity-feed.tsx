import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Clock, ExternalLink, Quote, Share2, Star } from "lucide-react";
import type {
  BookSummaryDto,
  CreatorPostDto,
  ExplorePostItemDto,
} from "@starter/shared/types";
import { Button } from "@/components/ui/button";
import { BookCover } from "@/features/books/components/book-cover";
import { NoteFeedCard } from "@/features/creator/components/feed-cards";
import { PostShareDialog } from "@/features/share/components/post-share-dialog";
import { QuotePostCard } from "@/features/share/components/quote-post-card";
import { SessionPostCard } from "@/features/share/components/session-post-card";

export type ProfileActivityEntry =
  | {
      kind?: "social";
      post: ExplorePostItemDto;
      /** Visibility indicator on owner profile; omitted on public profile. */
      isPosted?: boolean;
      /** Owner publish/re-share action for highlights and reading sessions. */
      onOwnerShare?: () => void;
    }
  | {
      kind: "note";
      creatorPost: CreatorPostDto;
      createdAt: string;
    };

type ActivityFilter = "all" | "note" | "quote" | "session" | "review";

type ProfileActivityFeedProps = {
  entries: ProfileActivityEntry[];
  isOwner?: boolean;
  ownerName?: string;
  isSignedIn?: boolean;
};

function RatingStars({ value }: { value: number }) {
  return (
    <span
      className="inline-flex items-center gap-0.5 text-amber-500"
      role="img"
      aria-label={`${value.toFixed(1)} dari 5`}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`size-3.5 ${
            value >= n - 0.25
              ? "fill-amber-500 text-amber-500"
              : "text-[var(--color-rule)]"
          }`}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

function ReviewBookLine({ book }: { book: ExplorePostItemDto["book"] }) {
  return (
    <Link
      to="/books/$slug"
      params={{ slug: book.slug }}
      className="group flex w-fit max-w-full items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
    >
      <BookCover
        book={book as unknown as BookSummaryDto}
        decorative
        className="w-10 shrink-0"
      />
      <span className="min-w-0">
        <span className="block truncate font-serif text-sm font-bold text-[var(--color-ink)] group-hover:text-[var(--color-accent)] transition-colors">
          {book.title}
        </span>
        <span className="block truncate text-xs text-[var(--color-muted)]">
          {book.author}
        </span>
      </span>
    </Link>
  );
}

export function ProfileActivityFeed({
  entries,
  isOwner = false,
  ownerName,
  isSignedIn = false,
}: ProfileActivityFeedProps) {
  const [filter, setFilter] = useState<ActivityFilter>("all");

  // Unposted reading sessions and highlights stay private inside Library.
  const visibleEntries = entries.filter(
    (entry) => entry.kind === "note" || entry.isPosted !== false,
  );

  const getEntryType = (
    entry: ProfileActivityEntry,
  ): Exclude<ActivityFilter, "all"> =>
    entry.kind === "note" ? "note" : entry.post.type;

  const noteCount = visibleEntries.filter(
    (e) => getEntryType(e) === "note",
  ).length;
  const quoteCount = visibleEntries.filter(
    (e) => getEntryType(e) === "quote",
  ).length;
  const sessionCount = visibleEntries.filter(
    (e) => getEntryType(e) === "session",
  ).length;
  const reviewCount = visibleEntries.filter(
    (e) => getEntryType(e) === "review",
  ).length;

  const allCategories: Array<{
    id: Exclude<ActivityFilter, "all">;
    label: string;
    count: number;
  }> = [
    { id: "note", label: "Cerita", count: noteCount },
    { id: "quote", label: "Kutipan", count: quoteCount },
    { id: "session", label: "Sesi Baca", count: sessionCount },
    { id: "review", label: "Ulasan", count: reviewCount },
  ];
  const categoryCounts = allCategories.filter((item) => item.count > 0);

  const filterChips: Array<{
    id: ActivityFilter;
    label: string;
    count: number;
  }> = [
    { id: "all", label: "Semua", count: visibleEntries.length },
    ...categoryCounts,
  ];

  const effectiveFilter: ActivityFilter =
    filter === "all" || categoryCounts.some((c) => c.id === filter)
      ? filter
      : "all";

  const filtered =
    effectiveFilter === "all"
      ? visibleEntries
      : visibleEntries.filter(
          (entry) => getEntryType(entry) === effectiveFilter,
        );

  if (visibleEntries.length === 0) {
    return (
      <div className="max-w-2xl rounded-2xl border border-dashed border-[var(--color-rule)] bg-[var(--color-paper-2)]/60 p-10 text-center space-y-2">
        <p className="font-serif text-sm font-semibold text-[var(--color-ink)]">
          Belum ada aktivitas yang dipublikasikan
        </p>
        <p className="text-xs leading-relaxed text-[var(--color-muted)] max-w-sm mx-auto">
          {isOwner
            ? "Bagikan cerita baru, atau posting kutipan dan sesi baca dari halaman Pustaka agar tampil di profilmu."
            : `${ownerName || "Pembaca ini"} belum mempublikasikan cerita, kutipan, ulasan, atau sesi membaca.`}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-2xl">
      {categoryCounts.length >= 2 && (
        <div
          role="group"
          aria-label="Filter jenis aktivitas"
          className="inline-flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto scrollbar-none rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-1"
        >
          {filterChips.map((chip) => {
            const active = effectiveFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(chip.id)}
                className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 font-sans text-xs transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] ${
                  active
                    ? "border border-[var(--color-rule)] bg-[var(--color-paper)] font-semibold text-[var(--color-ink)] shadow-xs"
                    : "border border-transparent font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                }`}
              >
                <span>{chip.label}</span>
                <span className="font-mono text-[11px] tabular-nums text-[var(--color-muted)]">
                  {chip.count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--color-rule)] p-8 text-center text-xs text-[var(--color-muted)]">
          Belum ada aktivitas pada kategori ini.
        </p>
      ) : (
        <div className="space-y-4">
          {filtered.map((entry) =>
            entry.kind === "note" ? (
              <NoteFeedCard
                key={`note-${entry.creatorPost.id}`}
                post={entry.creatorPost}
                likedByMe={Boolean(entry.creatorPost.likedByMe)}
                isSignedIn={isSignedIn || isOwner}
              />
            ) : (
              <ActivityItemCard
                key={`${entry.post.type}-${entry.post.id}`}
                entry={entry}
                isOwner={isOwner}
              />
            ),
          )}
        </div>
      )}
    </div>
  );
}

function ActivityItemCard({
  entry,
  isOwner,
}: {
  entry: Extract<ProfileActivityEntry, { kind?: "social" }>;
  isOwner: boolean;
}) {
  const { post, onOwnerShare } = entry;
  const [isShareOpen, setIsShareOpen] = useState(false);

  const formattedDate = new Date(post.createdAt).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const isShareablePost = post.type === "quote" || post.type === "session";

  return (
    <article className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5 space-y-3.5 transition-colors hover:border-[var(--color-ink)]/30">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-muted)]">
        <div className="flex flex-wrap items-center gap-2">
          {post.type === "quote" && (
            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--color-paper-3)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--color-ink-2)]">
              <Quote className="size-3" aria-hidden="true" />
              <span>Kutipan</span>
            </span>
          )}
          {post.type === "review" && (
            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--color-paper-3)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--color-ink-2)]">
              <Star className="size-3 fill-current" aria-hidden="true" />
              <span>Ulasan Buku</span>
            </span>
          )}
          {post.type === "session" && (
            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--color-paper-3)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--color-ink-2)]">
              <Clock className="size-3" aria-hidden="true" />
              <span>Sesi Membaca</span>
            </span>
          )}
          <span className="font-mono text-[11px]">{formattedDate}</span>
        </div>

        {post.type === "review" && typeof post.rating === "number" && (
          <div className="flex items-center gap-1.5">
            <RatingStars value={post.rating} />
            <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--color-ink-2)]">
              {post.rating.toFixed(1)}/5
            </span>
          </div>
        )}
      </div>

      {post.type === "quote" ? (
        <QuotePostCard post={post} as="div" />
      ) : post.type === "session" ? (
        <SessionPostCard post={post} as="div" />
      ) : (
        <div className="space-y-3">
          <ReviewBookLine book={post.book} />
          <p className="whitespace-pre-line font-serif text-[15px] leading-relaxed text-[var(--color-ink)]/90">
            {post.content}
          </p>
        </div>
      )}

      {isShareablePost ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-rule)] pt-2.5 text-xs text-[var(--color-muted)]">
          <Link
            to="/post/$type/$id"
            params={{ type: post.type, id: post.id }}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 -ml-2.5 text-xs font-medium text-[var(--color-muted)] transition-colors hover:bg-[var(--color-paper-3)] hover:text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
          >
            <ExternalLink className="size-3.5" aria-hidden="true" />
            <span>Lihat Post</span>
          </Link>

          {isOwner && onOwnerShare ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onOwnerShare}
              className="min-h-10 cursor-pointer rounded-lg border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-paper-3)] inline-flex items-center gap-1.5"
            >
              <Share2 className="size-3.5" aria-hidden="true" />
              <span>Bagikan Ulang</span>
            </Button>
          ) : (
            <button
              type="button"
              onClick={() => setIsShareOpen(true)}
              className="inline-flex min-h-10 min-w-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 transition-colors hover:bg-[var(--color-paper-3)] hover:text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
              aria-label="Bagikan aktivitas"
            >
              <Share2 className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">Bagikan</span>
            </button>
          )}
        </div>
      ) : !isOwner ? (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--color-rule)] pt-2.5 text-xs text-[var(--color-muted)]">
          <button
            type="button"
            onClick={() => setIsShareOpen(true)}
            className="inline-flex min-h-10 min-w-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 transition-colors hover:bg-[var(--color-paper-3)] hover:text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
            aria-label="Bagikan aktivitas"
          >
            <Share2 className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Bagikan</span>
          </button>
        </div>
      ) : null}

      {!isOwner && (
        <PostShareDialog
          post={isShareOpen ? post : null}
          onClose={() => setIsShareOpen(false)}
        />
      )}
    </article>
  );
}
