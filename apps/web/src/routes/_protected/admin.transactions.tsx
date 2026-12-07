import { createFileRoute, notFound } from "@tanstack/react-router";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import { AdminTransactionsView } from "@/features/admin/components/admin-transactions-view";

export const Route = createFileRoute("/_protected/admin/transactions")({
  beforeLoad: ({ context }) => {
    if (
      !roleHasPermission(context.session?.user.role, {
        finance: ["read-orders"],
      })
    ) {
      throw notFound();
    }
  },
  head: () => ({
    meta: [{ title: `Transaksi & Order Masuk | ${siteConfig.name}` }],
  }),
  component: AdminTransactionsRoute,
});

function AdminTransactionsRoute() {
  const { user } = Route.useRouteContext().session;
  return <AdminTransactionsView currentUserRole={user.role} />;
}
