import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CloudOff,
  ExternalLink,
  Loader2,
  RefreshCw,
  Save,
  Send,
} from "lucide-react";
import {
  ARTICLE_MAX_IMAGES,
  ARTICLE_PUBLISH_MIN_BODY_LENGTH,
  countWords,
  estimateArticleReadingMinutes,
  extractImageUrlsFromArticleJson,
  extractPlainTextFromArticleJson,
} from "@starter/shared/article-content";
import { hasStaffAccess } from "@starter/shared/permissions";
import type {
  CreatorPostAccessTier,
  CreatorPostDto,
  CreatorPostStatus,
} from "@starter/shared/types";
import {
  ARTICLE_EXCERPT_MAX_LENGTH,
  ARTICLE_TITLE_MAX_LENGTH,
} from "@starter/shared/validators/creator";
import {
  createCreatorPostApi,
  getEditableArticleApi,
} from "@/features/creator/api";
import type {
  AttachedBook,
  AttachedSpot,
} from "@/features/creator/components/creator-pickers";
import {
  useAutosaveArticle,
  useUpdateCreatorPost,
} from "@/features/creator/hooks";
import { creatorKeys } from "@/features/creator/queries";
import {
  useMySocialProfile,
  useUploadMediaImage,
} from "@/features/social/hooks";
import { ApiError } from "@/lib/api/client";
import { authClient } from "@/lib/auth-client";
import { createArticleExtensions } from "../extensions";
import { cleanArticlePastedHtml } from "../paste-sanitizer";
import { ArticlePublishDrawer, type CoverMode } from "./article-publish-drawer";
import { EditorialToolbar } from "./editorial-toolbar";

type ArticleEditorViewProps = {
  initialArticle?: CreatorPostDto | null;
};

type SaveState =
  | "idle"
  | "dirty"
  | "saving"
  | "saved"
  | "unpublished-changes"
  | "error"
  | "conflict";

function inferInitialCoverMode(article?: CreatorPostDto | null): CoverMode {
  if (!article) return "auto";
  const bodyImages = extractImageUrlsFromArticleJson(article.bodyJson);
  if (!article.coverUrl) {
    return bodyImages.length > 0 ? "none" : "auto";
  }
  if (bodyImages[0] && article.coverUrl === bodyImages[0]) {
    return "auto";
  }
  return "custom";
}

function buildInitialDoc(article?: CreatorPostDto | null) {
  if (
    article?.bodyJson &&
    typeof article.bodyJson === "object" &&
    (article.bodyJson as { type?: unknown }).type === "doc"
  ) {
    return article.bodyJson;
  }
  if (article?.bodyText?.trim()) {
    const paragraphs = article.bodyText
      .split(/\n\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
    return {
      type: "doc",
      content: paragraphs.map((text) => ({
        type: "paragraph",
        content: [{ type: "text", text }],
      })),
    };
  }
  return {
    type: "doc",
    content: [{ type: "paragraph" }],
  };
}

function formatSavedTime(date: Date | null): string {
  if (!date) return "";
  return date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ArticleEditorView({ initialArticle }: ArticleEditorViewProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  const { data: myProfile } = useMySocialProfile(Boolean(session?.user));
  const autosaveMutation = useAutosaveArticle();
  const updateMutation = useUpdateCreatorPost();
  const uploadMutation = useUploadMediaImage();

  const canUsePaidTier = Boolean(
    myProfile?.authorStatus === "verified" ||
    myProfile?.managedPublishers?.some(
      (p) => p.verificationStatus === "verified",
    ) ||
    hasStaffAccess(session?.user?.role),
  );

  const [articleId, setArticleId] = useState<string | null>(
    initialArticle?.id ?? null,
  );
  const [version, setVersion] = useState<number>(initialArticle?.version ?? 1);
  const [status, setStatus] = useState<CreatorPostStatus>(
    initialArticle?.status ?? "draft",
  );
  const [title, setTitle] = useState(initialArticle?.title ?? "");
  const [excerpt, setExcerpt] = useState(initialArticle?.excerpt ?? "");
  const [topicTag, setTopicTag] = useState(initialArticle?.topicTag ?? "");
  const [accessTier, setAccessTier] = useState<CreatorPostAccessTier>(
    initialArticle?.accessTier ?? "free",
  );
  const [hasSpoiler, setHasSpoiler] = useState(
    initialArticle?.hasSpoiler ?? false,
  );
  const [quotedBook, setQuotedBook] = useState<AttachedBook | null>(
    initialArticle?.quotedBook
      ? {
          id: initialArticle.quotedBook.id,
          title: initialArticle.quotedBook.title,
          author: initialArticle.quotedBook.author,
        }
      : null,
  );
  const [spot, setSpot] = useState<AttachedSpot | null>(
    initialArticle?.spot
      ? {
          id: initialArticle.spot.id,
          name: initialArticle.spot.name,
          city: initialArticle.spot.city,
        }
      : null,
  );
  const [coverMode, setCoverMode] = useState<CoverMode>(() =>
    inferInitialCoverMode(initialArticle),
  );
  const [customCoverUrl, setCustomCoverUrl] = useState<string | null>(
    initialArticle?.coverUrl ?? null,
  );

  const [bodyJson, setBodyJson] = useState<Record<string, unknown>>(() =>
    buildInitialDoc(initialArticle),
  );
  const [bodyText, setBodyText] = useState(() =>
    extractPlainTextFromArticleJson(buildInitialDoc(initialArticle)),
  );
  const [bodyImageUrls, setBodyImageUrls] = useState<string[]>(() =>
    extractImageUrlsFromArticleJson(buildInitialDoc(initialArticle)),
  );

  const [isDirty, setIsDirty] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>(
    initialArticle ? "saved" : "idle",
  );
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(
    initialArticle?.updatedAt ? new Date(initialArticle.updatedAt) : null,
  );
  const [saveError, setSaveError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isExplicitSaving, setIsExplicitSaving] = useState(false);
  const [isReloadingConflict, setIsReloadingConflict] = useState(false);
  const [uploadingInline, setUploadingInline] = useState(false);

  const requestIdRef = useRef<string | null>(null);
  const articleIdRef = useRef<string | null>(initialArticle?.id ?? null);
  const versionRef = useRef<number>(initialArticle?.version ?? 1);
  const statusRef = useRef<CreatorPostStatus>(
    initialArticle?.status ?? "draft",
  );
  const autosaveTimerRef = useRef<number | null>(null);
  const inFlightSaveRef = useRef<Promise<CreatorPostDto | null> | null>(null);
  const pendingAutosaveRef = useRef(false);
  const allowNavigationRef = useRef(false);
  const isHydratingRef = useRef(false);
  const isConflictRef = useRef(false);
  const executePersistRef = useRef<
    (opts: {
      targetStatus: CreatorPostStatus;
      explicit: boolean;
    }) => Promise<CreatorPostDto | null>
  >(async () => null);
  const subtitleInputRef = useRef<HTMLInputElement>(null);
  const blockerDialogRef = useRef<HTMLDialogElement>(null);

  const effectiveCoverUrl = useMemo(() => {
    if (coverMode === "none") return null;
    if (coverMode === "custom") return customCoverUrl;
    return bodyImageUrls[0] ?? null;
  }, [coverMode, customCoverUrl, bodyImageUrls]);

  const wordCount = useMemo(() => countWords(bodyText), [bodyText]);
  const readingMinutes = useMemo(
    () => estimateArticleReadingMinutes(wordCount),
    [wordCount],
  );

  const canPublish =
    title.trim().length > 0 &&
    bodyText.trim().length >= ARTICLE_PUBLISH_MIN_BODY_LENGTH;

  const publishBlockReason = useMemo(() => {
    if (title.trim().length === 0) {
      return "Tambahkan judul artikel terlebih dahulu sebelum dipublish.";
    }
    if (bodyText.trim().length < ARTICLE_PUBLISH_MIN_BODY_LENGTH) {
      return `Isi artikel minimal ${ARTICLE_PUBLISH_MIN_BODY_LENGTH} karakter sebelum dapat dipublish.`;
    }
    return null;
  }, [title, bodyText]);

  const snapshotRef = useRef({
    title,
    excerpt,
    topicTag,
    accessTier,
    hasSpoiler,
    quotedBook,
    spot,
    effectiveCoverUrl,
    bodyJson,
    bodyText,
  });

  useEffect(() => {
    snapshotRef.current = {
      title,
      excerpt,
      topicTag,
      accessTier,
      hasSpoiler,
      quotedBook,
      spot,
      effectiveCoverUrl,
      bodyJson,
      bodyText,
    };
  }, [
    title,
    excerpt,
    topicTag,
    accessTier,
    hasSpoiler,
    quotedBook,
    spot,
    effectiveCoverUrl,
    bodyJson,
    bodyText,
  ]);

  const extensions = useMemo(
    () => createArticleExtensions({ canUsePaidTier }),
    [canUsePaidTier],
  );

  const markDirty = useCallback(() => {
    if (isHydratingRef.current) return;
    setIsDirty(true);
    setSaveError(null);
    setSaveState((prev) => {
      if (prev === "conflict") return prev;
      return statusRef.current === "published"
        ? "unpublished-changes"
        : "dirty";
    });
  }, []);

  const uploadDroppedImages = useCallback(
    async (files: File[], targetEditor: Editor | null) => {
      if (!targetEditor || files.length === 0) return;
      const validFiles = files.filter((f) =>
        ["image/jpeg", "image/png", "image/webp"].includes(f.type),
      );
      if (validFiles.length === 0) return;

      const currentCount = extractImageUrlsFromArticleJson(
        targetEditor.getJSON() as Record<string, unknown>,
      ).length;
      const available = ARTICLE_MAX_IMAGES - currentCount;
      if (available <= 0) {
        setSaveError(`Maksimal ${ARTICLE_MAX_IMAGES} gambar per artikel.`);
        return;
      }

      const batch = validFiles.slice(0, available);
      for (const file of batch) {
        if (file.size > 5 * 1024 * 1024) {
          setSaveError("Ukuran setiap gambar maksimal 5 MB.");
          return;
        }
      }

      setUploadingInline(true);
      setSaveError(null);
      try {
        for (const file of batch) {
          const uploaded = await uploadMutation.mutateAsync(file);
          targetEditor
            .chain()
            .focus()
            .insertArticleImage({ src: uploaded.url, alt: "" })
            .run();
        }
      } catch (err) {
        setSaveError(
          err instanceof ApiError
            ? err.message
            : "Gagal mengunggah gambar dari papan klip.",
        );
      } finally {
        setUploadingInline(false);
      }
    },
    [uploadMutation],
  );

  const editorRef = useRef<Editor | null>(null);

  const editor = useEditor({
    extensions,
    content: buildInitialDoc(initialArticle),
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      transformPastedHTML: cleanArticlePastedHtml,
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []).filter((f) =>
          f.type.startsWith("image/"),
        );
        if (files.length === 0) return false;
        event.preventDefault();
        void uploadDroppedImages(files, editorRef.current);
        return true;
      },
      handleDrop: (_view, event) => {
        const files = Array.from(event.dataTransfer?.files ?? []).filter((f) =>
          f.type.startsWith("image/"),
        );
        if (files.length === 0) return false;
        event.preventDefault();
        void uploadDroppedImages(files, editorRef.current);
        return true;
      },
    },
    onUpdate: ({ editor: currentEditor, transaction }) => {
      if (!transaction.docChanged || isHydratingRef.current) return;
      const nextJson = currentEditor.getJSON() as Record<string, unknown>;
      setBodyJson(nextJson);
      setBodyText(extractPlainTextFromArticleJson(nextJson));
      setBodyImageUrls(extractImageUrlsFromArticleJson(nextJson));
      markDirty();
    },
  });

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  const executePersist = useCallback(
    async (opts: {
      targetStatus: CreatorPostStatus;
      explicit: boolean;
    }): Promise<CreatorPostDto | null> => {
      if (isConflictRef.current) return null;

      if (inFlightSaveRef.current) {
        if (!opts.explicit) {
          pendingAutosaveRef.current = true;
          return null;
        }
        await inFlightSaveRef.current;
      }

      const snap = snapshotRef.current;
      const hasAnyContent =
        snap.title.trim().length > 0 ||
        snap.bodyText.trim().length > 0 ||
        snap.excerpt.trim().length > 0;

      if (!articleIdRef.current && !hasAnyContent && !opts.explicit) {
        return null;
      }

      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }

      if (!requestIdRef.current) {
        requestIdRef.current =
          typeof crypto !== "undefined" &&
          typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `art-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      }

      const run = async (): Promise<CreatorPostDto | null> => {
        if (!opts.explicit) {
          setSaveState("saving");
        } else {
          setIsExplicitSaving(true);
          setSubmitError(null);
        }
        setSaveError(null);

        try {
          let saved: CreatorPostDto;
          if (!articleIdRef.current) {
            saved = await createCreatorPostApi({
              postType: "article",
              status: opts.targetStatus,
              accessTier: canUsePaidTier ? snap.accessTier : "free",
              title: snap.title.trim() || null,
              excerpt: snap.excerpt.trim() || null,
              coverUrl: snap.effectiveCoverUrl,
              bodyJson: snap.bodyJson,
              bodyText: snap.bodyText,
              topicTag: snap.topicTag.trim() || null,
              quoteText: null,
              quotedBookId: snap.quotedBook?.id ?? null,
              spotId: snap.spot?.id ?? null,
              hasSpoiler: snap.hasSpoiler,
              requestId: requestIdRef.current ?? undefined,
            });
            articleIdRef.current = saved.id;
            versionRef.current = saved.version;
            statusRef.current = saved.status;
            setArticleId(saved.id);
            setVersion(saved.version);
            setStatus(saved.status);

            // Sync URL silently so the editor never unmounts or drops focus.
            if (typeof window !== "undefined") {
              const nextPath = `/studio/articles/${encodeURIComponent(saved.id)}`;
              if (window.location.pathname !== nextPath) {
                window.history.replaceState(window.history.state, "", nextPath);
              }
            }

            queryClient.setQueryData(
              creatorKeys.editableArticle(saved.id),
              saved,
            );
            if (opts.explicit) {
              void queryClient.invalidateQueries({ queryKey: creatorKeys.all });
            }
          } else {
            const payload = {
              status: opts.targetStatus,
              accessTier: canUsePaidTier ? snap.accessTier : "free",
              title: snap.title.trim() || null,
              excerpt: snap.excerpt.trim() || null,
              coverUrl: snap.effectiveCoverUrl,
              bodyJson: snap.bodyJson,
              bodyText: snap.bodyText,
              topicTag: snap.topicTag.trim() || null,
              quoteText: null,
              quotedBookId: snap.quotedBook?.id ?? null,
              spotId: snap.spot?.id ?? null,
              hasSpoiler: snap.hasSpoiler,
              expectedVersion: versionRef.current,
            };

            saved = opts.explicit
              ? await updateMutation.mutateAsync({
                  id: articleIdRef.current,
                  input: payload,
                })
              : await autosaveMutation.mutateAsync({
                  id: articleIdRef.current,
                  input: payload,
                });

            versionRef.current = saved.version;
            statusRef.current = saved.status;
            setVersion(saved.version);
            setStatus(saved.status);
          }

          setLastSavedAt(new Date());
          setIsDirty(false);
          setSaveState("saved");
          return saved;
        } catch (err) {
          if (
            err instanceof ApiError &&
            (err.status === 409 || err.code === "VERSION_CONFLICT")
          ) {
            isConflictRef.current = true;
            setSaveState("conflict");
            const msg =
              "Artikel telah diperbarui di tab lain. Muat ulang versi terbaru agar perubahan Anda tidak tertimpa.";
            setSaveError(msg);
            if (opts.explicit) setSubmitError(msg);
            return null;
          }
          const msg =
            err instanceof ApiError
              ? err.message
              : "Gagal menyimpan artikel. Periksa koneksi Anda lalu coba lagi.";
          setSaveState("error");
          setSaveError(msg);
          if (opts.explicit) setSubmitError(msg);
          return null;
        } finally {
          if (opts.explicit) {
            setIsExplicitSaving(false);
          }
        }
      };

      const promise = run();
      inFlightSaveRef.current = promise;
      try {
        return await promise;
      } finally {
        inFlightSaveRef.current = null;
        if (
          pendingAutosaveRef.current &&
          statusRef.current !== "published" &&
          !isConflictRef.current
        ) {
          pendingAutosaveRef.current = false;
          autosaveTimerRef.current = window.setTimeout(() => {
            void executePersistRef.current({
              targetStatus: statusRef.current,
              explicit: false,
            });
          }, 1200);
        }
      }
    },
    [autosaveMutation, canUsePaidTier, queryClient, updateMutation],
  );

  useEffect(() => {
    executePersistRef.current = executePersist;
  }, [executePersist]);

  // Debounced 3-second autosave ONLY for draft / unpublished articles.
  useEffect(() => {
    if (!isDirty) return;
    if (status === "published") return;
    if (saveState === "conflict") return;

    const hasMeaningfulContent =
      title.trim().length > 0 || bodyText.trim().length > 0;
    if (!articleId && !hasMeaningfulContent) return;

    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      void executePersist({ targetStatus: status, explicit: false });
    }, 3000);

    return () => {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
      }
    };
  }, [
    articleId,
    bodyJson,
    bodyText,
    coverMode,
    customCoverUrl,
    excerpt,
    executePersist,
    hasSpoiler,
    isDirty,
    quotedBook,
    saveState,
    spot,
    status,
    title,
    topicTag,
    accessTier,
  ]);

  const blocker = useBlocker({
    shouldBlockFn: () => isDirty && !allowNavigationRef.current,
    withResolver: true,
    enableBeforeUnload: () => isDirty && !allowNavigationRef.current,
  });

  useEffect(() => {
    const dialog = blockerDialogRef.current;
    if (!dialog) return;
    if (blocker.status === "blocked" && !dialog.open) {
      dialog.showModal();
    } else if (blocker.status !== "blocked" && dialog.open) {
      dialog.close();
    }
  }, [blocker.status]);

  const handleReloadLatest = async () => {
    if (!articleIdRef.current) return;
    setIsReloadingConflict(true);
    try {
      const latest = await getEditableArticleApi(articleIdRef.current);
      isHydratingRef.current = true;
      versionRef.current = latest.version;
      statusRef.current = latest.status;
      setVersion(latest.version);
      setStatus(latest.status);
      setTitle(latest.title ?? "");
      setExcerpt(latest.excerpt ?? "");
      setTopicTag(latest.topicTag ?? "");
      setAccessTier(latest.accessTier);
      setHasSpoiler(latest.hasSpoiler);
      setQuotedBook(
        latest.quotedBook
          ? {
              id: latest.quotedBook.id,
              title: latest.quotedBook.title,
              author: latest.quotedBook.author,
            }
          : null,
      );
      setSpot(
        latest.spot
          ? {
              id: latest.spot.id,
              name: latest.spot.name,
              city: latest.spot.city,
            }
          : null,
      );
      const nextDoc = buildInitialDoc(latest);
      setBodyJson(nextDoc);
      setBodyText(extractPlainTextFromArticleJson(nextDoc));
      setBodyImageUrls(extractImageUrlsFromArticleJson(nextDoc));
      setCoverMode(inferInitialCoverMode(latest));
      setCustomCoverUrl(latest.coverUrl ?? null);
      editor?.commands.setContent(nextDoc, { emitUpdate: false });
      queryClient.setQueryData(creatorKeys.editableArticle(latest.id), latest);
      setIsDirty(false);
      setSaveError(null);
      setSubmitError(null);
      isConflictRef.current = false;
      setSaveState("saved");
      setLastSavedAt(new Date(latest.updatedAt));
    } catch (err) {
      setSaveError(
        err instanceof ApiError
          ? err.message
          : "Gagal memuat ulang versi terbaru artikel.",
      );
    } finally {
      window.setTimeout(() => {
        isHydratingRef.current = false;
      }, 0);
      setIsReloadingConflict(false);
    }
  };

  const handleTitleKeyDown = (
    event: ReactKeyboardEvent<HTMLTextAreaElement>,
  ) => {
    if (event.key === "Enter") {
      event.preventDefault();
      subtitleInputRef.current?.focus();
    }
  };

  const handleSaveDraftExplicit = async () => {
    const target: CreatorPostStatus =
      status === "unpublished" ? "unpublished" : "draft";
    const saved = await executePersist({
      targetStatus: target,
      explicit: true,
    });
    if (saved) {
      setDrawerOpen(false);
    }
  };

  const handlePublishOrUpdate = async () => {
    if (!canPublish) return;
    const saved = await executePersist({
      targetStatus: "published",
      explicit: true,
    });
    if (saved) {
      setDrawerOpen(false);
      allowNavigationRef.current = true;
      void navigate({ to: "/articles/$id", params: { id: saved.id } });
    }
  };

  const previewPost = useMemo<CreatorPostDto>(() => {
    const nowIso = new Date().toISOString();
    const trimmedExcerpt =
      excerpt.trim() ||
      (bodyText.trim().length > 220
        ? `${bodyText.trim().slice(0, 217).trimEnd()}...`
        : bodyText.trim()) ||
      "Ringkasan artikel akan tampil di sini secara otomatis.";

    return {
      id: articleId ?? "preview-draft",
      authorUserId: myProfile?.id ?? session?.user?.id ?? "me",
      postType: "article",
      status,
      accessTier: canUsePaidTier ? accessTier : "free",
      isPaywalled: false,
      title: title.trim() || "Judul Artikel Anda",
      excerpt: trimmedExcerpt,
      coverUrl: effectiveCoverUrl,
      mediaUrls: bodyImageUrls,
      bodyText: "",
      bodyJson: null,
      topicTag: topicTag.trim() || null,
      quoteText: null,
      quotedBookId: quotedBook?.id ?? null,
      quotedBook: quotedBook
        ? {
            id: quotedBook.id,
            slug: "",
            title: quotedBook.title,
            author: quotedBook.author,
            coverUrl: null,
            coverColor: "",
          }
        : null,
      spotId: spot?.id ?? null,
      spot: spot
        ? { id: spot.id, slug: "", name: spot.name, city: spot.city }
        : null,
      hasSpoiler,
      wordCount,
      version,
      readingTimeMinutes: readingMinutes,
      previewTruncated: false,
      likeCount: initialArticle?.likeCount ?? 0,
      likedByMe: false,
      bookmarkCount: initialArticle?.bookmarkCount ?? 0,
      bookmarkedByMe: false,
      commentCount: initialArticle?.commentCount ?? 0,
      repostCount: 0,
      viewCount: initialArticle?.viewCount ?? 0,
      publishedAt: initialArticle?.publishedAt ?? nowIso,
      createdAt: initialArticle?.createdAt ?? nowIso,
      updatedAt: nowIso,
      author: {
        id: myProfile?.id ?? session?.user?.id ?? "me",
        name: myProfile?.name ?? session?.user?.name ?? "Penulis AnzaBook",
        username: myProfile?.username ?? null,
        image: myProfile?.image ?? session?.user?.image ?? null,
        authorStatus: myProfile?.authorStatus ?? "none",
      },
    };
  }, [
    accessTier,
    articleId,
    bodyImageUrls,
    bodyText,
    canUsePaidTier,
    effectiveCoverUrl,
    excerpt,
    hasSpoiler,
    initialArticle,
    myProfile,
    quotedBook,
    readingMinutes,
    session?.user,
    spot,
    status,
    title,
    topicTag,
    version,
    wordCount,
  ]);

  const statusIndicator = (() => {
    if (uploadingInline) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2
            className="size-3.5 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          <span>Mengunggah gambar…</span>
        </span>
      );
    }
    if (saveState === "saving") {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2
            className="size-3.5 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          <span>Menyimpan draf…</span>
        </span>
      );
    }
    if (saveState === "conflict") {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-destructive">
          <AlertTriangle className="size-3.5" aria-hidden="true" />
          <span>Versi bentrok</span>
        </span>
      );
    }
    if (saveState === "error") {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-destructive">
          <CloudOff className="size-3.5" aria-hidden="true" />
          <span>Gagal menyimpan</span>
        </span>
      );
    }
    if (saveState === "unpublished-changes") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)]/50 px-2.5 py-0.5 text-[11px] font-medium text-foreground">
          <span>Perubahan belum dipublish</span>
        </span>
      );
    }
    if (saveState === "saved" && lastSavedAt) {
      return (
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <Check
            className="size-3.5 text-[var(--color-green)]"
            aria-hidden="true"
          />
          <span>Tersimpan {formatSavedTime(lastSavedAt)}</span>
        </span>
      );
    }
    if (saveState === "dirty") {
      return (
        <span className="text-xs text-muted-foreground">Belum tersimpan</span>
      );
    }
    return (
      <span className="text-xs text-muted-foreground">
        {status === "published" ? "Publish" : "Draf baru"}
      </span>
    );
  })();

  return (
    <div className="min-h-dvh bg-[var(--color-paper)] text-foreground flex flex-col">
      <header className="sticky top-0 z-40 h-14 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-full max-w-5xl items-center justify-between gap-3 px-3 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              to="/studio"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">Studio</span>
            </Link>
            <span
              aria-hidden="true"
              className="h-4 w-px bg-[var(--color-rule)]"
            />
            <div role="status" aria-live="polite" className="truncate">
              {statusIndicator}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden md:inline-flex items-center font-mono text-[11px] tabular-nums text-muted-foreground px-2">
              {wordCount.toLocaleString("id-ID")} kata · {readingMinutes} mnt
              baca
            </span>

            {status === "published" && articleId ? (
              <Link
                to="/articles/$id"
                params={{ id: articleId }}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium text-foreground hover:bg-muted"
              >
                <ExternalLink className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Lihat</span>
              </Link>
            ) : (
              <button
                type="button"
                disabled={isExplicitSaving || saveState === "conflict"}
                onClick={() => void handleSaveDraftExplicit()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
              >
                <Save className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Simpan Draf</span>
              </button>
            )}

            <button
              type="button"
              disabled={saveState === "conflict"}
              onClick={() => {
                setSubmitError(null);
                setDrawerOpen(true);
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--color-accent)] px-4 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer disabled:opacity-50"
            >
              <Send className="size-3.5" aria-hidden="true" />
              <span>
                {status === "published" ? "Perbarui" : "Lanjutkan Publish"}
              </span>
            </button>
          </div>
        </div>
      </header>

      <EditorialToolbar
        editor={editor}
        canUsePaidTier={canUsePaidTier}
        onImageUploaded={() => {
          markDirty();
        }}
        onPaywallInserted={() => {
          if (canUsePaidTier && accessTier !== "paid") {
            setAccessTier("paid");
          }
          markDirty();
        }}
      />

      {saveState === "conflict" && (
        <div
          role="alert"
          className="border-b border-destructive/35 bg-destructive/10 px-4 py-3"
        >
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2 text-xs text-foreground">
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0 text-destructive"
                aria-hidden="true"
              />
              <span>
                {saveError ??
                  "Artikel telah diperbarui di tab lain. Muat ulang versi terbaru sebelum melanjutkan."}
              </span>
            </div>
            <button
              type="button"
              disabled={isReloadingConflict}
              onClick={() => void handleReloadLatest()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-foreground px-3 text-xs font-semibold text-background hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`size-3.5 ${isReloadingConflict ? "animate-spin motion-reduce:animate-none" : ""}`}
                aria-hidden="true"
              />
              <span>Muat Ulang Versi Terbaru</span>
            </button>
          </div>
        </div>
      )}

      {saveError && saveState !== "conflict" && (
        <div
          role="alert"
          className="border-b border-destructive/30 bg-destructive/5 px-4 py-2.5 text-center text-xs text-destructive"
        >
          {saveError}
        </div>
      )}

      <main className="flex-1 mx-auto w-full max-w-[46rem] px-4 sm:px-8 pt-8 sm:pt-12 pb-28">
        <div className="space-y-3 mb-7">
          <div
            className="editorial-title-grow font-serif text-[clamp(1.85rem,3.5vw,2.55rem)] font-bold leading-[1.18] tracking-[-0.02em]"
            data-replicated-value={title}
          >
            <textarea
              rows={1}
              maxLength={ARTICLE_TITLE_MAX_LENGTH}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                markDirty();
              }}
              onKeyDown={handleTitleKeyDown}
              placeholder="Judul artikel…"
              aria-label="Judul artikel"
              className="editorial-title-textarea bg-transparent text-foreground placeholder:text-muted-foreground/55 outline-none"
            />
          </div>

          <input
            ref={subtitleInputRef}
            type="text"
            maxLength={ARTICLE_EXCERPT_MAX_LENGTH}
            value={excerpt}
            onChange={(e) => {
              setExcerpt(e.target.value);
              markDirty();
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                editor?.commands.focus("start");
              }
            }}
            placeholder="Tambahkan ringkasan singkat untuk pembaca (opsional)…"
            aria-label="Ringkasan singkat artikel"
            className="w-full bg-transparent font-sans text-base sm:text-lg leading-relaxed text-muted-foreground placeholder:text-muted-foreground/55 outline-none"
          />

          <div className="flex flex-wrap items-center gap-3 pt-1 font-mono text-[11px] tabular-nums text-muted-foreground md:hidden">
            <span>{wordCount.toLocaleString("id-ID")} kata</span>
            <span>·</span>
            <span>{readingMinutes} mnt baca</span>
          </div>
        </div>

        <hr className="border-[var(--color-rule)] mb-7" />

        <div className="anza-article-prose text-[1.0625rem] sm:text-[1.125rem]">
          <EditorContent editor={editor} />
        </div>
      </main>

      <ArticlePublishDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        previewPost={previewPost}
        isPublished={status === "published"}
        canPublish={canPublish}
        publishBlockReason={publishBlockReason}
        canUsePaidTier={canUsePaidTier}
        isSubmitting={isExplicitSaving}
        submitError={submitError}
        bodyImageUrls={bodyImageUrls}
        coverMode={coverMode}
        coverUrl={effectiveCoverUrl}
        onSelectCover={(mode, url) => {
          setCoverMode(mode);
          if (mode === "custom") {
            setCustomCoverUrl(url);
          } else if (mode === "none") {
            setCustomCoverUrl(null);
          }
          markDirty();
        }}
        excerpt={excerpt}
        onExcerptChange={(val) => {
          setExcerpt(val);
          markDirty();
        }}
        topicTag={topicTag}
        onTopicTagChange={(val) => {
          setTopicTag(val);
          markDirty();
        }}
        accessTier={accessTier}
        onAccessTierChange={(val) => {
          setAccessTier(val);
          markDirty();
        }}
        onSaveDraft={handleSaveDraftExplicit}
        onPublishOrUpdate={handlePublishOrUpdate}
      />

      <dialog
        ref={blockerDialogRef}
        aria-label="Konfirmasi keluar dari editor"
        onCancel={(event) => {
          event.preventDefault();
          if (blocker.status === "blocked") blocker.reset();
        }}
        className="m-auto w-full max-w-md rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 text-foreground shadow-2xl backdrop:bg-black/60"
      >
        <h2 className="font-serif text-lg font-bold text-foreground">
          Perubahan belum tersimpan
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {status === "published"
            ? "Perubahan pada artikel yang sudah terbit belum diperbarui. Keluar sekarang akan membuang perubahan terakhir."
            : "Ada perubahan draf yang belum selesai disimpan. Ingin menyimpannya sebelum keluar?"}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              if (blocker.status === "blocked") blocker.reset();
            }}
            className="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-rule)] px-3.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
          >
            Tetap Menulis
          </button>
          <button
            type="button"
            onClick={() => {
              allowNavigationRef.current = true;
              if (blocker.status === "blocked") blocker.proceed();
            }}
            className="inline-flex min-h-10 items-center rounded-xl border border-destructive/40 px-3.5 text-xs font-semibold text-destructive hover:bg-destructive/10 cursor-pointer"
          >
            Keluar Tanpa Simpan
          </button>
          {status !== "published" && (
            <button
              type="button"
              disabled={isExplicitSaving}
              onClick={async () => {
                const saved = await executePersist({
                  targetStatus: status,
                  explicit: true,
                });
                if (saved) {
                  allowNavigationRef.current = true;
                  if (blocker.status === "blocked") blocker.proceed();
                }
              }}
              className="inline-flex min-h-10 items-center rounded-xl bg-[var(--color-accent)] px-4 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95 cursor-pointer disabled:opacity-50"
            >
              Simpan &amp; Keluar
            </button>
          )}
        </div>
      </dialog>
    </div>
  );
}
