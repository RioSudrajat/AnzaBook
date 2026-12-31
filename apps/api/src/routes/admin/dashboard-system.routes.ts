import { roleHasPermission } from "@starter/shared/permissions";
import {
  adminAuditLogExportQuerySchema,
  adminAuditLogQuerySchema,
  adminDashboardQuerySchema,
  adminRetentionQuerySchema,
  adminStaffSearchQuerySchema,
  adminUpdateStaffRolesSchema,
} from "@starter/shared/validators/admin";
import { Router } from "express";
import { getAuth, requirePermission } from "../../middleware/auth";
import { jsonBody } from "../../middleware/body";
import {
  exportAdminAuditLogsCsv,
  listAdminAuditLogs,
} from "../../services/admin-audit.service";
import { getAdminOverview } from "../../services/admin-cms.service";
import { getAdminRetention } from "../../services/admin-retention.service";
import {
  getAdminDashboard,
  listAdminStaffMembers,
  searchUsersForStaffAssignment,
  updateStaffRoles,
} from "../../services/admin-system.service";
import {
  createAdminRateLimiters,
  getAdminActor,
  parseUserIdParam,
} from "./shared";

export const adminDashboardSystemRouter = Router();

const {
  read: limitSystemRead,
  mutation: limitSystemMutation,
  exportCsv: limitSystemExport,
} = createAdminRateLimiters("sistem & dashboard");

adminDashboardSystemRouter.get(
  "/dashboard",
  requirePermission({ dashboard: ["read"] }),
  limitSystemRead,
  async (req, res) => {
    const userRole = getAuth(req).user.role;
    const { period } = adminDashboardQuerySchema.parse(req.query);
    const dashboard = await getAdminDashboard(period, {
      includeFinance: roleHasPermission(userRole, {
        finance: ["read-summary"],
      }),
      includeAudit: roleHasPermission(userRole, { audit: ["read"] }),
      callerRole: userRole,
    });
    res.json({ data: dashboard });
  },
);

adminDashboardSystemRouter.get(
  "/retention",
  requirePermission({ dashboard: ["read"] }),
  limitSystemRead,
  async (req, res) => {
    const query = adminRetentionQuerySchema.parse(req.query);
    const retention = await getAdminRetention(query);
    res.json({ data: retention });
  },
);

adminDashboardSystemRouter.get(
  "/overview",
  requirePermission({ dashboard: ["read"] }),
  limitSystemRead,
  async (req, res) => {
    const userRole = getAuth(req).user.role;
    const overview = await getAdminOverview({
      includeFinance: roleHasPermission(userRole, {
        finance: ["read-summary"],
      }),
    });
    res.json({ data: overview });
  },
);

adminDashboardSystemRouter.get(
  "/team",
  requirePermission({ team: ["read"] }),
  limitSystemRead,
  async (_req, res) => {
    const staff = await listAdminStaffMembers();
    res.json({ data: staff });
  },
);

adminDashboardSystemRouter.get(
  "/team/candidates",
  requirePermission({ team: ["manage"] }),
  limitSystemRead,
  async (req, res) => {
    const { q, limit } = adminStaffSearchQuerySchema.parse(req.query);
    const candidates = await searchUsersForStaffAssignment(q, limit);
    res.json({ data: candidates });
  },
);

adminDashboardSystemRouter.patch(
  "/team/:userId/roles",
  requirePermission({ team: ["manage"] }),
  limitSystemMutation,
  jsonBody,
  async (req, res) => {
    const actor = getAdminActor(req);
    const targetUserId = parseUserIdParam(req.params.userId);
    const input = adminUpdateStaffRolesSchema.parse(req.body);
    const updated = await updateStaffRoles(
      {
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
      },
      targetUserId,
      input,
      {
        reqId: actor.reqId,
        ipAddress: actor.ipAddress,
      },
    );
    res.json({ data: updated });
  },
);

adminDashboardSystemRouter.get(
  "/audit-logs",
  requirePermission({ audit: ["read"] }),
  limitSystemRead,
  async (req, res) => {
    const userRole = getAuth(req).user.role;
    const query = adminAuditLogQuerySchema.parse(req.query);
    const result = await listAdminAuditLogs(query, { callerRole: userRole });
    res.json(result);
  },
);

adminDashboardSystemRouter.get(
  "/audit-logs/export.csv",
  requirePermission({ audit: ["read"] }),
  limitSystemExport,
  async (req, res) => {
    const actor = getAdminActor(req);
    const query = adminAuditLogExportQuerySchema.parse(req.query);
    const result = await exportAdminAuditLogsCsv(query, actor);
    const todayWib = new Date(Date.now() + 7 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="anzabook-audit-logs-${todayWib}.csv"`,
    );
    res.setHeader("X-Export-Truncated", result.truncated ? "true" : "false");
    res.setHeader("X-Total-Count", String(result.total));
    res.send(result.csv);
  },
);
