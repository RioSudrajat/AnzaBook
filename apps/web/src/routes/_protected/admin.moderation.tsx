import { createFileRoute, notFound } from "@tanstack/react-router";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import { AdminModerationView } from "@/features/admin/components/admin-moderation-view";

export const Route = createFileRoute("/_protected/admin/moderation")({
  beforeLoad: ({ context }) => {
    if (
      !roleHasPermission(context.session?.user.role, { moderation: ["read"] })
    ) {
      throw notFound();
    }
  },
  head: () => ({
    meta: [{ title: `Moderasi Konten | ${siteConfig.name}` }],
  }),
  component: AdminModerationRoute,
});

function AdminModerationRoute() {
  const { user } = Route.useRouteContext().session;
  return <AdminModerationView currentUserRole={user.role} />;
}
