import { Router } from "express";
import { publicEdgeCache } from "../middleware/no-store";
import { getPublicEconomicRates } from "../services/admin-economics.service";

export const economicsRouter = Router();

const ratesCache = publicEdgeCache({
  maxAgeSeconds: 30,
  sMaxAgeSeconds: 120,
  swrSeconds: 300,
});

economicsRouter.get("/public-rates", ratesCache, async (_req, res) => {
  const data = await getPublicEconomicRates();
  res.json({ data });
});
