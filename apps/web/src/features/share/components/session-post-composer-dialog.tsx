import { useEffect, useId, useRef, useState } from "react";
import { Globe, ImagePlus, Loader2, PenLine, Trash2 } from "lucide-react";
import type {
  CardAspect,
  SessionPostConfig,
  SessionTemplate,
} from "@starter/shared/types";
import { NoteComposerDialog } from "@/features/creator/components/note-composer-dialog";
import {
  useTogglePostSession,
  useUploadMediaImage,
} from "@/features/social/hooks";
import type { ReaderTheme } from "@/features/reader/components/reader-toolbar";
import {
  buildSessionShareCaption,
  buildSharePostUrl,
  formatShareDuration,
  resolveSafeInAppSessionTemplate,
  shareTempoLabel,
  suggestSessionTitle,
} from "../card-helpers";
import { renderSessionCardToCanvas } from "../card-renderer";
import { canvasToPngBlob, sanitizeShareFilename } from "../web-share";
import {
  CanvasPreviewFrame,
  ComposerDialogShell,
  ComposerShareBar,
} from "./composer-shell";

export type SessionComposerTarget = {
  sessionId?: string | null;
  startedAt?: string | null;
  bookTitle: string;
  bookAuthor?: string | null;
  bookSlug?: string | null;
  bookCoverUrl?: string | null;
  bookCoverColor?: string | null;
  durationSec: number;
  pagesRead: number;
  avgWpm?: number | null;
  startChapterNumber?: number | null;
  endChapterNumber?: number | null;
  startProgressPercent?: number | null;
  endProgressPercent?: number | null;
  streakDays?: number | null;
  title?: string | null;
  note?: string | null;
  isPosted?: boolean;
  postConfig?: SessionPostConfig | null;
};

export type SessionPostComposerDialogProps = {
  isOpen: boolean;
  theme?: ReaderTheme;
  onClose: () => void;
  target: SessionComposerTarget | null;
  readerName: string;
  recentSessions?: ReadonlyArray<{
    createdAt?: string | null;
    startedAt?: string | null;
    endedAt?: string | null;
  }>;
  onPublishedChange?: (result: {
    id: string;
    isPosted: boolean;
    title: string | null;
    note: string | null;
    postConfig: SessionPostConfig | null;
  }) => void;
};

const SESSION_TEMPLATE_OPTIONS: Array<{
  id: SessionTemplate;
  label: string;
}> = [
  { id: "cover_trail", label: "Sampul" },
  { id: "photo_overlay", label: "Foto" },
  { id: "transparent_sticker", label: "Stiker" },
  { id: "literary_index", label: "Indeks" },
];

const SESSION_ASPECT_OPTIONS: Array<{ id: CardAspect; label: string }> = [
  { id: "story", label: "Vertikal" },
  { id: "portrait", label: "Instagram" },
  { id: "square", label: "Persegi" },
];

const DEFAULT_SESSION_CONFIG: SessionPostConfig = {
  template: "cover_trail",
  aspect: "story",
  showWpm: true,
  showDuration: true,
  showPages: true,
  stickerInk: "light",
};

export function SessionPostComposerDialog({
  isOpen,
  theme,
  onClose,
  target,
  readerName,
  recentSessions,
  onPublishedChange,
}: SessionPostComposerDialogProps) {
  const [config, setConfig] = useState<SessionPostConfig>(
    DEFAULT_SESSION_CONFIG,
  );
  const [fallbackAspect, setFallbackAspect] = useState<CardAspect>("story");
  const [pendingGagasan, setPendingGagasan] = useState<{
    imageUrl: string;
    bodyText: string;
  } | null>(null);

  if (pendingGagasan) {
    return (
      <NoteComposerDialog
        initialBodyText={pendingGagasan.bodyText}
        initialMediaUrls={[pendingGagasan.imageUrl]}
        onClose={() => {
          setPendingGagasan(null);
          onClose();
        }}
      />
    );
  }

  if (!target) {
    return (
      <ComposerDialogShell
        isOpen={isOpen}
        theme={theme}
        onClose={onClose}
        title="Bagikan Sesi Baca"
        preview={null}
        controls={null}
      />
    );
  }

  return (
    <SessionPostComposerInner
      key={`${target.sessionId ?? target.bookTitle}-${isOpen ? "open" : "closed"}`}
      isOpen={isOpen}
      theme={theme}
      onClose={onClose}
      target={target}
      readerName={readerName}
      recentSessions={recentSessions}
      initialConfig={target.postConfig ?? config}
      fallbackAspect={fallbackAspect}
      onConfigSnapshot={(next) => {
        setConfig(next);
        setFallbackAspect(next.aspect);
      }}
      onPublishedChange={onPublishedChange}
      onExportToGagasan={(draft) => setPendingGagasan(draft)}
    />
  );
}

type SessionPostComposerInnerProps = {
  isOpen: boolean;
  theme?: ReaderTheme;
  onClose: () => void;
  target: SessionComposerTarget;
  readerName: string;
  recentSessions?: ReadonlyArray<{
    createdAt?: string | null;
    startedAt?: string | null;
    endedAt?: string | null;
  }>;
  initialConfig: SessionPostConfig;
  fallbackAspect: CardAspect;
  onConfigSnapshot: (next: SessionPostConfig) => void;
  onPublishedChange?: SessionPostComposerDialogProps["onPublishedChange"];
  onExportToGagasan: (draft: { imageUrl: string; bodyText: string }) => void;
};

function SessionPostComposerInner({
  isOpen,
  theme,
  onClose,
  target,
  readerName,
  recentSessions,
  initialConfig,
  fallbackAspect,
  onConfigSnapshot,
  onPublishedChange,
  onExportToGagasan,
}: SessionPostComposerInnerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const titleInputId = useId();
  const noteInputId = useId();
  const photoInputId = useId();
  const togglePostMutation = useTogglePostSession();
  const uploadMutation = useUploadMediaImage();

  const [config, setConfig] = useState<SessionPostConfig>(() => ({
    template: initialConfig.template ?? "cover_trail",
    aspect: initialConfig.aspect ?? fallbackAspect,
    showWpm: initialConfig.showWpm ?? true,
    showDuration: initialConfig.showDuration ?? true,
    showPages: initialConfig.showPages ?? true,
    stickerInk: initialConfig.stickerInk ?? "light",
  }));
  const [includeQr, setIncludeQr] = useState(
    () => (initialConfig.aspect ?? fallbackAspect) === "story",
  );

  const [sessionTitle, setSessionTitle] = useState(() => {
    const existing = target.title?.trim();
    if (existing) return existing;
    const baseDate = target.startedAt ? new Date(target.startedAt) : new Date();
    return suggestSessionTitle(
      target.bookTitle,
      Number.isNaN(baseDate.getTime()) ? new Date() : baseDate,
    );
  });

  const [note, setNote] = useState(() => target.note ?? "");
  const [localIsPosted, setLocalIsPosted] = useState(() =>
    Boolean(target.isPosted),
  );
  const [localPhotoUrl, setLocalPhotoUrl] = useState<string | null>(null);
  const [isExportingGagasan, setIsExportingGagasan] = useState(false);
  const [publishFeedback, setPublishFeedback] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (localPhotoUrl) {
        URL.revokeObjectURL(localPhotoUrl);
      }
    };
  }, [localPhotoUrl]);

  const hasRealisticWpm =
    target.durationSec >= 20 &&
    typeof target.avgWpm === "number" &&
    target.avgWpm > 0 &&
    target.avgWpm <= 900;
  const hasProgressDelta =
    typeof target.startProgressPercent === "number" &&
    typeof target.endProgressPercent === "number" &&
    target.endProgressPercent > target.startProgressPercent;
  const hasChapterRange =
    typeof target.startChapterNumber === "number" &&
    typeof target.endChapterNumber === "number";
  const thirdMetricChipLabel = hasRealisticWpm
    ? "Kecepatan"
    : hasProgressDelta
      ? "Progres"
      : hasChapterRange
        ? "Bab"
        : null;
  const thirdMetricSummary = hasRealisticWpm
    ? `${Math.round(target.avgWpm!)} wpm (${shareTempoLabel(target.avgWpm)})`
    : hasProgressDelta
      ? `+${Math.round(target.endProgressPercent! - target.startProgressPercent!)}% progres`
      : hasChapterRange
        ? target.startChapterNumber === target.endChapterNumber
          ? `Bab ${target.endChapterNumber}`
          : `Bab ${target.startChapterNumber}–${target.endChapterNumber}`
        : null;

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://anzabook.id";
  const shareUrl = buildSharePostUrl({
    origin,
    postType: "session",
    postId: target.sessionId,
    isPosted: localIsPosted,
    bookSlug: target.bookSlug,
  });

  const updateConfig = (patch: Partial<SessionPostConfig>) => {
    const next = { ...config, ...patch };
    setConfig(next);
    if (patch.aspect !== undefined) {
      setIncludeQr(patch.aspect === "story");
    }
    onConfigSnapshot(next);
  };

  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;

    void renderSessionCardToCanvas(
      canvas,
      {
        title: sessionTitle.trim() || target.bookTitle,
        bookTitle: target.bookTitle,
        bookAuthor: target.bookAuthor,
        bookCoverUrl: target.bookCoverUrl,
        bookCoverColor: target.bookCoverColor,
        durationSec: target.durationSec,
        pagesRead: target.pagesRead,
        avgWpm: target.avgWpm,
        startChapterNumber: target.startChapterNumber,
        endChapterNumber: target.endChapterNumber,
        startProgressPercent: target.startProgressPercent,
        endProgressPercent: target.endProgressPercent,
        streakDays: target.streakDays,
        note: note.trim() || null,
        photoUrl: localPhotoUrl,
        recentSessions,
        readerName,
        config,
        includeQr,
        qrUrl: shareUrl,
      },
      { isCancelled: () => cancelled },
    );

    return () => {
      cancelled = true;
    };
  }, [
    config,
    includeQr,
    isOpen,
    localPhotoUrl,
    note,
    readerName,
    recentSessions,
    sessionTitle,
    shareUrl,
    target,
  ]);

  const tempoText =
    config.showWpm && hasRealisticWpm ? shareTempoLabel(target.avgWpm) : null;
  const shareText = buildSessionShareCaption({
    title: sessionTitle.trim() || target.bookTitle,
    bookTitle: target.bookTitle,
    durationSec: config.showDuration ? target.durationSec : null,
    pagesRead: config.showPages ? target.pagesRead : undefined,
    tempoLabel: tempoText,
    note,
    shareUrl,
  });

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setLocalPhotoUrl(objectUrl);
  };

  const handleExportToGagasan = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isExportingGagasan) return;
    setPublishError(null);
    setIsExportingGagasan(true);
    try {
      const blob = await canvasToPngBlob(canvas);
      const filename = sanitizeShareFilename(
        "sesi",
        sessionTitle.trim() || target.bookTitle,
        config.aspect,
      );
      const file = new File([blob], filename, { type: "image/png" });
      const uploaded = await uploadMutation.mutateAsync(file);
      const captionLines = [
        sessionTitle.trim() || target.bookTitle,
        note.trim() || null,
      ].filter(Boolean);
      onExportToGagasan({
        imageUrl: uploaded.url,
        bodyText: `${captionLines.join("\n")}\n`,
      });
    } catch (err) {
      setPublishError(
        err instanceof Error
          ? err.message
          : "Gagal mengekspor kartu sesi ke Cerita baru.",
      );
    } finally {
      setIsExportingGagasan(false);
    }
  };

  const handlePublish = async (nextIsPosted: boolean) => {
    if (!target.sessionId || togglePostMutation.isPending) return;
    setPublishError(null);
    setPublishFeedback(null);

    const safeInAppTemplate = resolveSafeInAppSessionTemplate(config.template);
    const persistedConfig: SessionPostConfig = {
      ...config,
      template: safeInAppTemplate,
    };

    try {
      const result = await togglePostMutation.mutateAsync({
        sessionId: target.sessionId,
        isPosted: nextIsPosted,
        title: sessionTitle.trim() || null,
        note: note.trim() || null,
        postConfig: persistedConfig,
      });
      setLocalIsPosted(result.isPosted);
      onPublishedChange?.({
        id: result.id,
        isPosted: result.isPosted,
        title: result.title,
        note: result.note,
        postConfig: result.postConfig,
      });
      setPublishFeedback(
        result.isPosted
          ? config.template === "photo_overlay"
            ? "Tayang di Feed memakai template Sampul (foto perangkatmu tetap siap diunduh)."
            : "Sesi berhasil ditayangkan ke Feed."
          : "Sesi ditarik dari Feed.",
      );
    } catch (err) {
      setPublishError(
        err instanceof Error
          ? err.message
          : "Gagal memperbarui status sesi membaca.",
      );
    }
  };

  const previewNode = (
    <CanvasPreviewFrame
      aspect={config.aspect}
      isTransparentBackground={config.template === "transparent_sticker"}
    >
      <canvas
        ref={canvasRef}
        aria-label="Pratinjau kartu sesi membaca"
        className="block h-full w-full"
      />
    </CanvasPreviewFrame>
  );

  const chipClass = (active: boolean) =>
    `min-h-9 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] ${
      active
        ? "border-foreground bg-foreground text-background"
        : "border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink-2)] hover:text-foreground hover:bg-[var(--color-paper-3)]"
    }`;

  const controlsNode = (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-muted)]">
        <span className="font-mono font-semibold text-[var(--color-ink)]">
          {formatShareDuration(target.durationSec)}
        </span>
        <span aria-hidden="true">·</span>
        <span className="font-mono font-semibold text-[var(--color-ink)]">
          {Math.max(0, Math.round(target.pagesRead))} hlm
        </span>
        {thirdMetricSummary ? (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{thirdMetricSummary}</span>
          </>
        ) : null}
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="mb-1.5 block text-xs font-medium text-[var(--color-muted)]">
            Template
          </span>
          <div className="flex flex-wrap gap-1.5">
            {SESSION_TEMPLATE_OPTIONS.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                aria-pressed={config.template === tpl.id}
                onClick={() => updateConfig({ template: tpl.id })}
                className={chipClass(config.template === tpl.id)}
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-medium text-[var(--color-muted)]">
            Rasio
          </span>
          <div className="flex flex-wrap gap-1.5">
            {SESSION_ASPECT_OPTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={config.aspect === item.id}
                onClick={() => updateConfig({ aspect: item.id })}
                className={chipClass(config.aspect === item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {config.template === "photo_overlay" ? (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] px-3.5 py-2.5">
          <div className="min-w-0">
            <label
              htmlFor={photoInputId}
              className="block text-xs font-semibold text-[var(--color-ink)]"
            >
              Foto latar
            </label>
            <p className="text-[11px] text-[var(--color-muted)]">
              Diolah di perangkatmu dan tidak diunggah ke server.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              id={photoInputId}
              type="file"
              accept="image/*"
              onChange={handlePhotoSelect}
              className="sr-only"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-paper-3)] cursor-pointer"
            >
              <ImagePlus className="size-3.5 text-[var(--color-accent)]" />
              <span>{localPhotoUrl ? "Ganti" : "Pilih Foto"}</span>
            </button>
            {localPhotoUrl ? (
              <button
                type="button"
                aria-label="Hapus foto latar"
                onClick={() => setLocalPhotoUrl(null)}
                className="inline-flex size-9 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:bg-[var(--color-paper-3)] cursor-pointer"
              >
                <Trash2 className="size-3.5" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {config.template === "transparent_sticker" ? (
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-medium text-[var(--color-muted)]">
            Tinta stiker
          </span>
          <div className="flex gap-1.5">
            {(
              [
                { id: "light", label: "Terang" },
                { id: "dark", label: "Gelap" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={(config.stickerInk ?? "light") === item.id}
                onClick={() => updateConfig({ stickerInk: item.id })}
                className={chipClass(
                  (config.stickerInk ?? "light") === item.id,
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <label
              htmlFor={titleInputId}
              className="text-xs font-medium text-[var(--color-muted)]"
            >
              Judul sesi
            </label>
            <span className="font-mono text-[11px] text-[var(--color-muted)]">
              {sessionTitle.length}/140
            </span>
          </div>
          <input
            id={titleInputId}
            type="text"
            maxLength={140}
            value={sessionTitle}
            onChange={(e) => setSessionTitle(e.target.value)}
            placeholder="Baca Malam"
            className="min-h-10 w-full rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-accent)] focus:outline-none"
          />
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <label
              htmlFor={noteInputId}
              className="text-xs font-medium text-[var(--color-muted)]"
            >
              Refleksi singkat
            </label>
            <span className="font-mono text-[11px] text-[var(--color-muted)]">
              {note.length}/500
            </span>
          </div>
          <input
            id={noteInputId}
            type="text"
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Kesan utama sesi ini..."
            className="min-h-10 w-full rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-accent)] focus:outline-none"
          />
        </div>
      </div>

      <div>
        <span className="mb-1.5 block text-xs font-medium text-[var(--color-muted)]">
          Tampilkan di kartu
        </span>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              {
                label: "Durasi",
                active: config.showDuration,
                onToggle: () =>
                  updateConfig({ showDuration: !config.showDuration }),
              },
              {
                label: "Halaman",
                active: config.showPages,
                onToggle: () => updateConfig({ showPages: !config.showPages }),
              },
              ...(thirdMetricChipLabel
                ? [
                    {
                      label: thirdMetricChipLabel,
                      active: config.showWpm,
                      onToggle: () =>
                        updateConfig({ showWpm: !config.showWpm }),
                    },
                  ]
                : []),
              {
                label: "Kode QR",
                active: includeQr,
                onToggle: () => setIncludeQr((prev) => !prev),
              },
            ] as const
          ).map((toggle) => (
            <button
              key={toggle.label}
              type="button"
              aria-pressed={toggle.active}
              onClick={toggle.onToggle}
              className={`min-h-9 rounded-full border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                toggle.active
                  ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-ink)]"
                  : "border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-muted)] hover:text-foreground"
              }`}
            >
              {toggle.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isExportingGagasan}
            onClick={() => void handleExportToGagasan()}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-4 text-sm font-semibold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-paper-3)] disabled:opacity-50 cursor-pointer"
          >
            {isExportingGagasan ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <PenLine className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Ke Cerita</span>
          </button>

          {target.sessionId ? (
            <button
              type="button"
              disabled={togglePostMutation.isPending}
              onClick={() => void handlePublish(true)}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[var(--color-accent)] px-4 text-sm font-semibold text-[var(--color-accent-ink)] transition-all hover:brightness-95 disabled:opacity-50 cursor-pointer"
            >
              {togglePostMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Globe className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{localIsPosted ? "Perbarui Feed" : "Post ke Feed"}</span>
            </button>
          ) : null}

          {target.sessionId && localIsPosted ? (
            <button
              type="button"
              disabled={togglePostMutation.isPending}
              onClick={() => void handlePublish(false)}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-semibold text-[var(--color-ink-2)] hover:bg-[var(--color-paper-3)] disabled:opacity-50 cursor-pointer"
            >
              Tarik
            </button>
          ) : null}
        </div>

        {publishError ? (
          <p role="alert" className="text-xs font-medium text-[#B91C1C]">
            {publishError}
          </p>
        ) : null}
        {publishFeedback ? (
          <p
            role="status"
            aria-live="polite"
            className="text-xs font-medium text-[#15803D]"
          >
            {publishFeedback}
          </p>
        ) : null}
      </div>

      <ComposerShareBar
        canvasRef={canvasRef}
        filenamePrefix="sesi"
        filenameTitle={sessionTitle.trim() || target.bookTitle}
        aspect={config.aspect}
        shareTitle={sessionTitle.trim() || target.bookTitle}
        shareText={shareText}
        shareUrl={shareUrl}
        onShareComplete={onClose}
      />
    </div>
  );

  return (
    <ComposerDialogShell
      isOpen={isOpen}
      theme={theme}
      onClose={onClose}
      title="Bagikan Sesi Baca"
      subtitle={`${target.bookTitle}${target.bookAuthor ? ` · ${target.bookAuthor}` : ""}`}
      preview={previewNode}
      controls={controlsNode}
    />
  );
}
