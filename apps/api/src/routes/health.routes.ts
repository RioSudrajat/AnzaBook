import { Router } from "express";
import type { AuthCapabilitiesDto } from "@starter/shared/types";
import { env } from "../config/env";
import { checkDatabase } from "../db";
import { isEmailDeliveryConfigured } from "../lib/auth";
import { logger } from "../lib/logger";

export const healthRouter = Router();

// Liveness: the process answers. Does not touch the database, so an outage
// there never makes an orchestrator restart a healthy process.
healthRouter.get("/", (_req, res) => {
  res.json({ status: "ok" });
});

// Readiness: the database answers too.
healthRouter.get("/ready", async (_req, res) => {
  try {
    await checkDatabase();
    res.json({ status: "ok", database: "ok" });
  } catch (err) {
    logger.warn({ err }, "Readiness check: PostgreSQL is unreachable");
    res.status(503).json({ status: "unavailable", database: "unreachable" });
  }
});

// Public non-secret auth capabilities so the web UI only offers active methods.
healthRouter.get("/auth-config", (_req, res) => {
  res.setHeader("Cache-Control", "public, max-age=60, s-maxage=300");
  const capabilities: AuthCapabilitiesDto = {
    googleEnabled: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    passwordEnabled: env.enableEmailPasswordAuth,
    emailOtpEnabled: !env.isProduction || isEmailDeliveryConfigured(),
  };
  res.json({ data: capabilities });
});
