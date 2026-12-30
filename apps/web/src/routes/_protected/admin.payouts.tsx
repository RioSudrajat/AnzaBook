import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import {
  adminCashReconciliationQuery,
  adminEconomicConfigQuery,
  adminPayoutBanksQuery,
  adminPayoutDisbursementsQuery,
  adminRoyaltyPreviewQuery,
  adminWalletAccountsQuery,
} from "@/features/admin/queries";
import {
  AdminPayoutsView,
  type AdminPayoutsSearchState,
} from "@/features/admin/components/admin-payouts-view";
import { previousWibPeriodMonth } from "@/features/admin/admin-finance-formatters";

const payoutsSearchSchema = z.object({
  subtab: z
    .enum(["royalties", "wallets", "banks", "disbursements"])
    .optional()
    .catch(undefined),
  periodMonth: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional()
    .catch(undefined),
  ownerType: z
    .enum([
      "all",
      "platform",
      "nakama_pool",
      "publisher",
      "author",
      "community_calendar",
    ])
    .optional()
    .catch(undefined),
  bankStatus: z
    .enum(["all", "pending", "verified", "rejected"])
    .optional()
    .catch(undefined),
  disbursementStatus: z
    .enum(["all", "pending", "approved", "processing", "completed", "rejected"])
    .optional()
    .catch(undefined),
  q: z.string().optional().catch(undefined),
  offset: z.coerce.number().int().min(0).optional().catch(undefined),
});

export const Route = createFileRoute("/_protected/admin/payouts")({
  validateSearch: payoutsSearchSchema,
  beforeLoad: ({ context }) => {
    if (
      !roleHasPermission(context.session?.user.role, {
        finance: ["read-summary"],
      })
    ) {
      throw notFound();
    }
  },
  loaderDeps: ({ search }) => ({
    subtab: search.subtab ?? "royalties",
    periodMonth: search.periodMonth ?? previousWibPeriodMonth(),
    ownerType: search.ownerType,
    bankStatus: search.bankStatus,
    disbursementStatus: search.disbursementStatus,
    q: search.q,
    offset: search.offset ?? 0,
  }),
  loader: ({ context, deps }) => {
    const tasks: Array<Promise<unknown>> = [
      context.queryClient
        .ensureQueryData(adminCashReconciliationQuery())
        .catch(() => undefined),
      context.queryClient
        .ensureQueryData(adminEconomicConfigQuery())
        .catch(() => undefined),
    ];

    if (deps.subtab === "royalties") {
      tasks.push(
        context.queryClient
          .ensureQueryData(adminRoyaltyPreviewQuery(deps.periodMonth))
          .catch(() => undefined),
      );
    } else if (deps.subtab === "wallets") {
      tasks.push(
        context.queryClient
          .ensureQueryData(
            adminWalletAccountsQuery({
              ownerType:
                deps.ownerType && deps.ownerType !== "all"
                  ? deps.ownerType
                  : undefined,
              search: deps.q || undefined,
              limit: 20,
              offset: deps.offset,
            }),
          )
          .catch(() => undefined),
      );
    } else if (deps.subtab === "banks") {
      tasks.push(
        context.queryClient
          .ensureQueryData(
            adminPayoutBanksQuery({
              status:
                deps.bankStatus && deps.bankStatus !== "all"
                  ? deps.bankStatus
                  : undefined,
              search: deps.q || undefined,
              limit: 20,
              offset: deps.offset,
            }),
          )
          .catch(() => undefined),
      );
    } else if (deps.subtab === "disbursements") {
      tasks.push(
        context.queryClient
          .ensureQueryData(
            adminPayoutDisbursementsQuery({
              status:
                deps.disbursementStatus && deps.disbursementStatus !== "all"
                  ? deps.disbursementStatus
                  : undefined,
              search: deps.q || undefined,
              limit: 20,
              offset: deps.offset,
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
    meta: [{ title: `Escrow, Royalti & Pencairan WD | ${siteConfig.name}` }],
  }),
  component: AdminPayoutsRoute,
});

function AdminPayoutsRoute() {
  const { user } = Route.useRouteContext().session;
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const handleSearchChange = (patch: Partial<AdminPayoutsSearchState>) => {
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
    <AdminPayoutsView
      currentUserId={user.id}
      currentUserRole={user.role}
      search={search}
      onSearchChange={handleSearchChange}
    />
  );
}
