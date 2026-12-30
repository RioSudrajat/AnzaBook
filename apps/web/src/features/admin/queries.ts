import { queryOptions } from "@tanstack/react-query";
import type {
  AdminAffiliateCampaignsQuery,
  AdminAuditLogQuery,
  AdminBankAccountsQuery,
  AdminCatalogQuery,
  AdminContentReportsQuery,
  AdminDashboardPeriod,
  AdminEventReportsQuery,
  AdminEventsQuery,
  AdminListQueryInput,
  AdminModerationQuery,
  AdminPartnerAuthorsQuery,
  AdminPartnerCommunitiesQuery,
  AdminPartnerPublishersQuery,
  AdminPartnersQuery,
  AdminPayoutsQuery,
  AdminRetentionQuery,
  AdminTransactionsQuery,
  AdminTransactionsSummaryQuery,
  AdminUsersListQuery,
  AdminWalletAccountsQuery,
  AdminWalletEntriesQuery,
} from "@starter/shared/validators/admin";
import type {
  AdminDrmEventsQueryInput,
  AdminDrmSuspensionsQueryInput,
} from "@starter/shared/validators/drm";
import type {
  AdminSpotReviewsQuery,
  ListAdminSpotsQueryInput,
} from "@starter/shared/validators/spots";
import {
  getAdminAffiliateCampaigns,
  getAdminAuditLogs,
  getAdminAuthorApplications,
  getAdminBookPurchases,
  getAdminCalendars,
  getAdminCashReconciliation,
  getAdminCatalogBookDetail,
  getAdminCatalogBooks,
  getAdminCatalogSummary,
  getAdminCommunityMembers,
  getAdminDashboard,
  getAdminDrmEvents,
  getAdminDrmSuspensions,
  getAdminEconomicConfig,
  getAdminEventReports,
  getAdminEvents,
  getAdminMembershipOrders,
  getAdminModerationComments,
  getAdminModerationPosts,
  getAdminModerationReports,
  getAdminModerationReviews,
  getAdminModerationSummary,
  getAdminOverview,
  getAdminPartnerAuthorDossier,
  getAdminPartnerAuthors,
  getAdminPartnerCommunities,
  getAdminPartnerCommunityDossier,
  getAdminPartnerPublisherDossier,
  getAdminPartnerPublishers,
  getAdminPartnersSummary,
  getAdminPayoutBankAccounts,
  getAdminPayoutDisbursements,
  getAdminPublisherMembers,
  getAdminPublishers,
  getAdminRetention,
  getAdminRoyaltyPreview,
  getAdminSpotReviews,
  getAdminSpots,
  getAdminStaff,
  getAdminTransactionDetail,
  getAdminTransactionsSummary,
  getAdminUserDossier,
  getAdminUsers,
  getAdminUsersSummary,
  getAdminWalletAccounts,
  getAdminWalletEntries,
  getClaimBatchCodes,
  searchAdminStaffCandidates,
  traceAdminDrmWatermark,
} from "./api";

export const adminKeys = {
  all: ["admin"] as const,
  overview: () => [...adminKeys.all, "overview"] as const,
  dashboard: (period: AdminDashboardPeriod = "30d") =>
    [...adminKeys.all, "dashboard", period] as const,
  retention: (params?: Partial<AdminRetentionQuery>) =>
    [...adminKeys.all, "retention", params ?? {}] as const,
  team: () => [...adminKeys.all, "team"] as const,
  teamCandidates: (q: string) =>
    [...adminKeys.all, "team-candidates", q] as const,
  auditLogs: (params?: Partial<AdminAuditLogQuery>) =>
    [...adminKeys.all, "audit-logs", params ?? {}] as const,
  users: (params?: Partial<AdminUsersListQuery>) =>
    [...adminKeys.all, "users", params ?? {}] as const,
  usersSummary: (range: "14d" | "30d" = "30d") =>
    [...adminKeys.all, "users-summary", range] as const,
  userDossier: (userId: string) =>
    [...adminKeys.all, "user-dossier", userId] as const,
  economicConfig: () => [...adminKeys.all, "economic-config"] as const,
  affiliateCampaigns: (params?: Partial<AdminAffiliateCampaignsQuery>) =>
    [...adminKeys.all, "affiliate-campaigns", params ?? {}] as const,
  transactionsSummary: (params?: Partial<AdminTransactionsSummaryQuery>) =>
    [...adminKeys.all, "transactions-summary", params ?? {}] as const,
  transactionDetail: (kind: "membership" | "book", orderId: string) =>
    [...adminKeys.all, "transaction-detail", kind, orderId] as const,
  membershipOrders: (params?: Partial<AdminTransactionsQuery>) =>
    [...adminKeys.all, "membership-orders", params ?? {}] as const,
  bookPurchases: (params?: Partial<AdminTransactionsQuery>) =>
    [...adminKeys.all, "book-purchases", params ?? {}] as const,
  cashReconciliation: () => [...adminKeys.all, "cash-reconciliation"] as const,
  royaltyPreview: (periodMonth?: string) =>
    [...adminKeys.all, "royalty-preview", periodMonth ?? "current"] as const,
  walletAccounts: (params?: Partial<AdminWalletAccountsQuery>) =>
    [...adminKeys.all, "wallet-accounts", params ?? {}] as const,
  walletEntries: (
    walletId: string,
    params?: Partial<AdminWalletEntriesQuery>,
  ) => [...adminKeys.all, "wallet-entries", walletId, params ?? {}] as const,
  payoutBanks: (params?: Partial<AdminBankAccountsQuery>) =>
    [...adminKeys.all, "payout-banks", params ?? {}] as const,
  payoutDisbursements: (params?: Partial<AdminPayoutsQuery>) =>
    [...adminKeys.all, "payout-disbursements", params ?? {}] as const,
  catalogSummary: () => [...adminKeys.all, "catalog-summary"] as const,
  catalogBooks: (params?: Partial<AdminCatalogQuery>) =>
    [...adminKeys.all, "catalog-books", params ?? {}] as const,
  catalogBookDetail: (bookId: string) =>
    [...adminKeys.all, "catalog-book-detail", bookId] as const,
  partnersSummary: () => [...adminKeys.all, "partners-summary"] as const,
  partnerPublishers: (
    params?: Partial<AdminPartnerPublishersQuery | AdminPartnersQuery>,
  ) => [...adminKeys.all, "partner-publishers", params ?? {}] as const,
  partnerPublisherDossier: (publisherId: string) =>
    [...adminKeys.all, "partner-publisher-dossier", publisherId] as const,
  publisherMembers: (publisherId: string) =>
    [...adminKeys.all, "publisher-members", publisherId] as const,
  partnerAuthors: (params?: Partial<AdminPartnerAuthorsQuery>) =>
    [...adminKeys.all, "partner-authors", params ?? {}] as const,
  partnerAuthorDossier: (applicationId: string) =>
    [...adminKeys.all, "partner-author-dossier", applicationId] as const,
  partnerCommunities: (
    params?: Partial<AdminPartnerCommunitiesQuery | AdminPartnersQuery>,
  ) => [...adminKeys.all, "partner-communities", params ?? {}] as const,
  partnerCommunityDossier: (calendarId: string) =>
    [...adminKeys.all, "partner-community-dossier", calendarId] as const,
  communityMembers: (calendarId: string) =>
    [...adminKeys.all, "community-members", calendarId] as const,
  events: (params?: Partial<AdminEventsQuery>) =>
    [...adminKeys.all, "events", params ?? {}] as const,
  eventReports: (params?: Partial<AdminEventReportsQuery>) =>
    [...adminKeys.all, "event-reports", params ?? {}] as const,
  moderationSummary: () => [...adminKeys.all, "moderation-summary"] as const,
  moderationReports: (params?: Partial<AdminContentReportsQuery>) =>
    [...adminKeys.all, "moderation-reports", params ?? {}] as const,
  moderationReviews: (params?: Partial<AdminModerationQuery>) =>
    [...adminKeys.all, "moderation-reviews", params ?? {}] as const,
  moderationComments: (params?: Partial<AdminModerationQuery>) =>
    [...adminKeys.all, "moderation-comments", params ?? {}] as const,
  moderationPosts: (params?: Partial<AdminModerationQuery>) =>
    [...adminKeys.all, "moderation-posts", params ?? {}] as const,
  spotReviews: (spotId: string, params?: Partial<AdminSpotReviewsQuery>) =>
    [...adminKeys.all, "spot-reviews", spotId, params ?? {}] as const,
  calendars: (params?: AdminListQueryInput) =>
    [...adminKeys.all, "calendars", params ?? {}] as const,
  authorApplications: (params?: AdminListQueryInput) =>
    [...adminKeys.all, "author-applications", params ?? {}] as const,
  publishers: (params?: AdminListQueryInput) =>
    [...adminKeys.all, "publishers", params ?? {}] as const,
  claimBatchCodes: (batchId: string) =>
    [...adminKeys.all, "claim-batch-codes", batchId] as const,
  drmEvents: (params?: AdminDrmEventsQueryInput) =>
    [...adminKeys.all, "drm-events", params ?? {}] as const,
  drmTrace: (watermarkCode: string) =>
    [...adminKeys.all, "drm-trace", watermarkCode] as const,
  drmSuspensions: (params?: AdminDrmSuspensionsQueryInput) =>
    [...adminKeys.all, "drm-suspensions", params ?? {}] as const,
  spots: (params?: ListAdminSpotsQueryInput) =>
    [...adminKeys.all, "spots", params ?? {}] as const,
};

const ADMIN_LIVE_SYNC_FAST = {
  refetchInterval: 15_000,
  refetchIntervalInBackground: false,
  refetchOnWindowFocus: true,
  refetchOnReconnect: true,
} as const;

const ADMIN_LIVE_SYNC_SUMMARY = {
  refetchInterval: 20_000,
  refetchIntervalInBackground: false,
  refetchOnWindowFocus: true,
  refetchOnReconnect: true,
} as const;

export function adminOverviewQuery() {
  return queryOptions({
    queryKey: adminKeys.overview(),
    queryFn: ({ signal }) => getAdminOverview(signal),
    ...ADMIN_LIVE_SYNC_SUMMARY,
  });
}

export function adminDashboardQuery(period: AdminDashboardPeriod = "30d") {
  return queryOptions({
    queryKey: adminKeys.dashboard(period),
    queryFn: ({ signal }) => getAdminDashboard(period, signal),
    staleTime: 15_000,
    ...ADMIN_LIVE_SYNC_SUMMARY,
  });
}

export function adminRetentionQuery(params?: Partial<AdminRetentionQuery>) {
  return queryOptions({
    queryKey: adminKeys.retention(params),
    queryFn: ({ signal }) => getAdminRetention(params, signal),
    staleTime: 20_000,
    ...ADMIN_LIVE_SYNC_SUMMARY,
  });
}

export function adminStaffQuery() {
  return queryOptions({
    queryKey: adminKeys.team(),
    queryFn: ({ signal }) => getAdminStaff(signal),
    staleTime: 15_000,
    ...ADMIN_LIVE_SYNC_SUMMARY,
  });
}

export function adminStaffCandidatesQuery(q: string) {
  return queryOptions({
    queryKey: adminKeys.teamCandidates(q),
    queryFn: ({ signal }) => searchAdminStaffCandidates(q, 10, signal),
    staleTime: 15_000,
  });
}

export function adminAuditLogsQuery(params?: Partial<AdminAuditLogQuery>) {
  return queryOptions({
    queryKey: adminKeys.auditLogs(params),
    queryFn: ({ signal }) => getAdminAuditLogs(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminUsersQuery(params?: Partial<AdminUsersListQuery>) {
  return queryOptions({
    queryKey: adminKeys.users(params),
    queryFn: ({ signal }) => getAdminUsers(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminUsersSummaryQuery(range: "14d" | "30d" = "30d") {
  return queryOptions({
    queryKey: adminKeys.usersSummary(range),
    queryFn: ({ signal }) => getAdminUsersSummary({ range }, signal),
    staleTime: 15_000,
    ...ADMIN_LIVE_SYNC_SUMMARY,
  });
}

export function adminUserDossierQuery(userId: string) {
  return queryOptions({
    queryKey: adminKeys.userDossier(userId),
    queryFn: ({ signal }) => getAdminUserDossier(userId, signal),
    enabled: Boolean(userId),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminEconomicConfigQuery() {
  return queryOptions({
    queryKey: adminKeys.economicConfig(),
    queryFn: ({ signal }) => getAdminEconomicConfig(signal),
    staleTime: 15_000,
    ...ADMIN_LIVE_SYNC_SUMMARY,
  });
}

export function adminAffiliateCampaignsQuery(
  params?: Partial<AdminAffiliateCampaignsQuery>,
) {
  return queryOptions({
    queryKey: adminKeys.affiliateCampaigns(params),
    queryFn: ({ signal }) => getAdminAffiliateCampaigns(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminTransactionsSummaryQuery(
  params?: Partial<AdminTransactionsSummaryQuery>,
) {
  return queryOptions({
    queryKey: adminKeys.transactionsSummary(params),
    queryFn: ({ signal }) => getAdminTransactionsSummary(params, signal),
    staleTime: 15_000,
    ...ADMIN_LIVE_SYNC_SUMMARY,
  });
}

export function adminTransactionDetailQuery(
  kind: "membership" | "book",
  orderId: string,
) {
  return queryOptions({
    queryKey: adminKeys.transactionDetail(kind, orderId),
    queryFn: ({ signal }) => getAdminTransactionDetail(kind, orderId, signal),
    enabled: Boolean(orderId),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminMembershipOrdersQuery(
  params?: Partial<AdminTransactionsQuery>,
) {
  return queryOptions({
    queryKey: adminKeys.membershipOrders(params),
    queryFn: ({ signal }) => getAdminMembershipOrders(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminBookPurchasesQuery(
  params?: Partial<AdminTransactionsQuery>,
) {
  return queryOptions({
    queryKey: adminKeys.bookPurchases(params),
    queryFn: ({ signal }) => getAdminBookPurchases(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminCashReconciliationQuery() {
  return queryOptions({
    queryKey: adminKeys.cashReconciliation(),
    queryFn: ({ signal }) => getAdminCashReconciliation(signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_SUMMARY,
  });
}

export function adminRoyaltyPreviewQuery(periodMonth?: string) {
  return queryOptions({
    queryKey: adminKeys.royaltyPreview(periodMonth),
    queryFn: ({ signal }) => getAdminRoyaltyPreview(periodMonth, signal),
    staleTime: 15_000,
    ...ADMIN_LIVE_SYNC_SUMMARY,
  });
}

export function adminWalletAccountsQuery(
  params?: Partial<AdminWalletAccountsQuery>,
) {
  return queryOptions({
    queryKey: adminKeys.walletAccounts(params),
    queryFn: ({ signal }) => getAdminWalletAccounts(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminWalletEntriesQuery(
  walletId: string,
  params?: Partial<AdminWalletEntriesQuery>,
) {
  return queryOptions({
    queryKey: adminKeys.walletEntries(walletId, params),
    queryFn: ({ signal }) => getAdminWalletEntries(walletId, params, signal),
    enabled: Boolean(walletId),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminPayoutBanksQuery(
  params?: Partial<AdminBankAccountsQuery>,
) {
  return queryOptions({
    queryKey: adminKeys.payoutBanks(params),
    queryFn: ({ signal }) => getAdminPayoutBankAccounts(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminPayoutDisbursementsQuery(
  params?: Partial<AdminPayoutsQuery>,
) {
  return queryOptions({
    queryKey: adminKeys.payoutDisbursements(params),
    queryFn: ({ signal }) => getAdminPayoutDisbursements(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminCatalogSummaryQuery() {
  return queryOptions({
    queryKey: adminKeys.catalogSummary(),
    queryFn: ({ signal }) => getAdminCatalogSummary(signal),
    staleTime: 15_000,
    ...ADMIN_LIVE_SYNC_SUMMARY,
  });
}

export function adminCatalogBooksQuery(params?: Partial<AdminCatalogQuery>) {
  return queryOptions({
    queryKey: adminKeys.catalogBooks(params),
    queryFn: ({ signal }) => getAdminCatalogBooks(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminCatalogBookDetailQuery(bookId: string) {
  return queryOptions({
    queryKey: adminKeys.catalogBookDetail(bookId),
    queryFn: ({ signal }) => getAdminCatalogBookDetail(bookId, signal),
    enabled: Boolean(bookId),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminPartnersSummaryQuery() {
  return queryOptions({
    queryKey: adminKeys.partnersSummary(),
    queryFn: ({ signal }) => getAdminPartnersSummary(signal),
    staleTime: 15_000,
    ...ADMIN_LIVE_SYNC_SUMMARY,
  });
}

export function adminPartnerPublishersQuery(
  params?: Partial<AdminPartnerPublishersQuery | AdminPartnersQuery>,
) {
  return queryOptions({
    queryKey: adminKeys.partnerPublishers(params),
    queryFn: ({ signal }) => getAdminPartnerPublishers(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminPartnerPublisherDossierQuery(publisherId: string) {
  return queryOptions({
    queryKey: adminKeys.partnerPublisherDossier(publisherId),
    queryFn: ({ signal }) =>
      getAdminPartnerPublisherDossier(publisherId, signal),
    enabled: Boolean(publisherId),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminPublisherMembersQuery(publisherId: string) {
  return queryOptions({
    queryKey: adminKeys.publisherMembers(publisherId),
    queryFn: ({ signal }) => getAdminPublisherMembers(publisherId, signal),
    enabled: Boolean(publisherId),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminPartnerAuthorsQuery(
  params?: Partial<AdminPartnerAuthorsQuery>,
) {
  return queryOptions({
    queryKey: adminKeys.partnerAuthors(params),
    queryFn: ({ signal }) => getAdminPartnerAuthors(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminPartnerAuthorDossierQuery(applicationId: string) {
  return queryOptions({
    queryKey: adminKeys.partnerAuthorDossier(applicationId),
    queryFn: ({ signal }) =>
      getAdminPartnerAuthorDossier(applicationId, signal),
    enabled: Boolean(applicationId),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminPartnerCommunitiesQuery(
  params?: Partial<AdminPartnerCommunitiesQuery | AdminPartnersQuery>,
) {
  return queryOptions({
    queryKey: adminKeys.partnerCommunities(params),
    queryFn: ({ signal }) => getAdminPartnerCommunities(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminPartnerCommunityDossierQuery(calendarId: string) {
  return queryOptions({
    queryKey: adminKeys.partnerCommunityDossier(calendarId),
    queryFn: ({ signal }) =>
      getAdminPartnerCommunityDossier(calendarId, signal),
    enabled: Boolean(calendarId),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminCommunityMembersQuery(calendarId: string) {
  return queryOptions({
    queryKey: adminKeys.communityMembers(calendarId),
    queryFn: ({ signal }) => getAdminCommunityMembers(calendarId, signal),
    enabled: Boolean(calendarId),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminEventsQuery(params?: Partial<AdminEventsQuery>) {
  return queryOptions({
    queryKey: adminKeys.events(params),
    queryFn: ({ signal }) => getAdminEvents(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminEventReportsQuery(
  params?: Partial<AdminEventReportsQuery>,
) {
  return queryOptions({
    queryKey: adminKeys.eventReports(params),
    queryFn: ({ signal }) => getAdminEventReports(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminModerationSummaryQuery() {
  return queryOptions({
    queryKey: adminKeys.moderationSummary(),
    queryFn: ({ signal }) => getAdminModerationSummary(signal),
    staleTime: 15_000,
    ...ADMIN_LIVE_SYNC_SUMMARY,
  });
}

export function adminModerationReportsQuery(
  params?: Partial<AdminContentReportsQuery>,
) {
  return queryOptions({
    queryKey: adminKeys.moderationReports(params),
    queryFn: ({ signal }) => getAdminModerationReports(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminModerationReviewsQuery(
  params?: Partial<AdminModerationQuery>,
) {
  return queryOptions({
    queryKey: adminKeys.moderationReviews(params),
    queryFn: ({ signal }) => getAdminModerationReviews(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminModerationCommentsQuery(
  params?: Partial<AdminModerationQuery>,
) {
  return queryOptions({
    queryKey: adminKeys.moderationComments(params),
    queryFn: ({ signal }) => getAdminModerationComments(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminModerationPostsQuery(
  params?: Partial<AdminModerationQuery>,
) {
  return queryOptions({
    queryKey: adminKeys.moderationPosts(params),
    queryFn: ({ signal }) => getAdminModerationPosts(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminCalendarsQuery(params?: AdminListQueryInput) {
  return queryOptions({
    queryKey: adminKeys.calendars(params),
    queryFn: ({ signal }) => getAdminCalendars(params, signal),
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminAuthorApplicationsQuery(params?: AdminListQueryInput) {
  return queryOptions({
    queryKey: adminKeys.authorApplications(params),
    queryFn: ({ signal }) => getAdminAuthorApplications(params, signal),
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminPublishersQuery(params?: AdminListQueryInput) {
  return queryOptions({
    queryKey: adminKeys.publishers(params),
    queryFn: ({ signal }) => getAdminPublishers(params, signal),
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminClaimBatchCodesQuery(batchId: string) {
  return queryOptions({
    queryKey: adminKeys.claimBatchCodes(batchId),
    queryFn: ({ signal }) => getClaimBatchCodes(batchId, signal),
    enabled: Boolean(batchId),
  });
}

export function adminDrmEventsQuery(params?: AdminDrmEventsQueryInput) {
  return queryOptions({
    queryKey: adminKeys.drmEvents(params),
    queryFn: ({ signal }) => getAdminDrmEvents(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminDrmTraceQuery(watermarkCode: string) {
  return queryOptions({
    queryKey: adminKeys.drmTrace(watermarkCode),
    queryFn: ({ signal }) => traceAdminDrmWatermark(watermarkCode, signal),
    enabled: Boolean(watermarkCode.trim()),
    retry: false,
  });
}

export function adminDrmSuspensionsQuery(
  params?: AdminDrmSuspensionsQueryInput,
) {
  return queryOptions({
    queryKey: adminKeys.drmSuspensions(params),
    queryFn: ({ signal }) => getAdminDrmSuspensions(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminSpotsQuery(params?: ListAdminSpotsQueryInput) {
  return queryOptions({
    queryKey: adminKeys.spots(params),
    queryFn: ({ signal }) => getAdminSpots(params, signal),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}

export function adminSpotReviewsQuery(
  spotId: string,
  params?: Partial<AdminSpotReviewsQuery>,
) {
  return queryOptions({
    queryKey: adminKeys.spotReviews(spotId, params),
    queryFn: ({ signal }) => getAdminSpotReviews(spotId, params, signal),
    enabled: Boolean(spotId),
    staleTime: 10_000,
    ...ADMIN_LIVE_SYNC_FAST,
  });
}
