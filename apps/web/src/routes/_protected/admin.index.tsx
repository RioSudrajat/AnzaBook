import { createFileRoute } from "@tanstack/react-router";
import { siteConfig } from "@/config/site";
import { AdminDashboardView } from "@/features/admin/components/admin-dashboard-view";
import { adminDashboardQuery } from "@/features/admin/queries";

export const Route = createFileRoute("/_protected/admin/")({
  head: () => ({
    meta: [{ title: `Dashboard Admin | ${siteConfig.name}` }],
  }),
  loader: async ({ context }) => {
    await Promise.allSettled([
      context.queryClient.ensureQueryData(adminDashboardQuery("30d")),
    ]);
  },
  component: AdminDashboardRoute,
});

function AdminDashboardRoute() {
  const { user } = Route.useRouteContext().session;
  return <AdminDashboardView currentUserRole={user.role} />;
}
