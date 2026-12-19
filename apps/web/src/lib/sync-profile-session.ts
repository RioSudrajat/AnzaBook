export type ShellIdentity = {
  name: string;
  image?: string | null;
};

type CachedSessionShape = {
  user?: {
    name: string;
    image?: string | null;
    username?: string | null;
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

export type ProfileSessionCache = {
  getQueryData: (key: readonly unknown[]) => unknown;
  setQueryData: (
    key: readonly unknown[],
    updater: (prev: unknown) => unknown,
  ) => void;
  invalidateQueries: (opts: {
    queryKey: readonly unknown[];
  }) => Promise<unknown>;
};

export type ProfileSessionRouter = {
  invalidate: () => Promise<void>;
};

const AUTH_SESSION_QUERY_KEY = ["auth", "session"] as const;

export function resolveShellDisplayUser<T extends ShellIdentity>(
  sessionUser: T | null,
  socialProfile: { name: string; image: string | null } | null | undefined,
): T | null {
  if (!sessionUser) return null;
  if (!socialProfile) return sessionUser;
  return {
    ...sessionUser,
    name: socialProfile.name,
    image: socialProfile.image,
  };
}

// Updates the root route's cached session (which has no active useQuery observer)
// and invalidates the router so beforeLoad refreshes Route.useRouteContext().session.
export async function syncSessionAfterProfileUpdate({
  queryClient,
  router,
  updated,
}: {
  queryClient: ProfileSessionCache;
  router: ProfileSessionRouter;
  updated: {
    name: string;
    image: string | null;
    username?: string | null;
  };
}): Promise<void> {
  const existing = queryClient.getQueryData(AUTH_SESSION_QUERY_KEY) as
    CachedSessionShape | null | undefined;

  if (existing && typeof existing === "object" && existing.user) {
    queryClient.setQueryData(AUTH_SESSION_QUERY_KEY, (prev) => {
      const current = prev as CachedSessionShape | null | undefined;
      if (!current || typeof current !== "object" || !current.user) {
        return current;
      }
      return {
        ...current,
        user: {
          ...current.user,
          name: updated.name,
          image: updated.image,
          ...(updated.username !== undefined
            ? { username: updated.username }
            : {}),
        },
      };
    });
  } else {
    await queryClient.invalidateQueries({ queryKey: AUTH_SESSION_QUERY_KEY });
  }

  await router.invalidate();
}
