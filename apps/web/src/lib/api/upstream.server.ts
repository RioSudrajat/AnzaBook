import { getRequestHeader } from "@tanstack/react-start/server";
import { API_URL } from "@/lib/env";
import { logger } from "@/lib/logger.server";
import { getRequestContext } from "@/lib/request-context.server";
import { getCloudflareEnv } from "./cf-env.server";

// Where the web server reaches the API during SSR. In Docker or a private
// network that can differ from the public origin the browser uses.
// Read per-request so Workers bindings/env vars are resolved cleanly at runtime.
export function apiBaseUrl() {
  return process.env.API_INTERNAL_URL
    ? new URL(process.env.API_INTERNAL_URL).origin
    : process.env.VITE_API_URL
      ? new URL(process.env.VITE_API_URL).origin
      : API_URL;
}

/**
 * Performs an SSR/server-route fetch against the API Worker via Cloudflare
 * Service Binding (`API_SERVICE`) when available, eliminating public internet
 * hops and double origin transfer; falls back to HTTP `apiBaseUrl()` in Node/dev.
 */
export async function apiFetchServer(
  pathOrUrl: string | URL,
  init?: RequestInit,
): Promise<Response> {
  const cfEnv = await getCloudflareEnv();
  const baseUrl =
    cfEnv?.API_INTERNAL_URL || cfEnv?.VITE_API_URL || apiBaseUrl();
  const url =
    pathOrUrl instanceof URL ? pathOrUrl : new URL(pathOrUrl, baseUrl);
  if (cfEnv?.API_SERVICE) {
    return cfEnv.API_SERVICE.fetch(url.toString(), init);
  }
  return fetch(url, init);
}

// Headers for a server-to-API call made on behalf of the current visitor: their
// session cookie (so the API authenticates them) and this request's ID (so both
// servers' logs correlate).
export function forwardedHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const cookie = getRequestHeader("cookie");
  if (cookie) headers.cookie = cookie;
  const reqId = getRequestContext()?.reqId;
  if (reqId) headers["x-request-id"] = reqId;
  return headers;
}

export function logUpstreamFailure(
  path: string,
  detail: { status?: number; err?: unknown },
) {
  const fields = { upstream: path, status: detail.status, err: detail.err };
  if (detail.status === undefined || detail.status >= 500)
    logger.error(fields, `API request failed during SSR: ${path}`);
  else
    logger.debug(fields, `API answered ${detail.status} during SSR: ${path}`);
}
