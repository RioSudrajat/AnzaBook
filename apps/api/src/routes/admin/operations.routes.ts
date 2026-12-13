import {
  adminContentReportsQuerySchema,
  adminDrmManualFreezeSchema,
  adminEventReportsQuerySchema,
  adminEventsQuerySchema,
  adminModerateEventSchema,
  adminModerationQuerySchema,
  adminModerationReasonSchema,
  adminResolveContentReportSchema,
  adminResolveEventReportSchema,
  adminUnpublishFeedItemSchema,
} from "@starter/shared/validators/admin";
import {
  adminDrmEventsQuerySchema,
  adminDrmForensicExportQuerySchema,
  adminDrmSuspensionsQuerySchema,
  adminReviewDrmAppealSchema,
  drmSuspensionIdParamSchema,
  watermarkCodeParamSchema,
} from "@starter/shared/validators/drm";
import {
  adminCreateSpotSchema,
  adminDeleteSpotReviewSchema,
  adminResolveSpotReportSchema,
  adminSpotReviewsQuerySchema,
  listAdminSpotsQuerySchema,
  moderateSpotSchema,
} from "@starter/shared/validators/spots";
import { Router } from "express";
import { requirePermission } from "../../middleware/auth";
import { jsonBody } from "../../middleware/body";
import {
  listAdminEventReports,
  listAdminEvents,
  moderateAdminEvent,
  resolveAdminEventReport,
} from "../../services/admin-events.service";
import {
  deleteAdminBookReview,
  deleteAdminParagraphComment,
  getAdminModerationSummary,
  listAdminBookReviews,
  listAdminContentReports,
  listAdminCreatorPosts,
  listAdminParagraphComments,
  manualFreezeDrmReader,
  resolveAdminContentReport,
  unpublishAdminCreatorPost,
  unpublishAdminFeedItem,
} from "../../services/admin-moderation.service";
import {
  createAdminCuratedSpot,
  deleteAdminSpotReview,
  listAdminSpotReviews,
  listAdminSpots,
  moderateAdminSpot,
  resolveAdminSpotReport,
} from "../../services/admin-spots.service";
import {
  exportDrmForensicBundle,
  listAdminDrmEvents,
  listAdminDrmSuspensions,
  reviewDrmSuspension,
  traceDrmWatermarkSession,
} from "../../services/drm.service";
import {
  createAdminRateLimiters,
  getAdminActor,
  parseUuidParam,
} from "./shared";

export const adminOperationsRouter = Router();

const operationsLimit = createAdminRateLimiters("operasional");

// Events & Event Reports (Tab 8)

adminOperationsRouter.get(
  "/events",
  requirePermission({ events: ["read"] }),
  operationsLimit.read,
  async (req, res) => {
    const query = adminEventsQuerySchema.parse(req.query);
    const result = await listAdminEvents(query);
    res.json(result);
  },
);

adminOperationsRouter.patch(
  "/events/:eventId/moderate",
  requirePermission({ events: ["manage-any"] }),
  operationsLimit.mutation,
  jsonBody,
  async (req, res) => {
    const eventId = parseUuidParam(req.params.eventId);
    const input = adminModerateEventSchema.parse(req.body);
    const result = await moderateAdminEvent(getAdminActor(req), eventId, input);
    res.json({ data: result });
  },
);

adminOperationsRouter.get(
  "/event-reports",
  requirePermission({ events: ["read"] }),
  operationsLimit.read,
  async (req, res) => {
    const query = adminEventReportsQuerySchema.parse(req.query);
    const result = await listAdminEventReports(query);
    res.json(result);
  },
);

adminOperationsRouter.patch(
  "/event-reports/:reportId/resolve",
  requirePermission({ events: ["manage-any"] }),
  operationsLimit.mutation,
  jsonBody,
  async (req, res) => {
    const reportId = parseUuidParam(req.params.reportId);
    const input = adminResolveEventReportSchema.parse(req.body);
    const result = await resolveAdminEventReport(
      getAdminActor(req),
      reportId,
      input,
    );
    res.json({ data: result });
  },
);

// UGC Content Moderation (Tab 10)

adminOperationsRouter.get(
  "/moderation/summary",
  requirePermission({ moderation: ["read"] }),
  operationsLimit.read,
  async (_req, res) => {
    const summary = await getAdminModerationSummary();
    res.json({ data: summary });
  },
);

adminOperationsRouter.get(
  "/moderation/reports",
  requirePermission({ moderation: ["read"] }),
  operationsLimit.read,
  async (req, res) => {
    const query = adminContentReportsQuerySchema.parse(req.query);
    const result = await listAdminContentReports(query);
    res.json(result);
  },
);

adminOperationsRouter.patch(
  "/moderation/reports/:reportId/resolve",
  requirePermission({ moderation: ["manage"] }),
  operationsLimit.mutation,
  jsonBody,
  async (req, res) => {
    const reportId = parseUuidParam(req.params.reportId);
    const input = adminResolveContentReportSchema.parse(req.body);
    const result = await resolveAdminContentReport(
      getAdminActor(req),
      reportId,
      input,
    );
    res.json({ data: result });
  },
);

adminOperationsRouter.get(
  "/moderation/reviews",
  requirePermission({ moderation: ["read"] }),
  operationsLimit.read,
  async (req, res) => {
    const query = adminModerationQuerySchema.parse(req.query);
    const result = await listAdminBookReviews(query);
    res.json(result);
  },
);

adminOperationsRouter.post(
  "/moderation/reviews/:reviewId/delete",
  requirePermission({ moderation: ["manage"] }),
  operationsLimit.mutation,
  jsonBody,
  async (req, res) => {
    const reviewId = parseUuidParam(req.params.reviewId);
    const input = adminModerationReasonSchema.parse(req.body);
    const result = await deleteAdminBookReview(
      getAdminActor(req),
      reviewId,
      input,
    );
    res.json({ data: result });
  },
);

adminOperationsRouter.get(
  "/moderation/comments",
  requirePermission({ moderation: ["read"] }),
  operationsLimit.read,
  async (req, res) => {
    const query = adminModerationQuerySchema.parse(req.query);
    const result = await listAdminParagraphComments(query);
    res.json(result);
  },
);

adminOperationsRouter.post(
  "/moderation/comments/:commentId/delete",
  requirePermission({ moderation: ["manage"] }),
  operationsLimit.mutation,
  jsonBody,
  async (req, res) => {
    const commentId = parseUuidParam(req.params.commentId);
    const input = adminModerationReasonSchema.parse(req.body);
    const result = await deleteAdminParagraphComment(
      getAdminActor(req),
      commentId,
      input,
    );
    res.json({ data: result });
  },
);

adminOperationsRouter.get(
  "/moderation/posts",
  requirePermission({ moderation: ["read"] }),
  operationsLimit.read,
  async (req, res) => {
    const query = adminModerationQuerySchema.parse(req.query);
    const result = await listAdminCreatorPosts(query);
    res.json(result);
  },
);

adminOperationsRouter.post(
  "/moderation/posts/:postId/unpublish",
  requirePermission({ moderation: ["manage"] }),
  operationsLimit.mutation,
  jsonBody,
  async (req, res) => {
    const postId = parseUuidParam(req.params.postId);
    const input = adminModerationReasonSchema.parse(req.body);
    const result = await unpublishAdminCreatorPost(
      getAdminActor(req),
      postId,
      input,
    );
    res.json({ data: result });
  },
);

adminOperationsRouter.post(
  "/moderation/feed/:itemId/unpublish",
  requirePermission({ moderation: ["manage"] }),
  operationsLimit.mutation,
  jsonBody,
  async (req, res) => {
    const itemId = parseUuidParam(req.params.itemId);
    const input = adminUnpublishFeedItemSchema.parse(req.body);
    const result = await unpublishAdminFeedItem(
      getAdminActor(req),
      itemId,
      input,
    );
    res.json({ data: result });
  },
);

// DRM Security & Forensics (Tab 11)

adminOperationsRouter.post(
  "/drm/manual-freeze",
  requirePermission({ drm: ["manage"] }),
  operationsLimit.mutation,
  jsonBody,
  async (req, res) => {
    const input = adminDrmManualFreezeSchema.parse(req.body);
    const result = await manualFreezeDrmReader(getAdminActor(req), input);
    res.status(201).json({ data: result });
  },
);

adminOperationsRouter.get(
  "/drm-events",
  requirePermission({ drm: ["read"] }),
  operationsLimit.read,
  async (req, res) => {
    const query = adminDrmEventsQuerySchema.parse(req.query);
    const result = await listAdminDrmEvents(query);
    res.json(result);
  },
);

adminOperationsRouter.get(
  "/drm-events/trace/:watermarkCode",
  requirePermission({ drm: ["trace"] }),
  operationsLimit.read,
  async (req, res) => {
    const { watermarkCode } = watermarkCodeParamSchema.parse({
      watermarkCode: req.params.watermarkCode,
    });
    const result = await traceDrmWatermarkSession(watermarkCode);
    res.json({ data: result });
  },
);

adminOperationsRouter.get(
  "/drm-events/trace/:watermarkCode/export",
  requirePermission({ drm: ["trace"] }),
  operationsLimit.mutation,
  async (req, res) => {
    const { watermarkCode } = watermarkCodeParamSchema.parse({
      watermarkCode: req.params.watermarkCode,
    });
    const { format } = adminDrmForensicExportQuerySchema.parse(req.query);
    const bundle = await exportDrmForensicBundle(
      getAdminActor(req),
      watermarkCode,
      format,
    );
    res.setHeader("Content-Type", bundle.contentType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${bundle.filename}"`,
    );
    res.setHeader("Cache-Control", "no-store");
    res.send(bundle.body);
  },
);

adminOperationsRouter.get(
  "/drm-suspensions",
  requirePermission({ drm: ["read"] }),
  operationsLimit.read,
  async (req, res) => {
    const query = adminDrmSuspensionsQuerySchema.parse(req.query);
    const result = await listAdminDrmSuspensions(query);
    res.json(result);
  },
);

adminOperationsRouter.patch(
  "/drm-suspensions/:id/review",
  requirePermission({ drm: ["manage"] }),
  operationsLimit.mutation,
  jsonBody,
  async (req, res) => {
    const { id } = drmSuspensionIdParamSchema.parse({ id: req.params.id });
    const input = adminReviewDrmAppealSchema.parse(req.body);
    const actor = getAdminActor(req);
    const result = await reviewDrmSuspension(id, actor.id, input, actor);
    res.json({ data: result });
  },
);

// Global Reading Spots Curation (Tab 9)

adminOperationsRouter.get(
  "/spots",
  requirePermission({ spots: ["read"] }),
  operationsLimit.read,
  async (req, res) => {
    const query = listAdminSpotsQuerySchema.parse(req.query);
    const result = await listAdminSpots(query);
    res.json(result);
  },
);

adminOperationsRouter.post(
  "/spots",
  requirePermission({ spots: ["manage-any"] }),
  operationsLimit.mutation,
  jsonBody,
  async (req, res) => {
    const input = adminCreateSpotSchema.parse(req.body);
    const created = await createAdminCuratedSpot(getAdminActor(req), input);
    res.status(201).json({ data: created });
  },
);

adminOperationsRouter.patch(
  "/spots/:id/moderate",
  requirePermission({ spots: ["manage-any"] }),
  operationsLimit.mutation,
  jsonBody,
  async (req, res) => {
    const id = parseUuidParam(req.params.id);
    const input = moderateSpotSchema.parse(req.body);
    const moderated = await moderateAdminSpot(id, input, getAdminActor(req));
    res.json({ data: moderated });
  },
);

adminOperationsRouter.patch(
  "/spots/:spotId/reports/:reportId/resolve",
  requirePermission({ spots: ["manage-any"] }),
  operationsLimit.mutation,
  jsonBody,
  async (req, res) => {
    const spotId = parseUuidParam(req.params.spotId);
    const reportId = parseUuidParam(req.params.reportId);
    const input = adminResolveSpotReportSchema.parse(req.body);
    const result = await resolveAdminSpotReport(
      getAdminActor(req),
      spotId,
      reportId,
      input,
    );
    res.json({ data: result });
  },
);

adminOperationsRouter.get(
  "/spots/:spotId/reviews",
  requirePermission({ spots: ["read"] }),
  operationsLimit.read,
  async (req, res) => {
    const spotId = parseUuidParam(req.params.spotId);
    const query = adminSpotReviewsQuerySchema.parse(req.query);
    const result = await listAdminSpotReviews(spotId, query);
    res.json(result);
  },
);

adminOperationsRouter.post(
  "/spots/:spotId/reviews/:reviewId/delete",
  requirePermission({ spots: ["manage-any"] }),
  operationsLimit.mutation,
  jsonBody,
  async (req, res) => {
    const spotId = parseUuidParam(req.params.spotId);
    const reviewId = parseUuidParam(req.params.reviewId);
    const input = adminDeleteSpotReviewSchema.parse(req.body);
    const result = await deleteAdminSpotReview(
      getAdminActor(req),
      spotId,
      reviewId,
      input,
    );
    res.json({ data: result });
  },
);
