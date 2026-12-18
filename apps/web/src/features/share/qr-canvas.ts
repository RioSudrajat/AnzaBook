import { encode } from "uqr";

export type QrBadgeOptions = {
  foreground?: string;
  background?: string;
  borderColor?: string;
  quietZoneModules?: number;
  radius?: number;
};

/**
 * Draws a crisp, high-contrast scannable QR badge onto a 2D canvas.
 * Defaults to dark ink on crisp paper white so scanning works reliably on any card theme.
 */
export function drawQrCodeToCanvas(
  ctx: CanvasRenderingContext2D,
  url: string,
  x: number,
  y: number,
  boxSize: number,
  options?: QrBadgeOptions,
): void {
  const cleanUrl = url.trim();
  if (!cleanUrl || boxSize <= 0) return;

  let encoded: ReturnType<typeof encode>;
  try {
    encoded = encode(cleanUrl, { ecc: "M" });
  } catch {
    return;
  }

  const matrix = encoded.data;
  const count = encoded.size;
  if (!count || matrix.length === 0) return;

  const fg = options?.foreground ?? "#13110F";
  const bg = options?.background ?? "#FFFFFF";
  const border = options?.borderColor ?? "rgba(19, 17, 15, 0.14)";
  const quiet = options?.quietZoneModules ?? 2;
  const radius = options?.radius ?? 12;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, boxSize, boxSize, radius);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const totalModules = count + quiet * 2;
  const padding = 6;
  const innerSize = Math.max(8, boxSize - padding * 2);
  const moduleSize = innerSize / totalModules;
  const originX = x + padding + quiet * moduleSize;
  const originY = y + padding + quiet * moduleSize;

  ctx.fillStyle = fg;
  for (let row = 0; row < count; row++) {
    const rowData = matrix[row];
    if (!rowData) continue;
    for (let col = 0; col < count; col++) {
      if (!rowData[col]) continue;
      // Overlap slightly (+0.35px) to avoid subpixel hairline seams on scaled previews.
      ctx.fillRect(
        originX + col * moduleSize,
        originY + row * moduleSize,
        moduleSize + 0.35,
        moduleSize + 0.35,
      );
    }
  }
  ctx.restore();
}
