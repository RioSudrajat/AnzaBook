import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { ListSubmissionTargetsInput } from "@starter/shared/validators/publisher";
import type { PublicSocialPostType } from "@starter/shared/validators/social";
import {
  exploreAuthors,
  exploreReaders,
  fetchUnifiedExplore,
  type UnifiedExploreParams,
  getManuscript,
  getMyManagedPublishers,
  getMyManuscripts,
  getMySocialProfile,
  getPublicSocialPost,
  getPublisherBySlug,
  getPublisherManuscripts,
  getUserFollowers,
  getUserFollowing,
  getUserProfile,
  listPublisherApprovedWriters,
  listPublisherBookInventory,
  listPublisherBooks,
  listPublisherMembers,
  listStoreBranches,
  listSubmissionTargets,
  listVerifiedPublishers,
} from "./api";

export const socialKeys = {
  all: ["social"] as const,
  me: () => [...socialKeys.all, "me"] as const,
  user: (username: string) => [...socialKeys.all, "user", username] as const,
  followers: (username: string) =>
    [...socialKeys.all, "followers", username] as const,
  following: (username: string) =>
    [...socialKeys.all, "following", username] as const,
  authors: (query?: string) =>
    [...socialKeys.all, "authors", query ?? ""] as const,
  readers: (query?: string) =>
    [...socialKeys.all, "readers", query ?? ""] as const,
  explore: (params?: UnifiedExploreParams) =>
    [
      ...socialKeys.all,
      "explore",
      params?.q ?? "",
      params?.category ?? "",
      params?.topic ?? "",
      params?.sort ?? "",
      params?.scope ?? "",
    ] as const,
  post: (type: PublicSocialPostType, id: string) =>
    [...socialKeys.all, "post", type, id] as const,
};

export const publisherKeys = {
  all: ["publisher"] as const,
  verified: () => [...publisherKeys.all, "verified"] as const,
  submissionTargets: (params?: ListSubmissionTargetsInput) =>
    [
      ...publisherKeys.all,
      "submission-targets",
      params?.q?.trim() ?? "",
      params?.topic?.trim() ?? "",
      params?.limit ?? 50,
    ] as const,
  myManaged: () => [...publisherKeys.all, "mine"] as const,
  detail: (slug: string) => [...publisherKeys.all, "detail", slug] as const,
  books: (slug: string) => [...publisherKeys.all, "books", slug] as const,
  members: (slug: string) => [...publisherKeys.all, "members", slug] as const,
  approvedWriters: (slug: string) =>
    [...publisherKeys.all, "approved-writers", slug] as const,
  storeBranches: () => [...publisherKeys.all, "store-branches"] as const,
  bookInventory: (slug: string, bookId: string) =>
    [...publisherKeys.all, "book-inventory", slug, bookId] as const,
  myManuscripts: () => [...publisherKeys.all, "manuscripts", "mine"] as const,
  manuscriptDetail: (idOrSlug: string) =>
    [...publisherKeys.all, "manuscript", idOrSlug] as const,
  publisherManuscripts: (slug: string) =>
    [...publisherKeys.all, "inbox", slug] as const,
};

export function mySocialProfileQuery() {
  return queryOptions({
    queryKey: socialKeys.me(),
    queryFn: ({ signal }) => getMySocialProfile(signal),
  });
}

export function userProfileQuery(username: string) {
  return queryOptions({
    queryKey: socialKeys.user(username),
    queryFn: ({ signal }) => getUserProfile(username, signal),
  });
}

export function userFollowersQuery(username: string) {
  return queryOptions({
    queryKey: socialKeys.followers(username),
    queryFn: ({ signal }) => getUserFollowers(username, signal),
    enabled: Boolean(username),
  });
}

export function userFollowingQuery(username: string) {
  return queryOptions({
    queryKey: socialKeys.following(username),
    queryFn: ({ signal }) => getUserFollowing(username, signal),
    enabled: Boolean(username),
  });
}

export function exploreAuthorsQuery(query?: string) {
  return queryOptions({
    queryKey: socialKeys.authors(query),
    queryFn: ({ signal }) => exploreAuthors(query, signal),
  });
}

export function exploreReadersQuery(query?: string) {
  return queryOptions({
    queryKey: socialKeys.readers(query),
    queryFn: ({ signal }) => exploreReaders(query, signal),
  });
}

export function unifiedExploreQuery(params?: UnifiedExploreParams) {
  return queryOptions({
    queryKey: socialKeys.explore(params),
    queryFn: ({ signal }) => fetchUnifiedExplore(params, signal),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}

export function publicSocialPostQuery(type: PublicSocialPostType, id: string) {
  return queryOptions({
    queryKey: socialKeys.post(type, id),
    queryFn: ({ signal }) => getPublicSocialPost(type, id, signal),
    enabled: Boolean(id),
  });
}

export function verifiedPublishersQuery() {
  return queryOptions({
    queryKey: publisherKeys.verified(),
    queryFn: ({ signal }) => listVerifiedPublishers(signal),
    staleTime: 5 * 60_000,
    gcTime: 15 * 60_000,
  });
}

export function submissionTargetsQuery(params?: ListSubmissionTargetsInput) {
  return queryOptions({
    queryKey: publisherKeys.submissionTargets(params),
    queryFn: ({ signal }) => listSubmissionTargets(params, signal),
  });
}

export function myManagedPublishersQuery() {
  return queryOptions({
    queryKey: publisherKeys.myManaged(),
    queryFn: ({ signal }) => getMyManagedPublishers(signal),
  });
}

export function publisherDetailQuery(slug: string) {
  return queryOptions({
    queryKey: publisherKeys.detail(slug),
    queryFn: ({ signal }) => getPublisherBySlug(slug, signal),
    enabled: Boolean(slug),
  });
}

export function publisherBooksQuery(slug: string, includeArchived = false) {
  return queryOptions({
    queryKey: [
      ...publisherKeys.books(slug),
      includeArchived ? "includeArchived" : "active",
    ] as const,
    queryFn: ({ signal }) =>
      listPublisherBooks(slug, { includeArchived, signal }),
    enabled: Boolean(slug),
  });
}

export function publisherMembersQuery(slug: string) {
  return queryOptions({
    queryKey: publisherKeys.members(slug),
    queryFn: ({ signal }) => listPublisherMembers(slug, signal),
    enabled: Boolean(slug),
  });
}

export function myManuscriptsQuery() {
  return queryOptions({
    queryKey: publisherKeys.myManuscripts(),
    queryFn: ({ signal }) => getMyManuscripts(signal),
  });
}

export function manuscriptDetailQuery(idOrSlug: string) {
  return queryOptions({
    queryKey: publisherKeys.manuscriptDetail(idOrSlug),
    queryFn: ({ signal }) => getManuscript(idOrSlug, signal),
    enabled: Boolean(idOrSlug),
  });
}

export function publisherManuscriptsQuery(slug: string) {
  return queryOptions({
    queryKey: publisherKeys.publisherManuscripts(slug),
    queryFn: ({ signal }) => getPublisherManuscripts(slug, signal),
    enabled: Boolean(slug),
  });
}

export function publisherApprovedWritersQuery(slug: string) {
  return queryOptions({
    queryKey: publisherKeys.approvedWriters(slug),
    queryFn: ({ signal }) => listPublisherApprovedWriters(slug, signal),
    enabled: Boolean(slug),
  });
}

export function storeBranchesQuery() {
  return queryOptions({
    queryKey: publisherKeys.storeBranches(),
    queryFn: ({ signal }) => listStoreBranches(signal),
  });
}

export function publisherBookInventoryQuery(slug: string, bookId: string) {
  return queryOptions({
    queryKey: publisherKeys.bookInventory(slug, bookId),
    queryFn: ({ signal }) => listPublisherBookInventory(slug, bookId, signal),
    enabled: Boolean(slug && bookId),
  });
}
