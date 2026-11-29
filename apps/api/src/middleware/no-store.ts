import type { RequestHandler } from "express";

// Application API responses are per-user; never let a cache keep them.
export const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
};

/**
 * Enables edge/browser SWR caching strictly for unauthenticated GET requests
 * without cookies or Authorization headers. Authenticated or cookie-bearing
 * requests retain `private, no-store` from `noStore`.
 */
export function publicEdgeCache({
  maxAgeSeconds = 15,
  sMaxAgeSeconds = 60,
  swrSeconds = 300,
}: {
  maxAgeSeconds?: number;
  sMaxAgeSeconds?: number;
  swrSeconds?: number;
} = {}): RequestHandler {
  return (req, res, next) => {
    if (req.method === "GET" || req.method === "HEAD") {
      res.vary("Cookie");
      res.vary("Authorization");
      if (!req.headers.cookie && !req.headers.authorization) {
        res.setHeader(
          "Cache-Control",
          `public, max-age=${maxAgeSeconds}, s-maxage=${sMaxAgeSeconds}, stale-while-revalidate=${swrSeconds}`,
        );
      }
    }
    next();
  };
}
