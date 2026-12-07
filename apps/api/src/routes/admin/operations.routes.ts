import {
  adminDrmManualFreezeSchema,
  adminEventReportsQuerySchema,
  adminEventsQuerySchema,
  adminModerateEventSchema,
  adminModerationQuerySchema,
  adminModerationReasonSchema,
  adminResolveEventReportSchema,
} from "@starter/shared/validators/admin";
import {
  adminDrmEventsQuerySchema,
  adminDrmSuspensionsQuerySchema,
  adminReviewDrmAppealSchema,
  drmSuspensionIdParamSchema,
  watermarkCodeParamSchema,
} from "@starter/shared/validators/drm";
import {
  listAdminSpotsQuerySchema,
  moderateSpotSchema,
} from "@starter/shared/validators/spots";
import { Router } from "express";
import { requirePermission } from "../../middleware/auth";
import { jsonBody } from "../../middleware/body";
import {
  listAdminSpots,
  moderateAdminSpot,
} from "../../services/admin-cms.service";
import {
  listAdminEventReports,
  listAdminEvents,
  moderateAdminEvent,
  resolveAdminEventReport,
} from "../../services/admin-events.service";
import {
  deleteAdminBookReview,
  deleteAdminParagraphComment,
  listAdminBookReviews,
  listAdminCreatorPosts,
  listAdminParagraphComments,
  manualFreezeDrmReader,
  unpublishAdminCreatorPost,
} from "../../services/admin-moderation.service";
import {
  listAdminDrmEvents,
  listAdminDrmSuspensions,
  reviewDrmSuspension,
  traceDrmWatermarkSession,
} from "../../services/drm.service";
import { getAdminActor, parseUuidParam } from "./shared";

export const adminOperationsRouter = Router();

adminOperationsRouter.get(
  "/events",
  requirePermission({ events: ["read"] }),
  async (req, res) => {
    const query = adminEventsQuerySchema.parse(req.query);
    const result = await listAdminEvents(query);
    res.json(result);
  },
);

adminOperationsRouter.patch(
  "/events/:eventId/moderate",
  requirePermission({ events: ["manage-any"] }),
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
  async (req, res) => {
    const query = adminEventReportsQuerySchema.parse(req.query);
    const result = await listAdminEventReports(query);
    res.json(result);
  },
);

adminOperationsRouter.patch(
  "/event-reports/:reportId/resolve",
  requirePermission({ events: ["manage-any"] }),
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

adminOperationsRouter.get(
  "/moderation/reviews",
  requirePermission({ moderation: ["read"] }),
  async (req, res) => {
    const query = adminModerationQuerySchema.parse(req.query);
    const result = await listAdminBookReviews(query);
    res.json(result);
  },
);

adminOperationsRouter.post(
  "/moderation/reviews/:reviewId/delete",
  requirePermission({ moderation: ["manage"] }),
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
  async (req, res) => {
    const query = adminModerationQuerySchema.parse(req.query);
    const result = await listAdminParagraphComments(query);
    res.json(result);
  },
);

adminOperationsRouter.post(
  "/moderation/comments/:commentId/delete",
  requirePermission({ moderation: ["manage"] }),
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
  async (req, res) => {
    const query = adminModerationQuerySchema.parse(req.query);
    const result = await listAdminCreatorPosts(query);
    res.json(result);
  },
);

adminOperationsRouter.post(
  "/moderation/posts/:postId/unpublish",
  requirePermission({ moderation: ["manage"] }),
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
  "/drm/manual-freeze",
  requirePermission({ drm: ["manage"] }),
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
  async (req, res) => {
    const query = adminDrmEventsQuerySchema.parse(req.query);
    const result = await listAdminDrmEvents(query);
    res.json(result);
  },
);

adminOperationsRouter.get(
  "/drm-events/trace/:watermarkCode",
  requirePermission({ drm: ["read"] }),
  async (req, res) => {
    const { watermarkCode } = watermarkCodeParamSchema.parse({
      watermarkCode: req.params.watermarkCode,
    });
    const result = await traceDrmWatermarkSession(watermarkCode);
    res.json({ data: result });
  },
);

adminOperationsRouter.get(
  "/drm-suspensions",
  requirePermission({ drm: ["read"] }),
  async (req, res) => {
    const query = adminDrmSuspensionsQuerySchema.parse(req.query);
    const result = await listAdminDrmSuspensions(query);
    res.json(result);
  },
);

adminOperationsRouter.patch(
  "/drm-suspensions/:id/review",
  requirePermission({ drm: ["manage"] }),
  jsonBody,
  async (req, res) => {
    const { id } = drmSuspensionIdParamSchema.parse({ id: req.params.id });
    const input = adminReviewDrmAppealSchema.parse(req.body);
    const actor = getAdminActor(req);
    const result = await reviewDrmSuspension(id, actor.id, input, actor);
    res.json({ data: result });
  },
);

adminOperationsRouter.get(
  "/spots",
  requirePermission({ spots: ["read"] }),
  async (req, res) => {
    const query = listAdminSpotsQuerySchema.parse(req.query);
    const spots = await listAdminSpots(query);
    res.json({ data: spots });
  },
);

adminOperationsRouter.patch(
  "/spots/:id/moderate",
  requirePermission({ spots: ["manage-any"] }),
  jsonBody,
  async (req, res) => {
    const id = parseUuidParam(req.params.id);
    const input = moderateSpotSchema.parse(req.body);
    const moderated = await moderateAdminSpot(id, input, getAdminActor(req));
    res.json({ data: moderated });
  },
);
