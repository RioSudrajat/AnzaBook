import { Router } from "express";
import {
  articleHighlightIdParamSchema,
  createArticleHighlightSchema,
  createCreatorPostReplySchema,
  createCreatorPostSchema,
  createCreatorReportSchema,
  createFeedRuleSchema,
  createUserReportSchema,
  creatorPostIdParamSchema,
  discussionParamsSchema,
  feedPinSlugParamSchema,
  feedRuleIdParamSchema,
  feedTopicsQuerySchema,
  homeFeedQuerySchema,
  listMyBookmarksQuerySchema,
  listMyCreatorPostsQuerySchema,
  listStudioPostsQuerySchema,
  pinFeedTopicSchema,
  reorderFeedPinsSchema,
  studioAnalyticsQuerySchema,
  targetUserIdParamSchema,
  updateArticleHighlightSchema,
  updateCreatorPostSchema,
} from "@starter/shared/validators/creator";
import { getAuth, optionalAuth, requireAuth } from "../middleware/auth";
import { articleJsonBody, jsonBody } from "../middleware/body";
import { requireTrustedOrigin } from "../middleware/origin";
import { publicArticleReadRateLimit } from "../middleware/spot-rate-limit";
import { createUserWindowLimiter } from "../middleware/user-rate-limit";
import { env } from "../config/env";
import {
  blockUserAccount,
  listBlockedUsers,
  unblockUserAccount,
  listMutedUsers,
  muteUserAccount,
  unmuteUserAccount,
  createUserAccountReport,
  createArticleHighlight,
  createCreatorContentReport,
  createCreatorPost,
  createCreatorPostReply,
  createDiscussionReply,
  deleteArticleHighlight,
  deleteCreatorPost,
  deleteCreatorPostReply,
  deleteDiscussionTarget,
  getCreatorPostDetail,
  getDiscussionDetail,
  getEditableArticlePost,
  getHomeFeed,
  getHomeRecommendations,
  getStudioAnalytics,
  listArticleHighlights,
  listMyBookmarkedPosts,
  listMyCreatorPosts,
  listStudioCreatorPosts,
  setDiscussionLikeState,
  toggleCreatorPostBookmark,
  toggleCreatorPostLike,
  toggleCreatorPostReplyLike,
  toggleDiscussionLike,
  updateArticleHighlight,
  updateCreatorPost,
} from "../services/creator.service";
import {
  createFeedRule,
  deleteFeedRule,
  getUserFeedPreferences,
  listFeedTopicsDirectory,
  pinFeedTopic,
  reorderFeedPins,
  unpinFeedTopic,
} from "../services/feed-preferences.service";

export const creatorRouter = Router();

const creatorWriteLimiter = createUserWindowLimiter({
  limit: 60,
  windowMs: 60_000,
  code: "RATE_LIMIT_EXCEEDED",
  message:
    "Terlalu banyak permintaan dalam waktu singkat. Coba lagi sebentar lagi.",
});

const articleAutosaveLimiter = createUserWindowLimiter({
  limit: 40,
  windowMs: 60_000,
  code: "RATE_LIMIT_EXCEEDED",
  message:
    "Terlalu banyak penyimpanan draf dalam waktu singkat. Tunggu sebentar lalu coba lagi.",
});

function enforceCreatorWriteLimit(userId: string) {
  if (!env.isTest) {
    creatorWriteLimiter(userId);
  }
}

function enforceArticleAutosaveLimit(userId: string) {
  if (!env.isTest) {
    articleAutosaveLimiter(userId);
  }
}

creatorRouter.get("/feed", optionalAuth, async (req, res) => {
  const viewerUserId = req.auth?.user.id ?? null;
  const query = homeFeedQuerySchema.parse(req.query);
  const feed = await getHomeFeed(viewerUserId, query);
  res.json({ data: feed });
});

creatorRouter.get("/feed/preferences", requireAuth, async (req, res) => {
  const userId = getAuth(req).user.id;
  const prefs = await getUserFeedPreferences(userId);
  res.set("Cache-Control", "private, no-store");
  res.json({ data: prefs });
});

creatorRouter.get("/feed/topics", optionalAuth, async (req, res) => {
  const query = feedTopicsQuerySchema.parse(req.query);
  const directory = await listFeedTopicsDirectory(query);
  res.json({ data: directory });
});

creatorRouter.post(
  "/feed/pins",
  requireAuth,
  requireTrustedOrigin,
  jsonBody,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    enforceCreatorWriteLimit(userId);
    const input = pinFeedTopicSchema.parse(req.body);
    const result = await pinFeedTopic(userId, input);
    res.status(result.created ? 201 : 200).json({ data: result.pin });
  },
);

creatorRouter.patch(
  "/feed/pins/reorder",
  requireAuth,
  requireTrustedOrigin,
  jsonBody,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    enforceCreatorWriteLimit(userId);
    const input = reorderFeedPinsSchema.parse(req.body);
    const pins = await reorderFeedPins(userId, input);
    res.json({ data: pins });
  },
);

creatorRouter.delete(
  "/feed/pins/:topicSlug",
  requireAuth,
  requireTrustedOrigin,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    enforceCreatorWriteLimit(userId);
    const { topicSlug } = feedPinSlugParamSchema.parse(req.params);
    await unpinFeedTopic(userId, topicSlug);
    res.status(204).end();
  },
);

creatorRouter.post(
  "/feed/rules",
  requireAuth,
  requireTrustedOrigin,
  jsonBody,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    enforceCreatorWriteLimit(userId);
    const input = createFeedRuleSchema.parse(req.body);
    const rule = await createFeedRule(userId, input);
    res.status(201).json({ data: rule });
  },
);

creatorRouter.delete(
  "/feed/rules/:id",
  requireAuth,
  requireTrustedOrigin,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    enforceCreatorWriteLimit(userId);
    const { id } = feedRuleIdParamSchema.parse(req.params);
    await deleteFeedRule(userId, id);
    res.status(204).end();
  },
);

creatorRouter.get("/recommendations", optionalAuth, async (req, res) => {
  const viewerUserId = req.auth?.user.id ?? null;
  const recommendations = await getHomeRecommendations(viewerUserId);
  res.json({ data: recommendations });
});

creatorRouter.get("/posts/mine", requireAuth, async (req, res) => {
  const userId = getAuth(req).user.id;
  const query = listMyCreatorPostsQuerySchema.parse(req.query);
  const posts = await listMyCreatorPosts(userId, query);
  res.json({ data: posts });
});

creatorRouter.get("/studio/posts", requireAuth, async (req, res) => {
  const userId = getAuth(req).user.id;
  const query = listStudioPostsQuerySchema.parse(req.query);
  const result = await listStudioCreatorPosts(userId, query);
  res.set("Cache-Control", "private, no-store");
  res.json({ data: result });
});

creatorRouter.get("/bookmarks", requireAuth, async (req, res) => {
  const userId = getAuth(req).user.id;
  const query = listMyBookmarksQuerySchema.parse(req.query);
  const result = await listMyBookmarkedPosts(userId, query);
  res.set("Cache-Control", "private, no-store");
  res.json({ data: result });
});

creatorRouter.get("/posts/:id/edit", requireAuth, async (req, res) => {
  const userId = getAuth(req).user.id;
  const { id } = creatorPostIdParamSchema.parse(req.params);
  const post = await getEditableArticlePost(userId, id);
  res.set("Cache-Control", "private, no-store");
  res.json({ data: post });
});

creatorRouter.get(
  "/posts/:id",
  publicArticleReadRateLimit,
  optionalAuth,
  async (req, res) => {
    const viewerUserId = req.auth?.user.id ?? null;
    const { id } = creatorPostIdParamSchema.parse(req.params);
    const rawReplyId =
      typeof req.query.replyId === "string" ? req.query.replyId.trim() : null;
    const focusedReplyId =
      rawReplyId &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        rawReplyId,
      )
        ? rawReplyId
        : null;
    const detail = await getCreatorPostDetail(
      id,
      viewerUserId,
      focusedReplyId,
      {
        authSessionId: req.auth?.session.id ?? null,
        userRole: req.auth?.user.role ?? null,
        ipAddress: req.ip ?? req.socket.remoteAddress ?? null,
      },
    );
    if (detail.watermark) {
      res.set("Cache-Control", "private, no-store");
    }
    res.json({ data: detail });
  },
);

creatorRouter.post(
  "/posts/:id/like",
  requireAuth,
  requireTrustedOrigin,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    const { id } = creatorPostIdParamSchema.parse(req.params);
    const result = await toggleCreatorPostLike(userId, id);
    res.json({ data: result });
  },
);

creatorRouter.post(
  "/posts/:id/bookmark",
  requireAuth,
  requireTrustedOrigin,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    enforceCreatorWriteLimit(userId);
    const { id } = creatorPostIdParamSchema.parse(req.params);
    const result = await toggleCreatorPostBookmark(userId, id);
    res.json({ data: result });
  },
);

creatorRouter.post(
  "/posts/:id/replies",
  requireAuth,
  requireTrustedOrigin,
  jsonBody,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    enforceCreatorWriteLimit(userId);
    const { id } = creatorPostIdParamSchema.parse(req.params);
    const input = createCreatorPostReplySchema.parse(req.body);
    const reply = await createCreatorPostReply(userId, id, input);
    res.status(201).json({ data: reply });
  },
);

creatorRouter.post(
  "/replies/:id/like",
  requireAuth,
  requireTrustedOrigin,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    const { id } = creatorPostIdParamSchema.parse(req.params);
    const result = await toggleCreatorPostReplyLike(userId, id);
    res.json({ data: result });
  },
);

creatorRouter.delete(
  "/replies/:id",
  requireAuth,
  requireTrustedOrigin,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    const { id } = creatorPostIdParamSchema.parse(req.params);
    await deleteCreatorPostReply(userId, id);
    res.status(204).end();
  },
);

creatorRouter.get("/blocks", requireAuth, async (req, res) => {
  const blockerUserId = getAuth(req).user.id;
  const rows = await listBlockedUsers(blockerUserId);
  res.json({ data: rows });
});

creatorRouter.post(
  "/users/:userId/block",
  requireAuth,
  requireTrustedOrigin,
  async (req, res) => {
    const blockerUserId = getAuth(req).user.id;
    const { userId } = targetUserIdParamSchema.parse(req.params);
    const result = await blockUserAccount(blockerUserId, userId);
    res.status(201).json({ data: result });
  },
);

creatorRouter.delete(
  "/users/:userId/block",
  requireAuth,
  requireTrustedOrigin,
  async (req, res) => {
    const blockerUserId = getAuth(req).user.id;
    const { userId } = targetUserIdParamSchema.parse(req.params);
    const result = await unblockUserAccount(blockerUserId, userId);
    res.json({ data: result });
  },
);

creatorRouter.get("/mutes", requireAuth, async (req, res) => {
  const muterUserId = getAuth(req).user.id;
  const rows = await listMutedUsers(muterUserId);
  res.json({ data: rows });
});

creatorRouter.post(
  "/users/:userId/mute",
  requireAuth,
  requireTrustedOrigin,
  async (req, res) => {
    const muterUserId = getAuth(req).user.id;
    const { userId } = targetUserIdParamSchema.parse(req.params);
    const result = await muteUserAccount(muterUserId, userId);
    res.status(201).json({ data: result });
  },
);

creatorRouter.delete(
  "/users/:userId/mute",
  requireAuth,
  requireTrustedOrigin,
  async (req, res) => {
    const muterUserId = getAuth(req).user.id;
    const { userId } = targetUserIdParamSchema.parse(req.params);
    const result = await unmuteUserAccount(muterUserId, userId);
    res.json({ data: result });
  },
);

creatorRouter.post(
  "/users/:userId/report",
  requireAuth,
  requireTrustedOrigin,
  jsonBody,
  async (req, res) => {
    const reporterUserId = getAuth(req).user.id;
    enforceCreatorWriteLimit(reporterUserId);
    const { userId } = targetUserIdParamSchema.parse(req.params);
    const input = createUserReportSchema.parse(req.body);
    const result = await createUserAccountReport(reporterUserId, userId, input);
    res.status(201).json({ data: result });
  },
);

creatorRouter.post(
  "/reports",
  requireAuth,
  requireTrustedOrigin,
  jsonBody,
  async (req, res) => {
    const reporterUserId = getAuth(req).user.id;
    enforceCreatorWriteLimit(reporterUserId);
    const input = createCreatorReportSchema.parse(req.body);
    const result = await createCreatorContentReport(reporterUserId, input);
    res.status(201).json({ data: result });
  },
);

creatorRouter.post(
  "/posts",
  requireAuth,
  requireTrustedOrigin,
  articleJsonBody,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    enforceCreatorWriteLimit(userId);
    const input = createCreatorPostSchema.parse(req.body);
    const created = await createCreatorPost(userId, input);
    res.status(201).json({ data: created });
  },
);

creatorRouter.patch(
  "/posts/:id",
  requireAuth,
  requireTrustedOrigin,
  articleJsonBody,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    enforceArticleAutosaveLimit(userId);
    const { id } = creatorPostIdParamSchema.parse(req.params);
    const input = updateCreatorPostSchema.parse(req.body);
    const updated = await updateCreatorPost(userId, id, input);
    res.json({ data: updated });
  },
);

creatorRouter.delete(
  "/posts/:id",
  requireAuth,
  requireTrustedOrigin,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    const { id } = creatorPostIdParamSchema.parse(req.params);
    await deleteCreatorPost(userId, id);
    res.status(204).end();
  },
);

creatorRouter.get(
  "/discussions/:targetType/:id",
  publicArticleReadRateLimit,
  optionalAuth,
  async (req, res) => {
    const viewerUserId = req.auth?.user.id ?? null;
    const { targetType, id } = discussionParamsSchema.parse(req.params);
    const rawReplyId =
      typeof req.query.replyId === "string" ? req.query.replyId.trim() : null;
    const focusedReplyId =
      rawReplyId &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        rawReplyId,
      )
        ? rawReplyId
        : null;
    const replyLimitRaw = Number(req.query.replyLimit);
    const replyOffsetRaw = Number(req.query.replyOffset);
    const detail = await getDiscussionDetail(
      targetType,
      id,
      viewerUserId,
      focusedReplyId,
      {
        replyLimit: Number.isFinite(replyLimitRaw) ? replyLimitRaw : undefined,
        replyOffset: Number.isFinite(replyOffsetRaw)
          ? replyOffsetRaw
          : undefined,
      },
      {
        authSessionId: req.auth?.session.id ?? null,
        userRole: req.auth?.user.role ?? null,
        ipAddress: req.ip ?? req.socket.remoteAddress ?? null,
      },
      {
        trackView: req.query.trackView !== "false",
      },
    );
    if (detail.watermark) {
      res.set("Cache-Control", "private, no-store");
    }
    res.json({ data: detail });
  },
);

creatorRouter.post(
  "/discussions/:targetType/:id/like",
  requireAuth,
  requireTrustedOrigin,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    const { targetType, id } = discussionParamsSchema.parse(req.params);
    const result = await toggleDiscussionLike(userId, targetType, id);
    res.json({ data: result });
  },
);

creatorRouter.put(
  "/discussions/:targetType/:id/like",
  requireAuth,
  requireTrustedOrigin,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    const { targetType, id } = discussionParamsSchema.parse(req.params);
    const result = await setDiscussionLikeState(userId, targetType, id, "like");
    res.json({ data: result });
  },
);

creatorRouter.delete(
  "/discussions/:targetType/:id/like",
  requireAuth,
  requireTrustedOrigin,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    const { targetType, id } = discussionParamsSchema.parse(req.params);
    const result = await setDiscussionLikeState(
      userId,
      targetType,
      id,
      "unlike",
    );
    res.json({ data: result });
  },
);

creatorRouter.post(
  "/discussions/:targetType/:id/replies",
  requireAuth,
  requireTrustedOrigin,
  jsonBody,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    enforceCreatorWriteLimit(userId);
    const { targetType, id } = discussionParamsSchema.parse(req.params);
    const input = createCreatorPostReplySchema.parse(req.body);
    const reply = await createDiscussionReply(userId, targetType, id, input);
    res.status(201).json({ data: reply });
  },
);

creatorRouter.delete(
  "/discussions/:targetType/:id",
  requireAuth,
  requireTrustedOrigin,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    const { targetType, id } = discussionParamsSchema.parse(req.params);
    await deleteDiscussionTarget(userId, targetType, id);
    res.status(204).end();
  },
);

creatorRouter.get("/posts/:id/highlights", requireAuth, async (req, res) => {
  const userId = getAuth(req).user.id;
  const { id } = creatorPostIdParamSchema.parse(req.params);
  const items = await listArticleHighlights(userId, id);
  res.set("Cache-Control", "private, no-store");
  res.json({ data: items });
});

creatorRouter.post(
  "/posts/:id/highlights",
  requireAuth,
  requireTrustedOrigin,
  jsonBody,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    enforceCreatorWriteLimit(userId);
    const { id } = creatorPostIdParamSchema.parse(req.params);
    const input = createArticleHighlightSchema.parse(req.body);
    const created = await createArticleHighlight(userId, id, input);
    res.status(201).json({ data: created });
  },
);

creatorRouter.patch(
  "/highlights/:highlightId",
  requireAuth,
  requireTrustedOrigin,
  jsonBody,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    enforceCreatorWriteLimit(userId);
    const { highlightId } = articleHighlightIdParamSchema.parse(req.params);
    const input = updateArticleHighlightSchema.parse(req.body);
    const updated = await updateArticleHighlight(userId, highlightId, input);
    res.json({ data: updated });
  },
);

creatorRouter.delete(
  "/highlights/:highlightId",
  requireAuth,
  requireTrustedOrigin,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    const { highlightId } = articleHighlightIdParamSchema.parse(req.params);
    await deleteArticleHighlight(userId, highlightId);
    res.status(204).end();
  },
);

creatorRouter.get("/analytics", requireAuth, async (req, res) => {
  const userId = getAuth(req).user.id;
  const query = studioAnalyticsQuerySchema.parse(req.query);
  const summary = await getStudioAnalytics(userId, query);
  res.json({ data: summary });
});
