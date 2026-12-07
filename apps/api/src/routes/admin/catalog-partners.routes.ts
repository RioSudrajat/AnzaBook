import { roleHasPermission } from "@starter/shared/permissions";
import {
  adminAddCommunityMemberSchema,
  adminAddPublisherMemberSchema,
  adminCatalogQuerySchema,
  adminListQuerySchema,
  adminPartnersQuerySchema,
  adminReviewAuthorApplicationSchema,
  adminUpdateBookSchema,
  adminVerifyCalendarSchema,
  adminVerifyPublisherSchema,
} from "@starter/shared/validators/admin";
import { Router } from "express";
import { HttpError } from "../../lib/http-error";
import { requirePermission } from "../../middleware/auth";
import { jsonBody } from "../../middleware/body";
import {
  getAdminCatalogSummary,
  listAdminCatalogBooks,
  updateAdminCatalogBook,
} from "../../services/admin-catalog.service";
import {
  listAdminAuthorApplications,
  listAdminCalendars,
  listAdminPublishers,
  reviewAdminAuthorApplication,
  verifyAdminCalendar,
  verifyAdminPublisher,
} from "../../services/admin-cms.service";
import {
  addCommunityMemberAdmin,
  addPublisherMemberAdmin,
  listAdminPartnerCommunities,
  listAdminPartnerPublishers,
  listCommunityMembersAdmin,
  listPublisherMembersAdmin,
  removeCommunityMemberAdmin,
  removePublisherMemberAdmin,
} from "../../services/admin-partners.service";
import { getAdminActor, parseUuidParam } from "./shared";

export const adminCatalogPartnersRouter = Router();

adminCatalogPartnersRouter.get(
  "/catalog/summary",
  requirePermission({ catalog: ["read"] }),
  async (_req, res) => {
    const summary = await getAdminCatalogSummary();
    res.json({ data: summary });
  },
);

adminCatalogPartnersRouter.get(
  "/catalog/books",
  requirePermission({ catalog: ["read"] }),
  async (req, res) => {
    const query = adminCatalogQuerySchema.parse(req.query);
    const result = await listAdminCatalogBooks(query);
    res.json(result);
  },
);

adminCatalogPartnersRouter.patch(
  "/catalog/books/:bookId",
  jsonBody,
  async (req, res) => {
    const actor = getAdminActor(req);
    const canManage = roleHasPermission(actor.role, { catalog: ["manage"] });
    const canTakedown = roleHasPermission(actor.role, {
      catalog: ["takedown"],
    });
    if (!canManage && !canTakedown) {
      throw new HttpError(
        403,
        "FORBIDDEN",
        "Your account cannot perform this action.",
      );
    }
    const bookId = parseUuidParam(req.params.bookId);
    const input = adminUpdateBookSchema.parse(req.body);
    if (!canManage) {
      const nonTakedownField =
        input.isWeeklyBulletin !== undefined ||
        input.digitalPolicy !== undefined ||
        input.digitalPriceIdr !== undefined ||
        input.authorRoyaltyShareBps !== undefined ||
        input.securityLevel !== undefined ||
        input.bulletinExcerpt !== undefined;
      if (nonTakedownField) {
        throw new HttpError(
          403,
          "FORBIDDEN",
          "Peran Anda hanya diizinkan melakukan takedown/arsip buku.",
        );
      }
    }
    const updated = await updateAdminCatalogBook(actor, bookId, input);
    res.json({ data: updated });
  },
);

adminCatalogPartnersRouter.get(
  "/partners/publishers",
  requirePermission({ partners: ["read"] }),
  async (req, res) => {
    const query = adminPartnersQuerySchema.parse(req.query);
    const result = await listAdminPartnerPublishers(query);
    res.json(result);
  },
);

adminCatalogPartnersRouter.get(
  "/partners/publishers/:publisherId/members",
  requirePermission({ partners: ["read"] }),
  async (req, res) => {
    const publisherId = parseUuidParam(req.params.publisherId);
    const members = await listPublisherMembersAdmin(publisherId);
    res.json({ data: members });
  },
);

adminCatalogPartnersRouter.post(
  "/partners/publishers/:publisherId/members",
  requirePermission({ partners: ["verify-publisher-author"] }),
  jsonBody,
  async (req, res) => {
    const publisherId = parseUuidParam(req.params.publisherId);
    const input = adminAddPublisherMemberSchema.parse(req.body);
    const member = await addPublisherMemberAdmin(
      getAdminActor(req),
      publisherId,
      input,
    );
    res.status(201).json({ data: member });
  },
);

adminCatalogPartnersRouter.delete(
  "/partners/publishers/:publisherId/members/:memberId",
  requirePermission({ partners: ["verify-publisher-author"] }),
  async (req, res) => {
    const publisherId = parseUuidParam(req.params.publisherId);
    const memberId = parseUuidParam(req.params.memberId);
    const result = await removePublisherMemberAdmin(
      getAdminActor(req),
      publisherId,
      memberId,
    );
    res.json({ data: result });
  },
);

adminCatalogPartnersRouter.get(
  "/partners/communities",
  requirePermission({ partners: ["read"] }),
  async (req, res) => {
    const query = adminPartnersQuerySchema.parse(req.query);
    const result = await listAdminPartnerCommunities(query);
    res.json(result);
  },
);

adminCatalogPartnersRouter.get(
  "/partners/communities/:calendarId/members",
  requirePermission({ partners: ["read"] }),
  async (req, res) => {
    const calendarId = parseUuidParam(req.params.calendarId);
    const members = await listCommunityMembersAdmin(calendarId);
    res.json({ data: members });
  },
);

adminCatalogPartnersRouter.post(
  "/partners/communities/:calendarId/members",
  requirePermission({ partners: ["verify-community"] }),
  jsonBody,
  async (req, res) => {
    const calendarId = parseUuidParam(req.params.calendarId);
    const input = adminAddCommunityMemberSchema.parse(req.body);
    const member = await addCommunityMemberAdmin(
      getAdminActor(req),
      calendarId,
      input,
    );
    res.status(201).json({ data: member });
  },
);

adminCatalogPartnersRouter.delete(
  "/partners/communities/:calendarId/members/:memberId",
  requirePermission({ partners: ["verify-community"] }),
  async (req, res) => {
    const calendarId = parseUuidParam(req.params.calendarId);
    const memberId = parseUuidParam(req.params.memberId);
    const result = await removeCommunityMemberAdmin(
      getAdminActor(req),
      calendarId,
      memberId,
    );
    res.json({ data: result });
  },
);

adminCatalogPartnersRouter.get(
  "/calendars",
  requirePermission({ partners: ["read"] }),
  async (req, res) => {
    const query = adminListQuerySchema.parse(req.query);
    const calendars = await listAdminCalendars(query);
    res.json({ data: calendars });
  },
);

adminCatalogPartnersRouter.patch(
  "/calendars/:id/verify",
  requirePermission({ partners: ["verify-community"] }),
  jsonBody,
  async (req, res) => {
    const id = parseUuidParam(req.params.id);
    const input = adminVerifyCalendarSchema.parse(req.body);
    const calendar = await verifyAdminCalendar(id, input, getAdminActor(req));
    res.json({ data: calendar });
  },
);

adminCatalogPartnersRouter.get(
  "/author-applications",
  requirePermission({ partners: ["read"] }),
  async (req, res) => {
    const query = adminListQuerySchema.parse(req.query);
    const applications = await listAdminAuthorApplications(query);
    res.json({ data: applications });
  },
);

adminCatalogPartnersRouter.patch(
  "/author-applications/:id/review",
  requirePermission({ partners: ["verify-publisher-author"] }),
  jsonBody,
  async (req, res) => {
    const id = parseUuidParam(req.params.id);
    const input = adminReviewAuthorApplicationSchema.parse(req.body);
    const actor = getAdminActor(req);
    const application = await reviewAdminAuthorApplication(
      id,
      actor.id,
      input,
      actor,
    );
    res.json({ data: application });
  },
);

adminCatalogPartnersRouter.get(
  "/publishers",
  requirePermission({ partners: ["read"] }),
  async (req, res) => {
    const query = adminListQuerySchema.parse(req.query);
    const publishersList = await listAdminPublishers(query);
    res.json({ data: publishersList });
  },
);

adminCatalogPartnersRouter.patch(
  "/publishers/:id/verify",
  requirePermission({ partners: ["verify-publisher-author"] }),
  jsonBody,
  async (req, res) => {
    const id = parseUuidParam(req.params.id);
    const input = adminVerifyPublisherSchema.parse(req.body);
    const publisher = await verifyAdminPublisher(id, input, getAdminActor(req));
    res.json({ data: publisher });
  },
);
