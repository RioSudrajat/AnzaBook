import { queryOptions } from "@tanstack/react-query";
import type { PartnerOwnerType } from "@starter/shared/validators/partner-finance";
import {
  fetchPartnerAffiliateCampaigns,
  fetchPartnerFinanceOverview,
  fetchPublicEconomicRates,
} from "./api";

export const partnerFinanceKeys = {
  all: ["partner-finance"] as const,
  publicRates: () => [...partnerFinanceKeys.all, "public-rates"] as const,
  overview: (
    ownerType: PartnerOwnerType,
    ownerId: string,
    limit: number,
    offset: number,
  ) =>
    [
      ...partnerFinanceKeys.all,
      "overview",
      ownerType,
      ownerId,
      limit,
      offset,
    ] as const,
  affiliates: (ownerType: "publisher" | "author", ownerId: string) =>
    [...partnerFinanceKeys.all, "affiliates", ownerType, ownerId] as const,
};

export function publicEconomicRatesQuery() {
  return queryOptions({
    queryKey: partnerFinanceKeys.publicRates(),
    queryFn: fetchPublicEconomicRates,
    staleTime: 60_000,
  });
}

export function partnerFinanceOverviewQuery(
  ownerType: PartnerOwnerType,
  ownerId: string,
  options: { limit?: number; offset?: number } = {},
) {
  const limit = options.limit ?? 25;
  const offset = options.offset ?? 0;
  return queryOptions({
    queryKey: partnerFinanceKeys.overview(ownerType, ownerId, limit, offset),
    queryFn: () =>
      fetchPartnerFinanceOverview({ ownerType, ownerId, limit, offset }),
    staleTime: 20_000,
  });
}

export function partnerAffiliateCampaignsQuery(
  ownerType: "publisher" | "author",
  ownerId: string,
) {
  return queryOptions({
    queryKey: partnerFinanceKeys.affiliates(ownerType, ownerId),
    queryFn: () => fetchPartnerAffiliateCampaigns(ownerType, ownerId),
    staleTime: 20_000,
  });
}
