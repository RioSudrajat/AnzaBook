import { createFileRoute, notFound } from "@tanstack/react-router";
import { z } from "zod";
import { roleHasPermission } from "@starter/shared/permissions";
import {
  adminUsersFilterSchema,
  adminUsersSortBySchema,
  adminUsersSortDirSchema,
} from "@starter/shared/validators/admin";
import { siteConfig } from "@/config/site";
import { AdminUsersView } from "@/features/admin/components/admin-users-view";
import {
  adminUsersQuery,
  adminUsersSummaryQuery,
} from "@/features/admin/queries";

const PAGE_LIMIT = 25;

const adminUsersSearchSchema = z.object({
  q: z.string().max(120).optional().catch(undefined),
  filter: adminUsersFilterSchema.optional().catch(undefined),
  sortBy: adminUsersSortBySchema.optional().catch(undefined),
  sortDir: adminUsersSortDirSchema.optional().catch(undefined),
  offset: z.coerce
    .number()
    .int()
    .min(0)
    .max(10_000)
    .optional()
    .catch(undefined),
  range: z.enum(["14d", "30d"]).optional().catch(undefined),
});

export const Route = createFileRoute("/_protected/admin/users/")({
  validateSearch: adminUsersSearchSchema,
  beforeLoad: ({ context }) => {
    if (!roleHasPermission(context.session?.user.role, { users: ["read"] })) {
      throw notFound();
    }
  },
  loaderDeps: ({ search }) => ({
    q: search.q?.trim() || undefined,
    filter: search.filter ?? "all",
    sortBy: search.sortBy ?? "created_at",
    sortDir: search.sortDir ?? "desc",
    offset: search.offset ?? 0,
    range: search.range ?? "30d",
  }),
  loader: async ({ context, deps }) => {
    const work = Promise.allSettled([
      context.queryClient.ensureQueryData(
        adminUsersQuery({
          filter: deps.filter,
          search: deps.q,
          sortBy: deps.sortBy,
          sortDir: deps.sortDir,
          limit: PAGE_LIMIT,
          offset: deps.offset,
        }),
      ),
      context.queryClient.ensureQueryData(adminUsersSummaryQuery(deps.range)),
    ]);
    if (typeof window === "undefined") {
      await work;
      return;
    }
    void work;
  },
  head: () => ({
    meta: [{ title: `Pengguna & Pelanggan | ${siteConfig.name}` }],
  }),
  component: AdminUsersRoute,
});

function AdminUsersRoute() {
  const search = Route.useSearch();
  return (
    <AdminUsersView
      search={{
        q: search.q ?? "",
        filter: search.filter ?? "all",
        sortBy: search.sortBy ?? "created_at",
        sortDir: search.sortDir ?? "desc",
        offset: search.offset ?? 0,
        range: search.range ?? "30d",
      }}
    />
  );
}
