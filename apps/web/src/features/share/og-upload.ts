import { API_URL } from "@/lib/env";

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

function buildOgCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const targetWidth = 1200;
  const targetHeight = 630;
  const out = document.createElement("canvas");
  out.width = targetWidth;
  out.height = targetHeight;
  const ctx = out.getContext("2d");
  if (!ctx) return source;

  ctx.fillStyle = "#F6F2E9";
  ctx.fillRect(0, 0, targetWidth, targetHeight);

  const scale = Math.min(
    targetWidth / source.width,
    targetHeight / source.height,
  );
  const drawWidth = Math.round(source.width * scale);
  const drawHeight = Math.round(source.height * scale);
  const offsetX = Math.round((targetWidth - drawWidth) / 2);
  const offsetY = Math.round((targetHeight - drawHeight) / 2);
  ctx.drawImage(source, offsetX, offsetY, drawWidth, drawHeight);
  return out;
}

/**
 * Best-effort upload of a browser-rendered OG PNG card to API/R2 storage.
 * Failures are swallowed silently so sharing flows are never blocked.
 */
export async function uploadOgCardPng({
  endpoint,
  canvas,
}: {
  endpoint: string;
  canvas: HTMLCanvasElement;
}): Promise<void> {
  try {
    const ogCanvas = buildOgCanvas(canvas);
    const blob = await canvasToPngBlob(ogCanvas);
    if (!blob || blob.size === 0 || blob.size > 1024 * 1024) return;
    await fetch(`${API_URL}${endpoint}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "image/png" },
      body: blob,
    });
  } catch {
    // Non-blocking: link sharing falls back to book OG or static brand card.
  }
}
