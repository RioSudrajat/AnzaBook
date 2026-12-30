import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { roleHasPermission } from "@starter/shared/permissions";
import { spotCategoryValues } from "@starter/shared/validators/spots";
import { siteConfig } from "@/config/site";
import { adminSpotsQuery } from "@/features/admin/queries";
import {
  AdminSpotsView,
  type AdminSpotsSearchState,
} from "@/features/admin/components/admin-spots-view";

const spotsSearchSchema = z.object({
  filter: z
    .enum(["pending_review", "open_reports", "published", "rejected", "closed"])
    .optional()
    .catch(undefined),
  countryCode: z.string().max(4).optional().catch(undefined),
  city: z.string().max(120).optional().catch(undefined),
  category: z
    .enum(["all", ...spotCategoryValues])
    .optional()
    .catch(undefined),
  q: z.string().optional().catch(undefined),
  offset: z.coerce.number().int().min(0).optional().catch(undefined),
  spotId: z.string().uuid().optional().catch(undefined),
});

export const Route = createFileRoute("/_protected/admin/spots")({
  validateSearch: spotsSearchSchema,
  beforeLoad: ({ context }) => {
    if (!roleHasPermission(context.session?.user.role, { spots: ["read"] })) {
      throw notFound();
    }
  },
  loaderDeps: ({ search }) => ({
    filter: search.filter ?? "pending_review",
    countryCode: search.countryCode,
    city: search.city,
    category: search.category ?? "all",
    q: search.q,
    offset: search.offset ?? 0,
  }),
  loader: ({ context, deps }) => {
    const work = context.queryClient
      .ensureQueryData(
        adminSpotsQuery({
          ...(deps.filter === "open_reports"
            ? { hasOpenReports: true }
            : { status: deps.filter }),
          countryCode: deps.countryCode || undefined,
          city: deps.city || undefined,
          category: deps.category === "all" ? undefined : deps.category,
          q: deps.q || undefined,
          limit: 25,
          offset: deps.offset,
        }),
      )
      .catch(() => undefined);

    if (typeof window === "undefined") {
      return work;
    }
    void work;
  },
  head: () => ({
    meta: [{ title: `Sudut Baca Global | ${siteConfig.name}` }],
  }),
  component: AdminSpotsRoute,
});

function AdminSpotsRoute() {
  const { user } = Route.useRouteContext().session;
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const handleSearchChange = (patch: Partial<AdminSpotsSearchState>) => {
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
    <AdminSpotsView
      currentUserRole={user.role}
      search={search}
      onSearchChange={handleSearchChange}
    />
  );
}
