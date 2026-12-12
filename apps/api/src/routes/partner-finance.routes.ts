import { Router } from "express";
import {
  partnerCreateAffiliateCampaignSchema,
  partnerCreatePayoutRequestSchema,
  partnerRegisterBankAccountSchema,
  partnerUpdateAffiliateCampaignSchema,
  partnerWalletScopeQuerySchema,
} from "@starter/shared/validators/partner-finance";
import { z } from "zod";
import { getAuth, requireAuth } from "../middleware/auth";
import { jsonBody } from "../middleware/body";
import { requireTrustedOrigin } from "../middleware/origin";
import { createUserWindowLimiter } from "../middleware/user-rate-limit";
import {
  createPartnerAffiliateCampaign,
  createPartnerPayoutRequest,
  getPartnerFinanceOverview,
  listPartnerAffiliateCampaigns,
  registerPartnerBankAccount,
  updatePartnerAffiliateCampaign,
} from "../services/partner-finance.service";

export const partnerFinanceRouter = Router();

partnerFinanceRouter.use(requireAuth, requireTrustedOrigin);

const limitPartnerMutations = createUserWindowLimiter({
  limit: 20,
  code: "PARTNER_FINANCE_RATE_LIMIT",
  message: "Terlalu banyak permintaan keuangan mitra. Coba lagi sebentar.",
});

const affiliateListQuerySchema = z
  .object({
    ownerType: z.enum(["publisher", "author"]),
    ownerId: z.string().trim().min(1).max(160),
  })
  .strict();

partnerFinanceRouter.get("/overview", async (req, res) => {
  const query = partnerWalletScopeQuerySchema.parse(req.query);
  const data = await getPartnerFinanceOverview(getAuth(req).user.id, query);
  res.json({ data });
});

partnerFinanceRouter.post("/bank-accounts", jsonBody, async (req, res) => {
  const userId = getAuth(req).user.id;
  limitPartnerMutations(userId);
  const input = partnerRegisterBankAccountSchema.parse(req.body);
  const data = await registerPartnerBankAccount(userId, input);
  res.status(201).json({ data });
});

partnerFinanceRouter.post("/payouts", jsonBody, async (req, res) => {
  const userId = getAuth(req).user.id;
  limitPartnerMutations(userId);
  const input = partnerCreatePayoutRequestSchema.parse(req.body);
  const data = await createPartnerPayoutRequest(userId, input);
  res.status(201).json({ data });
});

partnerFinanceRouter.get("/affiliates", async (req, res) => {
  const query = affiliateListQuerySchema.parse(req.query);
  const data = await listPartnerAffiliateCampaigns(
    getAuth(req).user.id,
    query.ownerType,
    query.ownerId,
  );
  res.json({ data });
});

partnerFinanceRouter.post("/affiliates", jsonBody, async (req, res) => {
  const userId = getAuth(req).user.id;
  limitPartnerMutations(userId);
  const input = partnerCreateAffiliateCampaignSchema.parse(req.body);
  const data = await createPartnerAffiliateCampaign(userId, input);
  res.status(201).json({ data });
});

partnerFinanceRouter.patch("/affiliates/:id", jsonBody, async (req, res) => {
  const userId = getAuth(req).user.id;
  limitPartnerMutations(userId);
  const input = partnerUpdateAffiliateCampaignSchema.parse(req.body);
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const data = await updatePartnerAffiliateCampaign(userId, id ?? "", input);
  res.json({ data });
});
