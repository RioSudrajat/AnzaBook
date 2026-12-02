import type { QueryClient } from "@tanstack/react-query";
import type { RegisteredRouter } from "@tanstack/react-router";
import { authClient } from "@/lib/auth-client";

/**
 * Signs out cleanly without clearing non-auth cache while protected routes are
 * still mounted, preventing DashboardHomeSkeleton from flashing during redirect.
 */
export async function performSignOut(params: {
  queryClient: QueryClient;
  router: RegisteredRouter;
  navigate: (opts: {
    to: "/" | "/sign-in";
    replace?: boolean;
  }) => Promise<void>;
  redirectTo?: "/" | "/sign-in";
}): Promise<void> {
  const { queryClient, router, navigate, redirectTo = "/" } = params;
  const { error } = await authClient.signOut();
  if (error) {
    throw error instanceof Error ? error : new Error("Gagal keluar akun.");
  }

  queryClient.setQueryData(["auth", "session"], null);
  await navigate({ to: redirectTo, replace: true });
  queryClient.removeQueries({
    predicate: (query) => query.queryKey[0] !== "auth",
  });
  await router.invalidate();
}
