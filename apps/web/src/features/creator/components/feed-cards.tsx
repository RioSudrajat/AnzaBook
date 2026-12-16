import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Check,
  ChevronRight,
  EyeOff,
  Heart,
  Lock,
  MapPin,
  MessageCircle,
  Quote,
  Share2,
  X,
} from "lucide-react";
import type { CreatorPostDto, ExplorePostItemDto } from "@starter/shared/types";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { VerifiedBadge } from "@/components/profile/verified-badge";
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

function estimateReadingMinutes(bodyText: string): number {
  const words = bodyText.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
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
        Aktifkan keanggotaan Nakama untuk membaca catatan dan artikel berbayar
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

function ImageLightbox({ url, onClose }: { url: string; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      className="m-auto max-h-[92vh] max-w-[94vw] overflow-visible bg-transparent p-0 backdrop:bg-black/80"
    >
      <div className="relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup pratinjau gambar"
          className="absolute -top-3 -right-3 inline-flex size-10 items-center justify-center rounded-full bg-black/80 text-white shadow-lg hover:bg-black cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
        <img
          src={url}
          alt="Pratinjau lampiran catatan"
          className="block max-h-[88vh] max-w-[90vw] rounded-2xl object-contain shadow-2xl"
        />
      </div>
    </dialog>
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
                        alt="Lampiran catatan"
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
                          alt={`Lampiran catatan ${idx + 1}`}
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
}: {
  post: CreatorPostDto;
  likedByMe?: boolean;
  isSignedIn?: boolean;
}) {
  const navigate = useNavigate();
  const { data: myProfile } = useMySocialProfile(isSignedIn);
  const likeMutation = useToggleDiscussionLike("article", post.id);
  const deletePostMutation = useDeleteCreatorPost();
  const [optimisticLiked, setOptimisticLiked] = useState<boolean | null>(null);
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

  const openDetail = () => {
    void navigate({
      to: "/discussions/$type/$id",
      params: { type: "article", id: post.id },
    });
  };

  const handleCardClick = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("a, button, dialog")) return;
    openDetail();
  };

  const readMinutes = estimateReadingMinutes(
    post.bodyText || post.excerpt || "",
  );
  const hasCover = isUsableAssetUrl(post.coverUrl);

  return (
    <article
      onClick={handleCardClick}
      className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 sm:p-5 space-y-3 transition-colors hover:border-foreground/20 cursor-pointer"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <FeedAuthorHeader
            post={post}
            extraMeta={`Artikel · ${readMinutes} mnt baca`}
          />
        </div>
        <ContentMoreMenu
          targetType="post"
          targetId={post.id}
          authorId={post.authorUserId}
          authorLabel={authorLabel}
          isOwner={isOwner}
          isSignedIn={Boolean(myProfile?.id)}
          sharePath={`/discussions/article/${encodeURIComponent(post.id)}`}
          onDelete={
            isOwner
              ? async () => {
                  await deletePostMutation.mutateAsync(post.id);
                }
              : undefined
          }
          onRequireSignIn={() => {
            void navigate({ to: "/sign-in", search: { redirect: "/app" } });
          }}
        />
      </div>

      <div
        className={
          hasCover
            ? "grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_148px] gap-4 items-start"
            : "space-y-2"
        }
      >
        <div className="min-w-0 space-y-2">
          <h3 className="font-serif text-lg sm:text-xl font-bold leading-snug text-foreground line-clamp-2">
            {post.title || "Artikel Tanpa Judul"}
          </h3>

          {post.isPaywalled ? (
            <PaywalledPostCta authorName={post.author.name} />
          ) : (
            <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">
              {post.excerpt || post.bodyText}
            </p>
          )}

          {post.topicTag && (
            <div className="pt-0.5">
              <Link
                to="/app"
                search={{ tab: "explore", topic: post.topicTag }}
                className="inline-flex items-center rounded-full border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-accent-text)] hover:underline"
              >
                {post.topicTag}
              </Link>
            </div>
          )}
        </div>

        {hasCover && (
          <div className="aspect-[16/10] w-full overflow-hidden rounded-xl border border-[var(--color-rule)] bg-muted shrink-0">
            <img
              src={post.coverUrl!}
              alt={post.title || "Sampul artikel"}
              className="size-full object-cover"
              loading="lazy"
            />
          </div>
        )}
      </div>

      <FeedActionBar
        liked={liked}
        likeCount={displayLikes}
        likeDisabled={likeMutation.isPending}
        onLike={handleLike}
        commentCount={post.commentCount}
        onReplyClick={openDetail}
        shareUrl={`/discussions/article/${encodeURIComponent(post.id)}`}
      />
    </article>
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
