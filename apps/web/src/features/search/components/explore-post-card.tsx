import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, Share2, Star } from "lucide-react";
import type { ExplorePostItemDto } from "@starter/shared/types";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { SocialPostFeedCard } from "@/features/creator/components/feed-cards";
import { PostShareDialog } from "@/features/share/components/post-share-dialog";

export function ExplorePostCard({
  post,
  isSignedIn = false,
}: {
  post: ExplorePostItemDto;
  isSignedIn?: boolean;
}) {
  const [isShareOpen, setIsShareOpen] = useState(false);

  if (post.type === "quote" || post.type === "session") {
    return (
      <SocialPostFeedCard
        kind={post.type}
        post={post}
        likeCount={post.likeCount}
        commentCount={post.commentCount}
        likedByMe={post.likedByMe}
        isSignedIn={isSignedIn}
      />
    );
  }

  const formattedDate = new Date(post.createdAt).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
  });

  return (
    <article className="rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-3 hover:border-foreground/30 transition-colors">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/u/$username"
          params={{ username: post.author.username || post.author.id }}
          className="flex items-center gap-2.5 min-w-0 group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring rounded-md"
        >
          <EntityAvatar
            src={post.author.image}
            name={post.author.name}
            size="xs"
            shape="circle"
          />
          <div className="min-w-0">
            <span className="text-xs font-semibold text-foreground group-hover:underline truncate block">
              {post.author.name}
            </span>
            <span className="text-[11px] font-mono text-muted-foreground">
              @{post.author.username || "pembaca"} · {formattedDate}
            </span>
          </div>
        </Link>

        {post.type === "review" && post.rating ? (
          <div
            className="flex items-center gap-0.5 text-amber-500 text-xs"
            aria-label={`Nilai ${post.rating} dari 5`}
          >
            {Array.from({ length: 5 }).map((_, i) => (
              <Star
                key={i}
                aria-hidden="true"
                className={`size-3.5 ${
                  i < (post.rating ?? 0)
                    ? "fill-amber-500 text-amber-500"
                    : "text-muted-foreground/30"
                }`}
              />
            ))}
          </div>
        ) : null}
      </div>

      <div className="space-y-3">
        <p className="text-xs sm:text-sm leading-relaxed text-foreground/90 whitespace-pre-line">
          {post.content}
        </p>

        <Link
          to="/books/$slug"
          params={{ slug: post.book.slug }}
          className="flex items-center gap-2.5 p-2 rounded-lg bg-[var(--color-paper)] hover:bg-[var(--color-paper-3)] border border-[var(--color-rule)] transition-colors w-fit max-w-full"
        >
          <BookOpen
            className="size-3.5 text-muted-foreground shrink-0"
            aria-hidden="true"
          />
          <span className="text-xs font-medium text-foreground truncate">
            {post.book.title}
          </span>
          <span className="text-[11px] text-muted-foreground truncate">
            oleh {post.book.author}
          </span>
        </Link>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1 text-muted-foreground text-xs">
        <button
          type="button"
          onClick={() => setIsShareOpen(true)}
          className="inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-md px-2.5 hover:bg-[var(--color-paper-3)] hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring cursor-pointer"
          aria-label="Bagikan ulasan"
        >
          <Share2 className="size-4" aria-hidden="true" />
          <span className="hidden sm:inline">Bagikan</span>
        </button>
      </div>

      <PostShareDialog
        post={isShareOpen ? post : null}
        onClose={() => setIsShareOpen(false)}
      />
    </article>
  );
}
