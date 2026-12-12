import { roleHasPermission } from "@starter/shared/permissions";
import {
  adminAuditLogQuerySchema,
  adminDashboardQuerySchema,
  adminStaffSearchQuerySchema,
  adminUpdateStaffRolesSchema,
} from "@starter/shared/validators/admin";
import { Router } from "express";
import { getAuth, requirePermission } from "../../middleware/auth";
import { jsonBody } from "../../middleware/body";
import { listAdminAuditLogs } from "../../services/admin-audit.service";
import { getAdminOverview } from "../../services/admin-cms.service";
import {
  getAdminDashboard,
  listAdminStaffMembers,
  searchUsersForStaffAssignment,
  updateStaffRoles,
} from "../../services/admin-system.service";
import { getAdminActor } from "./shared";

export const adminDashboardSystemRouter = Router();

adminDashboardSystemRouter.get(
  "/dashboard",
  requirePermission({ dashboard: ["read"] }),
  async (req, res) => {
    const userRole = getAuth(req).user.role;
    const { period } = adminDashboardQuerySchema.parse(req.query);
    const dashboard = await getAdminDashboard(period, {
      includeFinance: roleHasPermission(userRole, {
        finance: ["read-summary"],
      }),
      includeAudit: roleHasPermission(userRole, { audit: ["read"] }),
    });
    res.json({ data: dashboard });
  },
);

adminDashboardSystemRouter.get(
  "/overview",
  requirePermission({ dashboard: ["read"] }),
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
  async (_req, res) => {
    const staff = await listAdminStaffMembers();
    res.json({ data: staff });
  },
);

adminDashboardSystemRouter.get(
  "/team/candidates",
  requirePermission({ team: ["manage"] }),
  async (req, res) => {
    const { q, limit } = adminStaffSearchQuerySchema.parse(req.query);
    const candidates = await searchUsersForStaffAssignment(q, limit);
    res.json({ data: candidates });
  },
);

adminDashboardSystemRouter.patch(
  "/team/:userId/roles",
  requirePermission({ team: ["manage"] }),
  jsonBody,
  async (req, res) => {
    const actor = getAdminActor(req);
    const input = adminUpdateStaffRolesSchema.parse(req.body);
    const updated = await updateStaffRoles(
      { id: actor.id, role: actor.role },
      String(req.params.userId),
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
  async (req, res) => {
    const query = adminAuditLogQuerySchema.parse(req.query);
    const result = await listAdminAuditLogs(query);
    res.json(result);
  },
);
