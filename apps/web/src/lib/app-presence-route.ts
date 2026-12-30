import type { TelemetryRouteGroup } from "@starter/shared/validators/telemetry";

const EXCLUDED_EXACT_PATHS = new Set([
  "/",
  "/partner-program",
  "/about",
  "/privacy",
  "/terms",
  "/membership",
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/reset-password",
]);

const APP_TAB_TO_GROUP: Readonly<Record<string, TelemetryRouteGroup>> = {
  home: "feed",
  feed: "feed",
  explore: "explore",
  events: "events",
  library: "library",
  profile: "profile",
  settings: "settings",
};

function extractTabParam(
  search?: string | Record<string, unknown> | null,
): string | null {
  if (!search) return null;
  if (typeof search === "string") {
    const query = search.startsWith("?") ? search.slice(1) : search;
    const tab = new URLSearchParams(query).get("tab");
    return tab ? tab.trim().toLowerCase() : null;
  }
  const raw = search.tab;
  return typeof raw === "string" && raw.trim()
    ? raw.trim().toLowerCase()
    : null;
}

/**
 * Resolves an in-app route pathname to a coarse telemetry route group.
 * Returns null for public marketing/legal pages, auth screens, checkout flows,
 * OG preview endpoints, and internal /admin pages.
 */
export function resolveAppPresenceRouteGroup(
  pathname: string,
  search?: string | Record<string, unknown> | null,
): TelemetryRouteGroup | null {
  const clean = pathname.replace(/\/+$/, "") || "/";

  if (EXCLUDED_EXACT_PATHS.has(clean)) return null;
  if (clean === "/admin" || clean.startsWith("/admin/")) return null;
  if (clean.includes("/checkout/") || clean.endsWith("/checkout")) return null;
  if (
    clean.startsWith("/book-preview/") ||
    clean.startsWith("/event-preview/") ||
    clean.startsWith("/post-preview/")
  ) {
    return null;
  }

  if (clean === "/app" || clean.startsWith("/app/")) {
    const tab = extractTabParam(search);
    return (tab && APP_TAB_TO_GROUP[tab]) || "feed";
  }
  if (clean.startsWith("/books/")) return "book";
  if (clean.startsWith("/read/")) return "reader";
  if (clean.startsWith("/articles/")) return "article";
  if (clean.startsWith("/notes/")) return "story";
  if (clean.startsWith("/discussions/")) return "discussion";
  if (clean.startsWith("/post/")) return "share";
  if (clean.startsWith("/events/")) return "events";
  if (clean === "/spots" || clean.startsWith("/spots/")) return "spots";
  if (
    clean === "/studio" ||
    clean.startsWith("/studio/") ||
    /^\/p\/[^/]+\/studio(\/|$)/.test(clean) ||
    clean === "/authors/new" ||
    clean === "/publishers/new" ||
    clean === "/communities/new"
  ) {
    return "studio";
  }
  if (clean === "/profile/edit") return "settings";
  if (
    clean.startsWith("/u/") ||
    clean.startsWith("/p/") ||
    clean.startsWith("/c/")
  ) {
    return "profile";
  }

  return null;
}
