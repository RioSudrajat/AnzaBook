import {
  createFileRoute,
  notFound,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import { hasStaffAccess } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import { AdminWorkstationShell } from "@/features/admin/components/admin-workstation-shell";

const LEGACY_TAB_REDIRECTS: Record<
  string,
  { to: string; search?: Record<string, string> }
> = {
  calendars: { to: "/admin/partners", search: { pillar: "communities" } },
  spots: { to: "/admin/spots" },
  partners: { to: "/admin/partners" },
  "claim-batches": { to: "/admin/economics" },
  financials: { to: "/admin/payouts" },
  "drm-security": { to: "/admin/drm" },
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
      const target = legacyTab ? LEGACY_TAB_REDIRECTS[legacyTab] : undefined;
      if (target) {
        throw redirect({
          to: target.to as "/admin",
          ...(target.search ? { search: target.search as never } : {}),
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
