export const MAX_RECENT_SEARCHES = 8;

export function normalizeRecentSearch(term: string): string {
  return term.replace(/\s+/g, " ").trim().slice(0, 120);
}

export function addRecentSearch(
  existing: ReadonlyArray<string>,
  rawTerm: string,
  maxItems = MAX_RECENT_SEARCHES,
): string[] {
  const normalized = normalizeRecentSearch(rawTerm);
  if (!normalized) return [...existing];
  const lower = normalized.toLowerCase();
  const filtered = existing.filter(
    (item) => normalizeRecentSearch(item).toLowerCase() !== lower,
  );
  return [normalized, ...filtered].slice(0, maxItems);
}

export function removeRecentSearch(
  existing: ReadonlyArray<string>,
  rawTerm: string,
): string[] {
  const lower = normalizeRecentSearch(rawTerm).toLowerCase();
  if (!lower) return [...existing];
  return existing.filter(
    (item) => normalizeRecentSearch(item).toLowerCase() !== lower,
  );
}

export function parseRecentSearches(
  rawJson: string | null | undefined,
  maxItems = MAX_RECENT_SEARCHES,
): string[] {
  if (!rawJson) return [];
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of parsed) {
      if (typeof item !== "string") continue;
      const normalized = normalizeRecentSearch(item);
      if (!normalized) continue;
      const key = normalized.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(normalized);
      if (result.length >= maxItems) break;
    }
    return result;
  } catch {
    return [];
  }
}
