import {
  ensureCanvasFontsReady,
  loadCanvasImage,
} from "@/features/share/card-renderer";
import {
  OG_FONT_SERIF,
  OG_HEIGHT,
  OG_WIDTH,
  drawAnzaBrandMark,
  drawClampedCanvasLines,
  drawImageCover,
  drawRoundedRectPath,
  truncateCanvasText,
} from "@/features/share/og-canvas-helpers";
import { uploadOgCardPng } from "@/features/share/og-upload";
import { ANZA_BRAND_COLORS } from "@/lib/brand-mark";

export type BookOgSource = {
  slug: string;
  title: string;
  author: string;
  coverUrl?: string | null;
  coverColor?: string | null;
};

export function drawFallbackBookCover(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  book: BookOgSource,
) {
  const paper = ANZA_BRAND_COLORS.paper;
  const ink = ANZA_BRAND_COLORS.ink;
  const accent = ANZA_BRAND_COLORS.accent;
  const cover =
    book.coverColor && /^#[0-9a-f]{6}$/i.test(book.coverColor)
      ? book.coverColor
      : "#3D3229";

  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, 8);
  ctx.clip();

  ctx.fillStyle = cover;
  ctx.fillRect(x, y, w, h);

  const grad = ctx.createLinearGradient(x, y, x + w, y);
  grad.addColorStop(0, "rgba(19,17,15,0.62)");
  grad.addColorStop(0.13, "rgba(19,17,15,0.36)");
  grad.addColorStop(1, "rgba(19,17,15,0.54)");
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  ctx.strokeStyle = "rgba(246,242,233,0.33)";
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(x + 19, y + 2);
  ctx.lineTo(x + 19, y + h - 2);
  ctx.moveTo(x + 36, y + 57);
  ctx.lineTo(x + 245, y + 57);
  ctx.moveTo(x + 36, y + 344);
  ctx.lineTo(x + 245, y + 344);
  ctx.stroke();

  // Orbital motif matching the editorial catalog cover fallback.
  ctx.strokeStyle = "rgba(246,242,233,0.66)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x + 140, y + 127, 43, 0, Math.PI * 2);
  ctx.stroke();
  ctx.save();
  ctx.translate(x + 140, y + 127);
  ctx.rotate((-28 * Math.PI) / 180);
  ctx.beginPath();
  ctx.ellipse(0, 0, 63, 23, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(x + 140, y + 127, 5, 0, Math.PI * 2);
  ctx.fill();

  drawRoundedRectPath(ctx, x + 80, y + 26, 18, 18, 4);
  ctx.fillStyle = paper;
  ctx.fill();
  drawAnzaBrandMark(ctx, x + 82.25, y + 28.25, 13.5, ink, accent);

  ctx.fillStyle = paper;
  ctx.textAlign = "center";
  ctx.font = `600 16px ${OG_FONT_SERIF}`;
  ctx.fillText("AnzaBook", x + 148, y + 41);

  ctx.font = `600 26px ${OG_FONT_SERIF}`;
  drawClampedCanvasLines(ctx, book.title, x + 140, y + 215, 210, 31, 4);

  ctx.font = `600 15px ${OG_FONT_SERIF}`;
  ctx.fillText(truncateCanvasText(ctx, book.author, 215), x + 140, y + 375);
  ctx.restore();
}

export async function renderBookOgCanvas(
  book: BookOgSource,
): Promise<HTMLCanvasElement | null> {
  if (typeof document === "undefined") return null;
  await ensureCanvasFontsReady();
  const coverImg = await loadCanvasImage(book.coverUrl);

  const canvas = document.createElement("canvas");
  canvas.width = OG_WIDTH;
  canvas.height = OG_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const paper = ANZA_BRAND_COLORS.paper;
  const ink = ANZA_BRAND_COLORS.ink;
  const rule = ANZA_BRAND_COLORS.paperRule;
  const accent = ANZA_BRAND_COLORS.accent;

  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, OG_WIDTH, OG_HEIGHT);

  ctx.strokeStyle = rule;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(68, 111);
  ctx.lineTo(1132, 111);
  ctx.moveTo(68, 524);
  ctx.lineTo(1132, 524);
  ctx.moveTo(730, 111);
  ctx.lineTo(730, 524);
  ctx.stroke();

  drawAnzaBrandMark(ctx, 66, 47, 36, ink, accent);

  ctx.fillStyle = ink;
  ctx.textAlign = "left";
  ctx.font = `600 25px ${OG_FONT_SERIF}`;
  ctx.fillText("AnzaBook", 110, 75);

  ctx.font = `600 23px ${OG_FONT_SERIF}`;
  ctx.fillText("Buku Pilihan", 68, 171);

  ctx.font = `600 50px ${OG_FONT_SERIF}`;
  drawClampedCanvasLines(ctx, book.title, 68, 257, 620, 58, 4);

  ctx.font = `600 27px ${OG_FONT_SERIF}`;
  ctx.fillText(truncateCanvasText(ctx, book.author, 620), 68, 574);

  const coverX = 804;
  const coverY = 111;
  const coverW = 275;
  const coverH = 398;

  // Hardcover shadow and page-block base.
  ctx.fillStyle = "rgba(19,17,15,0.16)";
  drawRoundedRectPath(ctx, coverX + 10, coverY + 14, 280, 412, 10);
  ctx.fill();
  ctx.fillStyle = ink;
  drawRoundedRectPath(ctx, coverX + 4, coverY + 4, 277, 407, 8);
  ctx.fill();
  ctx.fillStyle = rule;
  drawRoundedRectPath(ctx, coverX + 4, coverY + 395, 273, 12, 4);
  ctx.fill();

  if (coverImg) {
    drawImageCover(ctx, coverImg, coverX, coverY, coverW, coverH, 8);
    ctx.strokeStyle = "rgba(19,17,15,0.16)";
    ctx.lineWidth = 1.5;
    drawRoundedRectPath(ctx, coverX, coverY, coverW, coverH, 8);
    ctx.stroke();
  } else {
    drawFallbackBookCover(ctx, coverX, coverY, coverW, coverH, book);
  }

  return canvas;
}

/**
 * Generates and uploads a permanent 1200x630 book OG card on publish or edit.
 * Failures are swallowed so catalog actions never fail due to preview generation.
 */
export async function uploadBookOgCard(book: BookOgSource): Promise<void> {
  if (!book.slug) return;
  try {
    const canvas = await renderBookOgCanvas(book);
    if (!canvas) return;
    await uploadOgCardPng({
      endpoint: `/api/media/og/book/${encodeURIComponent(book.slug)}`,
      canvas,
    });
  } catch {
    // Non-blocking: preview route falls back to static brand card.
  }
}
