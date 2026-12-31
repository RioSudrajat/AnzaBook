import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import {
  adminPartnerAuthorDossierQuery,
  adminPartnerAuthorsQuery,
  adminPartnerCommunitiesQuery,
  adminPartnerCommunityDossierQuery,
  adminPartnerPublisherDossierQuery,
  adminPartnerPublishersQuery,
  adminPartnersSummaryQuery,
} from "@/features/admin/queries";
import {
  AdminPartnersView,
  type AdminPartnerPillar,
  type AdminPartnersSearchState,
} from "@/features/admin/components/admin-partners-view";

const partnersSearchSchema = z.object({
  pillar: z
    .enum(["publishers", "authors", "communities"])
    .optional()
    .catch(undefined),
  q: z.string().optional().catch(undefined),
  status: z
    .enum(["all", "pending", "verified", "rejected"])
    .optional()
    .catch(undefined),
  countryCode: z
    .string()
    .regex(/^[A-Za-z]{2}$/)
    .optional()
    .catch(undefined),
  registrationType: z
    .enum([
      "all",
      "isbn_prefix",
      "association_member",
      "business_entity",
      "indie_imprint",
    ])
    .optional()
    .catch(undefined),
  type: z
    .enum(["all", "community", "author", "publisher"])
    .optional()
    .catch(undefined),
  sortBy: z.enum(["createdAt", "name"]).optional().catch(undefined),
  sortDir: z.enum(["asc", "desc"]).optional().catch(undefined),
  offset: z.coerce.number().int().min(0).optional().catch(undefined),
  partnerId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,64}$/)
    .optional()
    .catch(undefined),
});

function resolveDefaultPillar(
  role: string | null | undefined,
): AdminPartnerPillar {
  const canPubAuthor = roleHasPermission(role, {
    partners: ["verify-publisher-author"],
  });
  const canCommunity = roleHasPermission(role, {
    partners: ["verify-community"],
  });
  if (canCommunity && !canPubAuthor) return "communities";
  return "publishers";
}

export const Route = createFileRoute("/_protected/admin/partners")({
  validateSearch: partnersSearchSchema,
  beforeLoad: ({ context }) => {
    if (
      !roleHasPermission(context.session?.user.role, { partners: ["read"] })
    ) {
      throw notFound();
    }
  },
  loaderDeps: ({ search }) => ({
    pillar: search.pillar,
    q: search.q,
    status: search.status ?? "all",
    countryCode: search.countryCode,
    registrationType: search.registrationType ?? "all",
    type: search.type ?? "all",
    sortBy: search.sortBy,
    sortDir: search.sortDir ?? "desc",
    offset: search.offset ?? 0,
    partnerId: search.partnerId,
  }),
  loader: ({ context, deps }) => {
    const activePillar =
      deps.pillar ?? resolveDefaultPillar(context.session?.user.role);

    const tasks: Array<Promise<unknown>> = [
      context.queryClient
        .ensureQueryData(adminPartnersSummaryQuery())
        .catch(() => undefined),
    ];

    if (activePillar === "publishers") {
      tasks.push(
        context.queryClient
          .ensureQueryData(
            adminPartnerPublishersQuery({
              search: deps.q || undefined,
              status: deps.status,
              countryCode: deps.countryCode || undefined,
              registrationType: deps.registrationType,
              sortBy: deps.sortBy === "name" ? "name" : "createdAt",
              sortDir: deps.sortDir,
              limit: 25,
              offset: deps.offset,
            }),
          )
          .catch(() => undefined),
      );
      if (deps.partnerId) {
        tasks.push(
          context.queryClient
            .ensureQueryData(adminPartnerPublisherDossierQuery(deps.partnerId))
            .catch(() => undefined),
        );
      }
    } else if (activePillar === "authors") {
      tasks.push(
        context.queryClient
          .ensureQueryData(
            adminPartnerAuthorsQuery({
              search: deps.q || undefined,
              status: deps.status,
              sortBy: deps.sortBy === "name" ? "name" : "createdAt",
              sortDir: deps.sortDir,
              limit: 25,
              offset: deps.offset,
            }),
          )
          .catch(() => undefined),
      );
      if (deps.partnerId) {
        tasks.push(
          context.queryClient
            .ensureQueryData(adminPartnerAuthorDossierQuery(deps.partnerId))
            .catch(() => undefined),
        );
      }
    } else {
      tasks.push(
        context.queryClient
          .ensureQueryData(
            adminPartnerCommunitiesQuery({
              search: deps.q || undefined,
              status: deps.status,
              type: deps.type,
              sortBy: deps.sortBy === "name" ? "name" : "createdAt",
              sortDir: deps.sortDir,
              limit: 25,
              offset: deps.offset,
            }),
          )
          .catch(() => undefined),
      );
      if (deps.partnerId) {
        tasks.push(
          context.queryClient
            .ensureQueryData(adminPartnerCommunityDossierQuery(deps.partnerId))
            .catch(() => undefined),
        );
      }
    }

    const work = Promise.all(tasks);
    if (typeof window === "undefined") {
      return work;
    }
    void work;
  },
  head: () => ({
    meta: [{ title: `Mitra Ekosistem | ${siteConfig.name}` }],
  }),
  component: AdminPartnersRoute,
});

function AdminPartnersRoute() {
  const { user } = Route.useRouteContext().session;
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const defaultPillar = resolveDefaultPillar(user.role);

  const handleSearchChange = (patch: Partial<AdminPartnersSearchState>) => {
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
    <AdminPartnersView
      currentUserRole={user.role}
      defaultPillar={defaultPillar}
      search={search}
      onSearchChange={handleSearchChange}
    />
  );
}
