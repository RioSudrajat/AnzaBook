import { createFileRoute } from "@tanstack/react-router";
import type {
  CommunityEventDetailDto,
  DataResponse,
} from "@starter/shared/types";
import { apiFetchServer } from "@/lib/api/upstream.server";
import { resolveOgPreviewRedirect } from "@/lib/og-preview.server";
import { checkPreviewRateLimit } from "@/lib/preview-rate-limit.server";

const EVENT_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,120}$/;

export const Route = createFileRoute("/event-preview/$slug")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const limit = checkPreviewRateLimit(request);
        if (!limit.allowed) {
          return new Response("Too Many Requests", {
            status: 429,
            headers: {
              "Retry-After": String(limit.retryAfterSeconds),
              "Cache-Control": "no-store",
            },
          });
        }

        const slug = String(params.slug || "").trim();
        if (!EVENT_SLUG_REGEX.test(slug)) {
          return new Response(null, { status: 404 });
        }

        let isPrivate = false;
        try {
          const res = await apiFetchServer(
            `/api/events/${encodeURIComponent(slug)}`,
            {
              signal: AbortSignal.any([
                request.signal,
                AbortSignal.timeout(5_000),
              ]),
            },
          );
          if (res.status === 404 || res.status === 422) {
            return new Response(null, { status: 404 });
          }
          if (res.ok) {
            const payload =
              (await res.json()) as DataResponse<CommunityEventDetailDto>;
            isPrivate = payload?.data?.visibility === "private_link";
          }
        } catch {
          // Proceed with redirect resolution fallback.
        }

        return resolveOgPreviewRedirect({
          request,
          query: { kind: "event", slug },
          isPrivate,
        });
      },
    },
  },
});
