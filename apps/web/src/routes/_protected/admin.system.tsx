import { createFileRoute, notFound } from "@tanstack/react-router";
import { z } from "zod";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import { AdminSystemView } from "@/features/admin/components/admin-system-view";
import { adminAuditLogsQuery, adminStaffQuery } from "@/features/admin/queries";

const adminSystemSearchSchema = z.object({
  tab: z.enum(["team", "audit"]).optional().catch(undefined),
});

export const Route = createFileRoute("/_protected/admin/system")({
  validateSearch: adminSystemSearchSchema,
  head: () => ({
    meta: [{ title: `Tim Internal & Audit | ${siteConfig.name}` }],
  }),
  beforeLoad: ({ context }) => {
    const role = context.session?.user.role;
    const allowed =
      roleHasPermission(role, { audit: ["read"] }) ||
      roleHasPermission(role, { team: ["read"] });
    if (!allowed) {
      throw notFound();
    }
  },
  loader: async ({ context }) => {
    const role = context.session?.user.role;
    const tasks: Array<Promise<unknown>> = [];
    if (roleHasPermission(role, { team: ["read"] })) {
      tasks.push(context.queryClient.ensureQueryData(adminStaffQuery()));
    }
    if (roleHasPermission(role, { audit: ["read"] })) {
      tasks.push(
        context.queryClient.ensureQueryData(
          adminAuditLogsQuery({ limit: 25, offset: 0 }),
        ),
      );
    }
    await Promise.allSettled(tasks);
  },
  component: AdminSystemRoute,
});

function AdminSystemRoute() {
  const { user } = Route.useRouteContext().session;
  const { tab } = Route.useSearch();
  return (
    <AdminSystemView
      currentUserId={user.id}
      currentUserRole={user.role}
      initialTab={tab}
    />
  );
}
