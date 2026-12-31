import { createFileRoute, notFound } from "@tanstack/react-router";
import { z } from "zod";
import { roleHasPermission } from "@starter/shared/permissions";
import {
  adminAuditCategorySchema,
  type AdminAuditCategory,
} from "@starter/shared/validators/admin";
import { siteConfig } from "@/config/site";
import { AdminSystemView } from "@/features/admin/components/admin-system-view";
import { adminAuditLogsQuery, adminStaffQuery } from "@/features/admin/queries";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const adminSystemSearchSchema = z.object({
  tab: z.enum(["team", "audit"]).optional().catch(undefined),
  q: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v ? v : undefined))
    .catch(undefined),
  category: adminAuditCategorySchema.optional().catch(undefined),
  action: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((v) => (v ? v : undefined))
    .catch(undefined),
  targetType: z
    .string()
    .trim()
    .max(40)
    .optional()
    .transform((v) => (v ? v : undefined))
    .catch(undefined),
  actorUserId: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v ? v : undefined))
    .catch(undefined),
  from: z.string().regex(ISO_DATE_RE).optional().catch(undefined),
  to: z.string().regex(ISO_DATE_RE).optional().catch(undefined),
  offset: z.coerce
    .number()
    .int()
    .min(0)
    .max(10_000)
    .optional()
    .transform((v) => (v && v > 0 ? v : undefined))
    .catch(undefined),
});

export type AdminSystemSearch = {
  tab?: "team" | "audit";
  q?: string;
  category?: AdminAuditCategory;
  action?: string;
  targetType?: string;
  actorUserId?: string;
  from?: string;
  to?: string;
  offset?: number;
};

export const Route = createFileRoute("/_protected/admin/system")({
  validateSearch: (raw: Record<string, unknown>): AdminSystemSearch =>
    adminSystemSearchSchema.parse(raw),
  head: () => ({
    meta: [{ title: `Tim Internal & Audit | ${siteConfig.name}` }],
  }),
  beforeLoad: ({ context }) => {
    const role = context.session?.user.role;
    const allowed =
      roleHasPermission(role, { audit: ["read"] }) ||
      roleHasPermission(role, { team: ["read"] });
    if (!allowed) {
      throw notFound();
    }
  },
  loaderDeps: ({ search }) => ({
    tab: search.tab,
    q: search.q,
    category: search.category,
    action: search.action,
    targetType: search.targetType,
    actorUserId: search.actorUserId,
    from: search.from,
    to: search.to,
    offset: search.offset ?? 0,
  }),
  loader: ({ context, deps }) => {
    const role = context.session?.user.role;
    const canReadTeam = roleHasPermission(role, { team: ["read"] });
    const canReadAudit = roleHasPermission(role, { audit: ["read"] });
    const activeTab =
      deps.tab === "audit" && canReadAudit
        ? "audit"
        : deps.tab === "team" && canReadTeam
          ? "team"
          : canReadTeam
            ? "team"
            : "audit";

    const isDateRangeValid = !deps.from || !deps.to || deps.from <= deps.to;

    const tasks: Array<Promise<unknown>> = [];
    if (activeTab === "team" && canReadTeam) {
      const q = adminStaffQuery();
      if (typeof window === "undefined") {
        tasks.push(context.queryClient.ensureQueryData(q));
      } else {
        void context.queryClient.prefetchQuery(q);
      }
    }
    if (activeTab === "audit" && canReadAudit && isDateRangeValid) {
      const q = adminAuditLogsQuery({
        search: deps.q,
        category: deps.category,
        action: deps.action,
        targetType: deps.targetType,
        actorUserId: deps.actorUserId,
        from: deps.from,
        to: deps.to,
        limit: 25,
        offset: deps.offset,
      });
      if (typeof window === "undefined") {
        tasks.push(context.queryClient.ensureQueryData(q));
      } else {
        void context.queryClient.prefetchQuery(q);
      }
    }

    if (tasks.length > 0) {
      return Promise.allSettled(tasks);
    }
  },
  component: AdminSystemRoute,
});

function AdminSystemRoute() {
  const { user } = Route.useRouteContext().session;
  const search = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <AdminSystemView
      currentUserId={user.id}
      currentUserRole={user.role}
      search={search}
      onSearchChange={(patch) => {
        void navigate({
          search: (prev) => {
            const next: AdminSystemSearch = { ...prev, ...patch };
            if (!next.q) delete next.q;
            if (!next.category) delete next.category;
            if (!next.action) delete next.action;
            if (!next.targetType) delete next.targetType;
            if (!next.actorUserId) delete next.actorUserId;
            if (!next.from) delete next.from;
            if (!next.to) delete next.to;
            if (!next.offset || next.offset <= 0) delete next.offset;
            return next;
          },
          replace: true,
          resetScroll: false,
        });
      }}
    />
  );
}
