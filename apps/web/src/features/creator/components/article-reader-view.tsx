import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Bookmark,
  EyeOff,
  Headphones,
  Heart,
  Highlighter,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  Moon,
  Pencil,
  Share2,
  Sun,
  Type,
  X,
} from "lucide-react";
import {
  estimateArticleReadingMinutes,
  extractFirstAudioFromArticleJson,
  extractImageUrlsFromArticleJson,
  type ArticleDocNode,
} from "@starter/shared/article-content";
import {
  encodeZeroWidthFingerprint,
  stripZeroWidthCharacters,
} from "@starter/shared/drm-steganography";
import type {
  ArticleHighlightDto,
  BookHighlightDto,
  HighlightColor,
} from "@starter/shared/types";
import { resolveReaderDrmPolicy } from "@starter/shared/validators/drm";
import { NOTE_MAX_LENGTH } from "@starter/shared/validators/creator";
import { EntityAvatar } from "@/components/profile/entity-avatar";
import { EntityFollowButton } from "@/components/profile/entity-follow-button";
import { VerifiedBadge } from "@/components/profile/verified-badge";
import { SmartBackButton } from "@/components/smart-back-button";
import { Button } from "@/components/ui/button";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import { formatCompactMetric } from "@/features/books/book-metrics";
import { BookCover } from "@/features/books/components/book-cover";
import {
  useReaderDrmStatus,
  useRecordDrmEvent,
  useSubmitReaderDrmAppeal,
} from "@/features/books/hooks";
import {
  useArticleHighlights,
  useCreateArticleHighlight,
  useCreateDiscussionReply,
  useDeleteArticleHighlight,
  useDeleteCreatorPost,
  useDeleteDiscussionReply,
  useDiscussionDetail,
  useToggleCreatorPostBookmark,
  useToggleDiscussionLike,
  useToggleDiscussionReplyLike,
} from "@/features/creator/hooks";
import { ArticleBodyRenderer } from "@/features/editorial/components/article-body-renderer";
import {
  DrmShield,
  type DrmShieldTriggerEvent,
} from "@/features/reader/components/drm-shield";
import { ReaderSuspendedScreen } from "@/features/reader/components/reader-suspended-screen";
import { HighlightPopover } from "@/features/reader/components/highlight-popover";
import { HighlightsSidebar } from "@/features/reader/components/highlights-sidebar";
import type {
  ReaderFont,
  ReaderTheme,
} from "@/features/reader/components/reader-toolbar";
import { ApiError } from "@/lib/api/client";
import { isUsableAssetUrl } from "@/lib/media-url";
import {
  applyArticleCssHighlights,
  computeArticleHighlightAnchor,
  type ArticleHighlightController,
} from "../article-highlights";
import { ArticleShareDialog } from "./article-share-dialog";
import { ContentMoreMenu } from "./content-more-menu";
import {
  AncestorReplyRow,
  countAllDescendants,
  DiscussionThreadSection,
  findReplyPath,
  FocusedReplySection,
} from "./discussion-thread-section";

type ViewerUser = {
  id: string;
  name: string;
  email: string;
  role?: string | null;
  image?: string | null;
} | null;

type ArticleReaderViewProps = {
  articleId: string;
  focusedReplyId?: string;
  viewerUser: ViewerUser;
};

const READER_PREFS_STORAGE_KEY = "anza:article-reader:prefs";

type ArticleReaderPrefs = {
  theme: ReaderTheme;
  fontFamily: ReaderFont;
  fontSize: number;
};

const DEFAULT_READER_PREFS: ArticleReaderPrefs = {
  theme: "manila",
  fontFamily: "serif",
  fontSize: 18,
};

const READER_STORAGE_EVENT = "anza:article-reader:storage";

function subscribeReaderStorage(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(READER_STORAGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(READER_STORAGE_EVENT, callback);
  };
}

function parseReaderPrefs(raw: string | null): ArticleReaderPrefs {
  if (!raw) return DEFAULT_READER_PREFS;
  try {
    const parsed = JSON.parse(raw) as Partial<ArticleReaderPrefs>;
    const theme: ReaderTheme =
      parsed.theme === "sepia" || parsed.theme === "night"
        ? parsed.theme
        : "manila";
    const fontFamily: ReaderFont =
      parsed.fontFamily === "sans" || parsed.fontFamily === "dyslexia"
        ? parsed.fontFamily
        : "serif";
    const fontSize =
      typeof parsed.fontSize === "number" && Number.isFinite(parsed.fontSize)
        ? Math.min(26, Math.max(14, Math.round(parsed.fontSize)))
        : 18;
    return { theme, fontFamily, fontSize };
  } catch {
    return DEFAULT_READER_PREFS;
  }
}

function findMatchingHeroImageMeta(
  bodyJson: Record<string, unknown> | null | undefined,
  coverUrl: string | null | undefined,
): { alt: string | null; caption: string | null } {
  if (!bodyJson || !coverUrl) return { alt: null, caption: null };
  const target = coverUrl.trim();
  const stack: ArticleDocNode[] = [bodyJson as ArticleDocNode];
  while (stack.length > 0) {
    const node = stack.shift();
    if (!node || typeof node !== "object") continue;
    if (node.type === "image") {
      const src =
        typeof node.attrs?.src === "string" ? node.attrs.src.trim() : "";
      if (src === target) {
        return {
          alt:
            typeof node.attrs?.alt === "string" && node.attrs.alt.trim()
              ? node.attrs.alt.trim()
              : null,
          caption:
            typeof node.attrs?.caption === "string" && node.attrs.caption.trim()
              ? node.attrs.caption.trim()
              : null,
        };
      }
      return { alt: null, caption: null };
    }
    if (Array.isArray(node.content)) {
      stack.push(...node.content);
    }
  }
  return { alt: null, caption: null };
}

function formatPublishedDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function ArticleReaderView({
  articleId,
  focusedReplyId,
  viewerUser,
}: ArticleReaderViewProps) {
  const navigate = useNavigate();
  const [replyLimit, setReplyLimit] = useState(20);
  const drmPolicy = resolveReaderDrmPolicy({
    toggleAvailable: false,
    // Articles are edited on /studio/articles/$id, never inline on /articles/$id.
    isAuthorEditing: false,
  });
  const { mutate: recordDrmEvent } = useRecordDrmEvent();
  const { data: readerDrmStatus, refetch: refetchDrmStatus } =
    useReaderDrmStatus(Boolean(viewerUser));
  const submitAppealMutation = useSubmitReaderDrmAppeal();
  const [suspendedNow, setSuspendedNow] = useState(false);
  const lastDrmLogRef = useRef<Map<string, number>>(new Map());

  const detailQuery = useDiscussionDetail(
    "article",
    articleId,
    focusedReplyId,
    replyLimit,
  );
  const likeMutation = useToggleDiscussionLike("article", articleId);
  const bookmarkMutation = useToggleCreatorPostBookmark(articleId);
  const replyLikeMutation = useToggleDiscussionReplyLike("article", articleId);
  const replyMutation = useCreateDiscussionReply("article", articleId);
  const deletePostMutation = useDeleteCreatorPost();
  const deleteReplyMutation = useDeleteDiscussionReply("article", articleId);
  const articleHighlightsQuery = useArticleHighlights(
    articleId,
    Boolean(viewerUser),
  );
  const createHighlightMutation = useCreateArticleHighlight(articleId);
  const deleteHighlightMutation = useDeleteArticleHighlight(articleId);

  const replyInputRef = useRef<HTMLTextAreaElement>(null);
  const articleBodyRef = useRef<HTMLDivElement>(null);
  const fallbackOverlayRef = useRef<HTMLDivElement>(null);
  const highlightControllerRef = useRef<ArticleHighlightController | null>(
    null,
  );
  const typoMenuRef = useRef<HTMLDivElement>(null);
  const rawReaderPrefs = useSyncExternalStore(
    subscribeReaderStorage,
    () => {
      try {
        return localStorage.getItem(READER_PREFS_STORAGE_KEY);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const readerPrefs = useMemo(
    () => parseReaderPrefs(rawReaderPrefs),
    [rawReaderPrefs],
  );
  const [pendingHighlights, setPendingHighlights] = useState<
    ArticleHighlightDto[]
  >([]);
  const highlights = useMemo(() => {
    const serverItems = articleHighlightsQuery.data ?? [];
    if (pendingHighlights.length === 0) return serverItems;
    const serverIds = new Set(serverItems.map((h) => h.id));
    return [
      ...pendingHighlights.filter((h) => !serverIds.has(h.id)),
      ...serverItems,
    ];
  }, [articleHighlightsQuery.data, pendingHighlights]);
  const highlightRenderItems = useMemo(
    () =>
      highlights.map((h) => ({
        id: h.id,
        text: h.selectedText,
        color: h.color,
        createdAt: h.createdAt,
        anchor: h.anchor ?? null,
      })),
    [highlights],
  );
  const sidebarHighlights: BookHighlightDto[] = useMemo(
    () =>
      highlights.map((h) => ({
        id: h.id,
        userId: h.userId,
        bookId: h.postId,
        chapterId: null,
        chapterNumber: 1,
        pageNumber: 1,
        selectedText: h.selectedText,
        color: h.color,
        note: h.note,
        postCaption: h.postCaption,
        postConfig: h.postConfig,
        isPosted: h.isPosted,
        postedAt: h.postedAt,
        createdAt: h.createdAt,
      })),
    [highlights],
  );
  const [isTypoOpen, setIsTypoOpen] = useState(false);
  const [highlightsOpen, setHighlightsOpen] = useState(false);
  const [focusedHighlightId, setFocusedHighlightId] = useState<string | null>(
    null,
  );
  const [spoilerRevealed, setSpoilerRevealed] = useState(false);
  const [heroLightboxOpen, setHeroLightboxOpen] = useState(false);
  const [shareModal, setShareModal] = useState<{
    open: boolean;
    quote: { text: string; color: HighlightColor } | null;
  }>({ open: false, quote: null });
  const [barsHidden, setBarsHidden] = useState(false);
  const lastScrollYRef = useRef(0);
  const [optimisticLiked, setOptimisticLiked] = useState<boolean | null>(null);
  const [optimisticBookmarked, setOptimisticBookmarked] = useState<
    boolean | null
  >(null);

  useEffect(() => {
    const handleScroll = () => {
      const currentY = window.scrollY;
      const lastY = lastScrollYRef.current;
      const delta = currentY - lastY;
      if (currentY < 60) {
        setBarsHidden(false);
      } else if (delta > 10 && currentY > 90) {
        setBarsHidden(true);
      } else if (delta < -8) {
        setBarsHidden(false);
      }
      lastScrollYRef.current = currentY;
    };
    lastScrollYRef.current = window.scrollY;
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    if (!isTypoOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        typoMenuRef.current &&
        !typoMenuRef.current.contains(event.target as Node)
      ) {
        setIsTypoOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsTypoOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isTypoOpen]);

  const updateReaderPrefs = (patch: Partial<ArticleReaderPrefs>) => {
    try {
      const current = parseReaderPrefs(
        window.localStorage.getItem(READER_PREFS_STORAGE_KEY),
      );
      const next = { ...current, ...patch };
      window.localStorage.setItem(
        READER_PREFS_STORAGE_KEY,
        JSON.stringify(next),
      );
      window.dispatchEvent(new Event(READER_STORAGE_EVENT));
    } catch {
      // Ignore storage failures.
    }
  };

  const scopeKey = `article:${articleId}:${focusedReplyId ?? "root"}`;
  const [inlineReplyState, setInlineReplyState] = useState<{
    scope: string;
    value: { id: string; label: string } | null;
  }>({ scope: scopeKey, value: null });
  const inlineReplyOverride =
    inlineReplyState.scope === scopeKey ? inlineReplyState.value : null;
  const setInlineReplyOverride = (next: { id: string; label: string } | null) =>
    setInlineReplyState({ scope: scopeKey, value: next });

  const [replyText, setReplyText] = useState("");
  const [replyError, setReplyError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const post = detailQuery.data?.creatorPost ?? null;
  const serverWatermark = detailQuery.data?.watermark ?? "";
  const isOwnerForDrm = Boolean(
    viewerUser && post && viewerUser.id === post.authorUserId,
  );
  const isDrmSuspendedError =
    detailQuery.error instanceof ApiError &&
    detailQuery.error.code === "READER_SUSPENDED";
  const isReaderSuspended =
    !isOwnerForDrm &&
    Boolean(viewerUser) &&
    (suspendedNow ||
      isDrmSuspendedError ||
      (readerDrmStatus?.status !== undefined &&
        readerDrmStatus.status !== "active"));

  const handleDrmSecurityTrigger = useCallback(
    (event: DrmShieldTriggerEvent) => {
      if (!drmPolicy.isEnabled || !serverWatermark || !viewerUser) return;
      const now = Date.now();
      const dedupKey =
        event.eventType === "screenshot_shortcut" &&
        event.triggerDetail.startsWith("PrintScreen")
          ? "screenshot_shortcut:PrintScreen"
          : `${event.eventType}:${event.triggerDetail}`;
      const last = lastDrmLogRef.current.get(dedupKey) ?? 0;
      if (now - last < 1500) return;
      lastDrmLogRef.current.set(dedupKey, now);

      recordDrmEvent(
        {
          bookSlug: `article-${articleId}`,
          eventType: event.eventType,
          triggerDetail: event.triggerDetail,
          watermarkCode: serverWatermark,
          clientOs: event.clientOs,
        },
        {
          onSuccess: (result) => {
            if (result.suspensionTriggered) {
              setSuspendedNow(true);
              void refetchDrmStatus();
            }
          },
        },
      );
    },
    [
      articleId,
      drmPolicy.isEnabled,
      recordDrmEvent,
      refetchDrmStatus,
      serverWatermark,
      viewerUser,
    ],
  );

  const heroMeta = useMemo(
    () => findMatchingHeroImageMeta(post?.bodyJson, post?.coverUrl),
    [post?.bodyJson, post?.coverUrl],
  );
  const isPaywalledPost = Boolean(post?.isPaywalled);
  const isSpoilerHiddenForEffect = Boolean(
    post && !post.isPaywalled && post.hasSpoiler && !spoilerRevealed,
  );

  const hasRenderablePost = Boolean(post);
  const postIdForHl = post?.id ?? null;
  const postBodyJsonForHl = post?.bodyJson ?? null;
  const postBodyTextForHl = post?.bodyText ?? null;

  useEffect(() => {
    const overlayEl = fallbackOverlayRef.current;
    const renderFallbackRects = (controller: ArticleHighlightController) => {
      if (!overlayEl) return;
      const rects = controller.measureFallbackRects();
      const fragment = document.createDocumentFragment();
      for (const rect of rects) {
        const span = document.createElement("span");
        span.dataset.highlightColor = rect.color;
        span.className = "anza-art-hl-fallback absolute rounded-[2px]";
        span.style.left = `${rect.left}px`;
        span.style.top = `${rect.top}px`;
        span.style.width = `${rect.width}px`;
        span.style.height = `${rect.height}px`;
        fragment.appendChild(span);
      }
      overlayEl.replaceChildren(fragment);
    };

    if (
      !hasRenderablePost ||
      isPaywalledPost ||
      isSpoilerHiddenForEffect ||
      isReaderSuspended
    ) {
      const controller = applyArticleCssHighlights(null, []);
      highlightControllerRef.current = controller;
      overlayEl?.replaceChildren();
      return () => controller.clear();
    }
    const bodyEl = articleBodyRef.current;
    const controller = applyArticleCssHighlights(bodyEl, highlightRenderItems);
    highlightControllerRef.current = controller;

    let resizeObserver: ResizeObserver | null = null;
    if (controller.usesFallbackOverlay && bodyEl) {
      const syncFallbackRects = () => renderFallbackRects(controller);
      syncFallbackRects();
      if (typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(syncFallbackRects);
        resizeObserver.observe(bodyEl);
      }
    } else {
      overlayEl?.replaceChildren();
    }

    return () => {
      resizeObserver?.disconnect();
      overlayEl?.replaceChildren();
      controller.clear();
      if (highlightControllerRef.current === controller) {
        highlightControllerRef.current = null;
      }
    };
  }, [
    hasRenderablePost,
    highlightRenderItems,
    isPaywalledPost,
    isReaderSuspended,
    isSpoilerHiddenForEffect,
    postBodyJsonForHl,
    postBodyTextForHl,
    postIdForHl,
    readerPrefs.fontFamily,
    readerPrefs.fontSize,
    readerPrefs.theme,
  ]);

  if (isReaderSuspended) {
    return (
      <ReaderSuspendedScreen
        readerDrmStatus={readerDrmStatus}
        isSubmittingAppeal={submitAppealMutation.isPending}
        onSubmitAppeal={(appealMessage) =>
          submitAppealMutation.mutateAsync({ appealMessage })
        }
        onCheckStatus={async () => {
          lastDrmLogRef.current.clear();
          setSuspendedNow(false);
          await Promise.all([refetchDrmStatus(), detailQuery.refetch()]);
        }}
        backLink={
          <Link
            to="/app"
            search={{ tab: "home" }}
            className="inline-flex min-h-11 items-center rounded-sm px-2 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            Kembali ke Beranda
          </Link>
        }
      />
    );
  }

  if (detailQuery.isError) {
    const isNotFound =
      detailQuery.error instanceof ApiError && detailQuery.error.status === 404;
    return (
      <div className="min-h-dvh bg-[var(--color-paper)] flex items-center justify-center p-6">
        <div
          role="alert"
          className="max-w-md w-full rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 text-center space-y-4"
        >
          <h1 className="font-serif text-lg font-bold text-foreground">
            {isNotFound ? "Artikel tidak ditemukan" : "Gagal memuat artikel"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isNotFound
              ? "Artikel ini mungkin telah dihapus atau belum diterbitkan."
              : "Terjadi kendala saat memuat artikel. Periksa koneksi Anda lalu coba lagi."}
          </p>
          <div className="flex flex-wrap justify-center gap-2.5">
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
      </div>
    );
  }

  if (detailQuery.isLoading || !detailQuery.data || !post) {
    return (
      <div className="min-h-dvh bg-[var(--color-paper)] flex items-center justify-center text-sm text-muted-foreground">
        <Loader2
          className="mr-2 size-4 animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
        Memuat artikel…
      </div>
    );
  }

  const {
    likeCount,
    commentCount,
    likedByMe,
    authorProfile,
    replies,
    hasMoreReplies,
  } = detailQuery.data;

  const isOwner = Boolean(viewerUser && viewerUser.id === post.authorUserId);
  const authorLabel = post.author.username
    ? `@${post.author.username}`
    : post.author.name;
  const readMinutes =
    post.readingTimeMinutes ??
    estimateArticleReadingMinutes(
      post.wordCount > 0 ? post.wordCount : post.bodyText || post.excerpt || "",
    );
  const publishedDateLabel = formatPublishedDate(
    post.publishedAt ?? post.createdAt,
  );
  const hasHeroCover = isUsableAssetUrl(post.coverUrl);
  const firstArticleImage =
    extractImageUrlsFromArticleJson(post.bodyJson)[0] ?? null;
  const shareBackdropUrl = hasHeroCover ? post.coverUrl : firstArticleImage;
  const firstArticleAudio = extractFirstAudioFromArticleJson(post.bodyJson);
  const isSpoilerHidden =
    !post.isPaywalled && post.hasSpoiler && !spoilerRevealed;
  const isGuestPreviewLimited =
    !viewerUser && !post.isPaywalled && Boolean(post.previewTruncated);
  const effectiveBarsHidden =
    barsHidden &&
    !isTypoOpen &&
    !highlightsOpen &&
    !shareModal.open &&
    !heroLightboxOpen;

  const isDrmActive =
    drmPolicy.isEnabled && !isSpoilerHidden && !post.isPaywalled;
  const watermarkText = serverWatermark;
  const hiddenFingerprint =
    isDrmActive && watermarkText
      ? encodeZeroWidthFingerprint(watermarkText)
      : "";

  const liked = optimisticLiked ?? likedByMe;
  const displayLikes =
    optimisticLiked === null
      ? likeCount
      : Math.max(
          0,
          likeCount +
            (optimisticLiked === likedByMe ? 0 : optimisticLiked ? 1 : -1),
        );
  const bookmarked = optimisticBookmarked ?? Boolean(post.bookmarkedByMe);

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
    : authorLabel;
  const directChildren = focusedReply ? focusedReply.children : replies;
  const visibleReplyCount = focusedReply
    ? countAllDescendants(focusedReply)
    : commentCount;

  const handleToggleLike = () => {
    if (!viewerUser) {
      requireSignIn();
      return;
    }
    setOptimisticLiked(!liked);
    likeMutation.mutate(undefined, {
      onSettled: () => setOptimisticLiked(null),
    });
  };

  const handleToggleBookmark = () => {
    if (!viewerUser) {
      requireSignIn();
      return;
    }
    setOptimisticBookmarked(!bookmarked);
    bookmarkMutation.mutate(undefined, {
      onSettled: () => setOptimisticBookmarked(null),
    });
  };

  const baseSharePath = `/articles/${encodeURIComponent(articleId)}`;

  const requireSignIn = () => {
    const redirectPath = focusedReplyId
      ? `${baseSharePath}?replyId=${encodeURIComponent(focusedReplyId)}`
      : baseSharePath;
    void navigate({
      to: "/sign-in",
      search: { redirect: redirectPath },
    });
  };

  const focusReply = (nextReplyId: string | undefined) => {
    setInlineReplyOverride(null);
    void navigate({
      to: "/articles/$id",
      params: { id: articleId },
      search: nextReplyId ? { replyId: nextReplyId } : {},
    });
  };

  const handleSaveSelectionHighlight = async (data: {
    selectedText: string;
    color: HighlightColor;
    note?: string;
    openComposer?: boolean;
    selectionRange?: Range | null;
  }) => {
    const trimmed = stripZeroWidthCharacters(data.selectedText).trim();
    if (trimmed.length < 2) return;
    if (!viewerUser) {
      requireSignIn();
      return;
    }
    const anchor = computeArticleHighlightAnchor(
      articleBodyRef.current,
      data.selectionRange,
    );
    const tempId = `temp-${crypto.randomUUID()}`;
    const optimisticItem: ArticleHighlightDto = {
      id: tempId,
      userId: viewerUser.id,
      postId: articleId,
      selectedText: trimmed,
      color: data.color,
      note: data.note?.trim() || null,
      anchor,
      postCaption: null,
      postConfig: null,
      isPosted: false,
      postedAt: null,
      createdAt: new Date().toISOString(),
    };
    setActionError(null);
    setPendingHighlights((prev) => [optimisticItem, ...prev]);
    try {
      await createHighlightMutation.mutateAsync({
        selectedText: trimmed,
        color: data.color,
        note: data.note?.trim() || null,
        anchor,
      });
      if (data.openComposer) {
        setShareModal({
          open: true,
          quote: { text: trimmed, color: data.color },
        });
      }
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Gagal menyimpan stabilo ke akun Anda.",
      );
    } finally {
      setPendingHighlights((prev) => prev.filter((item) => item.id !== tempId));
    }
  };

  const handleDeleteHighlight = (highlightId: string) => {
    if (highlightId.startsWith("temp-")) return;
    if (!viewerUser) {
      requireSignIn();
      return;
    }
    setActionError(null);
    deleteHighlightMutation.mutate(highlightId, {
      onError: (err) => {
        setActionError(
          err instanceof ApiError ? err.message : "Gagal menghapus stabilo.",
        );
      },
    });
  };

  const handleJumpToAudio = () => {
    const narrationEl = articleBodyRef.current?.querySelector<HTMLAudioElement>(
      'figure[data-type="article-audio"][data-narration="true"] audio',
    );
    const audioEl =
      narrationEl ?? articleBodyRef.current?.querySelector("audio");
    if (audioEl) {
      audioEl.scrollIntoView({ behavior: "smooth", block: "center" });
      void audioEl.play().catch(() => {});
    }
  };

  const handleShare = () => {
    setShareModal({ open: true, quote: null });
  };

  const handleJumpToDiscussion = () => {
    const section = document.getElementById("diskusi");
    section?.scrollIntoView({ behavior: "smooth", block: "start" });
    window.setTimeout(() => replyInputRef.current?.focus(), 250);
  };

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

  const proseFontClass =
    readerPrefs.fontFamily === "serif"
      ? "font-serif"
      : readerPrefs.fontFamily === "sans"
        ? "font-sans"
        : "[font-family:var(--font-reader-accessible)] tracking-wide";

  return (
    <DrmShield
      watermarkText={watermarkText}
      enabled={isDrmActive}
      theme={readerPrefs.theme}
      onSecurityTrigger={handleDrmSecurityTrigger}
      onShieldActivate={() => {
        setIsTypoOpen(false);
        setHighlightsOpen(false);
        setShareModal({ open: false, quote: null });
      }}
    >
      <div
        data-theme={readerPrefs.theme}
        className="min-h-dvh bg-[var(--color-paper)] text-[var(--color-ink)] pb-28 transition-colors"
      >
        <header
          className={`sticky top-0 z-40 h-14 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)]/95 backdrop-blur-sm transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none ${
            effectiveBarsHidden
              ? "-translate-y-full opacity-0 pointer-events-none"
              : "translate-y-0 opacity-100"
          }`}
        >
          <div className="mx-auto flex h-full max-w-4xl items-center justify-between gap-3 px-3 sm:px-6">
            <div className="flex items-center gap-2 min-w-0">
              <SmartBackButton
                fallbackTo="/app"
                label={<span className="sr-only">Kembali</span>}
                className="inline-flex size-10 min-h-10 items-center justify-center rounded-full p-0 text-foreground hover:bg-muted"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-foreground">
                  {post.author.name}
                </p>
                <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
                  {readMinutes} mnt baca
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {firstArticleAudio && firstArticleAudio.isNarration !== false && (
                <button
                  type="button"
                  onClick={handleJumpToAudio}
                  title="Putar audio artikel"
                  aria-label="Putar audio artikel"
                  className="inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-xs font-semibold text-[var(--color-ink)] hover:bg-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <Headphones className="size-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Audio</span>
                </button>
              )}

              {!post.isPaywalled && (
                <button
                  type="button"
                  onClick={() => {
                    if (!viewerUser) {
                      requireSignIn();
                      return;
                    }
                    setHighlightsOpen((prev) => !prev);
                  }}
                  title="Buka Catatan & Stabilo"
                  aria-label={`Catatan & Stabilo (${highlights.length})`}
                  aria-expanded={highlightsOpen}
                  className={`inline-flex size-10 items-center justify-center rounded-lg border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                    highlightsOpen
                      ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-ink)]"
                      : "border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink)] hover:bg-muted"
                  }`}
                >
                  <Highlighter className="size-4" aria-hidden="true" />
                </button>
              )}

              <div ref={typoMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setIsTypoOpen((prev) => !prev)}
                  aria-expanded={isTypoOpen}
                  aria-label="Pengaturan tampilan dan huruf"
                  className={`inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border px-2.5 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring ${
                    isTypoOpen
                      ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-ink)]"
                      : "border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink)] hover:bg-muted"
                  }`}
                >
                  <span className="font-serif text-sm tracking-tight">Aa</span>
                </button>

                {isTypoOpen && (
                  <div
                    role="region"
                    aria-label="Tampilan dan tipografi artikel"
                    className="fixed inset-x-3 top-14 sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-72 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink)] shadow-2xl p-4 z-50 space-y-4"
                  >
                    <div className="flex items-center justify-between border-b border-[var(--color-rule)] pb-2">
                      <span className="text-xs font-semibold text-[var(--color-ink)]">
                        Tampilan &amp; Tipografi
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsTypoOpen(false)}
                        aria-label="Tutup pengaturan tampilan"
                        className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                      >
                        <X className="size-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div>
                      <span className="text-[11px] font-medium text-muted-foreground block mb-2">
                        Kertas &amp; Pencahayaan
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          aria-pressed={readerPrefs.theme === "manila"}
                          onClick={() => updateReaderPrefs({ theme: "manila" })}
                          className={`p-2 min-h-11 rounded-lg border text-xs flex flex-col items-center justify-center gap-1 cursor-pointer ${
                            readerPrefs.theme === "manila"
                              ? "border-[var(--color-accent)] bg-[#FAF6EE] text-[#1C1917] font-bold"
                              : "border-[var(--color-rule)] bg-[#FAF6EE] text-[#1C1917]"
                          }`}
                        >
                          <Sun className="size-3.5" aria-hidden="true" />
                          <span>Manila</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={readerPrefs.theme === "sepia"}
                          onClick={() => updateReaderPrefs({ theme: "sepia" })}
                          className={`p-2 min-h-11 rounded-lg border text-xs flex flex-col items-center justify-center gap-1 cursor-pointer ${
                            readerPrefs.theme === "sepia"
                              ? "border-[var(--color-accent)] bg-[#F4ECD8] text-[#2A2218] font-bold"
                              : "border-[var(--color-rule)] bg-[#F4ECD8] text-[#2A2218]"
                          }`}
                        >
                          <Type className="size-3.5" aria-hidden="true" />
                          <span>Sepia</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={readerPrefs.theme === "night"}
                          onClick={() => updateReaderPrefs({ theme: "night" })}
                          className={`p-2 min-h-11 rounded-lg border text-xs flex flex-col items-center justify-center gap-1 cursor-pointer ${
                            readerPrefs.theme === "night"
                              ? "border-[var(--color-accent)] bg-[#13110F] text-[#EDE8DF] font-bold"
                              : "border-[var(--color-rule)] bg-[#13110F] text-[#EDE8DF]"
                          }`}
                        >
                          <Moon className="size-3.5" aria-hidden="true" />
                          <span>Malam</span>
                        </button>
                      </div>
                    </div>

                    <div>
                      <span className="text-[11px] font-medium text-muted-foreground block mb-2">
                        Tipografi Naskah
                      </span>
                      <div className="grid grid-cols-3 gap-1.5 font-sans">
                        <button
                          type="button"
                          aria-pressed={readerPrefs.fontFamily === "serif"}
                          onClick={() =>
                            updateReaderPrefs({ fontFamily: "serif" })
                          }
                          className={`min-h-10 px-2 rounded-md border text-xs font-serif cursor-pointer ${
                            readerPrefs.fontFamily === "serif"
                              ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-ink)] font-bold"
                              : "border-[var(--color-rule)] text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          Literata
                        </button>
                        <button
                          type="button"
                          aria-pressed={readerPrefs.fontFamily === "sans"}
                          onClick={() =>
                            updateReaderPrefs({ fontFamily: "sans" })
                          }
                          className={`min-h-10 px-2 rounded-md border text-xs font-sans cursor-pointer ${
                            readerPrefs.fontFamily === "sans"
                              ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-ink)] font-bold"
                              : "border-[var(--color-rule)] text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          Jakarta
                        </button>
                        <button
                          type="button"
                          aria-pressed={readerPrefs.fontFamily === "dyslexia"}
                          onClick={() =>
                            updateReaderPrefs({ fontFamily: "dyslexia" })
                          }
                          className={`min-h-10 px-2 rounded-md border text-[11px] font-sans cursor-pointer ${
                            readerPrefs.fontFamily === "dyslexia"
                              ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-ink)] font-bold"
                              : "border-[var(--color-rule)] text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          Disleksia
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs font-mono text-muted-foreground mb-2">
                        <span>Ukuran Huruf</span>
                        <span>{readerPrefs.fontSize}px</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            updateReaderPrefs({
                              fontSize: Math.max(14, readerPrefs.fontSize - 1),
                            })
                          }
                          className="flex-1 min-h-11 text-xs font-mono rounded-lg cursor-pointer"
                        >
                          A-
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => updateReaderPrefs({ fontSize: 18 })}
                          className="flex-1 min-h-11 text-xs font-mono rounded-lg cursor-pointer"
                        >
                          Reset
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            updateReaderPrefs({
                              fontSize: Math.min(26, readerPrefs.fontSize + 1),
                            })
                          }
                          className="flex-1 min-h-11 text-xs font-mono rounded-lg cursor-pointer"
                        >
                          A+
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {isOwner && (
                <Link
                  to="/studio/articles/$id"
                  params={{ id: post.id }}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  <Pencil className="size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Sunting</span>
                </Link>
              )}

              <ContentMoreMenu
                targetType="post"
                targetId={post.id}
                authorId={post.authorUserId}
                authorLabel={authorLabel}
                isOwner={isOwner}
                isSignedIn={Boolean(viewerUser)}
                sharePath={baseSharePath}
                onDelete={
                  isOwner
                    ? async () => {
                        await deletePostMutation.mutateAsync(post.id);
                        void navigate({ to: "/studio" });
                      }
                    : undefined
                }
                onBlocked={() => {
                  void navigate({ to: "/app", search: { tab: "home" } });
                }}
                onRequireSignIn={requireSignIn}
              />
            </div>
          </div>
          <div aria-hidden="true" className="anza-read-progress" />
        </header>

        {post.status !== "published" && isOwner && (
          <div className="border-b border-[var(--color-accent)]/35 bg-[var(--color-accent-soft)]/50 px-4 py-2.5">
            <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 text-xs text-foreground">
              <span>
                Artikel ini berstatus{" "}
                <strong>
                  {post.status === "draft" ? "Draf" : "Disembunyikan"}
                </strong>{" "}
                dan hanya terlihat oleh Anda.
              </span>
              <Link
                to="/studio/articles/$id"
                params={{ id: post.id }}
                className="font-semibold text-[var(--color-accent-text)] hover:underline"
              >
                Lanjutkan di Editor
              </Link>
            </div>
          </div>
        )}

        <main className="mx-auto max-w-4xl px-4 sm:px-6 pt-8 sm:pt-12">
          <article className="mx-auto max-w-[44rem]">
            <header className="space-y-4">
              <h1 className="font-serif text-[clamp(1.9rem,4vw,2.75rem)] font-bold leading-[1.15] tracking-[-0.02em] text-foreground">
                {post.title || "Artikel Tanpa Judul"}
              </h1>

              {post.excerpt && !isSpoilerHidden && (
                <p className="font-sans text-lg sm:text-[1.1875rem] leading-[1.55] text-muted-foreground">
                  {post.excerpt}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-y border-[var(--color-rule)] py-4">
                <div className="flex items-center gap-3 min-w-0">
                  {post.author.username ? (
                    <Link
                      to="/u/$username"
                      params={{ username: post.author.username }}
                      className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <EntityAvatar
                        name={post.author.name}
                        src={post.author.image}
                        size="md"
                        shape="circle"
                      />
                    </Link>
                  ) : (
                    <EntityAvatar
                      name={post.author.name}
                      src={post.author.image}
                      size="md"
                      shape="circle"
                    />
                  )}

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {post.author.username ? (
                        <Link
                          to="/u/$username"
                          params={{ username: post.author.username }}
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
                      {post.accessTier === "paid" && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-foreground">
                          <Lock className="size-3" aria-hidden="true" />
                          <span>Nakama</span>
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground mt-0.5">
                      <span
                        className="font-mono text-[11px] tabular-nums"
                        title={`${post.viewCount.toLocaleString("id-ID")} kali dibaca`}
                      >
                        {publishedDateLabel} · {readMinutes} mnt baca ·{" "}
                        {formatCompactMetric(post.viewCount)} dibaca
                      </span>
                      {post.topicTag && (
                        <>
                          <span aria-hidden="true">·</span>
                          <Link
                            to="/app"
                            search={{ tab: "explore", topic: post.topicTag }}
                            className="font-medium text-[var(--color-accent-text)] hover:underline"
                          >
                            {post.topicTag}
                          </Link>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {!isOwner && (
                  <EntityFollowButton
                    kind="user"
                    id={authorProfile.id}
                    handle={authorProfile.username ?? authorProfile.id}
                    isFollowing={authorProfile.isFollowing}
                    isSignedIn={Boolean(viewerUser)}
                    redirectTo={baseSharePath}
                  />
                )}
              </div>
            </header>

            {hasHeroCover && !isSpoilerHidden && (
              <figure className="my-7 sm:my-9 space-y-2">
                <button
                  type="button"
                  onClick={() => setHeroLightboxOpen(true)}
                  aria-label={`Perbesar gambar sampul: ${heroMeta.alt ?? post.title ?? "Sampul artikel"}`}
                  className="block w-full overflow-hidden rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-3)]/40 cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <img
                    src={post.coverUrl!}
                    alt={heroMeta.alt ?? post.title ?? "Sampul artikel"}
                    fetchPriority="high"
                    decoding="async"
                    className="block w-full h-auto max-h-[540px] object-cover"
                  />
                </button>
                {heroMeta.caption && (
                  <figcaption className="text-center font-sans text-xs leading-relaxed text-muted-foreground px-2">
                    {heroMeta.caption}
                  </figcaption>
                )}
              </figure>
            )}

            {isSpoilerHidden ? (
              <div className="my-10 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-8 text-center space-y-4">
                <div className="mx-auto inline-flex size-12 items-center justify-center rounded-full bg-[var(--color-paper-3)] text-foreground">
                  <EyeOff className="size-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-serif text-lg font-bold text-foreground">
                    Artikel ini mengandung spoiler
                  </h2>
                  <p className="text-sm text-muted-foreground max-w-md mx-auto">
                    Penulis menandai artikel ini membahas bagian penting dari
                    buku atau karya tertentu.
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={() => setSpoilerRevealed(true)}
                  className="min-h-11 bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95"
                >
                  Tampilkan Isi Artikel
                </Button>
              </div>
            ) : (
              <div className="mt-7 sm:mt-9">
                <div className="relative">
                  <div
                    ref={fallbackOverlayRef}
                    aria-hidden="true"
                    data-highlight-fallback="true"
                    className="anza-art-hl-overlay pointer-events-none absolute inset-0 z-10 overflow-hidden"
                  />
                  <div
                    ref={articleBodyRef}
                    style={{ fontSize: `${readerPrefs.fontSize}px` }}
                    data-preview-fade={
                      post.previewTruncated && (post.isPaywalled || !viewerUser)
                        ? "true"
                        : undefined
                    }
                    onMouseMove={(event) => {
                      if (post.isPaywalled) return;
                      const sel = window.getSelection();
                      if (sel && !sel.isCollapsed) {
                        event.currentTarget.style.cursor = "";
                        return;
                      }
                      const hit = highlightControllerRef.current?.hitTest(
                        event.clientX,
                        event.clientY,
                      );
                      event.currentTarget.style.cursor = hit ? "pointer" : "";
                    }}
                    onClick={(event) => {
                      if (post.isPaywalled) return;
                      const sel = window.getSelection();
                      if (sel && !sel.isCollapsed) return;
                      const hitId = highlightControllerRef.current?.hitTest(
                        event.clientX,
                        event.clientY,
                      );
                      if (!hitId || hitId.startsWith("temp-")) return;
                      if (!viewerUser) {
                        requireSignIn();
                        return;
                      }
                      setFocusedHighlightId(hitId);
                      setHighlightsOpen(true);
                    }}
                  >
                    <ArticleBodyRenderer
                      bodyJson={post.bodyJson}
                      bodyText={post.bodyText}
                      skipCoverUrl={hasHeroCover ? post.coverUrl : null}
                      hiddenFingerprint={hiddenFingerprint}
                      className={proseFontClass}
                    />
                  </div>
                </div>

                {!post.isPaywalled && !isGuestPreviewLimited && (
                  <HighlightPopover
                    containerRef={articleBodyRef}
                    shareLabel="Bagikan Kutipan"
                    onSaveHighlight={handleSaveSelectionHighlight}
                  />
                )}

                {isGuestPreviewLimited && (
                  <section
                    aria-labelledby="article-guest-preview-end"
                    className="my-8 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 sm:p-8 text-center space-y-3"
                  >
                    <p className="font-mono text-xs font-semibold tracking-widest uppercase text-muted-foreground">
                      Cuplikan
                    </p>
                    <h2
                      id="article-guest-preview-end"
                      className="font-serif text-2xl font-bold text-foreground"
                    >
                      Akhir cuplikan
                    </h2>
                    <p className="text-sm leading-relaxed text-muted-foreground max-w-md mx-auto">
                      Artikel ini gratis untuk anggota AnzaBook. Masuk atau buat
                      akun gratis untuk melanjutkan membaca tulisan lengkap dari{" "}
                      {post.author.name}.
                    </p>
                    <div className="pt-1 flex flex-wrap justify-center gap-2.5">
                      <Button
                        type="button"
                        onClick={requireSignIn}
                        className="min-h-11 bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95"
                      >
                        Masuk atau Daftar Gratis
                      </Button>
                    </div>
                  </section>
                )}

                {post.isPaywalled && (
                  <section
                    aria-label="Akses pelanggan Nakama"
                    className="my-8 rounded-2xl border border-[var(--color-accent)]/40 bg-[var(--color-paper-2)] p-6 sm:p-8 text-center space-y-3"
                  >
                    <div className="mx-auto inline-flex size-11 items-center justify-center rounded-full bg-[var(--color-accent-soft)] text-[var(--color-accent-text)]">
                      <Lock className="size-5" aria-hidden="true" />
                    </div>
                    <p className="font-mono text-xs font-semibold tracking-widest uppercase text-muted-foreground">
                      Cuplikan
                    </p>
                    <h2 className="font-serif text-xl font-bold text-foreground">
                      Lanjutkan membaca dengan Nakama Club
                    </h2>
                    <p className="text-sm leading-relaxed text-muted-foreground max-w-md mx-auto">
                      Artikel ini khusus untuk pelanggan Nakama. Aktifkan
                      keanggotaan untuk membuka tulisan lengkap dari{" "}
                      {post.author.name} serta seluruh koleksi Nakama di
                      AnzaBook.
                    </p>
                    <div className="pt-1 flex flex-wrap justify-center gap-2.5">
                      {viewerUser ? (
                        <Link
                          to="/membership"
                          className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-accent)] px-5 text-sm font-semibold text-[var(--color-accent-ink)] hover:brightness-95"
                        >
                          Langganan Nakama
                        </Link>
                      ) : (
                        <Button
                          type="button"
                          onClick={requireSignIn}
                          className="min-h-11 bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95"
                        >
                          Masuk untuk Berlangganan Nakama
                        </Button>
                      )}
                    </div>
                  </section>
                )}
              </div>
            )}

            {(post.quotedBook || post.spot) && (
              <section
                aria-label="Konteks terkait"
                className="mt-10 pt-6 border-t border-[var(--color-rule)] space-y-3"
              >
                {post.quotedBook && (
                  <Link
                    to="/books/$slug"
                    params={{ slug: post.quotedBook.slug }}
                    className="flex items-center gap-3.5 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3.5 hover:border-foreground/30 transition-colors"
                  >
                    <div className="w-12 shrink-0">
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
                      <p className="text-xs text-muted-foreground">
                        Buku terkait dalam artikel ini
                      </p>
                      <p className="font-serif text-base font-bold text-foreground truncate">
                        {post.quotedBook.title}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">
                        {post.quotedBook.author}
                      </p>
                    </div>
                  </Link>
                )}

                {post.spot && (
                  <div>
                    <Link
                      to="/spots"
                      search={{ spot: post.spot.slug }}
                      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 text-xs font-medium text-foreground hover:border-foreground/30"
                    >
                      <MapPin
                        className="size-3.5 text-[var(--color-accent-text)]"
                        aria-hidden="true"
                      />
                      <span>
                        Ditulis di {post.spot.name}, {post.spot.city}
                      </span>
                    </Link>
                  </div>
                )}
              </section>
            )}

            <section
              aria-label="Tentang penulis"
              className="mt-10 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-5 sm:p-6"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <EntityAvatar
                    name={authorProfile.name}
                    src={authorProfile.image}
                    size="lg"
                    shape="circle"
                  />
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {authorProfile.username ? (
                        <Link
                          to="/u/$username"
                          params={{ username: authorProfile.username }}
                          className="font-serif text-lg font-bold text-foreground hover:underline"
                        >
                          {authorProfile.name}
                        </Link>
                      ) : (
                        <span className="font-serif text-lg font-bold text-foreground">
                          {authorProfile.name}
                        </span>
                      )}
                      {authorProfile.authorStatus === "verified" && (
                        <VerifiedBadge entityType="author" size="sm" />
                      )}
                    </div>
                    {authorProfile.bio && (
                      <p className="text-sm leading-relaxed text-muted-foreground line-clamp-3">
                        {authorProfile.bio}
                      </p>
                    )}
                    <p className="font-mono text-xs tabular-nums text-muted-foreground pt-0.5">
                      {authorProfile.followersCount.toLocaleString("id-ID")}{" "}
                      pengikut
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!isOwner && (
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
                      className="inline-flex min-h-10 items-center justify-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted"
                    >
                      Lihat Profil
                    </Link>
                  )}
                </div>
              </div>
            </section>

            <section
              id="diskusi"
              aria-labelledby="article-discussion-heading"
              className="mt-10 rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] overflow-hidden scroll-mt-20"
            >
              <div className="flex items-center justify-between gap-3 border-b border-[var(--color-rule)] px-4 py-3.5 sm:px-5">
                <h2
                  id="article-discussion-heading"
                  className="font-serif text-lg font-bold text-foreground"
                >
                  Diskusi Pembaca
                </h2>
                {focusedReply && (
                  <button
                    type="button"
                    onClick={() => focusReply(undefined)}
                    className="text-xs font-semibold text-[var(--color-accent-text)] hover:underline cursor-pointer"
                  >
                    Lihat semua komentar
                  </button>
                )}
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

              {ancestorReplies.map((ancestor) => (
                <AncestorReplyRow
                  key={ancestor.id}
                  baseSharePath={baseSharePath}
                  rootAuthorId={post.authorUserId}
                  reply={ancestor}
                  viewerUserId={viewerUser?.id ?? null}
                  likePending={replyLikeMutation.isPending}
                  onFocus={() => focusReply(ancestor.id)}
                  onLike={() => {
                    if (!viewerUser) {
                      requireSignIn();
                      return;
                    }
                    replyLikeMutation.mutate(ancestor.id);
                  }}
                  onDelete={() => handleDeleteReply(ancestor.id)}
                  onBlocked={() => {
                    focusReply(undefined);
                    void detailQuery.refetch();
                  }}
                  onRequireSignIn={requireSignIn}
                />
              ))}

              {focusedReply && (
                <div className="border-b border-[var(--color-rule)]">
                  <FocusedReplySection
                    baseSharePath={baseSharePath}
                    rootAuthorId={post.authorUserId}
                    reply={focusedReply}
                    viewerUserId={viewerUser?.id ?? null}
                    likePending={replyLikeMutation.isPending}
                    onLike={() => {
                      if (!viewerUser) {
                        requireSignIn();
                        return;
                      }
                      replyLikeMutation.mutate(focusedReply.id);
                    }}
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
                </div>
              )}

              <DiscussionThreadSection
                baseSharePath={baseSharePath}
                rootAuthorId={post.authorUserId}
                focusedAuthorLabel={focusedAuthorLabel}
                emptyTargetLabel={focusedReply ? "balasan ini" : "artikel ini"}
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
                onLikeReply={(replyId) => {
                  if (!viewerUser) {
                    requireSignIn();
                    return;
                  }
                  replyLikeMutation.mutate(replyId);
                }}
                onDeleteReply={handleDeleteReply}
                onBlocked={() => void detailQuery.refetch()}
                onRequireSignIn={requireSignIn}
              />
            </section>
          </article>
        </main>

        <nav
          aria-label="Aksi artikel"
          className={`fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 z-30 -translate-x-1/2 rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)]/95 px-2 py-1 shadow-xl backdrop-blur-md transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none ${
            effectiveBarsHidden
              ? "translate-y-24 opacity-0 pointer-events-none"
              : "translate-y-0 opacity-100"
          }`}
        >
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleToggleLike}
              disabled={likeMutation.isPending}
              aria-pressed={liked}
              aria-label={liked ? "Batal sukai artikel" : "Sukai artikel"}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                liked
                  ? "text-[var(--color-accent-text)]"
                  : "text-foreground/85 hover:bg-muted/70 hover:text-foreground"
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
              onClick={handleJumpToDiscussion}
              aria-label={`Lihat ${commentCount} komentar`}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-foreground/85 hover:bg-muted/70 hover:text-foreground transition-colors cursor-pointer"
            >
              <MessageCircle className="size-[18px]" aria-hidden="true" />
              <span className="font-mono tabular-nums">{commentCount}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleBookmark}
              disabled={bookmarkMutation.isPending}
              aria-pressed={bookmarked}
              aria-label={
                bookmarked
                  ? "Hapus artikel dari pustaka tersimpan"
                  : "Simpan artikel ke pustaka"
              }
              className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-3 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                bookmarked
                  ? "text-[var(--color-accent-text)]"
                  : "text-foreground/85 hover:bg-muted/70 hover:text-foreground"
              }`}
            >
              <Bookmark
                className={`size-[18px] ${bookmarked ? "fill-current" : ""}`}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={handleShare}
              aria-label="Bagikan artikel"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-3 text-xs font-medium text-foreground/85 hover:bg-muted/70 hover:text-foreground transition-colors cursor-pointer"
            >
              <Share2 className="size-[18px]" aria-hidden="true" />
            </button>
          </div>
        </nav>

        {heroLightboxOpen && hasHeroCover && (
          <ImageLightbox
            url={post.coverUrl!}
            alt={heroMeta.alt ?? post.title ?? "Sampul artikel"}
            caption={heroMeta.caption}
            onClose={() => setHeroLightboxOpen(false)}
          />
        )}

        <ArticleShareDialog
          open={shareModal.open}
          onClose={() => setShareModal({ open: false, quote: null })}
          article={{
            id: post.id,
            title: post.title || "Artikel AnzaBook",
            excerpt: post.excerpt,
            coverUrl: shareBackdropUrl,
            topicTag: post.topicTag,
            readingTimeMinutes: readMinutes,
            authorName: post.author.name,
          }}
          quote={shareModal.quote}
          viewerName={viewerUser?.name ?? null}
          isSignedIn={Boolean(viewerUser)}
          onRequireSignIn={requireSignIn}
        />

        <HighlightsSidebar
          isOpen={highlightsOpen}
          onClose={() => {
            setHighlightsOpen(false);
            setFocusedHighlightId(null);
          }}
          highlights={sidebarHighlights}
          focusedHighlightId={focusedHighlightId}
          allChapters={[]}
          headerTitle="Highlights"
          showChapter={false}
          emptyDescription="Blok atau pilih kalimat di dalam artikel untuk menyimpan stabilo dan catatan ke akunmu."
          shareButtonLabel="Bagikan Kutipan"
          onSelectHighlight={(h) => {
            setFocusedHighlightId(h.id);
            setHighlightsOpen(false);
            highlightControllerRef.current?.scrollTo(h.id);
          }}
          onFlexHighlight={(h) => {
            setHighlightsOpen(false);
            setShareModal({
              open: true,
              quote: { text: h.selectedText, color: h.color },
            });
          }}
          onDeleteHighlight={handleDeleteHighlight}
        />
      </div>
    </DrmShield>
  );
}
