import { Link } from "@tanstack/react-router";
import { TrendingUp } from "lucide-react";
import type { TrendingTopicDto } from "@starter/shared/types";

function resolveTopicEyebrow(topic: TrendingTopicDto): string {
  if (topic.postCount > 0 && topic.bookCount > 0) {
    return "Topik · Sedang tren";
  }
  if (topic.label.startsWith("#")) {
    return "Tagar · Sedang tren";
  }
  return "Sedang tren di AnzaBook";
}

function resolveTopicCountLabel(topic: TrendingTopicDto): string {
  const totalPosts = topic.postCount + topic.bookCount;
  return `${totalPosts.toLocaleString("id-ID")} postingan`;
}

export function ExploreTrendingSection({
  topics,
  limit = 6,
}: {
  topics: TrendingTopicDto[];
  limit?: number;
}) {
  const visibleTopics = topics.slice(0, limit);
  if (visibleTopics.length === 0) return null;

  return (
    <section aria-label="Topik sedang tren" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-serif text-lg font-bold text-foreground">
          Sedang Tren
        </h2>
        <Link
          to="/app"
          search={{ tab: "explore", scope: "latest" }}
          className="text-xs font-semibold text-[var(--color-accent-text)] hover:underline shrink-0"
        >
          Lihat semua
        </Link>
      </div>

      <ul
        aria-label="Daftar topik tren"
        className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] overflow-hidden divide-y divide-[var(--color-rule)]"
      >
        {visibleTopics.map((topic) => {
          const cleanLabel = topic.label.replace(/^#+/, "");
          return (
            <li key={`${topic.kind}:${topic.slug}`}>
              <Link
                to="/app"
                search={
                  topic.kind === "category"
                    ? {
                        tab: "explore",
                        category: cleanLabel,
                        scope: "top",
                      }
                    : {
                        tab: "explore",
                        topic: cleanLabel,
                        scope: "top",
                      }
                }
                className="group flex min-h-14 items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--color-paper-3)]/50 transition-colors focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="min-w-0 space-y-0.5">
                  <span className="block text-[11px] text-muted-foreground truncate">
                    {resolveTopicEyebrow(topic)}
                  </span>
                  <span className="block text-[15px] font-bold text-foreground group-hover:text-[var(--color-accent-text)] transition-colors truncate">
                    {topic.label}
                  </span>
                  <span className="block font-mono text-[11px] text-muted-foreground">
                    {resolveTopicCountLabel(topic)}
                  </span>
                </span>

                <TrendingUp
                  className="size-4 text-muted-foreground group-hover:text-[var(--color-accent-text)] transition-colors shrink-0"
                  aria-hidden="true"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
