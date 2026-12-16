import { Link } from "@tanstack/react-router";
import { TrendingUp } from "lucide-react";
import type {
  ExploreTrendingHighlightDto,
  TrendingTopicDto,
} from "@starter/shared/types";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { BookCover } from "@/features/books/components/book-cover";
import { isUsableAssetUrl } from "@/lib/media-url";

function formatHighlightTime(iso: string | null): string {
  if (!iso) return "Sedang ramai";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "Sedang ramai";

  const diffMs = Date.now() - ts;
  if (diffMs < 0) {
    return new Date(ts).toLocaleDateString("id-ID", {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
  }

  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return "Baru saja";
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} hari lalu`;

  return new Date(ts).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
  });
}

function resolveTopicEyebrow(topic: TrendingTopicDto): string {
  if (topic.postCount > 0 && topic.bookCount > 0) {
    return "Topik & Pustaka · Sedang ramai";
  }
  if (topic.postCount > 0) {
    return "Topik Utasan · Sedang ramai";
  }
  return "Kategori Literasi · Sedang ramai";
}

function resolveTopicStats(topic: TrendingTopicDto): string {
  if (topic.postCount > 0 && topic.bookCount > 0) {
    return `${topic.postCount.toLocaleString("id-ID")} kiriman · ${topic.bookCount.toLocaleString("id-ID")} buku`;
  }
  if (topic.postCount > 0) {
    return `${topic.postCount.toLocaleString("id-ID")} kiriman`;
  }
  return `${topic.bookCount.toLocaleString("id-ID")} buku`;
}

export function ExploreTrendingSection({
  highlights,
  topics,
}: {
  highlights: ExploreTrendingHighlightDto[];
  topics: TrendingTopicDto[];
}) {
  const visibleHighlights = highlights.slice(0, 3);
  const visibleTopics = topics.slice(0, 4);

  if (visibleHighlights.length === 0 && visibleTopics.length === 0) {
    return null;
  }

  return (
    <section aria-label="Topik dan bahasan sedang ramai" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-serif text-lg font-bold text-foreground">
          Sedang Ramai
        </h2>
        <Link
          to="/app"
          search={{ tab: "explore", scope: "latest" }}
          className="text-xs font-semibold text-[var(--color-accent-text)] hover:underline shrink-0"
        >
          Lihat semua
        </Link>
      </div>

      <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] overflow-hidden divide-y divide-[var(--color-rule)]">
        {visibleHighlights.length > 0 ? (
          <ul className="divide-y divide-[var(--color-rule)]">
            {visibleHighlights.map((item) => {
              const metaParts = [
                formatHighlightTime(item.publishedAt),
                item.categoryLabel,
                item.metricLabel,
              ].filter((part): part is string => Boolean(part && part.trim()));

              return (
                <li key={`${item.kind}:${item.id}`}>
                  <Link
                    to={item.href as never}
                    className="group flex items-start justify-between gap-4 px-5 py-4 hover:bg-[var(--color-paper-3)]/50 transition-colors focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <div className="min-w-0 flex-1 space-y-2">
                      <h3 className="font-serif text-[15px] sm:text-base font-bold leading-snug text-foreground group-hover:text-[var(--color-accent-text)] transition-colors line-clamp-2">
                        {item.title}
                      </h3>

                      <div className="flex items-center gap-2 min-w-0 text-xs text-muted-foreground">
                        {item.authors.length > 0 ? (
                          <span className="flex items-center -space-x-1.5 shrink-0">
                            {item.authors.slice(0, 3).map((author, idx) => (
                              <EntityAvatar
                                key={`${item.id}-author-${idx}`}
                                src={author.avatarUrl}
                                name={author.name}
                                size="xs"
                                shape={
                                  author.kind === "user" ? "circle" : "rounded"
                                }
                                fit={
                                  author.kind === "publisher"
                                    ? "contain"
                                    : "cover"
                                }
                                className="size-5 text-[10px] ring-2 ring-[var(--color-paper-2)]"
                              />
                            ))}
                          </span>
                        ) : null}

                        <span className="truncate" suppressHydrationWarning>
                          {metaParts.join(" · ")}
                        </span>
                      </div>
                    </div>

                    {item.coverBook ? (
                      <div className="w-11 sm:w-12 shrink-0 self-center">
                        <BookCover
                          book={item.coverBook}
                          decorative
                          className="w-full shadow-xs"
                        />
                      </div>
                    ) : isUsableAssetUrl(item.imageUrl) ? (
                      <div className="size-14 sm:size-15 shrink-0 self-center overflow-hidden rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-3)]">
                        <img
                          src={item.imageUrl!}
                          alt={item.title}
                          className="size-full object-cover"
                          loading="lazy"
                        />
                      </div>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}

        {visibleTopics.length > 0 ? (
          <ul
            aria-label="Daftar topik tren"
            className="divide-y divide-[var(--color-rule)]"
          >
            {visibleTopics.map((topic) => (
              <li key={`${topic.kind}:${topic.slug}`}>
                <Link
                  to="/app"
                  search={
                    topic.kind === "category"
                      ? {
                          tab: "explore",
                          category: topic.label,
                          scope: "top",
                        }
                      : {
                          tab: "explore",
                          topic: topic.label,
                          scope: "top",
                        }
                  }
                  className="group flex min-h-14 items-center justify-between gap-3 px-5 py-3 hover:bg-[var(--color-paper-3)]/50 transition-colors focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="min-w-0 space-y-0.5">
                    <span className="block text-[11px] text-muted-foreground truncate">
                      {resolveTopicEyebrow(topic)}
                    </span>
                    <span className="block text-sm font-bold text-foreground group-hover:text-[var(--color-accent-text)] transition-colors truncate">
                      {topic.label}
                    </span>
                    <span className="block font-mono text-[11px] text-muted-foreground">
                      {resolveTopicStats(topic)}
                    </span>
                  </span>

                  <TrendingUp
                    className="size-4 text-muted-foreground group-hover:text-[var(--color-accent-text)] transition-colors shrink-0"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
