import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import {
  adminDrmEventsQuery,
  adminDrmSuspensionsQuery,
  adminDrmTraceQuery,
} from "@/features/admin/queries";
import {
  AdminDrmView,
  type AdminDrmSearchState,
} from "@/features/admin/components/admin-drm-view";

const drmSearchSchema = z.object({
  trace: z.string().optional().catch(undefined),
  suspensionStatus: z
    .enum(["all", "suspended", "appeal_pending", "reinstated", "rejected"])
    .optional()
    .catch(undefined),
  suspensionSearch: z.string().optional().catch(undefined),
  suspensionOffset: z.coerce.number().int().min(0).optional().catch(undefined),
  riskLevel: z
    .enum(["all", "high", "medium", "low"])
    .optional()
    .catch(undefined),
  eventType: z
    .enum([
      "all",
      "screenshot_shortcut",
      "clipboard_copy",
      "devtools_attempt",
      "dom_tampering",
      "print_save_attempt",
      "api_scrape_anomaly",
      "context_menu",
      "drag_attempt",
      "window_blur",
      "visibility_hidden",
      "multi_touch",
    ])
    .optional()
    .catch(undefined),
  q: z.string().optional().catch(undefined),
  offset: z.coerce.number().int().min(0).optional().catch(undefined),
});

export const Route = createFileRoute("/_protected/admin/drm")({
  validateSearch: drmSearchSchema,
  beforeLoad: ({ context }) => {
    if (!roleHasPermission(context.session?.user.role, { drm: ["read"] })) {
      throw notFound();
    }
  },
  loaderDeps: ({ search }) => ({
    trace: search.trace?.trim().toUpperCase() || undefined,
    suspensionStatus: search.suspensionStatus ?? "all",
    suspensionSearch: search.suspensionSearch,
    suspensionOffset: search.suspensionOffset ?? 0,
    riskLevel: search.riskLevel ?? "all",
    eventType: search.eventType ?? "all",
    q: search.q,
    offset: search.offset ?? 0,
  }),
  loader: ({ context, deps }) => {
    const tasks: Array<Promise<unknown>> = [
      context.queryClient
        .ensureQueryData(
          adminDrmEventsQuery({
            riskLevel: deps.riskLevel,
            eventType: deps.eventType,
            search: deps.q || undefined,
            limit: 25,
            offset: deps.offset,
          }),
        )
        .catch(() => undefined),
      context.queryClient
        .ensureQueryData(
          adminDrmSuspensionsQuery({
            status: deps.suspensionStatus,
            search: deps.suspensionSearch || undefined,
            limit: 25,
            offset: deps.suspensionOffset,
          }),
        )
        .catch(() => undefined),
    ];

    if (
      deps.trace &&
      roleHasPermission(context.session?.user.role, { drm: ["trace"] })
    ) {
      tasks.push(
        context.queryClient
          .ensureQueryData(adminDrmTraceQuery(deps.trace))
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
    meta: [{ title: `Keamanan DRM | ${siteConfig.name}` }],
  }),
  component: AdminDrmRoute,
});

function AdminDrmRoute() {
  const { user } = Route.useRouteContext().session;
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const handleSearchChange = (patch: Partial<AdminDrmSearchState>) => {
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
    <AdminDrmView
      currentUserRole={user.role}
      search={search}
      onSearchChange={handleSearchChange}
    />
  );
}
