import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addRecentSearch,
  parseRecentSearches,
  removeRecentSearch,
} from "@starter/shared/recent-searches";
import type {
  EntityKind,
  FollowingActivityItemDto,
} from "@starter/shared/types";
import type {
  ExploreOverviewQuery,
  MarkFollowingSeenInput,
} from "@starter/shared/validators/discovery";
import { markFollowingSeenApi } from "./api";
import {
  discoveryKeys,
  exploreOverviewQuery,
  followingActivityQuery,
  searchSuggestQuery,
  trendingTopicsQuery,
} from "./queries";

export function useFollowingActivity(enabled = true, limit = 12) {
  return useQuery({
    ...followingActivityQuery(limit),
    enabled,
  });
}

export function useMarkFollowingSeen() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: MarkFollowingSeenInput) => markFollowingSeenApi(input),
    onMutate: async (input) => {
      await queryClient.cancelQueries({
        queryKey: discoveryKeys.followingActivityRoot(),
      });

      const previous = queryClient.getQueriesData<FollowingActivityItemDto[]>({
        queryKey: discoveryKeys.followingActivityRoot(),
      });

      const nowIso = new Date().toISOString();
      queryClient.setQueriesData<FollowingActivityItemDto[]>(
        { queryKey: discoveryKeys.followingActivityRoot() },
        (items) => {
          if (!items) return items;
          return items.map((item) =>
            item.entityType === input.entityType && item.id === input.entityId
              ? { ...item, hasUnreadUpdate: false, lastSeenAt: nowIso }
              : item,
          );
        },
      );

      return { previous };
    },
    onError: (_err, _input, context) => {
      if (!context?.previous) return;
      for (const [key, data] of context.previous) {
        queryClient.setQueryData(key, data);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: discoveryKeys.followingActivityRoot(),
      });
    },
  });
}

export function useAutoMarkFollowingSeen(params: {
  enabled: boolean;
  entityType: EntityKind;
  entityId?: string | null;
}) {
  const { enabled, entityType, entityId } = params;
  const markSeen = useMarkFollowingSeen();
  const markedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || !entityId) return;
    const key = `${entityType}:${entityId}`;
    if (markedKeyRef.current === key) return;
    markedKeyRef.current = key;
    markSeen.mutate({ entityType, entityId });
  }, [enabled, entityType, entityId, markSeen]);
}

export function useSearchSuggestions(rawQuery: string, enabled = true) {
  const trimmed = rawQuery.trim();
  const [debounced, setDebounced] = useState(trimmed);

  useEffect(() => {
    const nextValue = trimmed.length >= 2 ? trimmed : "";
    const delayMs = trimmed.length >= 2 ? 200 : 0;
    const timer = window.setTimeout(() => setDebounced(nextValue), delayMs);
    return () => window.clearTimeout(timer);
  }, [trimmed]);

  const effectiveQuery = trimmed.length >= 2 ? debounced : "";

  return useQuery({
    ...searchSuggestQuery(effectiveQuery),
    enabled: enabled && effectiveQuery.length >= 2,
  });
}

export function useTrendingTopics(limit = 6, enabled = true) {
  return useQuery({
    ...trendingTopicsQuery(limit),
    enabled,
  });
}

export function useExploreOverview(
  params?: Partial<ExploreOverviewQuery>,
  enabled = true,
) {
  return useQuery({
    ...exploreOverviewQuery(params),
    enabled,
  });
}

const RECENT_SEARCH_EVENT = "anzabook:recent-searches-change";
const EMPTY_RECENT_SEARCHES: string[] = [];
const recentSearchCache = new Map<
  string,
  { raw: string | null; parsed: string[] }
>();

function getRecentStorageKey(userId?: string | null) {
  return `anzabook:recent-searches:${userId?.trim() || "guest"}`;
}

function readRecentSearchesSnapshot(storageKey: string): string[] {
  if (typeof window === "undefined") return EMPTY_RECENT_SEARCHES;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(storageKey);
  } catch {
    return EMPTY_RECENT_SEARCHES;
  }
  const cached = recentSearchCache.get(storageKey);
  if (cached && cached.raw === raw) {
    return cached.parsed;
  }
  const parsed = parseRecentSearches(raw);
  const stable = parsed.length === 0 ? EMPTY_RECENT_SEARCHES : parsed;
  recentSearchCache.set(storageKey, { raw, parsed: stable });
  return stable;
}

function writeRecentSearches(storageKey: string, next: string[]) {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(next);
  recentSearchCache.set(storageKey, {
    raw: serialized,
    parsed: next.length === 0 ? EMPTY_RECENT_SEARCHES : next,
  });
  try {
    window.localStorage.setItem(storageKey, serialized);
  } catch {
    // Ignore storage quota or private-mode failures.
  }
  window.dispatchEvent(
    new CustomEvent(RECENT_SEARCH_EVENT, { detail: storageKey }),
  );
}

export function useRecentSearches(userId?: string | null) {
  const storageKey = getRecentStorageKey(userId);

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (typeof window === "undefined") return () => {};
      const handleStorage = (event: StorageEvent) => {
        if (!event.key || event.key === storageKey) {
          onStoreChange();
        }
      };
      const handleLocal = (event: Event) => {
        const detail = (event as CustomEvent<string>).detail;
        if (!detail || detail === storageKey) {
          onStoreChange();
        }
      };
      window.addEventListener("storage", handleStorage);
      window.addEventListener(RECENT_SEARCH_EVENT, handleLocal);
      return () => {
        window.removeEventListener("storage", handleStorage);
        window.removeEventListener(RECENT_SEARCH_EVENT, handleLocal);
      };
    },
    [storageKey],
  );

  const items = useSyncExternalStore(
    subscribe,
    () => readRecentSearchesSnapshot(storageKey),
    () => EMPTY_RECENT_SEARCHES,
  );

  const addSearch = useCallback(
    (term: string) => {
      const current = readRecentSearchesSnapshot(storageKey);
      const next = addRecentSearch(current, term);
      writeRecentSearches(storageKey, next);
    },
    [storageKey],
  );

  const removeSearch = useCallback(
    (term: string) => {
      const current = readRecentSearchesSnapshot(storageKey);
      const next = removeRecentSearch(current, term);
      writeRecentSearches(storageKey, next);
    },
    [storageKey],
  );

  const clearAll = useCallback(() => {
    writeRecentSearches(storageKey, []);
  }, [storageKey]);

  return { items, addSearch, removeSearch, clearAll };
}
