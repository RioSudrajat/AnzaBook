import type { Request, RequestHandler } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { eq } from "drizzle-orm";
import {
  roleHasPermission,
  type Permissions,
} from "@starter/shared/permissions";
import { db } from "../db";
import { session as sessionTable } from "../db/schema";
import { auth } from "../lib/auth";
import { HttpError } from "../lib/http-error";
import { setRequestUser } from "../lib/request-context";

export function isUserActivelyBanned(
  target: {
    banned?: boolean | null;
    banExpires?: Date | string | null;
  },
  now = new Date(),
): boolean {
  if (!target.banned) return false;
  if (!target.banExpires) return true;
  const expiresAt =
    target.banExpires instanceof Date
      ? target.banExpires
      : new Date(target.banExpires);
  return (
    Number.isFinite(expiresAt.getTime()) && expiresAt.getTime() > now.getTime()
  );
}

// Authenticates against the database on every request (no cookie cache), so a
// signed-out, revoked, or actively banned session stops working immediately.
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(req.headers),
    query: { disableCookieCache: true },
  });
  if (!session)
    throw new HttpError(401, "UNAUTHORIZED", "Sign in to continue.");
  if (isUserActivelyBanned(session.user)) {
    await db
      .delete(sessionTable)
      .where(eq(sessionTable.userId, session.user.id))
      .catch(() => {});
    throw new HttpError(
      403,
      "BANNED_USER",
      "Akun Anda sedang dibatasi. Hubungi tim dukungan AnzaBook untuk informasi lebih lanjut.",
    );
  }
  req.auth = session;
  setRequestUser(session.user.id);
  next();
};

// Role check for endpoints that reach past the caller's own rows. Uses the
// freshly loaded user.role from requireAuth (disableCookieCache: true) without
// firing a redundant database query per request.
export function requirePermission(permissions: Permissions): RequestHandler {
  return (req, _res, next) => {
    const callerRole = getAuth(req).user.role;
    if (!callerRole || !roleHasPermission(callerRole, permissions)) {
      throw new HttpError(
        403,
        "FORBIDDEN",
        "Your account cannot perform this action.",
      );
    }
    next();
  };
}

// Optional authentication: sets req.auth if session is present and not actively banned.
export const optionalAuth: RequestHandler = async (req, _res, next) => {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
      query: { disableCookieCache: true },
    });
    if (session && !isUserActivelyBanned(session.user)) {
      req.auth = session;
      setRequestUser(session.user.id);
    }
  } catch {
    // anonymous visitor
  }
  next();
};

// The verified session inside a handler mounted after requireAuth.
export function getAuth(req: Request) {
  if (!req.auth)
    throw new Error("getAuth() used on a route without requireAuth");
  return req.auth;
}

export function getOptionalAuth(req: Request) {
  return req.auth ?? null;
}
