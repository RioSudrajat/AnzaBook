import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { roleHasPermission } from "@starter/shared/permissions";
import { siteConfig } from "@/config/site";
import {
  adminModerationCommentsQuery,
  adminModerationPostsQuery,
  adminModerationReportsQuery,
  adminModerationReviewsQuery,
  adminModerationSummaryQuery,
} from "@/features/admin/queries";
import {
  AdminModerationView,
  type AdminModerationSearchState,
} from "@/features/admin/components/admin-moderation-view";

const moderationSearchSchema = z.object({
  subtab: z
    .enum(["reports", "reviews", "comments", "posts"])
    .optional()
    .catch(undefined),
  status: z
    .enum(["all", "open", "resolved", "dismissed"])
    .optional()
    .catch(undefined),
  targetType: z
    .enum(["all", "post", "reply", "quote", "session"])
    .optional()
    .catch(undefined),
  postKind: z
    .enum(["all", "note", "article", "quote", "session"])
    .optional()
    .catch(undefined),
  maxRating: z.coerce.number().int().min(1).max(5).optional().catch(undefined),
  from: z.string().optional().catch(undefined),
  to: z.string().optional().catch(undefined),
  q: z.string().optional().catch(undefined),
  offset: z.coerce.number().int().min(0).optional().catch(undefined),
});

export const Route = createFileRoute("/_protected/admin/moderation")({
  validateSearch: moderationSearchSchema,
  beforeLoad: ({ context }) => {
    if (
      !roleHasPermission(context.session?.user.role, { moderation: ["read"] })
    ) {
      throw notFound();
    }
  },
  loaderDeps: ({ search }) => ({
    subtab: search.subtab ?? "reports",
    status: search.status ?? "open",
    targetType: search.targetType ?? "all",
    postKind: search.postKind ?? "all",
    maxRating: search.maxRating,
    from: search.from,
    to: search.to,
    q: search.q,
    offset: search.offset ?? 0,
  }),
  loader: ({ context, deps }) => {
    const tasks: Array<Promise<unknown>> = [
      context.queryClient
        .ensureQueryData(adminModerationSummaryQuery())
        .catch(() => undefined),
    ];

    if (deps.subtab === "reports") {
      tasks.push(
        context.queryClient
          .ensureQueryData(
            adminModerationReportsQuery({
              status: deps.status,
              targetType: deps.targetType,
              search: deps.q || undefined,
              limit: 25,
              offset: deps.offset,
            }),
          )
          .catch(() => undefined),
      );
    } else if (deps.subtab === "reviews") {
      tasks.push(
        context.queryClient
          .ensureQueryData(
            adminModerationReviewsQuery({
              search: deps.q || undefined,
              maxRating: deps.maxRating,
              from: deps.from || undefined,
              to: deps.to || undefined,
              limit: 25,
              offset: deps.offset,
            }),
          )
          .catch(() => undefined),
      );
    } else if (deps.subtab === "comments") {
      tasks.push(
        context.queryClient
          .ensureQueryData(
            adminModerationCommentsQuery({
              search: deps.q || undefined,
              from: deps.from || undefined,
              to: deps.to || undefined,
              limit: 25,
              offset: deps.offset,
            }),
          )
          .catch(() => undefined),
      );
    } else {
      tasks.push(
        context.queryClient
          .ensureQueryData(
            adminModerationPostsQuery({
              search: deps.q || undefined,
              postKind: deps.postKind,
              limit: 25,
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
    meta: [{ title: `Moderasi Konten | ${siteConfig.name}` }],
  }),
  component: AdminModerationRoute,
});

function AdminModerationRoute() {
  const { user } = Route.useRouteContext().session;
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const handleSearchChange = (patch: Partial<AdminModerationSearchState>) => {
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
    <AdminModerationView
      currentUserRole={user.role}
      search={search}
      onSearchChange={handleSearchChange}
    />
  );
}
