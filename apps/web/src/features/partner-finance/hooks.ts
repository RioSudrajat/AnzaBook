import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  PartnerCreateAffiliateCampaignInput,
  PartnerCreatePayoutRequestInput,
  PartnerOwnerType,
  PartnerRegisterBankAccountInput,
  PartnerUpdateAffiliateCampaignInput,
} from "@starter/shared/validators/partner-finance";
import {
  createPartnerAffiliateCampaign,
  createPartnerPayoutRequest,
  registerPartnerBankAccount,
  updatePartnerAffiliateCampaign,
} from "./api";
import {
  partnerAffiliateCampaignsQuery,
  partnerFinanceKeys,
  partnerFinanceOverviewQuery,
  publicEconomicRatesQuery,
} from "./queries";

export function usePublicEconomicRates(enabled = true) {
  return useQuery({
    ...publicEconomicRatesQuery(),
    enabled,
  });
}

export function usePartnerFinanceOverview(
  ownerType: PartnerOwnerType,
  ownerId: string,
  options: { limit?: number; offset?: number; enabled?: boolean } = {},
) {
  return useQuery({
    ...partnerFinanceOverviewQuery(ownerType, ownerId, {
      limit: options.limit,
      offset: options.offset,
    }),
    enabled: Boolean(ownerId) && (options.enabled ?? true),
  });
}

export function usePartnerAffiliateCampaigns(
  ownerType: "publisher" | "author",
  ownerId: string,
  enabled = true,
) {
  return useQuery({
    ...partnerAffiliateCampaignsQuery(ownerType, ownerId),
    enabled: Boolean(ownerId) && enabled,
  });
}

export function useRegisterPartnerBankAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PartnerRegisterBankAccountInput) =>
      registerPartnerBankAccount(input),
    onSuccess: (_data, variables) => {
      void qc.invalidateQueries({
        queryKey: [
          ...partnerFinanceKeys.all,
          "overview",
          variables.ownerType,
          variables.ownerId,
        ],
      });
    },
  });
}

export function useCreatePartnerPayoutRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PartnerCreatePayoutRequestInput) =>
      createPartnerPayoutRequest(input),
    onSuccess: (_data, variables) => {
      void qc.invalidateQueries({
        queryKey: [
          ...partnerFinanceKeys.all,
          "overview",
          variables.ownerType,
          variables.ownerId,
        ],
      });
    },
  });
}

export function useCreatePartnerAffiliateCampaign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PartnerCreateAffiliateCampaignInput) =>
      createPartnerAffiliateCampaign(input),
    onSuccess: (_data, variables) => {
      void qc.invalidateQueries({
        queryKey: partnerFinanceKeys.affiliates(
          variables.ownerType,
          variables.ownerId,
        ),
      });
    },
  });
}

export function useUpdatePartnerAffiliateCampaign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: PartnerUpdateAffiliateCampaignInput;
    }) => updatePartnerAffiliateCampaign(id, input),
    onSuccess: (_data, variables) => {
      void qc.invalidateQueries({
        queryKey: partnerFinanceKeys.affiliates(
          variables.input.ownerType,
          variables.input.ownerId,
        ),
      });
    },
  });
}
