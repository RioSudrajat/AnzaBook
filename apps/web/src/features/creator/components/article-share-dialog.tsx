import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import {
  Check,
  Download,
  ExternalLink,
  Link2,
  Loader2,
  MessageCircle,
  PenLine,
  Send,
  X,
} from "lucide-react";
import type {
  CardAspect,
  HighlightColor,
  QuoteTemplate,
} from "@starter/shared/types";
import { Button } from "@/components/ui/button";
import { useUploadMediaImage } from "@/features/social/hooks";
import {
  ANZA_ARCH_LOGO_PATHS,
  ANZA_ARCH_VIEWBOX,
  ANZA_BRAND_COLORS,
} from "@/lib/brand-mark";
import {
  CARD_DIMENSIONS,
  ensureCanvasFontsReady,
  loadCanvasImage,
  renderQuoteCardToCanvas,
} from "@/features/share/card-renderer";
import { InstagramIcon } from "@/features/share/components/instagram-icon";
import { copyTextSilently } from "@/features/share/native-share-helpers";
import {
  canShareFilesNatively,
  canvasToPngBlob,
  downloadCanvasPng,
  sanitizeShareFilename,
  shareCanvasNative,
} from "@/features/share/web-share";
import { isUsableAssetUrl } from "@/lib/media-url";
import { NoteComposerDialog } from "./note-composer-dialog";

export type ArticleShareMeta = {
  id: string;
  title: string;
  excerpt?: string | null;
  coverUrl?: string | null;
  topicTag?: string | null;
  readingTimeMinutes?: number | null;
  authorName: string;
};

type ArticleShareDialogProps = {
  open: boolean;
  onClose: () => void;
  article: ArticleShareMeta;
  quote?: { text: string; color: HighlightColor } | null;
  viewerName?: string | null;
  isSignedIn?: boolean;
  onRequireSignIn?: () => void;
};

type ShareTemplate = Extract<
  QuoteTemplate,
  "photo_blur" | "accent_solid" | "clean_paper"
>;

const FONT_SERIF = '"Literata", Georgia, serif';
const FONT_SANS = '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
const FONT_MONO = '"Red Hat Mono", ui-monospace, monospace';

const TEMPLATE_SWATCHES: ReadonlyArray<{ id: ShareTemplate; label: string }> = [
  { id: "photo_blur", label: "Foto latar" },
  { id: "accent_solid", label: "Oranye AnzaBook" },
  { id: "clean_paper", label: "Kertas AnzaBook" },
];

const ASPECT_OPTIONS: ReadonlyArray<{ id: CardAspect; label: string }> = [
  { id: "story", label: "Vertikal" },
  { id: "portrait", label: "Instagram" },
  { id: "square", label: "Persegi" },
];

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i]!;
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length === maxLines - 1) {
        const rest = words.slice(i).join(" ");
        if (ctx.measureText(rest).width <= maxWidth) {
          lines.push(rest);
          return lines;
        }
        let tail = rest;
        while (
          tail.length > 1 &&
          ctx.measureText(`${tail}…`).width > maxWidth
        ) {
          tail = tail.slice(0, -1).trimEnd();
        }
        lines.push(`${tail}…`);
        return lines;
      }
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = w / h;
  let dw = w;
  let dh = h;
  let dx = x;
  let dy = y;
  if (imgRatio > boxRatio) {
    dw = h * imgRatio;
    dx = x - (dw - w) / 2;
  } else {
    dh = w / imgRatio;
    dy = y - (dh - h) / 2;
  }
  ctx.drawImage(img, dx, dy, dw, dh);
}

function drawBrandMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  foregroundColor: string,
  accentColor: string,
) {
  const viewBox = Number(ANZA_ARCH_VIEWBOX.split(" ")[2] ?? "48") || 48;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / viewBox, size / viewBox);
  ctx.fillStyle = foregroundColor;
  ctx.fill(new Path2D(ANZA_ARCH_LOGO_PATHS.leftSweep));
  ctx.fillStyle = accentColor;
  ctx.fill(new Path2D(ANZA_ARCH_LOGO_PATHS.innerFold));
  ctx.fillStyle = foregroundColor;
  ctx.fill(new Path2D(ANZA_ARCH_LOGO_PATHS.rightWing));
  ctx.restore();
}

function drawArchWatermark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
) {
  const viewBox = Number(ANZA_ARCH_VIEWBOX.split(" ")[2] ?? "48") || 48;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / viewBox, size / viewBox);
  ctx.fillStyle = color;
  ctx.fill(new Path2D(ANZA_ARCH_LOGO_PATHS.leftSweep));
  ctx.fill(new Path2D(ANZA_ARCH_LOGO_PATHS.innerFold));
  ctx.fill(new Path2D(ANZA_ARCH_LOGO_PATHS.rightWing));
  ctx.restore();
}

async function renderArticleCardToCanvas(
  canvas: HTMLCanvasElement,
  params: {
    article: ArticleShareMeta;
    template: ShareTemplate;
    aspect: CardAspect;
  },
  isCancelled: () => boolean,
) {
  await ensureCanvasFontsReady();
  if (isCancelled()) return;

  const coverImg = await loadCanvasImage(params.article.coverUrl);
  if (isCancelled()) return;

  const { width, height } = CARD_DIMENSIONS[params.aspect];
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const isStory = params.aspect === "story";
  const isPortrait = params.aspect === "portrait";
  const isPhoto = params.template === "photo_blur";
  const isAccent = params.template === "accent_solid";

  if (isPhoto) {
    ctx.fillStyle = "#161412";
    ctx.fillRect(0, 0, width, height);
    if (coverImg) {
      ctx.save();
      try {
        ctx.filter = "blur(8px) saturate(1.08) brightness(0.9)";
      } catch {
        ctx.globalAlpha = 0.85;
      }
      drawCoverImage(ctx, coverImg, -28, -28, width + 56, height + 56);
      ctx.restore();
    }
    const scrim = ctx.createLinearGradient(0, 0, 0, height);
    scrim.addColorStop(0, "rgba(19, 17, 15, 0.56)");
    scrim.addColorStop(0.36, "rgba(19, 17, 15, 0.2)");
    scrim.addColorStop(0.62, "rgba(19, 17, 15, 0.5)");
    scrim.addColorStop(1, "rgba(19, 17, 15, 0.9)");
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);
  } else if (isAccent) {
    ctx.fillStyle = ANZA_BRAND_COLORS.accent;
    ctx.fillRect(0, 0, width, height);
    drawArchWatermark(
      ctx,
      width - 390,
      height - 470,
      520,
      "rgba(255, 255, 255, 0.11)",
    );
  } else {
    ctx.fillStyle = ANZA_BRAND_COLORS.paper;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = ANZA_BRAND_COLORS.accent;
    ctx.fillRect(0, 0, width, 14);
    ctx.fillStyle = ANZA_BRAND_COLORS.paperRule;
    ctx.fillRect(58, 14, 1.5, height - 14);
    drawArchWatermark(
      ctx,
      width - 340,
      height - 410,
      440,
      "rgba(240, 106, 36, 0.06)",
    );
  }

  const padX = isStory ? 92 : isPortrait ? 86 : 80;
  const innerW = width - padX * 2;
  const fgColor = isPhoto ? "#FFFFFF" : ANZA_BRAND_COLORS.ink;
  const subColor = isPhoto
    ? "rgba(255, 255, 255, 0.84)"
    : isAccent
      ? "rgba(19, 17, 15, 0.82)"
      : "#4F4A42";
  const footerColor = isPhoto
    ? "rgba(255, 255, 255, 0.82)"
    : isAccent
      ? "#13110F"
      : "#4F4A42";
  const ruleColor = isPhoto
    ? "rgba(255, 255, 255, 0.24)"
    : isAccent
      ? "rgba(19, 17, 15, 0.22)"
      : ANZA_BRAND_COLORS.paperRule;

  let cursorY = isStory ? 116 : isPortrait ? 82 : 68;
  const kickerParts = [
    params.article.topicTag?.trim() || null,
    params.article.readingTimeMinutes && params.article.readingTimeMinutes > 0
      ? `${params.article.readingTimeMinutes} mnt baca`
      : null,
  ].filter(Boolean);
  const kickerText = kickerParts.join(" · ").toUpperCase();

  if (kickerText) {
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = `700 22px ${FONT_MONO}`;
    ctx.fillStyle = isPhoto
      ? "rgba(255, 255, 255, 0.92)"
      : isAccent
        ? "#13110F"
        : "#B34009";
    ctx.fillText(kickerText, padX, cursorY);

    ctx.fillStyle = isPhoto
      ? "rgba(255, 255, 255, 0.28)"
      : isAccent
        ? "rgba(19, 17, 15, 0.28)"
        : ANZA_BRAND_COLORS.ink;
    ctx.fillRect(padX, cursorY + 28, innerW, isAccent ? 2 : 1.5);
    cursorY += 62;
  }

  const bottomFooterY = height - (isStory ? 104 : 74);
  const authorY = bottomFooterY - 90;

  const titleSize = isPhoto
    ? isStory
      ? 72
      : isPortrait
        ? 64
        : 56
    : coverImg
      ? isStory
        ? 58
        : isPortrait
          ? 50
          : 44
      : isStory
        ? 72
        : 58;
  const titleLineH = Math.round(titleSize * 1.18);
  // Set font before measuring so wrapLines respects the actual serif/sans glyph widths.
  ctx.font = `700 ${titleSize}px ${FONT_SERIF}`;
  const titleLines = wrapLines(
    ctx,
    params.article.title || "Artikel AnzaBook",
    innerW,
    isPhoto ? 4 : coverImg ? 3 : 4,
  );
  const excerptSize = isStory ? 32 : 28;
  ctx.font = `400 ${excerptSize}px ${FONT_SANS}`;
  const excerptLines = params.article.excerpt?.trim()
    ? wrapLines(
        ctx,
        params.article.excerpt,
        innerW,
        isPhoto ? 3 : coverImg ? 3 : 4,
      )
    : [];
  const textBlockHeight =
    titleLines.length * titleLineH +
    (excerptLines.length > 0
      ? 24 + excerptLines.length * Math.round(excerptSize * 1.45)
      : 0);

  let textY: number;
  if (!isPhoto) {
    const imgH = coverImg ? (isStory ? 560 : isPortrait ? 430 : 340) : 0;
    const imgGap = coverImg ? 48 : 0;
    const totalContentH = imgH + imgGap + textBlockHeight;
    const availBottom = authorY - 36;
    const startY =
      cursorY +
      Math.max(0, Math.round((availBottom - cursorY - totalContentH) / 2));

    if (coverImg) {
      ctx.save();
      drawRoundedRect(ctx, padX, startY, innerW, imgH, 22);
      ctx.clip();
      drawCoverImage(ctx, coverImg, padX, startY, innerW, imgH);
      ctx.restore();
      ctx.save();
      drawRoundedRect(ctx, padX, startY, innerW, imgH, 22);
      ctx.strokeStyle = isAccent
        ? "rgba(19, 17, 15, 0.16)"
        : "rgba(19, 17, 15, 0.1)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
    textY = startY + imgH + imgGap;
  } else {
    textY = Math.max(cursorY + 32, authorY - 56 - textBlockHeight);
  }

  ctx.save();
  if (isPhoto) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 2;
  }
  ctx.fillStyle = fgColor;
  ctx.font = `700 ${titleSize}px ${FONT_SERIF}`;
  ctx.textBaseline = "top";
  for (const line of titleLines) {
    ctx.fillText(line, padX, textY);
    textY += titleLineH;
  }

  if (excerptLines.length > 0) {
    textY += 22;
    ctx.fillStyle = subColor;
    ctx.font = `400 ${excerptSize}px ${FONT_SANS}`;
    for (const line of excerptLines) {
      ctx.fillText(line, padX, textY);
      textY += Math.round(excerptSize * 1.45);
    }
  }
  ctx.restore();

  ctx.textBaseline = "top";
  ctx.fillStyle = fgColor;
  ctx.font = `700 28px ${FONT_SANS}`;
  ctx.fillText(
    wrapLines(ctx, params.article.authorName, innerW, 1)[0] ??
      params.article.authorName,
    padX,
    authorY,
  );

  ctx.fillStyle = ruleColor;
  ctx.fillRect(padX, bottomFooterY - 22, innerW, 1.5);

  const markFg = isPhoto ? "#FFFFFF" : ANZA_BRAND_COLORS.ink;
  const markAccent = isAccent ? "#FEFDFB" : ANZA_BRAND_COLORS.accent;
  drawBrandMark(ctx, padX, bottomFooterY - 5, 34, markFg, markAccent);

  ctx.font = `700 21px ${FONT_SANS}`;
  ctx.fillStyle = fgColor;
  ctx.textBaseline = "middle";
  ctx.fillText("AnzaBook", padX + 44, bottomFooterY + 12);

  ctx.font = `600 18px ${FONT_MONO}`;
  ctx.fillStyle = footerColor;
  ctx.textAlign = "right";
  ctx.fillText("ANZABOOK.ID", padX + innerW, bottomFooterY + 12);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
}

export function ArticleShareDialog({
  open,
  onClose,
  article,
  quote,
  viewerName,
  isSignedIn = true,
  onRequireSignIn,
}: ArticleShareDialogProps) {
  const [pendingGagasan, setPendingGagasan] = useState<{
    imageUrl: string;
    bodyText: string;
    quoteText: string | null;
  } | null>(null);

  if (pendingGagasan) {
    return (
      <NoteComposerDialog
        initialBodyText={pendingGagasan.bodyText}
        initialMediaUrls={[pendingGagasan.imageUrl]}
        initialQuoteText={pendingGagasan.quoteText}
        initialTopicTag={article.topicTag}
        sourceArticle={{ id: article.id, title: article.title }}
        onClose={() => {
          setPendingGagasan(null);
          onClose();
        }}
      />
    );
  }

  if (!open) return null;

  return (
    <ArticleShareDialogContent
      key={`${article.id}-${quote ? `quote-${quote.text.slice(0, 16)}` : "article"}`}
      article={article}
      quote={quote ?? null}
      viewerName={viewerName ?? null}
      isSignedIn={isSignedIn}
      onRequireSignIn={onRequireSignIn}
      onExportToGagasan={(draft) => setPendingGagasan(draft)}
      onClose={onClose}
    />
  );
}

function ArticleShareDialogContent({
  article,
  quote,
  viewerName,
  isSignedIn,
  onRequireSignIn,
  onExportToGagasan,
  onClose,
}: {
  article: ArticleShareMeta;
  quote: { text: string; color: HighlightColor } | null;
  viewerName: string | null;
  isSignedIn: boolean;
  onRequireSignIn?: () => void;
  onExportToGagasan: (draft: {
    imageUrl: string;
    bodyText: string;
    quoteText: string | null;
  }) => void;
  onClose: () => void;
}) {
  const isQuoteMode = Boolean(quote && quote.text.trim().length > 0);
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const uploadMutation = useUploadMediaImage();

  const [aspect, setAspect] = useState<CardAspect>("portrait");
  const [template, setTemplate] = useState<ShareTemplate>("photo_blur");
  const [alignment, setAlignment] = useState<"left" | "center">(() => {
    const words = quote?.text?.trim().split(/\s+/).filter(Boolean).length ?? 0;
    return words <= 18 ? "center" : "left";
  });
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingGagasan, setIsExportingGagasan] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [showInstagramGuide, setShowInstagramGuide] = useState(false);

  const shareUrl = useMemo(() => {
    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : "https://anzabook.id";
    return `${origin}/articles/${encodeURIComponent(article.id)}`;
  }, [article.id]);

  const shareText = useMemo(() => {
    if (isQuoteMode && quote) {
      const cleanQuote = quote.text.trim().replace(/\s+/g, " ");
      const snippet =
        cleanQuote.length > 220
          ? `${cleanQuote.slice(0, 217).trimEnd()}...`
          : cleanQuote;
      return `"${snippet}"\n\n${article.title} (${article.authorName})`;
    }
    return `${article.title} oleh ${article.authorName} di AnzaBook`;
  }, [article.authorName, article.title, isQuoteMode, quote]);

  useEffect(() => {
    if (!canvasEl) return;
    let cancelled = false;

    const run = async () => {
      try {
        if (isQuoteMode && quote) {
          await renderQuoteCardToCanvas(
            canvasEl,
            {
              quote: quote.text.trim(),
              bookTitle: article.title,
              bookAuthor: article.authorName,
              bookCoverUrl: article.coverUrl,
              highlightColor: quote.color,
              readerName: viewerName?.trim() || "Pembaca AnzaBook",
              config: {
                template,
                aspect,
                alignment,
                includeNote: false,
              },
              includeQr: false,
              qrUrl: shareUrl,
            },
            { isCancelled: () => cancelled },
          );
        } else {
          await renderArticleCardToCanvas(
            canvasEl,
            { article, template, aspect },
            () => cancelled,
          );
        }
      } catch {
        if (!cancelled) {
          setFeedback("Pratinjau gambar gagal dimuat. Coba ulangi.");
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [
    alignment,
    article,
    aspect,
    canvasEl,
    isQuoteMode,
    quote,
    shareUrl,
    template,
    viewerName,
  ]);

  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedTextAndUrl = encodeURIComponent(`${shareText}\n\n${shareUrl}`);
  const encodedTextOnly = encodeURIComponent(shareText);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setFeedback("Tautan disalin.");
    } catch {
      inputRef.current?.focus();
      inputRef.current?.select();
      setFeedback("Salin tautan secara manual.");
    }
  };

  const handleDownload = async () => {
    if (!canvasEl || isExporting) return;
    setIsExporting(true);
    setShowInstagramGuide(false);
    try {
      const filename = sanitizeShareFilename(
        isQuoteMode ? "kutipan-artikel" : "artikel",
        article.title,
        aspect,
      );
      await downloadCanvasPng(canvasEl, filename);
      setFeedback("Kartu gambar PNG berhasil diunduh.");
    } catch {
      setFeedback("Gagal mengunduh gambar. Coba lagi.");
    } finally {
      setIsExporting(false);
    }
  };

  const handleInstagram = async () => {
    if (!canvasEl || isExporting) return;
    setIsExporting(true);
    try {
      void copyTextSilently(shareUrl);
      const filename = sanitizeShareFilename(
        isQuoteMode ? "kutipan-artikel" : "artikel",
        article.title,
        aspect,
      );
      const result = await shareCanvasNative({
        canvas: canvasEl,
        filename,
        title: article.title,
        text: `${shareText}\n\n${shareUrl}`,
        url: shareUrl,
      });
      if (result === "shared") {
        setShowInstagramGuide(false);
        setFeedback(
          "Kartu dikirim & tautan disalin. Tempel stiker Tautan di Story Instagram.",
        );
      } else if (result === "unsupported") {
        await downloadCanvasPng(canvasEl, filename);
        setShowInstagramGuide(true);
        setFeedback(
          "Kartu PNG diunduh & tautan disalin. Unggah ke Story lalu tempel tautannya.",
        );
      }
    } catch {
      setFeedback("Gagal menyiapkan gambar untuk Instagram. Coba lagi.");
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportToGagasan = async () => {
    if (!isSignedIn) {
      onRequireSignIn?.();
      return;
    }
    if (!canvasEl || isExportingGagasan) return;
    setIsExportingGagasan(true);
    setFeedback("");
    try {
      const blob = await canvasToPngBlob(canvasEl);
      const filename = sanitizeShareFilename(
        isQuoteMode ? "kutipan-artikel" : "artikel",
        article.title,
        aspect,
      );
      const file = new File([blob], filename, { type: "image/png" });
      const uploaded = await uploadMutation.mutateAsync(file);
      const linkPath = `/articles/${encodeURIComponent(article.id)}`;
      const bodyText = isQuoteMode
        ? `Dari "${article.title}" (${linkPath})\n\n`
        : `${article.title} oleh ${article.authorName}\n${linkPath}\n\n`;
      onExportToGagasan({
        imageUrl: uploaded.url,
        bodyText,
        quoteText:
          isQuoteMode && quote ? quote.text.trim().slice(0, 320) : null,
      });
    } catch {
      setFeedback("Gagal mengekspor gambar ke Cerita baru. Coba lagi.");
    } finally {
      setIsExportingGagasan(false);
    }
  };

  const handleNativeLinkShare = async () => {
    try {
      await navigator.share({
        title: article.title,
        text: shareText,
        url: shareUrl,
      });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setFeedback("Pilih aplikasi di atas atau salin tautannya.");
      }
    }
  };

  const previewClass =
    aspect === "story"
      ? "mx-auto max-h-[360px] w-auto max-w-full aspect-[9/16]"
      : aspect === "portrait"
        ? "mx-auto max-h-[360px] w-auto max-w-full aspect-[4/5]"
        : "mx-auto max-h-[320px] w-auto max-w-full aspect-square";

  return (
    <Dialog.Root
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]" />
        <Dialog.Content
          data-lenis-prevent=""
          className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto overscroll-contain touch-pan-y rounded-xl border border-border bg-card p-4 text-card-foreground shadow-xl sm:p-6"
        >
          <div className="mb-4 flex items-center justify-between gap-4">
            <Dialog.Title className="font-serif text-xl font-semibold">
              {isQuoteMode ? "Bagikan kutipan" : "Bagikan artikel"}
            </Dialog.Title>
            <Dialog.Close asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-11"
                aria-label="Tutup dialog bagikan"
              >
                <X />
              </Button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">
            {isQuoteMode
              ? `Buat kartu gambar dan bagikan kutipan dari ${article.title}.`
              : `Buat kartu gambar dan bagikan artikel ${article.title}.`}
          </Dialog.Description>

          <div className="rounded-xl border border-border bg-muted/40 p-3">
            <canvas
              ref={setCanvasEl}
              aria-label={
                isQuoteMode
                  ? "Pratinjau kartu kutipan artikel"
                  : "Pratinjau kartu artikel"
              }
              className={`block rounded-lg shadow-md bg-[#1C1917] object-contain ${previewClass}`}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="mb-2 block text-xs font-medium text-muted-foreground">
                Latar belakang
              </span>
              <div className="flex items-center gap-2.5">
                {TEMPLATE_SWATCHES.map((tpl) => {
                  const active = template === tpl.id;
                  const isPhoto = tpl.id === "photo_blur";
                  const isAccent = tpl.id === "accent_solid";
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      aria-label={tpl.label}
                      aria-pressed={active}
                      title={tpl.label}
                      onClick={() => setTemplate(tpl.id)}
                      className={`relative inline-flex size-10 items-center justify-center overflow-hidden rounded-full border-2 transition-transform hover:scale-105 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] ${
                        active
                          ? "border-foreground ring-2 ring-[var(--color-accent)]/35"
                          : "border-[var(--color-rule)]"
                      }`}
                      style={
                        isPhoto
                          ? {
                              backgroundColor: "#241F1A",
                              backgroundImage: isUsableAssetUrl(
                                article.coverUrl,
                              )
                                ? `linear-gradient(rgba(19,17,15,0.22), rgba(19,17,15,0.42)), url(${article.coverUrl})`
                                : "linear-gradient(135deg, #3D3529 0%, #161412 100%)",
                              backgroundSize: "cover",
                              backgroundPosition: "center",
                            }
                          : {
                              backgroundColor: isAccent ? "#F06A24" : "#F6F2E9",
                            }
                      }
                    >
                      {active && (
                        <Check
                          className={`size-4 stroke-[2.5] ${
                            isPhoto ? "text-white" : "text-[#13110F]"
                          }`}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="mb-2 block text-xs font-medium text-muted-foreground">
                Rasio aspek
              </span>
              <div className="flex flex-wrap gap-1.5">
                {ASPECT_OPTIONS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={aspect === item.id}
                    onClick={() => setAspect(item.id)}
                    className={`min-h-10 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                      aspect === item.id
                        ? "border-foreground bg-foreground text-background"
                        : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {isQuoteMode && (
              <div>
                <span className="mb-2 block text-xs font-medium text-muted-foreground">
                  Perataan teks
                </span>
                <div className="flex gap-1.5">
                  {(
                    [
                      { id: "left", label: "Kiri" },
                      { id: "center", label: "Tengah" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={alignment === item.id}
                      onClick={() => setAlignment(item.id)}
                      className={`min-h-10 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                        alignment === item.id
                          ? "border-foreground bg-foreground text-background"
                          : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button
              type="button"
              variant="outline"
              disabled={isExportingGagasan || isExporting}
              onClick={() => void handleExportToGagasan()}
              className="min-h-11 font-semibold"
            >
              {isExportingGagasan ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <PenLine aria-hidden="true" />
              )}
              <span>Ke Cerita</span>
            </Button>
            <Button
              type="button"
              variant="default"
              disabled={isExporting || isExportingGagasan}
              onClick={() => void handleDownload()}
              className="min-h-11 bg-[var(--color-accent)] text-[var(--color-accent-ink)] hover:brightness-95 font-semibold"
            >
              {isExporting ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <Download aria-hidden="true" />
              )}
              <span>Unduh</span>
            </Button>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              aria-label="Salin tautan artikel"
              title="Salin tautan"
              className="inline-flex size-11 flex-1 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-foreground hover:bg-muted cursor-pointer"
            >
              <Link2 className="size-4" aria-hidden="true" />
            </button>
            <a
              href={`https://x.com/intent/post?text=${encodedTextOnly}&url=${encodedUrl}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Bagikan ke X"
              title="X"
              className="inline-flex size-11 flex-1 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-xs font-bold text-foreground hover:bg-muted"
            >
              X
            </a>
            <a
              href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Bagikan ke Facebook"
              title="Facebook"
              className="inline-flex size-11 flex-1 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-xs font-bold text-foreground hover:bg-muted"
            >
              f
            </a>
            <a
              href={`https://wa.me/?text=${encodedTextAndUrl}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Bagikan ke WhatsApp"
              title="WhatsApp"
              className="inline-flex size-11 flex-1 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-foreground hover:bg-muted"
            >
              <MessageCircle className="size-4" aria-hidden="true" />
            </a>
            <a
              href={`https://t.me/share/url?url=${encodedUrl}&text=${encodedTextOnly}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Bagikan ke Telegram"
              title="Telegram"
              className="inline-flex size-11 flex-1 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-foreground hover:bg-muted"
            >
              <Send className="size-4" aria-hidden="true" />
            </a>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => void handleInstagram()}
              aria-label="Bagikan ke Instagram Story"
              title="IG Story"
              className="inline-flex size-11 flex-1 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
            >
              <InstagramIcon className="size-4" aria-hidden="true" />
            </button>
          </div>

          {showInstagramGuide && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--color-accent)]/35 bg-muted/50 px-3 py-2.5 text-xs text-foreground/90">
              <span className="min-w-0 flex-1">
                PNG sudah diunduh. Unggah ke Story lewat Instagram atau buka di
                HP untuk kirim langsung.
              </span>
              <a
                href="https://www.instagram.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-md bg-[var(--color-accent)] px-3 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95"
              >
                <ExternalLink className="size-3.5" aria-hidden="true" />
                <span>Buka Instagram</span>
              </a>
            </div>
          )}

          {typeof navigator !== "undefined" &&
            (canShareFilesNatively() ||
              typeof navigator.share === "function") && (
              <Button
                variant="ghost"
                className="mt-2 min-h-11 w-full"
                onClick={() => void handleNativeLinkShare()}
              >
                <ExternalLink aria-hidden="true" />
                Aplikasi lain
              </Button>
            )}

          {feedback && (
            <p role="status" className="mt-2 text-sm text-muted-foreground">
              {feedback}
            </p>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
