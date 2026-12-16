import { useCallback, useEffect, useRef, useState } from "react";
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
  const [debounced, setDebounced] = useState(rawQuery.trim());

  useEffect(() => {
    const trimmed = rawQuery.trim();
    if (trimmed.length < 2) {
      setDebounced("");
      return;
    }
    const timer = window.setTimeout(() => setDebounced(trimmed), 200);
    return () => window.clearTimeout(timer);
  }, [rawQuery]);

  return useQuery({
    ...searchSuggestQuery(debounced),
    enabled: enabled && debounced.length >= 2,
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

function getRecentStorageKey(userId?: string | null) {
  return `anzabook:recent-searches:${userId?.trim() || "guest"}`;
}

export function useRecentSearches(userId?: string | null) {
  const storageKey = getRecentStorageKey(userId);
  const [items, setItems] = useState<string[]>([]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      setItems(parseRecentSearches(window.localStorage.getItem(storageKey)));
    } catch {
      setItems([]);
    }
  }, [storageKey]);

  const persist = useCallback(
    (next: string[]) => {
      setItems(next);
      if (typeof window === "undefined") return;
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota or private-mode failures.
      }
    },
    [storageKey],
  );

  const addSearch = useCallback(
    (term: string) => {
      setItems((prev) => {
        const next = addRecentSearch(prev, term);
        if (typeof window !== "undefined") {
          try {
            window.localStorage.setItem(storageKey, JSON.stringify(next));
          } catch {
            // Ignore storage failures.
          }
        }
        return next;
      });
    },
    [storageKey],
  );

  const removeSearch = useCallback(
    (term: string) => {
      setItems((prev) => {
        const next = removeRecentSearch(prev, term);
        if (typeof window !== "undefined") {
          try {
            window.localStorage.setItem(storageKey, JSON.stringify(next));
          } catch {
            // Ignore storage failures.
          }
        }
        return next;
      });
    },
    [storageKey],
  );

  const clearAll = useCallback(() => {
    persist([]);
  }, [persist]);

  return { items, addSearch, removeSearch, clearAll };
}
