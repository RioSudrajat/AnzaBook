import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { requireTrustedOrigin } from "../../middleware/origin";
import { adminCatalogPartnersRouter } from "./catalog-partners.routes";
import { adminDashboardSystemRouter } from "./dashboard-system.routes";
import { adminFinanceRouter } from "./finance.routes";
import { adminOperationsRouter } from "./operations.routes";
import { requireStaffAccess } from "./shared";
import { adminUsersRouter } from "./users.routes";

export const adminRouter = Router();

adminRouter.use(requireAuth, requireTrustedOrigin, requireStaffAccess);
adminRouter.use(adminDashboardSystemRouter);
adminRouter.use(adminUsersRouter);
adminRouter.use(adminCatalogPartnersRouter);
adminRouter.use(adminFinanceRouter);
adminRouter.use(adminOperationsRouter);
