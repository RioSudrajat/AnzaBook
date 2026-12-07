import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowUpDown,
  Check,
  ChevronRight,
  EyeOff,
  Heart,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  Quote,
  Send,
  Share2,
  X,
} from "lucide-react";
import type {
  CreatorPostReplyDto,
  DiscussionTargetType,
} from "@starter/shared/types";
import { NOTE_MAX_LENGTH } from "@starter/shared/validators/creator";
import { SmartBackButton } from "@/components/smart-back-button";
import { Button } from "@/components/ui/button";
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
import { useFollowUser, useUnfollowUser } from "@/features/social/hooks";
import { ApiError } from "@/lib/api/client";
import { isUsableAssetUrl } from "@/lib/media-url";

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
  note: "Catatan",
  article: "Artikel",
  quote: "Kutipan",
  session: "Sesi Baca",
};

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

function findReplyPath(
  nodes: CreatorPostReplyDto[],
  targetId: string,
): CreatorPostReplyDto[] | null {
  for (const node of nodes) {
    if (node.id === targetId) return [node];
    if (node.children.length > 0) {
      const subPath = findReplyPath(node.children, targetId);
      if (subPath) return [node, ...subPath];
    }
  }
  return null;
}

function countAllDescendants(node: CreatorPostReplyDto): number {
  return node.children.reduce(
    (sum, child) => sum + 1 + countAllDescendants(child),
    0,
  );
}

function AvatarCircle({
  name,
  image,
  size = "md",
}: {
  name: string;
  image: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const sizeClass =
    size === "lg"
      ? "size-12 text-base"
      : size === "sm"
        ? "size-8 text-xs"
        : "size-9 text-xs";

  return (
    <div
      className={`${sizeClass} rounded-full border border-[var(--color-accent)]/30 bg-[var(--color-accent-soft)] flex items-center justify-center overflow-hidden font-serif font-bold text-[var(--color-ink)] shrink-0`}
    >
      {isUsableAssetUrl(image) ? (
        <img src={image} alt={name} className="size-full object-cover" />
      ) : (
        <span>{name.slice(0, 1).toUpperCase()}</span>
      )}
    </div>
  );
}

function LightboxModal({ url, onClose }: { url: string; onClose: () => void }) {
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
          className="absolute -top-3 -right-3 inline-flex size-10 items-center justify-center rounded-full bg-black/80 text-white shadow-lg hover:bg-black cursor-pointer"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
        <img
          src={url}
          alt="Pratinjau lampiran"
          className="block max-h-[88vh] max-w-[90vw] rounded-2xl object-contain shadow-2xl"
        />
      </div>
    </dialog>
  );
}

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
  const followMutation = useFollowUser();
  const unfollowMutation = useUnfollowUser();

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

  const [sortOrder, setSortOrder] = useState<"latest" | "oldest">("latest");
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

  const handleFollowToggle = async () => {
    if (!detail) return;
    if (!viewerUser) {
      requireSignIn();
      return;
    }
    setActionError(null);
    try {
      if (detail.authorProfile.isFollowing) {
        await unfollowMutation.mutateAsync(detail.authorProfile.id);
      } else {
        await followMutation.mutateAsync({
          targetUserId: detail.authorProfile.id,
          isSubscribedUpdates: true,
        });
      }
      void detailQuery.refetch();
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Gagal memperbarui status mengikuti. Coba lagi.",
      );
    }
  };

  if (detailQuery.isError) {
    const isNotFound =
      detailQuery.error instanceof ApiError && detailQuery.error.status === 404;
    return (
      <AppShell user={viewerUser} activeTab="home" title={pageTitle} fluid>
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
      <AppShell user={viewerUser} activeTab="home" title={pageTitle} fluid>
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
  const orderedReplies =
    sortOrder === "latest" ? directChildren : [...directChildren].reverse();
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
    <AppShell user={viewerUser} activeTab="home" title={pageTitle} fluid>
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
                        <AvatarCircle
                          name={rootAuthor.name}
                          image={rootAuthor.image}
                        />
                      </Link>
                    ) : (
                      <AvatarCircle
                        name={rootAuthor.name}
                        image={rootAuthor.image}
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
                        {targetType === "article" && creatorPost.title && (
                          <h3 className="font-serif text-lg font-bold text-foreground">
                            {creatorPost.title}
                          </h3>
                        )}
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          Aktifkan keanggotaan Nakama untuk membaca isi lengkap
                          {targetType === "article"
                            ? " artikel"
                            : " catatan"}{" "}
                          berbayar dari {rootAuthor.name}.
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
                                  <div className="flex gap-2 overflow-x-auto snap-x snap-mandatory pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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

                        {creatorPost && targetType === "article" && (
                          <div className="space-y-3">
                            {isUsableAssetUrl(creatorPost.coverUrl) && (
                              <div className="overflow-hidden rounded-xl border border-[var(--color-rule)] bg-muted">
                                <img
                                  src={creatorPost.coverUrl}
                                  alt={creatorPost.title || "Sampul artikel"}
                                  className="max-h-80 w-full object-cover"
                                />
                              </div>
                            )}
                            <h3 className="font-serif text-xl sm:text-2xl font-bold leading-snug text-foreground">
                              {creatorPost.title || "Artikel Tanpa Judul"}
                            </h3>
                            <p className="whitespace-pre-line break-words text-[15px] leading-relaxed text-foreground">
                              {creatorPost.bodyText}
                            </p>
                          </div>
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

            {/* Kartu profil ringkas untuk layar < 1280px agar pengguna mobile/tablet tetap bisa mengikuti penulis */}
            <div className="xl:hidden flex items-center justify-between gap-3 border-b border-[var(--color-rule)] bg-[var(--color-paper)]/60 px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2.5 min-w-0">
                <AvatarCircle
                  name={authorProfile.name}
                  image={authorProfile.image}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground truncate">
                    {authorProfile.name}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {authorProfile.followersCount} pengikut
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!isOwnSidebarAuthor && (
                  <button
                    type="button"
                    onClick={() => void handleFollowToggle()}
                    disabled={
                      followMutation.isPending || unfollowMutation.isPending
                    }
                    className={`min-h-10 rounded-xl px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                      authorProfile.isFollowing
                        ? "border border-[var(--color-rule)] bg-[var(--color-paper)] text-foreground hover:bg-muted"
                        : "bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95"
                    }`}
                  >
                    {authorProfile.isFollowing ? "Mengikuti" : "Ikuti"}
                  </button>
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

            <div className="flex items-center justify-between gap-2 border-b border-[var(--color-rule)] px-4 py-2.5 sm:px-5">
              <button
                type="button"
                onClick={() =>
                  setSortOrder((prev) =>
                    prev === "latest" ? "oldest" : "latest",
                  )
                }
                className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-foreground hover:text-muted-foreground cursor-pointer"
              >
                <ArrowUpDown className="size-3.5" aria-hidden="true" />
                <span>{sortOrder === "latest" ? "Terbaru" : "Terlama"}</span>
              </button>
              <span className="text-xs text-muted-foreground">
                {visibleReplyCount} balasan
              </span>
            </div>

            <form
              onSubmit={(e) => void handleSubmitReply(e)}
              className="border-b border-[var(--color-rule)] px-4 py-3.5 sm:px-5 space-y-2"
            >
              {inlineReplyOverride && (
                <div className="flex items-center justify-between rounded-lg bg-[var(--color-paper)] px-3 py-1.5 text-xs text-muted-foreground">
                  <span>Membalas {inlineReplyOverride.label}</span>
                  <button
                    type="button"
                    onClick={() => setInlineReplyOverride(null)}
                    aria-label="Batalkan target balasan"
                    className="inline-flex size-6 items-center justify-center rounded-full hover:bg-muted cursor-pointer"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              <div className="flex items-start gap-3">
                <AvatarCircle
                  name={viewerUser?.name || "Tamu"}
                  image={viewerUser?.image ?? null}
                  size="sm"
                />
                <div className="flex-1 min-w-0">
                  <textarea
                    ref={replyInputRef}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    rows={1}
                    maxLength={NOTE_MAX_LENGTH}
                    placeholder={
                      viewerUser
                        ? `Balas ke ${inlineReplyOverride?.label ?? focusedAuthorLabel}…`
                        : "Masuk untuk ikut berdiskusi…"
                    }
                    className="block w-full resize-none rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 py-2.5 text-sm leading-relaxed outline-none focus:border-foreground/40 placeholder:text-muted-foreground [field-sizing:content] min-h-11 max-h-40"
                  />
                </div>
                <button
                  type="submit"
                  disabled={
                    replyMutation.isPending ||
                    (Boolean(viewerUser) && !replyText.trim())
                  }
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-[var(--color-accent)] px-4 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {replyMutation.isPending ? (
                    <Loader2
                      className="size-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Send className="size-3.5" aria-hidden="true" />
                  )}
                  <span>Kirim</span>
                </button>
              </div>

              {replyError && (
                <p role="alert" className="text-xs text-destructive pl-11">
                  {replyError}
                </p>
              )}
            </form>

            {orderedReplies.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-1">
                <p className="text-sm font-medium text-foreground">
                  Belum ada balasan
                </p>
                <p className="text-xs text-muted-foreground">
                  Mulai obrolan pertama untuk{" "}
                  {focusedReply
                    ? "balasan ini"
                    : `${pageTitle.toLowerCase()} ini`}
                  .
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--color-rule)]">
                {orderedReplies.map((reply) => (
                  <ReplyListRow
                    key={reply.id}
                    baseSharePath={baseSharePath}
                    rootAuthorId={rootAuthor.id}
                    reply={reply}
                    viewerUserId={viewerUser?.id ?? null}
                    likePending={replyLikeMutation.isPending}
                    onFocusReply={(nextId) => focusReply(nextId)}
                    onLikeReply={handleToggleReplyLike}
                    onDeleteReply={handleDeleteReply}
                    onBlocked={() => void detailQuery.refetch()}
                    onRequireSignIn={requireSignIn}
                    onSelectReplyTarget={(target) => {
                      setInlineReplyOverride(target);
                      replyInputRef.current?.focus();
                    }}
                  />
                ))}
                {!focusedReply && hasMoreReplies && replyLimit < 50 && (
                  <div className="px-4 py-3 text-center">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={detailQuery.isFetching}
                      onClick={() =>
                        setReplyLimit((prev) => Math.min(50, prev + 20))
                      }
                      className="min-h-10"
                    >
                      {detailQuery.isFetching
                        ? "Memuat balasan..."
                        : "Muat balasan lainnya"}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <aside className="hidden xl:block xl:w-[320px] shrink-0 sticky top-24 space-y-4">
          <div className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-serif text-base font-bold text-foreground truncate">
                  {authorProfile.name}
                </p>
                {authorProfile.username && (
                  <p className="text-xs text-muted-foreground truncate">
                    @{authorProfile.username}
                  </p>
                )}
              </div>
              <AvatarCircle
                name={authorProfile.name}
                image={authorProfile.image}
                size="lg"
              />
            </div>

            {authorProfile.bio && (
              <p className="text-xs leading-relaxed text-muted-foreground line-clamp-3">
                {authorProfile.bio}
              </p>
            )}

            <p className="text-xs text-muted-foreground">
              <span className="font-semibold text-foreground font-mono">
                {authorProfile.followersCount}
              </span>{" "}
              pengikut
            </p>

            <div className="flex items-center gap-2 pt-1">
              {!isOwnSidebarAuthor && (
                <button
                  type="button"
                  onClick={() => void handleFollowToggle()}
                  disabled={
                    followMutation.isPending || unfollowMutation.isPending
                  }
                  className={`flex-1 min-h-10 rounded-xl px-3 text-xs font-semibold transition-colors cursor-pointer ${
                    authorProfile.isFollowing
                      ? "border border-[var(--color-rule)] bg-[var(--color-paper)] text-foreground hover:bg-muted"
                      : "bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95"
                  }`}
                >
                  {authorProfile.isFollowing ? "Mengikuti" : "Ikuti"}
                </button>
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
        <LightboxModal url={lightboxUrl} onClose={() => setLightboxUrl(null)} />
      )}
    </AppShell>
  );
}

function CreatorBadge() {
  return (
    <span className="inline-flex items-center rounded-md bg-[var(--color-accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-accent-text)]">
      Pembuat
    </span>
  );
}

function DiscussionActionBar({
  liked,
  likeCount,
  likeDisabled = false,
  onLike,
  replyCount,
  onReply,
  sharePath,
  compact = false,
}: {
  liked: boolean;
  likeCount: number;
  likeDisabled?: boolean;
  onLike: () => void;
  replyCount?: number;
  onReply: () => void;
  sharePath: string;
  compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const iconClass = compact ? "size-4" : "size-[18px]";

  const handleShare = () => {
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
        className={`inline-flex min-h-8 items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
          liked ? "text-[var(--color-accent-text)]" : "hover:text-foreground"
        }`}
      >
        <Heart
          className={`${iconClass} ${liked ? "fill-current" : ""}`}
          aria-hidden="true"
        />
        <span className="font-mono tabular-nums">{likeCount}</span>
      </button>

      <button
        type="button"
        onClick={onReply}
        aria-label="Balas"
        className="inline-flex min-h-8 items-center gap-1.5 hover:text-foreground transition-colors cursor-pointer"
      >
        <MessageCircle className={iconClass} aria-hidden="true" />
        <span className="font-mono tabular-nums">{replyCount ?? 0}</span>
      </button>

      <button
        type="button"
        onClick={handleShare}
        aria-label="Salin tautan"
        className="inline-flex min-h-8 items-center hover:text-foreground transition-colors cursor-pointer"
      >
        {copied ? (
          <Check
            className={`${iconClass} text-emerald-600`}
            aria-hidden="true"
          />
        ) : (
          <Share2 className={iconClass} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}

function AncestorReplyRow({
  baseSharePath,
  rootAuthorId,
  reply,
  viewerUserId,
  likePending,
  onFocus,
  onLike,
  onDelete,
  onBlocked,
  onRequireSignIn,
}: {
  baseSharePath: string;
  rootAuthorId: string;
  reply: CreatorPostReplyDto;
  viewerUserId: string | null;
  likePending: boolean;
  onFocus: () => void;
  onLike: () => void;
  onDelete: () => Promise<void>;
  onBlocked: () => void;
  onRequireSignIn: () => void;
}) {
  const isOwner = Boolean(viewerUserId && viewerUserId === reply.author.id);
  const authorLabel = reply.author.username
    ? `@${reply.author.username}`
    : reply.author.name;
  const replySharePath = `${baseSharePath}?replyId=${encodeURIComponent(reply.id)}`;

  const handleClick = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("a, button, dialog")) return;
    onFocus();
  };

  return (
    <article
      onClick={handleClick}
      className="px-4 py-1 sm:px-5 cursor-pointer hover:bg-muted/20 transition-colors"
    >
      <div className="grid grid-cols-[36px_minmax(0,1fr)] gap-3">
        <div className="flex flex-col items-center">
          <AvatarCircle name={reply.author.name} image={reply.author.image} />
          <span
            className="mt-2 w-0.5 flex-1 min-h-6 rounded-full bg-[var(--color-rule)]"
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0 space-y-1.5 pb-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-sm min-w-0">
              {reply.author.username ? (
                <Link
                  to="/u/$username"
                  params={{ username: reply.author.username }}
                  className="font-semibold text-foreground hover:underline truncate"
                >
                  {reply.author.username}
                </Link>
              ) : (
                <span className="font-semibold text-foreground truncate">
                  {reply.author.name}
                </span>
              )}
              <span className="text-xs text-muted-foreground shrink-0">
                {formatRelativeDate(reply.createdAt)}
              </span>
              {reply.author.id === rootAuthorId && <CreatorBadge />}
            </div>

            <ContentMoreMenu
              targetType="reply"
              targetId={reply.id}
              authorId={reply.author.id}
              authorLabel={authorLabel}
              isOwner={isOwner}
              isSignedIn={Boolean(viewerUserId)}
              sharePath={replySharePath}
              onDelete={isOwner ? onDelete : undefined}
              onBlocked={onBlocked}
              onRequireSignIn={onRequireSignIn}
            />
          </div>

          <p className="whitespace-pre-line break-words text-sm leading-relaxed text-foreground">
            {reply.bodyText}
          </p>

          <DiscussionActionBar
            liked={reply.likedByMe}
            likeCount={reply.likeCount}
            likeDisabled={likePending}
            onLike={onLike}
            replyCount={countAllDescendants(reply)}
            onReply={onFocus}
            sharePath={replySharePath}
            compact
          />
        </div>
      </div>
    </article>
  );
}

function FocusedReplySection({
  baseSharePath,
  rootAuthorId,
  reply,
  viewerUserId,
  likePending,
  onLike,
  onReplyFocus,
  onDelete,
  onBlocked,
  onRequireSignIn,
}: {
  baseSharePath: string;
  rootAuthorId: string;
  reply: CreatorPostReplyDto;
  viewerUserId: string | null;
  likePending: boolean;
  onLike: () => void;
  onReplyFocus: () => void;
  onDelete: () => Promise<void>;
  onBlocked: () => void;
  onRequireSignIn: () => void;
}) {
  const isOwner = Boolean(viewerUserId && viewerUserId === reply.author.id);
  const authorLabel = reply.author.username
    ? `@${reply.author.username}`
    : reply.author.name;
  const replySharePath = `${baseSharePath}?replyId=${encodeURIComponent(reply.id)}`;

  return (
    <article className="px-4 pt-2 pb-4 sm:px-5 sm:pb-5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <AvatarCircle name={reply.author.name} image={reply.author.image} />
          <div className="flex items-center gap-1.5 text-sm min-w-0">
            {reply.author.username ? (
              <Link
                to="/u/$username"
                params={{ username: reply.author.username }}
                className="font-semibold text-foreground hover:underline truncate"
              >
                {reply.author.username}
              </Link>
            ) : (
              <span className="font-semibold text-foreground truncate">
                {reply.author.name}
              </span>
            )}
            <span className="text-xs text-muted-foreground shrink-0">
              {formatRelativeDate(reply.createdAt)}
            </span>
            {reply.author.id === rootAuthorId && <CreatorBadge />}
          </div>
        </div>

        <ContentMoreMenu
          targetType="reply"
          targetId={reply.id}
          authorId={reply.author.id}
          authorLabel={authorLabel}
          isOwner={isOwner}
          isSignedIn={Boolean(viewerUserId)}
          sharePath={replySharePath}
          onDelete={isOwner ? onDelete : undefined}
          onBlocked={onBlocked}
          onRequireSignIn={onRequireSignIn}
        />
      </div>

      <p className="whitespace-pre-line break-words text-[15px] sm:text-base leading-[1.52] text-foreground">
        {reply.bodyText}
      </p>

      <DiscussionActionBar
        liked={reply.likedByMe}
        likeCount={reply.likeCount}
        likeDisabled={likePending}
        onLike={onLike}
        replyCount={countAllDescendants(reply)}
        onReply={onReplyFocus}
        sharePath={replySharePath}
      />
    </article>
  );
}

function ReplyListRow({
  baseSharePath,
  rootAuthorId,
  reply,
  viewerUserId,
  likePending,
  onFocusReply,
  onLikeReply,
  onDeleteReply,
  onBlocked,
  onRequireSignIn,
  onSelectReplyTarget,
}: {
  baseSharePath: string;
  rootAuthorId: string;
  reply: CreatorPostReplyDto;
  viewerUserId: string | null;
  likePending: boolean;
  onFocusReply: (replyId: string) => void;
  onLikeReply: (replyId: string) => void;
  onDeleteReply: (replyId: string) => Promise<void>;
  onBlocked: () => void;
  onRequireSignIn: () => void;
  onSelectReplyTarget: (target: { id: string; label: string }) => void;
}) {
  const previewChild = reply.children[0] ?? null;
  const remainingChildren = Math.max(reply.children.length - 1, 0);
  const isOwner = Boolean(viewerUserId && viewerUserId === reply.author.id);
  const authorLabel = reply.author.username
    ? `@${reply.author.username}`
    : reply.author.name;
  const replySharePath = `${baseSharePath}?replyId=${encodeURIComponent(reply.id)}`;

  const handleRowClick = (
    event: MouseEvent<HTMLElement>,
    targetReplyId: string,
  ) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("a, button, dialog")) return;
    onFocusReply(targetReplyId);
  };

  return (
    <div id={`reply-${reply.id}`} className="px-4 py-3.5 sm:px-5 space-y-2">
      <div
        onClick={(e) => handleRowClick(e, reply.id)}
        className="grid grid-cols-[36px_minmax(0,1fr)] gap-3 cursor-pointer rounded-xl -mx-2 px-2 py-1 hover:bg-muted/25 transition-colors"
      >
        <div className="flex flex-col items-center">
          <AvatarCircle name={reply.author.name} image={reply.author.image} />
          {previewChild && (
            <span
              className="mt-2 w-0.5 flex-1 rounded-full bg-[var(--color-rule)]"
              aria-hidden="true"
            />
          )}
        </div>

        <div className="min-w-0 space-y-1.5 pb-0.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-sm min-w-0">
              {reply.author.username ? (
                <Link
                  to="/u/$username"
                  params={{ username: reply.author.username }}
                  className="font-semibold text-foreground hover:underline truncate"
                >
                  {reply.author.username}
                </Link>
              ) : (
                <span className="font-semibold text-foreground truncate">
                  {reply.author.name}
                </span>
              )}
              <span className="text-xs text-muted-foreground shrink-0">
                {formatRelativeDate(reply.createdAt)}
              </span>
              {reply.author.id === rootAuthorId && <CreatorBadge />}
            </div>

            <ContentMoreMenu
              targetType="reply"
              targetId={reply.id}
              authorId={reply.author.id}
              authorLabel={authorLabel}
              isOwner={isOwner}
              isSignedIn={Boolean(viewerUserId)}
              sharePath={replySharePath}
              onDelete={isOwner ? () => onDeleteReply(reply.id) : undefined}
              onBlocked={onBlocked}
              onRequireSignIn={onRequireSignIn}
            />
          </div>

          <p className="whitespace-pre-line break-words text-sm leading-relaxed text-foreground">
            {reply.bodyText}
          </p>

          <DiscussionActionBar
            liked={reply.likedByMe}
            likeCount={reply.likeCount}
            likeDisabled={likePending}
            onLike={() => onLikeReply(reply.id)}
            replyCount={countAllDescendants(reply)}
            onReply={() =>
              onSelectReplyTarget({ id: reply.id, label: authorLabel })
            }
            sharePath={replySharePath}
            compact
          />
        </div>
      </div>

      {previewChild && (
        <div
          id={`reply-${previewChild.id}`}
          onClick={(e) => handleRowClick(e, previewChild.id)}
          className="grid grid-cols-[36px_minmax(0,1fr)] gap-3 cursor-pointer rounded-xl -mx-2 px-2 py-1 hover:bg-muted/25 transition-colors"
        >
          <div className="flex justify-center pt-0.5">
            <AvatarCircle
              name={previewChild.author.name}
              image={previewChild.author.image}
              size="sm"
            />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-sm min-w-0">
                {previewChild.author.username ? (
                  <Link
                    to="/u/$username"
                    params={{ username: previewChild.author.username }}
                    className="font-semibold text-foreground hover:underline truncate"
                  >
                    {previewChild.author.username}
                  </Link>
                ) : (
                  <span className="font-semibold text-foreground truncate">
                    {previewChild.author.name}
                  </span>
                )}
                <span className="text-xs text-muted-foreground shrink-0">
                  {formatRelativeDate(previewChild.createdAt)}
                </span>
                {previewChild.author.id === rootAuthorId && <CreatorBadge />}
              </div>

              <ContentMoreMenu
                targetType="reply"
                targetId={previewChild.id}
                authorId={previewChild.author.id}
                authorLabel={
                  previewChild.author.username
                    ? `@${previewChild.author.username}`
                    : previewChild.author.name
                }
                isOwner={Boolean(
                  viewerUserId && viewerUserId === previewChild.author.id,
                )}
                isSignedIn={Boolean(viewerUserId)}
                sharePath={`${baseSharePath}?replyId=${encodeURIComponent(previewChild.id)}`}
                onDelete={
                  viewerUserId && viewerUserId === previewChild.author.id
                    ? () => onDeleteReply(previewChild.id)
                    : undefined
                }
                onBlocked={onBlocked}
                onRequireSignIn={onRequireSignIn}
              />
            </div>

            <p className="whitespace-pre-line break-words text-sm leading-relaxed text-foreground">
              {previewChild.bodyText}
            </p>

            <DiscussionActionBar
              liked={previewChild.likedByMe}
              likeCount={previewChild.likeCount}
              likeDisabled={likePending}
              onLike={() => onLikeReply(previewChild.id)}
              replyCount={countAllDescendants(previewChild)}
              onReply={() =>
                onSelectReplyTarget({
                  id: previewChild.id,
                  label: previewChild.author.username
                    ? `@${previewChild.author.username}`
                    : previewChild.author.name,
                })
              }
              sharePath={`${baseSharePath}?replyId=${encodeURIComponent(previewChild.id)}`}
              compact
            />

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {previewChild.children.length > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onFocusReply(previewChild.id);
                  }}
                  className="text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  Lihat {countAllDescendants(previewChild)} balasan lanjutan
                </button>
              )}
              {remainingChildren > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onFocusReply(reply.id);
                  }}
                  className="text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  Lihat {remainingChildren} balasan lainnya
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
