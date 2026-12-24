import { useEffect, useState } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import type {
  BookCheckoutInput,
  ListBooksInput,
  ReadBookInput,
  StockInput,
} from "@starter/shared/validators/books";
import type {
  CreateParagraphCommentInput,
  CreateReviewInput,
} from "@starter/shared/validators/community";
import type {
  CreateHighlightInput,
  SaveReadingProgressInput,
} from "@starter/shared/validators/reading";
import type {
  RecordDrmEventInput,
  SubmitDrmAppealInput,
} from "@starter/shared/validators/drm";
import type {
  BookHighlightDto,
  BookSummaryDto,
  ReadingProgressDto,
  ReadingProgressScope,
} from "@starter/shared/types";
import { communityKeys } from "@/features/community/queries";
import {
  claimBookCode,
  createBookReview,
  createChapterComment,
  createHighlight,
  deleteHighlight,
  purchaseDigitalBook,
  recordDrmEvent,
  refreshBookPurchaseOrder,
  restartBookReading,
  saveReadingProgress,
  shareBook,
  startBookCheckout,
  submitReaderDrmAppeal,
} from "./api";
import type { PurchaseBookInput } from "@starter/shared/validators/publisher";
import {
  activeReaderVisitKeys,
  allHighlightsQuery,
  authorsQuery,
  bookDetailQuery,
  bookHighlightsQuery,
  bookPurchaseOrderQuery,
  bookReaderQuery,
  bookReviewsQuery,
  bookSessionsQuery,
  booksKeys,
  booksListQuery,
  bookStockQuery,
  categoriesQuery,
  chapterCommentsQuery,
  collectionsQuery,
  myBookPurchasesQuery,
  readerDrmStatusQuery,
  readingProgressQuery,
} from "./queries";

export function useBooks(params?: ListBooksInput) {
  return useSuspenseQuery(booksListQuery(params));
}

export function useCatalogBooks(params: ListBooksInput, enabled = true) {
  return useQuery({
    ...booksListQuery(params),
    enabled,
  });
}

export function useBookDetail(slug: string) {
  return useSuspenseQuery(bookDetailQuery(slug));
}

export function useBookStock(slug: string, query?: StockInput) {
  return useQuery({
    ...bookStockQuery(slug, query),
    enabled: Boolean(slug),
  });
}

let nextReaderMountSeq = 0;

export function useBookReader(slug: string, query: ReadBookInput) {
  const queryClient = useQueryClient();
  const [mountId] = useState(() => {
    nextReaderMountSeq += 1;
    return String(nextReaderMountSeq);
  });
  const visitKey = slug ? `${slug}:${mountId}` : "";

  const queryResult = useQuery({
    ...bookReaderQuery(slug, query, visitKey || undefined),
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey?.[2] === slug ? previousData : undefined,
    enabled: Boolean(slug),
  });

  useEffect(() => {
    return () => {
      if (visitKey) {
        activeReaderVisitKeys.delete(visitKey);
      }
    };
  }, [visitKey]);

  useEffect(() => {
    const freshBook = queryResult.data?.book;
    if (!slug || !freshBook) return;
    queryClient.setQueryData<BookSummaryDto>(booksKeys.detail(slug), (prev) =>
      prev ? { ...prev, readCount: freshBook.readCount } : prev,
    );
    void queryClient.invalidateQueries({ queryKey: booksKeys.detail(slug) });
    void queryClient.invalidateQueries({ queryKey: booksKeys.lists() });
  }, [queryClient, queryResult.data?.book, slug]);

  return queryResult;
}

export function useBookReviews(slug: string) {
  return useQuery({
    ...bookReviewsQuery(slug),
    enabled: Boolean(slug),
  });
}

export function useChapterComments(
  slug: string,
  chapterId: string,
  enabled = true,
) {
  return useQuery({
    ...chapterCommentsQuery(slug, chapterId),
    enabled: Boolean(slug && chapterId) && enabled,
  });
}

export function useClaimBookCode(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => claimBookCode(slug, code),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: booksKeys.detail(slug) });
      queryClient.invalidateQueries({ queryKey: booksKeys.readers() });
    },
  });
}

export function useCreateReview(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateReviewInput) => createBookReview(slug, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: booksKeys.reviewList(slug) });
      queryClient.invalidateQueries({ queryKey: booksKeys.detail(slug) });
    },
  });
}

export function useCreateComment(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateParagraphCommentInput) =>
      createChapterComment(slug, input),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: booksKeys.commentList(slug, variables.chapterId),
      });
    },
  });
}

export function useAuthors(enabled = true) {
  return useQuery({
    ...authorsQuery(),
    enabled,
  });
}

export function useCollections(enabled = true) {
  return useQuery({
    ...collectionsQuery(),
    enabled,
  });
}

export function useCategories(enabled = true) {
  return useQuery({
    ...categoriesQuery(),
    enabled,
  });
}

export function useReadingProgress(
  bookId: string,
  scope: ReadingProgressScope = "full",
  enabled = true,
) {
  return useQuery({
    ...readingProgressQuery(bookId, scope),
    enabled: Boolean(bookId) && enabled,
  });
}

export function useSaveReadingProgress(
  bookId: string,
  scope: ReadingProgressScope = "full",
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SaveReadingProgressInput) =>
      saveReadingProgress(bookId, scope, input),
    onMutate: (input) => {
      if (!bookId) return;
      const nowMs = input.capturedAt ?? Date.now();
      const optimistic: ReadingProgressDto = {
        bookId,
        lastChapterId: input.lastChapterId ?? null,
        lastChapterNumber: input.lastChapterNumber,
        lastPageNumber: input.lastPageNumber,
        lastScrollPercent: input.lastScrollPercent,
        lastParagraphIndex: input.lastParagraphIndex ?? null,
        layout: input.layout ?? null,
        capturedAt: nowMs,
        updatedAt: new Date(nowMs).toISOString(),
      };
      queryClient.setQueryData<ReadingProgressDto | null>(
        booksKeys.progress(bookId, scope),
        (current) =>
          !current || current.capturedAt <= optimistic.capturedAt
            ? optimistic
            : current,
      );
    },
    onSuccess: async (saved) => {
      queryClient.setQueryData<ReadingProgressDto | null>(
        booksKeys.progress(bookId, scope),
        (current) =>
          !current || current.capturedAt <= saved.capturedAt ? saved : current,
      );
      await queryClient.invalidateQueries({
        queryKey: communityKeys.shelves(),
        refetchType: "all",
      });
    },
  });
}

export function useRestartBook(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => restartBookReading(bookId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: communityKeys.shelves(),
        refetchType: "all",
      });
      await queryClient.invalidateQueries({
        queryKey: booksKeys.progress(bookId, "full"),
      });
      await queryClient.invalidateQueries({
        queryKey: booksKeys.progress(bookId, "preview"),
      });
      await queryClient.invalidateQueries({
        queryKey: booksKeys.sessions(bookId),
      });
    },
  });
}

export function useBookHighlights(bookId: string, enabled = true) {
  return useQuery({
    ...bookHighlightsQuery(bookId),
    enabled: Boolean(bookId) && enabled,
  });
}

export function useAllHighlights(enabled = true) {
  return useQuery({
    ...allHighlightsQuery(),
    enabled,
  });
}

export function useCreateHighlight(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateHighlightInput) => createHighlight(input),
    onSuccess: (newHighlight) => {
      queryClient.setQueryData(
        booksKeys.highlights(bookId),
        (old: BookHighlightDto[] | undefined) => {
          if (!old) return [newHighlight];
          const exists = old.some((h) => h.id === newHighlight.id);
          return exists ? old : [newHighlight, ...old];
        },
      );
      queryClient.invalidateQueries({ queryKey: booksKeys.highlights(bookId) });
      queryClient.invalidateQueries({ queryKey: booksKeys.highlights("all") });
    },
  });
}

export function useDeleteHighlight(bookId?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteHighlight(id),
    onSuccess: () => {
      if (bookId) {
        queryClient.invalidateQueries({
          queryKey: booksKeys.highlights(bookId),
        });
      }
      queryClient.invalidateQueries({ queryKey: booksKeys.highlights("all") });
    },
  });
}

export function useBookSessions(bookId: string) {
  return useQuery({
    ...bookSessionsQuery(bookId),
    enabled: Boolean(bookId),
  });
}

export function useCreateBookReview(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateReviewInput) => createBookReview(slug, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: booksKeys.reviewList(slug) });
      queryClient.invalidateQueries({ queryKey: booksKeys.detail(slug) });
    },
  });
}

export function usePurchaseDigitalBook(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input?: PurchaseBookInput) => purchaseDigitalBook(slug, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: booksKeys.detail(slug) });
      queryClient.invalidateQueries({
        queryKey: booksKeys.readers(),
      });
    },
  });
}

export function useStartBookCheckout(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: BookCheckoutInput) => startBookCheckout(slug, input),
    onSuccess: (order) => {
      queryClient.setQueryData(booksKeys.purchaseOrder(order.id), order);
      queryClient.invalidateQueries({ queryKey: booksKeys.myPurchases() });
    },
  });
}

export function useMyBookPurchases(enabled = true) {
  return useQuery({
    ...myBookPurchasesQuery(),
    enabled,
  });
}

export function useBookPurchaseOrder(purchaseId: string) {
  return useQuery({
    ...bookPurchaseOrderQuery(purchaseId),
  });
}

export function useRefreshBookPurchaseOrder(purchaseId: string, slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => refreshBookPurchaseOrder(purchaseId),
    onSuccess: (order) => {
      queryClient.setQueryData(booksKeys.purchaseOrder(purchaseId), order);
      if (order.status === "paid") {
        queryClient.invalidateQueries({ queryKey: booksKeys.detail(slug) });
        queryClient.invalidateQueries({ queryKey: booksKeys.readers() });
      }
    },
  });
}

export function useReaderDrmStatus(enabled = true) {
  return useQuery({
    ...readerDrmStatusQuery(),
    enabled,
  });
}

export function useSubmitReaderDrmAppeal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SubmitDrmAppealInput) => submitReaderDrmAppeal(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: booksKeys.drmStatus() });
      void queryClient.invalidateQueries({ queryKey: booksKeys.readers() });
    },
  });
}

export function useRecordDrmEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: RecordDrmEventInput) => recordDrmEvent(input),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: booksKeys.drmStatus() });
      if (data.suspensionTriggered) {
        void queryClient.invalidateQueries({ queryKey: booksKeys.readers() });
      }
    },
  });
}

export function useShareBook(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => shareBook(slug),
    onSuccess: (result) => {
      queryClient.setQueryData(
        booksKeys.detail(slug),
        (prev: Record<string, unknown> | undefined) =>
          prev ? { ...prev, shareCount: result.shareCount } : prev,
      );
      void queryClient.invalidateQueries({ queryKey: booksKeys.lists() });
    },
  });
}
