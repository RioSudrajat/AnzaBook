import { createAuthClient } from "better-auth/client";
import { adminClient } from "better-auth/client/plugins";
import {
  getResponseHeader,
  setResponseHeader,
} from "@tanstack/react-start/server";
import { ac, roles } from "@starter/shared/permissions";
import {
  apiBaseUrl,
  apiFetchServer,
  forwardedHeaders,
  logUpstreamFailure,
} from "@/lib/api/upstream.server";

function createServerAuthClient() {
  return createAuthClient({
    baseURL: apiBaseUrl(),
    plugins: [adminClient({ ac, roles })],
    fetchOptions: {
      customFetchImpl: (input, init) =>
        apiFetchServer(input as string | URL, init),
    },
  });
}

// The current visitor's session, read from the API with their own cookie.
// Uses Cloudflare Service Binding (`API_SERVICE`) when running on Workers,
// otherwise calls `apiBaseUrl()`.
export type Session = ReturnType<
  typeof createServerAuthClient
>["$Infer"]["Session"];

export async function fetchSession(): Promise<Session | null> {
  const headers = forwardedHeaders();
  if (!headers.cookie) return null;
  try {
    const serverAuthClient = createServerAuthClient();
    const { data, error } = await serverAuthClient.getSession({
      fetchOptions: {
        headers,
        // Better Auth may refresh the session cookie on read. Relay it to the
        // browser, which would otherwise only get it on its next direct call.
        onResponse: ({ response }) => {
          const cookies = response.headers.getSetCookie();
          if (!cookies.length) return;
          const existing = getResponseHeader("set-cookie");
          setResponseHeader("set-cookie", [
            ...(existing ? [existing] : []),
            ...cookies,
          ]);
        },
      },
    });
    if (error) {
      logUpstreamFailure("/api/auth/get-session", { status: error.status });
      return null;
    }
    return data;
  } catch (err) {
    // The API is down or unreachable. Render signed-out rather than crash.
    logUpstreamFailure("/api/auth/get-session", { err });
    return null;
  }
}
