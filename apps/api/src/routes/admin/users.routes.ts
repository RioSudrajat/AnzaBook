import {
  adminSessionIdParamSchema,
  adminUserActionReasonSchema,
  adminUserBanSchema,
  adminUserChangeEmailSchema,
  adminUserIdParamSchema,
  adminUserNakamaMutationSchema,
  adminUsersListQuerySchema,
  adminUsersSummaryQuerySchema,
} from "@starter/shared/validators/admin";
import { Router, type RequestHandler } from "express";
import { getAuth, requirePermission } from "../../middleware/auth";
import { jsonBody } from "../../middleware/body";
import { createUserWindowLimiter } from "../../middleware/user-rate-limit";
import {
  banUserAccount,
  changeUserEmailManually,
  getAdminUserDossier,
  getAdminUsersSummary,
  listAdminUsers,
  mutateUserNakama,
  revokeUserSession,
  sendUserPasswordReset,
  unbanUserAccount,
  verifyUserEmailManually,
} from "../../services/admin-users.service";
import { getAdminActor } from "./shared";

export const adminUsersRouter = Router();

const checkReadLimit = createUserWindowLimiter({
  limit: 120,
  windowMs: 60_000,
  code: "ADMIN_USERS_READ_RATE_LIMIT",
  message:
    "Terlalu banyak permintaan pembacaan direktori pengguna. Tunggu 1 menit lalu coba lagi.",
});

const checkMutationLimit = createUserWindowLimiter({
  limit: 20,
  windowMs: 60_000,
  code: "ADMIN_USERS_MUTATION_RATE_LIMIT",
  message:
    "Terlalu banyak tindakan mutasi pengguna dalam 1 menit. Tunggu sebentar lalu coba lagi.",
});

function staffRateLimit(limiter: (key: string) => void): RequestHandler {
  return (req, _res, next) => {
    const isTest = process.env.NODE_ENV === "test";
    const forceTestCheck = req.headers["x-test-rate-limit"] === "true";
    if (isTest && !forceTestCheck) {
      next();
      return;
    }
    limiter(getAuth(req).user.id);
    next();
  };
}

const limitUsersRead = staffRateLimit(checkReadLimit);
const limitUsersMutation = staffRateLimit(checkMutationLimit);

adminUsersRouter.get(
  "/users/summary",
  requirePermission({ users: ["read"] }),
  limitUsersRead,
  async (req, res) => {
    const query = adminUsersSummaryQuerySchema.parse(req.query);
    const data = await getAdminUsersSummary(query);
    res.json({ data });
  },
);

adminUsersRouter.get(
  "/users",
  requirePermission({ users: ["read"] }),
  limitUsersRead,
  async (req, res) => {
    const query = adminUsersListQuerySchema.parse(req.query);
    const result = await listAdminUsers(query);
    res.json(result);
  },
);

adminUsersRouter.get(
  "/users/:userId",
  requirePermission({ users: ["read"] }),
  limitUsersRead,
  async (req, res) => {
    const userId = adminUserIdParamSchema.parse(req.params.userId);
    const userRole = getAuth(req).user.role;
    const dossier = await getAdminUserDossier(userId, userRole);
    res.json({ data: dossier });
  },
);

adminUsersRouter.patch(
  "/users/:userId/verify-email",
  requirePermission({ users: ["verify-email"] }),
  limitUsersMutation,
  jsonBody,
  async (req, res) => {
    const userId = adminUserIdParamSchema.parse(req.params.userId);
    const input = adminUserActionReasonSchema.parse(req.body);
    const result = await verifyUserEmailManually(
      getAdminActor(req),
      userId,
      input,
    );
    res.json({ data: result });
  },
);

adminUsersRouter.patch(
  "/users/:userId/email",
  requirePermission({ users: ["change-email"] }),
  limitUsersMutation,
  jsonBody,
  async (req, res) => {
    const userId = adminUserIdParamSchema.parse(req.params.userId);
    const input = adminUserChangeEmailSchema.parse(req.body);
    const result = await changeUserEmailManually(
      getAdminActor(req),
      userId,
      input,
    );
    res.json({ data: result });
  },
);

adminUsersRouter.post(
  "/users/:userId/send-password-reset",
  requirePermission({ users: ["send-password-reset"] }),
  limitUsersMutation,
  jsonBody,
  async (req, res) => {
    const userId = adminUserIdParamSchema.parse(req.params.userId);
    const input = adminUserActionReasonSchema.parse(req.body);
    const forceTestCheck = req.headers["x-test-rate-limit"] === "true";
    const result = await sendUserPasswordReset(
      getAdminActor(req),
      userId,
      input,
      {
        enforceRateLimit: process.env.NODE_ENV !== "test" || forceTestCheck,
      },
    );
    res.json({ data: result });
  },
);

adminUsersRouter.post(
  "/users/:userId/nakama",
  requirePermission({ users: ["grant-membership"] }),
  limitUsersMutation,
  jsonBody,
  async (req, res) => {
    const userId = adminUserIdParamSchema.parse(req.params.userId);
    const input = adminUserNakamaMutationSchema.parse(req.body);
    const result = await mutateUserNakama(getAdminActor(req), userId, input);
    res.json({ data: result });
  },
);

adminUsersRouter.post(
  "/users/:userId/ban",
  requirePermission({ users: ["ban"] }),
  limitUsersMutation,
  jsonBody,
  async (req, res) => {
    const userId = adminUserIdParamSchema.parse(req.params.userId);
    const input = adminUserBanSchema.parse(req.body);
    const result = await banUserAccount(getAdminActor(req), userId, input);
    res.json({ data: result });
  },
);

adminUsersRouter.post(
  "/users/:userId/unban",
  requirePermission({ users: ["ban"] }),
  limitUsersMutation,
  jsonBody,
  async (req, res) => {
    const userId = adminUserIdParamSchema.parse(req.params.userId);
    const input = adminUserActionReasonSchema.parse(req.body);
    const result = await unbanUserAccount(getAdminActor(req), userId, input);
    res.json({ data: result });
  },
);

adminUsersRouter.delete(
  "/users/:userId/sessions",
  requirePermission({ users: ["revoke-session"] }),
  limitUsersMutation,
  jsonBody,
  async (req, res) => {
    const userId = adminUserIdParamSchema.parse(req.params.userId);
    const input = adminUserActionReasonSchema.parse(req.body);
    const result = await revokeUserSession(getAdminActor(req), userId, input);
    res.json({ data: result });
  },
);

adminUsersRouter.delete(
  "/users/:userId/sessions/:sessionId",
  requirePermission({ users: ["revoke-session"] }),
  limitUsersMutation,
  jsonBody,
  async (req, res) => {
    const userId = adminUserIdParamSchema.parse(req.params.userId);
    const sessionId = adminSessionIdParamSchema.parse(req.params.sessionId);
    const input = adminUserActionReasonSchema.parse(req.body);
    const result = await revokeUserSession(
      getAdminActor(req),
      userId,
      input,
      sessionId,
    );
    res.json({ data: result });
  },
);
