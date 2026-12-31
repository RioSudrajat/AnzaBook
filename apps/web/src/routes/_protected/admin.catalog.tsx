import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import {
  adminCatalogBookDetailQuery,
  adminCatalogBooksQuery,
  adminCatalogSummaryQuery,
} from "@/features/admin/queries";
import {
  AdminCatalogView,
  type AdminCatalogSearchState,
} from "@/features/admin/components/admin-catalog-view";

const catalogSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
  policy: z
    .enum(["all", "free_open", "nakama_subscription", "single_purchase"])
    .optional()
    .catch(undefined),
  status: z
    .enum(["all", "active", "archived", "bulletin", "orphan"])
    .optional()
    .catch(undefined),
  publisherId: z.string().uuid().optional().catch(undefined),
  isWeeklyBulletin: z
    .enum(["all", "true", "false"])
    .optional()
    .catch(undefined),
  orphan: z
    .enum(["all", "no_publisher", "no_author", "any"])
    .optional()
    .catch(undefined),
  sortBy: z
    .enum(["default", "createdAt", "publishedYear", "readCount", "ratingAvg"])
    .optional()
    .catch(undefined),
  sortDir: z.enum(["asc", "desc"]).optional().catch(undefined),
  offset: z.coerce.number().int().min(0).optional().catch(undefined),
  bookId: z.string().uuid().optional().catch(undefined),
});

export const Route = createFileRoute("/_protected/admin/catalog")({
  validateSearch: catalogSearchSchema,
  beforeLoad: ({ context }) => {
    if (!roleHasPermission(context.session?.user.role, { catalog: ["read"] })) {
      throw notFound();
    }
  },
  loaderDeps: ({ search }) => ({
    q: search.q,
    policy: search.policy ?? "all",
    status: search.status ?? "all",
    publisherId: search.publisherId,
    isWeeklyBulletin: search.isWeeklyBulletin ?? "all",
    orphan: search.orphan ?? "all",
    sortBy: search.sortBy ?? "default",
    sortDir: search.sortDir ?? "desc",
    offset: search.offset ?? 0,
    bookId: search.bookId,
  }),
  loader: ({ context, deps }) => {
    const tasks: Array<Promise<unknown>> = [
      context.queryClient
        .ensureQueryData(adminCatalogSummaryQuery())
        .catch(() => undefined),
      context.queryClient
        .ensureQueryData(
          adminCatalogBooksQuery({
            search: deps.q || undefined,
            policy: deps.policy,
            status: deps.status,
            publisherId: deps.publisherId,
            isWeeklyBulletin: deps.isWeeklyBulletin,
            orphan: deps.orphan,
            sortBy: deps.sortBy,
            sortDir: deps.sortDir,
            limit: 25,
            offset: deps.offset,
          }),
        )
        .catch(() => undefined),
    ];
    if (deps.bookId) {
      tasks.push(
        context.queryClient
          .ensureQueryData(adminCatalogBookDetailQuery(deps.bookId))
          .catch(() => undefined),
      );
    }
    const work = Promise.all(tasks);
    if (typeof window === "undefined") {
      return work;
    }
    void work;
  },
  head: () => ({
    meta: [{ title: `Katalog Buku & Buletin | ${siteConfig.name}` }],
  }),
  component: AdminCatalogRoute,
});

function AdminCatalogRoute() {
  const { user } = Route.useRouteContext().session;
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const handleSearchChange = (patch: Partial<AdminCatalogSearchState>) => {
    void navigate({
      search: (prev) => ({
        ...prev,
        ...patch,
      }),
      replace: true,
      resetScroll: false,
    });
  };

  return (
    <AdminCatalogView
      currentUserRole={user.role}
      search={search}
      onSearchChange={handleSearchChange}
    />
  );
}
