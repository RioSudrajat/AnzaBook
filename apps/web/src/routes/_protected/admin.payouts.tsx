import { createFileRoute, notFound } from "@tanstack/react-router";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import { AdminPayoutsView } from "@/features/admin/components/admin-payouts-view";

export const Route = createFileRoute("/_protected/admin/payouts")({
  beforeLoad: ({ context }) => {
    if (
      !roleHasPermission(context.session?.user.role, {
        finance: ["read-summary"],
      })
    ) {
      throw notFound();
    }
  },
  head: () => ({
    meta: [{ title: `Escrow, Royalti & Pencairan WD | ${siteConfig.name}` }],
  }),
  component: AdminPayoutsRoute,
});

function AdminPayoutsRoute() {
  const { user } = Route.useRouteContext().session;
  return <AdminPayoutsView currentUserRole={user.role} />;
}
