import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Check,
  Download,
  ExternalLink,
  Link2,
  MessageCircle,
  Send,
  X,
} from "lucide-react";
import { InstagramIcon } from "./instagram-icon";
import type { CardAspect } from "@starter/shared/types";
import type { ReaderTheme } from "@/features/reader/components/reader-toolbar";
import { buildWhatsAppShareUrl } from "../card-helpers";
import {
  canShareFilesNatively,
  copyTextToClipboard,
  downloadCanvasPng,
  sanitizeShareFilename,
  shareCanvasNative,
} from "../web-share";
import { copyTextSilently } from "../native-share-helpers";

type ComposerDialogShellProps = {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  theme?: ReaderTheme;
  preview: ReactNode;
  controls: ReactNode;
};

export function ComposerDialogShell({
  isOpen,
  onClose,
  title,
  subtitle,
  theme,
  preview,
  controls,
}: ComposerDialogShellProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
      return;
    }

    if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };

    let pressedOutside = false;
    const handlePointerDown = (e: PointerEvent) => {
      if (!dialog.open) return;
      pressedOutside = isOutside(e);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (dialog.open && pressedOutside && isOutside(e)) {
        onCloseRef.current();
      }
      pressedOutside = false;
    };

    dialog.addEventListener("pointerdown", handlePointerDown);
    dialog.addEventListener("pointerup", handlePointerUp);
    return () => {
      dialog.removeEventListener("pointerdown", handlePointerDown);
      dialog.removeEventListener("pointerup", handlePointerUp);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      data-lenis-prevent=""
      data-theme={theme}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(1040px,calc(100vw-24px))] max-h-[calc(100dvh-24px)] overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y rounded-2xl border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0 text-[var(--color-ink)] shadow-2xl backdrop:bg-[rgb(19_17_15_/_0.58)] backdrop:backdrop-blur-xs open:flex open:flex-col"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3 sm:px-6 sm:py-4">
        <div className="min-w-0">
          <h2
            id={titleId}
            className="truncate font-serif text-lg font-bold tracking-tight text-[var(--color-ink)] sm:text-xl"
          >
            {title}
          </h2>
          {subtitle ? (
            <p className="truncate text-xs text-[var(--color-muted)] sm:text-sm">
              {subtitle}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup dialog"
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink-2)] transition-colors hover:bg-[var(--color-paper-3)] hover:text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col items-center justify-start rounded-xl border border-[var(--color-rule)] bg-[var(--color-paper)] p-4">
          {preview}
        </div>
        <div className="flex min-w-0 flex-col gap-5">{controls}</div>
      </div>
    </dialog>
  );
}

type CanvasPreviewFrameProps = {
  aspect: CardAspect;
  isTransparentBackground?: boolean;
  children: ReactNode;
};

export function CanvasPreviewFrame({
  aspect,
  isTransparentBackground = false,
  children,
}: CanvasPreviewFrameProps) {
  const frameClass =
    aspect === "story"
      ? "w-full max-w-[270px] sm:max-w-[300px] aspect-[9/16]"
      : aspect === "portrait"
        ? "w-full max-w-[300px] sm:max-w-[320px] aspect-[4/5]"
        : aspect === "4:3"
          ? "w-full max-w-[360px] aspect-[4/3]"
          : "w-full max-w-[340px] sm:max-w-[360px] aspect-square";

  return (
    <div className="flex w-full flex-col items-center gap-2">
      <div
        className={`relative overflow-hidden rounded-xl border border-[var(--color-rule)] shadow-md ${frameClass}`}
        style={
          isTransparentBackground
            ? {
                backgroundImage:
                  "linear-gradient(45deg, #d8d2c5 25%, transparent 25%), linear-gradient(-45deg, #d8d2c5 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #d8d2c5 75%), linear-gradient(-45deg, transparent 75%, #d8d2c5 75%)",
                backgroundSize: "20px 20px",
                backgroundPosition: "0 0, 0 10px, 10px -10px, -10px 0px",
                backgroundColor: "#efeae0",
              }
            : undefined
        }
      >
        {children}
      </div>
      <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--color-muted)]">
        {aspect === "story"
          ? "Kanvas 1080 × 1920 px (9:16)"
          : aspect === "portrait"
            ? "Kanvas 1080 × 1350 px (4:5)"
            : aspect === "4:3"
              ? "Kanvas 1440 × 1080 px (4:3)"
              : "Kanvas 1080 × 1080 px (1:1)"}
      </p>
    </div>
  );
}

type ComposerShareBarProps = {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  filenamePrefix: string;
  filenameTitle: string;
  aspect: CardAspect;
  shareTitle: string;
  shareText: string;
  shareUrl: string;
  onBeforeShare?: () => Promise<void> | void;
  onShareComplete?: () => void;
};

export function ComposerShareBar({
  canvasRef,
  filenamePrefix,
  filenameTitle,
  aspect,
  shareTitle,
  shareText,
  shareUrl,
  onBeforeShare,
  onShareComplete,
}: ComposerShareBarProps) {
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showInstagramGuide, setShowInstagramGuide] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const supportsNativeFiles =
    typeof window !== "undefined" && canShareFilesNatively();
  const shareInFlightRef = useRef(false);
  const onShareCompleteRef = useRef(onShareComplete);

  useEffect(() => {
    onShareCompleteRef.current = onShareComplete;
  }, [onShareComplete]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const handleVisibility = () => {
      if (document.visibilityState === "visible" && shareInFlightRef.current) {
        shareInFlightRef.current = false;
        onShareCompleteRef.current?.();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  const showTempFeedback = (message: string) => {
    setFeedback(message);
    window.setTimeout(() => {
      setFeedback((prev) => (prev === message ? null : prev));
    }, 4500);
  };

  const handleDownload = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isExporting) return;
    setIsExporting(true);
    setShowInstagramGuide(false);
    try {
      const filename = sanitizeShareFilename(
        filenamePrefix,
        filenameTitle,
        aspect,
      );
      await downloadCanvasPng(canvas, filename);
      showTempFeedback("PNG 1080p berhasil diunduh.");
    } catch (err) {
      showTempFeedback(
        err instanceof Error ? err.message : "Gagal mengunduh gambar PNG.",
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleNativeShare = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isExporting) return;
    setIsExporting(true);
    setShowInstagramGuide(false);
    shareInFlightRef.current = true;
    try {
      await onBeforeShare?.();
      // Auto-copy deep link upfront so author can Paste -> Link sticker in Instagram Story.
      void copyTextSilently(shareUrl);
      const filename = sanitizeShareFilename(
        filenamePrefix,
        filenameTitle,
        aspect,
      );
      const result = await shareCanvasNative({
        canvas,
        filename,
        title: shareTitle,
        text: shareText,
        url: shareUrl,
      });
      if (result === "shared") {
        shareInFlightRef.current = false;
        setShowInstagramGuide(false);
        setCopied(true);
        showTempFeedback(
          "Link deep link disalin — tempel (Paste → stiker Tautan) di Instagram Story, atau scan QR pada kartu.",
        );
        onShareCompleteRef.current?.();
      } else if (result === "unsupported") {
        shareInFlightRef.current = false;
        await downloadCanvasPng(canvas, filename);
        setCopied(true);
        setShowInstagramGuide(true);
        showTempFeedback(
          "PNG 1080p diunduh & deep link disalin — tempel stiker Tautan di Story Instagram, atau pakai QR di kartu.",
        );
      } else {
        shareInFlightRef.current = false;
      }
    } catch (err) {
      shareInFlightRef.current = false;
      showTempFeedback(
        err instanceof Error ? err.message : "Gagal membuka bagikan sistem.",
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyLink = async () => {
    const ok = await copyTextToClipboard(shareUrl);
    if (ok) {
      setCopied(true);
      showTempFeedback("Tautan disalin ke papan klip.");
      window.setTimeout(() => setCopied(false), 2200);
    } else {
      showTempFeedback("Tidak dapat mengakses papan klip pada peramban ini.");
    }
  };

  const whatsappHref = buildWhatsAppShareUrl(shareText);
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedTextOnly = encodeURIComponent(shareText);

  return (
    <div className="flex flex-col gap-2.5 border-t border-[var(--color-rule)] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleCopyLink}
          aria-label="Salin tautan"
          title={copied ? "Tautan tersalin" : "Salin tautan"}
          className="inline-flex size-11 flex-1 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink)] transition-colors hover:bg-[var(--color-paper-3)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
        >
          {copied ? (
            <Check
              className="size-4 text-[var(--color-green)]"
              aria-hidden="true"
            />
          ) : (
            <Link2 className="size-4" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={handleDownload}
          disabled={isExporting}
          aria-label="Unduh gambar PNG"
          title="Unduh PNG"
          className="inline-flex size-11 flex-1 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink)] transition-colors hover:bg-[var(--color-paper-3)] disabled:opacity-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
        >
          <Download className="size-4" aria-hidden="true" />
        </button>

        <a
          href={`https://x.com/intent/post?text=${encodedTextOnly}&url=${encodedUrl}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Bagikan ke X"
          title="X"
          className="inline-flex size-11 flex-1 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] text-xs font-bold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-paper-3)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
        >
          X
        </a>

        <a
          href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Bagikan ke Facebook"
          title="Facebook"
          className="inline-flex size-11 flex-1 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] text-xs font-bold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-paper-3)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
        >
          f
        </a>

        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Bagikan ke WhatsApp"
          title="WhatsApp"
          className="inline-flex size-11 flex-1 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink)] transition-colors hover:bg-[var(--color-paper-3)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
        >
          <MessageCircle className="size-4" aria-hidden="true" />
        </a>

        <a
          href={`https://t.me/share/url?url=${encodedUrl}&text=${encodedTextOnly}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Bagikan ke Telegram"
          title="Telegram"
          className="inline-flex size-11 flex-1 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink)] transition-colors hover:bg-[var(--color-paper-3)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
        >
          <Send className="size-4" aria-hidden="true" />
        </a>

        <button
          type="button"
          onClick={handleNativeShare}
          disabled={isExporting}
          aria-label={
            supportsNativeFiles
              ? "Bagikan ke Instagram Story"
              : "Unduh kartu untuk Instagram Story"
          }
          title="IG Story"
          className="inline-flex size-11 flex-1 items-center justify-center rounded-lg border border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-ink)] transition-colors hover:bg-[var(--color-paper-3)] disabled:opacity-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
        >
          <InstagramIcon className="size-4" aria-hidden="true" />
        </button>
      </div>

      {showInstagramGuide ? (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--color-accent)]/35 bg-[var(--color-paper)] px-3.5 py-2.5 text-xs text-[var(--color-ink-2)]">
          <p className="min-w-0 flex-1 leading-relaxed">
            Kartu PNG sudah diunduh. Di desktop, browser belum bisa membuka
            editor IG Story langsung. Unggah lewat Instagram atau buka AnzaBook
            di HP untuk kirim langsung ke IG Story.
          </p>
          <a
            href="https://www.instagram.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--color-accent)] px-3.5 text-xs font-semibold text-[var(--color-accent-ink)] hover:brightness-95 transition-[filter]"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Buka Instagram</span>
          </a>
        </div>
      ) : null}

      {feedback ? (
        <p
          role="status"
          aria-live="polite"
          className="text-xs font-medium text-[var(--color-ink-2)]"
        >
          {feedback}
        </p>
      ) : null}
    </div>
  );
}
