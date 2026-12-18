import { createFileRoute } from "@tanstack/react-router";
import type { DataResponse, ExplorePostItemDto } from "@starter/shared/types";
import { publicSocialPostParamsSchema } from "@starter/shared/validators/social";
import { apiFetchServer } from "@/lib/api/upstream.server";
import { resolveOgPreviewRedirect } from "@/lib/og-preview.server";
import { checkPreviewRateLimit } from "@/lib/preview-rate-limit.server";

export const Route = createFileRoute("/post-preview/$type/$id")({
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

        const parsed = publicSocialPostParamsSchema.safeParse(params);
        if (!parsed.success) {
          return new Response(null, { status: 404 });
        }

        let bookSlug: string | undefined;
        try {
          const response = await apiFetchServer(
            `/api/social/posts/${encodeURIComponent(parsed.data.type)}/${encodeURIComponent(parsed.data.id)}`,
            {
              signal: AbortSignal.any([
                request.signal,
                AbortSignal.timeout(5_000),
              ]),
            },
          );
          if (response.status === 404 || response.status === 422) {
            return new Response(null, { status: 404 });
          }
          if (response.ok) {
            const payload =
              (await response.json()) as DataResponse<ExplorePostItemDto>;
            bookSlug = payload?.data?.book?.slug;
          }
        } catch {
          // Proceed with OG fallback resolution.
        }

        return resolveOgPreviewRedirect({
          request,
          query: {
            kind: "post",
            type: parsed.data.type,
            id: parsed.data.id,
            bookSlug,
          },
        });
      },
    },
  },
});
