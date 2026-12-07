import {
  adminUserActionReasonSchema,
  adminUserBanSchema,
  adminUserNakamaMutationSchema,
  adminUsersListQuerySchema,
} from "@starter/shared/validators/admin";
import { Router } from "express";
import { getAuth, requirePermission } from "../../middleware/auth";
import { jsonBody } from "../../middleware/body";
import {
  banUserAccount,
  getAdminUserDossier,
  listAdminUsers,
  mutateUserNakama,
  revokeUserSession,
  unbanUserAccount,
  verifyUserEmailManually,
} from "../../services/admin-users.service";
import { getAdminActor } from "./shared";

export const adminUsersRouter = Router();

adminUsersRouter.get(
  "/users",
  requirePermission({ users: ["read"] }),
  async (req, res) => {
    const query = adminUsersListQuerySchema.parse(req.query);
    const result = await listAdminUsers(query);
    res.json(result);
  },
);

adminUsersRouter.get(
  "/users/:userId",
  requirePermission({ users: ["read"] }),
  async (req, res) => {
    const userRole = getAuth(req).user.role;
    const dossier = await getAdminUserDossier(
      String(req.params.userId),
      userRole,
    );
    res.json({ data: dossier });
  },
);

adminUsersRouter.patch(
  "/users/:userId/verify-email",
  requirePermission({ users: ["verify-email"] }),
  jsonBody,
  async (req, res) => {
    const input = adminUserActionReasonSchema.parse(req.body);
    const result = await verifyUserEmailManually(
      getAdminActor(req),
      String(req.params.userId),
      input,
    );
    res.json({ data: result });
  },
);

adminUsersRouter.post(
  "/users/:userId/nakama",
  requirePermission({ users: ["grant-membership"] }),
  jsonBody,
  async (req, res) => {
    const input = adminUserNakamaMutationSchema.parse(req.body);
    const result = await mutateUserNakama(
      getAdminActor(req),
      String(req.params.userId),
      input,
    );
    res.json({ data: result });
  },
);

adminUsersRouter.post(
  "/users/:userId/ban",
  requirePermission({ users: ["ban"] }),
  jsonBody,
  async (req, res) => {
    const input = adminUserBanSchema.parse(req.body);
    const result = await banUserAccount(
      getAdminActor(req),
      String(req.params.userId),
      input,
    );
    res.json({ data: result });
  },
);

adminUsersRouter.post(
  "/users/:userId/unban",
  requirePermission({ users: ["ban"] }),
  jsonBody,
  async (req, res) => {
    const input = adminUserActionReasonSchema.parse(req.body);
    const result = await unbanUserAccount(
      getAdminActor(req),
      String(req.params.userId),
      input,
    );
    res.json({ data: result });
  },
);

adminUsersRouter.delete(
  "/users/:userId/sessions",
  requirePermission({ users: ["revoke-session"] }),
  async (req, res) => {
    const result = await revokeUserSession(
      getAdminActor(req),
      String(req.params.userId),
    );
    res.json({ data: result });
  },
);

adminUsersRouter.delete(
  "/users/:userId/sessions/:sessionId",
  requirePermission({ users: ["revoke-session"] }),
  async (req, res) => {
    const result = await revokeUserSession(
      getAdminActor(req),
      String(req.params.userId),
      String(req.params.sessionId),
    );
    res.json({ data: result });
  },
);
