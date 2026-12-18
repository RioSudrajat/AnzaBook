import { createFileRoute, notFound } from "@tanstack/react-router";
import { z } from "zod";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import { AdminUserDossierView } from "@/features/admin/components/admin-user-dossier-view";
import { adminUserDossierQuery } from "@/features/admin/queries";
import { ApiError } from "@/lib/api/client";

const dossierSearchSchema = z.object({
  subtab: z
    .enum(["profile", "orders", "reading", "sessions", "security"])
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/_protected/admin/users/$userId")({
  validateSearch: dossierSearchSchema,
  beforeLoad: ({ context }) => {
    if (!roleHasPermission(context.session?.user.role, { users: ["read"] })) {
      throw notFound();
    }
  },
  loader: async ({ context, params }) => {
    const work = context.queryClient
      .ensureQueryData(adminUserDossierQuery(params.userId))
      .catch((err) => {
        if (err instanceof ApiError && err.status === 404) {
          return undefined;
        }
        return undefined;
      });
    if (typeof window === "undefined") {
      await work;
      return;
    }
    void work;
  },
  head: () => ({
    meta: [{ title: `Profil Pengguna 360° | ${siteConfig.name}` }],
  }),
  component: AdminUserDossierRoute,
});

function AdminUserDossierRoute() {
  const { userId } = Route.useParams();
  const { subtab } = Route.useSearch();
  const { user } = Route.useRouteContext().session;
  return (
    <AdminUserDossierView
      userId={userId}
      activeSubTab={subtab ?? "profile"}
      currentUserId={user.id}
      currentUserRole={user.role}
    />
  );
}
