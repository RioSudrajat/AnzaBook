import { createFileRoute } from "@tanstack/react-router";
import { bookSlugSchema } from "@starter/shared/validators/books";
import { resolveOgPreviewRedirect } from "@/lib/og-preview.server";
import { checkPreviewRateLimit } from "@/lib/preview-rate-limit.server";

export const Route = createFileRoute("/book-preview/$slug")({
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

        const parsed = bookSlugSchema.safeParse(params);
        if (!parsed.success) {
          return new Response(null, { status: 404 });
        }

        return resolveOgPreviewRedirect({
          request,
          query: { kind: "book", slug: parsed.data.slug },
        });
      },
    },
  },
});
