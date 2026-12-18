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
import {
  formatEventShareSchedule,
  getEventShareHostLine,
  getEventShareWorkLine,
  getEventTypeLabel,
  getSafeEventShareLocation,
  resolveEventSharePalette,
  type EventShareSource,
} from "./event-share";

export async function renderEventOgCanvas(
  event: EventShareSource,
): Promise<HTMLCanvasElement | null> {
  if (typeof document === "undefined") return null;
  await ensureCanvasFontsReady();
  const coverImg = await loadCanvasImage(event.coverUrl);

  const canvas = document.createElement("canvas");
  canvas.width = OG_WIDTH;
  canvas.height = OG_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const palette = resolveEventSharePalette(event.themePreset);
  const schedule = formatEventShareSchedule(event.startsAt, event.endsAt);
  const location = getSafeEventShareLocation(event);
  const hostLine = getEventShareHostLine(event);
  const workLine = getEventShareWorkLine(event);
  const typeLabel = getEventTypeLabel(event.eventType);

  const seatSummary = event.capacity
    ? `${event.attendeeCount}/${event.capacity} kursi terisi`
    : event.attendeeCount > 0
      ? `${event.attendeeCount} peserta terdaftar`
      : "Pendaftaran Terbuka";

  ctx.fillStyle = palette.pageBg;
  ctx.fillRect(0, 0, OG_WIDTH, OG_HEIGHT);

  drawRoundedRectPath(ctx, 34, 34, 1132, 562, 22);
  ctx.fillStyle = palette.sheetBg;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(68, 112);
  ctx.lineTo(774, 112);
  ctx.moveTo(68, 494);
  ctx.lineTo(774, 494);
  ctx.stroke();

  drawAnzaBrandMark(ctx, 68, 56, 35, palette.ink, palette.accent);

  ctx.textAlign = "left";
  ctx.fillStyle = palette.ink;
  ctx.font = `600 22px ${OG_FONT_SERIF}`;
  ctx.fillText("AnzaBook · Agenda Komunitas", 114, 81);

  const metaParts = [typeLabel, location.modeLabel];
  if (event.categoryTag?.trim()) {
    metaParts.push(`#${event.categoryTag.trim().slice(0, 18)}`);
  }
  ctx.fillStyle = palette.accent;
  ctx.font = `600 20px ${OG_FONT_SERIF}`;
  ctx.fillText(truncateCanvasText(ctx, metaParts.join(" · "), 700), 68, 152);

  ctx.fillStyle = palette.ink;
  ctx.font = `600 48px ${OG_FONT_SERIF}`;
  drawClampedCanvasLines(ctx, event.title, 68, 214, 700, 58, 3);

  ctx.fillStyle = palette.inkMuted;
  ctx.font = `600 21px ${OG_FONT_SERIF}`;
  ctx.fillText(
    truncateCanvasText(ctx, `Penyelenggara: ${hostLine}`, 700),
    68,
    454,
  );

  ctx.fillStyle = palette.ink;
  ctx.font = `600 21px ${OG_FONT_SERIF}`;
  ctx.fillText(truncateCanvasText(ctx, location.primaryLine, 700), 68, 534);

  if (location.secondaryLine) {
    ctx.fillStyle = palette.inkMuted;
    ctx.font = `600 16px ${OG_FONT_SERIF}`;
    ctx.fillText(truncateCanvasText(ctx, location.secondaryLine, 700), 68, 564);
  }

  // Right-hand schedule card with optional poster strip when CORS allows reading pixels.
  const cardX = 812;
  const cardY = 76;
  const cardW = 320;
  const cardH = 478;

  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 18);
  ctx.fillStyle = palette.cardBg;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  if (coverImg) {
    ctx.save();
    drawRoundedRectPath(ctx, cardX, cardY, cardW, 134, 18);
    ctx.clip();
    drawImageCover(ctx, coverImg, cardX, cardY, cardW, 134, 0);
    ctx.restore();
  }

  ctx.fillStyle = palette.accent;
  drawRoundedRectPath(ctx, cardX, cardY, cardW, 12, 6);
  ctx.fill();

  const textBaseY = coverImg ? cardY + 174 : cardY + 52;
  ctx.fillStyle = palette.accent;
  ctx.font = `600 20px ${OG_FONT_SERIF}`;
  ctx.fillText(
    `${schedule.shortMonth} ${schedule.year}`.trim(),
    840,
    textBaseY,
  );

  ctx.fillStyle = palette.ink;
  ctx.font = `600 ${coverImg ? 64 : 88}px ${OG_FONT_SERIF}`;
  ctx.fillText(schedule.dayNumber, 840, textBaseY + (coverImg ? 68 : 90));

  ctx.font = `600 24px ${OG_FONT_SERIF}`;
  ctx.fillText(schedule.weekday, 840, textBaseY + (coverImg ? 104 : 136));

  ctx.fillStyle = palette.inkMuted;
  ctx.font = `600 19px ${OG_FONT_SERIF}`;
  ctx.fillText(
    truncateCanvasText(ctx, schedule.timeRange, 264),
    840,
    textBaseY + (coverImg ? 136 : 170),
  );

  const dividerY = coverImg ? cardY + 332 : cardY + 252;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(840, dividerY);
  ctx.lineTo(1104, dividerY);
  ctx.stroke();

  const badgeY = dividerY + 22;
  drawRoundedRectPath(ctx, 840, badgeY, 112, 36, 10);
  ctx.fillStyle = palette.accent;
  ctx.fill();
  ctx.fillStyle = palette.accentInk;
  ctx.textAlign = "center";
  ctx.font = `600 17px ${OG_FONT_SERIF}`;
  ctx.fillText("Gratis", 896, badgeY + 24);
  ctx.textAlign = "left";

  if (workLine) {
    ctx.fillStyle = palette.inkMuted;
    ctx.font = `600 16px ${OG_FONT_SERIF}`;
    drawClampedCanvasLines(
      ctx,
      `Karya: ${workLine}`,
      840,
      badgeY + 72,
      264,
      21,
      2,
    );
  }

  ctx.fillStyle = palette.ink;
  ctx.font = `600 17px ${OG_FONT_SERIF}`;
  ctx.fillText(truncateCanvasText(ctx, seatSummary, 264), 840, 520);

  return canvas;
}

/**
 * Generates and uploads a 1200x630 event OG card on create or edit.
 * Failures are swallowed so event forms never fail due to preview generation.
 */
export async function uploadEventOgCard(
  event: EventShareSource,
): Promise<void> {
  if (!event.slug) return;
  try {
    const canvas = await renderEventOgCanvas(event);
    if (!canvas) return;
    await uploadOgCardPng({
      endpoint: `/api/media/og/event/${encodeURIComponent(event.slug)}`,
      canvas,
    });
  } catch {
    // Non-blocking: preview route falls back to static brand card.
  }
}
