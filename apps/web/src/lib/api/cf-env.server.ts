type FetcherLike = {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
};

type CloudflareWorkersEnv = {
  API_SERVICE?: FetcherLike;
  API_INTERNAL_URL?: string;
  VITE_API_URL?: string;
};

let cachedModule: Promise<{ env?: CloudflareWorkersEnv } | null> | null = null;

export async function getCloudflareEnv(): Promise<CloudflareWorkersEnv | null> {
  if (!cachedModule) {
    const specifier = "cloudflare:workers";
    cachedModule = import(/* @vite-ignore */ specifier)
      .then((mod) => mod as { env?: CloudflareWorkersEnv })
      .catch(() => null);
  }
  const mod = await cachedModule;
  return mod?.env ?? null;
}
