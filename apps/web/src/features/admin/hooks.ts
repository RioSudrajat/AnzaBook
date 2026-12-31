import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type {
  AdminAddCommunityMemberInput,
  AdminAddPublisherMemberInput,
  AdminAffiliateCampaignsQuery,
  AdminAuditLogQuery,
  AdminAuthorBookLinkInput,
  AdminBankAccountsQuery,
  AdminCatalogQuery,
  AdminContentReportsQuery,
  AdminCreateAffiliateCampaignInput,
  AdminDashboardPeriod,
  AdminDrmManualFreezeInput,
  AdminEventReportsQuery,
  AdminEventsQuery,
  AdminListQueryInput,
  AdminLockRoyaltyPeriodInput,
  AdminModerateEventInput,
  AdminModerationQuery,
  AdminModerationReasonInput,
  AdminPartnerAuthorsQuery,
  AdminPartnerCommunitiesQuery,
  AdminPartnerPublishersQuery,
  AdminPartnersQuery,
  AdminPayoutsQuery,
  AdminProcessPayoutInput,
  AdminRefundTransactionInput,
  AdminRetentionQuery,
  AdminResolveContentReportInput,
  AdminResolveEventReportInput,
  AdminReviewAuthorApplicationInput,
  AdminTransactionsQuery,
  AdminTransactionsSummaryQuery,
  AdminUnpublishFeedItemInput,
  AdminUpdateAffiliateCampaignInput,
  AdminUpdateBookInput,
  AdminUpdateCommunityMemberRoleInput,
  AdminUpdateEconomicConfigInput,
  AdminUpdatePublisherLegalityInput,
  AdminUpdatePublisherMemberRoleInput,
  AdminUpdateStaffRolesInput,
  AdminUserActionReasonInput,
  AdminUserBanInput,
  AdminUserChangeEmailInput,
  AdminUserNakamaMutationInput,
  AdminUsersListQuery,
  AdminVerifyBankAccountInput,
  AdminVerifyCalendarInput,
  AdminVerifyPublisherInput,
  AdminWalletAccountsQuery,
  AdminWalletEntriesQuery,
} from "@starter/shared/validators/admin";
import type {
  AdminDrmEventsQueryInput,
  AdminDrmSuspensionsQueryInput,
  AdminReviewDrmAppealInput,
} from "@starter/shared/validators/drm";
import type { CreateClaimBatchInput } from "@starter/shared/validators/publisher";
import type {
  AdminCreateSpotInput,
  AdminDeleteSpotReviewInput,
  AdminResolveSpotReportInput,
  AdminSpotReviewsQuery,
  ListAdminSpotsQueryInput,
  ModerateSpotInput,
} from "@starter/shared/validators/spots";
import { booksKeys } from "@/features/books/queries";
import { spotKeys } from "@/features/spots/queries";
import {
  addAdminCommunityMember,
  addAdminPublisherMember,
  banAdminUser,
  changeAdminUserEmail,
  createAdminAffiliateCampaign,
  createAdminSpot,
  createClaimBatch,
  deleteAdminModerationComment,
  deleteAdminModerationReview,
  deleteAdminSpotReview,
  lockAdminRoyaltyPeriod,
  manualFreezeAdminDrmReader,
  moderateAdminEvent,
  moderateAdminSpot,
  mutateAdminUserNakama,
  processAdminPayoutDisbursement,
  reconcileAdminTransaction,
  refundAdminBookPurchase,
  refundAdminMembershipOrder,
  releaseAdminMaturedEscrow,
  removeAdminCommunityMember,
  removeAdminPublisherMember,
  resolveAdminEventReport,
  resolveAdminModerationReport,
  resolveAdminSpotReport,
  reviewAdminDrmSuspension,
  reviewAuthorApplication,
  revokeAdminUserSessions,
  sendAdminUserPasswordReset,
  unbanAdminUser,
  unpublishAdminFeedItem,
  unpublishAdminModerationPost,
  updateAdminAffiliateCampaign,
  updateAdminAuthorBookLink,
  updateAdminCatalogBook,
  updateAdminCommunityMemberRole,
  updateAdminEconomicConfig,
  updateAdminPublisherLegality,
  updateAdminPublisherMemberRole,
  updateAdminStaffRoles,
  verifyAdminPayoutBankAccount,
  verifyAdminUserEmail,
  verifyCalendar,
  verifyPublisher,
} from "./api";
import {
  adminAffiliateCampaignsQuery,
  adminAuditLogsQuery,
  adminAuthorApplicationsQuery,
  adminBookPurchasesQuery,
  adminCalendarsQuery,
  adminCashReconciliationQuery,
  adminCatalogBookDetailQuery,
  adminCatalogBooksQuery,
  adminCatalogSummaryQuery,
  adminClaimBatchCodesQuery,
  adminCommunityMembersQuery,
  adminDashboardQuery,
  adminDrmEventsQuery,
  adminDrmSuspensionsQuery,
  adminDrmTraceQuery,
  adminEconomicConfigQuery,
  adminEventReportsQuery,
  adminEventsQuery,
  adminKeys,
  adminMembershipOrdersQuery,
  adminModerationCommentsQuery,
  adminModerationPostsQuery,
  adminModerationReportsQuery,
  adminModerationReviewsQuery,
  adminModerationSummaryQuery,
  adminOverviewQuery,
  adminPartnerAuthorDossierQuery,
  adminPartnerAuthorsQuery,
  adminPartnerCommunitiesQuery,
  adminPartnerCommunityDossierQuery,
  adminPartnerPublisherDossierQuery,
  adminPartnerPublishersQuery,
  adminPartnersSummaryQuery,
  adminPayoutBanksQuery,
  adminPayoutDisbursementsQuery,
  adminPublisherMembersQuery,
  adminPublishersQuery,
  adminRetentionQuery,
  adminRoyaltyPreviewQuery,
  adminSpotReviewsQuery,
  adminSpotsQuery,
  adminStaffCandidatesQuery,
  adminStaffQuery,
  adminTransactionDetailQuery,
  adminTransactionsSummaryQuery,
  adminUserDossierQuery,
  adminUsersQuery,
  adminUsersSummaryQuery,
  adminWalletAccountsQuery,
  adminWalletEntriesQuery,
} from "./queries";

// ---------------- Admin Overview & Dashboard ---------------- //

export function useAdminOverview() {
  return useQuery(adminOverviewQuery());
}

export function useAdminDashboard(
  period: AdminDashboardPeriod = "30d",
  enabled = true,
) {
  return useQuery({
    ...adminDashboardQuery(period),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useAdminRetention(
  params?: Partial<AdminRetentionQuery>,
  enabled = true,
) {
  return useQuery({
    ...adminRetentionQuery(params),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useAdminStaff(enabled = true) {
  return useQuery({
    ...adminStaffQuery(),
    enabled,
  });
}

export function useAdminStaffCandidates(q: string, enabled = true) {
  return useQuery({
    ...adminStaffCandidatesQuery(q),
    enabled,
  });
}

export function useUpdateAdminStaffRoles() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      input,
    }: {
      userId: string;
      input: AdminUpdateStaffRolesInput;
    }) => updateAdminStaffRoles(userId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
    },
  });
}

export function useAdminAuditLogs(
  params?: Partial<AdminAuditLogQuery>,
  enabled = true,
) {
  return useQuery({
    ...adminAuditLogsQuery(params),
    enabled,
    placeholderData: keepPreviousData,
  });
}

// ---------------- Users & Customers 360° (Tab 2) ---------------- //

export function useAdminUsers(
  params?: Partial<AdminUsersListQuery>,
  enabled = true,
) {
  return useQuery({
    ...adminUsersQuery(params),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useAdminUsersSummary(range: "14d" | "30d" = "30d") {
  return useQuery({
    ...adminUsersSummaryQuery(range),
    placeholderData: keepPreviousData,
  });
}

export function useAdminUserDossier(userId: string) {
  return useQuery(adminUserDossierQuery(userId));
}

export function useVerifyAdminUserEmail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      input,
    }: {
      userId: string;
      input: AdminUserActionReasonInput;
    }) => verifyAdminUserEmail(userId, input),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: adminKeys.userDossier(vars.userId),
      });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
    },
  });
}

export function useChangeAdminUserEmail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      input,
    }: {
      userId: string;
      input: AdminUserChangeEmailInput;
    }) => changeAdminUserEmail(userId, input),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: adminKeys.userDossier(vars.userId),
      });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
    },
  });
}

export function useSendAdminUserPasswordReset() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      input,
    }: {
      userId: string;
      input: AdminUserActionReasonInput;
    }) => sendAdminUserPasswordReset(userId, input),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: adminKeys.userDossier(vars.userId),
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "audit-logs"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "dashboard"],
      });
    },
  });
}

export function useMutateAdminUserNakama() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      input,
    }: {
      userId: string;
      input: AdminUserNakamaMutationInput;
    }) => mutateAdminUserNakama(userId, input),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: adminKeys.userDossier(vars.userId),
      });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
    },
  });
}

export function useBanAdminUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      input,
    }: {
      userId: string;
      input: AdminUserBanInput;
    }) => banAdminUser(userId, input),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: adminKeys.userDossier(vars.userId),
      });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
    },
  });
}

export function useUnbanAdminUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      input,
    }: {
      userId: string;
      input: AdminUserActionReasonInput;
    }) => unbanAdminUser(userId, input),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: adminKeys.userDossier(vars.userId),
      });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
    },
  });
}

export function useRevokeAdminUserSessions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      input,
      sessionId,
    }: {
      userId: string;
      input: AdminUserActionReasonInput;
      sessionId?: string;
    }) => revokeAdminUserSessions(userId, input, sessionId),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: adminKeys.userDossier(vars.userId),
      });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
    },
  });
}

// ---------------- Economics & Affiliates (Tab 5) ---------------- //

export function useAdminEconomicConfig(enabled = true) {
  return useQuery({ ...adminEconomicConfigQuery(), enabled });
}

export function useUpdateAdminEconomicConfig() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminUpdateEconomicConfigInput) =>
      updateAdminEconomicConfig(input),
    onSuccess: (updated) => {
      queryClient.setQueryData(adminKeys.economicConfig(), updated);
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "dashboard"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "audit-logs"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "royalty-preview"],
      });
    },
  });
}

export function useAdminAffiliateCampaigns(
  params?: Partial<AdminAffiliateCampaignsQuery>,
  enabled = true,
) {
  return useQuery({
    ...adminAffiliateCampaignsQuery(params),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useCreateAdminAffiliateCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminCreateAffiliateCampaignInput) =>
      createAdminAffiliateCampaign(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "affiliate-campaigns"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "audit-logs"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "dashboard"],
      });
    },
  });
}

export function useUpdateAdminAffiliateCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      campaignId,
      input,
    }: {
      campaignId: string;
      input: AdminUpdateAffiliateCampaignInput;
    }) => updateAdminAffiliateCampaign(campaignId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "affiliate-campaigns"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "audit-logs"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "dashboard"],
      });
    },
  });
}

// ---------------- Transactions & Orders (Tab 6) ---------------- //

export function useAdminTransactionsSummary(
  params?: Partial<AdminTransactionsSummaryQuery>,
  enabled = true,
) {
  return useQuery({
    ...adminTransactionsSummaryQuery(params),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useAdminMembershipOrders(
  params?: Partial<AdminTransactionsQuery>,
  enabled = true,
) {
  return useQuery({
    ...adminMembershipOrdersQuery(params),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useAdminBookPurchases(
  params?: Partial<AdminTransactionsQuery>,
  enabled = true,
) {
  return useQuery({
    ...adminBookPurchasesQuery(params),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useAdminTransactionDetail(
  kind: "membership" | "book",
  orderId: string,
  enabled = true,
) {
  return useQuery({
    ...adminTransactionDetailQuery(kind, orderId),
    enabled: Boolean(orderId) && enabled,
  });
}

export function useReconcileAdminTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      kind,
      orderId,
    }: {
      kind: "membership" | "book";
      orderId: string;
    }) => reconcileAdminTransaction(kind, orderId),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "membership-orders"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "book-purchases"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "transactions-summary"],
      });
      void queryClient.invalidateQueries({
        queryKey: adminKeys.transactionDetail(vars.kind, vars.orderId),
      });
      void queryClient.invalidateQueries({
        queryKey: adminKeys.cashReconciliation(),
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "audit-logs"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "dashboard"],
      });
    },
  });
}

export function useRefundAdminMembershipOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      orderId,
      input,
    }: {
      orderId: string;
      input: AdminRefundTransactionInput;
    }) => refundAdminMembershipOrder(orderId, input),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "membership-orders"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "transactions-summary"],
      });
      void queryClient.invalidateQueries({
        queryKey: adminKeys.transactionDetail("membership", vars.orderId),
      });
      void queryClient.invalidateQueries({
        queryKey: adminKeys.cashReconciliation(),
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "wallet-accounts"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "audit-logs"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "dashboard"],
      });
    },
  });
}

export function useRefundAdminBookPurchase() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      purchaseId,
      input,
    }: {
      purchaseId: string;
      input: AdminRefundTransactionInput;
    }) => refundAdminBookPurchase(purchaseId, input),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "book-purchases"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "transactions-summary"],
      });
      void queryClient.invalidateQueries({
        queryKey: adminKeys.transactionDetail("book", vars.purchaseId),
      });
      void queryClient.invalidateQueries({
        queryKey: adminKeys.cashReconciliation(),
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "wallet-accounts"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "audit-logs"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "dashboard"],
      });
    },
  });
}

// ---------------- Escrow, Royalties & Payouts (Tab 7) ---------------- //

export function useAdminCashReconciliation(enabled = true) {
  return useQuery({ ...adminCashReconciliationQuery(), enabled });
}

export function useAdminRoyaltyPreview(periodMonth?: string, enabled = true) {
  return useQuery({
    ...adminRoyaltyPreviewQuery(periodMonth),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useLockAdminRoyaltyPeriod() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminLockRoyaltyPeriodInput) =>
      lockAdminRoyaltyPeriod(input),
    onSuccess: (updated) => {
      queryClient.setQueryData(
        adminKeys.royaltyPreview(updated.periodMonth),
        updated,
      );
      void queryClient.invalidateQueries({
        queryKey: adminKeys.cashReconciliation(),
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "wallet-accounts"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "audit-logs"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "dashboard"],
      });
    },
  });
}

export function useAdminWalletAccounts(
  params?: Partial<AdminWalletAccountsQuery>,
  enabled = true,
) {
  return useQuery({
    ...adminWalletAccountsQuery(params),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useAdminWalletEntries(
  walletId: string,
  params?: Partial<AdminWalletEntriesQuery>,
  enabled = true,
) {
  return useQuery({
    ...adminWalletEntriesQuery(walletId, params),
    enabled: Boolean(walletId) && enabled,
    placeholderData: keepPreviousData,
  });
}

export function useReleaseAdminMaturedEscrow() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reason?: string) => releaseAdminMaturedEscrow(reason),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: adminKeys.cashReconciliation(),
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "wallet-accounts"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "wallet-entries"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "audit-logs"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "dashboard"],
      });
    },
  });
}

export function useAdminPayoutBanks(
  params?: Partial<AdminBankAccountsQuery>,
  enabled = true,
) {
  return useQuery({
    ...adminPayoutBanksQuery(params),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useVerifyAdminPayoutBank() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      bankId,
      input,
    }: {
      bankId: string;
      input: AdminVerifyBankAccountInput;
    }) => verifyAdminPayoutBankAccount(bankId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "payout-banks"],
      });
      void queryClient.invalidateQueries({
        queryKey: adminKeys.cashReconciliation(),
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "audit-logs"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "dashboard"],
      });
    },
  });
}

export function useAdminPayoutDisbursements(
  params?: Partial<AdminPayoutsQuery>,
  enabled = true,
) {
  return useQuery({
    ...adminPayoutDisbursementsQuery(params),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useProcessAdminPayoutDisbursement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      disbursementId,
      input,
    }: {
      disbursementId: string;
      input: AdminProcessPayoutInput;
    }) => processAdminPayoutDisbursement(disbursementId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "payout-disbursements"],
      });
      void queryClient.invalidateQueries({
        queryKey: adminKeys.cashReconciliation(),
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "wallet-accounts"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "wallet-entries"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "audit-logs"],
      });
      void queryClient.invalidateQueries({
        queryKey: [...adminKeys.all, "dashboard"],
      });
    },
  });
}

// ---------------- Catalog & Weekly Bulletin (Tab 3) ---------------- //

export function useAdminCatalogSummary() {
  return useQuery(adminCatalogSummaryQuery());
}

export function useAdminCatalogBooks(params?: Partial<AdminCatalogQuery>) {
  return useQuery({
    ...adminCatalogBooksQuery(params),
    placeholderData: keepPreviousData,
  });
}

export function useAdminCatalogBookDetail(bookId: string) {
  return useQuery(adminCatalogBookDetailQuery(bookId));
}

export function useUpdateAdminCatalogBook() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      bookId,
      input,
    }: {
      bookId: string;
      input: AdminUpdateBookInput;
    }) => updateAdminCatalogBook(bookId, input),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: adminKeys.catalogBookDetail(vars.bookId),
      });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
      void queryClient.invalidateQueries({ queryKey: booksKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["publisher"] });
      void queryClient.invalidateQueries({ queryKey: ["social"] });
    },
  });
}

// ---------------- Partner Ecosystem (Tab 4) ---------------- //

export function useAdminPartnersSummary() {
  return useQuery(adminPartnersSummaryQuery());
}

export function useAdminPartnerPublishers(
  params?: Partial<AdminPartnerPublishersQuery | AdminPartnersQuery>,
  options?: { enabled?: boolean },
) {
  return useQuery({
    ...adminPartnerPublishersQuery(params),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
  });
}

export function useAdminPartnerPublisherDossier(publisherId: string) {
  return useQuery(adminPartnerPublisherDossierQuery(publisherId));
}

export function useUpdateAdminPublisherLegality() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      publisherId,
      input,
    }: {
      publisherId: string;
      input: AdminUpdatePublisherLegalityInput;
    }) => updateAdminPublisherLegality(publisherId, input),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: adminKeys.partnerPublisherDossier(vars.publisherId),
      });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["publisher"] });
      void queryClient.invalidateQueries({ queryKey: ["social"] });
    },
  });
}

export function useAdminPublisherMembers(publisherId: string) {
  return useQuery(adminPublisherMembersQuery(publisherId));
}

export function useAddAdminPublisherMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      publisherId,
      input,
    }: {
      publisherId: string;
      input: AdminAddPublisherMemberInput;
    }) => addAdminPublisherMember(publisherId, input),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: adminKeys.publisherMembers(vars.publisherId),
      });
      void queryClient.invalidateQueries({
        queryKey: adminKeys.partnerPublisherDossier(vars.publisherId),
      });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["publisher"] });
      void queryClient.invalidateQueries({ queryKey: ["social"] });
    },
  });
}

export function useUpdateAdminPublisherMemberRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      publisherId,
      memberId,
      input,
    }: {
      publisherId: string;
      memberId: string;
      input: AdminUpdatePublisherMemberRoleInput;
    }) => updateAdminPublisherMemberRole(publisherId, memberId, input),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: adminKeys.publisherMembers(vars.publisherId),
      });
      void queryClient.invalidateQueries({
        queryKey: adminKeys.partnerPublisherDossier(vars.publisherId),
      });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["publisher"] });
      void queryClient.invalidateQueries({ queryKey: ["social"] });
    },
  });
}

export function useRemoveAdminPublisherMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      publisherId,
      memberId,
      reason,
    }: {
      publisherId: string;
      memberId: string;
      reason?: string;
    }) => removeAdminPublisherMember(publisherId, memberId, reason),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: adminKeys.publisherMembers(vars.publisherId),
      });
      void queryClient.invalidateQueries({
        queryKey: adminKeys.partnerPublisherDossier(vars.publisherId),
      });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["publisher"] });
      void queryClient.invalidateQueries({ queryKey: ["social"] });
    },
  });
}

export function useAdminPartnerAuthors(
  params?: Partial<AdminPartnerAuthorsQuery>,
  options?: { enabled?: boolean },
) {
  return useQuery({
    ...adminPartnerAuthorsQuery(params),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
  });
}

export function useAdminPartnerAuthorDossier(applicationId: string) {
  return useQuery(adminPartnerAuthorDossierQuery(applicationId));
}

export function useUpdateAdminAuthorBookLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      applicationId,
      input,
    }: {
      applicationId: string;
      input: AdminAuthorBookLinkInput;
    }) => updateAdminAuthorBookLink(applicationId, input),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: adminKeys.partnerAuthorDossier(vars.applicationId),
      });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
      void queryClient.invalidateQueries({ queryKey: booksKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["social"] });
    },
  });
}

export function useAdminPartnerCommunities(
  params?: Partial<AdminPartnerCommunitiesQuery | AdminPartnersQuery>,
  options?: { enabled?: boolean },
) {
  return useQuery({
    ...adminPartnerCommunitiesQuery(params),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
  });
}

export function useAdminPartnerCommunityDossier(calendarId: string) {
  return useQuery(adminPartnerCommunityDossierQuery(calendarId));
}

export function useAdminCommunityMembers(calendarId: string) {
  return useQuery(adminCommunityMembersQuery(calendarId));
}

export function useAddAdminCommunityMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      calendarId,
      input,
    }: {
      calendarId: string;
      input: AdminAddCommunityMemberInput;
    }) => addAdminCommunityMember(calendarId, input),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: adminKeys.communityMembers(vars.calendarId),
      });
      void queryClient.invalidateQueries({
        queryKey: adminKeys.partnerCommunityDossier(vars.calendarId),
      });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["events"] });
      void queryClient.invalidateQueries({ queryKey: ["social"] });
    },
  });
}

export function useUpdateAdminCommunityMemberRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      calendarId,
      memberId,
      input,
    }: {
      calendarId: string;
      memberId: string;
      input: AdminUpdateCommunityMemberRoleInput;
    }) => updateAdminCommunityMemberRole(calendarId, memberId, input),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: adminKeys.communityMembers(vars.calendarId),
      });
      void queryClient.invalidateQueries({
        queryKey: adminKeys.partnerCommunityDossier(vars.calendarId),
      });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["events"] });
      void queryClient.invalidateQueries({ queryKey: ["social"] });
    },
  });
}

export function useRemoveAdminCommunityMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      calendarId,
      memberId,
      reason,
    }: {
      calendarId: string;
      memberId: string;
      reason?: string;
    }) => removeAdminCommunityMember(calendarId, memberId, reason),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: adminKeys.communityMembers(vars.calendarId),
      });
      void queryClient.invalidateQueries({
        queryKey: adminKeys.partnerCommunityDossier(vars.calendarId),
      });
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["events"] });
      void queryClient.invalidateQueries({ queryKey: ["social"] });
    },
  });
}

// Events & Event Reports (Tab 8)

export function useAdminEvents(
  params?: Partial<AdminEventsQuery>,
  options?: { enabled?: boolean },
) {
  return useQuery({
    ...adminEventsQuery(params),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
  });
}

export function useModerateAdminEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      eventId,
      input,
    }: {
      eventId: string;
      input: AdminModerateEventInput;
    }) => moderateAdminEvent(eventId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["events"] });
    },
  });
}

export function useAdminEventReports(
  params?: Partial<AdminEventReportsQuery>,
  options?: { enabled?: boolean },
) {
  return useQuery({
    ...adminEventReportsQuery(params),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
  });
}

export function useResolveAdminEventReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      reportId,
      input,
    }: {
      reportId: string;
      input: AdminResolveEventReportInput;
    }) => resolveAdminEventReport(reportId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["events"] });
    },
  });
}

// UGC Content Moderation (Tab 10)

export function useAdminModerationSummary(options?: { enabled?: boolean }) {
  return useQuery({
    ...adminModerationSummaryQuery(),
    enabled: options?.enabled ?? true,
  });
}

export function useAdminModerationReports(
  params?: Partial<AdminContentReportsQuery>,
  options?: { enabled?: boolean },
) {
  return useQuery({
    ...adminModerationReportsQuery(params),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
  });
}

export function useResolveAdminModerationReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      reportId,
      input,
    }: {
      reportId: string;
      input: AdminResolveContentReportInput;
    }) => resolveAdminModerationReport(reportId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["creator"] });
      void queryClient.invalidateQueries({ queryKey: ["social"] });
      void queryClient.invalidateQueries({ queryKey: booksKeys.all });
    },
  });
}

export function useAdminModerationReviews(
  params?: Partial<AdminModerationQuery>,
  options?: { enabled?: boolean },
) {
  return useQuery({
    ...adminModerationReviewsQuery(params),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
  });
}

export function useDeleteAdminModerationReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      reviewId,
      input,
    }: {
      reviewId: string;
      input: AdminModerationReasonInput;
    }) => deleteAdminModerationReview(reviewId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
      void queryClient.invalidateQueries({ queryKey: booksKeys.all });
    },
  });
}

export function useAdminModerationComments(
  params?: Partial<AdminModerationQuery>,
  options?: { enabled?: boolean },
) {
  return useQuery({
    ...adminModerationCommentsQuery(params),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
  });
}

export function useDeleteAdminModerationComment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      commentId,
      input,
    }: {
      commentId: string;
      input: AdminModerationReasonInput;
    }) => deleteAdminModerationComment(commentId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
      void queryClient.invalidateQueries({ queryKey: booksKeys.all });
    },
  });
}

export function useAdminModerationPosts(
  params?: Partial<AdminModerationQuery>,
  options?: { enabled?: boolean },
) {
  return useQuery({
    ...adminModerationPostsQuery(params),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
  });
}

export function useUnpublishAdminModerationPost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      postId,
      input,
    }: {
      postId: string;
      input: AdminModerationReasonInput;
    }) => unpublishAdminModerationPost(postId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["creator"] });
      void queryClient.invalidateQueries({ queryKey: ["social"] });
      void queryClient.invalidateQueries({ queryKey: booksKeys.all });
    },
  });
}

export function useUnpublishAdminFeedItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      itemId,
      input,
    }: {
      itemId: string;
      input: AdminUnpublishFeedItemInput;
    }) => unpublishAdminFeedItem(itemId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["creator"] });
      void queryClient.invalidateQueries({ queryKey: ["social"] });
      void queryClient.invalidateQueries({ queryKey: booksKeys.all });
    },
  });
}

export function useManualFreezeAdminDrmReader() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminDrmManualFreezeInput) =>
      manualFreezeAdminDrmReader(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.all });
      void queryClient.invalidateQueries({ queryKey: booksKeys.drmStatus() });
      void queryClient.invalidateQueries({ queryKey: booksKeys.readers() });
    },
  });
}

// ---------------- Community Calendars ---------------- //

export function useAdminCalendars(params?: AdminListQueryInput) {
  return useQuery(adminCalendarsQuery(params));
}

export function useVerifyCalendar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: AdminVerifyCalendarInput;
    }) => verifyCalendar(id, input),
    onSettled: () => {
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: adminKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["events"] }),
        queryClient.invalidateQueries({ queryKey: ["social"] }),
      ]);
    },
  });
}

// ---------------- Author Applications ---------------- //

export function useAdminAuthorApplications(params?: AdminListQueryInput) {
  return useQuery(adminAuthorApplicationsQuery(params));
}

export function useReviewAuthorApplication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: AdminReviewAuthorApplicationInput;
    }) => reviewAuthorApplication(id, input),
    onSettled: () => {
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: adminKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["social"] }),
        queryClient.invalidateQueries({ queryKey: ["books"] }),
      ]);
    },
  });
}

// ---------------- Publishers ---------------- //

export function useAdminPublishers(params?: AdminListQueryInput) {
  return useQuery(adminPublishersQuery(params));
}

export function useVerifyPublisher() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: AdminVerifyPublisherInput;
    }) => verifyPublisher(id, input),
    onSettled: () => {
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: adminKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["publisher"] }),
        queryClient.invalidateQueries({ queryKey: ["social"] }),
      ]);
    },
  });
}

// ---------------- Claim Code Batches (Skema A Phygital) ---------------- //

export function useCreateClaimBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateClaimBatchInput) => createClaimBatch(input),
    onSettled: () => {
      return queryClient.invalidateQueries({ queryKey: adminKeys.all });
    },
  });
}

export function useClaimBatchCodes(batchId: string) {
  return useQuery({
    ...adminClaimBatchCodesQuery(batchId),
    enabled: Boolean(batchId),
  });
}

// DRM Security Audit Monitoring

export function useAdminDrmEvents(
  params?: AdminDrmEventsQueryInput,
  options?: { enabled?: boolean },
) {
  return useQuery({
    ...adminDrmEventsQuery(params),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
  });
}

export function useAdminDrmTrace(
  watermarkCode: string,
  options?: { enabled?: boolean },
) {
  return useQuery({
    ...adminDrmTraceQuery(watermarkCode),
    enabled: (options?.enabled ?? true) && Boolean(watermarkCode.trim()),
  });
}

export function useAdminDrmSuspensions(
  params?: AdminDrmSuspensionsQueryInput,
  options?: { enabled?: boolean },
) {
  return useQuery({
    ...adminDrmSuspensionsQuery(params),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
  });
}

export function useReviewAdminDrmSuspension() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: AdminReviewDrmAppealInput;
    }) => reviewAdminDrmSuspension(id, input),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: adminKeys.all }),
        queryClient.invalidateQueries({ queryKey: booksKeys.drmStatus() }),
        queryClient.invalidateQueries({ queryKey: booksKeys.readers() }),
      ]),
  });
}

// Reading Spots Moderation

export function useAdminSpots(
  params?: ListAdminSpotsQueryInput,
  options?: { enabled?: boolean },
) {
  return useQuery({
    ...adminSpotsQuery(params),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
  });
}

export function useCreateAdminSpot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminCreateSpotInput) => createAdminSpot(input),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: adminKeys.all }),
        queryClient.invalidateQueries({ queryKey: spotKeys.all }),
      ]),
  });
}

export function useModerateAdminSpot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: ModerateSpotInput }) =>
      moderateAdminSpot(id, input),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: adminKeys.all }),
        queryClient.invalidateQueries({ queryKey: spotKeys.all }),
      ]),
  });
}

export function useResolveAdminSpotReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      spotId,
      reportId,
      input,
    }: {
      spotId: string;
      reportId: string;
      input: AdminResolveSpotReportInput;
    }) => resolveAdminSpotReport(spotId, reportId, input),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: adminKeys.all }),
        queryClient.invalidateQueries({ queryKey: spotKeys.all }),
      ]),
  });
}

export function useAdminSpotReviews(
  spotId: string,
  params?: Partial<AdminSpotReviewsQuery>,
  options?: { enabled?: boolean },
) {
  return useQuery({
    ...adminSpotReviewsQuery(spotId, params),
    enabled: (options?.enabled ?? true) && Boolean(spotId),
    placeholderData: keepPreviousData,
  });
}

export function useDeleteAdminSpotReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      spotId,
      reviewId,
      input,
    }: {
      spotId: string;
      reviewId: string;
      input: AdminDeleteSpotReviewInput;
    }) => deleteAdminSpotReview(spotId, reviewId, input),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: adminKeys.all }),
        queryClient.invalidateQueries({ queryKey: spotKeys.all }),
      ]),
  });
}
