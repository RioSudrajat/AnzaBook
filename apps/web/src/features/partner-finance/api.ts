import type {
  AdminPayoutBankAccountDto,
  AdminPayoutDisbursementDto,
  AffiliateCampaignDto,
  PartnerFinanceOverviewDto,
  PublicEconomicRatesDto,
} from "@starter/shared/types";
import type {
  PartnerCreateAffiliateCampaignInput,
  PartnerCreatePayoutRequestInput,
  PartnerRegisterBankAccountInput,
  PartnerUpdateAffiliateCampaignInput,
  PartnerWalletScopeQuery,
} from "@starter/shared/validators/partner-finance";
import { apiFetch } from "@/lib/api/client";

function toSearchParams(params: Record<string, string | number | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === "") continue;
    sp.set(k, String(v));
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

export async function fetchPublicEconomicRates(): Promise<PublicEconomicRatesDto> {
  const res = await apiFetch<{ data: PublicEconomicRatesDto }>(
    "/api/economics/public-rates",
  );
  return res.data;
}

export async function fetchPartnerFinanceOverview(
  query: Partial<PartnerWalletScopeQuery> &
    Pick<PartnerWalletScopeQuery, "ownerType" | "ownerId">,
): Promise<PartnerFinanceOverviewDto> {
  const qs = toSearchParams({
    ownerType: query.ownerType,
    ownerId: query.ownerId,
    limit: query.limit ?? 25,
    offset: query.offset ?? 0,
  });
  const res = await apiFetch<{ data: PartnerFinanceOverviewDto }>(
    `/api/partner-finance/overview${qs}`,
  );
  return res.data;
}

export async function registerPartnerBankAccount(
  input: PartnerRegisterBankAccountInput,
): Promise<AdminPayoutBankAccountDto> {
  const res = await apiFetch<{ data: AdminPayoutBankAccountDto }>(
    "/api/partner-finance/bank-accounts",
    {
      method: "POST",
      body: input,
    },
  );
  return res.data;
}

export async function createPartnerPayoutRequest(
  input: PartnerCreatePayoutRequestInput,
): Promise<AdminPayoutDisbursementDto> {
  const res = await apiFetch<{ data: AdminPayoutDisbursementDto }>(
    "/api/partner-finance/payouts",
    {
      method: "POST",
      body: input,
    },
  );
  return res.data;
}

export async function fetchPartnerAffiliateCampaigns(
  ownerType: "publisher" | "author",
  ownerId: string,
): Promise<AffiliateCampaignDto[]> {
  const qs = toSearchParams({ ownerType, ownerId });
  const res = await apiFetch<{ data: AffiliateCampaignDto[] }>(
    `/api/partner-finance/affiliates${qs}`,
  );
  return res.data;
}

export async function createPartnerAffiliateCampaign(
  input: PartnerCreateAffiliateCampaignInput,
): Promise<AffiliateCampaignDto> {
  const res = await apiFetch<{ data: AffiliateCampaignDto }>(
    "/api/partner-finance/affiliates",
    {
      method: "POST",
      body: input,
    },
  );
  return res.data;
}

export async function updatePartnerAffiliateCampaign(
  id: string,
  input: PartnerUpdateAffiliateCampaignInput,
): Promise<AffiliateCampaignDto> {
  const res = await apiFetch<{ data: AffiliateCampaignDto }>(
    `/api/partner-finance/affiliates/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return res.data;
}
