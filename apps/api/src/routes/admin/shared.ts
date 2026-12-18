import { hasStaffAccess } from "@starter/shared/permissions";
import {
  adminUserIdParamSchema,
  uuidParamSchema,
} from "@starter/shared/validators/admin";
import type { Request, RequestHandler } from "express";
import { HttpError } from "../../lib/http-error";
import { getRequestContext } from "../../lib/request-context";
import { getAuth } from "../../middleware/auth";
import { createUserWindowLimiter } from "../../middleware/user-rate-limit";

export function getAdminActor(req: Request) {
  const actor = getAuth(req).user;
  const rawReqId = getRequestContext()?.reqId ?? req.id ?? null;
  return {
    id: actor.id,
    name: actor.name ?? null,
    email: actor.email ?? null,
    role: actor.role || "user",
    reqId: rawReqId ? String(rawReqId).slice(0, 80) : null,
    ipAddress: req.ip ?? null,
  };
}

export function parseUuidParam(raw: unknown): string {
  return uuidParamSchema.parse(String(raw ?? ""));
}

export function parseUserIdParam(raw: unknown): string {
  return adminUserIdParamSchema.parse(String(raw ?? ""));
}

export function createAdminRateLimiters(domainLabel: string): {
  read: RequestHandler;
  mutation: RequestHandler;
  exportCsv: RequestHandler;
} {
  const readLimiter = createUserWindowLimiter({
    limit: 120,
    windowMs: 60_000,
    code: "ADMIN_RATE_LIMIT",
    message: `Terlalu banyak permintaan pembacaan ${domainLabel}. Coba lagi sebentar.`,
  });
  const mutationLimiter = createUserWindowLimiter({
    limit: 30,
    windowMs: 60_000,
    code: "ADMIN_MUTATION_RATE_LIMIT",
    message: `Terlalu banyak tindakan ${domainLabel}. Tunggu sebentar sebelum mencoba lagi.`,
  });
  const exportLimiter = createUserWindowLimiter({
    limit: 15,
    windowMs: 60_000,
    code: "ADMIN_EXPORT_RATE_LIMIT",
    message: `Terlalu banyak permintaan ekspor ${domainLabel}. Tunggu sebentar sebelum mencoba lagi.`,
  });

  const wrap =
    (limiter: (userId: string) => void): RequestHandler =>
    (req, _res, next) => {
      const isTest = process.env.NODE_ENV === "test";
      const forceTestCheck = req.headers["x-test-rate-limit"] === "true";
      if (isTest && !forceTestCheck) {
        next();
        return;
      }
      limiter(getAuth(req).user.id);
      next();
    };

  return {
    read: wrap(readLimiter),
    mutation: wrap(mutationLimiter),
    exportCsv: wrap(exportLimiter),
  };
}

// Require internal staff role for all admin routes. Regular users get 403 FORBIDDEN.
export const requireStaffAccess: RequestHandler = (req, _res, next) => {
  const user = getAuth(req).user;
  if (!hasStaffAccess(user.role)) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Your account cannot perform this action.",
    );
  }
  next();
};
