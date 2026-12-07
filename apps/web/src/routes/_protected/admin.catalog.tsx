import { createFileRoute, notFound } from "@tanstack/react-router";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import { AdminCatalogView } from "@/features/admin/components/admin-catalog-view";

export const Route = createFileRoute("/_protected/admin/catalog")({
  beforeLoad: ({ context }) => {
    if (!roleHasPermission(context.session?.user.role, { catalog: ["read"] })) {
      throw notFound();
    }
  },
  head: () => ({
    meta: [{ title: `Katalog Buku & Buletin | ${siteConfig.name}` }],
  }),
  component: AdminCatalogRoute,
});

function AdminCatalogRoute() {
  const { user } = Route.useRouteContext().session;
  return <AdminCatalogView currentUserRole={user.role} />;
}
