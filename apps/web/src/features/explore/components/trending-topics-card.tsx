import { useNavigate } from "@tanstack/react-router";
import { TrendingUp } from "lucide-react";
import type { TrendingTopicDto } from "@starter/shared/types";
import { useTrendingTopics } from "@/features/discovery/hooks";

export function TrendingTopicsCard({
  topics: providedTopics,
  limit = 6,
}: {
  topics?: TrendingTopicDto[];
  limit?: number;
}) {
  const navigate = useNavigate();
  const { data: fetchedTopics, isPending } = useTrendingTopics(
    limit,
    providedTopics === undefined,
  );

  const topics = providedTopics ?? fetchedTopics ?? [];

  if (providedTopics === undefined && isPending) {
    return (
      <section
        aria-label="Topik sedang ramai"
        className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-3"
      >
        <div className="h-4 w-28 rounded bg-[var(--color-paper-3)] animate-pulse" />
        <div className="space-y-2">
          {[1, 2, 3].map((row) => (
            <div
              key={row}
              className="h-10 rounded-lg bg-[var(--color-paper-3)] animate-pulse"
            />
          ))}
        </div>
      </section>
    );
  }

  if (topics.length === 0) return null;

  return (
    <section
      aria-label="Topik sedang ramai"
      className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-serif text-sm font-bold text-foreground">
          Sedang Ramai
        </h2>
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          Topik
        </span>
      </div>

      <ul className="divide-y divide-[var(--color-rule)]">
        {topics.slice(0, limit).map((topic, index) => {
          const stats =
            topic.postCount > 0 && topic.bookCount > 0
              ? `${topic.postCount} kiriman · ${topic.bookCount} buku`
              : topic.postCount > 0
                ? `${topic.postCount} kiriman`
                : `${topic.bookCount} buku`;

          return (
            <li key={`${topic.kind}:${topic.slug}`}>
              <button
                type="button"
                onClick={() => {
                  if (topic.kind === "category") {
                    void navigate({
                      to: "/app",
                      search: {
                        tab: "explore",
                        category: topic.label,
                        scope: "top",
                      },
                    });
                    return;
                  }
                  void navigate({
                    to: "/app",
                    search: {
                      tab: "explore",
                      topic: topic.label,
                      scope: "top",
                    },
                  });
                }}
                className="flex w-full min-h-11 items-start gap-2.5 py-2.5 text-left transition-colors hover:text-[var(--color-accent-text)] focus-visible:outline-2 focus-visible:outline-ring rounded-md cursor-pointer"
              >
                <span className="mt-0.5 font-mono text-[11px] font-semibold text-muted-foreground w-4 shrink-0">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">
                    {topic.label}
                  </span>
                  <span className="block font-mono text-[11px] text-muted-foreground">
                    {stats}
                  </span>
                </span>
                <TrendingUp
                  className="mt-1 size-3.5 text-muted-foreground shrink-0"
                  aria-hidden="true"
                />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
