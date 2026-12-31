import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import {
  adminEventReportsQuery,
  adminEventsQuery,
} from "@/features/admin/queries";
import {
  AdminEventsView,
  type AdminEventsSearchState,
} from "@/features/admin/components/admin-events-view";

const eventsSearchSchema = z.object({
  subtab: z.enum(["events", "reports"]).optional().catch(undefined),
  status: z
    .enum([
      "all",
      "draft",
      "pending_review",
      "published",
      "canceled",
      "completed",
    ])
    .optional()
    .catch(undefined),
  format: z
    .enum(["all", "offline", "online", "hybrid"])
    .optional()
    .catch(undefined),
  reportStatus: z
    .enum(["all", "open", "resolved", "dismissed"])
    .optional()
    .catch(undefined),
  q: z.string().optional().catch(undefined),
  offset: z.coerce.number().int().min(0).optional().catch(undefined),
});

export const Route = createFileRoute("/_protected/admin/events")({
  validateSearch: eventsSearchSchema,
  beforeLoad: ({ context }) => {
    if (!roleHasPermission(context.session?.user.role, { events: ["read"] })) {
      throw notFound();
    }
  },
  loaderDeps: ({ search }) => ({
    subtab: search.subtab ?? "events",
    status: search.status ?? "all",
    format: search.format ?? "all",
    reportStatus: search.reportStatus ?? "open",
    q: search.q,
    offset: search.offset ?? 0,
  }),
  loader: ({ context, deps }) => {
    const work =
      deps.subtab === "reports"
        ? Promise.all([
            context.queryClient
              .ensureQueryData(
                adminEventReportsQuery({
                  status: deps.reportStatus,
                  search: deps.q || undefined,
                  limit: 25,
                  offset: deps.offset,
                }),
              )
              .catch(() => undefined),
            context.queryClient
              .ensureQueryData(
                adminEventsQuery({
                  status: "all",
                  format: "all",
                  limit: 1,
                  offset: 0,
                }),
              )
              .catch(() => undefined),
          ])
        : context.queryClient
            .ensureQueryData(
              adminEventsQuery({
                status: deps.status,
                format: deps.format,
                search: deps.q || undefined,
                limit: 25,
                offset: deps.offset,
              }),
            )
            .catch(() => undefined);

    if (typeof window === "undefined") {
      return work;
    }
    void work;
  },
  head: () => ({
    meta: [{ title: `Agenda & Laporan Acara | ${siteConfig.name}` }],
  }),
  component: AdminEventsRoute,
});

function AdminEventsRoute() {
  const { user } = Route.useRouteContext().session;
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const handleSearchChange = (patch: Partial<AdminEventsSearchState>) => {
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
    <AdminEventsView
      currentUserRole={user.role}
      search={search}
      onSearchChange={handleSearchChange}
    />
  );
}
