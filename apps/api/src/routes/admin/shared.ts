import { hasStaffAccess } from "@starter/shared/permissions";
import { uuidParamSchema } from "@starter/shared/validators/admin";
import type { Request, RequestHandler } from "express";
import { HttpError } from "../../lib/http-error";
import { getRequestContext } from "../../lib/request-context";
import { getAuth } from "../../middleware/auth";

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
