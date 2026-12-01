import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import {
  AdminCmsDashboard,
  type TabId,
} from "@/features/admin/components/admin-cms-dashboard";
import { adminOverviewQuery } from "@/features/admin/queries";

const adminSearchSchema = z.object({
  tab: z
    .enum([
      "calendars",
      "spots",
      "partners",
      "claim-batches",
      "financials",
      "drm-security",
    ])
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/_protected/admin")({
  validateSearch: adminSearchSchema,
  head: () => ({
    meta: [{ title: `Redaksi & Kemitraan CMS | ${siteConfig.name}` }],
  }),
  beforeLoad: ({ context }) => {
    const userRole = context.session?.user.role || "";
    const roles = userRole.split(",").map((r) => r.trim());
    const isAdmin = roles.includes("admin");
    const canManageSpots = roleHasPermission(userRole, {
      spots: ["manage-any"],
    });

    if (!isAdmin && !canManageSpots) {
      throw notFound();
    }
  },
  loader: async ({ context }) => {
    await Promise.allSettled([
      context.queryClient.ensureQueryData(adminOverviewQuery()),
    ]);
  },
  component: AdminPage,
});

function AdminPage() {
  const { user } = Route.useRouteContext().session;
  const search = Route.useSearch();
  const navigate = useNavigate();

  const handleTabChange = (tab: TabId) => {
    void navigate({
      to: "/admin",
      search: { tab },
    });
  };

  return (
    <AdminCmsDashboard
      currentUser={user}
      activeTabProp={search.tab}
      onTabChangeProp={handleTabChange}
    />
  );
}
