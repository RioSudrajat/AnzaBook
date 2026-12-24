import type { ShelfItemDto } from "@starter/shared/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { UpsertShelfInput } from "@starter/shared/validators/community";
import type { SimulatePrintSchemaInput } from "@starter/shared/validators/publisher";
import type {
  CreateReadingSessionInput,
  ListReadingSessionsQuery,
} from "@starter/shared/validators/reading";
import { booksKeys } from "@/features/books/queries";
import {
  createReadingSession,
  removeShelfItem,
  simulatePrintEconomics,
  upsertShelf,
} from "./api";
import {
  communityKeys,
  readingSessionsQuery,
  userShelvesQuery,
} from "./queries";

export function useUserShelves(enabled = true) {
  return useQuery({
    ...userShelvesQuery(),
    enabled,
  });
}

export function useReadingSessions(
  params?: ListReadingSessionsQuery,
  enabled = true,
) {
  return useQuery({
    ...readingSessionsQuery(params),
    enabled,
  });
}

export function useUpsertShelf() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpsertShelfInput) => upsertShelf(input),
    onSuccess: async (savedItem) => {
      queryClient.setQueryData<ShelfItemDto[] | undefined>(
        communityKeys.shelves(),
        (prev) => {
          if (!prev) return [savedItem];
          const idx = prev.findIndex(
            (item) => item.bookId === savedItem.bookId,
          );
          if (idx === -1) return [savedItem, ...prev];
          const next = [...prev];
          next[idx] = { ...next[idx], ...savedItem };
          return next;
        },
      );
      await queryClient.invalidateQueries({
        queryKey: communityKeys.shelves(),
        refetchType: "all",
      });
    },
  });
}

export function useRemoveShelf() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (bookId: string) => removeShelfItem(bookId),
    onSuccess: async (result, bookId) => {
      queryClient.setQueryData<ShelfItemDto[] | undefined>(
        communityKeys.shelves(),
        (prev) => {
          if (!prev) return prev;
          if (result.removed) {
            return prev.filter((item) => item.bookId !== bookId);
          }
          return prev.map((item) =>
            item.bookId === bookId ? { ...item, favorite: false } : item,
          );
        },
      );
      await queryClient.invalidateQueries({
        queryKey: communityKeys.shelves(),
        refetchType: "all",
      });
    },
  });
}

export function useCreateReadingSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateReadingSessionInput) =>
      createReadingSession(input),
    onSuccess: async (session) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: communityKeys.sessions() }),
        queryClient.invalidateQueries({
          queryKey: booksKeys.sessions(session.bookId),
        }),
        queryClient.invalidateQueries({
          queryKey: communityKeys.shelves(),
          refetchType: "all",
        }),
      ]);
    },
  });
}

export function useSimulatePrint() {
  return useMutation({
    mutationFn: (input: SimulatePrintSchemaInput) =>
      simulatePrintEconomics(input),
  });
}
