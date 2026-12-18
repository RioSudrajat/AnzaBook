import { roleHasPermission } from "@starter/shared/permissions";
import {
  adminAddCommunityMemberSchema,
  adminAddPublisherMemberSchema,
  adminAuthorBookLinkSchema,
  adminCatalogQuerySchema,
  adminListQuerySchema,
  adminPartnerAuthorsQuerySchema,
  adminPartnerCommunitiesQuerySchema,
  adminPartnerPublishersQuerySchema,
  adminRemovePartnerMemberSchema,
  adminReviewAuthorApplicationSchema,
  adminUpdateBookSchema,
  adminUpdateCommunityMemberRoleSchema,
  adminUpdatePublisherLegalitySchema,
  adminUpdatePublisherMemberRoleSchema,
  adminVerifyCalendarSchema,
  adminVerifyPublisherSchema,
} from "@starter/shared/validators/admin";
import { Router, type RequestHandler } from "express";
import { HttpError } from "../../lib/http-error";
import { getAuth, requirePermission } from "../../middleware/auth";
import { jsonBody } from "../../middleware/body";
import { createUserWindowLimiter } from "../../middleware/user-rate-limit";
import {
  getAdminCatalogBookDetail,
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
  getAdminPartnerAuthorDossier,
  getAdminPartnerCommunityDossier,
  getAdminPartnerPublisherDossier,
  getAdminPartnersSummary,
  listAdminPartnerAuthors,
  listAdminPartnerCommunities,
  listAdminPartnerPublishers,
  listCommunityMembersAdmin,
  listPublisherMembersAdmin,
  removeCommunityMemberAdmin,
  removePublisherMemberAdmin,
  updateAdminAuthorBookLink,
  updateAdminPublisherLegality,
  updateCommunityMemberRoleAdmin,
  updatePublisherMemberRoleAdmin,
} from "../../services/admin-partners.service";
import { getAdminActor, parseUuidParam } from "./shared";

export const adminCatalogPartnersRouter = Router();

const checkCatalogPartnerReadLimit = createUserWindowLimiter({
  limit: 120,
  windowMs: 60_000,
  code: "ADMIN_CATALOG_PARTNERS_READ_RATE_LIMIT",
  message:
    "Terlalu banyak permintaan pembacaan katalog atau mitra. Tunggu 1 menit lalu coba lagi.",
});

const checkCatalogPartnerMutationLimit = createUserWindowLimiter({
  limit: 30,
  windowMs: 60_000,
  code: "ADMIN_CATALOG_PARTNERS_MUTATION_RATE_LIMIT",
  message:
    "Terlalu banyak tindakan perubahan katalog atau mitra dalam 1 menit. Tunggu sebentar lalu coba lagi.",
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

const limitRead = staffRateLimit(checkCatalogPartnerReadLimit);
const limitMutation = staffRateLimit(checkCatalogPartnerMutationLimit);

const optionalJsonBody: RequestHandler = (req, res, next) => {
  if (req.is("application/json")) {
    jsonBody(req, res, next);
    return;
  }
  next();
};

// Strict allowlist for trust_safety takedown-only permission on catalog books.
function assertTrustSafetyTakedownOnly(
  input: ReturnType<typeof adminUpdateBookSchema.parse>,
): void {
  const keys = Object.keys(input).filter(
    (k) => input[k as keyof typeof input] !== undefined,
  );
  const onlyTakedownKeys = keys.every(
    (k) => k === "isArchived" || k === "reason",
  );
  if (!onlyTakedownKeys || input.isArchived !== true) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Peran Anda hanya diizinkan melakukan takedown (arsip) buku dengan alasan audit.",
    );
  }
}

// ---------------- Digital Catalog & Weekly Bulletin ---------------- //

adminCatalogPartnersRouter.get(
  "/catalog/summary",
  requirePermission({ catalog: ["read"] }),
  limitRead,
  async (_req, res) => {
    const summary = await getAdminCatalogSummary();
    res.json({ data: summary });
  },
);

adminCatalogPartnersRouter.get(
  "/catalog/books",
  requirePermission({ catalog: ["read"] }),
  limitRead,
  async (req, res) => {
    const query = adminCatalogQuerySchema.parse(req.query);
    const result = await listAdminCatalogBooks(query);
    res.json(result);
  },
);

adminCatalogPartnersRouter.get(
  "/catalog/books/:bookId",
  requirePermission({ catalog: ["read"] }),
  limitRead,
  async (req, res) => {
    const bookId = parseUuidParam(req.params.bookId);
    const detail = await getAdminCatalogBookDetail(bookId);
    res.json({ data: detail });
  },
);

adminCatalogPartnersRouter.patch(
  "/catalog/books/:bookId",
  limitMutation,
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
      assertTrustSafetyTakedownOnly(input);
    } else if (input.isArchived === true && !canTakedown) {
      throw new HttpError(
        403,
        "FORBIDDEN",
        "Hanya Super Admin atau Trust & Safety yang dapat melakukan takedown buku.",
      );
    }
    const updated = await updateAdminCatalogBook(actor, bookId, input);
    res.json({ data: updated });
  },
);

// ---------------- Partner Ecosystem Summary ---------------- //

adminCatalogPartnersRouter.get(
  "/partners/summary",
  requirePermission({ partners: ["read"] }),
  limitRead,
  async (_req, res) => {
    const summary = await getAdminPartnersSummary();
    res.json({ data: summary });
  },
);

// ---------------- Pillar 1: Publishers ---------------- //

adminCatalogPartnersRouter.get(
  "/partners/publishers",
  requirePermission({ partners: ["read"] }),
  limitRead,
  async (req, res) => {
    const query = adminPartnerPublishersQuerySchema.parse(req.query);
    const result = await listAdminPartnerPublishers(query);
    res.json(result);
  },
);

adminCatalogPartnersRouter.get(
  "/partners/publishers/:publisherId",
  requirePermission({ partners: ["read"] }),
  limitRead,
  async (req, res) => {
    const publisherId = parseUuidParam(req.params.publisherId);
    const dossier = await getAdminPartnerPublisherDossier(publisherId);
    res.json({ data: dossier });
  },
);

adminCatalogPartnersRouter.patch(
  "/partners/publishers/:publisherId",
  requirePermission({ partners: ["verify-publisher-author"] }),
  limitMutation,
  jsonBody,
  async (req, res) => {
    const publisherId = parseUuidParam(req.params.publisherId);
    const input = adminUpdatePublisherLegalitySchema.parse(req.body);
    const dossier = await updateAdminPublisherLegality(
      getAdminActor(req),
      publisherId,
      input,
    );
    res.json({ data: dossier });
  },
);

adminCatalogPartnersRouter.get(
  "/partners/publishers/:publisherId/members",
  requirePermission({ partners: ["read"] }),
  limitRead,
  async (req, res) => {
    const publisherId = parseUuidParam(req.params.publisherId);
    const members = await listPublisherMembersAdmin(publisherId);
    res.json({ data: members });
  },
);

adminCatalogPartnersRouter.post(
  "/partners/publishers/:publisherId/members",
  requirePermission({ partners: ["verify-publisher-author"] }),
  limitMutation,
  jsonBody,
  async (req, res) => {
    const publisherId = parseUuidParam(req.params.publisherId);
    const input = adminAddPublisherMemberSchema.parse(req.body);
    const { member, created } = await addPublisherMemberAdmin(
      getAdminActor(req),
      publisherId,
      input,
    );
    res.status(created ? 201 : 200).json({ data: member });
  },
);

adminCatalogPartnersRouter.patch(
  "/partners/publishers/:publisherId/members/:memberId",
  requirePermission({ partners: ["verify-publisher-author"] }),
  limitMutation,
  jsonBody,
  async (req, res) => {
    const publisherId = parseUuidParam(req.params.publisherId);
    const memberId = parseUuidParam(req.params.memberId);
    const input = adminUpdatePublisherMemberRoleSchema.parse(req.body);
    const member = await updatePublisherMemberRoleAdmin(
      getAdminActor(req),
      publisherId,
      memberId,
      input,
    );
    res.json({ data: member });
  },
);

adminCatalogPartnersRouter.delete(
  "/partners/publishers/:publisherId/members/:memberId",
  requirePermission({ partners: ["verify-publisher-author"] }),
  limitMutation,
  optionalJsonBody,
  async (req, res) => {
    const publisherId = parseUuidParam(req.params.publisherId);
    const memberId = parseUuidParam(req.params.memberId);
    const rawReason =
      (req.body && typeof req.body === "object" && "reason" in req.body
        ? (req.body as { reason?: unknown }).reason
        : undefined) ?? req.query.reason;
    const parsed = adminRemovePartnerMemberSchema.parse(
      rawReason !== undefined ? { reason: rawReason } : {},
    );
    const result = await removePublisherMemberAdmin(
      getAdminActor(req),
      publisherId,
      memberId,
      parsed.reason,
    );
    res.json({ data: result });
  },
);

// ---------------- Pillar 2: Official Authors ---------------- //

adminCatalogPartnersRouter.get(
  "/partners/authors",
  requirePermission({ partners: ["read"] }),
  limitRead,
  async (req, res) => {
    const query = adminPartnerAuthorsQuerySchema.parse(req.query);
    const result = await listAdminPartnerAuthors(query);
    res.json(result);
  },
);

function parsePartnerAuthorIdParam(raw: unknown): string {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(value)) {
    throw new HttpError(400, "INVALID_ID", "ID penulis tidak valid.");
  }
  return value;
}

adminCatalogPartnersRouter.get(
  "/partners/authors/:applicationId",
  requirePermission({ partners: ["read"] }),
  limitRead,
  async (req, res) => {
    const applicationId = parsePartnerAuthorIdParam(req.params.applicationId);
    const dossier = await getAdminPartnerAuthorDossier(applicationId);
    res.json({ data: dossier });
  },
);

adminCatalogPartnersRouter.post(
  "/partners/authors/:applicationId/books",
  requirePermission({ partners: ["verify-publisher-author"] }),
  limitMutation,
  jsonBody,
  async (req, res) => {
    const applicationId = parsePartnerAuthorIdParam(req.params.applicationId);
    const input = adminAuthorBookLinkSchema.parse(req.body);
    const dossier = await updateAdminAuthorBookLink(
      getAdminActor(req),
      applicationId,
      input,
    );
    res.json({ data: dossier });
  },
);

// ---------------- Pillar 3: Literacy Communities ---------------- //

adminCatalogPartnersRouter.get(
  "/partners/communities",
  requirePermission({ partners: ["read"] }),
  limitRead,
  async (req, res) => {
    const query = adminPartnerCommunitiesQuerySchema.parse(req.query);
    const result = await listAdminPartnerCommunities(query);
    res.json(result);
  },
);

adminCatalogPartnersRouter.get(
  "/partners/communities/:calendarId",
  requirePermission({ partners: ["read"] }),
  limitRead,
  async (req, res) => {
    const calendarId = parseUuidParam(req.params.calendarId);
    const dossier = await getAdminPartnerCommunityDossier(calendarId);
    res.json({ data: dossier });
  },
);

adminCatalogPartnersRouter.get(
  "/partners/communities/:calendarId/members",
  requirePermission({ partners: ["read"] }),
  limitRead,
  async (req, res) => {
    const calendarId = parseUuidParam(req.params.calendarId);
    const members = await listCommunityMembersAdmin(calendarId);
    res.json({ data: members });
  },
);

adminCatalogPartnersRouter.post(
  "/partners/communities/:calendarId/members",
  requirePermission({ partners: ["manage-community-members"] }),
  limitMutation,
  jsonBody,
  async (req, res) => {
    const calendarId = parseUuidParam(req.params.calendarId);
    const input = adminAddCommunityMemberSchema.parse(req.body);
    const { member, created } = await addCommunityMemberAdmin(
      getAdminActor(req),
      calendarId,
      input,
    );
    res.status(created ? 201 : 200).json({ data: member });
  },
);

adminCatalogPartnersRouter.patch(
  "/partners/communities/:calendarId/members/:memberId",
  requirePermission({ partners: ["manage-community-members"] }),
  limitMutation,
  jsonBody,
  async (req, res) => {
    const calendarId = parseUuidParam(req.params.calendarId);
    const memberId = parseUuidParam(req.params.memberId);
    const input = adminUpdateCommunityMemberRoleSchema.parse(req.body);
    const member = await updateCommunityMemberRoleAdmin(
      getAdminActor(req),
      calendarId,
      memberId,
      input,
    );
    res.json({ data: member });
  },
);

adminCatalogPartnersRouter.delete(
  "/partners/communities/:calendarId/members/:memberId",
  requirePermission({ partners: ["manage-community-members"] }),
  limitMutation,
  optionalJsonBody,
  async (req, res) => {
    const calendarId = parseUuidParam(req.params.calendarId);
    const memberId = parseUuidParam(req.params.memberId);
    const rawReason =
      (req.body && typeof req.body === "object" && "reason" in req.body
        ? (req.body as { reason?: unknown }).reason
        : undefined) ?? req.query.reason;
    const parsed = adminRemovePartnerMemberSchema.parse(
      rawReason !== undefined ? { reason: rawReason } : {},
    );
    const result = await removeCommunityMemberAdmin(
      getAdminActor(req),
      calendarId,
      memberId,
      parsed.reason,
    );
    res.json({ data: result });
  },
);

// ---------------- Compatible Verification & Legacy List Endpoints ---------------- //

adminCatalogPartnersRouter.get(
  "/calendars",
  requirePermission({ partners: ["read"] }),
  limitRead,
  async (req, res) => {
    const query = adminListQuerySchema.parse(req.query);
    const calendars = await listAdminCalendars(query);
    res.json({ data: calendars });
  },
);

adminCatalogPartnersRouter.patch(
  "/calendars/:id/verify",
  requirePermission({ partners: ["verify-community"] }),
  limitMutation,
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
  limitRead,
  async (req, res) => {
    const query = adminListQuerySchema.parse(req.query);
    const applications = await listAdminAuthorApplications(query);
    res.json({ data: applications });
  },
);

adminCatalogPartnersRouter.patch(
  "/author-applications/:id/review",
  requirePermission({ partners: ["verify-publisher-author"] }),
  limitMutation,
  jsonBody,
  async (req, res) => {
    const id = parsePartnerAuthorIdParam(req.params.id);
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
  limitRead,
  async (req, res) => {
    const query = adminListQuerySchema.parse(req.query);
    const publishersList = await listAdminPublishers(query);
    res.json({ data: publishersList });
  },
);

adminCatalogPartnersRouter.patch(
  "/publishers/:id/verify",
  requirePermission({ partners: ["verify-publisher-author"] }),
  limitMutation,
  jsonBody,
  async (req, res) => {
    const id = parseUuidParam(req.params.id);
    const input = adminVerifyPublisherSchema.parse(req.body);
    const publisher = await verifyAdminPublisher(id, input, getAdminActor(req));
    res.json({ data: publisher });
  },
);
