import {
  createFileRoute,
  notFound,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import { hasStaffAccess } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import { AdminWorkstationShell } from "@/features/admin/components/admin-workstation-shell";

const LEGACY_TAB_REDIRECTS: Record<string, string> = {
  calendars: "/admin/partners",
  spots: "/admin/spots",
  partners: "/admin/partners",
  "claim-batches": "/admin/economics",
  financials: "/admin/payouts",
  "drm-security": "/admin/drm",
};

export const Route = createFileRoute("/_protected/admin")({
  head: () => ({
    meta: [{ title: `Konsol Admin | ${siteConfig.name}` }],
  }),
  beforeLoad: ({ context, location }) => {
    const userRole = context.session?.user.role || "";
    if (!hasStaffAccess(userRole)) {
      throw notFound();
    }
    if (location.pathname === "/admin" || location.pathname === "/admin/") {
      const searchObj = location.search as Record<string, unknown> | undefined;
      const legacyTab =
        typeof searchObj?.tab === "string" ? searchObj.tab : undefined;
      if (legacyTab && LEGACY_TAB_REDIRECTS[legacyTab]) {
        throw redirect({
          to: LEGACY_TAB_REDIRECTS[legacyTab] as "/admin",
        });
      }
    }
    return {};
  },
  component: AdminLayoutRoute,
});

function AdminLayoutRoute() {
  const { user } = Route.useRouteContext().session;

  return (
    <AdminWorkstationShell user={user}>
      <Outlet />
    </AdminWorkstationShell>
  );
}
