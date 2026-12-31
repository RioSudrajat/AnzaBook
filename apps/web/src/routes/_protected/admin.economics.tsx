import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import {
  adminAffiliateCampaignsQuery,
  adminEconomicConfigQuery,
} from "@/features/admin/queries";
import {
  AdminEconomicsView,
  type AdminEconomicsSearchState,
} from "@/features/admin/components/admin-economics-view";

const economicsSearchSchema = z.object({
  subtab: z.enum(["fees", "affiliates"]).optional().catch(undefined),
  q: z.string().optional().catch(undefined),
  campaignScope: z.enum(["all", "book", "nakama"]).optional().catch(undefined),
  status: z
    .enum(["all", "active", "paused", "exhausted", "expired"])
    .optional()
    .catch(undefined),
  fundedBy: z.enum(["all", "studio", "platform"]).optional().catch(undefined),
  offset: z.coerce.number().int().min(0).optional().catch(undefined),
});

export const Route = createFileRoute("/_protected/admin/economics")({
  validateSearch: economicsSearchSchema,
  beforeLoad: ({ context }) => {
    if (
      !roleHasPermission(context.session?.user.role, { economics: ["read"] })
    ) {
      throw notFound();
    }
  },
  loaderDeps: ({ search }) => ({
    subtab: search.subtab ?? "fees",
    q: search.q,
    campaignScope: search.campaignScope,
    status: search.status,
    fundedBy: search.fundedBy,
    offset: search.offset ?? 0,
  }),
  loader: ({ context, deps }) => {
    const tasks: Array<Promise<unknown>> = [
      context.queryClient
        .ensureQueryData(adminEconomicConfigQuery())
        .catch(() => undefined),
    ];
    if (deps.subtab === "affiliates") {
      tasks.push(
        context.queryClient
          .ensureQueryData(
            adminAffiliateCampaignsQuery({
              search: deps.q || undefined,
              scope:
                deps.campaignScope && deps.campaignScope !== "all"
                  ? deps.campaignScope
                  : undefined,
              status:
                deps.status && deps.status !== "all" ? deps.status : undefined,
              fundedBy:
                deps.fundedBy && deps.fundedBy !== "all"
                  ? deps.fundedBy
                  : undefined,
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
    meta: [{ title: `Ekonomi & Afiliasi | ${siteConfig.name}` }],
  }),
  component: AdminEconomicsRoute,
});

function AdminEconomicsRoute() {
  const { user } = Route.useRouteContext().session;
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const handleSearchChange = (patch: Partial<AdminEconomicsSearchState>) => {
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
    <AdminEconomicsView
      currentUserRole={user.role}
      search={search}
      onSearchChange={handleSearchChange}
    />
  );
}
