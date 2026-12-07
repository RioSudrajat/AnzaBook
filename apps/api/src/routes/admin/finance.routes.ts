import {
  adminAffiliateCampaignsQuerySchema,
  adminCreateAffiliateCampaignSchema,
  adminLockRoyaltyPeriodSchema,
  adminPayoutsQuerySchema,
  adminProcessPayoutSchema,
  adminRefundTransactionSchema,
  adminRoyaltyPeriodQuerySchema,
  adminTransactionsQuerySchema,
  adminUpdateAffiliateCampaignSchema,
  adminUpdateEconomicConfigSchema,
  adminVerifyBankAccountSchema,
  adminWalletAccountsQuerySchema,
} from "@starter/shared/validators/admin";
import { createClaimBatchSchema } from "@starter/shared/validators/publisher";
import { Router } from "express";
import { requirePermission } from "../../middleware/auth";
import { jsonBody } from "../../middleware/body";
import {
  createAdminClaimBatch,
  getAdminClaimBatchCodes,
} from "../../services/admin-cms.service";
import {
  createAffiliateCampaign,
  getActiveEconomicConfig,
  listAffiliateCampaigns,
  updateAffiliateCampaign,
  updateEconomicConfig,
} from "../../services/admin-economics.service";
import {
  getAdminTransactionsSummary,
  listAdminBookPurchases,
  listAdminMembershipOrders,
  listPayoutBankAccounts,
  listPayoutDisbursements,
  listWalletAccounts,
  listWalletLedgerEntries,
  lockMonthlyRoyaltySettlement,
  previewMonthlyRoyaltySettlement,
  processPayoutDisbursement,
  refundAdminMembershipOrder,
  verifyPayoutBankAccount,
} from "../../services/admin-finance.service";
import {
  getCashReconciliation,
  releaseMaturedEscrow,
} from "../../services/ledger.service";
import { getAdminActor, parseUuidParam } from "./shared";

export const adminFinanceRouter = Router();

adminFinanceRouter.get(
  "/economics/config",
  requirePermission({ economics: ["read"] }),
  async (_req, res) => {
    const config = await getActiveEconomicConfig();
    res.json({ data: config });
  },
);

adminFinanceRouter.put(
  "/economics/config",
  requirePermission({ economics: ["manage-fees"] }),
  jsonBody,
  async (req, res) => {
    const input = adminUpdateEconomicConfigSchema.parse(req.body);
    const updated = await updateEconomicConfig(getAdminActor(req), input);
    res.json({ data: updated });
  },
);

adminFinanceRouter.get(
  "/economics/affiliates",
  requirePermission({ economics: ["read"] }),
  async (req, res) => {
    const query = adminAffiliateCampaignsQuerySchema.parse(req.query);
    const result = await listAffiliateCampaigns(query);
    res.json(result);
  },
);

adminFinanceRouter.post(
  "/economics/affiliates",
  requirePermission({ economics: ["manage-affiliates"] }),
  jsonBody,
  async (req, res) => {
    const input = adminCreateAffiliateCampaignSchema.parse(req.body);
    const created = await createAffiliateCampaign(getAdminActor(req), input);
    res.status(201).json({ data: created });
  },
);

adminFinanceRouter.patch(
  "/economics/affiliates/:campaignId",
  requirePermission({ economics: ["manage-affiliates"] }),
  jsonBody,
  async (req, res) => {
    const campaignId = parseUuidParam(req.params.campaignId);
    const input = adminUpdateAffiliateCampaignSchema.parse(req.body);
    const updated = await updateAffiliateCampaign(
      getAdminActor(req),
      campaignId,
      input,
    );
    res.json({ data: updated });
  },
);

adminFinanceRouter.get(
  "/transactions/summary",
  requirePermission({ finance: ["read-summary"] }),
  async (_req, res) => {
    const summary = await getAdminTransactionsSummary();
    res.json({ data: summary });
  },
);

adminFinanceRouter.get(
  "/transactions/memberships",
  requirePermission({ finance: ["read-orders"] }),
  async (req, res) => {
    const query = adminTransactionsQuerySchema.parse(req.query);
    const result = await listAdminMembershipOrders(query);
    res.json(result);
  },
);

adminFinanceRouter.get(
  "/transactions/books",
  requirePermission({ finance: ["read-orders"] }),
  async (req, res) => {
    const query = adminTransactionsQuerySchema.parse(req.query);
    const result = await listAdminBookPurchases(query);
    res.json(result);
  },
);

adminFinanceRouter.post(
  "/transactions/memberships/:orderId/refund",
  requirePermission({ finance: ["manage"] }),
  jsonBody,
  async (req, res) => {
    const orderId = parseUuidParam(req.params.orderId);
    const input = adminRefundTransactionSchema.parse(req.body);
    const result = await refundAdminMembershipOrder(
      getAdminActor(req),
      orderId,
      input,
    );
    res.json({ data: result });
  },
);

adminFinanceRouter.get(
  "/payouts/reconciliation",
  requirePermission({ finance: ["read-summary"] }),
  async (_req, res) => {
    const summary = await getCashReconciliation();
    res.json({ data: summary });
  },
);

adminFinanceRouter.get(
  "/payouts/royalties",
  requirePermission({ finance: ["read-summary"] }),
  async (req, res) => {
    const query = adminRoyaltyPeriodQuerySchema.parse(req.query);
    const preview = await previewMonthlyRoyaltySettlement(query.periodMonth);
    res.json({ data: preview });
  },
);

adminFinanceRouter.post(
  "/payouts/royalties/lock",
  requirePermission({ finance: ["manage"] }),
  jsonBody,
  async (req, res) => {
    const input = adminLockRoyaltyPeriodSchema.parse(req.body);
    const locked = await lockMonthlyRoyaltySettlement(
      getAdminActor(req),
      input,
    );
    res.json({ data: locked });
  },
);

adminFinanceRouter.get(
  "/payouts/wallets",
  requirePermission({ finance: ["read-summary"] }),
  async (req, res) => {
    const query = adminWalletAccountsQuerySchema.parse(req.query);
    const result = await listWalletAccounts(query);
    res.json(result);
  },
);

adminFinanceRouter.get(
  "/payouts/wallets/:walletId/entries",
  requirePermission({ finance: ["read-summary"] }),
  async (req, res) => {
    const walletId = parseUuidParam(req.params.walletId);
    const entries = await listWalletLedgerEntries(walletId);
    res.json({ data: entries });
  },
);

adminFinanceRouter.post(
  "/payouts/escrow/release",
  requirePermission({ finance: ["manage"] }),
  async (req, res) => {
    const result = await releaseMaturedEscrow(new Date(), getAdminActor(req));
    res.json({ data: result });
  },
);

adminFinanceRouter.get(
  "/payouts/bank-accounts",
  requirePermission({ finance: ["read-summary"] }),
  async (req, res) => {
    const status =
      typeof req.query.status === "string" ? req.query.status : undefined;
    const accounts = await listPayoutBankAccounts(status);
    res.json({ data: accounts });
  },
);

adminFinanceRouter.patch(
  "/payouts/bank-accounts/:bankId/verify",
  requirePermission({ finance: ["manage"] }),
  jsonBody,
  async (req, res) => {
    const bankId = parseUuidParam(req.params.bankId);
    const input = adminVerifyBankAccountSchema.parse(req.body);
    const updated = await verifyPayoutBankAccount(
      getAdminActor(req),
      bankId,
      input,
    );
    res.json({ data: updated });
  },
);

adminFinanceRouter.get(
  "/payouts/disbursements",
  requirePermission({ finance: ["read-summary"] }),
  async (req, res) => {
    const query = adminPayoutsQuerySchema.parse(req.query);
    const result = await listPayoutDisbursements(query);
    res.json(result);
  },
);

adminFinanceRouter.post(
  "/payouts/disbursements/:disbursementId/process",
  requirePermission({ finance: ["manage"] }),
  jsonBody,
  async (req, res) => {
    const disbursementId = parseUuidParam(req.params.disbursementId);
    const input = adminProcessPayoutSchema.parse(req.body);
    const result = await processPayoutDisbursement(
      getAdminActor(req),
      disbursementId,
      input,
    );
    res.json({ data: result });
  },
);

adminFinanceRouter.post(
  "/claim-batches",
  requirePermission({ finance: ["manage"] }),
  jsonBody,
  async (req, res) => {
    const input = createClaimBatchSchema.parse(req.body);
    const result = await createAdminClaimBatch(input, getAdminActor(req));
    res.status(201).json({ data: result });
  },
);

adminFinanceRouter.get(
  "/claim-batches/:id/codes",
  requirePermission({ finance: ["read-summary"] }),
  async (req, res) => {
    const id = parseUuidParam(req.params.id);
    const result = await getAdminClaimBatchCodes(id);
    res.json({ data: result });
  },
);
