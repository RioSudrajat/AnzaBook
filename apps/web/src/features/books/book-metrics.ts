export const BOOK_READ_COUNT_THRESHOLD = 10;

export function formatCompactMetric(value: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
  if (safe >= 1_000_000) {
    const m = safe / 1_000_000;
    return `${m >= 10 ? Math.round(m) : m.toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (safe >= 1_000) {
    const k = safe / 1_000;
    return `${k >= 10 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, "")}k`;
  }
  return safe.toLocaleString("id-ID");
}
