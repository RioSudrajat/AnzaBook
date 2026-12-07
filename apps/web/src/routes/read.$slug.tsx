import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  createFileRoute,
  Link,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { AlertCircle, CheckCircle2, Lock, Star, Unlock, X } from "lucide-react";
import { z } from "zod";
import { ReaderSkeleton } from "@/components/ui/page-skeletons";
import {
  encodeZeroWidthFingerprint,
  stripZeroWidthCharacters,
} from "@starter/shared/drm-steganography";
import {
  splitChapterIntoPages,
  computeBookPagination,
  getChapterAndPageFromGlobal,
} from "@starter/shared/chapter-pagination";
import { resolveReaderDrmPolicy } from "@starter/shared/validators/drm";
import type {
  BookChapterSummaryDto,
  BookDistributionModel,
  BookHighlightDto,
  BookReaderChapterDto,
  BookReaderPayloadDto,
  BookSummaryDto,
  HighlightColor,
  ManuscriptChapterDto,
  ReadingSessionDto,
} from "@starter/shared/types";
import type { SaveReadingProgressInput } from "@starter/shared/validators/reading";
import { Button } from "@/components/ui/button";
import { AuthGateDialog } from "@/components/auth-gate-dialog";
import { getBookReader } from "@/features/books/api";
import {
  useBookHighlights,
  useBookReader,
  useCreateHighlight,
  useDeleteHighlight,
  useReaderDrmStatus,
  useReadingProgress,
  useRecordDrmEvent,
  useSaveReadingProgress,
  useSubmitReaderDrmAppeal,
} from "@/features/books/hooks";
import { IS_DRM_TOGGLE_ENABLED } from "@/lib/env";
import { booksKeys } from "@/features/books/queries";
import { bookPagePath } from "@/features/books/book-share";
import { Brand } from "@/components/brand";
import { BookShareDialog } from "@/features/books/components/book-share-dialog";
import {
  findSlide,
  slideParagraphText,
  useSlidePagination,
  type SlidePosition,
  type SlideSpread,
} from "@/features/reader/slide-pagination";
import { ApiError } from "@/lib/api/client";
import {
  useCreateReadingSession,
  useReadingSessions,
} from "@/features/community/hooks";
import { AudiobookBar } from "@/features/reader/components/audiobook-bar";
import {
  DrmShield,
  type DrmShieldTriggerEvent,
} from "@/features/reader/components/drm-shield";
import { GlossyProgressBar } from "@/features/reader/components/glossy-progress-bar";
import { HighlightPopover } from "@/features/reader/components/highlight-popover";
import { HighlightStoryDialog } from "@/features/reader/components/highlight-story-dialog";
import { HighlightsSidebar } from "@/features/reader/components/highlights-sidebar";
import { FlexReadingDialog } from "@/features/share/components/flex-reading-dialog";
import { extractSurroundingContext } from "@/features/share/card-helpers";
import { MarginaliaDrawer } from "@/features/reader/components/marginalia-drawer";
import {
  enqueuePostReadingSummary,
  updatePendingPostReadingState,
} from "@/features/reader/post-reading-handoff";
import type { PostReadingSessionSummary } from "@/features/reader/components/post-reading-exit-sheet";
import { ReaderSidebarToc } from "@/features/reader/components/reader-sidebar-toc";
import { RatingDialog } from "@/features/reader/components/rating-dialog";
import { ReaderSlideView } from "@/features/reader/components/reader-slide-view";
import {
  type LanguageView,
  type ReaderFont,
  type ReaderTheme,
  type ReadingLayout,
  ReaderToolbar,
} from "@/features/reader/components/reader-toolbar";
import { useActiveReadingTimer } from "@/features/reader/hooks/use-active-reading-timer";
import {
  extractParagraphsFromContent,
  sanitizeReaderHtml,
} from "@/features/reader/content-utils";
import {
  buildBookWordMap,
  computeReaderProgressBarState,
  computeSessionMetrics,
  computeStandardPageForPosition,
  shouldShowExitPrompt,
  type ChapterTextSource,
  type ReadingAnchor,
} from "@/features/reader/session-metrics";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import ImageExtension from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import { TextStyle } from "@tiptap/extension-text-style";
import { Color } from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import {
  PageBreak,
  ChapterBreak,
  NakamaPaywall,
  SubstackButton,
  AudioEmbed,
  VideoEmbed,
  CalloutBox,
  FinancialChart,
  LatexBlock,
  Collapsible,
  PoetryBlock,
  PollBlock,
  PredictionMarket,
  RecipeBlock,
  AudienceGated,
  FootnoteBlock,
  ThinDivider,
  MediumDivider,
} from "@/features/reader/editor/extensions";
import { SubstackEditorToolbar } from "@/features/reader/editor/components/substack-editor-toolbar";
import { ReaderBookHeader } from "@/features/reader/components/reader-book-header";
import { ManuscriptConfigDialog } from "@/features/reader/components/manuscript-config-dialog";
import { PublishManuscriptDialog } from "@/features/publisher/components/publish-manuscript-dialog";
import { canReviewManuscripts } from "@/features/publisher/publisher-helpers";
import {
  buildUnifiedDocFromChapters,
  extractChaptersFromJson,
  hasManuscriptBodyContent,
  sliceDocForLockedPreview,
  type ExtractedChapter,
} from "@/features/reader/editor/manuscript-json";
import { cleanPastedEditorialHtml } from "@/features/reader/editor/paste-sanitizer";
import { computeProseMirrorPageContext } from "@/features/reader/editor/page-limit";
import {
  useEditPublisherManuscript,
  useManuscript,
  useMyManagedPublishers,
  useMySocialProfile,
  useReviewPublisherManuscript,
  useSubmitManuscriptDraft,
  useUpdateManuscript,
} from "@/features/social/hooks";
import { DEFAULT_DIGITAL_BOOK_PRICE_IDR } from "@starter/shared/validators/publisher";
import { sanitizeReturnTo } from "@/lib/navigation-return";
import type { JSONContent } from "@tiptap/core";
import "@/features/reader/editor/components/editor-styles.css";

const readSearchSchema = z.object({
  mode: z.enum(["full", "blueprint", "audio"]).optional(),
  chapter: z.coerce.number().int().min(1).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional(),
  highlight: z.string().optional(),
  drm: z.coerce.boolean().optional(),
  editorial: z.enum(["preview", "edit"]).optional(),
  publisherSlug: z.string().optional(),
  targetPublisherId: z.string().optional(),
  returnTo: z.string().optional().catch(undefined),
});

function createEditorialExtensions() {
  return [
    StarterKit.configure({
      heading: {
        levels: [1, 2, 3],
      },
    }),
    ImageExtension.configure({
      inline: false,
      allowBase64: true,
    }),
    Placeholder.configure({
      placeholder: "Mulai menulis isi chapter di sini...",
    }),
    TextStyle,
    Color,
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({
      types: ["heading", "paragraph"],
    }),
    PageBreak,
    ChapterBreak,
    NakamaPaywall,
    SubstackButton,
    AudioEmbed,
    VideoEmbed,
    CalloutBox,
    FinancialChart,
    LatexBlock,
    Collapsible,
    PoetryBlock,
    PollBlock,
    PredictionMarket,
    RecipeBlock,
    AudienceGated,
    FootnoteBlock,
    ThinDivider,
    MediumDivider,
  ];
}

function LockedPreviewEditorContent({ doc }: { doc: JSONContent }) {
  const previewEditor = useEditor({
    extensions: createEditorialExtensions(),
    content: doc,
    editable: false,
  });

  useEffect(() => {
    if (!previewEditor) return;
    queueMicrotask(() => {
      previewEditor.commands.setContent(doc);
    });
  }, [previewEditor, doc]);

  return <EditorContent editor={previewEditor} />;
}

export const Route = createFileRoute("/read/$slug")({
  validateSearch: readSearchSchema,
  component: ReaderPage,
});

function splitParagraphs(text?: string | null): string[] {
  return extractParagraphsFromContent(text);
}

// Helper to embed an invisible zero-width forensic session fingerprint inside prose
function DrmStegoFingerprint({ fingerprint }: { fingerprint: string }) {
  if (!fingerprint) return null;
  return (
    <span aria-hidden="true" data-drm-fp="true" className="select-text">
      {fingerprint}
    </span>
  );
}

// Helper to render text with interactive fluorescent stabilo marks
function renderHighlightedText(
  text: string,
  highlights: BookHighlightDto[],
  onHighlightClick: (h: BookHighlightDto) => void,
  range?: { start: number; end: number },
) {
  const start = range?.start ?? 0;
  const end = range?.end ?? text.length;
  if (!highlights.length || !text) return text.slice(start, end);

  type Match = { start: number; end: number; highlight: BookHighlightDto };
  const matches: Match[] = [];

  for (const h of highlights) {
    const rawQuery = h.selectedText ? h.selectedText.trim() : "";
    if (rawQuery.length < 2) continue;

    let idx = text.indexOf(rawQuery);
    if (idx !== -1) {
      while (idx !== -1) {
        matches.push({
          start: idx,
          end: idx + rawQuery.length,
          highlight: h,
        });
        idx = text.indexOf(rawQuery, idx + 1);
      }
    } else {
      // Fallback: match with whitespace tolerance for line breaks or spacing variations
      try {
        const escaped = rawQuery
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
          .replace(/\s+/g, "\\s+");
        const regex = new RegExp(escaped, "g");
        let regMatch: RegExpExecArray | null;
        while ((regMatch = regex.exec(text)) !== null) {
          matches.push({
            start: regMatch.index,
            end: regMatch.index + regMatch[0].length,
            highlight: h,
          });
        }
      } catch {
        // Ignore regex compilation issues
      }
    }
  }

  if (!matches.length) return text.slice(start, end);

  // Sort matches by start position
  matches.sort((a, b) => a.start - b.start);

  // Filter overlapping matches
  const nonOverlapping: Match[] = [];
  let lastEnd = 0;
  for (const m of matches) {
    if (m.start >= lastEnd) {
      nonOverlapping.push(m);
      lastEnd = m.end;
    }
  }

  const elements: React.ReactNode[] = [];
  let cursor = start;

  nonOverlapping.forEach((m, i) => {
    const matchStart = Math.max(start, m.start);
    const matchEnd = Math.min(end, m.end);
    if (matchStart >= matchEnd) return;
    if (matchStart > cursor) elements.push(text.slice(cursor, matchStart));

    const h = m.highlight;
    const colorBg =
      h.color === "green"
        ? "bg-emerald-300 dark:bg-emerald-400/50 text-neutral-900 dark:text-emerald-100 font-medium px-1 py-0.5 rounded-[3px] shadow-[0_1px_3px_rgba(16,185,129,0.25)] ring-1 ring-emerald-400/30"
        : h.color === "coral"
          ? "bg-rose-300 dark:bg-rose-400/50 text-neutral-900 dark:text-rose-100 font-medium px-1 py-0.5 rounded-[3px] shadow-[0_1px_3px_rgba(244,63,94,0.25)] ring-1 ring-rose-400/30"
          : h.color === "blue"
            ? "bg-sky-300 dark:bg-sky-400/50 text-neutral-900 dark:text-sky-100 font-medium px-1 py-0.5 rounded-[3px] shadow-[0_1px_3px_rgba(14,165,233,0.25)] ring-1 ring-sky-400/30"
            : "bg-amber-300 dark:bg-amber-400/50 text-neutral-900 dark:text-amber-100 font-medium px-1 py-0.5 rounded-[3px] shadow-[0_1px_3px_rgba(245,158,11,0.25)] ring-1 ring-amber-400/30";

    elements.push(
      <mark
        key={`${h.id}-${i}`}
        id={`highlight-${h.id}`}
        onClick={(e) => {
          e.stopPropagation();
          onHighlightClick(h);
        }}
        className={`rounded-xs cursor-pointer transition-all hover:brightness-105 active:scale-98 ${colorBg}`}
        style={range ? { paddingInline: 0, fontWeight: "inherit" } : undefined}
        title="Stabilo AnzaBook: Klik untuk membuka di sidebar Highlights"
      >
        {text.slice(matchStart, matchEnd)}
      </mark>,
    );

    cursor = matchEnd;
  });

  if (cursor < end) elements.push(text.slice(cursor, end));

  return elements;
}

function ReaderPage() {
  const { slug } = Route.useParams();
  const { chapter } = Route.useSearch();
  return <ReaderBook key={`${slug}:${chapter ?? ""}`} />;
}

const paragraphsPerPage = 5;

function chapterSection(chapterNumber: number) {
  if (typeof document === "undefined") return null;
  return document.getElementById(`chapter-sec-${chapterNumber}`);
}

function ReaderBook() {
  const session = Route.useRouteContext().session;
  const user = session?.user ?? null;
  const isGuest = !user;
  const { slug } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const requestedChapter = search.chapter ?? 1;
  const [anchorChapter, setAnchorChapter] = useState(requestedChapter);
  const [extraChapters, setExtraChapters] = useState<BookReaderChapterDto[]>(
    [],
  );
  const [authGate, setAuthGate] = useState<{
    title: string;
    description: string;
  } | null>(null);
  const prefetchingChaptersRef = useRef<Set<number>>(new Set());
  const failedPrefetchChaptersRef = useRef<Set<number>>(new Set());
  useEffect(() => {
    failedPrefetchChaptersRef.current.clear();
  }, [slug]);
  const pendingChapterNavRef = useRef<{
    chapter: number;
    layout: ReadingLayout;
  } | null>(null);

  const isManuscript =
    slug.startsWith("manuscript-") || slug.startsWith("manu-");
  const manuscriptId = isManuscript
    ? slug.replace(/^manuscript-/, "").replace(/^manu-/, "")
    : "";

  const {
    data: manuscript,
    isLoading: isManuscriptLoading,
    refetch: refetchManuscript,
  } = useManuscript(isGuest ? "" : manuscriptId);

  const updateManuscriptMutation = useUpdateManuscript();
  const editPublisherManuscriptMutation = useEditPublisherManuscript();
  const submitDraftMutation = useSubmitManuscriptDraft();
  const reviewPublisherMutation = useReviewPublisherManuscript();
  const {
    data: myManagedPublishers = [],
    isLoading: isManagedPublishersLoading,
  } = useMyManagedPublishers(isManuscript && !isGuest);
  const { data: myProfile, isLoading: isMyProfileLoading } = useMySocialProfile(
    isManuscript && !isGuest,
  );

  const {
    data: bookPayload,
    isLoading: isBookLoading,
    isError: isBookError,
    error: bookError,
    refetch: refetchBook,
  } = useBookReader(isManuscript ? "" : slug, {
    mode: "full",
    chapter: anchorChapter,
    continuous: true,
    windowSize: 2,
  });
  const resolvedBookPayload = bookPayload;

  const manuscriptPayload:
    (BookReaderPayloadDto & { watermark: string }) | null = useMemo(() => {
    if (!manuscript) return null;
    const chaps: ManuscriptChapterDto[] =
      manuscript.chapters && manuscript.chapters.length > 0
        ? manuscript.chapters
        : [
            {
              id: "ch-1",
              manuscriptId: manuscript.id,
              chapterNumber: 1,
              titleId: "",
              contentId: "",
              contentEn: null,
              blueprintContent: "",
              estimatedMinutes: 5,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ];

    return {
      book: {
        id: manuscript.id,
        slug: `manuscript-${manuscript.id}`,
        title: manuscript.title || "",
        author:
          manuscript.authorPenName ||
          manuscript.authorName ||
          user?.name ||
          "Penulis",
        coverUrl: manuscript.coverUrl ?? null,
        coverColor: manuscript.coverColor || "#181614",
        synopsis: manuscript.synopsis || "",
        readingMinutes: 15,
        pageCount: (manuscript as { pageCount?: number }).pageCount || 10,
        totalChapters: chaps.length,
        accessTier: "free" as const,
        digitalPolicy:
          (manuscript.proposedDigitalPolicy as BookDistributionModel) ||
          "nakama_subscription",
        digitalPriceIdr: manuscript.proposedDigitalPriceIdr ?? null,
        authorUserId: manuscript.authorUserId,
        publisherId: manuscript.publisherId,
      } as unknown as BookSummaryDto,
      mode: "full" as const,
      currentChapter: {
        id: chaps[0].id || "1",
        chapterNumber: chaps[0].chapterNumber || 1,
        title: chaps[0].titleId || "",
        contentId: chaps[0].contentId || "",
        contentEn: chaps[0].contentEn || null,
        blueprintContent: chaps[0].blueprintContent || "",
        audioUrl: null,
        audioDurationSeconds: null,
      },
      chapters: chaps.map((c) => ({
        id: c.id || String(c.chapterNumber),
        chapterNumber: c.chapterNumber,
        title: c.titleId,
        contentId: c.contentId,
        contentEn: c.contentEn || null,
        blueprintContent: c.blueprintContent || "",
        audioUrl: null,
        audioDurationSeconds: null,
      })),
      allChapters: chaps.map((c) => ({
        id: c.id || String(c.chapterNumber),
        chapterNumber: c.chapterNumber,
        title: c.titleId,
        isSample: true,
      })),
      hasFullAccess: true,
      accessExpiresAt: null,
      watermark: "DRAF EDITORIAL ANZA",
    };
  }, [manuscript, user?.name]);

  const requestedPublisherSlug = search.publisherSlug?.trim() || "";
  const isPublisherStudioContext = Boolean(
    isManuscript && requestedPublisherSlug,
  );
  const payload = isManuscript ? manuscriptPayload : resolvedBookPayload;
  const isLoading = isManuscript
    ? isManuscriptLoading ||
      (isPublisherStudioContext && isManagedPublishersLoading)
    : isBookLoading && !resolvedBookPayload;
  const isError = isManuscript ? false : isBookError;
  const error = isManuscript ? null : bookError;
  const refetch = isManuscript ? refetchManuscript : refetchBook;

  const isAuthorOwner = Boolean(
    !isGuest && isManuscript && manuscript?.authorUserId === user?.id,
  );
  const managedTargetPublisher = isPublisherStudioContext
    ? myManagedPublishers.find((pub) => pub.slug === requestedPublisherSlug)
    : undefined;
  const isPublisherCurator = Boolean(
    !isGuest &&
    isPublisherStudioContext &&
    managedTargetPublisher &&
    canReviewManuscripts(managedTargetPublisher.role) &&
    (!manuscript?.publisherId ||
      manuscript.publisherId === managedTargetPublisher.id),
  );
  const activePublisherSlug =
    managedTargetPublisher?.slug || requestedPublisherSlug;
  const canAuthorWriteManuscript = Boolean(
    myProfile?.canAccessAuthorStudio ||
    myProfile?.authorStatus === "verified" ||
    myProfile?.isApprovedWriter,
  );
  const isAuthorEditorialMode = Boolean(
    isManuscript &&
    !isPublisherStudioContext &&
    isAuthorOwner &&
    canAuthorWriteManuscript,
  );
  const isAuthorOrPublisher = Boolean(
    isManuscript && (isPublisherCurator || isAuthorEditorialMode),
  );

  const [editMode, setEditMode] = useState<"preview" | "edit">(
    search.editorial ??
      (isManuscript && manuscript?.status === "draft" ? "edit" : "preview"),
  );
  const [previewLockState, setPreviewLockState] = useState<
    "unlocked" | "locked"
  >("unlocked");
  const [editorialTitle, setEditorialTitle] = useState("");
  const [editorialSynopsis, setEditorialSynopsis] = useState("");
  const [editorialCoverUrl, setEditorialCoverUrl] = useState<
    string | null | undefined
  >(undefined);
  const [editorialCoverColor, setEditorialCoverColor] =
    useState<string>("#181614");
  const [isConfigDialogOpen, setIsConfigDialogOpen] = useState(false);
  const [isPublishDialogOpen, setIsPublishDialogOpen] = useState(false);
  const [editorialNotes, setEditorialNotes] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [draftDirtyTick, setDraftDirtyTick] = useState(0);
  const [draftSaveState, setDraftSaveState] = useState<{
    status: "idle" | "saving" | "saved" | "error";
    savedAt?: number;
    errorMessage?: string;
  }>({ status: "idle" });
  const [showForceExitOption, setShowForceExitOption] = useState(false);

  const initializedManuscriptIdRef = useRef<string | null>(null);
  const hasUnsavedChangesRef = useRef(false);
  const isApplyingRemoteDocRef = useRef(false);
  const saveDraftPromiseRef = useRef<Promise<boolean> | null>(null);
  const draftSaveErrorRef = useRef<string | null>(null);
  const latestEditorialMetaRef = useRef({
    title: "",
    synopsis: "",
    coverUrl: undefined as string | null | undefined,
    coverColor: "#181614",
    notes: "",
  });

  const markDraftDirty = useCallback(() => {
    hasUnsavedChangesRef.current = true;
    setHasUnsavedChanges(true);
    setDraftDirtyTick((t) => t + 1);
    setShowForceExitOption(false);
    setDraftSaveState((prev) =>
      prev.status === "saving" ? prev : { status: "idle" },
    );
  }, []);

  const handleEditorialTitleChange = useCallback(
    (nextTitle: string) => {
      latestEditorialMetaRef.current.title = nextTitle;
      setEditorialTitle(nextTitle);
      markDraftDirty();
    },
    [markDraftDirty],
  );

  const handleEditorialSynopsisChange = useCallback(
    (nextSynopsis: string) => {
      latestEditorialMetaRef.current.synopsis = nextSynopsis;
      setEditorialSynopsis(nextSynopsis);
      markDraftDirty();
    },
    [markDraftDirty],
  );

  const handleEditorialCoverUrlChange = useCallback(
    (nextCoverUrl: string | null) => {
      latestEditorialMetaRef.current.coverUrl = nextCoverUrl;
      setEditorialCoverUrl(nextCoverUrl);
      markDraftDirty();
    },
    [markDraftDirty],
  );

  const handleEditorialCoverColorChange = useCallback(
    (nextCoverColor: string) => {
      latestEditorialMetaRef.current.coverColor = nextCoverColor;
      setEditorialCoverColor(nextCoverColor);
      markDraftDirty();
    },
    [markDraftDirty],
  );

  useEffect(() => {
    if (!isManuscript || !manuscript) return;
    if (initializedManuscriptIdRef.current === manuscript.id) return;
    initializedManuscriptIdRef.current = manuscript.id;
    latestEditorialMetaRef.current = {
      title: manuscript.title ?? "",
      synopsis: manuscript.synopsis ?? "",
      coverUrl: manuscript.coverUrl ?? null,
      coverColor: manuscript.coverColor || "#181614",
      notes: "",
    };
    hasUnsavedChangesRef.current = false;
    draftSaveErrorRef.current = null;
    queueMicrotask(() => {
      setEditorialTitle(manuscript.title ?? "");
      setEditorialSynopsis(manuscript.synopsis ?? "");
      setEditorialCoverUrl(manuscript.coverUrl ?? null);
      setEditorialCoverColor(manuscript.coverColor || "#181614");
      setHasUnsavedChanges(false);
      setShowForceExitOption(false);
      setDraftSaveState({ status: "idle" });
      if (!search.editorial && manuscript.status === "draft") {
        setEditMode("edit");
      }
    });
  }, [isManuscript, manuscript, search.editorial]);

  const bookId = payload?.book?.id || "";
  const scope = payload?.hasFullAccess ? "full" : "preview";

  const {
    data: savedProgress,
    isPending: progressPending,
    isFetching: progressFetching,
  } = useReadingProgress(bookId, scope, !isGuest);
  const previewCheckpoint = useReadingProgress(
    scope === "full" && !savedProgress && !isGuest ? bookId : "",
    "preview",
    !isGuest,
  );
  const saveProgressMutation = useSaveReadingProgress(bookId, scope);
  const { data: bookHighlights = [] } = useBookHighlights(bookId, !isGuest);
  const createHighlightMutation = useCreateHighlight(bookId);
  const deleteHighlightMutation = useDeleteHighlight(bookId);
  const { data: sessionsData } = useReadingSessions(undefined, !isGuest);

  const [createdSession, setCreatedSession] =
    useState<ReadingSessionDto | null>(null);
  const [isSessionComposerOpen, setIsSessionComposerOpen] = useState(false);

  // Local optimistic highlights to ensure immediate instant stabilo rendering
  const [optimisticHighlights, setOptimisticHighlights] = useState<
    BookHighlightDto[]
  >([]);

  // Combined merged highlights (optimistic + fetched from server)
  const allHighlights = [
    ...optimisticHighlights.filter(
      (oh) =>
        !bookHighlights.some(
          (bh) => bh.id === oh.id || bh.selectedText === oh.selectedText,
        ),
    ),
    ...bookHighlights,
  ];

  const initialEditorContent = useMemo(() => {
    return buildUnifiedDocFromChapters(payload?.chapters || []);
  }, [payload?.chapters]);

  // Live Chapter State derived from Tiptap JSON AST (Industry Standard)
  const [liveChapters, setLiveChapters] = useState<ExtractedChapter[]>(() => {
    return extractChaptersFromJson(initialEditorContent);
  });
  const [currentEditorPage, setCurrentEditorPage] = useState(1);

  const syncLiveChaptersFromEditor = useCallback((ed: Editor | null) => {
    if (!ed) return;
    const json = ed.getJSON();
    const chaps = extractChaptersFromJson(json);
    setLiveChapters(chaps);
    const pageCtx = computeProseMirrorPageContext(
      ed.state.doc,
      ed.state.selection.from,
    );
    setCurrentEditorPage(pageCtx.pageNumber);
  }, []);

  const editor = useEditor({
    extensions: createEditorialExtensions(),
    content: initialEditorContent,
    editable: editMode === "edit",
    editorProps: {
      transformPastedHTML: cleanPastedEditorialHtml,
    },
    onUpdate({ editor: currentEditor, transaction }) {
      if (isAuthorOrPublisher) {
        syncLiveChaptersFromEditor(currentEditor);
        if (transaction?.docChanged && !isApplyingRemoteDocRef.current) {
          markDraftDirty();
        }
      }
    },
    onSelectionUpdate({ editor: currentEditor }) {
      if (isAuthorOrPublisher) {
        const pageCtx = computeProseMirrorPageContext(
          currentEditor.state.doc,
          currentEditor.state.selection.from,
        );
        setCurrentEditorPage(pageCtx.pageNumber);
      }
    },
  });

  const manuscriptHydratedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isManuscript || !manuscript || !editor || !isAuthorOrPublisher) return;
    if (manuscriptHydratedRef.current === manuscript.id) return;
    manuscriptHydratedRef.current = manuscript.id;
    const doc = buildUnifiedDocFromChapters(manuscriptPayload?.chapters || []);
    queueMicrotask(() => {
      isApplyingRemoteDocRef.current = true;
      try {
        editor.commands.setContent(doc);
        syncLiveChaptersFromEditor(editor);
        hasUnsavedChangesRef.current = false;
        setHasUnsavedChanges(false);
      } finally {
        isApplyingRemoteDocRef.current = false;
      }
    });
  }, [
    editor,
    isAuthorOrPublisher,
    isManuscript,
    manuscript,
    manuscriptPayload?.chapters,
    syncLiveChaptersFromEditor,
  ]);

  useEffect(() => {
    if (editor && isAuthorOrPublisher) {
      queueMicrotask(() => {
        syncLiveChaptersFromEditor(editor);
      });
    }
  }, [editor, isAuthorOrPublisher, syncLiveChaptersFromEditor]);

  const effectiveManuscriptPolicy = (manuscript?.proposedDigitalPolicy ||
    payload?.book?.digitalPolicy ||
    "nakama_subscription") as BookDistributionModel;
  const showPreviewLockToggle = Boolean(
    isAuthorOrPublisher &&
    editMode === "preview" &&
    (effectiveManuscriptPolicy === "nakama_subscription" ||
      effectiveManuscriptPolicy === "single_purchase"),
  );
  const isLockedEditorialPreview = Boolean(
    showPreviewLockToggle && previewLockState === "locked",
  );
  const previewLockNote =
    isAuthorOrPublisher &&
    editMode === "preview" &&
    effectiveManuscriptPolicy === "free_open"
      ? "Semua chapter terbuka — Model Gratis"
      : null;

  const liveDocForPreview = useMemo(() => {
    if (editor) return editor.getJSON();
    return initialEditorContent;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, initialEditorContent, liveChapters, previewLockState, editMode]);

  const lockedPreviewSlice = useMemo(
    () => sliceDocForLockedPreview(liveDocForPreview),
    [liveDocForPreview],
  );

  // Derived effective chapters: prioritizes live editor chapters for authors/publishers
  const displayChapters = useMemo(() => {
    if (isAuthorOrPublisher && liveChapters.length > 0) {
      return liveChapters.map((c) => ({
        id: `live-toc-${c.chapterNumber}`,
        chapterNumber: c.chapterNumber,
        title: c.title,
        isSample: isLockedEditorialPreview
          ? lockedPreviewSlice.unlockedChapterNumbers.has(c.chapterNumber)
          : true,
      }));
    }
    return payload?.allChapters || [];
  }, [
    isAuthorOrPublisher,
    isLockedEditorialPreview,
    liveChapters,
    lockedPreviewSlice.unlockedChapterNumbers,
    payload?.allChapters,
  ]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setEditable(editMode === "edit", false);
    try {
      const view = editor.view;
      if (view) {
        const tr = editor.state.tr
          .setMeta("anzabookEditableSync", true)
          .setMeta("addToHistory", false);
        view.dispatch(tr);
      }
    } catch {
      // Ignore if editor view has not mounted yet
    }
  }, [editor, editMode]);

  const isCatalogRevision = Boolean(
    isManuscript && manuscript?.isCatalogRevision,
  );
  const isPublisherReview = Boolean(
    isPublisherStudioContext &&
    isPublisherCurator &&
    isManuscript &&
    manuscript &&
    (manuscript.status === "pending_review" ||
      manuscript.status === "in_editing" ||
      manuscript.status === "revision_requested"),
  );
  const canPublishInStudio = Boolean(
    isPublisherStudioContext &&
    isPublisherCurator &&
    isManuscript &&
    manuscript &&
    (manuscript.status === "pending_review" ||
      manuscript.status === "in_editing"),
  );
  const canSubmitAsAuthor = Boolean(
    isAuthorEditorialMode &&
    isManuscript &&
    manuscript &&
    (manuscript.status === "draft" ||
      manuscript.status === "revision_requested"),
  );

  const performSingleDraftSave = useCallback(async (): Promise<boolean> => {
    if (!isManuscript || !manuscriptId || !editor) return true;
    if (manuscriptHydratedRef.current !== manuscriptId) {
      const msg = "Naskah masih dimuat. Tunggu sebentar lalu coba simpan lagi.";
      draftSaveErrorRef.current = msg;
      setDraftSaveState({ status: "error", errorMessage: msg });
      return false;
    }

    hasUnsavedChangesRef.current = false;
    setIsSavingDraft(true);
    setDraftSaveState({ status: "saving" });
    draftSaveErrorRef.current = null;

    try {
      const fullDocJson = editor.getJSON();
      const extracted = extractChaptersFromJson(fullDocJson);
      const chapterPayload = extracted.map((chap) => ({
        chapterNumber: chap.chapterNumber,
        titleId: chap.title,
        contentId: JSON.stringify(chap.doc),
        blueprintContent: null,
        estimatedMinutes: Math.max(
          1,
          Math.ceil(
            chap.plainTextParagraphs.join(" ").split(/\s+/).filter(Boolean)
              .length / 200,
          ),
        ),
      }));
      const meta = latestEditorialMetaRef.current;
      const baseFields = {
        title: meta.title.trim(),
        synopsis: meta.synopsis.trim(),
        coverUrl: meta.coverUrl === undefined ? undefined : meta.coverUrl,
        coverColor: meta.coverColor || undefined,
        chapters: chapterPayload,
      };

      if (isPublisherStudioContext) {
        if (!isPublisherCurator || !activePublisherSlug) {
          throw new Error(
            "Anda tidak memiliki izin editor pada studio penerbit ini.",
          );
        }
        await editPublisherManuscriptMutation.mutateAsync({
          slug: activePublisherSlug,
          idOrSlug: manuscriptId,
          input: {
            ...baseFields,
            editorialNotes: meta.notes.trim() || undefined,
          },
        });
      } else if (isAuthorEditorialMode) {
        await updateManuscriptMutation.mutateAsync({
          idOrSlug: manuscriptId,
          input: baseFields,
        });
      } else {
        throw new Error("Akses sunting naskah tidak tersedia untuk akun ini.");
      }

      if (!hasUnsavedChangesRef.current) {
        setHasUnsavedChanges(false);
        setShowForceExitOption(false);
        setDraftSaveState({ status: "saved", savedAt: Date.now() });
      }
      return true;
    } catch (err) {
      let message = "Gagal menyimpan naskah. Periksa koneksi lalu coba lagi.";
      if (err instanceof ApiError) {
        if (err.status === 413 || err.code === "PAYLOAD_TOO_LARGE") {
          message =
            "Ukuran naskah melebihi batas kirim server (maksimal 4 MB). Kurangi gambar tertanam lalu coba simpan ulang.";
        } else if (err.details?.[0]?.message) {
          message = err.details[0].field
            ? `${err.details[0].field}: ${err.details[0].message}`
            : err.details[0].message;
        } else {
          message = err.message;
        }
      } else if (err instanceof Error && err.message) {
        message = err.message;
      }
      hasUnsavedChangesRef.current = true;
      setHasUnsavedChanges(true);
      draftSaveErrorRef.current = message;
      setDraftSaveState({ status: "error", errorMessage: message });
      return false;
    } finally {
      setIsSavingDraft(false);
    }
  }, [
    activePublisherSlug,
    editPublisherManuscriptMutation,
    editor,
    isAuthorEditorialMode,
    isManuscript,
    isPublisherCurator,
    isPublisherStudioContext,
    manuscriptId,
    updateManuscriptMutation,
  ]);

  const handleSaveDraft = useCallback(async (): Promise<boolean> => {
    if (!isManuscript || !manuscriptId || !editor) return true;
    if (saveDraftPromiseRef.current) {
      const inFlightOk = await saveDraftPromiseRef.current;
      if (!inFlightOk) return false;
      if (!hasUnsavedChangesRef.current) return true;
    }

    let finalResult = true;
    const run = (async () => {
      let attempts = 0;
      do {
        finalResult = await performSingleDraftSave();
        attempts += 1;
      } while (finalResult && hasUnsavedChangesRef.current && attempts < 3);
      return finalResult;
    })();

    saveDraftPromiseRef.current = run;
    try {
      return await run;
    } finally {
      saveDraftPromiseRef.current = null;
    }
  }, [editor, isManuscript, manuscriptId, performSingleDraftSave]);

  const handleOpenPublishDialog = useCallback(async () => {
    setReviewError(null);
    if (isAuthorOrPublisher && editor) {
      const saved = await handleSaveDraft();
      if (!saved) return;
    }
    setIsPublishDialogOpen(true);
  }, [editor, handleSaveDraft, isAuthorOrPublisher]);

  useEffect(() => {
    if (!isManuscript || !isAuthorOrPublisher || editMode !== "edit") return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void handleSaveDraft();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [editMode, handleSaveDraft, isAuthorOrPublisher, isManuscript]);

  useEffect(() => {
    if (
      !isManuscript ||
      !isAuthorOrPublisher ||
      editMode !== "edit" ||
      !hasUnsavedChanges ||
      isSavingDraft ||
      isPublishDialogOpen ||
      isConfigDialogOpen ||
      draftSaveState.status === "error"
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      void handleSaveDraft();
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [
    draftDirtyTick,
    draftSaveState.status,
    editMode,
    handleSaveDraft,
    hasUnsavedChanges,
    isAuthorOrPublisher,
    isConfigDialogOpen,
    isManuscript,
    isPublishDialogOpen,
    isSavingDraft,
  ]);

  useEffect(() => {
    if (!isManuscript || !isAuthorOrPublisher || !hasUnsavedChanges) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges, isAuthorOrPublisher, isManuscript]);

  // Reader Settings State (falls back to saved device preferences from Pengaturan)
  const [theme, setTheme] = useState<ReaderTheme>("manila");
  const [fontFamily, setFontFamily] = useState<ReaderFont>("serif");
  const [fontSize, setFontSize] = useState<number>(16);
  // Default language: Bahasa Indonesia (not split)
  const [languageView, setLanguageView] = useState<LanguageView>("id");
  const [readingLayout, setReadingLayout] = useState<ReadingLayout>("scroll");

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const savedTheme = window.localStorage.getItem(
          "anzabook_reader_default_theme",
        );
        if (
          savedTheme === "manila" ||
          savedTheme === "sepia" ||
          savedTheme === "night"
        ) {
          setTheme(savedTheme);
        }
        const savedLayout = window.localStorage.getItem(
          "anzabook_reader_default_layout",
        );
        if (savedLayout === "scroll" || savedLayout === "slide") {
          setReadingLayout(savedLayout);
        }
      } catch {
        // Ignore storage errors in restricted environments.
      }
    });
    return () => {
      active = false;
    };
  }, []);
  const [isAudioOpen, setIsAudioOpen] = useState(false);
  const [drmToggleState, setDrmToggleState] = useState<boolean>(
    IS_DRM_TOGGLE_ENABLED ? (search.drm ?? true) : true,
  );
  const drmPolicy = resolveReaderDrmPolicy({
    toggleAvailable: IS_DRM_TOGGLE_ENABLED,
    requestedDrm: search.drm,
    toggleState: drmToggleState,
    isAuthorEditing: isAuthorOrPublisher && editMode === "edit",
  });
  const { mutate: recordDrmEvent } = useRecordDrmEvent();
  const { data: readerDrmStatus, refetch: refetchDrmStatus } =
    useReaderDrmStatus(!isGuest);
  const submitAppealMutation = useSubmitReaderDrmAppeal();
  const [appealMessageInput, setAppealMessageInput] = useState("");
  const [appealFeedback, setAppealFeedback] = useState<string | null>(null);
  const [suspendedNow, setSuspendedNow] = useState(false);
  const lastDrmLogRef = useRef<Map<string, number>>(new Map());
  const [isHighlightsOpen, setIsHighlightsOpen] = useState(false);
  const [focusedHighlightId, setFocusedHighlightId] = useState<string | null>(
    null,
  );
  const [isRatingOpen, setIsRatingOpen] = useState(false);
  const [share, setShare] = useState<{
    url: string;
    trigger: HTMLButtonElement;
  } | null>(null);

  const [slidePosition, setSlidePosition] = useState<SlidePosition>({
    chapter: requestedChapter,
    paragraph: -1,
    offset: 0,
  });
  const [scrollPosition, setScrollPosition] = useState({
    chapter: requestedChapter,
    percent: 0,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [expiredAccess, setExpiredAccess] = useState<string | null>(null);

  // Marginalia & Exit Prompt State
  const [activeParagraphIndex, setActiveParagraphIndex] = useState<number>(0);
  const [marginaliaParagraph, setMarginaliaParagraph] = useState<number | null>(
    null,
  );
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [isToolbarMenuOpen, setIsToolbarMenuOpen] = useState(false);
  const [isMobileChromeHidden, setIsMobileChromeHidden] = useState(false);
  const lastChromeScrollYRef = useRef(0);
  const [hasRestoredSessionAnchor, setHasRestoredSessionAnchor] =
    useState(false);

  // Quote Composer Dialog State
  const [storyDialogData, setStoryDialogData] = useState<{
    isOpen: boolean;
    highlight: BookHighlightDto | null;
  }>({
    isOpen: false,
    highlight: null,
  });

  const readerCanvasRef = useRef<HTMLDivElement>(null);
  const paywallRef = useRef<HTMLElement>(null);
  const chapterCacheRef = useRef<Map<number, ChapterTextSource>>(new Map());
  const sessionStartAnchorRef = useRef<ReadingAnchor | null>(null);
  const sessionHighlightsCountRef = useRef<number>(0);
  const sessionIdRef = useRef<string | null>(null);
  const savingRef = useRef(false);
  const pendingCheckpoint = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const createSessionMutation = useCreateReadingSession();
  const hasRestoredRef = useRef(false);
  const [hasRestoredState, setHasRestoredState] = useState(false);
  const isRestoringScrollRef = useRef(false);
  const pendingLayoutRestoreRef = useRef<SaveReadingProgressInput | null>(null);
  const { mutate: saveProgress, mutateAsync: saveProgressAsync } =
    saveProgressMutation;

  const isLocked =
    error instanceof ApiError && error.code === "FORBIDDEN_DIGITAL_ACCESS";
  const isDrmSuspendedError =
    error instanceof ApiError && error.code === "READER_SUSPENDED";
  const isReaderSuspended =
    !isAuthorOrPublisher &&
    !isManuscript &&
    (suspendedNow ||
      isDrmSuspendedError ||
      (readerDrmStatus?.status !== undefined &&
        readerDrmStatus.status !== "active"));
  const isExpired =
    expiredAccess !== null && expiredAccess === payload?.accessExpiresAt;
  const isMissing = error instanceof ApiError && error.status === 404;

  const isTimerPaused =
    !hasRestoredSessionAnchor ||
    isSaving ||
    isSessionComposerOpen ||
    isRatingOpen ||
    Boolean(share) ||
    storyDialogData.isOpen ||
    isConfigDialogOpen ||
    isPublishDialogOpen ||
    isExpired ||
    isLocked ||
    isReaderSuspended;

  const {
    getActiveSeconds,
    recordActivity: recordReadingActivity,
    reset: resetActiveTimer,
  } = useActiveReadingTimer({
    isPaused: isTimerPaused,
    isAudioPlaying,
  });

  useEffect(() => {
    return () => clearTimeout(pendingCheckpoint.current);
  }, []);

  const loadedChapters = useMemo(() => {
    const base = payload?.chapters?.length
      ? payload.chapters
      : payload?.currentChapter
        ? [payload.currentChapter]
        : [];
    if (extraChapters.length === 0) return base;
    const byChapter = new Map<number, BookReaderChapterDto>();
    for (const item of base) {
      byChapter.set(item.chapterNumber, item);
    }
    for (const item of extraChapters) {
      if (!byChapter.has(item.chapterNumber)) {
        byChapter.set(item.chapterNumber, item);
      }
    }
    return Array.from(byChapter.values()).sort(
      (a, b) => a.chapterNumber - b.chapterNumber,
    );
  }, [extraChapters, payload]);

  const accessibleChapters = useMemo(() => {
    if (isAuthorOrPublisher && liveChapters.length > 0) {
      const sourceChapters = isLockedEditorialPreview
        ? extractChaptersFromJson(lockedPreviewSlice.slicedDoc)
        : liveChapters;
      return sourceChapters.map((c) => ({
        id: `live-chap-${c.chapterNumber}`,
        chapterNumber: c.chapterNumber,
        title: c.title,
        contentId: JSON.stringify(c.doc),
        contentEn: null,
        blueprintContent: JSON.stringify(c.doc),
        audioUrl: null,
        audioDurationSeconds: null,
      }));
    }
    return loadedChapters;
  }, [
    isAuthorOrPublisher,
    isLockedEditorialPreview,
    liveChapters,
    loadedChapters,
    lockedPreviewSlice.slicedDoc,
  ]);

  useEffect(() => {
    for (const ch of accessibleChapters) {
      chapterCacheRef.current.set(ch.chapterNumber, {
        chapterNumber: ch.chapterNumber,
        contentId: ch.contentId,
        contentEn: ch.contentEn,
      });
    }
  }, [accessibleChapters]);

  const allChapterNumbers = useMemo(
    () => displayChapters.map((c) => c.chapterNumber),
    [displayChapters],
  );

  const prefetchChapter = useCallback(
    async (targetChapter: number, forceRetry = false) => {
      if (isManuscript || isAuthorOrPublisher || !payload?.hasFullAccess) {
        return;
      }
      const existsInBook = payload.allChapters.some(
        (c) => c.chapterNumber === targetChapter,
      );
      if (!existsInBook) return;
      if (!forceRetry && failedPrefetchChaptersRef.current.has(targetChapter)) {
        return;
      }
      if (
        loadedChapters.some((c) => c.chapterNumber === targetChapter) ||
        prefetchingChaptersRef.current.has(targetChapter)
      ) {
        return;
      }

      if (forceRetry) {
        failedPrefetchChaptersRef.current.delete(targetChapter);
      }
      prefetchingChaptersRef.current.add(targetChapter);
      try {
        const nextPayload = await getBookReader(slug, {
          mode: "full",
          chapter: targetChapter,
          continuous: false,
        });
        const nextChapterObj =
          nextPayload.chapters?.find(
            (c) => c.chapterNumber === targetChapter,
          ) ??
          (nextPayload.currentChapter?.chapterNumber === targetChapter
            ? nextPayload.currentChapter
            : null);
        if (nextChapterObj) {
          failedPrefetchChaptersRef.current.delete(targetChapter);
          setExtraChapters((prev) =>
            prev.some((c) => c.chapterNumber === nextChapterObj.chapterNumber)
              ? prev
              : [...prev, nextChapterObj],
          );
        } else {
          failedPrefetchChaptersRef.current.add(targetChapter);
        }
      } catch {
        // Latch failed chapter so scrolling never spams repeated GET /read requests until manual retry.
        failedPrefetchChaptersRef.current.add(targetChapter);
      } finally {
        prefetchingChaptersRef.current.delete(targetChapter);
      }
    },
    [isAuthorOrPublisher, isManuscript, loadedChapters, payload, slug],
  );

  const selectedChapter =
    readingLayout === "scroll" ? scrollPosition.chapter : slidePosition.chapter;
  const chapter =
    accessibleChapters.find(
      (item: BookReaderChapterDto) => item.chapterNumber === selectedChapter,
    ) ??
    accessibleChapters[0] ??
    payload?.currentChapter;
  const activeChapterNum = chapter?.chapterNumber ?? requestedChapter;

  const handleDrmSecurityTrigger = useCallback(
    (event: DrmShieldTriggerEvent) => {
      if (!drmPolicy.isEnabled || !payload?.watermark || isGuest) return;
      const now = Date.now();
      // Group PrintScreen keydown+keyup as one physical trigger while allowing distinct actions.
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
          bookSlug: slug,
          chapterNumber: activeChapterNum,
          eventType: event.eventType,
          triggerDetail: event.triggerDetail,
          watermarkCode: payload.watermark,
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
      activeChapterNum,
      drmPolicy.isEnabled,
      isGuest,
      payload,
      recordDrmEvent,
      refetchDrmStatus,
      slug,
    ],
  );
  const fontClass =
    fontFamily === "serif"
      ? "font-serif"
      : fontFamily === "sans"
        ? "font-sans"
        : "[font-family:var(--font-reader-accessible)] tracking-wide";
  const { spreads, setProbe } = useSlidePagination(
    accessibleChapters,
    readingLayout === "slide",
    languageView === "en",
    fontClass,
    fontSize,
  );
  const slideIndex = findSlide(spreads, slidePosition);
  const activeSpread =
    readingLayout === "slide" ? spreads[slideIndex] : undefined;

  const chapterParagraphs = splitParagraphs(chapter?.contentId);
  const chapterParagraphCount = chapterParagraphs.length;
  const progress =
    savedProgress ?? (scope === "full" ? previewCheckpoint.data : null);
  const waitingForCheckpoint =
    !isGuest &&
    !isManuscript &&
    !hasRestoredState &&
    search.chapter === undefined &&
    (progressPending ||
      (!savedProgress && progressFetching) ||
      (scope === "full" &&
        !savedProgress &&
        (previewCheckpoint.isPending ||
          (!previewCheckpoint.data && previewCheckpoint.isFetching))));
  const checkpointTargetOutOfWindow =
    !isGuest &&
    search.chapter === undefined &&
    !isAuthorOrPublisher &&
    !isManuscript &&
    !waitingForCheckpoint &&
    Boolean(payload?.hasFullAccess) &&
    Boolean(progress?.lastChapterNumber) &&
    !loadedChapters.some(
      (item: BookReaderChapterDto) =>
        item.chapterNumber === progress?.lastChapterNumber,
    ) &&
    Boolean(
      payload?.allChapters.some(
        (item: BookChapterSummaryDto) =>
          item.chapterNumber === progress?.lastChapterNumber,
      ),
    );

  useEffect(() => {
    if (!payload || hasRestoredRef.current) return;
    if (waitingForCheckpoint) return;
    const checkpoint = search.chapter === undefined ? progress : null;
    if (checkpointTargetOutOfWindow && checkpoint?.lastChapterNumber) {
      const targetChapter = checkpoint.lastChapterNumber;
      if (targetChapter !== anchorChapter) {
        const frame = requestAnimationFrame(() => {
          setExtraChapters([]);
          setAnchorChapter(targetChapter);
        });
        return () => cancelAnimationFrame(frame);
      }
      return;
    }
    const savedChapter = loadedChapters.find(
      (item: BookReaderChapterDto) =>
        item.chapterNumber === checkpoint?.lastChapterNumber,
    );
    const frame = requestAnimationFrame(() => {
      hasRestoredRef.current = true;
      setHasRestoredState(true);
      const finalizeSessionRestore = (anchor: ReadingAnchor) => {
        sessionStartAnchorRef.current = anchor;
        sessionHighlightsCountRef.current = 0;
        setHasRestoredSessionAnchor(true);
        requestAnimationFrame(() => resetActiveTimer());
      };

      if (savedChapter && checkpoint?.layout === "scroll") {
        setReadingLayout("scroll");
      }

      if (savedChapter && checkpoint?.layout === "slide") {
        setReadingLayout("slide");
        const legacyPage = getChapterAndPageFromGlobal(
          checkpoint.lastPageNumber ?? 1,
          computeBookPagination(
            accessibleChapters,
            languageView,
            paragraphsPerPage,
          ),
        );
        const content =
          languageView === "en" && savedChapter.contentEn
            ? savedChapter.contentEn
            : savedChapter.contentId;
        const legacyTextIndex =
          legacyPage.chapterNumber === savedChapter.chapterNumber
            ? splitChapterIntoPages(content)
                .slice(0, legacyPage.localPageIndex)
                .reduce((count, page) => count + page.paragraphs.length, 0)
            : 0;
        const readableParagraphs = splitParagraphs(content).flatMap(
          (raw, index) => (slideParagraphText(raw) ? [index] : []),
        );
        const savedIndex =
          checkpoint.lastParagraphIndex ??
          readableParagraphs[legacyTextIndex] ??
          -1;
        const restoredParagraph =
          readableParagraphs.find((index) => index >= savedIndex) ?? savedIndex;
        setSlidePosition({
          chapter: savedChapter.chapterNumber,
          paragraph: restoredParagraph,
          offset: 0,
        });
        setScrollPosition({
          chapter: savedChapter.chapterNumber,
          percent: checkpoint?.lastScrollPercent ?? 0,
        });
        finalizeSessionRestore({
          chapterNumber: savedChapter.chapterNumber,
          paragraphIndex: Math.max(0, restoredParagraph),
          scrollPercent: checkpoint?.lastScrollPercent ?? 0,
        });
        return;
      }
      if (
        !savedChapter &&
        requestedChapter === loadedChapters[0]?.chapterNumber
      ) {
        finalizeSessionRestore({
          chapterNumber: requestedChapter,
          paragraphIndex: 0,
          scrollPercent: 0,
        });
        return;
      }

      const target = savedChapter?.chapterNumber ?? requestedChapter;
      const section = chapterSection(target);
      if (!section) {
        finalizeSessionRestore({
          chapterNumber: target,
          paragraphIndex: checkpoint?.lastParagraphIndex ?? 0,
          scrollPercent: checkpoint?.lastScrollPercent ?? 0,
        });
        return;
      }
      const userAlreadyScrolledPastStart =
        target === loadedChapters[0]?.chapterNumber &&
        (checkpoint?.lastScrollPercent ?? 0) === 0 &&
        window.scrollY >= 80;
      if (!userAlreadyScrolledPastStart) {
        setScrollPosition({
          chapter: target,
          percent: checkpoint?.lastScrollPercent ?? 0,
        });
      }
      finalizeSessionRestore({
        chapterNumber: target,
        paragraphIndex: checkpoint?.lastParagraphIndex ?? 0,
        scrollPercent: checkpoint?.lastScrollPercent ?? 0,
      });
      if (
        payload.hasFullAccess &&
        checkpoint === savedProgress &&
        savedChapter &&
        savedChapter.chapterNumber ===
          payload.allChapters.at(-1)?.chapterNumber &&
        checkpoint?.layout === "scroll" &&
        checkpoint.lastScrollPercent === 100
      ) {
        window.scrollTo({ top: document.documentElement.scrollHeight });
        return;
      }
      const savedPercent = checkpoint?.lastScrollPercent ?? 0;
      const isFinalTarget =
        !payload.hasFullAccess ||
        target === payload.allChapters.at(-1)?.chapterNumber;

      if (savedPercent > 0) {
        const scrollRoot = document.scrollingElement;
        const maxScroll = scrollRoot
          ? Math.max(0, scrollRoot.scrollHeight - scrollRoot.clientHeight)
          : 0;
        const sectionDocTop =
          section.getBoundingClientRect().top + window.scrollY;
        const viewportMarker = window.innerHeight * 0.36;

        let targetTop: number;
        if (isFinalTarget) {
          const scrollMargin =
            parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
          const chapterStart = Math.max(0, sectionDocTop - scrollMargin);
          const range = Math.max(1, maxScroll - chapterStart);
          targetTop =
            savedPercent >= 100
              ? maxScroll
              : Math.min(
                  maxScroll,
                  chapterStart + (range * (savedPercent + 0.2)) / 100,
                );
        } else {
          const range = Math.max(1, section.offsetHeight - viewportMarker);
          targetTop = Math.min(
            maxScroll,
            sectionDocTop + (range * savedPercent) / 100,
          );
        }
        const resolvedTop = Math.max(0, targetTop);
        isRestoringScrollRef.current = true;
        window.scrollTo({
          top: resolvedTop,
          behavior: "instant" as ScrollBehavior,
        });
        requestAnimationFrame(() => {
          if (resolvedTop > 20 && window.scrollY < 4) {
            window.scrollTo({
              top: resolvedTop,
              behavior: "instant" as ScrollBehavior,
            });
          }
          window.setTimeout(() => {
            isRestoringScrollRef.current = false;
          }, 200);
        });
      } else if (
        target !== loadedChapters[0]?.chapterNumber ||
        window.scrollY < 80
      ) {
        section.scrollIntoView({ block: "start" });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [
    accessibleChapters,
    anchorChapter,
    checkpointTargetOutOfWindow,
    languageView,
    loadedChapters,
    payload,
    progress,
    requestedChapter,
    resetActiveTimer,
    savedProgress,
    search.chapter,
    waitingForCheckpoint,
  ]);

  useEffect(() => {
    if (
      readingLayout !== "slide" ||
      !hasRestoredSessionAnchor ||
      !activeSpread ||
      !sessionStartAnchorRef.current ||
      sessionStartAnchorRef.current.slideIndex !== undefined
    ) {
      return;
    }
    if (
      activeSpread.chapter.chapterNumber ===
      sessionStartAnchorRef.current.chapterNumber
    ) {
      sessionStartAnchorRef.current.slideIndex = slideIndex;
      sessionStartAnchorRef.current.scrollPercent = Math.min(
        99,
        Math.round(
          (activeSpread.chapterPage / activeSpread.chapterPages) * 100,
        ),
      );
    }
  }, [activeSpread, hasRestoredSessionAnchor, readingLayout, slideIndex]);

  useEffect(() => {
    const deadline = payload?.accessExpiresAt;
    if (!deadline) return;
    const expiresAt = Date.parse(deadline);
    let timer: ReturnType<typeof setTimeout>;
    function checkAccess() {
      clearTimeout(timer);
      const remaining = expiresAt - Date.now();
      if (remaining > 0) {
        timer = setTimeout(checkAccess, Math.min(remaining, 2_147_483_647));
        return;
      }
      setExpiredAccess(deadline ?? null);
      clearTimeout(pendingCheckpoint.current);
      queryClient.removeQueries({
        queryKey: booksKeys.readers(),
        type: "inactive",
      });
      void refetch();
    }
    checkAccess();
    window.addEventListener("focus", checkAccess);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", checkAccess);
    };
  }, [payload?.accessExpiresAt, queryClient, refetch]);

  const captureSlidePosition = useCallback(
    (spread: SlideSpread | undefined): SaveReadingProgressInput | null => {
      if (!spread || !hasRestoredRef.current) return null;
      const { chapter, position, chapterPage, chapterPages } = spread;
      const paragraphCount = splitParagraphs(chapter.contentId).length;
      const paragraph = Math.min(
        Math.max(0, position.paragraph),
        Math.max(0, paragraphCount - 1),
      );
      return {
        lastChapterId: chapter.id,
        lastChapterNumber: chapter.chapterNumber,
        lastPageNumber: Math.floor(paragraph / paragraphsPerPage) + 1,
        lastScrollPercent: Math.min(
          99,
          Math.round((chapterPage / chapterPages) * 100),
        ),
        lastParagraphIndex: paragraphCount ? paragraph : undefined,
        layout: "slide",
        capturedAt: Date.now(),
      };
    },
    [],
  );

  const capturePosition = useCallback((): SaveReadingProgressInput | null => {
    if (readingLayout === "slide") return captureSlidePosition(activeSpread);
    if (!chapter || !hasRestoredRef.current) return null;
    let positionChapter = chapter;
    let paragraphCount = chapterParagraphCount;
    let percent = 0;
    let paragraph = 0;
    const sections = readerCanvasRef.current?.querySelectorAll<HTMLElement>(
      "section[data-chapter-number]",
    );
    if (!sections?.length) return null;
    const finalSection = sections[sections.length - 1];
    const finalSectionChapterNum = Number(finalSection.dataset.chapterNumber);
    const bookFinalChapterNum = payload?.allChapters.at(-1)?.chapterNumber;
    const isRenderedFinalChapter =
      bookFinalChapterNum !== undefined &&
      finalSectionChapterNum === bookFinalChapterNum;
    const viewportMarker = window.innerHeight * 0.36;
    const scrollRoot = document.scrollingElement;
    const scrollTop = scrollRoot?.scrollTop ?? 0;
    const maxScroll = scrollRoot
      ? scrollRoot.scrollHeight - scrollRoot.clientHeight
      : 0;
    const atRenderedEnd =
      (payload?.hasFullAccess ? isRenderedFinalChapter : true) &&
      maxScroll > 0 &&
      scrollTop > 0 &&
      maxScroll - scrollTop <= 2;
    let body = sections[0];
    for (const section of sections) {
      if (section.getBoundingClientRect().top > viewportMarker) break;
      body = section;
    }
    if (atRenderedEnd) body = finalSection;
    const visibleChapter = loadedChapters.find(
      (item: BookReaderChapterDto) =>
        item.chapterNumber === Number(body.dataset.chapterNumber),
    );
    if (visibleChapter) {
      positionChapter = visibleChapter;
      if (visibleChapter !== chapter)
        paragraphCount = splitParagraphs(visibleChapter.contentId).length;
    }
    const rect = body.getBoundingClientRect();
    if (atRenderedEnd) {
      percent = 100;
    } else if (
      body === finalSection &&
      (isRenderedFinalChapter || !payload?.hasFullAccess)
    ) {
      // A short final chapter or truncated preview ends before reaching the top of viewport.
      const chapterStart = Math.max(
        0,
        scrollTop +
          rect.top -
          parseFloat(getComputedStyle(body).scrollMarginTop),
      );
      const range = Math.max(1, maxScroll - chapterStart);
      percent = Math.min(
        99,
        Math.max(0, Math.floor(((scrollTop - chapterStart) / range) * 100)),
      );
    } else {
      const range = Math.max(1, rect.height - viewportMarker);
      percent = Math.min(
        100,
        Math.max(0, Math.round((-rect.top / range) * 100)),
      );
    }
    paragraph = 0;
    for (const marker of body.querySelectorAll<HTMLElement>(
      "[data-reader-paragraph]",
    )) {
      if (
        atRenderedEnd ||
        marker.getBoundingClientRect().top <= viewportMarker
      ) {
        paragraph = Number(marker.dataset.readerParagraph);
      }
    }
    const lastParagraphIndex = Math.min(
      paragraph,
      Math.max(0, paragraphCount - 1),
    );
    return {
      lastChapterId: positionChapter.id,
      lastChapterNumber: positionChapter.chapterNumber,
      lastPageNumber: Math.floor(lastParagraphIndex / paragraphsPerPage) + 1,
      lastScrollPercent: percent,
      lastParagraphIndex,
      layout: readingLayout,
      capturedAt: Date.now(),
    };
  }, [
    captureSlidePosition,
    chapter,
    chapterParagraphCount,
    loadedChapters,
    payload?.allChapters,
    payload?.hasFullAccess,
    readingLayout,
    activeSpread,
  ]);

  useLayoutEffect(() => {
    const pending = pendingChapterNavRef.current;
    if (!pending) return;
    const isLoaded = loadedChapters.some(
      (item: BookReaderChapterDto) => item.chapterNumber === pending.chapter,
    );
    if (!isLoaded) return;

    const targetChapter = pending.chapter;
    const targetLayout = pending.layout;
    pendingChapterNavRef.current = null;
    const frame = requestAnimationFrame(() => {
      hasRestoredRef.current = true;
      setHasRestoredState(true);
      if (targetLayout === "slide") {
        setSlidePosition({ chapter: targetChapter, paragraph: -1, offset: 0 });
        return;
      }
      const position = capturePosition();
      setScrollPosition(
        position
          ? {
              chapter: position.lastChapterNumber,
              percent: position.lastScrollPercent,
            }
          : { chapter: targetChapter, percent: 0 },
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [loadedChapters, capturePosition]);

  const queueCheckpoint = useCallback(
    (position: SaveReadingProgressInput) => {
      if (isGuest) return;
      clearTimeout(pendingCheckpoint.current);
      pendingCheckpoint.current = setTimeout(
        () => saveProgress(position),
        1800,
      );
    },
    [isGuest, saveProgress],
  );

  // Deep-link jump: scroll smoothly to ?highlight=... (or requested chapter) on mount.
  const deepJumpHighlightDoneRef = useRef<string | null>(null);
  useEffect(() => {
    const targetHighlight = search.highlight?.trim();
    if (!targetHighlight || loadedChapters.length === 0) return;
    if (deepJumpHighlightDoneRef.current === targetHighlight) return;

    const timer = window.setTimeout(() => {
      const el = document.getElementById(`highlight-${targetHighlight}`);
      const prefersReducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      if (el) {
        deepJumpHighlightDoneRef.current = targetHighlight;
        el.scrollIntoView({
          behavior: prefersReducedMotion ? "auto" : "smooth",
          block: "center",
        });
        el.classList.add("ring-4", "ring-amber-400", "ring-offset-2");
        window.setTimeout(() => {
          el.classList.remove("ring-4", "ring-amber-400", "ring-offset-2");
        }, 2500);
        return;
      }

      const chapterEl = document.getElementById(
        `chapter-sec-${requestedChapter}`,
      );
      if (chapterEl) {
        deepJumpHighlightDoneRef.current = targetHighlight;
        chapterEl.scrollIntoView({
          behavior: prefersReducedMotion ? "auto" : "smooth",
          block: "start",
        });
      }
    }, 180);

    return () => window.clearTimeout(timer);
  }, [loadedChapters.length, requestedChapter, search.highlight]);

  useEffect(() => {
    if (!chapter || readingLayout !== "scroll") return;
    const handleScroll = () => {
      // Live Chapter Detection for Editorial Mode (Updates left TOC active indicator on scroll)
      if (isAuthorOrPublisher) {
        const chapterBreaks = Array.from(
          document.querySelectorAll<HTMLElement>('[data-type="chapter-break"]'),
        );
        let detected = 1;
        const viewportMarker = window.innerHeight * 0.36;
        for (const cb of chapterBreaks) {
          const num = Number(cb.getAttribute("data-chapter-number")) || 1;
          if (cb.getBoundingClientRect().top <= viewportMarker) {
            detected = num;
          }
        }
        if (detected !== activeChapterNum) {
          setScrollPosition((previous) => ({
            ...previous,
            chapter: detected,
          }));
        }
      }

      const position = capturePosition();
      const maxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight,
      );
      const clampedY = Math.max(0, Math.min(window.scrollY, maxScroll));
      const lastY = lastChromeScrollYRef.current;
      const shouldKeepChromeVisible =
        isToolbarMenuOpen ||
        isAudioOpen ||
        isHighlightsOpen ||
        isRatingOpen ||
        Boolean(share) ||
        (isAuthorOrPublisher && editMode === "edit") ||
        clampedY <= 56 ||
        maxScroll - clampedY <= 48;

      if (shouldKeepChromeVisible) {
        setIsMobileChromeHidden(false);
        lastChromeScrollYRef.current = clampedY;
      } else if (clampedY - lastY > 12) {
        setIsMobileChromeHidden(true);
        lastChromeScrollYRef.current = clampedY;
      } else if (lastY - clampedY > 12) {
        setIsMobileChromeHidden(false);
        lastChromeScrollYRef.current = clampedY;
      }

      if (
        !position ||
        isRestoringScrollRef.current ||
        pendingLayoutRestoreRef.current ||
        savingRef.current ||
        (expiredAccess !== null && expiredAccess === payload?.accessExpiresAt)
      )
        return;
      setScrollPosition((previous) =>
        previous.chapter === position.lastChapterNumber &&
        previous.percent === position.lastScrollPercent
          ? previous
          : {
              chapter: position.lastChapterNumber,
              percent: position.lastScrollPercent,
            },
      );
      queueCheckpoint(position);
      if (
        !isAuthorOrPublisher &&
        !isManuscript &&
        payload?.hasFullAccess &&
        loadedChapters.length > 0
      ) {
        const lastLoaded =
          loadedChapters[loadedChapters.length - 1].chapterNumber;
        const bookLast =
          payload.allChapters.at(-1)?.chapterNumber ?? lastLoaded;
        if (
          lastLoaded < bookLast &&
          (position.lastChapterNumber >= lastLoaded ||
            (position.lastChapterNumber >= lastLoaded - 1 &&
              position.lastScrollPercent >= 65))
        ) {
          void prefetchChapter(lastLoaded + 1);
        }
      }
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [
    activeChapterNum,
    capturePosition,
    chapter,
    expiredAccess,
    isAuthorOrPublisher,
    isManuscript,
    loadedChapters,
    editMode,
    isAudioOpen,
    isHighlightsOpen,
    isRatingOpen,
    isToolbarMenuOpen,
    payload?.allChapters,
    payload?.accessExpiresAt,
    payload?.hasFullAccess,
    prefetchChapter,
    queueCheckpoint,
    readingLayout,
    share,
  ]);

  function turnPage(target: SlideSpread) {
    recordReadingActivity();
    setSlidePosition(target.position);
    const position = captureSlidePosition(target);
    if (position) queueCheckpoint(position);
    if (
      !isAuthorOrPublisher &&
      !isManuscript &&
      payload?.hasFullAccess &&
      loadedChapters.length > 0 &&
      spreads.length > 0
    ) {
      const targetIndex = spreads.findIndex(
        (item) =>
          item.position.chapter === target.position.chapter &&
          item.position.paragraph === target.position.paragraph &&
          item.position.offset === target.position.offset,
      );
      const lastLoaded =
        loadedChapters[loadedChapters.length - 1].chapterNumber;
      const bookLast = payload.allChapters.at(-1)?.chapterNumber ?? lastLoaded;
      if (
        lastLoaded < bookLast &&
        targetIndex >= Math.max(0, spreads.length - 4)
      ) {
        void prefetchChapter(lastLoaded + 1);
      }
    }
  }

  useEffect(() => {
    if (readingLayout !== "scroll") return;
    const pending = pendingLayoutRestoreRef.current;
    if (!pending) return;

    let cancelled = false;
    let innerFrame = 0;
    const outerFrame = requestAnimationFrame(() => {
      if (cancelled) return;
      const section = chapterSection(pending.lastChapterNumber);
      if (!section) return;

      const paraIdx = pending.lastParagraphIndex ?? -1;
      const marker =
        paraIdx > 0
          ? section.querySelector(`[data-reader-paragraph="${paraIdx}"]`)
          : null;

      if (marker) {
        marker.scrollIntoView({ block: "start" });
      } else if (pending.lastScrollPercent > 0) {
        const top = section.getBoundingClientRect().top + window.scrollY;
        const length = Math.max(
          0,
          section.clientHeight - window.innerHeight * 0.6,
        );
        window.scrollTo({
          top: top + (length * pending.lastScrollPercent) / 100,
        });
      } else {
        section.scrollIntoView({ block: "start" });
      }

      innerFrame = requestAnimationFrame(() => {
        if (cancelled) return;
        pendingLayoutRestoreRef.current = null;
        const synced = capturePosition();
        if (synced) {
          setScrollPosition({
            chapter: synced.lastChapterNumber,
            percent: synced.lastScrollPercent,
          });
        }
      });
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(outerFrame);
      cancelAnimationFrame(innerFrame);
    };
  }, [readingLayout, loadedChapters, capturePosition]);

  function changeReadingLayout(layout: ReadingLayout) {
    if (layout === readingLayout) return;
    clearTimeout(pendingCheckpoint.current);
    const position = capturePosition();
    if (layout === "slide") {
      pendingLayoutRestoreRef.current = null;
      setSlidePosition({
        chapter: position?.lastChapterNumber ?? activeChapterNum,
        paragraph: position?.lastParagraphIndex ?? -1,
        offset: 0,
      });
      setReadingLayout(layout);
      window.scrollTo({ top: 0 });
      return;
    }
    const targetChapter = position?.lastChapterNumber ?? activeChapterNum;
    pendingLayoutRestoreRef.current = position;
    setScrollPosition({
      chapter: targetChapter,
      percent: position?.lastScrollPercent ?? 0,
    });
    setReadingLayout(layout);
  }

  async function handleSelectChapter(ch: number) {
    if (isAuthorOrPublisher) {
      if (
        isLockedEditorialPreview &&
        !lockedPreviewSlice.unlockedChapterNumbers.has(ch)
      ) {
        paywallRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
        paywallRef.current?.focus();
        return;
      }
      if (readingLayout === "slide") {
        setSlidePosition({ chapter: ch, paragraph: -1, offset: 0 });
        return;
      }
      setScrollPosition((prev) => ({ ...prev, chapter: ch }));
      if (ch === 1) {
        const chap1Break = document.querySelector(
          '[data-type="chapter-break"][data-chapter-number="1"]',
        );
        if (chap1Break) {
          chap1Break.scrollIntoView({ behavior: "smooth", block: "start" });
          return;
        }
        const canvas =
          document.querySelector(".tiptap-editorial-canvas") ||
          document.querySelector("header");
        if (canvas) {
          canvas.scrollIntoView({ behavior: "smooth", block: "start" });
          return;
        }
      }
      const targetEl = document.querySelector(
        `[data-type="chapter-break"][data-chapter-number="${ch}"]`,
      );
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
    }

    if (ch === activeChapterNum) return;
    if (!payload?.hasFullAccess) {
      paywallRef.current?.focus();
      return;
    }

    const isAlreadyLoaded = loadedChapters.some(
      (item: BookReaderChapterDto) => item.chapterNumber === ch,
    );

    if (readingLayout === "slide") {
      const position = capturePosition();
      clearTimeout(pendingCheckpoint.current);
      if (position) {
        try {
          await saveProgressAsync(position);
        } catch {
          setSaveError(true);
          return;
        }
      }
      setSaveError(false);
      if (isAlreadyLoaded) {
        setSlidePosition({ chapter: ch, paragraph: -1, offset: 0 });
        window.scrollTo({ top: 0 });
        return;
      }
    } else if (isAlreadyLoaded) {
      chapterSection(ch)?.scrollIntoView({ block: "start" });
      return;
    }

    pendingChapterNavRef.current = { chapter: ch, layout: readingLayout };
    const lastLoadedNum = loadedChapters.at(-1)?.chapterNumber ?? 0;
    if (ch === lastLoadedNum + 1) {
      void prefetchChapter(ch);
    } else {
      setExtraChapters([]);
      setAnchorChapter(ch);
    }
  }

  // Clicking highlighted text opens the Highlights sidebar focused on that quote.
  const handleInspectHighlight = (h: BookHighlightDto) => {
    setFocusedHighlightId(h.id);
    setIsHighlightsOpen(true);
  };

  // Handle opening unified Quote Composer for a highlight
  const handleFlexHighlight = (h: BookHighlightDto) => {
    setStoryDialogData({
      isOpen: true,
      highlight: h,
    });
  };

  // Handle Selecting a highlight in sidebar: scroll directly to that text
  const handleSelectHighlight = (h: BookHighlightDto) => {
    const el = document.getElementById(`highlight-${h.id}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("ring-4", "ring-amber-400", "ring-offset-2");
      setTimeout(() => {
        el.classList.remove("ring-4", "ring-amber-400", "ring-offset-2");
      }, 2500);
    } else {
      handleSelectChapter(h.chapterNumber);
    }
  };

  // Handle saving highlight with optimistic immediate update
  const handleSaveHighlight = async (data: {
    selectedText: string;
    color: HighlightColor;
    note?: string;
    chapterNumber?: number;
    paragraphIndex?: number;
    openComposer?: boolean;
  }) => {
    if (isGuest) {
      setAuthGate({
        title: "Masuk untuk menyimpan stabilo",
        description:
          "Masuk atau daftar akun AnzaBook untuk menandai paragraf, menambahkan catatan, dan membagikan kartu kutipan.",
      });
      return;
    }
    const cleanSelectedText = stripZeroWidthCharacters(
      data.selectedText,
    ).trim();
    if (!cleanSelectedText) return;
    const targetChapter = data.chapterNumber ?? activeChapterNum;
    const targetParagraph = data.paragraphIndex ?? activeParagraphIndex;
    const sessionWordMap = buildBookWordMap(
      Array.from(chapterCacheRef.current.values()),
      languageView,
      allChapterNumbers,
    );
    const computedPageNumber =
      readingLayout === "slide" && activeSpread
        ? activeSpread.chapterPage
        : computeStandardPageForPosition(
            sessionWordMap,
            targetChapter,
            targetParagraph,
          );
    const tempId = `temp-${crypto.randomUUID()}`;
    const optHighlight: BookHighlightDto = {
      id: tempId,
      userId: user?.id ?? "guest",
      bookId,
      chapterId: null,
      chapterNumber: targetChapter,
      pageNumber: computedPageNumber,
      selectedText: cleanSelectedText,
      color: data.color,
      note: data.note || null,
      createdAt: new Date().toISOString(),
    };

    // 1. Instantly show highlight in text and increment counter
    setOptimisticHighlights((prev) => [optHighlight, ...prev]);
    if (!data.openComposer) {
      setIsHighlightsOpen(true);
    }
    setMarginaliaParagraph(null);

    // 2. Persist to API
    try {
      const saved = await createHighlightMutation.mutateAsync({
        bookId,
        chapterNumber: targetChapter,
        pageNumber: computedPageNumber,
        selectedText: cleanSelectedText,
        color: data.color,
        note: data.note,
      });

      sessionHighlightsCountRef.current += 1;

      const hydratedHighlight: BookHighlightDto = {
        ...saved,
        bookTitle: saved.bookTitle ?? book.title,
        bookCoverUrl: saved.bookCoverUrl ?? book.coverUrl,
      };
      // Replace temp highlight with server result
      setOptimisticHighlights((prev) =>
        prev.map((h) => (h.id === tempId ? hydratedHighlight : h)),
      );

      if (data.openComposer) {
        setStoryDialogData({
          isOpen: true,
          highlight: hydratedHighlight,
        });
      }
    } catch (err) {
      console.error("Gagal menyimpan stabilo ke server:", err);
    }
  };

  // Handle deleting highlight
  const handleDeleteHighlight = async (id: string) => {
    setOptimisticHighlights((prev) => prev.filter((h) => h.id !== id));
    try {
      await deleteHighlightMutation.mutateAsync(id);
    } catch (err) {
      console.error("Gagal menghapus stabilo:", err);
    }
  };

  const navigateBackFromReader = useCallback(
    async (targetKind: "manuscript" | "book") => {
      const safeReturn = sanitizeReturnTo(search.returnTo);
      const isValidBackTarget =
        safeReturn &&
        !safeReturn.startsWith("/sign-in") &&
        !safeReturn.startsWith("/sign-up") &&
        !safeReturn.startsWith("/read/");
      if (isValidBackTarget && typeof window !== "undefined") {
        const tsrIndex = (
          window.history.state as { __TSR_index?: number } | null
        )?.__TSR_index;
        if (
          safeReturn.startsWith("/books/") &&
          typeof tsrIndex === "number" &&
          tsrIndex > 0
        ) {
          router.history.back();
          return;
        }
        const parsed = new URL(safeReturn, window.location.origin);
        const searchEntries = Object.fromEntries(parsed.searchParams.entries());
        await router.navigate({
          to: parsed.pathname as never,
          search: (Object.keys(searchEntries).length > 0
            ? searchEntries
            : undefined) as never,
          replace: true,
        });
        return;
      }
      if (targetKind === "manuscript") {
        const studioSlug = search.publisherSlug || activePublisherSlug;
        if (studioSlug) {
          await navigate({
            to: "/p/$slug/studio",
            params: { slug: studioSlug },
            replace: true,
          });
          return;
        }
        await navigate({
          to: "/app",
          search: { tab: "profile", subtab: "author_studio" },
          replace: true,
        });
        return;
      }
      await navigate({ to: "/app", replace: true });
    },
    [
      activePublisherSlug,
      navigate,
      router,
      search.publisherSlug,
      search.returnTo,
    ],
  );

  async function saveSession(
    destination: "exit" | "home" | "membership" | "summary",
    finishedBook = false,
  ) {
    if (savingRef.current) return;
    savingRef.current = true;
    clearTimeout(pendingCheckpoint.current);

    if (isManuscript) {
      setIsSaving(true);
      setSaveError(false);
      try {
        if (isAuthorOrPublisher && editor) {
          const saved = await handleSaveDraft();
          if (!saved) {
            setShowForceExitOption(true);
            return;
          }
        }
        await navigateBackFromReader("manuscript");
        return;
      } catch {
        setSaveError(true);
        return;
      } finally {
        savingRef.current = false;
        setIsSaving(false);
      }
    }

    if (isGuest) {
      savingRef.current = false;
      if (destination === "membership") {
        setAuthGate({
          title: "Masuk untuk melanjutkan akses",
          description:
            "Masuk atau daftar akun AnzaBook untuk berlangganan Nakama Club atau membeli buku ini.",
        });
        return;
      }
      await navigateBackFromReader("book");
      return;
    }

    try {
      clearTimeout(pendingCheckpoint.current);
      const position = capturePosition();
      const activeSeconds = Math.min(28_800, getActiveSeconds());
      const openSummaryAfterExit = destination === "summary";

      if (bookId && position) {
        const finalChapter =
          payload?.allChapters.at(-1)?.chapterNumber ===
          position.lastChapterNumber;
        const finalPage =
          readingLayout === "slide" && slideIndex === spreads.length - 1;
        if (
          destination === "summary" &&
          finalChapter &&
          (finishedBook || finalPage) &&
          scope === "full"
        ) {
          position.lastScrollPercent = 100;
        }
        const sessionWordMap = buildBookWordMap(
          Array.from(chapterCacheRef.current.values()),
          languageView,
          allChapterNumbers,
        );
        const endAnchor: ReadingAnchor = {
          chapterNumber: position.lastChapterNumber,
          paragraphIndex: position.lastParagraphIndex ?? 0,
          scrollPercent: position.lastScrollPercent,
          slideIndex: readingLayout === "slide" ? slideIndex : undefined,
        };
        const startAnchor: ReadingAnchor = sessionStartAnchorRef.current ?? {
          chapterNumber: progress?.lastChapterNumber ?? requestedChapter,
          paragraphIndex: progress?.lastParagraphIndex ?? 0,
          scrollPercent: progress?.lastScrollPercent ?? 0,
        };
        const metrics = computeSessionMetrics({
          map: sessionWordMap,
          start: startAnchor,
          end: endAnchor,
          activeSeconds,
          hasFullAccess: Boolean(payload?.hasFullAccess),
        });
        const cachedChapterList = Array.from(chapterCacheRef.current.values());
        const resolvedStartProgress = payload?.hasFullAccess
          ? metrics.startProgressPercent
          : Math.round(
              computeReaderProgressBarState({
                chapters: cachedChapterList,
                languageView,
                allChapters: displayChapters,
                activeChapterNumber: startAnchor.chapterNumber,
                chapterPercent: startAnchor.scrollPercent,
              }).overallPercent,
            );
        const resolvedEndProgress = payload?.hasFullAccess
          ? metrics.endProgressPercent
          : Math.round(
              computeReaderProgressBarState({
                chapters: cachedChapterList,
                languageView,
                allChapters: displayChapters,
                activeChapterNumber: endAnchor.chapterNumber,
                chapterPercent: endAnchor.scrollPercent,
              }).overallPercent,
            );

        const hasMeaningfulSession = shouldShowExitPrompt({
          activeSeconds: metrics.activeSeconds,
          hasForwardProgress: metrics.hasForwardProgress,
        });
        const shouldOpenSheetAfterExit =
          openSummaryAfterExit ||
          (destination === "exit" && hasMeaningfulSession);
        const shouldRecordSession =
          destination === "summary" || hasMeaningfulSession;

        const baseSummary: PostReadingSessionSummary = {
          sessionId: null,
          bookTitle: payload?.book?.title || "Buku",
          bookAuthor: payload?.book?.author || user.name || "Penulis",
          activeSeconds: metrics.activeSeconds,
          wordsRead: metrics.wordsRead,
          pagesRead: metrics.pagesRead,
          rawWpm: metrics.rawWpm,
          tempo: metrics.tempo,
          startProgressPercent: resolvedStartProgress,
          endProgressPercent: resolvedEndProgress,
          startChapterNumber: metrics.startChapterNumber,
          endChapterNumber: metrics.endChapterNumber,
          highlightsCount: sessionHighlightsCountRef.current,
        };

        const resolvedNextChapter = payload?.hasFullAccess
          ? (payload?.allChapters.find(
              (c) => c.chapterNumber === activeChapterNum + 1,
            )?.chapterNumber ?? null)
          : null;

        const handoffId =
          destination !== "membership" && shouldOpenSheetAfterExit
            ? enqueuePostReadingSummary({
                summary: baseSummary,
                bookSlug: slug,
                bookTitle: payload?.book?.title || "Buku",
                bookAuthor: payload?.book?.author ?? null,
                bookCoverUrl: payload?.book?.coverUrl ?? null,
                bookCoverColor: payload?.book?.coverColor ?? null,
                nextChapter: resolvedNextChapter,
                theme,
                readerName: user.name || "Pembaca AnzaBook",
                createdSession: null,
                isSaving: true,
                saveError: null,
              })
            : null;

        if (shouldRecordSession) {
          sessionIdRef.current ??= crypto.randomUUID();
          const currentSessionUuid = sessionIdRef.current;
          sessionIdRef.current = null;
          void Promise.all([
            saveProgressAsync(position),
            createSessionMutation.mutateAsync({
              sessionId: currentSessionUuid,
              bookId,
              wordsRead: metrics.wordsRead,
              pagesRead: metrics.pagesRead,
              durationSeconds: Math.max(1, metrics.activeSeconds),
              avgWpm: metrics.apiAvgWpm,
              startProgressPercent: resolvedStartProgress,
              endProgressPercent: resolvedEndProgress,
              startChapterNumber: metrics.startChapterNumber,
              endChapterNumber: metrics.endChapterNumber,
              highlightsCount: sessionHighlightsCountRef.current,
              mode: isAudioPlaying ? "audio" : "full",
            }),
          ])
            .then(([, persistedSession]) => {
              if (!handoffId) return;
              const hydratedSession = persistedSession?.id
                ? {
                    ...persistedSession,
                    bookTitle:
                      persistedSession.bookTitle ||
                      payload?.book?.title ||
                      book.title,
                    bookCoverUrl:
                      persistedSession.bookCoverUrl ?? book.coverUrl,
                    startChapterNumber:
                      persistedSession.startChapterNumber ??
                      metrics.startChapterNumber,
                    endChapterNumber:
                      persistedSession.endChapterNumber ??
                      metrics.endChapterNumber,
                    startProgressPercent:
                      persistedSession.startProgressPercent ??
                      resolvedStartProgress,
                    endProgressPercent:
                      persistedSession.endProgressPercent ??
                      resolvedEndProgress,
                  }
                : null;
              updatePendingPostReadingState(handoffId, {
                createdSession: hydratedSession,
                summary: {
                  ...baseSummary,
                  sessionId: persistedSession?.id ?? null,
                },
                isSaving: false,
                saveError: null,
              });
            })
            .catch(() => {
              if (!handoffId) return;
              updatePendingPostReadingState(handoffId, {
                isSaving: false,
                saveError: "Sesi belum sempat tersimpan otomatis.",
              });
            });
        } else {
          void saveProgressAsync(position)
            .then(() => {
              if (handoffId) {
                updatePendingPostReadingState(handoffId, { isSaving: false });
              }
            })
            .catch(() => {
              if (handoffId) {
                updatePendingPostReadingState(handoffId, {
                  isSaving: false,
                  saveError: "Progres belum sempat tersimpan otomatis.",
                });
              }
            });
        }
      }

      if (destination === "membership") {
        await navigate({ to: "/membership", search: { book: slug } });
      } else {
        await navigateBackFromReader("book");
      }
    } finally {
      savingRef.current = false;
    }
  }

  function handleUpgrade(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    void saveSession("membership");
  }

  function handleResumeReading() {
    const pos = capturePosition();
    sessionStartAnchorRef.current = pos
      ? {
          chapterNumber: pos.lastChapterNumber,
          paragraphIndex: pos.lastParagraphIndex ?? 0,
          scrollPercent: pos.lastScrollPercent,
          slideIndex: readingLayout === "slide" ? slideIndex : undefined,
        }
      : null;
    sessionHighlightsCountRef.current = 0;
    sessionIdRef.current = null;
    resetActiveTimer();
  }

  const hiddenFingerprint = useMemo(
    () =>
      drmPolicy.isEnabled && payload?.watermark
        ? encodeZeroWidthFingerprint(payload.watermark)
        : "",
    [drmPolicy.isEnabled, payload],
  );

  const lastLoadedChapterNum = loadedChapters.at(-1)?.chapterNumber ?? 0;
  const bookLastChapterNum = payload?.allChapters.at(-1)?.chapterNumber;
  const hasMoreChapters =
    !isAuthorOrPublisher &&
    !isManuscript &&
    Boolean(payload?.hasFullAccess) &&
    bookLastChapterNum !== undefined &&
    lastLoadedChapterNum < bookLastChapterNum;
  const hasReachedBookEnd = Boolean(payload?.hasFullAccess) && !hasMoreChapters;

  if (isGuest && isManuscript) {
    return (
      <AuthGateDialog
        isOpen
        onClose={() => void navigate({ to: "/" })}
        title="Masuk untuk membuka Editor Naskah"
        description="Halaman penyuntingan dan pratinjau naskah editorial hanya tersedia untuk akun penulis atau penerbit terverifikasi."
        returnTo={`/read/${slug}`}
      />
    );
  }

  if (
    isLoading ||
    (payload &&
      !isError &&
      !isExpired &&
      (waitingForCheckpoint ||
        (!hasRestoredState && checkpointTargetOutOfWindow)))
  ) {
    return <ReaderSkeleton />;
  }

  if (isReaderSuspended) {
    const suspension = readerDrmStatus?.latestSuspension ?? null;
    const status = readerDrmStatus?.status ?? "suspended";
    const canAppeal = status === "suspended" || status === "rejected";
    const statusText =
      status === "appeal_pending"
        ? "Peninjauan Diajukan"
        : status === "rejected"
          ? "Peninjauan Ditolak"
          : "Pembekuan Aktif";

    return (
      <main
        id="main-content"
        className="mx-auto flex min-h-svh max-w-lg flex-col items-center justify-center px-4 py-12"
      >
        <section
          aria-labelledby="drm-suspended-title"
          className="w-full rounded-[10px] border border-border bg-card overflow-hidden"
        >
          {/* Editorial Masthead Bar: Authentic AnzaBook Logo + Plain Monospace Status Indicator */}
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4">
            <Brand asLink={false} size="sm" />
            <span className="inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-wider text-destructive tabular-nums">
              <span
                className="size-1.5 shrink-0 rounded-full bg-destructive"
                aria-hidden="true"
              />
              {statusText}
            </span>
          </header>

          {/* Main Content Sheet */}
          <div className="p-6 sm:p-7 space-y-6 text-left">
            <div className="space-y-2.5 border-b border-border/70 pb-5 text-center">
              <h1
                id="drm-suspended-title"
                className="font-serif text-2xl font-semibold tracking-tight text-foreground"
              >
                Akses E-Reader Dibekukan Sementara
              </h1>
              <p className="mx-auto max-w-md text-sm text-muted-foreground leading-relaxed">
                Sistem keamanan DRM mendeteksi{" "}
                <strong className="font-semibold text-foreground tabular-nums">
                  {suspension?.triggerCount ?? 7} /{" "}
                  {readerDrmStatus?.strikeLimit ?? 7} pelanggaran prioritas
                  tinggi
                </strong>{" "}
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  (siklus ke-{suspension?.cycleNumber ?? 1})
                </span>
                . Akses baca ditahan sementara untuk melindungi hak cipta
                penulis dan penerbit.
              </p>
            </div>

            {suspension?.reviewNote && (
              <div className="border-l-2 border-destructive pl-3.5 py-0.5 text-xs space-y-1">
                <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground block">
                  Catatan Admin
                </span>
                <p className="text-foreground leading-relaxed">
                  {suspension.reviewNote}
                </p>
              </div>
            )}

            {status === "appeal_pending" ? (
              <div className="rounded-lg border border-border/80 bg-muted/30 p-3 text-xs space-y-1.5">
                <p className="font-semibold text-foreground">
                  Permintaan Peninjauan Terkirim
                </p>
                <p className="text-muted-foreground leading-relaxed">
                  Tim Admin AnzaBook sedang meninjau laporan Anda. Klik periksa
                  status setelah Admin menyetujui pemulihan akses baca.
                </p>
                {suspension?.appealMessage && (
                  <p className="pt-1 italic text-muted-foreground">
                    &ldquo;{suspension.appealMessage}&rdquo;
                  </p>
                )}
              </div>
            ) : canAppeal ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setAppealFeedback(null);
                  try {
                    await submitAppealMutation.mutateAsync({
                      appealMessage: appealMessageInput.trim(),
                    });
                    setAppealMessageInput("");
                    setAppealFeedback(
                      "Permintaan peninjauan berhasil dikirim ke Admin.",
                    );
                  } catch (err) {
                    setAppealFeedback(
                      err instanceof Error
                        ? err.message
                        : "Gagal mengirim permintaan peninjauan.",
                    );
                  }
                }}
                className="space-y-3"
              >
                <label
                  htmlFor="drm-appeal-message"
                  className="block font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
                >
                  Ajukan Peninjauan Akses ke Admin
                </label>
                <textarea
                  id="drm-appeal-message"
                  aria-label="Alasan Peninjauan Akses"
                  value={appealMessageInput}
                  onChange={(e) => setAppealMessageInput(e.target.value)}
                  minLength={10}
                  maxLength={1000}
                  required
                  rows={3}
                  placeholder="Jelaskan kronologi aktivitas Anda agar Admin dapat meninjau pemulihan akses E-Reader..."
                  className="w-full resize-none rounded-[6px] border border-border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
                />
                {appealFeedback && (
                  <p className="text-xs text-muted-foreground">
                    {appealFeedback}
                  </p>
                )}
                <Button
                  type="submit"
                  disabled={
                    submitAppealMutation.isPending ||
                    appealMessageInput.trim().length < 10
                  }
                  className="w-full min-h-11 font-mono text-xs bg-[var(--color-accent)] text-[var(--color-accent-ink)] font-semibold hover:brightness-105 disabled:bg-[var(--color-accent)]/45 disabled:text-[var(--color-accent-ink)]/80 disabled:opacity-100"
                >
                  {submitAppealMutation.isPending
                    ? "Mengirim..."
                    : "Ajukan Peninjauan Akses"}
                </Button>
              </form>
            ) : null}
          </div>

          {/* Ruled Footer Utility Actions */}
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/20 px-6 py-3.5">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 font-mono text-xs"
              onClick={async () => {
                lastDrmLogRef.current.clear();
                setSuspendedNow(false);
                await queryClient.invalidateQueries({
                  queryKey: booksKeys.readers(),
                });
                await Promise.all([refetchDrmStatus(), refetchBook()]);
              }}
            >
              Periksa Status Akses
            </Button>
            <Link
              to="/books/$slug"
              params={{ slug }}
              className="inline-flex min-h-11 items-center rounded-sm px-2 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              Kembali ke Halaman Buku
            </Link>
          </footer>
        </section>
      </main>
    );
  }

  if (isLocked || isExpired) {
    return (
      <main
        id="main-content"
        className="mx-auto flex min-h-svh max-w-xl flex-col items-center justify-center gap-4 px-6 text-center"
      >
        <h1 className="font-serif text-3xl font-semibold">
          Chapter ini terkunci
        </h1>
        <p className="text-muted-foreground">
          Buka cuplikan atau aktifkan akses untuk lanjut membaca naskah lengkap.
        </p>
        <Button asChild size="lg">
          <Link to="/read/$slug" params={{ slug }} search={{ chapter: 1 }}>
            Mulai Membaca
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link to="/membership" search={{ book: slug }}>
            Jadi Nakama
          </Link>
        </Button>
        <Link
          to="/books/$slug"
          params={{ slug }}
          className="rounded-sm px-3 py-3 text-sm underline focus-visible:outline-2 focus-visible:outline-ring"
        >
          Kembali ke Halaman Buku
        </Link>
      </main>
    );
  }

  if (isError || !payload) {
    const isGuestChapterGate =
      isGuest &&
      error instanceof ApiError &&
      (error.status === 403 || error.code === "GUEST_SIGNIN_REQUIRED");
    const readerReturnTo = `/read/${encodeURIComponent(slug)}?chapter=${requestedChapter}`;

    if (isGuestChapterGate) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-background">
          <div className="max-w-md w-full rounded-2xl border border-border bg-card p-6 sm:p-8 space-y-4 shadow-xs">
            <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Lock className="size-5" aria-hidden="true" />
            </div>
            <h2 className="font-serif text-2xl font-bold">
              Masuk untuk Melanjutkan Membaca
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {error.message ||
                "Bab 1 tersedia sebagai cuplikan tamu. Masuk atau daftar akun gratis AnzaBook untuk melanjutkan membaca bab berikutnya."}
            </p>
            <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-center pt-2">
              <Button asChild className="min-h-11">
                <Link to="/sign-in" search={{ redirect: readerReturnTo }}>
                  Masuk ke AnzaBook
                </Link>
              </Button>
              <Button asChild variant="outline" className="min-h-11">
                <Link to="/sign-up" search={{ redirect: readerReturnTo }}>
                  Daftar Gratis
                </Link>
              </Button>
            </div>
            <div className="pt-1">
              <Link
                to="/read/$slug"
                params={{ slug }}
                search={{ chapter: 1 }}
                className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-4"
              >
                Kembali baca cuplikan Bab 1
              </Link>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-background">
        <h2 className="font-serif text-2xl font-bold mb-2">
          {isMissing ? "Naskah tidak ditemukan" : "Naskah belum bisa dimuat"}
        </h2>
        <p className="text-sm text-muted-foreground max-w-md mb-6">
          {isMissing
            ? "Buka detail buku untuk melihat chapter yang tersedia."
            : "Periksa koneksi, lalu coba buka naskah lagi."}
        </p>
        {!isMissing && (
          <Button className="mb-3" onClick={() => void refetch()}>
            Coba lagi
          </Button>
        )}
        <Button asChild>
          <Link to="/books/$slug" params={{ slug }}>
            Kembali ke Halaman Buku
          </Link>
        </Button>
      </div>
    );
  }

  const { book, allChapters, watermark } = payload;

  if (
    isManuscript &&
    isAuthorOwner &&
    !isPublisherCurator &&
    !isMyProfileLoading &&
    !canAuthorWriteManuscript
  ) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--color-paper)] px-6 py-12 text-[var(--color-ink)]">
        <div className="max-w-md w-full rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 sm:p-8 text-center space-y-4">
          <h1 className="font-serif text-xl font-bold">
            Akses Studio Penulis Terbatas
          </h1>
          <p className="text-xs sm:text-sm text-[var(--color-ink-2)] leading-relaxed">
            {myProfile?.authorStatus === "pending"
              ? "Pengajuan Penulis Resmi Anda sedang ditinjau tim AnzaBook. Anda dapat menyunting dan mengajukan naskah setelah akun disetujui."
              : "Anda perlu mendaftar dan terverifikasi sebagai Penulis Resmi AnzaBook atau penulis rekanan penerbit sebelum mengakses Studio Penulis."}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            {myProfile?.authorStatus !== "pending" && (
              <Link
                to="/authors/new"
                className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-accent)] px-4 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95"
              >
                Daftar Penulis Resmi
              </Link>
            )}
            <Link
              to="/app"
              search={{ tab: "profile" }}
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-xs font-medium hover:bg-[var(--color-paper-3)]"
            >
              Kembali ke Profil
            </Link>
          </div>
        </div>
      </div>
    );
  }
  const currentChapter = chapter ?? payload.currentChapter;
  const chaptersList =
    loadedChapters.length > 0 ? loadedChapters : [currentChapter];
  const isPremiumPreview = !payload.hasFullAccess;
  const progressBarState = computeReaderProgressBarState({
    chapters: accessibleChapters,
    languageView,
    allChapters: displayChapters,
    activeChapterNumber: activeChapterNum,
    chapterPercent: scrollPosition.percent,
  });

  return (
    <DrmShield
      watermarkText={watermark}
      enabled={drmPolicy.isEnabled}
      theme={theme}
      onSecurityTrigger={handleDrmSecurityTrigger}
      onShieldActivate={() => {
        setStoryDialogData((prev) => ({ ...prev, isOpen: false }));
        setIsSessionComposerOpen(false);
        setIsRatingOpen(false);
        setMarginaliaParagraph(null);
      }}
    >
      <div
        data-theme={theme}
        className={`${
          readingLayout === "slide"
            ? "relative h-dvh min-h-[26rem] overflow-clip"
            : "min-h-screen"
        } flex flex-col bg-background text-foreground transition-colors duration-300`}
      >
        {/* Top Controls: floating borderless overlay in Slide mode; sticky bar in Scroll mode */}
        <div
          className={
            readingLayout === "slide"
              ? "pointer-events-none absolute inset-x-0 top-0 z-40 w-full"
              : `sticky top-0 z-40 w-full bg-background/95 backdrop-blur-md border-b border-border/40 transition-[transform,colors] duration-200 motion-reduce:transition-none ${
                  isMobileChromeHidden &&
                  !isToolbarMenuOpen &&
                  !isAudioOpen &&
                  !isHighlightsOpen &&
                  !isRatingOpen &&
                  !share &&
                  !(isAuthorOrPublisher && editMode === "edit")
                    ? "max-md:-translate-y-full max-md:focus-within:translate-y-0"
                    : "max-md:translate-y-0"
                }`
          }
        >
          <ReaderToolbar
            bookTitle={isManuscript ? editorialTitle : book.title}
            readingLayout={readingLayout}
            onReadingLayoutChange={changeReadingLayout}
            languageView={languageView}
            onLanguageViewChange={setLanguageView}
            theme={theme}
            onThemeChange={setTheme}
            fontFamily={fontFamily}
            onFontFamilyChange={setFontFamily}
            fontSize={fontSize}
            onFontSizeChange={setFontSize}
            currentChapter={activeChapterNum}
            currentPage={
              isAuthorOrPublisher && editMode === "edit"
                ? currentEditorPage
                : undefined
            }
            allChapters={displayChapters}
            onSelectChapter={handleSelectChapter}
            onFinishSession={() => void saveSession("summary")}
            onExit={() => void saveSession("exit")}
            isSaving={isSaving}
            isAudioOpen={isAudioOpen}
            onToggleAudio={
              currentChapter.audioUrl
                ? () => {
                    if (isAudioOpen) setIsAudioPlaying(false);
                    setIsAudioOpen(!isAudioOpen);
                  }
                : undefined
            }
            isDrmEnabled={drmPolicy.isEnabled}
            onToggleDrm={
              drmPolicy.showToggle
                ? () => setDrmToggleState((prev) => !prev)
                : undefined
            }
            isHighlightsOpen={isHighlightsOpen}
            onToggleHighlights={() => setIsHighlightsOpen(!isHighlightsOpen)}
            highlightCount={allHighlights.length}
            onShare={(event) =>
              setShare({
                url: new URL(bookPagePath(slug), window.location.origin).href,
                trigger: event.currentTarget,
              })
            }
            isAuthorOrPublisher={isAuthorOrPublisher}
            editMode={editMode}
            onEditModeChange={setEditMode}
            showPreviewLockToggle={showPreviewLockToggle}
            previewLockState={previewLockState}
            onPreviewLockStateChange={setPreviewLockState}
            previewLockNote={previewLockNote}
            onSaveDraft={() => void handleSaveDraft()}
            onSubmitDraft={
              canPublishInStudio
                ? () => void handleOpenPublishDialog()
                : canSubmitAsAuthor
                  ? () => setIsConfigDialogOpen(true)
                  : undefined
            }
            submitDraftLabel={
              isCatalogRevision
                ? "Perbarui"
                : isPublisherStudioContext
                  ? "Konfig & Terbitkan"
                  : "Ajukan Naskah"
            }
            isSavingDraft={isSavingDraft}
            draftSaveStatus={draftSaveState.status}
            hasUnsavedChanges={hasUnsavedChanges}
            onMenuOpenChange={setIsToolbarMenuOpen}
          />

          {/* Substack-Style Rich Formatting Toolbar (Active when in Edit Mode) */}
          {isAuthorOrPublisher && editMode === "edit" && (
            <div
              className={readingLayout === "slide" ? "pointer-events-auto" : ""}
            >
              <SubstackEditorToolbar editor={editor} />
            </div>
          )}

          {/* Sticky Draft Save Error Alert (Always visible without scrolling) */}
          {isManuscript &&
            isAuthorOrPublisher &&
            draftSaveState.status === "error" &&
            draftSaveState.errorMessage && (
              <div
                role="alert"
                className={`border-t border-[var(--color-error)]/40 bg-[var(--color-error-soft)] px-3 sm:px-6 py-2.5 text-xs text-[var(--color-ink)] ${
                  readingLayout === "slide" ? "pointer-events-auto" : ""
                }`}
              >
                <div className="mx-auto max-w-4xl flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <AlertCircle
                      className="size-4 shrink-0 text-[var(--color-error)] mt-0.5"
                      aria-hidden="true"
                    />
                    <span className="leading-relaxed">
                      {draftSaveState.errorMessage}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      disabled={isSavingDraft}
                      onClick={() => void handleSaveDraft()}
                      className="min-h-11 px-3.5 text-xs font-semibold bg-[var(--color-ink)] text-[var(--color-paper)] hover:opacity-90 cursor-pointer"
                    >
                      {isSavingDraft ? "Menyimpan..." : "Coba Simpan Lagi"}
                    </Button>
                    {showForceExitOption && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void navigateBackFromReader("manuscript")
                        }
                        className="min-h-11 px-3.5 text-xs border-[var(--color-rule)] bg-[var(--color-paper)] cursor-pointer"
                      >
                        Keluar Tanpa Menyimpan
                      </Button>
                    )}
                    <button
                      type="button"
                      aria-label="Tutup peringatan gagal simpan"
                      onClick={() => {
                        setShowForceExitOption(false);
                        setDraftSaveState({ status: "idle" });
                      }}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[var(--color-muted)] hover:text-[var(--color-ink)] hover:bg-[var(--color-paper)]/60 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            )}

          {/* Floating Audio Player when Opened */}
          {isAudioOpen && currentChapter.audioUrl && (
            <div
              className={`border-t border-border/70 bg-card/85 backdrop-blur-md animate-in fade-in slide-in-from-top-1 duration-150 ${
                readingLayout === "slide" ? "pointer-events-auto" : ""
              }`}
            >
              <AudiobookBar
                key={currentChapter.id}
                audioUrl={currentChapter.audioUrl}
                totalDurationSeconds={
                  currentChapter.audioDurationSeconds || 900
                }
                activeParagraphIndex={activeParagraphIndex}
                totalParagraphs={chapterParagraphCount}
                onParagraphChange={(idx) => {
                  recordReadingActivity();
                  setActiveParagraphIndex(idx);
                  chapterSection(currentChapter.chapterNumber)
                    ?.querySelector(`[data-reader-paragraph="${idx}"]`)
                    ?.scrollIntoView({ block: "center" });
                }}
                onPlaybackStateChange={setIsAudioPlaying}
                onClose={() => {
                  setIsAudioPlaying(false);
                  setIsAudioOpen(false);
                }}
              />
            </div>
          )}
        </div>

        {/* Left Dynamic TOC Sidebar (Only rendered in Scroll Mode; hidden in Slide Mode so it never obstructs the book spread) */}
        {readingLayout === "scroll" && (
          <ReaderSidebarToc
            chapters={displayChapters}
            currentChapterNumber={activeChapterNum}
            onSelectChapter={handleSelectChapter}
          />
        )}

        {/* Centered Document Reader Canvas */}
        <main
          id="main-content"
          ref={readerCanvasRef}
          onClick={(event) => {
            if (
              readingLayout !== "scroll" ||
              typeof window === "undefined" ||
              window.innerWidth >= 768 ||
              isToolbarMenuOpen ||
              (isAuthorOrPublisher && editMode === "edit")
            ) {
              return;
            }
            const target = event.target as HTMLElement | null;
            if (
              target?.closest(
                "a, button, input, textarea, select, mark, [role='button'], summary, details",
              )
            ) {
              return;
            }
            if (window.getSelection()?.toString().trim()) {
              return;
            }
            setIsMobileChromeHidden((prev) => !prev);
          }}
          className={`w-full ${
            readingLayout === "slide"
              ? "px-0 py-0 flex min-h-0 flex-1 flex-col"
              : "mx-auto max-w-2xl sm:max-w-[700px] px-4 sm:px-6 pt-4 pb-24 sm:py-10 sm:pb-40"
          }`}
        >
          {saveError && (
            <p
              role="alert"
              className="mb-6 rounded-md border border-destructive/40 p-3 text-sm"
            >
              Posisi atau sesi belum tersimpan. Periksa koneksi lalu coba lagi.
            </p>
          )}
          {readingLayout === "scroll" ? (
            /* Continuous Scroll Mode Across All Accessible Chapters */
            <div className={isAuthorOrPublisher ? "space-y-6" : "space-y-16"}>
              {/* Header Buku (Author, Judul Besar Serif, Bab, Cover) - Sesuai SS 2 */}
              <ReaderBookHeader
                authorOrPublisher={book.author || user?.name || "Penulis"}
                title={isManuscript ? editorialTitle : book.title}
                synopsis={isManuscript ? editorialSynopsis : book.synopsis}
                canEditSynopsis={isManuscript && isAuthorOrPublisher}
                isDraftManuscript={isManuscript}
                totalChapters={displayChapters.length}
                coverUrl={
                  isManuscript
                    ? editorialCoverUrl !== undefined
                      ? editorialCoverUrl
                      : (manuscript?.coverUrl ?? null)
                    : book.coverUrl
                }
                coverColor={
                  isManuscript
                    ? editorialCoverColor || manuscript?.coverColor || "#181614"
                    : book.coverColor
                }
                publishedYear={book.publishedYear}
                genres={book.genres}
                pageCount={book.pageCount}
                isEditMode={isAuthorOrPublisher && editMode === "edit"}
                onTitleChange={handleEditorialTitleChange}
                onSynopsisChange={handleEditorialSynopsisChange}
                onCoverUrlChange={handleEditorialCoverUrlChange}
                onCoverColorChange={handleEditorialCoverColorChange}
                onCoverModalClose={() => {
                  if (isAuthorOrPublisher && editMode === "edit") {
                    void handleSaveDraft();
                  }
                }}
              />

              {/* JIKA AUTHOR / PUBLISHER: RENDER TIPTAP WYSIWYG KANVAS (EDIT ATAU PREVIEW) */}
              {isAuthorOrPublisher ? (
                <>
                  {previewLockNote && (
                    <div
                      role="status"
                      className="flex items-center gap-2 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-2.5 text-xs font-mono text-[var(--color-muted)]"
                    >
                      <Unlock
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{previewLockNote}</span>
                    </div>
                  )}

                  {isLockedEditorialPreview ? (
                    <div className="space-y-8">
                      <div
                        data-preview-fade="true"
                        className="tiptap-editorial-canvas is-preview-reading-mode relative font-serif text-[18px] leading-[1.85] text-justify select-text"
                      >
                        <LockedPreviewEditorContent
                          doc={lockedPreviewSlice.slicedDoc}
                        />
                      </div>

                      <section
                        ref={paywallRef}
                        tabIndex={-1}
                        aria-labelledby="editorial-preview-paywall-title"
                        className="rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-6 sm:p-8 text-center space-y-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-focus)]"
                      >
                        <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-[var(--color-muted)]">
                          <Lock className="size-3" aria-hidden="true" />
                          <span>Simulasi Pembaca Terkunci</span>
                        </div>

                        <h2
                          id="editorial-preview-paywall-title"
                          className="font-serif text-2xl sm:text-3xl font-bold text-[var(--color-ink)]"
                        >
                          Akhir Cuplikan Gratis
                        </h2>

                        <p className="mx-auto max-w-md text-sm leading-relaxed text-[var(--color-ink-2)]">
                          {effectiveManuscriptPolicy === "single_purchase"
                            ? "Chapter selanjutnya terkunci bagi pembaca yang belum membeli buku digital ini."
                            : "Chapter selanjutnya terkunci. Pembaca perlu berlangganan Nakama untuk membaca seluruh isi buku."}
                        </p>

                        <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
                          {effectiveManuscriptPolicy === "single_purchase" ? (
                            <span className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--color-accent)] px-6 text-xs font-semibold text-[var(--color-accent-ink)]">
                              Beli Buku Digital — Rp
                              {(
                                manuscript?.proposedDigitalPriceIdr ??
                                book.digitalPriceIdr ??
                                DEFAULT_DIGITAL_BOOK_PRICE_IDR
                              ).toLocaleString("id-ID")}
                            </span>
                          ) : (
                            <span className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--color-accent)] px-6 text-xs font-semibold text-[var(--color-accent-ink)]">
                              Langganan Nakama
                            </span>
                          )}
                        </div>
                      </section>
                    </div>
                  ) : (
                    <div
                      className={`tiptap-editorial-canvas relative font-serif text-[18px] leading-[1.85] text-justify min-h-[500px] ${
                        editMode === "preview"
                          ? "is-preview-reading-mode select-text"
                          : ""
                      }`}
                    >
                      <EditorContent editor={editor} />
                    </div>
                  )}
                </>
              ) : (
                chaptersList.map(
                  (chap: BookReaderChapterDto, chapIdx: number) => {
                    const idPars = splitParagraphs(chap.contentId);
                    const enPars = splitParagraphs(chap.contentEn);
                    const paragraphs = languageView === "en" ? enPars : idPars;
                    const highlights = allHighlights.filter(
                      (item) => item.chapterNumber === chap.chapterNumber,
                    );
                    const fadeParagraph = isPremiumPreview
                      ? paragraphs.length - 1
                      : -1;

                    return (
                      <section
                        key={chap.id}
                        id={`chapter-sec-${chap.chapterNumber}`}
                        data-chapter-number={chap.chapterNumber}
                        className="relative scroll-mt-24"
                      >
                        {/* Chapter Header or Divider (SS 4) */}
                        {chapIdx === 0 ? (
                          <header className="mb-12 text-center pb-8 border-b border-current/15">
                            <div className="text-xs font-mono uppercase tracking-[0.2em] opacity-60 mb-2">
                              CHAPTER {chap.chapterNumber}
                            </div>
                            <h1 className="font-serif text-xl sm:text-2xl font-semibold tracking-tight">
                              {chap.title}
                            </h1>
                          </header>
                        ) : (
                          /* Chapter Divider with 4 beads (SS 4) */
                          <div
                            id={`chapter-${chap.chapterNumber}`}
                            className="pt-20 pb-12 text-center select-none"
                          >
                            <div className="flex items-center justify-center gap-3 mb-8 text-current/30">
                              <div className="w-16 h-px bg-current/20" />
                              <div className="flex items-center gap-1.5">
                                <span className="size-1.5 rounded-full bg-current/40" />
                                <span className="size-2 rounded-full bg-current/70" />
                                <span className="size-2 rounded-full bg-current/70" />
                                <span className="size-1.5 rounded-full bg-current/40" />
                              </div>
                              <div className="w-16 h-px bg-current/20" />
                            </div>
                            <div className="text-xs font-mono uppercase tracking-[0.2em] opacity-60 mb-3">
                              CHAPTER {chap.chapterNumber}
                            </div>
                            <h2 className="font-serif text-xl sm:text-2xl font-semibold tracking-tight mb-3">
                              {chap.title}
                            </h2>
                          </div>
                        )}

                        {/* Paragraphs of this chapter (Pure typography, NO cards, NO wrapper boxes) */}
                        {languageView === "split" ? (
                          /* Bilingual Split View (ID left, EN right) */
                          <div className="space-y-6">
                            {idPars.map((idText, pIdx) => {
                              const enText = enPars[pIdx] || "";
                              return (
                                <div
                                  key={pIdx}
                                  data-reader-paragraph={pIdx}
                                  className="scroll-mt-28"
                                >
                                  {/* Page Divider every 3 paragraphs (SS 3) */}
                                  {pIdx > 0 && pIdx % 3 === 0 && (
                                    <div
                                      className="py-8 my-4 text-center select-none text-current/35 font-mono tracking-[0.6em] text-sm"
                                      aria-hidden="true"
                                    >
                                      ***
                                    </div>
                                  )}

                                  <div
                                    data-preview-fade={
                                      pIdx === fadeParagraph || undefined
                                    }
                                    className="grid grid-cols-1 md:grid-cols-2 gap-6 py-1 select-text"
                                  >
                                    <p
                                      className={`leading-relaxed text-justify ${fontClass}`}
                                      style={{
                                        fontSize: `${fontSize}px`,
                                        lineHeight: 1.85,
                                      }}
                                    >
                                      {renderHighlightedText(
                                        idText,
                                        highlights,
                                        handleInspectHighlight,
                                      )}
                                      <DrmStegoFingerprint
                                        fingerprint={hiddenFingerprint}
                                      />
                                    </p>
                                    <p
                                      className={`border-t md:border-t-0 md:border-l border-current/15 pt-2 md:pt-0 md:pl-6 opacity-75 italic leading-relaxed text-justify ${fontClass}`}
                                      style={{
                                        fontSize: `${fontSize - 1}px`,
                                        lineHeight: 1.8,
                                      }}
                                    >
                                      {enText}
                                    </p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          /* Single Column Clean Literary View (Default: ID) */
                          <div
                            className={`${fontClass}`}
                            style={{
                              fontSize: `${fontSize}px`,
                              lineHeight: 1.85,
                            }}
                          >
                            {splitChapterIntoPages(
                              languageView === "en"
                                ? chap.contentEn
                                : chap.contentId,
                            ).map((pg, pgIdx, allPgs) => (
                              <div key={pgIdx} className="space-y-4">
                                {pgIdx > 0 && (
                                  <div
                                    className="py-12 my-8 text-center select-none flex items-center justify-center gap-4 text-current/30"
                                    aria-hidden="true"
                                  >
                                    <div className="w-16 h-px bg-current/20" />
                                    <span className="text-xs tracking-[0.6em] opacity-60 select-none">
                                      ✦ &nbsp; ✦ &nbsp; ✦
                                    </span>
                                    <div className="w-16 h-px bg-current/20" />
                                  </div>
                                )}

                                {pg.paragraphs.map((text, localIdx) => {
                                  const pIdx =
                                    allPgs
                                      .slice(0, pgIdx)
                                      .reduce(
                                        (acc, p) => acc + p.paragraphs.length,
                                        0,
                                      ) + localIdx;
                                  return (
                                    <div
                                      key={pIdx}
                                      data-reader-paragraph={pIdx}
                                      className="scroll-mt-28"
                                    >
                                      {text.trim().startsWith("<") ? (
                                        <div
                                          className="leading-relaxed mb-6 select-text"
                                          dangerouslySetInnerHTML={{
                                            __html: sanitizeReaderHtml(text),
                                          }}
                                        />
                                      ) : (
                                        <p
                                          data-preview-fade={
                                            pIdx === fadeParagraph || undefined
                                          }
                                          className="leading-relaxed text-justify mb-6 select-text"
                                        >
                                          {renderHighlightedText(
                                            text,
                                            highlights,
                                            handleInspectHighlight,
                                          )}
                                          <DrmStegoFingerprint
                                            fingerprint={hiddenFingerprint}
                                          />
                                        </p>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            ))}
                          </div>
                        )}
                      </section>
                    );
                  },
                )
              )}

              {/* End of Reading Completion Section / Seamless Chapter Prefetch Footer */}
              {payload.hasFullAccess && hasMoreChapters && (
                <div className="pt-12 border-t border-current/10 text-center space-y-3">
                  <p className="text-xs font-mono text-muted-foreground">
                    Menyiapkan Chapter {lastLoadedChapterNum + 1} agar baca
                    tetap mengalir...
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void prefetchChapter(lastLoadedChapterNum + 1, true)
                    }
                    className="font-mono text-xs"
                  >
                    Muat Chapter {lastLoadedChapterNum + 1}
                  </Button>
                </div>
              )}

              {hasReachedBookEnd && (
                <div className="pt-16 border-t border-current/15 text-center space-y-4">
                  <p className="text-xs font-mono uppercase tracking-widest text-muted-foreground">
                    Akhir buku
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        if (isGuest) {
                          setAuthGate({
                            title: "Masuk untuk memberi ulasan & rating",
                            description:
                              "Masuk ke AnzaBook untuk meninggalkan rating dan catatan membaca bagi buku ini.",
                          });
                          return;
                        }
                        setIsRatingOpen(true);
                      }}
                      size="default"
                      className="gap-2 font-mono text-xs hover:bg-muted shadow-xs"
                    >
                      <Star className="size-4 text-amber-500" />
                      Beri Rating
                    </Button>
                    {!isGuest && (
                      <Button
                        onClick={() => void saveSession("summary", true)}
                        disabled={isSaving}
                        size="default"
                        className="gap-2 font-mono text-xs font-semibold bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-110 shadow-md"
                      >
                        <CheckCircle2 className="size-4" />
                        Selesaikan Buku
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Slide Mode (2-Page Open Book Spread on Desktop / 1-Page on Mobile) */
            <ReaderSlideView
              spreads={spreads}
              index={slideIndex}
              onMeasure={setProbe}
              onTurn={turnPage}
              onFinishSession={() => void saveSession("summary")}
              onOpenRating={() => {
                if (isGuest) {
                  setAuthGate({
                    title: "Masuk untuk memberi ulasan & rating",
                    description:
                      "Masuk ke AnzaBook untuk meninggalkan rating dan catatan membaca bagi buku ini.",
                  });
                  return;
                }
                setIsRatingOpen(true);
              }}
              fontClass={fontClass}
              fontSize={fontSize}
              coverColor={book.coverColor}
              isPremiumPreview={isPremiumPreview}
              allChapterNumbers={allChapterNumbers}
              hasFullAccess={Boolean(payload?.hasFullAccess)}
              previewEndBanner={
                !payload.hasFullAccess ? (
                  <section
                    aria-labelledby="slide-preview-end"
                    className="rounded-2xl border border-[var(--color-rule)] bg-card/95 backdrop-blur-md p-4 sm:p-5 text-center shadow-lg space-y-2.5"
                  >
                    <p className="font-mono text-[11px] font-semibold tracking-widest uppercase text-muted-foreground">
                      Akhir Cuplikan
                    </p>
                    <h2
                      id="slide-preview-end"
                      className="font-serif text-lg sm:text-xl font-bold text-foreground"
                    >
                      {book.digitalPolicy === "free_open"
                        ? "Lanjutkan membaca gratis sampai tamat"
                        : book.digitalPolicy === "single_purchase"
                          ? "Buka seluruh bab buku digital ini"
                          : "Lanjutkan membaca dengan Nakama Club"}
                    </h2>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {book.digitalPolicy === "free_open"
                        ? "Masuk atau daftar akun AnzaBook gratis untuk melanjutkan ke bab berikutnya."
                        : book.digitalPolicy === "single_purchase"
                          ? "Beli akses penuh buku digital ini untuk membaca seluruh bab hingga tuntas."
                          : "Aktifkan langganan Nakama untuk membuka koleksi buku Premium ini."}
                    </p>
                    <div className="pt-1">
                      {isGuest ? (
                        <Button
                          type="button"
                          size="sm"
                          className="min-h-10"
                          onClick={() =>
                            setAuthGate(
                              book.digitalPolicy === "free_open"
                                ? {
                                    title:
                                      "Masuk untuk membaca gratis sampai tamat",
                                    description: `Masuk atau daftar akun AnzaBook gratis untuk melanjutkan membaca "${book.title}" tanpa batas cuplikan.`,
                                  }
                                : book.digitalPolicy === "single_purchase"
                                  ? {
                                      title: "Masuk untuk membeli buku digital",
                                      description: `Masuk atau daftar akun AnzaBook terlebih dahulu untuk membeli akses penuh "${book.title}".`,
                                    }
                                  : {
                                      title: "Masuk untuk berlangganan Nakama",
                                      description: `Masuk atau daftar akun AnzaBook terlebih dahulu untuk membuka "${book.title}" lewat langganan Nakama Club.`,
                                    },
                            )
                          }
                        >
                          {book.digitalPolicy === "free_open"
                            ? "Masuk atau Daftar Gratis"
                            : book.digitalPolicy === "single_purchase"
                              ? `Beli Buku Digital — Rp${(
                                  book.digitalPriceIdr ??
                                  DEFAULT_DIGITAL_BOOK_PRICE_IDR
                                ).toLocaleString("id-ID")}`
                              : "Langganan Nakama"}
                        </Button>
                      ) : (
                        <Button asChild size="sm" className="min-h-10">
                          {book.digitalPolicy === "single_purchase" ? (
                            <Link to="/books/$slug" params={{ slug }}>
                              Beli Buku Digital — Rp
                              {(
                                book.digitalPriceIdr ??
                                DEFAULT_DIGITAL_BOOK_PRICE_IDR
                              ).toLocaleString("id-ID")}
                            </Link>
                          ) : (
                            <Link
                              to="/membership"
                              search={{ book: slug }}
                              onClick={handleUpgrade}
                            >
                              Langganan Nakama
                            </Link>
                          )}
                        </Button>
                      )}
                    </div>
                  </section>
                ) : undefined
              }
              renderFragment={(fragment, chapterNumber) => (
                <>
                  {renderHighlightedText(
                    fragment.source,
                    allHighlights.filter(
                      (item) => item.chapterNumber === chapterNumber,
                    ),
                    handleInspectHighlight,
                    fragment,
                  )}
                  <DrmStegoFingerprint fingerprint={hiddenFingerprint} />
                </>
              )}
            />
          )}
          {!payload.hasFullAccess && readingLayout === "scroll" && (
            <section
              ref={paywallRef}
              tabIndex={-1}
              aria-labelledby="preview-end"
              className="mt-10 space-y-4 pt-4 text-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              <p className="font-mono text-xs font-semibold tracking-widest uppercase">
                Cuplikan
              </p>
              <h2
                id="preview-end"
                className="font-serif text-3xl font-semibold"
              >
                Akhir cuplikan
              </h2>
              <p className="mx-auto max-w-sm text-base leading-relaxed">
                {book.digitalPolicy === "free_open"
                  ? "Buku ini gratis untuk anggota AnzaBook. Masuk atau buat akun gratis untuk melanjutkan membaca seluruh chapter hingga tuntas."
                  : book.digitalPolicy === "single_purchase"
                    ? "Beli buku digital ini untuk melanjutkan membaca seluruh chapter hingga tuntas."
                    : "Jadi Nakama untuk melanjutkan buku ini dan membuka koleksi Premium."}
              </p>
              {isGuest ? (
                <Button
                  type="button"
                  size="lg"
                  className="min-h-11"
                  onClick={() =>
                    setAuthGate(
                      book.digitalPolicy === "free_open"
                        ? {
                            title: "Masuk untuk membaca gratis sampai tamat",
                            description: `Masuk atau daftar akun AnzaBook gratis untuk melanjutkan membaca "${book.title}" tanpa batas cuplikan.`,
                          }
                        : book.digitalPolicy === "single_purchase"
                          ? {
                              title: "Masuk untuk membeli buku digital",
                              description: `Masuk atau daftar akun AnzaBook terlebih dahulu untuk membeli akses penuh "${book.title}".`,
                            }
                          : {
                              title: "Masuk untuk berlangganan Nakama",
                              description: `Masuk atau daftar akun AnzaBook terlebih dahulu untuk membuka "${book.title}" lewat langganan Nakama Club.`,
                            },
                    )
                  }
                >
                  {book.digitalPolicy === "free_open"
                    ? "Masuk atau Daftar Gratis"
                    : book.digitalPolicy === "single_purchase"
                      ? `Beli Buku Digital — Rp${(
                          book.digitalPriceIdr ?? DEFAULT_DIGITAL_BOOK_PRICE_IDR
                        ).toLocaleString("id-ID")}`
                      : "Langganan Nakama"}
                </Button>
              ) : (
                <Button asChild size="lg" className="min-h-11">
                  {book.digitalPolicy === "single_purchase" ? (
                    <Link to="/books/$slug" params={{ slug }}>
                      Beli Buku Digital — Rp
                      {(
                        book.digitalPriceIdr ?? DEFAULT_DIGITAL_BOOK_PRICE_IDR
                      ).toLocaleString("id-ID")}
                    </Link>
                  ) : (
                    <Link
                      to="/membership"
                      search={{ book: slug }}
                      onClick={handleUpgrade}
                    >
                      Langganan Nakama
                    </Link>
                  )}
                </Button>
              )}
            </section>
          )}
        </main>

        {/* Floating Glossy Glassmorphism Progress Bar at Bottom (Only in Scroll Mode, hidden under Studio bottom bar) */}
        {readingLayout === "scroll" &&
          !(
            isPublisherReview &&
            isManuscript &&
            manuscript &&
            activePublisherSlug
          ) && (
            <GlossyProgressBar
              currentChapter={activeChapterNum}
              totalChapters={displayChapters.length}
              currentPercent={progressBarState.overallPercent}
              formattedPercent={progressBarState.formattedPercent}
              segments={progressBarState.segments}
              onOpenRating={() => {
                if (isGuest) {
                  setAuthGate({
                    title: "Masuk untuk memberi ulasan & rating",
                    description:
                      "Masuk ke AnzaBook untuk meninggalkan rating dan catatan membaca bagi buku ini.",
                  });
                  return;
                }
                setIsRatingOpen(true);
              }}
              hiddenOnMobile={
                isMobileChromeHidden &&
                !isToolbarMenuOpen &&
                !isAudioOpen &&
                !isHighlightsOpen &&
                !isRatingOpen &&
                !share &&
                !(isAuthorOrPublisher && editMode === "edit")
              }
            />
          )}

        {/* Book Rating & Review Dialog */}
        <RatingDialog
          isOpen={isRatingOpen}
          onClose={() => setIsRatingOpen(false)}
          bookId={book.id}
          bookTitle={book.title}
          bookSlug={slug}
        />

        {/* Floating Text Highlight Popover (Selective Text Blocking) */}
        <HighlightPopover
          containerRef={readerCanvasRef}
          onSaveHighlight={handleSaveHighlight}
        />

        {/* Highlights Notes Sidebar Drawer (Matches SS 5) */}
        <HighlightsSidebar
          isOpen={isHighlightsOpen}
          onClose={() => {
            setIsHighlightsOpen(false);
            setFocusedHighlightId(null);
          }}
          highlights={allHighlights}
          allChapters={allChapters}
          onSelectHighlight={handleSelectHighlight}
          onFlexHighlight={handleFlexHighlight}
          onDeleteHighlight={handleDeleteHighlight}
          focusedHighlightId={focusedHighlightId}
        />

        {share && (
          <BookShareDialog
            slug={slug}
            title={book.title}
            url={share.url}
            trigger={share.trigger}
            onClose={() => setShare(null)}
          />
        )}

        {/* Unified Quote Post & Share Composer */}
        {(() => {
          const hl = storyDialogData.highlight;
          const matchedChapter = hl
            ? loadedChapters.find(
                (item) => item.chapterNumber === hl.chapterNumber,
              )
            : null;
          const surroundingContext = hl
            ? extractSurroundingContext(
                matchedChapter?.contentId ?? currentChapter.contentId,
                hl.selectedText,
              )
            : null;

          return (
            <HighlightStoryDialog
              isOpen={storyDialogData.isOpen && Boolean(hl)}
              theme={theme}
              onClose={() =>
                setStoryDialogData((prev) => ({ ...prev, isOpen: false }))
              }
              highlightId={hl?.id}
              bookTitle={hl?.bookTitle ?? book.title}
              bookAuthor={book.author}
              bookSlug={slug}
              bookCoverUrl={hl?.bookCoverUrl ?? book.coverUrl}
              bookCoverColor={book.coverColor}
              chapterNumber={hl?.chapterNumber ?? activeChapterNum}
              pageNumber={hl?.pageNumber ?? activeSpread?.chapterPage}
              highlightText={hl?.selectedText ?? ""}
              color={hl?.color ?? "yellow"}
              note={hl?.note}
              surroundingContext={surroundingContext}
              isPosted={hl?.isPosted}
              postCaption={hl?.postCaption}
              postConfig={hl?.postConfig}
              readerName={user?.name ?? "Pembaca AnzaBook"}
              onPublishedChange={(result) => {
                setOptimisticHighlights((prev) =>
                  prev.map((item) =>
                    item.id === result.id
                      ? {
                          ...item,
                          isPosted: result.isPosted,
                          postCaption: result.postCaption,
                          postConfig: result.postConfig,
                        }
                      : item,
                  ),
                );
                setStoryDialogData((prev) =>
                  prev.highlight && prev.highlight.id === result.id
                    ? {
                        ...prev,
                        highlight: {
                          ...prev.highlight,
                          isPosted: result.isPosted,
                          postCaption: result.postCaption,
                          postConfig: result.postConfig,
                        },
                      }
                    : prev,
                );
              }}
            />
          );
        })()}

        <FlexReadingDialog
          isOpen={isSessionComposerOpen}
          theme={theme}
          onClose={() => {
            setIsSessionComposerOpen(false);
            handleResumeReading();
          }}
          session={createdSession}
          bookTitle={book.title}
          bookAuthor={book.author}
          bookSlug={slug}
          bookCoverUrl={book.coverUrl}
          bookCoverColor={book.coverColor}
          streakDays={sessionsData?.summary?.currentStreakDays ?? null}
          recentSessions={
            sessionsData?.data ?? (createdSession ? [createdSession] : [])
          }
          userName={user?.name ?? "Pembaca AnzaBook"}
          onPublishedChange={(result) => {
            setCreatedSession((prev) =>
              prev && prev.id === result.id
                ? {
                    ...prev,
                    isPosted: result.isPosted,
                    title: result.title,
                    note: result.note,
                    postConfig: result.postConfig,
                  }
                : prev,
            );
          }}
        />

        {/* Marginalia Comments Drawer */}
        <MarginaliaDrawer
          slug={slug}
          chapterId={
            loadedChapters.find((c) => c.chapterNumber === activeChapterNum)
              ?.id ?? currentChapter.id
          }
          paragraphIndex={marginaliaParagraph ?? 0}
          isOpen={marginaliaParagraph !== null}
          isSignedIn={!isGuest}
          onClose={() => setMarginaliaParagraph(null)}
        />

        <AuthGateDialog
          isOpen={Boolean(authGate)}
          onClose={() => setAuthGate(null)}
          title={authGate?.title}
          description={authGate?.description}
          returnTo={`/read/${slug}?chapter=${activeChapterNum}${search.highlight ? `&highlight=${encodeURIComponent(search.highlight)}` : ""}`}
        />

        {/* Author Manuscript Submission & Configuration Dialog (Author Studio ONLY) */}
        {isAuthorEditorialMode && !isPublisherStudioContext && (
          <ManuscriptConfigDialog
            isOpen={isConfigDialogOpen}
            onClose={() => setIsConfigDialogOpen(false)}
            initialData={{
              title: isManuscript ? editorialTitle : book.title,
              synopsis: isManuscript ? editorialSynopsis : book.synopsis || "",
              authorName:
                manuscript?.authorPenName ||
                manuscript?.authorName ||
                user?.name ||
                "Penulis AnzaBook",
              coverUrl: editorialCoverUrl ?? manuscript?.coverUrl ?? null,
              coverColor: editorialCoverColor || manuscript?.coverColor || null,
              chapterCount: displayChapters.length,
              hasBodyContent: hasManuscriptBodyContent(liveChapters),
              category: manuscript?.category || "",
              sourceLanguage: manuscript?.sourceLanguage || "id",
              targetAudience: manuscript?.targetAudience || "general",
              authorNotes: manuscript?.authorNotes || "",
              isbn: manuscript?.isbn || "",
              estimatedPages: manuscript?.estimatedPages || 180,
              publisherId:
                search.targetPublisherId || manuscript?.publisherId || "",
              digitalPolicy: effectiveManuscriptPolicy,
              proposedDigitalPriceIdr:
                manuscript?.proposedDigitalPriceIdr ??
                DEFAULT_DIGITAL_BOOK_PRICE_IDR,
            }}
            onSaveConfig={async (config) => {
              const saved = await handleSaveDraft();
              if (!saved) {
                throw new Error(
                  draftSaveErrorRef.current ||
                    "Gagal menyimpan isi naskah sebelum menyimpan konfigurasi.",
                );
              }
              if (isManuscript && manuscriptId) {
                await updateManuscriptMutation.mutateAsync({
                  idOrSlug: manuscriptId,
                  input: {
                    publisherId: config.publisherId || null,
                    category: config.category,
                    sourceLanguage: config.sourceLanguage,
                    targetAudience: config.targetAudience,
                    authorNotes: config.authorNotes || null,
                    isbn: config.isbn || null,
                    estimatedPages: config.estimatedPages,
                    proposedDigitalPolicy: config.digitalPolicy,
                    proposedDigitalPriceIdr:
                      config.proposedDigitalPriceIdr ?? null,
                  },
                });
                await refetchManuscript();
              }
            }}
            onSubmit={async (config) => {
              const saved = await handleSaveDraft();
              if (!saved) {
                throw new Error(
                  draftSaveErrorRef.current ||
                    "Gagal menyimpan isi naskah sebelum mengajukan naskah.",
                );
              }
              if (isManuscript && manuscriptId) {
                await updateManuscriptMutation.mutateAsync({
                  idOrSlug: manuscriptId,
                  input: {
                    publisherId: config.publisherId || null,
                    category: config.category,
                    sourceLanguage: config.sourceLanguage,
                    targetAudience: config.targetAudience,
                    authorNotes: config.authorNotes || null,
                    isbn: config.isbn || null,
                    estimatedPages: config.estimatedPages,
                    proposedDigitalPolicy: config.digitalPolicy,
                    proposedDigitalPriceIdr:
                      config.proposedDigitalPriceIdr ?? null,
                  },
                });
                await submitDraftMutation.mutateAsync({
                  idOrSlug: manuscriptId,
                  publisherId: config.publisherId || null,
                });
                setIsConfigDialogOpen(false);
                refetchManuscript();
                await navigate({
                  to: "/app",
                  search: { tab: "profile", subtab: "author_studio" },
                });
              }
            }}
            isSavingConfig={updateManuscriptMutation.isPending}
            isSubmitting={submitDraftMutation.isPending}
          />
        )}

        {/* Publisher Atomic Catalog Publish Dialog (Publisher Studio ONLY) */}
        {isPublisherStudioContext &&
          isPublisherCurator &&
          (canPublishInStudio || isPublishDialogOpen) &&
          isManuscript &&
          manuscript &&
          activePublisherSlug && (
            <PublishManuscriptDialog
              isOpen={isPublishDialogOpen}
              onClose={() => setIsPublishDialogOpen(false)}
              publisherSlug={activePublisherSlug}
              publisherName={
                managedTargetPublisher?.name ?? manuscript.publisherName
              }
              manuscript={manuscript}
              initialTitle={editorialTitle}
              initialSynopsis={editorialSynopsis}
              initialCoverUrl={editorialCoverUrl}
              initialCoverColor={editorialCoverColor}
              initialHasBodyContent={hasManuscriptBodyContent(liveChapters)}
              initialChapterCount={displayChapters.length}
              isCatalogRevision={isCatalogRevision}
              onPublished={() => {
                hasUnsavedChangesRef.current = false;
                setHasUnsavedChanges(false);
                setDraftSaveState({ status: "saved", savedAt: Date.now() });
                void refetchManuscript();
              }}
            />
          )}

        {/* Publisher Review & Catalog Revision Bar */}
        {isPublisherReview &&
          isManuscript &&
          manuscript &&
          activePublisherSlug &&
          (isCatalogRevision ? (
            <div className="fixed bottom-0 inset-x-0 z-50 bg-[var(--color-paper-2)]/95 backdrop-blur-md border-t border-[var(--color-rule)] shadow-2xl p-3 sm:px-6 text-[var(--color-ink)]">
              <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="size-2 shrink-0 rounded-full bg-[var(--color-accent)]" />
                    <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--color-muted)] font-semibold truncate">
                      Revisi Katalog · {editorialTitle || "Naskah Tanpa Judul"}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--color-ink-2)] truncate">
                    {isSavingDraft
                      ? "Menyimpan perubahan draf revisi..."
                      : hasUnsavedChanges
                        ? "Ada perubahan yang belum disimpan ke draf revisi."
                        : draftSaveState.status === "saved"
                          ? "Semua perubahan draf revisi tersimpan."
                          : "Sunting bab atau metadata lalu perbarui ke katalog tayang."}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0 justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSavingDraft}
                    onClick={() => void handleSaveDraft()}
                    className="min-h-11 px-4 text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    {isSavingDraft ? "Menyimpan..." : "Simpan Draf"}
                  </Button>
                  <Button
                    type="button"
                    disabled={isSavingDraft || !canPublishInStudio}
                    onClick={() => void handleOpenPublishDialog()}
                    className="min-h-11 px-4 text-xs font-semibold bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95 rounded-xl cursor-pointer disabled:opacity-50"
                  >
                    Perbarui ke Katalog
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="fixed bottom-0 inset-x-0 z-50 bg-[var(--color-paper-2)]/95 backdrop-blur-md border-t border-[var(--color-rule)] shadow-2xl p-3 sm:px-6 text-[var(--color-ink)]">
              <div className="max-w-5xl mx-auto space-y-2">
                {reviewError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-[var(--color-error)]/40 bg-[var(--color-error-soft)] px-3 py-1.5 text-xs"
                  >
                    {reviewError}
                  </p>
                )}

                <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
                  <div className="flex-1 w-full space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="size-2 rounded-full bg-[var(--color-accent)]" />
                      <label
                        htmlFor="studio-review-notes"
                        className="text-[11px] font-mono uppercase tracking-wider text-[var(--color-muted)] font-semibold"
                      >
                        Kurasi {managedTargetPublisher?.name || "Penerbit"}:{" "}
                        {editorialTitle || "Naskah Tanpa Judul"}
                      </label>
                    </div>
                    <input
                      id="studio-review-notes"
                      type="text"
                      value={editorialNotes}
                      onChange={(e) => {
                        latestEditorialMetaRef.current.notes = e.target.value;
                        setEditorialNotes(e.target.value);
                        if (reviewError) setReviewError(null);
                      }}
                      placeholder="Ketik catatan editorial, instruksi revisi, atau alasan penolakan..."
                      className="w-full min-h-11 text-xs bg-[var(--color-paper)] border border-[var(--color-rule)] rounded-lg px-3 py-2 outline-none focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] placeholder:text-[var(--color-muted)]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 justify-end">
                    {manuscript.status !== "in_editing" && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={reviewPublisherMutation.isPending}
                        onClick={async () => {
                          setReviewError(null);
                          try {
                            await reviewPublisherMutation.mutateAsync({
                              slug: activePublisherSlug,
                              idOrSlug: manuscriptId,
                              input: {
                                action: "start_editing",
                                notes: editorialNotes.trim() || undefined,
                              },
                            });
                            setEditMode("edit");
                            await refetchManuscript();
                          } catch (err) {
                            setReviewError(
                              err instanceof Error
                                ? err.message
                                : "Gagal memulai penyuntingan naskah.",
                            );
                          }
                        }}
                        className="min-h-11 px-3.5 text-xs font-semibold rounded-xl cursor-pointer"
                      >
                        Mulai Sunting
                      </Button>
                    )}

                    <Button
                      type="button"
                      variant="outline"
                      disabled={reviewPublisherMutation.isPending}
                      onClick={async () => {
                        const trimmed = editorialNotes.trim();
                        if (!trimmed) {
                          setReviewError(
                            "Isi catatan revisi sebelum meminta perbaikan kepada penulis.",
                          );
                          return;
                        }
                        setReviewError(null);
                        try {
                          await reviewPublisherMutation.mutateAsync({
                            slug: activePublisherSlug,
                            idOrSlug: manuscriptId,
                            input: {
                              action: "request_revision",
                              notes: trimmed,
                            },
                          });
                          await refetchManuscript();
                          void navigate({
                            to: "/p/$slug/studio",
                            params: { slug: activePublisherSlug },
                          });
                        } catch (err) {
                          setReviewError(
                            err instanceof Error
                              ? err.message
                              : "Gagal mengirim permintaan revisi.",
                          );
                        }
                      }}
                      className="min-h-11 px-3.5 text-xs font-semibold border-[var(--color-accent)]/60 bg-[var(--color-accent-soft)] text-[var(--color-ink)] rounded-xl cursor-pointer"
                    >
                      Minta Revisi
                    </Button>

                    <Button
                      type="button"
                      disabled={
                        reviewPublisherMutation.isPending ||
                        isSavingDraft ||
                        !canPublishInStudio
                      }
                      onClick={() => {
                        if (!canPublishInStudio) return;
                        void handleOpenPublishDialog();
                      }}
                      title={
                        canPublishInStudio
                          ? "Konfigurasi dan terbitkan naskah ke katalog"
                          : "Menunggu penulis mengajukan ulang setelah revisi"
                      }
                      className="min-h-11 px-4 text-xs font-semibold bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95 rounded-xl cursor-pointer disabled:opacity-50"
                    >
                      {canPublishInStudio
                        ? isSavingDraft
                          ? "Menyimpan..."
                          : "Setujui & Terbitkan"
                        : "Menunggu Revisi Penulis"}
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      disabled={reviewPublisherMutation.isPending}
                      onClick={async () => {
                        const trimmed = editorialNotes.trim();
                        if (!trimmed) {
                          setReviewError(
                            "Isi alasan penolakan sebelum menolak naskah.",
                          );
                          return;
                        }
                        setReviewError(null);
                        try {
                          await reviewPublisherMutation.mutateAsync({
                            slug: activePublisherSlug,
                            idOrSlug: manuscriptId,
                            input: {
                              action: "reject",
                              notes: trimmed,
                            },
                          });
                          await refetchManuscript();
                          void navigate({
                            to: "/p/$slug/studio",
                            params: { slug: activePublisherSlug },
                          });
                        } catch (err) {
                          setReviewError(
                            err instanceof Error
                              ? err.message
                              : "Gagal menolak naskah.",
                          );
                        }
                      }}
                      className="min-h-11 px-3.5 text-xs text-[var(--color-error)] border-[var(--color-error)]/40 hover:bg-[var(--color-error-soft)] rounded-xl cursor-pointer"
                    >
                      Tolak
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          ))}
      </div>
    </DrmShield>
  );
}
