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
import type { CardAspect, QuoteTemplate } from "@starter/shared/types";
import { Button } from "@/components/ui/button";
import { drawFallbackBookCover } from "@/features/books/book-og-renderer";
import { useShareBook } from "@/features/books/hooks";
import { NoteComposerDialog } from "@/features/creator/components/note-composer-dialog";
import {
  CARD_DIMENSIONS,
  ensureCanvasFontsReady,
  loadCanvasImage,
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
import { useUploadMediaImage } from "@/features/social/hooks";
import {
  ANZA_ARCH_LOGO_PATHS,
  ANZA_ARCH_VIEWBOX,
  ANZA_BRAND_COLORS,
} from "@/lib/brand-mark";
import { isUsableAssetUrl } from "@/lib/media-url";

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

function drawImageCover(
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

function normalizeBookColor(raw?: string | null): string {
  return raw && /^#[0-9a-f]{6}$/i.test(raw) ? raw : "#3D3229";
}

async function renderBookShareCard(
  canvas: HTMLCanvasElement,
  params: {
    slug: string;
    title: string;
    author?: string | null;
    synopsis?: string | null;
    coverUrl?: string | null;
    coverColor?: string | null;
    genre?: string | null;
    pageCount?: number | null;
    template: ShareTemplate;
    aspect: CardAspect;
  },
  isCancelled: () => boolean,
) {
  await ensureCanvasFontsReady();
  if (isCancelled()) return;

  const coverImg = await loadCanvasImage(params.coverUrl);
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
  const safeCoverColor = normalizeBookColor(params.coverColor);
  const safeAuthor = params.author?.trim() || "Penulis AnzaBook";
  const safeSynopsis = params.synopsis?.trim() || "";

  if (isPhoto) {
    ctx.fillStyle = "#161412";
    ctx.fillRect(0, 0, width, height);
    if (coverImg) {
      ctx.save();
      try {
        ctx.filter = "blur(10px) saturate(1.08) brightness(0.82)";
      } catch {
        ctx.globalAlpha = 0.78;
      }
      drawImageCover(ctx, coverImg, -28, -28, width + 56, height + 56);
      ctx.restore();
    } else {
      ctx.fillStyle = safeCoverColor;
      ctx.fillRect(0, 0, width, height);
      drawArchWatermark(
        ctx,
        width - 420,
        height - 500,
        560,
        "rgba(255, 255, 255, 0.08)",
      );
    }
    const scrim = ctx.createLinearGradient(0, 0, 0, height);
    scrim.addColorStop(0, "rgba(19, 17, 15, 0.5)");
    scrim.addColorStop(0.45, "rgba(19, 17, 15, 0.34)");
    scrim.addColorStop(1, "rgba(19, 17, 15, 0.88)");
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

  const padX = isStory ? 92 : isPortrait ? 84 : 76;
  const innerW = width - padX * 2;
  const fgColor = isPhoto ? "#FFFFFF" : ANZA_BRAND_COLORS.ink;
  const subColor = isPhoto
    ? "rgba(255, 255, 255, 0.86)"
    : isAccent
      ? "rgba(19, 17, 15, 0.84)"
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
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = `700 22px ${FONT_MONO}`;
  ctx.fillStyle = isPhoto
    ? "rgba(255, 255, 255, 0.92)"
    : isAccent
      ? "#13110F"
      : "#B34009";
  const kickerText = (params.genre?.trim() || "Buku Pilihan").toUpperCase();
  ctx.fillText(kickerText, padX, cursorY);

  ctx.fillStyle = isPhoto
    ? "rgba(255, 255, 255, 0.28)"
    : isAccent
      ? "rgba(19, 17, 15, 0.28)"
      : ANZA_BRAND_COLORS.ink;
  ctx.fillRect(padX, cursorY + 28, innerW, isAccent ? 2 : 1.5);
  cursorY += isStory ? 84 : isPortrait ? 68 : 56;

  const bottomFooterY = height - (isStory ? 104 : 74);
  const contentTopY = cursorY;
  const contentBottomY = bottomFooterY - 46;
  const availableH = Math.max(240, contentBottomY - contentTopY);

  const isSideBySide = !isStory && !isPortrait;
  const coverW = isStory ? 490 : isPortrait ? 370 : 320;
  const coverH = Math.round(coverW * 1.44);
  const coverGap = isStory ? 64 : 44;

  const textW = isSideBySide ? innerW - coverW - 52 : innerW;
  const titleSize = isStory ? 60 : isPortrait ? 48 : 46;
  const titleLineH = Math.round(titleSize * 1.2);
  ctx.font = `700 ${titleSize}px ${FONT_SERIF}`;
  const titleLines = wrapLines(
    ctx,
    params.title || "Buku AnzaBook",
    textW,
    isSideBySide ? 3 : 2,
  );

  const authorSize = isStory ? 31 : 27;
  const authorLineH = Math.round(authorSize * 1.5);
  ctx.font = `600 ${authorSize}px ${FONT_SANS}`;
  const authorLine = wrapLines(ctx, safeAuthor, textW, 1)[0] ?? safeAuthor;

  const titleToAuthorGap = 14;
  const authorToSynopsisGap = 20;
  const baseTextH =
    titleLines.length * titleLineH + titleToAuthorGap + authorLineH;

  let synopsisSize = isStory ? 30 : 26;
  let synopsisLineH = Math.round(synopsisSize * 1.48);
  let synopsisLines: string[] = [];
  if (safeSynopsis) {
    const maxHeightForSynopsis = isSideBySide
      ? availableH - baseTextH - authorToSynopsisGap
      : availableH - coverH - coverGap - baseTextH - authorToSynopsisGap;
    const maxSynopsisLines = Math.max(
      1,
      Math.min(
        isStory ? 8 : isPortrait ? 5 : 6,
        Math.floor(maxHeightForSynopsis / synopsisLineH),
      ),
    );
    if (maxHeightForSynopsis >= synopsisLineH) {
      ctx.font = `400 ${synopsisSize}px ${FONT_SANS}`;
      synopsisLines = wrapLines(ctx, safeSynopsis, textW, maxSynopsisLines);
    }
  } else {
    synopsisSize = 0;
    synopsisLineH = 0;
  }

  const textBlockH =
    baseTextH +
    (synopsisLines.length > 0
      ? authorToSynopsisGap + synopsisLines.length * synopsisLineH
      : 0);
  const totalBlockH = isSideBySide
    ? Math.max(coverH, textBlockH)
    : coverH + coverGap + textBlockH;

  // Vertically center the whole composition inside every aspect ratio.
  const blockStartY =
    contentTopY + Math.max(0, Math.round((availableH - totalBlockH) / 2));

  const coverX = isSideBySide ? padX : (width - coverW) / 2;
  const coverY = isSideBySide
    ? blockStartY + Math.max(0, Math.round((totalBlockH - coverH) / 2))
    : blockStartY;

  ctx.save();
  ctx.shadowColor = "rgba(19, 17, 15, 0.34)";
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 16;
  drawRoundedRect(ctx, coverX, coverY, coverW, coverH, 14);
  ctx.fillStyle = safeCoverColor;
  ctx.fill();
  ctx.restore();

  if (coverImg) {
    ctx.save();
    drawRoundedRect(ctx, coverX, coverY, coverW, coverH, 14);
    ctx.clip();
    drawImageCover(ctx, coverImg, coverX, coverY, coverW, coverH);
    ctx.restore();
    ctx.save();
    drawRoundedRect(ctx, coverX, coverY, coverW, coverH, 14);
    ctx.strokeStyle = isPhoto
      ? "rgba(255, 255, 255, 0.24)"
      : "rgba(19, 17, 15, 0.16)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  } else {
    // Scale the 275x398 procedural cover coordinates so spine, motif, and text stay centered.
    ctx.save();
    ctx.translate(coverX, coverY);
    ctx.scale(coverW / 275, coverH / 398);
    drawFallbackBookCover(ctx, 0, 0, 275, 398, {
      slug: params.slug,
      title: params.title,
      author: safeAuthor,
      coverColor: safeCoverColor,
    });
    ctx.restore();
  }

  const textX = isSideBySide ? coverX + coverW + 52 : padX;
  let textY = isSideBySide
    ? blockStartY + Math.max(0, Math.round((totalBlockH - textBlockH) / 2))
    : coverY + coverH + coverGap;

  ctx.save();
  if (isPhoto) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.4)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 2;
  }
  ctx.textAlign = isSideBySide ? "left" : "center";
  const anchorX = isSideBySide ? textX : width / 2;

  ctx.font = `700 ${titleSize}px ${FONT_SERIF}`;
  ctx.fillStyle = fgColor;
  ctx.textBaseline = "top";
  for (const line of titleLines) {
    ctx.fillText(line, anchorX, textY);
    textY += titleLineH;
  }

  textY += titleToAuthorGap;
  ctx.font = `600 ${authorSize}px ${FONT_SANS}`;
  ctx.fillStyle = subColor;
  ctx.fillText(authorLine, anchorX, textY);
  textY += authorLineH + authorToSynopsisGap;

  if (synopsisLines.length > 0) {
    ctx.font = `400 ${synopsisSize}px ${FONT_SANS}`;
    ctx.fillStyle = subColor;
    for (const line of synopsisLines) {
      ctx.fillText(line, anchorX, textY);
      textY += synopsisLineH;
    }
  }
  ctx.restore();

  // Footer with authentic AnzaBook arch mark.
  ctx.fillStyle = ruleColor;
  ctx.fillRect(padX, bottomFooterY - 22, innerW, 1.5);

  const markFg = isPhoto ? "#FFFFFF" : ANZA_BRAND_COLORS.ink;
  const markAccent = isAccent ? "#FEFDFB" : ANZA_BRAND_COLORS.accent;
  drawBrandMark(ctx, padX, bottomFooterY - 5, 34, markFg, markAccent);

  ctx.textAlign = "left";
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

export function BookShareDialog({
  bookId,
  title,
  author,
  synopsis,
  coverUrl,
  coverColor,
  genre,
  pageCount,
  slug,
  url,
  trigger,
  isSignedIn = true,
  onRequireSignIn,
  onClose,
}: {
  bookId?: string | null;
  title: string;
  author?: string | null;
  synopsis?: string | null;
  coverUrl?: string | null;
  coverColor?: string | null;
  genre?: string | null;
  pageCount?: number | null;
  slug: string;
  url: string;
  trigger: HTMLButtonElement;
  isSignedIn?: boolean;
  onRequireSignIn?: () => void;
  onClose: () => void;
}) {
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [template, setTemplate] = useState<ShareTemplate>("clean_paper");
  const [aspect, setAspect] = useState<CardAspect>("portrait");
  const [feedback, setFeedback] = useState("");
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingGagasan, setIsExportingGagasan] = useState(false);
  const [showInstagramGuide, setShowInstagramGuide] = useState(false);
  const [pendingGagasan, setPendingGagasan] = useState<{
    imageUrl: string;
    bodyText: string;
  } | null>(null);

  const shareMutation = useShareBook(slug);
  const uploadMutation = useUploadMediaImage();
  const recordBookShare = () => {
    shareMutation.mutate();
  };

  useEffect(() => {
    if (!canvasEl || pendingGagasan) return;
    let cancelled = false;
    void renderBookShareCard(
      canvasEl,
      {
        slug,
        title,
        author,
        synopsis,
        coverUrl,
        coverColor,
        genre,
        pageCount,
        template,
        aspect,
      },
      () => cancelled,
    ).catch(() => {
      if (!cancelled) {
        setFeedback("Pratinjau kartu buku gagal dimuat. Coba ulangi.");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    aspect,
    author,
    canvasEl,
    coverColor,
    coverUrl,
    genre,
    pageCount,
    pendingGagasan,
    slug,
    synopsis,
    template,
    title,
  ]);

  const shareText = useMemo(() => {
    const cleanAuthor = author?.trim();
    return cleanAuthor
      ? `${title} oleh ${cleanAuthor} di AnzaBook`
      : `${title} di AnzaBook`;
  }, [author, title]);

  const encodedUrl = encodeURIComponent(url);
  const encodedText = encodeURIComponent(shareText);
  const encodedTextAndUrl = encodeURIComponent(`${shareText}\n\n${url}`);

  if (pendingGagasan) {
    return (
      <NoteComposerDialog
        initialBodyText={pendingGagasan.bodyText}
        initialMediaUrls={[pendingGagasan.imageUrl]}
        initialQuotedBook={
          bookId && author?.trim()
            ? { id: bookId, title, author: author.trim() }
            : null
        }
        onClose={() => {
          setPendingGagasan(null);
          onClose();
        }}
      />
    );
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      recordBookShare();
      setFeedback("Tautan disalin.");
    } catch {
      input.current?.focus();
      input.current?.select();
      setFeedback("Salin tautan secara manual.");
    }
  }

  async function downloadBookCard() {
    if (!canvasEl || isExporting) return;
    setIsExporting(true);
    setShowInstagramGuide(false);
    try {
      const filename = sanitizeShareFilename("buku", slug, aspect);
      await downloadCanvasPng(canvasEl, filename);
      recordBookShare();
      setFeedback("Kartu gambar buku berhasil diunduh.");
    } catch {
      setFeedback("Gagal mengunduh gambar buku. Coba lagi.");
    } finally {
      setIsExporting(false);
    }
  }

  async function shareToInstagram() {
    if (!canvasEl || isExporting) return;
    setIsExporting(true);
    try {
      void copyTextSilently(url);
      const filename = sanitizeShareFilename("buku", slug, aspect);
      const result = await shareCanvasNative({
        canvas: canvasEl,
        filename,
        title,
        text: `${shareText}\n\n${url}`,
        url,
      });
      if (result === "shared") {
        recordBookShare();
        setShowInstagramGuide(false);
        setFeedback(
          "Kartu dikirim & link buku disalin. Tempel stiker Tautan di Story Instagram.",
        );
      } else if (result === "unsupported") {
        await downloadCanvasPng(canvasEl, filename);
        recordBookShare();
        setShowInstagramGuide(true);
        setFeedback(
          "Kartu PNG buku diunduh & tautan disalin. Unggah ke Story lalu tempel tautannya.",
        );
      }
    } catch {
      setFeedback("Gagal menyiapkan gambar buku untuk Instagram. Coba lagi.");
    } finally {
      setIsExporting(false);
    }
  }

  async function exportToGagasan() {
    if (!isSignedIn) {
      onRequireSignIn?.();
      return;
    }
    if (!canvasEl || isExportingGagasan) return;
    setIsExportingGagasan(true);
    setFeedback("");
    try {
      const blob = await canvasToPngBlob(canvasEl);
      const filename = sanitizeShareFilename("buku", slug, aspect);
      const file = new File([blob], filename, { type: "image/png" });
      const uploaded = await uploadMutation.mutateAsync(file);
      const cleanAuthor = author?.trim();
      setPendingGagasan({
        imageUrl: uploaded.url,
        bodyText: cleanAuthor
          ? `${title} oleh ${cleanAuthor}\n/books/${encodeURIComponent(slug)}\n\n`
          : `${title}\n/books/${encodeURIComponent(slug)}\n\n`,
      });
    } catch {
      setFeedback("Gagal mengekspor kartu buku ke Cerita baru. Coba lagi.");
    } finally {
      setIsExportingGagasan(false);
    }
  }

  async function shareLink() {
    try {
      await navigator.share({ title, text: shareText, url });
      recordBookShare();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setFeedback("Pilih aplikasi di atas atau salin tautannya.");
      }
    }
  }

  const previewClass =
    aspect === "story"
      ? "mx-auto max-h-[360px] w-auto max-w-full aspect-[9/16]"
      : aspect === "portrait"
        ? "mx-auto max-h-[360px] w-auto max-w-full aspect-[4/5]"
        : "mx-auto max-h-[320px] w-auto max-w-full aspect-square";

  const hasUploadedCover = isUsableAssetUrl(coverUrl);
  const safeCoverColor = normalizeBookColor(coverColor);

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]" />
        <Dialog.Content
          data-lenis-prevent=""
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            trigger.focus();
          }}
          className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto overscroll-contain touch-pan-y rounded-xl border border-border bg-card p-4 text-card-foreground shadow-xl sm:p-6"
        >
          <div className="mb-4 flex items-center justify-between gap-4">
            <Dialog.Title className="font-serif text-xl font-semibold">
              Bagikan buku
            </Dialog.Title>
            <Dialog.Close asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-11"
                aria-label="Tutup dialog bagikan buku"
              >
                <X />
              </Button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">
            Buat kartu gambar dan bagikan buku {title} beserta sampul, penulis,
            dan sinopsisnya.
          </Dialog.Description>

          <div className="rounded-xl border border-border bg-muted/40 p-3">
            <canvas
              ref={setCanvasEl}
              aria-label={`Pratinjau kartu buku ${title}`}
              className={`block rounded-lg shadow-md bg-[var(--color-paper)] object-contain ${previewClass}`}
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
                              backgroundColor: safeCoverColor,
                              backgroundImage: hasUploadedCover
                                ? `linear-gradient(rgba(19,17,15,0.22), rgba(19,17,15,0.42)), url(${coverUrl})`
                                : undefined,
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
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button
              type="button"
              variant="outline"
              disabled={isExportingGagasan || isExporting}
              onClick={() => void exportToGagasan()}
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
              onClick={() => void downloadBookCard()}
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
              onClick={() => void copyLink()}
              aria-label="Salin tautan buku"
              title="Salin tautan"
              className="inline-flex size-11 flex-1 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-foreground hover:bg-muted cursor-pointer"
            >
              <Link2 className="size-4" aria-hidden="true" />
            </button>
            <a
              href={`https://x.com/intent/post?text=${encodedText}&url=${encodedUrl}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={recordBookShare}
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
              onClick={recordBookShare}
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
              onClick={recordBookShare}
              aria-label="Bagikan ke WhatsApp"
              title="WhatsApp"
              className="inline-flex size-11 flex-1 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-foreground hover:bg-muted"
            >
              <MessageCircle className="size-4" aria-hidden="true" />
            </a>
            <a
              href={`https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={recordBookShare}
              aria-label="Bagikan ke Telegram"
              title="Telegram"
              className="inline-flex size-11 flex-1 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-foreground hover:bg-muted"
            >
              <Send className="size-4" aria-hidden="true" />
            </a>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => void shareToInstagram()}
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
                PNG kartu buku sudah diunduh. Unggah ke Story lewat Instagram
                atau buka dari HP untuk kirim langsung ke IG Story.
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

          <input
            ref={input}
            value={url}
            readOnly
            aria-label="Tautan buku"
            className="sr-only"
          />

          {typeof navigator !== "undefined" &&
            (canShareFilesNatively() ||
              typeof navigator.share === "function") && (
              <Button
                variant="ghost"
                className="mt-2 min-h-11 w-full"
                onClick={() => void shareLink()}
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
