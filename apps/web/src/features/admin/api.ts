import type {
  AdminAuditLogsResponseDto,
  AdminAuthorApplicationDto,
  AdminBookPurchaseRowDto,
  AdminBookReviewModerationRowDto,
  AdminCalendarDto,
  AdminCashReconciliationDto,
  AdminCatalogBookDetailDto,
  AdminCatalogBookRowDto,
  AdminCatalogSummaryDto,
  AdminClaimBatchCodesDto,
  AdminContentReportRowDto,
  AdminCreateClaimBatchResultDto,
  AdminCreatorPostModerationRowDto,
  AdminDashboardDto,
  AdminDrmEventsListResponse,
  AdminDrmSuspensionsListResponse,
  AdminEventReportRowDto,
  AdminEventsListResponse,
  AdminMembershipOrderRowDto,
  AdminModerationSummaryDto,
  AdminOverviewDto,
  AdminPaginatedResponse,
  AdminParagraphCommentModerationRowDto,
  AdminPartnerAuthorDossierDto,
  AdminPartnerAuthorRowDto,
  AdminPartnerCommunityDossierDto,
  AdminPartnerCommunityRowDto,
  AdminPartnerMemberDto,
  AdminPartnerPublisherDossierDto,
  AdminPartnerPublisherRowDto,
  AdminPartnersSummaryDto,
  AdminPayoutBankAccountDto,
  AdminPayoutDisbursementDto,
  AdminRetentionDto,
  AdminRoyaltyPreviewDto,
  AdminSpotModerationItemDto,
  AdminSpotReviewModerationRowDto,
  AdminSpotsListResponse,
  AdminStaffMemberDto,
  AdminTransactionDetailDto,
  AdminTransactionsSummaryDto,
  AdminUserDossierDto,
  AdminUserListItemDto,
  AdminUsersSummaryDto,
  AdminWalletAccountDto,
  AdminWalletLedgerEntryDto,
  AffiliateCampaignDto,
  DataResponse,
  DrmReaderSuspensionDto,
  DrmWatermarkTraceDto,
  PlatformEconomicConfigDto,
  PublisherDto,
} from "@starter/shared/types";
import type {
  AdminDrmEventsQueryInput,
  AdminDrmSuspensionsQueryInput,
  AdminReviewDrmAppealInput,
} from "@starter/shared/validators/drm";
import type {
  AdminAddCommunityMemberInput,
  AdminAddPublisherMemberInput,
  AdminAffiliateCampaignsQuery,
  AdminAuditLogExportQuery,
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
  AdminUsersSummaryQuery,
  AdminVerifyBankAccountInput,
  AdminVerifyCalendarInput,
  AdminVerifyPublisherInput,
  AdminWalletAccountsQuery,
  AdminWalletEntriesQuery,
} from "@starter/shared/validators/admin";
import type { CreateClaimBatchInput } from "@starter/shared/validators/publisher";
import type {
  AdminCreateSpotInput,
  AdminDeleteSpotReviewInput,
  AdminResolveSpotReportInput,
  AdminSpotReviewsQuery,
  ListAdminSpotsQueryInput,
  ModerateSpotInput,
} from "@starter/shared/validators/spots";
import { ApiError, apiFetch } from "@/lib/api/client";
import { API_URL } from "@/lib/env";

// Cross-account & admin-only endpoints. The API answers 403 unless the caller's stored role
// grants admin access; the web app's role check only decides what to show.

// ---------------- Admin Overview ---------------- //

export async function getAdminOverview(
  signal?: AbortSignal,
): Promise<AdminOverviewDto> {
  const { data } = await apiFetch<DataResponse<AdminOverviewDto>>(
    "/api/admin/overview",
    { signal },
  );
  return data;
}

export async function getAdminDashboard(
  period: AdminDashboardPeriod = "30d",
  signal?: AbortSignal,
): Promise<AdminDashboardDto> {
  const { data } = await apiFetch<DataResponse<AdminDashboardDto>>(
    "/api/admin/dashboard",
    { query: { period }, signal },
  );
  return data;
}

export async function getAdminRetention(
  params?: Partial<AdminRetentionQuery>,
  signal?: AbortSignal,
): Promise<AdminRetentionDto> {
  const { data } = await apiFetch<DataResponse<AdminRetentionDto>>(
    "/api/admin/retention",
    { query: params, signal },
  );
  return data;
}

export async function getAdminStaff(
  signal?: AbortSignal,
): Promise<AdminStaffMemberDto[]> {
  const { data } = await apiFetch<DataResponse<AdminStaffMemberDto[]>>(
    "/api/admin/team",
    { signal },
  );
  return data;
}

export async function searchAdminStaffCandidates(
  q: string,
  limit = 10,
  signal?: AbortSignal,
): Promise<AdminStaffMemberDto[]> {
  const { data } = await apiFetch<DataResponse<AdminStaffMemberDto[]>>(
    "/api/admin/team/candidates",
    { query: { q: q || undefined, limit }, signal },
  );
  return data;
}

export async function updateAdminStaffRoles(
  userId: string,
  input: AdminUpdateStaffRolesInput,
): Promise<AdminStaffMemberDto> {
  const { data } = await apiFetch<DataResponse<AdminStaffMemberDto>>(
    `/api/admin/team/${encodeURIComponent(userId)}/roles`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return data;
}

export async function getAdminAuditLogs(
  params?: Partial<AdminAuditLogQuery>,
  signal?: AbortSignal,
): Promise<AdminAuditLogsResponseDto> {
  return apiFetch<AdminAuditLogsResponseDto>("/api/admin/audit-logs", {
    query: params,
    signal,
  });
}

export async function exportAdminAuditLogsCsv(
  params?: Partial<AdminAuditLogExportQuery>,
): Promise<{
  blob: Blob;
  filename: string;
  truncated: boolean;
  total: number;
}> {
  const qs = new URLSearchParams();
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && String(v).trim() !== "") {
        qs.set(k, String(v));
      }
    }
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const response = await fetch(
    `${API_URL}/api/admin/audit-logs/export.csv${suffix}`,
    {
      method: "GET",
      credentials: "include",
    },
  );
  if (!response.ok) {
    let message = "Gagal mengekspor CSV log audit.";
    let code = "EXPORT_FAILED";
    try {
      const json = (await response.json()) as {
        error?: { code?: string; message?: string };
      };
      if (json.error?.message) message = json.error.message;
      if (json.error?.code) code = json.error.code;
    } catch {
      // keep default error message
    }
    throw new ApiError(response.status, code, message);
  }
  const blob = await response.blob();
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const match = disposition.match(/filename="([^"]+)"/);
  const filename =
    match?.[1] ??
    `anzabook-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
  const truncated = response.headers.get("X-Export-Truncated") === "true";
  const total = Number(response.headers.get("X-Total-Count") ?? 0);
  return { blob, filename, truncated, total };
}

// ---------------- Users & Customers 360° (Tab 2) ---------------- //

export async function getAdminUsers(
  params?: Partial<AdminUsersListQuery>,
  signal?: AbortSignal,
): Promise<AdminPaginatedResponse<AdminUserListItemDto>> {
  return apiFetch<AdminPaginatedResponse<AdminUserListItemDto>>(
    "/api/admin/users",
    { query: params, signal },
  );
}

export async function getAdminUsersSummary(
  params?: Partial<AdminUsersSummaryQuery>,
  signal?: AbortSignal,
): Promise<AdminUsersSummaryDto> {
  const { data } = await apiFetch<DataResponse<AdminUsersSummaryDto>>(
    "/api/admin/users/summary",
    { query: params, signal },
  );
  return data;
}

export async function getAdminUserDossier(
  userId: string,
  signal?: AbortSignal,
): Promise<AdminUserDossierDto> {
  const { data } = await apiFetch<DataResponse<AdminUserDossierDto>>(
    `/api/admin/users/${encodeURIComponent(userId)}`,
    { signal },
  );
  return data;
}

export async function verifyAdminUserEmail(
  userId: string,
  input: AdminUserActionReasonInput,
): Promise<{ emailVerified: boolean; alreadyVerified?: boolean }> {
  const { data } = await apiFetch<
    DataResponse<{ emailVerified: boolean; alreadyVerified?: boolean }>
  >(`/api/admin/users/${encodeURIComponent(userId)}/verify-email`, {
    method: "PATCH",
    body: input,
  });
  return data;
}

export async function changeAdminUserEmail(
  userId: string,
  input: AdminUserChangeEmailInput,
): Promise<{ email: string; emailVerified: boolean; revokedSessions: number }> {
  const { data } = await apiFetch<
    DataResponse<{
      email: string;
      emailVerified: boolean;
      revokedSessions: number;
    }>
  >(`/api/admin/users/${encodeURIComponent(userId)}/email`, {
    method: "PATCH",
    body: input,
  });
  return data;
}

export async function sendAdminUserPasswordReset(
  userId: string,
  input: AdminUserActionReasonInput,
): Promise<{
  sent: boolean;
  email: string;
  hasPasswordAccount: boolean;
  authProviders: string[];
  deliveryMode: "email" | "dev_log";
}> {
  const { data } = await apiFetch<
    DataResponse<{
      sent: boolean;
      email: string;
      hasPasswordAccount: boolean;
      authProviders: string[];
      deliveryMode: "email" | "dev_log";
    }>
  >(`/api/admin/users/${encodeURIComponent(userId)}/send-password-reset`, {
    method: "POST",
    body: input,
  });
  return data;
}

export async function mutateAdminUserNakama(
  userId: string,
  input: AdminUserNakamaMutationInput,
): Promise<{
  expiresAt: string | null;
  paidExpiresAt: string | null;
  complimentaryDaysBalance: number;
  isNakamaActive: boolean;
  idempotentReplay?: boolean;
}> {
  const { data } = await apiFetch<
    DataResponse<{
      expiresAt: string | null;
      paidExpiresAt: string | null;
      complimentaryDaysBalance: number;
      isNakamaActive: boolean;
      idempotentReplay?: boolean;
    }>
  >(`/api/admin/users/${encodeURIComponent(userId)}/nakama`, {
    method: "POST",
    body: input,
  });
  return data;
}

export async function banAdminUser(
  userId: string,
  input: AdminUserBanInput,
): Promise<{ banned: boolean; banExpires: string | null }> {
  const { data } = await apiFetch<
    DataResponse<{ banned: boolean; banExpires: string | null }>
  >(`/api/admin/users/${encodeURIComponent(userId)}/ban`, {
    method: "POST",
    body: input,
  });
  return data;
}

export async function unbanAdminUser(
  userId: string,
  input: AdminUserActionReasonInput,
): Promise<{ banned: boolean; alreadyUnbanned?: boolean }> {
  const { data } = await apiFetch<
    DataResponse<{ banned: boolean; alreadyUnbanned?: boolean }>
  >(`/api/admin/users/${encodeURIComponent(userId)}/unban`, {
    method: "POST",
    body: input,
  });
  return data;
}

export async function revokeAdminUserSessions(
  userId: string,
  input: AdminUserActionReasonInput,
  sessionId?: string,
): Promise<{ revokedCount: number }> {
  const path = sessionId
    ? `/api/admin/users/${encodeURIComponent(userId)}/sessions/${encodeURIComponent(sessionId)}`
    : `/api/admin/users/${encodeURIComponent(userId)}/sessions`;
  const { data } = await apiFetch<DataResponse<{ revokedCount: number }>>(
    path,
    {
      method: "DELETE",
      body: input,
    },
  );
  return data;
}

// ---------------- Economics & Affiliates (Tab 5) ---------------- //

export async function getAdminEconomicConfig(
  signal?: AbortSignal,
): Promise<PlatformEconomicConfigDto> {
  const { data } = await apiFetch<DataResponse<PlatformEconomicConfigDto>>(
    "/api/admin/economics/config",
    { signal },
  );
  return data;
}

export async function updateAdminEconomicConfig(
  input: AdminUpdateEconomicConfigInput,
): Promise<PlatformEconomicConfigDto> {
  const { data } = await apiFetch<DataResponse<PlatformEconomicConfigDto>>(
    "/api/admin/economics/config",
    {
      method: "PUT",
      body: input,
    },
  );
  return data;
}

export async function getAdminAffiliateCampaigns(
  params?: Partial<AdminAffiliateCampaignsQuery>,
  signal?: AbortSignal,
): Promise<AdminPaginatedResponse<AffiliateCampaignDto>> {
  return apiFetch<AdminPaginatedResponse<AffiliateCampaignDto>>(
    "/api/admin/economics/affiliates",
    { query: params, signal },
  );
}

export async function createAdminAffiliateCampaign(
  input: AdminCreateAffiliateCampaignInput,
): Promise<AffiliateCampaignDto> {
  const { data } = await apiFetch<DataResponse<AffiliateCampaignDto>>(
    "/api/admin/economics/affiliates",
    {
      method: "POST",
      body: input,
    },
  );
  return data;
}

export async function updateAdminAffiliateCampaign(
  campaignId: string,
  input: AdminUpdateAffiliateCampaignInput,
): Promise<AffiliateCampaignDto> {
  const { data } = await apiFetch<DataResponse<AffiliateCampaignDto>>(
    `/api/admin/economics/affiliates/${encodeURIComponent(campaignId)}`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return data;
}

// ---------------- Transactions & Orders (Tab 6) ---------------- //

export async function getAdminTransactionsSummary(
  params?: Partial<AdminTransactionsSummaryQuery>,
  signal?: AbortSignal,
): Promise<AdminTransactionsSummaryDto> {
  const { data } = await apiFetch<DataResponse<AdminTransactionsSummaryDto>>(
    "/api/admin/transactions/summary",
    { query: params, signal },
  );
  return data;
}

export async function getAdminMembershipOrders(
  params?: Partial<AdminTransactionsQuery>,
  signal?: AbortSignal,
): Promise<AdminPaginatedResponse<AdminMembershipOrderRowDto>> {
  return apiFetch<AdminPaginatedResponse<AdminMembershipOrderRowDto>>(
    "/api/admin/transactions/memberships",
    { query: params, signal },
  );
}

export async function getAdminBookPurchases(
  params?: Partial<AdminTransactionsQuery>,
  signal?: AbortSignal,
): Promise<AdminPaginatedResponse<AdminBookPurchaseRowDto>> {
  return apiFetch<AdminPaginatedResponse<AdminBookPurchaseRowDto>>(
    "/api/admin/transactions/books",
    { query: params, signal },
  );
}

export async function getAdminTransactionDetail(
  kind: "membership" | "book",
  orderId: string,
  signal?: AbortSignal,
): Promise<AdminTransactionDetailDto> {
  const segment = kind === "book" ? "books" : "memberships";
  const { data } = await apiFetch<DataResponse<AdminTransactionDetailDto>>(
    `/api/admin/transactions/${segment}/${encodeURIComponent(orderId)}`,
    { signal },
  );
  return data;
}

export async function reconcileAdminTransaction(
  kind: "membership" | "book",
  orderId: string,
): Promise<{
  orderId: string;
  previousStatus: string;
  currentStatus: string;
  reconciled: boolean;
}> {
  const segment = kind === "book" ? "books" : "memberships";
  const { data } = await apiFetch<
    DataResponse<{
      orderId: string;
      previousStatus: string;
      currentStatus: string;
      reconciled: boolean;
    }>
  >(
    `/api/admin/transactions/${segment}/${encodeURIComponent(orderId)}/reconcile`,
    { method: "POST" },
  );
  return data;
}

export async function refundAdminMembershipOrder(
  orderId: string,
  input: AdminRefundTransactionInput,
): Promise<{
  orderId: string;
  status: string;
  accessRevokedAt: string;
  reversedAmountIdr?: number;
  clawbackShortfallIdr?: number;
}> {
  const { data } = await apiFetch<
    DataResponse<{
      orderId: string;
      status: string;
      accessRevokedAt: string;
      reversedAmountIdr?: number;
      clawbackShortfallIdr?: number;
    }>
  >(
    `/api/admin/transactions/memberships/${encodeURIComponent(orderId)}/refund`,
    {
      method: "POST",
      body: input,
    },
  );
  return data;
}

export async function refundAdminBookPurchase(
  purchaseId: string,
  input: AdminRefundTransactionInput,
): Promise<{
  purchaseId: string;
  status: string;
  accessRevokedAt: string;
  reversedAmountIdr?: number;
  clawbackShortfallIdr?: number;
}> {
  const { data } = await apiFetch<
    DataResponse<{
      purchaseId: string;
      status: string;
      accessRevokedAt: string;
      reversedAmountIdr?: number;
      clawbackShortfallIdr?: number;
    }>
  >(`/api/admin/transactions/books/${encodeURIComponent(purchaseId)}/refund`, {
    method: "POST",
    body: input,
  });
  return data;
}

async function fetchAdminCsvBlob(
  path: string,
  query?: Record<string, string | number | boolean | undefined>,
): Promise<Blob> {
  const { API_URL } = await import("@/lib/env");
  const url = new URL(path, API_URL);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
  });
  if (!res.ok) {
    throw new Error(`Gagal mengunduh CSV (${res.status}).`);
  }
  return res.blob();
}

export function exportAdminTransactionsCsv(
  params?: Partial<AdminTransactionsQuery> & { kind?: "membership" | "book" },
): Promise<Blob> {
  const { kind, ...rest } = params ?? {};
  const segment = kind === "book" ? "books" : "memberships";
  return fetchAdminCsvBlob(
    `/api/admin/transactions/${segment}/export.csv`,
    rest,
  );
}

export function exportAdminRoyaltiesCsv(periodMonth?: string): Promise<Blob> {
  return fetchAdminCsvBlob(
    "/api/admin/payouts/royalties/export.csv",
    periodMonth ? { periodMonth } : undefined,
  );
}

export function exportAdminDisbursementsCsv(
  params?: Partial<AdminPayoutsQuery>,
): Promise<Blob> {
  return fetchAdminCsvBlob(
    "/api/admin/payouts/disbursements/export.csv",
    params,
  );
}

// ---------------- Escrow, Royalties & Payouts (Tab 7) ---------------- //

export async function getAdminCashReconciliation(
  signal?: AbortSignal,
): Promise<AdminCashReconciliationDto> {
  const { data } = await apiFetch<DataResponse<AdminCashReconciliationDto>>(
    "/api/admin/payouts/reconciliation",
    { signal },
  );
  return data;
}

export async function getAdminRoyaltyPreview(
  periodMonth?: string,
  signal?: AbortSignal,
): Promise<AdminRoyaltyPreviewDto> {
  const { data } = await apiFetch<DataResponse<AdminRoyaltyPreviewDto>>(
    "/api/admin/payouts/royalties",
    { query: periodMonth ? { periodMonth } : undefined, signal },
  );
  return data;
}

export async function lockAdminRoyaltyPeriod(
  input: AdminLockRoyaltyPeriodInput,
): Promise<AdminRoyaltyPreviewDto> {
  const { data } = await apiFetch<DataResponse<AdminRoyaltyPreviewDto>>(
    "/api/admin/payouts/royalties/lock",
    {
      method: "POST",
      body: input,
    },
  );
  return data;
}

export async function getAdminWalletAccounts(
  params?: Partial<AdminWalletAccountsQuery>,
  signal?: AbortSignal,
): Promise<AdminPaginatedResponse<AdminWalletAccountDto>> {
  return apiFetch<AdminPaginatedResponse<AdminWalletAccountDto>>(
    "/api/admin/payouts/wallets",
    { query: params, signal },
  );
}

export async function getAdminWalletEntries(
  walletId: string,
  params?: Partial<AdminWalletEntriesQuery>,
  signal?: AbortSignal,
): Promise<AdminPaginatedResponse<AdminWalletLedgerEntryDto>> {
  return apiFetch<AdminPaginatedResponse<AdminWalletLedgerEntryDto>>(
    `/api/admin/payouts/wallets/${encodeURIComponent(walletId)}/entries`,
    { query: params, signal },
  );
}

export async function releaseAdminMaturedEscrow(reason?: string): Promise<{
  releasedEntriesCount: number;
  releasedAmountIdr: number;
  hasMore: boolean;
}> {
  const { data } = await apiFetch<
    DataResponse<{
      releasedEntriesCount: number;
      releasedAmountIdr: number;
      hasMore: boolean;
    }>
  >("/api/admin/payouts/escrow/release", {
    method: "POST",
    body: reason ? { reason } : {},
  });
  return data;
}

export async function getAdminPayoutBankAccounts(
  params?: Partial<AdminBankAccountsQuery>,
  signal?: AbortSignal,
): Promise<AdminPaginatedResponse<AdminPayoutBankAccountDto>> {
  return apiFetch<AdminPaginatedResponse<AdminPayoutBankAccountDto>>(
    "/api/admin/payouts/bank-accounts",
    { query: params, signal },
  );
}

export async function verifyAdminPayoutBankAccount(
  bankId: string,
  input: AdminVerifyBankAccountInput,
): Promise<AdminPayoutBankAccountDto> {
  const { data } = await apiFetch<DataResponse<AdminPayoutBankAccountDto>>(
    `/api/admin/payouts/bank-accounts/${encodeURIComponent(bankId)}/verify`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return data;
}

export async function getAdminPayoutDisbursements(
  params?: Partial<AdminPayoutsQuery>,
  signal?: AbortSignal,
): Promise<AdminPaginatedResponse<AdminPayoutDisbursementDto>> {
  return apiFetch<AdminPaginatedResponse<AdminPayoutDisbursementDto>>(
    "/api/admin/payouts/disbursements",
    { query: params, signal },
  );
}

export async function processAdminPayoutDisbursement(
  disbursementId: string,
  input: AdminProcessPayoutInput,
): Promise<{
  id: string;
  status: string;
  referenceNumber?: string;
  gatewayTransactionId?: string;
}> {
  const { data } = await apiFetch<
    DataResponse<{
      id: string;
      status: string;
      referenceNumber?: string;
      gatewayTransactionId?: string;
    }>
  >(
    `/api/admin/payouts/disbursements/${encodeURIComponent(disbursementId)}/process`,
    {
      method: "POST",
      body: input,
    },
  );
  return data;
}

// ---------------- Catalog & Weekly Bulletin (Tab 3) ---------------- //

export async function getAdminCatalogSummary(
  signal?: AbortSignal,
): Promise<AdminCatalogSummaryDto> {
  const { data } = await apiFetch<DataResponse<AdminCatalogSummaryDto>>(
    "/api/admin/catalog/summary",
    { signal },
  );
  return data;
}

export async function getAdminCatalogBooks(
  params?: Partial<AdminCatalogQuery>,
  signal?: AbortSignal,
): Promise<AdminPaginatedResponse<AdminCatalogBookRowDto>> {
  return apiFetch<AdminPaginatedResponse<AdminCatalogBookRowDto>>(
    "/api/admin/catalog/books",
    { query: params, signal },
  );
}

export async function getAdminCatalogBookDetail(
  bookId: string,
  signal?: AbortSignal,
): Promise<AdminCatalogBookDetailDto> {
  const { data } = await apiFetch<DataResponse<AdminCatalogBookDetailDto>>(
    `/api/admin/catalog/books/${encodeURIComponent(bookId)}`,
    { signal },
  );
  return data;
}

export async function updateAdminCatalogBook(
  bookId: string,
  input: AdminUpdateBookInput,
): Promise<AdminCatalogBookRowDto> {
  const { data } = await apiFetch<DataResponse<AdminCatalogBookRowDto>>(
    `/api/admin/catalog/books/${encodeURIComponent(bookId)}`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return data;
}

// ---------------- Partner Ecosystem (Tab 4) ---------------- //

export async function getAdminPartnersSummary(
  signal?: AbortSignal,
): Promise<AdminPartnersSummaryDto> {
  const { data } = await apiFetch<DataResponse<AdminPartnersSummaryDto>>(
    "/api/admin/partners/summary",
    { signal },
  );
  return data;
}

export async function getAdminPartnerPublishers(
  params?: Partial<AdminPartnerPublishersQuery | AdminPartnersQuery>,
  signal?: AbortSignal,
): Promise<AdminPaginatedResponse<AdminPartnerPublisherRowDto>> {
  return apiFetch<AdminPaginatedResponse<AdminPartnerPublisherRowDto>>(
    "/api/admin/partners/publishers",
    { query: params, signal },
  );
}

export async function getAdminPartnerPublisherDossier(
  publisherId: string,
  signal?: AbortSignal,
): Promise<AdminPartnerPublisherDossierDto> {
  const { data } = await apiFetch<
    DataResponse<AdminPartnerPublisherDossierDto>
  >(`/api/admin/partners/publishers/${encodeURIComponent(publisherId)}`, {
    signal,
  });
  return data;
}

export async function updateAdminPublisherLegality(
  publisherId: string,
  input: AdminUpdatePublisherLegalityInput,
): Promise<AdminPartnerPublisherDossierDto> {
  const { data } = await apiFetch<
    DataResponse<AdminPartnerPublisherDossierDto>
  >(`/api/admin/partners/publishers/${encodeURIComponent(publisherId)}`, {
    method: "PATCH",
    body: input,
  });
  return data;
}

export async function getAdminPublisherMembers(
  publisherId: string,
  signal?: AbortSignal,
): Promise<AdminPartnerMemberDto[]> {
  const { data } = await apiFetch<DataResponse<AdminPartnerMemberDto[]>>(
    `/api/admin/partners/publishers/${encodeURIComponent(publisherId)}/members`,
    { signal },
  );
  return data;
}

export async function addAdminPublisherMember(
  publisherId: string,
  input: AdminAddPublisherMemberInput,
): Promise<AdminPartnerMemberDto> {
  const { data } = await apiFetch<DataResponse<AdminPartnerMemberDto>>(
    `/api/admin/partners/publishers/${encodeURIComponent(publisherId)}/members`,
    {
      method: "POST",
      body: input,
    },
  );
  return data;
}

export async function updateAdminPublisherMemberRole(
  publisherId: string,
  memberId: string,
  input: AdminUpdatePublisherMemberRoleInput,
): Promise<AdminPartnerMemberDto> {
  const { data } = await apiFetch<DataResponse<AdminPartnerMemberDto>>(
    `/api/admin/partners/publishers/${encodeURIComponent(publisherId)}/members/${encodeURIComponent(memberId)}`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return data;
}

export async function removeAdminPublisherMember(
  publisherId: string,
  memberId: string,
  reason?: string,
): Promise<{ removed: boolean }> {
  const { data } = await apiFetch<DataResponse<{ removed: boolean }>>(
    `/api/admin/partners/publishers/${encodeURIComponent(publisherId)}/members/${encodeURIComponent(memberId)}`,
    {
      method: "DELETE",
      body: reason ? { reason } : undefined,
    },
  );
  return data;
}

export async function getAdminPartnerAuthors(
  params?: Partial<AdminPartnerAuthorsQuery>,
  signal?: AbortSignal,
): Promise<AdminPaginatedResponse<AdminPartnerAuthorRowDto>> {
  return apiFetch<AdminPaginatedResponse<AdminPartnerAuthorRowDto>>(
    "/api/admin/partners/authors",
    { query: params, signal },
  );
}

export async function getAdminPartnerAuthorDossier(
  applicationId: string,
  signal?: AbortSignal,
): Promise<AdminPartnerAuthorDossierDto> {
  const { data } = await apiFetch<DataResponse<AdminPartnerAuthorDossierDto>>(
    `/api/admin/partners/authors/${encodeURIComponent(applicationId)}`,
    { signal },
  );
  return data;
}

export async function updateAdminAuthorBookLink(
  applicationId: string,
  input: AdminAuthorBookLinkInput,
): Promise<AdminPartnerAuthorDossierDto> {
  const { data } = await apiFetch<DataResponse<AdminPartnerAuthorDossierDto>>(
    `/api/admin/partners/authors/${encodeURIComponent(applicationId)}/books`,
    {
      method: "POST",
      body: input,
    },
  );
  return data;
}

export async function getAdminPartnerCommunities(
  params?: Partial<AdminPartnerCommunitiesQuery | AdminPartnersQuery>,
  signal?: AbortSignal,
): Promise<AdminPaginatedResponse<AdminPartnerCommunityRowDto>> {
  return apiFetch<AdminPaginatedResponse<AdminPartnerCommunityRowDto>>(
    "/api/admin/partners/communities",
    { query: params, signal },
  );
}

export async function getAdminPartnerCommunityDossier(
  calendarId: string,
  signal?: AbortSignal,
): Promise<AdminPartnerCommunityDossierDto> {
  const { data } = await apiFetch<
    DataResponse<AdminPartnerCommunityDossierDto>
  >(`/api/admin/partners/communities/${encodeURIComponent(calendarId)}`, {
    signal,
  });
  return data;
}

export async function getAdminCommunityMembers(
  calendarId: string,
  signal?: AbortSignal,
): Promise<AdminPartnerMemberDto[]> {
  const { data } = await apiFetch<DataResponse<AdminPartnerMemberDto[]>>(
    `/api/admin/partners/communities/${encodeURIComponent(calendarId)}/members`,
    { signal },
  );
  return data;
}

export async function addAdminCommunityMember(
  calendarId: string,
  input: AdminAddCommunityMemberInput,
): Promise<AdminPartnerMemberDto> {
  const { data } = await apiFetch<DataResponse<AdminPartnerMemberDto>>(
    `/api/admin/partners/communities/${encodeURIComponent(calendarId)}/members`,
    {
      method: "POST",
      body: input,
    },
  );
  return data;
}

export async function updateAdminCommunityMemberRole(
  calendarId: string,
  memberId: string,
  input: AdminUpdateCommunityMemberRoleInput,
): Promise<AdminPartnerMemberDto> {
  const { data } = await apiFetch<DataResponse<AdminPartnerMemberDto>>(
    `/api/admin/partners/communities/${encodeURIComponent(calendarId)}/members/${encodeURIComponent(memberId)}`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return data;
}

export async function removeAdminCommunityMember(
  calendarId: string,
  memberId: string,
  reason?: string,
): Promise<{ removed: boolean }> {
  const { data } = await apiFetch<DataResponse<{ removed: boolean }>>(
    `/api/admin/partners/communities/${encodeURIComponent(calendarId)}/members/${encodeURIComponent(memberId)}`,
    {
      method: "DELETE",
      body: reason ? { reason } : undefined,
    },
  );
  return data;
}

// ---------------- Events & Event Reports (Tab 8) ---------------- //

export async function getAdminEvents(
  params?: Partial<AdminEventsQuery>,
  signal?: AbortSignal,
): Promise<AdminEventsListResponse> {
  return apiFetch<AdminEventsListResponse>("/api/admin/events", {
    query: params,
    signal,
  });
}

export async function moderateAdminEvent(
  eventId: string,
  input: AdminModerateEventInput,
): Promise<{ id: string; status: string }> {
  const { data } = await apiFetch<DataResponse<{ id: string; status: string }>>(
    `/api/admin/events/${encodeURIComponent(eventId)}/moderate`,
    { method: "PATCH", body: input },
  );
  return data;
}

export async function getAdminEventReports(
  params?: Partial<AdminEventReportsQuery>,
  signal?: AbortSignal,
): Promise<AdminPaginatedResponse<AdminEventReportRowDto>> {
  return apiFetch<AdminPaginatedResponse<AdminEventReportRowDto>>(
    "/api/admin/event-reports",
    { query: params, signal },
  );
}

export async function resolveAdminEventReport(
  reportId: string,
  input: AdminResolveEventReportInput,
): Promise<{ id: string; status: string; eventCanceled: boolean }> {
  const { data } = await apiFetch<
    DataResponse<{ id: string; status: string; eventCanceled: boolean }>
  >(`/api/admin/event-reports/${encodeURIComponent(reportId)}/resolve`, {
    method: "PATCH",
    body: input,
  });
  return data;
}

// UGC Content Moderation (Tab 10)

export async function getAdminModerationSummary(
  signal?: AbortSignal,
): Promise<AdminModerationSummaryDto> {
  const { data } = await apiFetch<DataResponse<AdminModerationSummaryDto>>(
    "/api/admin/moderation/summary",
    { signal },
  );
  return data;
}

export async function getAdminModerationReports(
  params?: Partial<AdminContentReportsQuery>,
  signal?: AbortSignal,
): Promise<AdminPaginatedResponse<AdminContentReportRowDto>> {
  return apiFetch<AdminPaginatedResponse<AdminContentReportRowDto>>(
    "/api/admin/moderation/reports",
    { query: params, signal },
  );
}

export async function resolveAdminModerationReport(
  reportId: string,
  input: AdminResolveContentReportInput,
): Promise<{ id: string; status: string; targetActionTaken: boolean }> {
  const { data } = await apiFetch<
    DataResponse<{ id: string; status: string; targetActionTaken: boolean }>
  >(`/api/admin/moderation/reports/${encodeURIComponent(reportId)}/resolve`, {
    method: "PATCH",
    body: input,
  });
  return data;
}

export async function getAdminModerationReviews(
  params?: Partial<AdminModerationQuery>,
  signal?: AbortSignal,
): Promise<AdminPaginatedResponse<AdminBookReviewModerationRowDto>> {
  return apiFetch<AdminPaginatedResponse<AdminBookReviewModerationRowDto>>(
    "/api/admin/moderation/reviews",
    { query: params, signal },
  );
}

export async function deleteAdminModerationReview(
  reviewId: string,
  input: AdminModerationReasonInput,
): Promise<{ deleted: boolean; bookId: string }> {
  const { data } = await apiFetch<
    DataResponse<{ deleted: boolean; bookId: string }>
  >(`/api/admin/moderation/reviews/${encodeURIComponent(reviewId)}/delete`, {
    method: "POST",
    body: input,
  });
  return data;
}

export async function getAdminModerationComments(
  params?: Partial<AdminModerationQuery>,
  signal?: AbortSignal,
): Promise<AdminPaginatedResponse<AdminParagraphCommentModerationRowDto>> {
  return apiFetch<
    AdminPaginatedResponse<AdminParagraphCommentModerationRowDto>
  >("/api/admin/moderation/comments", { query: params, signal });
}

export async function deleteAdminModerationComment(
  commentId: string,
  input: AdminModerationReasonInput,
): Promise<{ deleted: boolean }> {
  const { data } = await apiFetch<DataResponse<{ deleted: boolean }>>(
    `/api/admin/moderation/comments/${encodeURIComponent(commentId)}/delete`,
    { method: "POST", body: input },
  );
  return data;
}

export async function getAdminModerationPosts(
  params?: Partial<AdminModerationQuery>,
  signal?: AbortSignal,
): Promise<AdminPaginatedResponse<AdminCreatorPostModerationRowDto>> {
  return apiFetch<AdminPaginatedResponse<AdminCreatorPostModerationRowDto>>(
    "/api/admin/moderation/posts",
    { query: params, signal },
  );
}

export async function unpublishAdminModerationPost(
  postId: string,
  input: AdminModerationReasonInput,
): Promise<{ id: string; status: string }> {
  const { data } = await apiFetch<DataResponse<{ id: string; status: string }>>(
    `/api/admin/moderation/posts/${encodeURIComponent(postId)}/unpublish`,
    { method: "POST", body: input },
  );
  return data;
}

export async function unpublishAdminFeedItem(
  itemId: string,
  input: AdminUnpublishFeedItemInput,
): Promise<{ id: string; kind: string; status: string }> {
  const { data } = await apiFetch<
    DataResponse<{ id: string; kind: string; status: string }>
  >(`/api/admin/moderation/feed/${encodeURIComponent(itemId)}/unpublish`, {
    method: "POST",
    body: input,
  });
  return data;
}

export async function manualFreezeAdminDrmReader(
  input: AdminDrmManualFreezeInput,
): Promise<{ suspensionId: string; userId: string; status: string }> {
  const { data } = await apiFetch<
    DataResponse<{ suspensionId: string; userId: string; status: string }>
  >("/api/admin/drm/manual-freeze", {
    method: "POST",
    body: input,
  });
  return data;
}

// ---------------- Community Calendars ---------------- //

export async function getAdminCalendars(
  params?: AdminListQueryInput,
  signal?: AbortSignal,
): Promise<AdminCalendarDto[]> {
  const { data } = await apiFetch<DataResponse<AdminCalendarDto[]>>(
    "/api/admin/calendars",
    {
      query: params,
      signal,
    },
  );
  return data;
}

export async function verifyCalendar(
  id: string,
  input: AdminVerifyCalendarInput,
): Promise<AdminCalendarDto> {
  const { data } = await apiFetch<DataResponse<AdminCalendarDto>>(
    `/api/admin/calendars/${encodeURIComponent(id)}/verify`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return data;
}

// ---------------- Author Applications ---------------- //

export async function getAdminAuthorApplications(
  params?: AdminListQueryInput,
  signal?: AbortSignal,
): Promise<AdminAuthorApplicationDto[]> {
  const { data } = await apiFetch<DataResponse<AdminAuthorApplicationDto[]>>(
    "/api/admin/author-applications",
    {
      query: params,
      signal,
    },
  );
  return data;
}

export async function reviewAuthorApplication(
  id: string,
  input: AdminReviewAuthorApplicationInput,
): Promise<AdminAuthorApplicationDto> {
  const { data } = await apiFetch<DataResponse<AdminAuthorApplicationDto>>(
    `/api/admin/author-applications/${encodeURIComponent(id)}/review`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return data;
}

// ---------------- Publishers Verification ---------------- //

export async function getAdminPublishers(
  params?: AdminListQueryInput,
  signal?: AbortSignal,
): Promise<PublisherDto[]> {
  const { data } = await apiFetch<DataResponse<PublisherDto[]>>(
    "/api/admin/publishers",
    {
      query: params,
      signal,
    },
  );
  return data;
}

export async function verifyPublisher(
  id: string,
  input: AdminVerifyPublisherInput,
): Promise<PublisherDto> {
  const { data } = await apiFetch<DataResponse<PublisherDto>>(
    `/api/admin/publishers/${encodeURIComponent(id)}/verify`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return data;
}

// ---------------- Claim Code Batches (Skema A Phygital) ---------------- //

export async function createClaimBatch(
  input: CreateClaimBatchInput,
): Promise<AdminCreateClaimBatchResultDto> {
  const { data } = await apiFetch<DataResponse<AdminCreateClaimBatchResultDto>>(
    "/api/admin/claim-batches",
    {
      method: "POST",
      body: input,
    },
  );
  return data;
}

export async function getClaimBatchCodes(
  batchId: string,
  signal?: AbortSignal,
): Promise<AdminClaimBatchCodesDto> {
  const { data } = await apiFetch<DataResponse<AdminClaimBatchCodesDto>>(
    `/api/admin/claim-batches/${encodeURIComponent(batchId)}/codes`,
    { signal },
  );
  return data;
}

// ---------------- DRM Security Audit Monitoring ---------------- //

export function getAdminDrmEvents(
  params?: AdminDrmEventsQueryInput,
  signal?: AbortSignal,
): Promise<AdminDrmEventsListResponse> {
  return apiFetch<AdminDrmEventsListResponse>("/api/admin/drm-events", {
    query: params,
    signal,
  });
}

export async function traceAdminDrmWatermark(
  watermarkCode: string,
  signal?: AbortSignal,
): Promise<DrmWatermarkTraceDto> {
  const { data } = await apiFetch<DataResponse<DrmWatermarkTraceDto>>(
    `/api/admin/drm-events/trace/${encodeURIComponent(watermarkCode)}`,
    { signal },
  );
  return data;
}

export function getAdminDrmSuspensions(
  params?: AdminDrmSuspensionsQueryInput,
  signal?: AbortSignal,
): Promise<AdminDrmSuspensionsListResponse> {
  return apiFetch<AdminDrmSuspensionsListResponse>(
    "/api/admin/drm-suspensions",
    {
      query: params,
      signal,
    },
  );
}

export async function reviewAdminDrmSuspension(
  id: string,
  input: AdminReviewDrmAppealInput,
): Promise<DrmReaderSuspensionDto> {
  const { data } = await apiFetch<DataResponse<DrmReaderSuspensionDto>>(
    `/api/admin/drm-suspensions/${encodeURIComponent(id)}/review`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return data;
}

export async function downloadAdminDrmForensicBundle(
  watermarkCode: string,
  format: "json" | "csv",
): Promise<{ filename: string; blob: Blob }> {
  const url = `${API_URL}/api/admin/drm-events/trace/${encodeURIComponent(watermarkCode)}/export?format=${encodeURIComponent(format)}`;
  const res = await fetch(url, {
    method: "GET",
    credentials: "include",
  });
  if (!res.ok) {
    let message = "Gagal mengunduh paket bukti forensik.";
    let code = "EXPORT_FAILED";
    try {
      const parsed = (await res.json()) as {
        error?: { code?: string; message?: string };
      };
      if (parsed.error?.message) message = parsed.error.message;
      if (parsed.error?.code) code = parsed.error.code;
    } catch {
      // Ignore non-JSON error body
    }
    throw new ApiError(res.status, code, message);
  }
  const blob = await res.blob();
  const ext = format === "csv" ? "csv" : "json";
  const filename = `anzabook-drm-forensic-${watermarkCode.trim().toLowerCase()}.${ext}`;
  return { filename, blob };
}

// Reading Spots Moderation

export async function getAdminSpots(
  params?: ListAdminSpotsQueryInput,
  signal?: AbortSignal,
): Promise<AdminSpotsListResponse> {
  return apiFetch<AdminSpotsListResponse>("/api/admin/spots", {
    query: {
      status: params?.status,
      hasOpenReports: params?.hasOpenReports,
      countryCode: params?.countryCode || undefined,
      city: params?.city?.trim() || undefined,
      category: params?.category || undefined,
      q: params?.q?.trim() || undefined,
      limit: params?.limit,
      offset: params?.offset,
    },
    signal,
  });
}

export async function createAdminSpot(
  input: AdminCreateSpotInput,
): Promise<AdminSpotModerationItemDto> {
  const { data } = await apiFetch<DataResponse<AdminSpotModerationItemDto>>(
    "/api/admin/spots",
    {
      method: "POST",
      body: input,
    },
  );
  return data;
}

export async function moderateAdminSpot(
  id: string,
  input: ModerateSpotInput,
): Promise<AdminSpotModerationItemDto> {
  const { data } = await apiFetch<DataResponse<AdminSpotModerationItemDto>>(
    `/api/admin/spots/${encodeURIComponent(id)}/moderate`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return data;
}

export async function resolveAdminSpotReport(
  spotId: string,
  reportId: string,
  input: AdminResolveSpotReportInput,
): Promise<{ id: string; spotId: string; status: "resolved" | "dismissed" }> {
  const { data } = await apiFetch<
    DataResponse<{
      id: string;
      spotId: string;
      status: "resolved" | "dismissed";
    }>
  >(
    `/api/admin/spots/${encodeURIComponent(spotId)}/reports/${encodeURIComponent(reportId)}/resolve`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return data;
}

export async function getAdminSpotReviews(
  spotId: string,
  params?: Partial<AdminSpotReviewsQuery>,
  signal?: AbortSignal,
): Promise<AdminPaginatedResponse<AdminSpotReviewModerationRowDto>> {
  return apiFetch<AdminPaginatedResponse<AdminSpotReviewModerationRowDto>>(
    `/api/admin/spots/${encodeURIComponent(spotId)}/reviews`,
    { query: params, signal },
  );
}

export async function deleteAdminSpotReview(
  spotId: string,
  reviewId: string,
  input: AdminDeleteSpotReviewInput,
): Promise<{
  deleted: boolean;
  spotId: string;
  ratingAvg: number;
  ratingCount: number;
  resolvedReportsCount: number;
}> {
  const { data } = await apiFetch<
    DataResponse<{
      deleted: boolean;
      spotId: string;
      ratingAvg: number;
      ratingCount: number;
      resolvedReportsCount: number;
    }>
  >(
    `/api/admin/spots/${encodeURIComponent(spotId)}/reviews/${encodeURIComponent(reviewId)}/delete`,
    {
      method: "POST",
      body: input,
    },
  );
  return data;
}
