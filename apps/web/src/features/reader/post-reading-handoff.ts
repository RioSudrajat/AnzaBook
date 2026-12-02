import type { ReadingSessionDto } from "@starter/shared/types";
import type { ReaderTheme } from "./components/reader-toolbar";
import type { PostReadingSessionSummary } from "./components/post-reading-exit-sheet";

export type PendingPostReadingHandoff = {
  id: string;
  summary: PostReadingSessionSummary;
  bookSlug: string;
  bookTitle: string;
  bookAuthor: string | null;
  bookCoverUrl: string | null;
  bookCoverColor: string | null;
  nextChapter: number | null;
  theme: ReaderTheme;
  readerName: string;
  createdSession: ReadingSessionDto | null;
  isSaving: boolean;
  saveError: string | null;
  enqueuedAt: number;
};

const STORAGE_KEY = "anzabook_pending_post_reading_v1";
const HANDOFF_TTL_MS = 45_000;

let currentHandoff: PendingPostReadingHandoff | null = null;
const listeners = new Set<(next: PendingPostReadingHandoff | null) => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener(currentHandoff);
  }
}

function writeStorageBackup(item: PendingPostReadingHandoff | null) {
  if (typeof window === "undefined") return;
  try {
    if (!item) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return;
    }
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(item));
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

function hydrateFromStorage(): PendingPostReadingHandoff | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingPostReadingHandoff;
    if (!parsed || typeof parsed.enqueuedAt !== "number") return null;
    if (Date.now() - parsed.enqueuedAt > HANDOFF_TTL_MS) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function enqueuePostReadingSummary(
  input: Omit<PendingPostReadingHandoff, "id" | "enqueuedAt">,
): string {
  const id = `handoff-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  currentHandoff = {
    ...input,
    id,
    enqueuedAt: Date.now(),
  };
  writeStorageBackup(currentHandoff);
  notifyListeners();
  return id;
}

export function updatePendingPostReadingState(
  id: string,
  patch: Partial<
    Pick<
      PendingPostReadingHandoff,
      "createdSession" | "isSaving" | "saveError" | "summary"
    >
  >,
): void {
  if (!currentHandoff || currentHandoff.id !== id) return;
  currentHandoff = {
    ...currentHandoff,
    ...patch,
  };
  writeStorageBackup(currentHandoff);
  notifyListeners();
}

export function getPendingPostReadingSummary(): PendingPostReadingHandoff | null {
  if (currentHandoff) {
    if (Date.now() - currentHandoff.enqueuedAt > HANDOFF_TTL_MS) {
      clearPendingPostReadingSummary();
      return null;
    }
    return currentHandoff;
  }
  const restored = hydrateFromStorage();
  if (restored) {
    currentHandoff = restored;
  }
  return currentHandoff;
}

export function clearPendingPostReadingSummary(id?: string): void {
  if (id && currentHandoff && currentHandoff.id !== id) return;
  currentHandoff = null;
  writeStorageBackup(null);
  notifyListeners();
}

export function subscribePostReadingSummary(
  listener: (next: PendingPostReadingHandoff | null) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
