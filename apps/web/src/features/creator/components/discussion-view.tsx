import { useRef, useState, type FormEvent, type MouseEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ChevronRight,
  EyeOff,
  Loader2,
  Lock,
  MapPin,
  Quote,
  X,
} from "lucide-react";
import type { DiscussionTargetType } from "@starter/shared/types";
import { NOTE_MAX_LENGTH } from "@starter/shared/validators/creator";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { EntityFollowButton } from "@/components/profile/entity-follow-button";
import { VerifiedBadge } from "@/components/profile/verified-badge";
import { SmartBackButton } from "@/components/smart-back-button";
import { Button } from "@/components/ui/button";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import { BookCover } from "@/features/books/components/book-cover";
import {
  useCreateDiscussionReply,
  useDeleteDiscussionReply,
  useDeleteDiscussionTarget,
  useDiscussionDetail,
  useToggleDiscussionLike,
  useToggleDiscussionReplyLike,
} from "@/features/creator/hooks";
import { ContentMoreMenu } from "@/features/creator/components/content-more-menu";
import { HomeRecommendationRail } from "@/features/creator/components/home-recommendation-rail";
import { AppShell } from "@/features/dashboard/components/app-shell";
import { QuotePostCard } from "@/features/share/components/quote-post-card";
import { SessionPostCard } from "@/features/share/components/session-post-card";
import { ApiError } from "@/lib/api/client";
import { isUsableAssetUrl } from "@/lib/media-url";
import {
  AncestorReplyRow,
  countAllDescendants,
  DiscussionActionBar,
  DiscussionThreadSection,
  findReplyPath,
  FocusedReplySection,
  formatRelativeDate,
} from "./discussion-thread-section";

type ViewerUser = {
  id: string;
  name: string;
  email: string;
  role?: string | null;
  image?: string | null;
} | null;

type DiscussionViewProps = {
  targetType: DiscussionTargetType;
  targetId: string;
  focusedReplyId?: string;
  viewerUser: ViewerUser;
};

const TARGET_TITLES: Record<DiscussionTargetType, string> = {
  note: "Cerita",
  article: "Artikel",
  quote: "Kutipan",
  session: "Sesi Baca",
};

export function DiscussionView({
  targetType,
  targetId,
  focusedReplyId,
  viewerUser,
}: DiscussionViewProps) {
  const navigate = useNavigate();
  const pageTitle = TARGET_TITLES[targetType];

  const [replyLimit, setReplyLimit] = useState(20);
  const detailQuery = useDiscussionDetail(
    targetType,
    targetId,
    focusedReplyId,
    replyLimit,
  );
  const likeMutation = useToggleDiscussionLike(targetType, targetId);
  const replyLikeMutation = useToggleDiscussionReplyLike(targetType, targetId);
  const replyMutation = useCreateDiscussionReply(targetType, targetId);
  const deleteTargetMutation = useDeleteDiscussionTarget();
  const deleteReplyMutation = useDeleteDiscussionReply(targetType, targetId);

  const replyInputRef = useRef<HTMLTextAreaElement>(null);
  const [replyText, setReplyText] = useState("");
  const scopeKey = `${targetType}:${targetId}:${focusedReplyId ?? "root"}`;
  const [inlineReplyState, setInlineReplyState] = useState<{
    scope: string;
    value: { id: string; label: string } | null;
  }>({ scope: scopeKey, value: null });
  const inlineReplyOverride =
    inlineReplyState.scope === scopeKey ? inlineReplyState.value : null;
  const setInlineReplyOverride = (next: { id: string; label: string } | null) =>
    setInlineReplyState({ scope: scopeKey, value: next });

  const [replyError, setReplyError] = useState<string | null>(null);
  const [actionErrorState, setActionErrorState] = useState<{
    scope: string;
    value: string | null;
  }>({ scope: scopeKey, value: null });
  const actionError =
    actionErrorState.scope === scopeKey ? actionErrorState.value : null;
  const setActionError = (next: string | null) =>
    setActionErrorState({ scope: scopeKey, value: next });

  const [spoilerRevealed, setSpoilerRevealed] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const detail = detailQuery.data;
  const baseSharePath = `/discussions/${encodeURIComponent(targetType)}/${encodeURIComponent(targetId)}`;

  const focusReply = (nextReplyId: string | undefined) => {
    setInlineReplyOverride(null);
    void navigate({
      to: "/discussions/$type/$id",
      params: { type: targetType, id: targetId },
      search: nextReplyId ? { replyId: nextReplyId } : {},
    });
  };

  const requireSignIn = () => {
    const redirectPath = focusedReplyId
      ? `${baseSharePath}?replyId=${encodeURIComponent(focusedReplyId)}`
      : baseSharePath;
    void navigate({
      to: "/sign-in",
      search: { redirect: redirectPath },
    });
  };

  const handleToggleLike = () => {
    if (!viewerUser) {
      requireSignIn();
      return;
    }
    likeMutation.mutate();
  };

  const handleToggleReplyLike = (replyId: string) => {
    if (!viewerUser) {
      requireSignIn();
      return;
    }
    replyLikeMutation.mutate(replyId);
  };

  if (detailQuery.isError) {
    const isNotFound =
      detailQuery.error instanceof ApiError && detailQuery.error.status === 404;
    return (
      <AppShell
        user={viewerUser}
        activeTab="home"
        title={pageTitle}
        fluid
        hideMobileChrome
      >
        <div
          role="alert"
          className="mx-auto my-12 max-w-md rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 text-center space-y-4"
        >
          <h2 className="font-serif text-lg font-bold text-foreground">
            {isNotFound
              ? `${pageTitle} tidak ditemukan`
              : `Gagal memuat ${pageTitle.toLowerCase()}`}
          </h2>
          <p className="text-sm text-muted-foreground">
            {isNotFound
              ? "Konten mungkin telah dihapus atau tidak lagi tersedia."
              : "Terjadi kendala saat mengambil diskusi. Periksa koneksi lalu coba lagi."}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {!isNotFound && (
              <Button
                type="button"
                variant="outline"
                onClick={() => void detailQuery.refetch()}
                className="min-h-11"
              >
                Coba Lagi
              </Button>
            )}
            <Button asChild className="min-h-11">
              <Link to="/app" search={{ tab: "home" }}>
                Kembali ke Beranda
              </Link>
            </Button>
          </div>
        </div>
      </AppShell>
    );
  }

  if (detailQuery.isLoading || !detail) {
    return (
      <AppShell
        user={viewerUser}
        activeTab="home"
        title={pageTitle}
        fluid
        hideMobileChrome
      >
        <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
          <Loader2
            className="mr-2 size-4 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          Memuat {pageTitle.toLowerCase()}…
        </div>
      </AppShell>
    );
  }

  const {
    creatorPost,
    socialPost,
    likeCount,
    commentCount,
    likedByMe,
    authorProfile,
    replies,
    hasMoreReplies,
  } = detail;

  const rootAuthor = creatorPost
    ? creatorPost.author
    : socialPost
      ? socialPost.author
      : {
          id: authorProfile.id,
          name: authorProfile.name,
          username: authorProfile.username,
          image: authorProfile.image,
          authorStatus: authorProfile.authorStatus,
        };
  const rootCreatedAt = creatorPost
    ? (creatorPost.publishedAt ?? creatorPost.createdAt)
    : (socialPost?.createdAt ?? null);
  const rootAuthorLabel = rootAuthor.username
    ? `@${rootAuthor.username}`
    : rootAuthor.name;

  const isOwnRootPost = Boolean(viewerUser && viewerUser.id === rootAuthor.id);
  const isOwnSidebarAuthor = Boolean(
    viewerUser && viewerUser.id === authorProfile.id,
  );
  const isHidden = Boolean(creatorPost?.hasSpoiler && !spoilerRevealed);
  const images = creatorPost
    ? (creatorPost.mediaUrls && creatorPost.mediaUrls.length > 0
        ? creatorPost.mediaUrls
        : creatorPost.coverUrl
          ? [creatorPost.coverUrl]
          : []
      ).filter((url): url is string => isUsableAssetUrl(url))
    : [];

  const replyPath = focusedReplyId
    ? findReplyPath(replies, focusedReplyId)
    : null;
  const focusedReply = replyPath ? replyPath[replyPath.length - 1] : null;
  const ancestorReplies = replyPath ? replyPath.slice(0, -1) : [];

  const activeParentId = inlineReplyOverride?.id ?? focusedReply?.id ?? null;
  const focusedAuthorLabel = focusedReply
    ? focusedReply.author.username
      ? `@${focusedReply.author.username}`
      : focusedReply.author.name
    : rootAuthorLabel;

  const directChildren = focusedReply ? focusedReply.children : replies;
  const visibleReplyCount = focusedReply
    ? countAllDescendants(focusedReply)
    : commentCount;

  const menuTargetType: "post" | "quote" | "session" =
    targetType === "quote"
      ? "quote"
      : targetType === "session"
        ? "session"
        : "post";

  const handleSubmitReply = async (event: FormEvent) => {
    event.preventDefault();
    if (!viewerUser) {
      requireSignIn();
      return;
    }
    const trimmed = replyText.trim();
    if (!trimmed) return;
    if (trimmed.length > NOTE_MAX_LENGTH) {
      setReplyError(`Balasan maksimal ${NOTE_MAX_LENGTH} karakter.`);
      return;
    }

    setReplyError(null);
    try {
      await replyMutation.mutateAsync({
        bodyText: trimmed,
        parentReplyId: activeParentId,
      });
      setReplyText("");
      setInlineReplyOverride(null);
    } catch (err) {
      setReplyError(
        err instanceof ApiError
          ? err.message
          : "Gagal mengirim balasan. Coba lagi.",
      );
    }
  };

  const handleDeleteReply = async (replyIdToDelete: string) => {
    setActionError(null);
    try {
      await deleteReplyMutation.mutateAsync(replyIdToDelete);
      if (focusedReply && replyIdToDelete === focusedReply.id) {
        const parentOfFocused = ancestorReplies[ancestorReplies.length - 1];
        focusReply(parentOfFocused?.id);
      }
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Gagal menghapus balasan. Coba lagi.",
      );
    }
  };

  const handleRootCardClick = (event: MouseEvent<HTMLElement>) => {
    if (!focusedReply) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("a, button, dialog")) return;
    focusReply(undefined);
  };

  return (
    <AppShell
      user={viewerUser}
      activeTab="home"
      title={pageTitle}
      fluid
      hideMobileChrome
    >
      <div className="flex flex-col xl:flex-row gap-6 xl:gap-8 items-start">
        <div className="flex-1 min-w-0 w-full max-w-3xl">
          <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--color-rule)] px-4 py-3 sm:px-5">
              <div className="flex items-center gap-3 min-w-0">
                <SmartBackButton
                  fallbackTo={focusedReplyId ? baseSharePath : "/app"}
                  label={<span className="sr-only">Kembali</span>}
                  className="inline-flex size-10 min-h-10 items-center justify-center rounded-full p-0 text-foreground hover:bg-muted"
                />
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-foreground leading-tight">
                    {pageTitle}
                  </h2>
                  <p className="text-[11px] text-muted-foreground">
                    {visibleReplyCount} balasan ·{" "}
                    {focusedReply ? focusedReply.likeCount : likeCount} suka
                  </p>
                </div>
              </div>
            </div>

            {actionError && (
              <div
                role="alert"
                className="flex items-center justify-between gap-2 border-b border-destructive/20 bg-destructive/5 px-4 py-2 text-xs text-destructive sm:px-5"
              >
                <span>{actionError}</span>
                <button
                  type="button"
                  onClick={() => setActionError(null)}
                  aria-label="Tutup pesan kesalahan"
                  className="inline-flex size-6 items-center justify-center rounded-full hover:bg-destructive/10 cursor-pointer"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            <div className="border-b border-[var(--color-rule)]">
              <article
                onClick={handleRootCardClick}
                className={`px-4 pt-4 sm:px-5 sm:pt-5 ${
                  focusedReply
                    ? "pb-2 cursor-pointer hover:bg-muted/20 transition-colors"
                    : "pb-4 sm:pb-5"
                }`}
              >
                <div className="grid grid-cols-[36px_minmax(0,1fr)] gap-3">
                  <div className="flex flex-col items-center pt-0.5">
                    {rootAuthor.username ? (
                      <Link
                        to="/u/$username"
                        params={{ username: rootAuthor.username }}
                      >
                        <EntityAvatar
                          name={rootAuthor.name}
                          src={rootAuthor.image}
                          size="sm"
                          shape="circle"
                        />
                      </Link>
                    ) : (
                      <EntityAvatar
                        name={rootAuthor.name}
                        src={rootAuthor.image}
                        size="sm"
                        shape="circle"
                      />
                    )}
                    {focusedReply && (
                      <span
                        className="mt-2 w-0.5 flex-1 min-h-6 rounded-full bg-[var(--color-rule)]"
                        aria-hidden="true"
                      />
                    )}
                  </div>

                  <div className="min-w-0 space-y-2.5 pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-sm min-w-0">
                        {rootAuthor.username ? (
                          <Link
                            to="/u/$username"
                            params={{ username: rootAuthor.username }}
                            className="font-semibold text-foreground hover:underline"
                          >
                            {rootAuthor.username}
                          </Link>
                        ) : (
                          <span className="font-semibold text-foreground">
                            {rootAuthor.name}
                          </span>
                        )}
                        {authorProfile.authorStatus === "verified" && (
                          <VerifiedBadge entityType="author" size="xs" />
                        )}
                        {creatorPost?.topicTag ? (
                          <>
                            <ChevronRight
                              className="size-3.5 text-muted-foreground"
                              aria-hidden="true"
                            />
                            <span className="font-medium text-[var(--color-accent-text)]">
                              {creatorPost.topicTag}
                            </span>
                          </>
                        ) : targetType !== "note" ? (
                          <>
                            <ChevronRight
                              className="size-3.5 text-muted-foreground"
                              aria-hidden="true"
                            />
                            <span className="font-medium text-[var(--color-accent-text)]">
                              {pageTitle}
                            </span>
                          </>
                        ) : null}
                        <span className="text-xs text-muted-foreground ml-0.5">
                          {formatRelativeDate(rootCreatedAt)}
                        </span>
                      </div>

                      <ContentMoreMenu
                        targetType={menuTargetType}
                        targetId={targetId}
                        authorId={rootAuthor.id}
                        authorLabel={rootAuthorLabel}
                        isOwner={isOwnRootPost}
                        isSignedIn={Boolean(viewerUser)}
                        sharePath={baseSharePath}
                        onDelete={
                          isOwnRootPost
                            ? async () => {
                                setActionError(null);
                                try {
                                  await deleteTargetMutation.mutateAsync({
                                    targetType,
                                    id: targetId,
                                  });
                                  void navigate({
                                    to: "/app",
                                    search: { tab: "home" },
                                  });
                                } catch (err) {
                                  setActionError(
                                    err instanceof ApiError
                                      ? err.message
                                      : "Gagal menghapus postingan. Coba lagi.",
                                  );
                                }
                              }
                            : undefined
                        }
                        onBlocked={() => {
                          void navigate({
                            to: "/app",
                            search: { tab: "home" },
                          });
                        }}
                        onRequireSignIn={requireSignIn}
                      />
                    </div>

                    {creatorPost?.isPaywalled ? (
                      <div className="rounded-xl border border-[var(--color-accent)]/35 bg-[var(--color-accent-soft)]/50 p-4 space-y-2.5">
                        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                          <Lock
                            className="size-3.5 text-[var(--color-accent-text)]"
                            aria-hidden="true"
                          />
                          <span>Konten Khusus Pelanggan Berbayar</span>
                        </div>
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          Aktifkan keanggotaan Nakama untuk membaca isi lengkap
                          catatan berbayar dari {rootAuthor.name}.
                        </p>
                        <Link
                          to="/membership"
                          className="inline-flex min-h-10 items-center rounded-lg bg-[var(--color-accent)] px-4 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95"
                        >
                          Lihat Paket Nakama
                        </Link>
                      </div>
                    ) : (
                      <>
                        {creatorPost && targetType === "note" && (
                          <>
                            <div className="relative">
                              <div
                                className={`space-y-3 ${isHidden ? "select-none blur-md" : ""}`}
                                aria-hidden={isHidden}
                              >
                                <p className="whitespace-pre-line break-words text-[15px] sm:text-base leading-[1.52] text-foreground">
                                  {creatorPost.bodyText}
                                </p>

                                {creatorPost.quoteText && (
                                  <blockquote className="flex items-start gap-2.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 py-2.5 font-serif text-sm italic leading-relaxed text-foreground">
                                    <Quote
                                      className="mt-0.5 size-4 shrink-0 text-[var(--color-accent-text)]"
                                      aria-hidden="true"
                                    />
                                    <span>“{creatorPost.quoteText}”</span>
                                  </blockquote>
                                )}

                                {images.length === 1 && (
                                  <button
                                    type="button"
                                    onClick={() => setLightboxUrl(images[0])}
                                    className="block max-w-full overflow-hidden rounded-xl border border-[var(--color-rule)] bg-muted cursor-zoom-in"
                                  >
                                    <img
                                      src={images[0]}
                                      alt="Lampiran catatan"
                                      className="block h-auto w-auto max-h-[480px] max-w-full object-contain"
                                    />
                                  </button>
                                )}

                                {images.length > 1 && (
                                  <div className="flex gap-2 overflow-x-auto snap-x snap-mandatory pb-1">
                                    {images.map((url, idx) => (
                                      <button
                                        key={`${url}-${idx}`}
                                        type="button"
                                        onClick={() => setLightboxUrl(url)}
                                        className="relative shrink-0 snap-start overflow-hidden rounded-xl border border-[var(--color-rule)] bg-muted cursor-zoom-in"
                                      >
                                        <img
                                          src={url}
                                          alt={`Lampiran catatan ${idx + 1}`}
                                          className="block h-[260px] sm:h-[300px] w-auto max-w-[78vw] sm:max-w-[360px] object-cover"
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
                                  className="absolute inset-0 flex items-center justify-center rounded-xl text-sm font-semibold text-foreground cursor-pointer"
                                >
                                  <span className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 shadow-sm">
                                    <EyeOff
                                      className="size-4"
                                      aria-hidden="true"
                                    />
                                    Ada spoiler, ketuk untuk lihat
                                  </span>
                                </button>
                              )}
                            </div>

                            {creatorPost.spot && (
                              <Link
                                to="/spots"
                                search={{ spot: creatorPost.spot.slug }}
                                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs text-foreground hover:border-foreground/30"
                              >
                                <MapPin
                                  className="size-3.5 text-[var(--color-accent-text)]"
                                  aria-hidden="true"
                                />
                                {creatorPost.spot.name}, {creatorPost.spot.city}
                              </Link>
                            )}

                            {creatorPost.quotedBook && (
                              <Link
                                to="/books/$slug"
                                params={{ slug: creatorPost.quotedBook.slug }}
                                className="flex items-center gap-3 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-3 hover:border-foreground/30 transition-colors"
                              >
                                <div className="w-10 shrink-0">
                                  <BookCover
                                    book={{
                                      title: creatorPost.quotedBook.title,
                                      author: creatorPost.quotedBook.author,
                                      coverUrl: creatorPost.quotedBook.coverUrl,
                                      coverColor:
                                        creatorPost.quotedBook.coverColor,
                                    }}
                                  />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="font-serif text-sm font-bold text-foreground truncate">
                                    {creatorPost.quotedBook.title}
                                  </p>
                                  <p className="text-xs text-muted-foreground truncate">
                                    {creatorPost.quotedBook.author}
                                  </p>
                                </div>
                              </Link>
                            )}
                          </>
                        )}
                      </>
                    )}

                    {socialPost && targetType === "quote" && (
                      <QuotePostCard
                        post={socialPost}
                        variant="feed"
                        as="div"
                      />
                    )}

                    {socialPost && targetType === "session" && (
                      <SessionPostCard
                        post={socialPost}
                        variant="feed"
                        as="div"
                      />
                    )}

                    <DiscussionActionBar
                      liked={likedByMe}
                      likeCount={likeCount}
                      likeDisabled={likeMutation.isPending}
                      onLike={handleToggleLike}
                      replyCount={commentCount}
                      onReply={() => {
                        if (focusedReply) {
                          focusReply(undefined);
                        } else {
                          replyInputRef.current?.focus();
                        }
                      }}
                      sharePath={baseSharePath}
                    />
                  </div>
                </div>
              </article>

              {ancestorReplies.map((ancestor) => (
                <AncestorReplyRow
                  key={ancestor.id}
                  baseSharePath={baseSharePath}
                  rootAuthorId={rootAuthor.id}
                  reply={ancestor}
                  viewerUserId={viewerUser?.id ?? null}
                  likePending={replyLikeMutation.isPending}
                  onFocus={() => focusReply(ancestor.id)}
                  onLike={() => handleToggleReplyLike(ancestor.id)}
                  onDelete={() => handleDeleteReply(ancestor.id)}
                  onBlocked={() => {
                    focusReply(undefined);
                    void detailQuery.refetch();
                  }}
                  onRequireSignIn={requireSignIn}
                />
              ))}

              {focusedReply && (
                <FocusedReplySection
                  baseSharePath={baseSharePath}
                  rootAuthorId={rootAuthor.id}
                  reply={focusedReply}
                  viewerUserId={viewerUser?.id ?? null}
                  likePending={replyLikeMutation.isPending}
                  onLike={() => handleToggleReplyLike(focusedReply.id)}
                  onReplyFocus={() => {
                    setInlineReplyOverride(null);
                    replyInputRef.current?.focus();
                  }}
                  onDelete={() => handleDeleteReply(focusedReply.id)}
                  onBlocked={() => {
                    const parentOfFocused =
                      ancestorReplies[ancestorReplies.length - 1];
                    focusReply(parentOfFocused?.id);
                    void detailQuery.refetch();
                  }}
                  onRequireSignIn={requireSignIn}
                />
              )}
            </div>

            <div className="xl:hidden flex items-center justify-between gap-3 border-b border-[var(--color-rule)] bg-[var(--color-paper)]/60 px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2.5 min-w-0">
                <EntityAvatar
                  name={authorProfile.name}
                  src={authorProfile.image}
                  size="sm"
                  shape="circle"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1 min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">
                      {authorProfile.name}
                    </p>
                    {authorProfile.authorStatus === "verified" && (
                      <VerifiedBadge entityType="author" size="xs" />
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground truncate">
                    {authorProfile.followersCount} pengikut
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!isOwnSidebarAuthor && (
                  <EntityFollowButton
                    kind="user"
                    id={authorProfile.id}
                    handle={authorProfile.username ?? authorProfile.id}
                    isFollowing={authorProfile.isFollowing}
                    isSignedIn={Boolean(viewerUser)}
                    redirectTo={baseSharePath}
                  />
                )}
                {authorProfile.username && (
                  <Link
                    to="/u/$username"
                    params={{ username: authorProfile.username }}
                    className="inline-flex min-h-10 items-center justify-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-muted transition-colors"
                  >
                    Profil
                  </Link>
                )}
              </div>
            </div>

            <DiscussionThreadSection
              baseSharePath={baseSharePath}
              rootAuthorId={rootAuthor.id}
              focusedAuthorLabel={focusedAuthorLabel}
              emptyTargetLabel={
                focusedReply ? "balasan ini" : `${pageTitle.toLowerCase()} ini`
              }
              viewerUser={viewerUser}
              replies={directChildren}
              visibleReplyCount={visibleReplyCount}
              hasFocusedReply={Boolean(focusedReply)}
              hasMoreReplies={Boolean(hasMoreReplies)}
              replyLimit={replyLimit}
              isFetchingMore={detailQuery.isFetching}
              onLoadMore={() =>
                setReplyLimit((prev) => Math.min(50, prev + 20))
              }
              replyInputRef={replyInputRef}
              replyText={replyText}
              onReplyTextChange={setReplyText}
              replyError={replyError}
              replyPending={replyMutation.isPending}
              likePending={replyLikeMutation.isPending}
              inlineReplyOverride={inlineReplyOverride}
              onSelectInlineReplyTarget={setInlineReplyOverride}
              onSubmitReply={handleSubmitReply}
              onFocusReply={(nextId) => focusReply(nextId)}
              onLikeReply={handleToggleReplyLike}
              onDeleteReply={handleDeleteReply}
              onBlocked={() => void detailQuery.refetch()}
              onRequireSignIn={requireSignIn}
            />
          </div>
        </div>

        <aside className="hidden xl:block xl:w-[320px] shrink-0 sticky top-24 space-y-4">
          <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <p className="font-serif text-base font-bold text-foreground truncate">
                    {authorProfile.name}
                  </p>
                  {authorProfile.authorStatus === "verified" && (
                    <VerifiedBadge entityType="author" size="xs" />
                  )}
                </div>
                {authorProfile.username && (
                  <p className="text-xs text-muted-foreground truncate">
                    @{authorProfile.username}
                  </p>
                )}
              </div>
              <EntityAvatar
                name={authorProfile.name}
                src={authorProfile.image}
                size="lg"
                shape="circle"
              />
            </div>

            {authorProfile.bio && (
              <p className="text-xs leading-relaxed text-muted-foreground line-clamp-3">
                {authorProfile.bio}
              </p>
            )}

            <p className="text-xs text-muted-foreground">
              <span className="font-semibold text-foreground font-mono tabular-nums">
                {authorProfile.followersCount}
              </span>{" "}
              pengikut
            </p>

            <div className="flex items-center gap-2 pt-1">
              {!isOwnSidebarAuthor && (
                <EntityFollowButton
                  kind="user"
                  id={authorProfile.id}
                  handle={authorProfile.username ?? authorProfile.id}
                  isFollowing={authorProfile.isFollowing}
                  isSignedIn={Boolean(viewerUser)}
                  redirectTo={baseSharePath}
                  className="flex-1"
                />
              )}
              {authorProfile.username && (
                <Link
                  to="/u/$username"
                  params={{ username: authorProfile.username }}
                  className="flex-1 inline-flex min-h-10 items-center justify-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-muted transition-colors"
                >
                  Lihat Profil
                </Link>
              )}
            </div>
          </div>

          <HomeRecommendationRail isSignedIn={Boolean(viewerUser)} />
        </aside>
      </div>

      {lightboxUrl && (
        <ImageLightbox
          url={lightboxUrl}
          alt="Pratinjau lampiran"
          onClose={() => setLightboxUrl(null)}
        />
      )}
    </AppShell>
  );
}
