import { createFileRoute, notFound } from "@tanstack/react-router";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import { AdminEventsView } from "@/features/admin/components/admin-events-view";

export const Route = createFileRoute("/_protected/admin/events")({
  beforeLoad: ({ context }) => {
    if (!roleHasPermission(context.session?.user.role, { events: ["read"] })) {
      throw notFound();
    }
  },
  head: () => ({
    meta: [{ title: `Agenda & Laporan Acara | ${siteConfig.name}` }],
  }),
  component: AdminEventsRoute,
});

function AdminEventsRoute() {
  const { user } = Route.useRouteContext().session;
  return <AdminEventsView currentUserRole={user.role} />;
}
