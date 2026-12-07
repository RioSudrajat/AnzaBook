import { createFileRoute, notFound } from "@tanstack/react-router";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import { AdminUserDossierView } from "@/features/admin/components/admin-user-dossier-view";

export const Route = createFileRoute("/_protected/admin/users/$userId")({
  beforeLoad: ({ context }) => {
    if (!roleHasPermission(context.session?.user.role, { users: ["read"] })) {
      throw notFound();
    }
  },
  head: () => ({
    meta: [{ title: `Profil Pengguna 360° | ${siteConfig.name}` }],
  }),
  component: AdminUserDossierRoute,
});

function AdminUserDossierRoute() {
  const { userId } = Route.useParams();
  const { user } = Route.useRouteContext().session;
  return (
    <AdminUserDossierView
      userId={userId}
      currentUserId={user.id}
      currentUserRole={user.role}
    />
  );
}
