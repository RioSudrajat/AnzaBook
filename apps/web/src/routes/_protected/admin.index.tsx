import { createFileRoute, notFound } from "@tanstack/react-router";
import { roleHasPermission } from "@starter/shared/permissions";
import {
  adminDashboardPeriodSchema,
  type AdminDashboardPeriod,
} from "@starter/shared/validators/admin";
import { siteConfig } from "@/config/site";
import { AdminDashboardView } from "@/features/admin/components/admin-dashboard-view";
import { adminDashboardQuery } from "@/features/admin/queries";

export type AdminDashboardSearch = {
  period?: AdminDashboardPeriod;
};

export const Route = createFileRoute("/_protected/admin/")({
  head: () => ({
    meta: [{ title: `Dashboard Admin | ${siteConfig.name}` }],
  }),
  validateSearch: (raw: Record<string, unknown>): AdminDashboardSearch => {
    const parsed = adminDashboardPeriodSchema.safeParse(raw.period);
    return parsed.success && parsed.data !== "30d"
      ? { period: parsed.data }
      : {};
  },
  beforeLoad: ({ context }) => {
    if (
      !roleHasPermission(context.session?.user.role, {
        dashboard: ["read"],
      })
    ) {
      throw notFound();
    }
  },
  loaderDeps: ({ search }) => ({
    period: search.period ?? ("30d" as AdminDashboardPeriod),
  }),
  loader: ({ context, deps }) => {
    const query = adminDashboardQuery(deps.period);
    if (typeof window === "undefined") {
      return Promise.allSettled([context.queryClient.ensureQueryData(query)]);
    }
    void context.queryClient.prefetchQuery(query);
  },
  component: AdminDashboardRoute,
});

function AdminDashboardRoute() {
  const { user } = Route.useRouteContext().session;
  const search = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <AdminDashboardView
      currentUserRole={user.role}
      period={search.period ?? "30d"}
      onPeriodChange={(nextPeriod) => {
        void navigate({
          search: nextPeriod === "30d" ? {} : { period: nextPeriod },
          replace: true,
          resetScroll: false,
        });
      }}
    />
  );
}
