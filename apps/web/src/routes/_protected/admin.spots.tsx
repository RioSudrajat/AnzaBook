import { createFileRoute, notFound } from "@tanstack/react-router";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import { AdminCmsDashboard } from "@/features/admin/components/admin-cms-dashboard";

export const Route = createFileRoute("/_protected/admin/spots")({
  beforeLoad: ({ context }) => {
    if (!roleHasPermission(context.session?.user.role, { spots: ["read"] })) {
      throw notFound();
    }
  },
  head: () => ({
    meta: [{ title: `Sudut Baca Global | ${siteConfig.name}` }],
  }),
  component: AdminSpotsRoute,
});

function AdminSpotsRoute() {
  const { user } = Route.useRouteContext().session;
  return (
    <AdminCmsDashboard currentUser={user} activeTabProp="spots" embedded />
  );
}
