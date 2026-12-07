import { createFileRoute, notFound } from "@tanstack/react-router";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import { AdminEconomicsView } from "@/features/admin/components/admin-economics-view";

export const Route = createFileRoute("/_protected/admin/economics")({
  beforeLoad: ({ context }) => {
    if (
      !roleHasPermission(context.session?.user.role, { economics: ["read"] })
    ) {
      throw notFound();
    }
  },
  head: () => ({
    meta: [{ title: `Ekonomi & Afiliasi | ${siteConfig.name}` }],
  }),
  component: AdminEconomicsRoute,
});

function AdminEconomicsRoute() {
  const { user } = Route.useRouteContext().session;
  return <AdminEconomicsView currentUserRole={user.role} />;
}
