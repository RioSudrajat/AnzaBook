import { createHash, randomBytes } from "node:crypto";
import { hasStaffAccess } from "@starter/shared/permissions";
import type { TelemetryRouteGroup } from "@starter/shared/validators/telemetry";
import { and, eq, sql } from "drizzle-orm";
import { env } from "../config/env";
import { db } from "../db";
import { appDailyPresence, appVisitors } from "../db/schema";

export const VISITOR_COOKIE_NAME = "anzabook_vid";
const VISITOR_COOKIE_MAX_AGE_SECONDS = 31_536_000;
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const VALID_VISITOR_TOKEN_RE = /^[A-Za-z0-9_-]{32,64}$/;
const BOT_USER_AGENT_RE =
  /bot\b|crawl|spider|slurp|mediapartners|facebookexternalhit|whatsapp|telegrambot|twitterbot|linkedinbot|discordbot|bingpreview|headlesschrome|lighthouse|pagespeed|gtmetrix|pingdom|uptimerobot|curl\/|wget\/|python-requests|go-http-client|axios\/|postmanruntime/i;

export function getWibDateString(now = new Date()): string {
  return new Date(now.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

export function hashVisitorToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function generateVisitorToken(): string {
  return randomBytes(32).toString("base64url");
}

export function isValidVisitorToken(value: string): boolean {
  return VALID_VISITOR_TOKEN_RE.test(value);
}

export function parseVisitorCookie(
  cookieHeader: string | undefined,
): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(`${VISITOR_COOKIE_NAME}=`)) continue;
    const raw = trimmed.slice(VISITOR_COOKIE_NAME.length + 1).trim();
    return isValidVisitorToken(raw) ? raw : null;
  }
  return null;
}

export function formatVisitorCookie(token: string): string {
  const parts = [
    `${VISITOR_COOKIE_NAME}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${VISITOR_COOKIE_MAX_AGE_SECONDS}`,
  ];
  if (env.isProduction || env.BETTER_AUTH_URL.startsWith("https://")) {
    parts.push("Secure");
  }
  if (env.COOKIE_DOMAIN) {
    parts.push(`Domain=${env.COOKIE_DOMAIN}`);
  }
  return parts.join("; ");
}

function getHeaderString(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string {
  const raw = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(raw)) return raw.join(", ");
  return typeof raw === "string" ? raw : "";
}

export function isIgnoredPresenceRequest(
  headers: Record<string, string | string[] | undefined>,
): boolean {
  const secPurpose = getHeaderString(headers, "sec-purpose").toLowerCase();
  const purpose = getHeaderString(headers, "purpose").toLowerCase();
  if (
    secPurpose.includes("prefetch") ||
    secPurpose.includes("prerender") ||
    purpose.includes("prefetch") ||
    purpose.includes("prerender")
  ) {
    return true;
  }

  const userAgent = getHeaderString(headers, "user-agent").trim();
  if (!userAgent) {
    return !env.isTest;
  }
  return BOT_USER_AGENT_RE.test(userAgent);
}

export async function recordAppPresence(params: {
  rawToken: string | null;
  routeGroup: TelemetryRouteGroup;
  user: { id: string; role?: string | null } | null;
  now?: Date;
}): Promise<{ token: string; shouldSetCookie: boolean }> {
  const hasValidIncomingToken =
    params.rawToken !== null && isValidVisitorToken(params.rawToken);
  const token = hasValidIncomingToken
    ? params.rawToken!
    : generateVisitorToken();
  const visitorHash = hashVisitorToken(token);
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const todayWib = getWibDateString(now);
  const isStaff = Boolean(params.user && hasStaffAccess(params.user.role));

  await db.transaction(async (tx) => {
    // A brand-new visitor row created while already signed in has linkedAt = null
    // so only genuine guest-to-account transitions populate linkedAt.
    const [visitorRow] = await tx
      .insert(appVisitors)
      .values({
        visitorHash,
        firstSeenAt: now,
        firstSeenDate: todayWib,
        lastSeenAt: now,
        lastSeenDate: todayWib,
        activeDaysCount: 1,
        linkedUserId: params.user?.id ?? null,
        linkedAt: null,
        isStaffDevice: isStaff,
      })
      .onConflictDoUpdate({
        target: appVisitors.visitorHash,
        set: {
          lastSeenAt: now,
          lastSeenDate: todayWib,
          activeDaysCount: sql`CASE WHEN ${appVisitors.lastSeenDate} < ${todayWib}::date THEN ${appVisitors.activeDaysCount} + 1 ELSE ${appVisitors.activeDaysCount} END`,
          linkedUserId: params.user
            ? sql`COALESCE(${appVisitors.linkedUserId}, ${params.user.id})`
            : appVisitors.linkedUserId,
          linkedAt: params.user
            ? sql`CASE WHEN ${appVisitors.linkedUserId} IS NULL THEN ${nowIso}::timestamptz ELSE ${appVisitors.linkedAt} END`
            : appVisitors.linkedAt,
          isStaffDevice: isStaff ? true : appVisitors.isStaffDevice,
        },
      })
      .returning({ isStaffDevice: appVisitors.isStaffDevice });

    const effectiveIsStaff = isStaff || Boolean(visitorRow?.isStaffDevice);

    // Backfill earlier guest rows on the same browser once a staff account signs in.
    if (isStaff) {
      await tx
        .update(appDailyPresence)
        .set({ isStaff: true })
        .where(
          and(
            eq(appDailyPresence.visitorHash, visitorHash),
            eq(appDailyPresence.isStaff, false),
          ),
        );
    }

    const actorType = params.user ? "user" : "guest";
    const actorKey = params.user ? `u:${params.user.id}` : `g:${visitorHash}`;

    await tx
      .insert(appDailyPresence)
      .values({
        activityDate: todayWib,
        actorKey,
        actorType,
        userId: params.user?.id ?? null,
        visitorHash,
        isStaff: effectiveIsStaff,
        firstRouteGroup: params.routeGroup,
        firstSeenAt: now,
      })
      .onConflictDoNothing({
        target: [appDailyPresence.activityDate, appDailyPresence.actorKey],
      });
  });

  return {
    token,
    shouldSetCookie: !hasValidIncomingToken,
  };
}
