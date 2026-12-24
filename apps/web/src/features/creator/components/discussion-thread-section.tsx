import {
  useState,
  type FormEvent,
  type MouseEvent,
  type RefObject,
} from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpDown,
  Check,
  Heart,
  Loader2,
  MessageCircle,
  Send,
  Share2,
  X,
} from "lucide-react";
import type { CreatorPostReplyDto } from "@starter/shared/types";
import { NOTE_MAX_LENGTH } from "@starter/shared/validators/creator";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { Button } from "@/components/ui/button";
import { ContentMoreMenu } from "./content-more-menu";

export function formatRelativeDate(iso: string | null): string {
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

export function findReplyPath(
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

export function countAllDescendants(node: CreatorPostReplyDto): number {
  return node.children.reduce(
    (sum, child) => sum + 1 + countAllDescendants(child),
    0,
  );
}

export function CreatorBadge() {
  return (
    <span className="inline-flex items-center rounded-md bg-[var(--color-accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-accent-text)]">
      Pembuat
    </span>
  );
}

export function DiscussionActionBar({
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
        className={`inline-flex min-h-9 items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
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
        className="inline-flex min-h-9 items-center gap-1.5 hover:text-foreground transition-colors cursor-pointer"
      >
        <MessageCircle className={iconClass} aria-hidden="true" />
        <span className="font-mono tabular-nums">{replyCount ?? 0}</span>
      </button>

      <button
        type="button"
        onClick={handleShare}
        aria-label="Salin tautan"
        className="inline-flex min-h-9 items-center hover:text-foreground transition-colors cursor-pointer"
      >
        {copied ? (
          <Check
            className={`${iconClass} text-[var(--color-green)]`}
            aria-hidden="true"
          />
        ) : (
          <Share2 className={iconClass} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}

export function AncestorReplyRow({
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
          <EntityAvatar
            name={reply.author.name}
            src={reply.author.image}
            size="sm"
            shape="circle"
          />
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

export function FocusedReplySection({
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
          <EntityAvatar
            name={reply.author.name}
            src={reply.author.image}
            size="sm"
            shape="circle"
          />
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

type DiscussionThreadSectionProps = {
  baseSharePath: string;
  rootAuthorId: string;
  focusedAuthorLabel: string;
  emptyTargetLabel: string;
  viewerUser: {
    id: string;
    name: string;
    image?: string | null;
  } | null;
  replies: CreatorPostReplyDto[];
  visibleReplyCount: number;
  hasFocusedReply: boolean;
  hasMoreReplies: boolean;
  replyLimit: number;
  isFetchingMore: boolean;
  onLoadMore: () => void;
  replyInputRef: RefObject<HTMLTextAreaElement | null>;
  replyText: string;
  onReplyTextChange: (value: string) => void;
  replyError: string | null;
  replyPending: boolean;
  likePending: boolean;
  inlineReplyOverride: { id: string; label: string } | null;
  onSelectInlineReplyTarget: (
    target: { id: string; label: string } | null,
  ) => void;
  onSubmitReply: (event: FormEvent) => Promise<void>;
  onFocusReply: (replyId: string) => void;
  onLikeReply: (replyId: string) => void;
  onDeleteReply: (replyId: string) => Promise<void>;
  onBlocked: () => void;
  onRequireSignIn: () => void;
};

export function DiscussionThreadSection({
  baseSharePath,
  rootAuthorId,
  focusedAuthorLabel,
  emptyTargetLabel,
  viewerUser,
  replies,
  visibleReplyCount,
  hasFocusedReply,
  hasMoreReplies,
  replyLimit,
  isFetchingMore,
  onLoadMore,
  replyInputRef,
  replyText,
  onReplyTextChange,
  replyError,
  replyPending,
  likePending,
  inlineReplyOverride,
  onSelectInlineReplyTarget,
  onSubmitReply,
  onFocusReply,
  onLikeReply,
  onDeleteReply,
  onBlocked,
  onRequireSignIn,
}: DiscussionThreadSectionProps) {
  const [sortOrder, setSortOrder] = useState<"latest" | "oldest">("latest");
  const orderedReplies =
    sortOrder === "latest" ? replies : [...replies].reverse();

  return (
    <div>
      <div className="flex items-center justify-between gap-2 border-b border-[var(--color-rule)] px-4 py-2.5 sm:px-5">
        <button
          type="button"
          onClick={() =>
            setSortOrder((prev) => (prev === "latest" ? "oldest" : "latest"))
          }
          className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-foreground hover:text-muted-foreground cursor-pointer"
        >
          <ArrowUpDown className="size-3.5" aria-hidden="true" />
          <span>{sortOrder === "latest" ? "Terbaru" : "Terlama"}</span>
        </button>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {visibleReplyCount} balasan
        </span>
      </div>

      <form
        onSubmit={(e) => void onSubmitReply(e)}
        className="border-b border-[var(--color-rule)] px-4 py-3.5 sm:px-5 space-y-2"
      >
        {inlineReplyOverride && (
          <div className="flex items-center justify-between rounded-lg bg-[var(--color-paper)] px-3 py-1.5 text-xs text-muted-foreground">
            <span>Membalas {inlineReplyOverride.label}</span>
            <button
              type="button"
              onClick={() => onSelectInlineReplyTarget(null)}
              aria-label="Batalkan target balasan"
              className="inline-flex size-7 items-center justify-center rounded-full hover:bg-muted cursor-pointer"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="flex items-start gap-3">
          <EntityAvatar
            name={viewerUser?.name || "Tamu"}
            src={viewerUser?.image ?? null}
            size="sm"
            shape="circle"
          />
          <div className="flex-1 min-w-0">
            <textarea
              ref={replyInputRef}
              value={replyText}
              onChange={(e) => onReplyTextChange(e.target.value)}
              rows={1}
              maxLength={NOTE_MAX_LENGTH}
              aria-label="Tulis balasan"
              placeholder={
                viewerUser
                  ? inlineReplyOverride
                    ? `Balas ke ${inlineReplyOverride.label}…`
                    : hasFocusedReply
                      ? `Balas ke ${focusedAuthorLabel}…`
                      : "Tulis balasan…"
                  : "Masuk untuk ikut berdiskusi…"
              }
              className="block w-full resize-none rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 py-2.5 text-sm leading-relaxed outline-none focus:border-foreground/40 placeholder:text-muted-foreground [field-sizing:content] min-h-11 max-h-40"
            />
          </div>
          <button
            type="submit"
            disabled={
              replyPending || (Boolean(viewerUser) && !replyText.trim())
            }
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-[var(--color-accent)] px-4 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer disabled:bg-muted disabled:text-muted-foreground disabled:cursor-not-allowed"
          >
            {replyPending ? (
              <Loader2
                className="size-3.5 animate-spin motion-reduce:animate-none"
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
            Mulai obrolan pertama untuk {emptyTargetLabel}.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[var(--color-rule)]">
          {orderedReplies.map((reply) => (
            <ReplyListRow
              key={reply.id}
              baseSharePath={baseSharePath}
              rootAuthorId={rootAuthorId}
              reply={reply}
              viewerUserId={viewerUser?.id ?? null}
              likePending={likePending}
              onFocusReply={onFocusReply}
              onLikeReply={onLikeReply}
              onDeleteReply={onDeleteReply}
              onBlocked={onBlocked}
              onRequireSignIn={onRequireSignIn}
              onSelectReplyTarget={(target) => {
                onSelectInlineReplyTarget(target);
                replyInputRef.current?.focus();
              }}
            />
          ))}
          {!hasFocusedReply && hasMoreReplies && replyLimit < 50 && (
            <div className="px-4 py-3 text-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isFetchingMore}
                onClick={onLoadMore}
                className="min-h-10"
              >
                {isFetchingMore ? "Memuat balasan…" : "Muat balasan lainnya"}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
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
          <EntityAvatar
            name={reply.author.name}
            src={reply.author.image}
            size="sm"
            shape="circle"
          />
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
            <EntityAvatar
              name={previewChild.author.name}
              src={previewChild.author.image}
              size="xs"
              shape="circle"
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
