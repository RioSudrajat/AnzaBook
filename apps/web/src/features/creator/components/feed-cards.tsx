import { useState, type MouseEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Check,
  ChevronRight,
  EyeOff,
  FileText,
  Heart,
  Lock,
  MapPin,
  MessageCircle,
  Quote,
  Share2,
} from "lucide-react";
import { estimateArticleReadingMinutes } from "@starter/shared/article-content";
import type { CreatorPostDto, ExplorePostItemDto } from "@starter/shared/types";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { VerifiedBadge } from "@/components/profile/verified-badge";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import { BookCover } from "@/features/books/components/book-cover";
import { QuotePostCard } from "@/features/share/components/quote-post-card";
import { SessionPostCard } from "@/features/share/components/session-post-card";
import { useMySocialProfile } from "@/features/social/hooks";
import { isUsableAssetUrl } from "@/lib/media-url";
import {
  useDeleteCreatorPost,
  useDeleteDiscussionTarget,
  useToggleDiscussionLike,
} from "../hooks";
import { ArticleShareDialog } from "./article-share-dialog";
import { ContentMoreMenu } from "./content-more-menu";

function formatRelativeDate(iso: string | null): string {
  if (!iso) return "";
  const diffMs = Date.now() - new Date(iso).getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return "baru saja";
  if (diffMin < 60) return `${diffMin} mnt`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} hari`;
  return new Date(iso).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
  });
}

function AuthorAvatar({
  name,
  image,
  username,
}: {
  name: string;
  image: string | null;
  username: string | null;
}) {
  const avatar = (
    <EntityAvatar src={image} name={name} size="sm" shape="circle" />
  );

  if (!username) return avatar;
  return (
    <Link
      to="/u/$username"
      params={{ username }}
      aria-label={`Profil ${name}`}
      className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {avatar}
    </Link>
  );
}

function FeedAuthorHeader({
  post,
  extraMeta,
}: {
  post: CreatorPostDto;
  extraMeta?: string;
}) {
  const authorHref = post.author.username ? `/u/${post.author.username}` : null;
  const dateLabel = formatRelativeDate(post.publishedAt ?? post.createdAt);

  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2.5 min-w-0">
        <AuthorAvatar
          name={post.author.name}
          image={post.author.image}
          username={post.author.username}
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            {authorHref ? (
              <Link
                to="/u/$username"
                params={{ username: post.author.username! }}
                className="text-sm font-semibold text-foreground hover:underline truncate"
              >
                {post.author.name}
              </Link>
            ) : (
              <span className="text-sm font-semibold text-foreground truncate">
                {post.author.name}
              </span>
            )}
            {post.author.authorStatus === "verified" && (
              <VerifiedBadge entityType="author" size="xs" />
            )}
            <span className="text-xs text-muted-foreground font-mono">
              · {dateLabel}
              {extraMeta ? ` · ${extraMeta}` : ""}
            </span>
          </div>
          {post.author.username && (
            <p className="text-xs text-muted-foreground truncate">
              @{post.author.username}
            </p>
          )}
        </div>
      </div>

      {post.accessTier === "paid" && (
        <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-foreground shrink-0">
          <Lock className="size-3" aria-hidden="true" />
          Berbayar
        </span>
      )}
    </div>
  );
}

function FeedActionBar({
  liked,
  likeCount,
  likeDisabled = false,
  onLike,
  commentCount,
  onReplyClick,
  shareUrl,
}: {
  liked: boolean;
  likeCount: number;
  likeDisabled?: boolean;
  onLike: () => void;
  commentCount: number;
  onReplyClick?: () => void;
  shareUrl?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: MouseEvent) => {
    e.stopPropagation();
    try {
      const targetUrl = shareUrl
        ? new URL(shareUrl, window.location.origin).toString()
        : window.location.href;
      void navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted browsers.
    }
  };

  return (
    <div
      className="flex items-center gap-4 pt-1 text-xs text-muted-foreground"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={onLike}
        disabled={likeDisabled}
        aria-pressed={liked}
        aria-label={liked ? "Batal sukai" : "Sukai"}
        className={`inline-flex min-h-9 items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
          liked ? "text-[var(--color-accent-text)]" : "hover:text-foreground"
        }`}
      >
        <Heart
          className={`size-[18px] ${liked ? "fill-current" : ""}`}
          aria-hidden="true"
        />
        <span className="font-mono tabular-nums">{likeCount}</span>
      </button>

      {onReplyClick ? (
        <button
          type="button"
          onClick={onReplyClick}
          className="inline-flex min-h-9 items-center gap-1.5 hover:text-foreground transition-colors cursor-pointer"
          aria-label={`Lihat ${commentCount} balasan`}
        >
          <MessageCircle className="size-[18px]" aria-hidden="true" />
          <span className="font-mono tabular-nums">{commentCount}</span>
        </button>
      ) : (
        <span className="inline-flex min-h-9 items-center gap-1.5">
          <MessageCircle className="size-[18px]" aria-hidden="true" />
          <span className="font-mono tabular-nums">{commentCount}</span>
        </span>
      )}

      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex min-h-9 items-center gap-1 hover:text-foreground cursor-pointer"
        aria-label="Salin tautan"
      >
        {copied ? (
          <Check className="size-[18px] text-emerald-600" aria-hidden="true" />
        ) : (
          <Share2 className="size-[18px]" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}

function PaywalledPostCta({ authorName }: { authorName: string }) {
  return (
    <div className="rounded-xl border border-[var(--color-accent)]/35 bg-[var(--color-accent-soft)]/50 p-4 space-y-2">
      <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
        <Lock
          className="size-3.5 text-[var(--color-accent-text)]"
          aria-hidden="true"
        />
        <span>Konten Khusus Pelanggan Berbayar</span>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Aktifkan keanggotaan Nakama untuk membaca cerita dan artikel berbayar
        dari {authorName}.
      </p>
      <Link
        to="/membership"
        className="inline-flex min-h-9 items-center rounded-lg bg-[var(--color-accent)] px-3.5 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95"
      >
        Lihat Paket Nakama
      </Link>
    </div>
  );
}

export function NoteFeedCard({
  post,
  likedByMe = false,
  isSignedIn = false,
}: {
  post: CreatorPostDto;
  likedByMe?: boolean;
  isSignedIn?: boolean;
}) {
  const navigate = useNavigate();
  const { data: myProfile } = useMySocialProfile(isSignedIn);
  const likeMutation = useToggleDiscussionLike("note", post.id);
  const deletePostMutation = useDeleteCreatorPost();
  const [optimisticLiked, setOptimisticLiked] = useState<boolean | null>(null);
  const [spoilerRevealed, setSpoilerRevealed] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const isHidden = !post.isPaywalled && post.hasSpoiler && !spoilerRevealed;
  const dateLabel = formatRelativeDate(post.publishedAt ?? post.createdAt);
  const isOwner = Boolean(myProfile?.id && myProfile.id === post.authorUserId);
  const authorLabel = post.author.username
    ? `@${post.author.username}`
    : post.author.name;
  const liked = optimisticLiked ?? likedByMe;
  const displayLikes =
    optimisticLiked === null
      ? post.likeCount
      : Math.max(
          0,
          post.likeCount +
            (optimisticLiked === likedByMe ? 0 : optimisticLiked ? 1 : -1),
        );

  const handleLike = () => {
    if (!isSignedIn || !myProfile?.id) {
      void navigate({ to: "/sign-in", search: { redirect: "/app" } });
      return;
    }
    setOptimisticLiked(!liked);
    likeMutation.mutate(undefined, {
      onSettled: () => setOptimisticLiked(null),
    });
  };

  const openNoteDetail = () => {
    void navigate({ to: "/notes/$id", params: { id: post.id } });
  };

  const handleCardClick = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("a, button, dialog")) return;
    openNoteDetail();
  };

  const images = (
    post.mediaUrls && post.mediaUrls.length > 0
      ? post.mediaUrls
      : post.coverUrl
        ? [post.coverUrl]
        : []
  ).filter((url): url is string => isUsableAssetUrl(url));

  return (
    <article
      onClick={handleCardClick}
      className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3.5 sm:px-5 sm:py-4 transition-colors hover:border-foreground/20 cursor-pointer"
    >
      <div className="grid grid-cols-[36px_minmax(0,1fr)] gap-3">
        <div className="pt-0.5">
          <AuthorAvatar
            name={post.author.name}
            image={post.author.image}
            username={post.author.username}
          />
        </div>

        <div className="min-w-0 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 min-w-0 text-sm">
              {post.author.username ? (
                <Link
                  to="/u/$username"
                  params={{ username: post.author.username }}
                  className="font-semibold text-foreground hover:underline truncate max-w-[14rem]"
                >
                  {post.author.username}
                </Link>
              ) : (
                <span className="font-semibold text-foreground truncate max-w-[14rem]">
                  {post.author.name}
                </span>
              )}

              {post.author.authorStatus === "verified" && (
                <VerifiedBadge entityType="author" size="xs" />
              )}

              {post.topicTag && (
                <>
                  <ChevronRight
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Link
                    to="/app"
                    search={{ tab: "explore", topic: post.topicTag }}
                    className="font-medium text-[var(--color-accent-text)] hover:underline truncate max-w-[12rem]"
                  >
                    {post.topicTag}
                  </Link>
                </>
              )}

              <span className="text-xs text-muted-foreground ml-0.5">
                {dateLabel}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {post.accessTier === "paid" && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-foreground">
                  <Lock className="size-3" aria-hidden="true" />
                  Berbayar
                </span>
              )}
              <ContentMoreMenu
                targetType="post"
                targetId={post.id}
                authorId={post.authorUserId}
                authorLabel={authorLabel}
                isOwner={isOwner}
                isSignedIn={Boolean(myProfile?.id)}
                sharePath={`/notes/${encodeURIComponent(post.id)}`}
                onDelete={
                  isOwner
                    ? async () => {
                        await deletePostMutation.mutateAsync(post.id);
                      }
                    : undefined
                }
                onRequireSignIn={() => {
                  void navigate({
                    to: "/sign-in",
                    search: { redirect: "/app" },
                  });
                }}
              />
            </div>
          </div>

          {post.isPaywalled ? (
            <PaywalledPostCta authorName={post.author.name} />
          ) : (
            <div className="relative">
              <div
                className={`space-y-2.5 ${isHidden ? "select-none blur-md" : ""}`}
                aria-hidden={isHidden}
              >
                <p className="whitespace-pre-line break-words text-[15px] leading-[1.48] text-foreground">
                  {post.bodyText}
                </p>

                {post.quoteText && (
                  <blockquote className="flex items-start gap-2.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 py-2.5 font-serif text-sm italic leading-relaxed text-foreground">
                    <Quote
                      className="mt-0.5 size-4 shrink-0 text-[var(--color-accent-text)]"
                      aria-hidden="true"
                    />
                    <span>“{post.quoteText}”</span>
                  </blockquote>
                )}

                {images.length === 1 && (
                  <div className="pt-0.5">
                    <button
                      type="button"
                      onClick={() => setLightboxUrl(images[0])}
                      className="block max-w-full overflow-hidden rounded-xl border border-[var(--color-rule)] bg-muted cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <img
                        src={images[0]}
                        alt="Lampiran cerita"
                        className="block h-auto w-auto max-h-[430px] sm:max-h-[480px] max-w-full object-contain"
                        loading="lazy"
                      />
                    </button>
                  </div>
                )}

                {images.length > 1 && (
                  <div className="pt-0.5 flex gap-2 overflow-x-auto snap-x snap-mandatory pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {images.map((url, idx) => (
                      <button
                        key={`${url}-${idx}`}
                        type="button"
                        onClick={() => setLightboxUrl(url)}
                        className="relative shrink-0 snap-start overflow-hidden rounded-xl border border-[var(--color-rule)] bg-muted cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        <img
                          src={url}
                          alt={`Lampiran cerita ${idx + 1}`}
                          className="block h-[240px] sm:h-[280px] w-auto max-w-[78vw] sm:max-w-[340px] object-cover"
                          loading="lazy"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {isHidden && (
                <button
                  type="button"
                  onClick={() => setSpoilerRevealed(true)}
                  className="absolute inset-0 flex items-center justify-center gap-2 rounded-xl text-sm font-semibold text-foreground cursor-pointer"
                >
                  <span className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 shadow-sm">
                    <EyeOff className="size-4" aria-hidden="true" />
                    Ada spoiler, ketuk untuk lihat
                  </span>
                </button>
              )}
            </div>
          )}

          {post.spot && (
            <Link
              to="/spots"
              search={{ spot: post.spot.slug }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs text-foreground hover:border-foreground/30"
            >
              <MapPin
                className="size-3.5 text-[var(--color-accent-text)]"
                aria-hidden="true"
              />
              {post.spot.name}, {post.spot.city}
            </Link>
          )}

          {post.quotedBook && (
            <Link
              to="/books/$slug"
              params={{ slug: post.quotedBook.slug }}
              className="flex items-center gap-3 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-2.5 hover:border-foreground/30 transition-colors"
            >
              <div className="w-9 shrink-0">
                <BookCover
                  book={{
                    title: post.quotedBook.title,
                    author: post.quotedBook.author,
                    coverUrl: post.quotedBook.coverUrl,
                    coverColor: post.quotedBook.coverColor,
                  }}
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-serif text-sm font-bold text-foreground truncate">
                  {post.quotedBook.title}
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {post.quotedBook.author}
                </p>
              </div>
            </Link>
          )}

          <FeedActionBar
            liked={liked}
            likeCount={displayLikes}
            likeDisabled={likeMutation.isPending}
            onLike={handleLike}
            commentCount={post.commentCount}
            onReplyClick={openNoteDetail}
            shareUrl={`/notes/${encodeURIComponent(post.id)}`}
          />
        </div>
      </div>

      {lightboxUrl && (
        <ImageLightbox url={lightboxUrl} onClose={() => setLightboxUrl(null)} />
      )}
    </article>
  );
}

export function ArticleFeedCard({
  post,
  likedByMe = false,
  isSignedIn = false,
  preview = false,
}: {
  post: CreatorPostDto;
  likedByMe?: boolean;
  isSignedIn?: boolean;
  preview?: boolean;
}) {
  const navigate = useNavigate();
  const { data: myProfile } = useMySocialProfile(isSignedIn && !preview);
  const likeMutation = useToggleDiscussionLike("article", post.id);
  const deletePostMutation = useDeleteCreatorPost();

  const [optimisticLiked, setOptimisticLiked] = useState<boolean | null>(null);
  const [spoilerRevealed, setSpoilerRevealed] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const isOwner = Boolean(
    !preview && myProfile?.id && myProfile.id === post.authorUserId,
  );
  const authorLabel = post.author.username
    ? `@${post.author.username}`
    : post.author.name;
  const liked = optimisticLiked ?? likedByMe;
  const displayLikes =
    optimisticLiked === null
      ? post.likeCount
      : Math.max(
          0,
          post.likeCount +
            (optimisticLiked === likedByMe ? 0 : optimisticLiked ? 1 : -1),
        );

  const readMinutes =
    post.readingTimeMinutes ??
    estimateArticleReadingMinutes(
      post.wordCount && post.wordCount > 0
        ? post.wordCount
        : post.bodyText || post.excerpt || "",
    );
  const dateLabel = formatRelativeDate(post.publishedAt ?? post.createdAt);
  const hasCover = isUsableAssetUrl(post.coverUrl);
  const isSpoilerHidden =
    !preview && !post.isPaywalled && post.hasSpoiler && !spoilerRevealed;
  const articlePath = `/articles/${encodeURIComponent(post.id)}`;

  const requireSignIn = () => {
    void navigate({ to: "/sign-in", search: { redirect: articlePath } });
  };

  const handleLike = () => {
    if (preview) return;
    if (!isSignedIn || !myProfile?.id) {
      requireSignIn();
      return;
    }
    setOptimisticLiked(!liked);
    likeMutation.mutate(undefined, {
      onSettled: () => setOptimisticLiked(null),
    });
  };

  const displayTitle = post.title || "Artikel Tanpa Judul";
  const subtitleText = post.isPaywalled
    ? post.excerpt
    : post.excerpt || post.bodyText;

  const titleNode = (
    <h3
      className={`font-serif text-xl sm:text-[22px] font-bold leading-[1.24] tracking-[-0.015em] line-clamp-2 ${
        hasCover ? "text-white" : "text-foreground"
      }`}
    >
      {displayTitle}
    </h3>
  );

  return (
    <>
      <article className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3.5 sm:px-5 sm:py-4 space-y-3 transition-colors hover:border-foreground/20">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <FeedAuthorHeader
              post={post}
              extraMeta={`${readMinutes} mnt baca`}
            />
          </div>
          {!preview && (
            <ContentMoreMenu
              targetType="post"
              targetId={post.id}
              authorId={post.authorUserId}
              authorLabel={authorLabel}
              isOwner={isOwner}
              isSignedIn={Boolean(myProfile?.id)}
              sharePath={articlePath}
              onDelete={
                isOwner
                  ? async () => {
                      await deletePostMutation.mutateAsync(post.id);
                    }
                  : undefined
              }
              onRequireSignIn={requireSignIn}
            />
          )}
        </div>

        <div
          className={`anza-article-card group w-full max-w-full overflow-hidden rounded-xl border border-[var(--color-rule)] transition-colors ${
            hasCover
              ? `flex flex-col justify-end bg-[#14110e] ${
                  preview ? "aspect-[16/10]" : "aspect-[5/4] sm:aspect-[16/10]"
                }`
              : "bg-[var(--color-paper-3)]/45"
          }`}
        >
          {!preview && (
            <Link
              to="/articles/$id"
              params={{ id: post.id }}
              aria-label={`Baca artikel ${displayTitle}`}
              className="anza-article-card-link absolute inset-0 z-[1] rounded-xl focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--color-focus)]"
            />
          )}

          {hasCover && (
            <>
              <img
                src={post.coverUrl!}
                alt={displayTitle}
                className={`absolute inset-0 size-full object-cover transition-transform duration-300 ease-out motion-reduce:transition-none ${
                  isSpoilerHidden
                    ? "scale-105 blur-xl"
                    : "group-hover:scale-[1.02] motion-reduce:group-hover:scale-100"
                }`}
                loading="lazy"
                decoding="async"
              />
              {/* Progressive frosted blur over the lower photo region behind title and subtitle */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[58%] backdrop-blur-xl"
                style={{
                  WebkitMaskImage:
                    "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.65) 36%, black 68%)",
                  maskImage:
                    "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.65) 36%, black 68%)",
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[66%]"
                style={{
                  background:
                    "linear-gradient(to bottom, rgba(16,13,10,0) 0%, rgba(16,13,10,0.48) 46%, rgba(16,13,10,0.82) 100%)",
                }}
              />
            </>
          )}

          <div
            className={`relative z-[2] pointer-events-none ${
              hasCover ? "p-4 sm:p-5 space-y-2" : "p-4 sm:p-5 space-y-2.5"
            }`}
          >
            {titleNode}

            {post.isPaywalled ? (
              <div className="space-y-2">
                {subtitleText && (
                  <p
                    className={`line-clamp-2 text-sm leading-relaxed ${
                      hasCover ? "text-white/85" : "text-muted-foreground"
                    }`}
                  >
                    {subtitleText}
                  </p>
                )}
                <div
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                    hasCover
                      ? "border-white/25 bg-black/45 text-white backdrop-blur-sm"
                      : "border-[var(--color-accent)]/35 bg-[var(--color-accent-soft)]/55 text-foreground"
                  }`}
                >
                  <Lock
                    className={`size-3.5 ${
                      hasCover
                        ? "text-white"
                        : "text-[var(--color-accent-text)]"
                    }`}
                    aria-hidden="true"
                  />
                  <span>Artikel Khusus Pelanggan Nakama</span>
                </div>
              </div>
            ) : (
              <div className="relative">
                <div
                  className={`space-y-2 ${isSpoilerHidden ? "select-none blur-md" : ""}`}
                  aria-hidden={isSpoilerHidden}
                >
                  {subtitleText && (
                    <p
                      className={`text-sm leading-relaxed ${
                        hasCover
                          ? "line-clamp-2 text-white/85"
                          : "line-clamp-3 text-muted-foreground"
                      }`}
                    >
                      {subtitleText}
                    </p>
                  )}
                </div>

                {isSpoilerHidden && (
                  <button
                    type="button"
                    onClick={() => setSpoilerRevealed(true)}
                    className="pointer-events-auto relative z-[2] mt-1 inline-flex min-h-10 items-center gap-2 rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 text-xs font-semibold text-foreground shadow-sm cursor-pointer"
                  >
                    <EyeOff className="size-4" aria-hidden="true" />
                    Ada spoiler, ketuk untuk lihat
                  </button>
                )}
              </div>
            )}

            <div
              className={`flex flex-wrap items-center gap-2 pt-1 text-xs ${
                hasCover ? "text-white/80" : "text-muted-foreground"
              }`}
            >
              {!hasCover && (
                <FileText
                  className="size-3.5 shrink-0 text-[var(--color-accent-text)]"
                  aria-hidden="true"
                />
              )}
              <span className="font-mono text-[11px] tabular-nums">
                {readMinutes} mnt baca · {dateLabel}
              </span>
              {post.topicTag &&
                (preview ? (
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                      hasCover
                        ? "border-white/25 bg-black/35 text-white backdrop-blur-sm"
                        : "border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-accent-text)]"
                    }`}
                  >
                    {post.topicTag}
                  </span>
                ) : (
                  <Link
                    to="/app"
                    search={{ tab: "explore", topic: post.topicTag }}
                    className={`pointer-events-auto relative z-[2] inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium hover:underline ${
                      hasCover
                        ? "border-white/25 bg-black/35 text-white backdrop-blur-sm hover:bg-black/50"
                        : "border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-accent-text)]"
                    }`}
                  >
                    {post.topicTag}
                  </Link>
                ))}
            </div>
          </div>
        </div>

        {!preview && (
          <div className="flex items-center justify-between gap-2 pt-0.5 text-xs text-muted-foreground">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={handleLike}
                disabled={likeMutation.isPending}
                aria-pressed={liked}
                aria-label={liked ? "Batal sukai artikel" : "Sukai artikel"}
                className={`inline-flex min-h-10 items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
                  liked
                    ? "text-[var(--color-accent-text)]"
                    : "hover:text-foreground"
                }`}
              >
                <Heart
                  className={`size-[18px] ${liked ? "fill-current" : ""}`}
                  aria-hidden="true"
                />
                <span className="font-mono tabular-nums">{displayLikes}</span>
              </button>

              <Link
                to="/articles/$id"
                params={{ id: post.id }}
                hash="diskusi"
                aria-label={`Lihat ${post.commentCount} komentar artikel`}
                className="inline-flex min-h-10 items-center gap-1.5 hover:text-foreground transition-colors"
              >
                <MessageCircle className="size-[18px]" aria-hidden="true" />
                <span className="font-mono tabular-nums">
                  {post.commentCount}
                </span>
              </Link>
            </div>

            <button
              type="button"
              onClick={() => setShareOpen(true)}
              aria-label="Bagikan artikel"
              className="inline-flex min-h-10 items-center gap-1.5 hover:text-foreground cursor-pointer"
            >
              <Share2 className="size-[18px]" aria-hidden="true" />
            </button>
          </div>
        )}
      </article>

      {shareOpen && (
        <ArticleShareDialog
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          article={{
            id: post.id,
            title: post.title || "Artikel AnzaBook",
            excerpt: post.excerpt,
            coverUrl: hasCover ? post.coverUrl : null,
            topicTag: post.topicTag,
            readingTimeMinutes: readMinutes,
            authorName: post.author.name,
          }}
          viewerName={myProfile?.name ?? null}
        />
      )}
    </>
  );
}

export function SocialPostFeedCard({
  kind,
  post,
  likeCount = 0,
  commentCount = 0,
  likedByMe = false,
  isSignedIn = false,
}: {
  kind: "quote" | "session";
  post: ExplorePostItemDto;
  likeCount?: number;
  commentCount?: number;
  likedByMe?: boolean;
  isSignedIn?: boolean;
}) {
  const navigate = useNavigate();
  const { data: myProfile } = useMySocialProfile(isSignedIn);
  const likeMutation = useToggleDiscussionLike(kind, post.id);
  const deleteTargetMutation = useDeleteDiscussionTarget();
  const [optimisticLiked, setOptimisticLiked] = useState<boolean | null>(null);
  const [copied, setCopied] = useState(false);

  const isOwner = Boolean(myProfile?.id && myProfile.id === post.author.id);
  const authorLabel = post.author.username
    ? `@${post.author.username}`
    : post.author.name;
  const dateLabel = formatRelativeDate(post.createdAt);
  const sharePath = `/discussions/${encodeURIComponent(kind)}/${encodeURIComponent(post.id)}`;
  const liked = optimisticLiked ?? likedByMe;
  const displayLikes =
    optimisticLiked === null
      ? likeCount
      : Math.max(
          0,
          likeCount +
            (optimisticLiked === likedByMe ? 0 : optimisticLiked ? 1 : -1),
        );

  const openDiscussion = () => {
    void navigate({
      to: "/discussions/$type/$id",
      params: { type: kind, id: post.id },
    });
  };

  const handleCardClick = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("a, button, dialog")) return;
    openDiscussion();
  };

  const handleLike = () => {
    if (!myProfile?.id) {
      void navigate({ to: "/sign-in", search: { redirect: "/app" } });
      return;
    }
    setOptimisticLiked(!liked);
    likeMutation.mutate(undefined, {
      onSettled: () => setOptimisticLiked(null),
    });
  };

  const handleCopy = (e: MouseEvent) => {
    e.stopPropagation();
    try {
      const targetUrl = new URL(sharePath, window.location.origin).toString();
      void navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures.
    }
  };

  return (
    <article
      onClick={handleCardClick}
      className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3.5 sm:px-5 sm:py-4 transition-colors hover:border-foreground/20 cursor-pointer"
    >
      <div className="grid grid-cols-[36px_minmax(0,1fr)] gap-3">
        <div className="pt-0.5">
          <AuthorAvatar
            name={post.author.name}
            image={post.author.image}
            username={post.author.username}
          />
        </div>

        <div className="min-w-0 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 min-w-0 text-sm">
              {post.author.username ? (
                <Link
                  to="/u/$username"
                  params={{ username: post.author.username }}
                  className="font-semibold text-foreground hover:underline truncate max-w-[14rem]"
                >
                  {post.author.username}
                </Link>
              ) : (
                <span className="font-semibold text-foreground truncate max-w-[14rem]">
                  {post.author.name}
                </span>
              )}
              <ChevronRight
                className="size-3.5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span className="font-medium text-[var(--color-accent-text)]">
                {kind === "quote" ? "Kutipan" : "Sesi Baca"}
              </span>
              <span className="text-xs text-muted-foreground ml-0.5">
                {dateLabel}
              </span>
            </div>

            <ContentMoreMenu
              targetType={kind}
              targetId={post.id}
              authorId={post.author.id}
              authorLabel={authorLabel}
              isOwner={isOwner}
              isSignedIn={Boolean(myProfile?.id)}
              sharePath={sharePath}
              onDelete={
                isOwner
                  ? async () => {
                      await deleteTargetMutation.mutateAsync({
                        targetType: kind,
                        id: post.id,
                      });
                    }
                  : undefined
              }
              onRequireSignIn={() => {
                void navigate({ to: "/sign-in", search: { redirect: "/app" } });
              }}
            />
          </div>

          {kind === "quote" ? (
            <QuotePostCard post={post} variant="feed" as="div" />
          ) : (
            <SessionPostCard post={post} variant="feed" as="div" />
          )}

          <div
            className="flex items-center gap-4 pt-1 text-xs text-muted-foreground"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={handleLike}
              disabled={likeMutation.isPending}
              aria-pressed={liked}
              aria-label={liked ? "Batal sukai" : "Sukai"}
              className={`inline-flex min-h-9 items-center gap-1.5 transition-colors cursor-pointer ${
                liked
                  ? "text-[var(--color-accent-text)]"
                  : "hover:text-foreground"
              }`}
            >
              <Heart
                className={`size-[18px] ${liked ? "fill-current" : ""}`}
                aria-hidden="true"
              />
              <span className="font-mono tabular-nums">{displayLikes}</span>
            </button>

            <button
              type="button"
              onClick={openDiscussion}
              aria-label={`Lihat ${commentCount} balasan`}
              className="inline-flex min-h-9 items-center gap-1.5 hover:text-foreground transition-colors cursor-pointer"
            >
              <MessageCircle className="size-[18px]" aria-hidden="true" />
              <span className="font-mono tabular-nums">{commentCount}</span>
            </button>

            <button
              type="button"
              onClick={handleCopy}
              aria-label="Salin tautan"
              className="inline-flex min-h-9 items-center hover:text-foreground cursor-pointer"
            >
              {copied ? (
                <Check
                  className="size-[18px] text-emerald-600"
                  aria-hidden="true"
                />
              ) : (
                <Share2 className="size-[18px]" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
