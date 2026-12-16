import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Star } from "lucide-react";
import type {
  BookSummaryDto,
  HomeRecommendationItemDto,
} from "@starter/shared/types";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { EntityFollowButton } from "@/components/profile/entity-follow-button";
import {
  getEntityProfileHref,
  getVerifiedEntityType,
  recommendationToEntityIdentity,
} from "@/components/profile/entity-identity";
import { VerifiedBadge } from "@/components/profile/verified-badge";
import { BookCover } from "@/features/books/components/book-cover";

export function ExploreLeaderboardCard({
  topBooks,
  topCreators,
  isSignedIn = false,
}: {
  topBooks: BookSummaryDto[];
  topCreators: HomeRecommendationItemDto[];
  isSignedIn?: boolean;
}) {
  const [mode, setMode] = useState<"books" | "creators">(
    topBooks.length > 0 ? "books" : "creators",
  );

  if (topBooks.length === 0 && topCreators.length === 0) return null;

  return (
    <section
      aria-label="Pustaka dan kreator teratas"
      className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-serif text-sm font-bold text-foreground">
          Pustaka &amp; Kreator Teratas
        </h2>
      </div>

      {/* Segmented Toggle */}
      <div
        role="tablist"
        aria-label="Pilih peringkat teratas"
        className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "books"}
          onClick={() => setMode("books")}
          className={`min-h-9 rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer ${
            mode === "books"
              ? "bg-[var(--color-paper-3)] text-foreground font-semibold"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Buku Terpopuler
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "creators"}
          onClick={() => setMode("creators")}
          className={`min-h-9 rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer ${
            mode === "creators"
              ? "bg-[var(--color-paper-3)] text-foreground font-semibold"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Penulis &amp; Penerbit
        </button>
      </div>

      {mode === "books" ? (
        topBooks.length === 0 ? (
          <p className="text-xs text-muted-foreground py-2">
            Belum ada data buku terpopuler untuk filter ini.
          </p>
        ) : (
          <ol className="divide-y divide-[var(--color-rule)]">
            {topBooks.slice(0, 5).map((book, idx) => (
              <li key={book.id} className="py-2.5 first:pt-0 last:pb-0">
                <Link
                  to="/books/$slug"
                  params={{ slug: book.slug }}
                  className="group flex items-center gap-2.5 min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="w-4 shrink-0 font-mono text-xs font-bold text-muted-foreground tabular-nums">
                    {idx + 1}
                  </span>
                  <BookCover
                    book={book}
                    decorative
                    className="w-9 shrink-0 shadow-xs"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-serif text-xs font-semibold text-foreground line-clamp-1 group-hover:text-[var(--color-accent-text)] transition-colors">
                      {book.title}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {book.author}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-muted-foreground tabular-nums">
                      <span>
                        {book.readCount.toLocaleString("id-ID")} dibaca
                      </span>
                      {book.ratingAvg > 0 ? (
                        <span className="inline-flex items-center gap-0.5">
                          ·
                          <Star
                            className="size-2.5 fill-amber-500 text-amber-500"
                            aria-hidden="true"
                          />
                          {(book.ratingAvg / 10).toFixed(1)}
                        </span>
                      ) : null}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ol>
        )
      ) : topCreators.length === 0 ? (
        <p className="text-xs text-muted-foreground py-2">
          Anda sudah mengikuti semua kreator rekomendasi saat ini.
        </p>
      ) : (
        <ol className="divide-y divide-[var(--color-rule)]">
          {topCreators.slice(0, 5).map((item, idx) => {
            const entity = recommendationToEntityIdentity(item);
            const href = getEntityProfileHref(entity.kind, entity.handle);

            return (
              <li
                key={`${entity.kind}:${entity.id}`}
                className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
              >
                <Link
                  to={href as never}
                  className="group flex items-center gap-2.5 min-w-0 flex-1 rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="w-4 shrink-0 font-mono text-xs font-bold text-muted-foreground tabular-nums">
                    {idx + 1}
                  </span>
                  <EntityAvatar
                    src={entity.avatarUrl}
                    name={entity.name}
                    size="sm"
                    shape={entity.kind === "user" ? "circle" : "rounded"}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1 text-xs font-semibold text-foreground truncate group-hover:text-[var(--color-accent-text)] transition-colors">
                      <span className="truncate">{entity.name}</span>
                      {entity.isVerified ? (
                        <VerifiedBadge
                          entityType={getVerifiedEntityType(entity.kind)}
                          size="xs"
                        />
                      ) : null}
                    </p>
                    <p className="truncate font-mono text-[10px] text-muted-foreground">
                      {item.subtitle}
                      {entity.followerCount > 0
                        ? ` · ${entity.followerCount} pengikut`
                        : ""}
                    </p>
                  </div>
                </Link>

                <EntityFollowButton
                  kind={entity.kind}
                  id={entity.id}
                  handle={entity.handle}
                  isFollowing={entity.isFollowing}
                  isSignedIn={isSignedIn}
                  size="sm"
                  redirectTo="/app?tab=explore"
                />
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
