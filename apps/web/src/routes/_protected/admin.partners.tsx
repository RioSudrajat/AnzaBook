import { createFileRoute, notFound } from "@tanstack/react-router";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import { AdminPartnersView } from "@/features/admin/components/admin-partners-view";

export const Route = createFileRoute("/_protected/admin/partners")({
  beforeLoad: ({ context }) => {
    if (
      !roleHasPermission(context.session?.user.role, { partners: ["read"] })
    ) {
      throw notFound();
    }
  },
  head: () => ({
    meta: [{ title: `Mitra Ekosistem | ${siteConfig.name}` }],
  }),
  component: AdminPartnersRoute,
});

function AdminPartnersRoute() {
  const { user } = Route.useRouteContext().session;
  return <AdminPartnersView currentUserRole={user.role} />;
}
