import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import {
  adminBookPurchasesQuery,
  adminMembershipOrdersQuery,
  adminTransactionsSummaryQuery,
} from "@/features/admin/queries";
import {
  AdminTransactionsView,
  type AdminTransactionsSearchState,
} from "@/features/admin/components/admin-transactions-view";

const transactionsSearchSchema = z.object({
  subtab: z.enum(["memberships", "books"]).optional().catch(undefined),
  q: z.string().optional().catch(undefined),
  status: z
    .enum([
      "all",
      "pending",
      "paid",
      "failed",
      "expired",
      "canceled",
      "refunded",
    ])
    .optional()
    .catch(undefined),
  type: z.enum(["all", "self", "gift"]).optional().catch(undefined),
  range: z.enum(["14d", "30d", "90d", "all"]).optional().catch(undefined),
  from: z.string().optional().catch(undefined),
  to: z.string().optional().catch(undefined),
  sortBy: z
    .enum(["created_at", "paid_at", "amount"])
    .optional()
    .catch(undefined),
  sortDir: z.enum(["asc", "desc"]).optional().catch(undefined),
  offset: z.coerce.number().int().min(0).optional().catch(undefined),
});

export const Route = createFileRoute("/_protected/admin/transactions")({
  validateSearch: transactionsSearchSchema,
  beforeLoad: ({ context }) => {
    if (
      !roleHasPermission(context.session?.user.role, {
        finance: ["read-orders"],
      })
    ) {
      throw notFound();
    }
  },
  loaderDeps: ({ search }) => ({
    subtab: search.subtab ?? "memberships",
    q: search.q,
    status: search.status,
    type: search.type,
    range: search.range ?? "30d",
    from: search.from,
    to: search.to,
    sortBy: search.sortBy ?? "created_at",
    sortDir: search.sortDir ?? "desc",
    offset: search.offset ?? 0,
  }),
  loader: ({ context, deps }) => {
    const canReadSummary = roleHasPermission(context.session?.user.role, {
      finance: ["read-summary"],
    });
    const listQuery = {
      search: deps.q || undefined,
      status: deps.status && deps.status !== "all" ? deps.status : undefined,
      type: deps.type && deps.type !== "all" ? deps.type : undefined,
      from: deps.from || undefined,
      to: deps.to || undefined,
      sortBy: deps.sortBy,
      sortDir: deps.sortDir,
      limit: 20,
      offset: deps.offset,
    };
    const tasks: Array<Promise<unknown>> = [
      deps.subtab === "books"
        ? context.queryClient
            .ensureQueryData(adminBookPurchasesQuery(listQuery))
            .catch(() => undefined)
        : context.queryClient
            .ensureQueryData(adminMembershipOrdersQuery(listQuery))
            .catch(() => undefined),
    ];
    if (canReadSummary) {
      tasks.push(
        context.queryClient
          .ensureQueryData(
            adminTransactionsSummaryQuery({
              range: deps.range,
              from: deps.from || undefined,
              to: deps.to || undefined,
            }),
          )
          .catch(() => undefined),
      );
    }
    const work = Promise.all(tasks);
    if (typeof window === "undefined") {
      return work;
    }
    void work;
  },
  head: () => ({
    meta: [{ title: `Transaksi & Order Masuk | ${siteConfig.name}` }],
  }),
  component: AdminTransactionsRoute,
});

function AdminTransactionsRoute() {
  const { user } = Route.useRouteContext().session;
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const handleSearchChange = (patch: Partial<AdminTransactionsSearchState>) => {
    void navigate({
      search: (prev) => ({
        ...prev,
        ...patch,
      }),
      replace: true,
      resetScroll: false,
    });
  };

  return (
    <AdminTransactionsView
      currentUserRole={user.role}
      search={search}
      onSearchChange={handleSearchChange}
    />
  );
}
