import { createFileRoute, notFound } from "@tanstack/react-router";
import { z } from "zod";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import { AdminUsersView } from "@/features/admin/components/admin-users-view";

const adminUsersSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/_protected/admin/users/")({
  validateSearch: adminUsersSearchSchema,
  beforeLoad: ({ context }) => {
    if (!roleHasPermission(context.session?.user.role, { users: ["read"] })) {
      throw notFound();
    }
  },
  head: () => ({
    meta: [{ title: `Pengguna & Pelanggan | ${siteConfig.name}` }],
  }),
  component: AdminUsersRoute,
});

function AdminUsersRoute() {
  const { q } = Route.useSearch();
  return <AdminUsersView initialSearch={q} />;
}
