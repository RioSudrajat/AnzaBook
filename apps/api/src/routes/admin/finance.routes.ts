import {
  adminAffiliateCampaignsQuerySchema,
  adminBankAccountsQuerySchema,
  adminCreateAffiliateCampaignSchema,
  adminLockRoyaltyPeriodSchema,
  adminPayoutsQuerySchema,
  adminProcessPayoutSchema,
  adminRefundTransactionSchema,
  adminRoyaltyPeriodQuerySchema,
  adminTransactionsQuerySchema,
  adminTransactionsSummaryQuerySchema,
  adminUpdateAffiliateCampaignSchema,
  adminUpdateEconomicConfigSchema,
  adminVerifyBankAccountSchema,
  adminWalletAccountsQuerySchema,
  adminWalletEntriesQuerySchema,
} from "@starter/shared/validators/admin";
import { createClaimBatchSchema } from "@starter/shared/validators/publisher";
import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { getAuth, requirePermission } from "../../middleware/auth";
import { jsonBody } from "../../middleware/body";
import { createUserWindowLimiter } from "../../middleware/user-rate-limit";
import { recordAdminAudit } from "../../services/admin-audit.service";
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
  exportAdminTransactionsCsv,
  exportPayoutDisbursementsCsv,
  exportRoyaltySettlementCsv,
  getAdminTransactionDetail,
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
  reconcileAdminOrderGateway,
  refundAdminBookPurchase,
  refundAdminMembershipOrder,
  verifyPayoutBankAccount,
} from "../../services/admin-finance.service";
import {
  getCashReconciliation,
  releaseMaturedEscrow,
} from "../../services/ledger.service";
import { getAdminActor, parseUuidParam } from "./shared";

export const adminFinanceRouter = Router();

const checkFinanceReadLimit = createUserWindowLimiter({
  limit: 120,
  windowMs: 60_000,
  code: "ADMIN_FINANCE_READ_RATE_LIMIT",
  message:
    "Terlalu banyak permintaan pembacaan data keuangan. Tunggu 1 menit lalu coba lagi.",
});

const checkFinanceMutationLimit = createUserWindowLimiter({
  limit: 20,
  windowMs: 60_000,
  code: "ADMIN_FINANCE_MUTATION_RATE_LIMIT",
  message:
    "Terlalu banyak tindakan mutasi keuangan dalam 1 menit. Tunggu sebentar lalu coba lagi.",
});

function staffRateLimit(limiter: (key: string) => void): RequestHandler {
  return (req, _res, next) => {
    const isTest = process.env.NODE_ENV === "test";
    const forceTestCheck = req.headers["x-test-rate-limit"] === "true";
    if (isTest && !forceTestCheck) {
      next();
      return;
    }
    limiter(getAuth(req).user.id);
    next();
  };
}

const checkFinanceExportLimit = createUserWindowLimiter({
  limit: 15,
  windowMs: 60_000,
  code: "ADMIN_FINANCE_EXPORT_RATE_LIMIT",
  message:
    "Terlalu banyak permintaan ekspor CSV keuangan dalam 1 menit. Tunggu sebentar lalu coba lagi.",
});

const limitFinanceRead = staffRateLimit(checkFinanceReadLimit);
const limitFinanceMutation = staffRateLimit(checkFinanceMutationLimit);
const limitFinanceExport = staffRateLimit(checkFinanceExportLimit);

const escrowReleaseBodySchema = z
  .object({
    reason: z.string().trim().min(5).max(500).optional(),
  })
  .strict()
  .optional();

// ---------------- Economics & Quota Affiliates (Tab 5) ---------------- //

adminFinanceRouter.get(
  "/economics/config",
  requirePermission({ economics: ["read"] }),
  limitFinanceRead,
  async (_req, res) => {
    const config = await getActiveEconomicConfig();
    res.json({ data: config });
  },
);

adminFinanceRouter.put(
  "/economics/config",
  requirePermission({ economics: ["manage-fees"] }),
  limitFinanceMutation,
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
  limitFinanceRead,
  async (req, res) => {
    const query = adminAffiliateCampaignsQuerySchema.parse(req.query);
    const result = await listAffiliateCampaigns(query);
    res.json(result);
  },
);

adminFinanceRouter.post(
  "/economics/affiliates",
  requirePermission({ economics: ["manage-affiliates"] }),
  limitFinanceMutation,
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
  limitFinanceMutation,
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

// ---------------- Transactions & Orders (Tab 6) ---------------- //

adminFinanceRouter.get(
  "/transactions/summary",
  requirePermission({ finance: ["read-summary"] }),
  limitFinanceRead,
  async (req, res) => {
    const query = adminTransactionsSummaryQuerySchema.parse(req.query);
    const summary = await getAdminTransactionsSummary(query);
    res.json({ data: summary });
  },
);

adminFinanceRouter.get(
  "/transactions/memberships",
  requirePermission({ finance: ["read-orders"] }),
  limitFinanceRead,
  async (req, res) => {
    const query = adminTransactionsQuerySchema.parse(req.query);
    const result = await listAdminMembershipOrders(query);
    res.json(result);
  },
);

adminFinanceRouter.get(
  "/transactions/memberships/export.csv",
  requirePermission({ finance: ["read-summary"] }),
  limitFinanceExport,
  async (req, res) => {
    const actor = getAdminActor(req);
    const query = adminTransactionsQuerySchema.parse(req.query);
    const csv = await exportAdminTransactionsCsv("membership", query);
    await recordAdminAudit({
      actorUserId: actor.id,
      actorName: actor.name,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "finance.transactions.export",
      targetType: "membership_order",
      targetId: null,
      reason: "Ekspor CSV transaksi langganan Nakama",
      metadata: {
        kind: "membership",
        status: query.status ?? null,
        from: query.from ?? null,
        to: query.to ?? null,
        search: query.search ?? null,
      },
      reqId: actor.reqId,
      ipAddress: actor.ipAddress,
    });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="anzabook-transaksi-nakama.csv"',
    );
    res.send(csv);
  },
);

adminFinanceRouter.get(
  "/transactions/memberships/:orderId",
  requirePermission({ finance: ["read-orders"] }),
  limitFinanceRead,
  async (req, res) => {
    const orderId = parseUuidParam(req.params.orderId);
    const detail = await getAdminTransactionDetail("membership", orderId);
    res.json({ data: detail });
  },
);

adminFinanceRouter.post(
  "/transactions/memberships/:orderId/reconcile",
  requirePermission({ finance: ["reconcile"] }),
  limitFinanceMutation,
  async (req, res) => {
    const orderId = parseUuidParam(req.params.orderId);
    const result = await reconcileAdminOrderGateway(
      getAdminActor(req),
      "membership",
      orderId,
    );
    res.json({ data: result });
  },
);

adminFinanceRouter.post(
  "/transactions/memberships/:orderId/refund",
  requirePermission({ finance: ["manage"] }),
  limitFinanceMutation,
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
  "/transactions/books",
  requirePermission({ finance: ["read-orders"] }),
  limitFinanceRead,
  async (req, res) => {
    const query = adminTransactionsQuerySchema.parse(req.query);
    const result = await listAdminBookPurchases(query);
    res.json(result);
  },
);

adminFinanceRouter.get(
  "/transactions/books/export.csv",
  requirePermission({ finance: ["read-summary"] }),
  limitFinanceExport,
  async (req, res) => {
    const actor = getAdminActor(req);
    const query = adminTransactionsQuerySchema.parse(req.query);
    const csv = await exportAdminTransactionsCsv("book", query);
    await recordAdminAudit({
      actorUserId: actor.id,
      actorName: actor.name,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "finance.transactions.export",
      targetType: "book_purchase",
      targetId: null,
      reason: "Ekspor CSV transaksi pembelian buku satuan",
      metadata: {
        kind: "book",
        status: query.status ?? null,
        from: query.from ?? null,
        to: query.to ?? null,
        search: query.search ?? null,
      },
      reqId: actor.reqId,
      ipAddress: actor.ipAddress,
    });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="anzabook-transaksi-buku.csv"',
    );
    res.send(csv);
  },
);

adminFinanceRouter.get(
  "/transactions/books/:orderId",
  requirePermission({ finance: ["read-orders"] }),
  limitFinanceRead,
  async (req, res) => {
    const orderId = parseUuidParam(req.params.orderId);
    const detail = await getAdminTransactionDetail("book", orderId);
    res.json({ data: detail });
  },
);

adminFinanceRouter.post(
  "/transactions/books/:orderId/reconcile",
  requirePermission({ finance: ["reconcile"] }),
  limitFinanceMutation,
  async (req, res) => {
    const orderId = parseUuidParam(req.params.orderId);
    const result = await reconcileAdminOrderGateway(
      getAdminActor(req),
      "book",
      orderId,
    );
    res.json({ data: result });
  },
);

adminFinanceRouter.post(
  "/transactions/books/:orderId/refund",
  requirePermission({ finance: ["manage"] }),
  limitFinanceMutation,
  jsonBody,
  async (req, res) => {
    const orderId = parseUuidParam(req.params.orderId);
    const input = adminRefundTransactionSchema.parse(req.body);
    const result = await refundAdminBookPurchase(
      getAdminActor(req),
      orderId,
      input,
    );
    res.json({ data: result });
  },
);

// ---------------- Escrow, Royalties & Payouts (Tab 7) ---------------- //

adminFinanceRouter.get(
  "/payouts/reconciliation",
  requirePermission({ finance: ["read-summary"] }),
  limitFinanceRead,
  async (_req, res) => {
    const summary = await getCashReconciliation();
    res.json({ data: summary });
  },
);

adminFinanceRouter.get(
  "/payouts/royalties",
  requirePermission({ finance: ["read-summary"] }),
  limitFinanceRead,
  async (req, res) => {
    const query = adminRoyaltyPeriodQuerySchema.parse(req.query);
    const preview = await previewMonthlyRoyaltySettlement(query.periodMonth);
    res.json({ data: preview });
  },
);

adminFinanceRouter.get(
  "/payouts/royalties/export.csv",
  requirePermission({ finance: ["read-summary"] }),
  limitFinanceExport,
  async (req, res) => {
    const actor = getAdminActor(req);
    const query = adminRoyaltyPeriodQuerySchema.parse(req.query);
    const csv = await exportRoyaltySettlementCsv(query.periodMonth);
    await recordAdminAudit({
      actorUserId: actor.id,
      actorName: actor.name,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "finance.royalties.export",
      targetType: "royalty_settlement",
      targetId: query.periodMonth ?? null,
      reason: `Ekspor CSV penyelesaian royalti (${query.periodMonth ?? "terkini"})`,
      metadata: { periodMonth: query.periodMonth ?? null },
      reqId: actor.reqId,
      ipAddress: actor.ipAddress,
    });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="anzabook-royalti-${query.periodMonth ?? "terkini"}.csv"`,
    );
    res.send(csv);
  },
);

adminFinanceRouter.post(
  "/payouts/royalties/lock",
  requirePermission({ finance: ["settle-royalty"] }),
  limitFinanceMutation,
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
  limitFinanceRead,
  async (req, res) => {
    const query = adminWalletAccountsQuerySchema.parse(req.query);
    const result = await listWalletAccounts(query);
    res.json(result);
  },
);

adminFinanceRouter.get(
  "/payouts/wallets/:walletId/entries",
  requirePermission({ finance: ["read-summary"] }),
  limitFinanceRead,
  async (req, res) => {
    const walletId = parseUuidParam(req.params.walletId);
    const query = adminWalletEntriesQuerySchema.parse(req.query);
    const result = await listWalletLedgerEntries(walletId, query);
    res.json(result);
  },
);

adminFinanceRouter.post(
  "/payouts/escrow/release",
  requirePermission({ finance: ["manage"] }),
  limitFinanceMutation,
  jsonBody,
  async (req, res) => {
    const parsed = escrowReleaseBodySchema.parse(
      req.body && Object.keys(req.body).length > 0 ? req.body : undefined,
    );
    const result = await releaseMaturedEscrow(new Date(), getAdminActor(req), {
      reason: parsed?.reason,
    });
    res.json({ data: result });
  },
);

adminFinanceRouter.get(
  "/payouts/bank-accounts",
  requirePermission({ finance: ["read-summary"] }),
  limitFinanceRead,
  async (req, res) => {
    const query = adminBankAccountsQuerySchema.parse(req.query);
    const result = await listPayoutBankAccounts(query);
    res.json(result);
  },
);

adminFinanceRouter.patch(
  "/payouts/bank-accounts/:bankId/verify",
  requirePermission({ finance: ["verify-bank"] }),
  limitFinanceMutation,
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
  limitFinanceRead,
  async (req, res) => {
    const query = adminPayoutsQuerySchema.parse(req.query);
    const result = await listPayoutDisbursements(query);
    res.json(result);
  },
);

adminFinanceRouter.get(
  "/payouts/disbursements/export.csv",
  requirePermission({ finance: ["read-summary"] }),
  limitFinanceExport,
  async (req, res) => {
    const actor = getAdminActor(req);
    const query = adminPayoutsQuerySchema.parse(req.query);
    const csv = await exportPayoutDisbursementsCsv(query);
    await recordAdminAudit({
      actorUserId: actor.id,
      actorName: actor.name,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "finance.disbursements.export",
      targetType: "payout_disbursement",
      targetId: null,
      reason: "Ekspor CSV daftar pencairan dana mitra",
      metadata: {
        status: query.status ?? null,
        search: query.search ?? null,
      },
      reqId: actor.reqId,
      ipAddress: actor.ipAddress,
    });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="anzabook-pencairan-wd.csv"',
    );
    res.send(csv);
  },
);

adminFinanceRouter.post(
  "/payouts/disbursements/:disbursementId/process",
  requirePermission({ finance: ["disburse-payout"] }),
  limitFinanceMutation,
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

// Parked Phygital claim-batch routes: restricted strictly to super_admin (team:manage / economics:manage-fees) & capped at 5,000 codes.
adminFinanceRouter.post(
  "/claim-batches",
  requirePermission({ economics: ["manage-fees"] }),
  limitFinanceMutation,
  jsonBody,
  async (req, res) => {
    const input = createClaimBatchSchema.parse(req.body);
    const result = await createAdminClaimBatch(input, getAdminActor(req));
    res.status(201).json({ data: result });
  },
);

adminFinanceRouter.get(
  "/claim-batches/:id/codes",
  requirePermission({ economics: ["manage-fees"] }),
  limitFinanceRead,
  async (req, res) => {
    const id = parseUuidParam(req.params.id);
    const result = await getAdminClaimBatchCodes(id);
    res.json({ data: result });
  },
);
