import { apiFetchServer } from "@/lib/api/upstream.server";

export async function resolveOgPreviewRedirect({
  request,
  query,
  isPrivate = false,
}: {
  request: Request;
  query: Record<string, string | undefined>;
  isPrivate?: boolean;
}): Promise<Response> {
  const fallbackUrl = new URL("/og-default.png", request.url).href;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) search.set(key, value);
  }

  let resolvedUrl: string | null = null;
  try {
    const res = await apiFetchServer(
      `/api/media/og-resolve?${search.toString()}`,
      {
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(5_000)]),
      },
    );
    if (res.ok) {
      const payload = (await res.json()) as { data?: { url?: string | null } };
      if (payload?.data?.url) {
        resolvedUrl = payload.data.url;
      }
    }
  } catch {
    // Fall back to the static brand card when resolution fails or times out.
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: resolvedUrl ?? fallbackUrl,
      "Cache-Control": isPrivate
        ? "private, max-age=300"
        : resolvedUrl
          ? "public, max-age=3600, stale-while-revalidate=86400"
          : "public, max-age=300",
    },
  });
}
