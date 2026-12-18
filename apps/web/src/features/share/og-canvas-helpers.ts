import {
  ANZA_ARCH_LOGO_PATHS,
  ANZA_ARCH_VIEWBOX,
  ANZA_BRAND_COLORS,
} from "@/lib/brand-mark";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
export const OG_FONT_SERIF = '"Literata", Georgia, serif';
export const OG_FONT_SANS =
  '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
export const OG_FONT_MONO = '"Red Hat Mono", ui-monospace, monospace';

export function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius = 0,
) {
  const srcRatio = img.naturalWidth / img.naturalHeight;
  const dstRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (srcRatio > dstRatio) {
    sw = img.naturalHeight * dstRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / dstRatio;
    sy = (img.naturalHeight - sh) / 2;
  }

  ctx.save();
  if (radius > 0) {
    drawRoundedRectPath(ctx, x, y, w, h, radius);
    ctx.clip();
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  ctx.restore();
}

export function drawAnzaBrandMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  foregroundColor: string,
  accentColor: string = ANZA_BRAND_COLORS.accent,
) {
  const viewBoxSize = Number(ANZA_ARCH_VIEWBOX.split(" ")[2] ?? "48") || 48;
  const scale = size / viewBoxSize;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  if (typeof Path2D !== "undefined") {
    ctx.fillStyle = foregroundColor;
    ctx.fill(new Path2D(ANZA_ARCH_LOGO_PATHS.leftSweep));
    ctx.fillStyle = accentColor;
    ctx.fill(new Path2D(ANZA_ARCH_LOGO_PATHS.innerFold));
    ctx.fillStyle = foregroundColor;
    ctx.fill(new Path2D(ANZA_ARCH_LOGO_PATHS.rightWing));
  } else {
    ctx.fillStyle = accentColor;
    ctx.fillRect(0, 0, viewBoxSize, viewBoxSize);
  }
  ctx.restore();
}

export function truncateCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  let candidate = clean;
  while (
    candidate.length > 1 &&
    ctx.measureText(`${candidate}...`).width > maxWidth
  ) {
    candidate = candidate.slice(0, -1).trimEnd();
  }
  return `${candidate}...`;
}

export function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    if (ctx.measureText(word).width <= maxWidth) {
      current = word;
      continue;
    }
    let chunk = "";
    for (const char of word) {
      if (ctx.measureText(chunk + char).width > maxWidth && chunk) {
        lines.push(chunk);
        chunk = char;
      } else {
        chunk += char;
      }
    }
    current = chunk;
  }

  if (current) lines.push(current);
  return lines;
}

export function drawClampedCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  startY: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
): number {
  const raw = wrapCanvasLines(ctx, text, maxWidth);
  const visible = raw.slice(0, maxLines);
  if (raw.length > maxLines && visible.length > 0) {
    visible[visible.length - 1] = truncateCanvasText(
      ctx,
      `${visible[visible.length - 1] ?? ""}...`,
      maxWidth,
    );
  }
  let y = startY;
  for (const line of visible) {
    ctx.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}
