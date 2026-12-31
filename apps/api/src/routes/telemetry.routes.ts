import { recordPresenceSchema } from "@starter/shared/validators/telemetry";
import { Router } from "express";
import { getOptionalAuth, optionalAuth } from "../middleware/auth";
import { jsonBody } from "../middleware/body";
import { requireTrustedOrigin } from "../middleware/origin";
import { createUserWindowLimiter } from "../middleware/user-rate-limit";
import {
  formatVisitorCookie,
  isIgnoredPresenceRequest,
  parseVisitorCookie,
  recordAppPresence,
} from "../services/telemetry.service";

export const telemetryRouter = Router();

const limitPresencePing = createUserWindowLimiter({
  limit: 30,
  windowMs: 15 * 60_000,
  maxBuckets: 20_000,
  code: "TELEMETRY_RATE_LIMITED",
  message: "Terlalu banyak permintaan kehadiran aplikasi.",
});

telemetryRouter.post(
  "/presence",
  requireTrustedOrigin,
  optionalAuth,
  jsonBody,
  async (req, res) => {
    if (isIgnoredPresenceRequest(req.headers)) {
      res.status(204).end();
      return;
    }

    const rateKey = req.ip || "unknown";
    try {
      limitPresencePing(rateKey);
    } catch {
      res.status(204).end();
      return;
    }

    const input = recordPresenceSchema.parse(req.body);
    const rawToken = parseVisitorCookie(req.headers.cookie);
    const auth = getOptionalAuth(req);

    const result = await recordAppPresence({
      rawToken,
      routeGroup: input.routeGroup,
      user: auth ? { id: auth.user.id, role: auth.user.role } : null,
    });

    if (result.shouldSetCookie) {
      res.append("Set-Cookie", formatVisitorCookie(result.token));
    }
    res.status(204).end();
  },
);
