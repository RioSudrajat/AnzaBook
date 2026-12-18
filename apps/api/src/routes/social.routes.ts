import { Router } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { z } from "zod";
import {
  exploreOverviewQuerySchema,
  followingActivityQuerySchema,
  markFollowingSeenSchema,
  searchSuggestQuerySchema,
  trendingTopicsQuerySchema,
  unifiedExploreQuerySchema,
} from "@starter/shared/validators/discovery";
import {
  applyAuthorSchema,
  followUserSchema,
  publicSocialPostParamsSchema,
  publishHighlightPostSchema,
  publishSessionPostSchema,
  socialResourceIdParamSchema,
  updateProfileBioSchema,
} from "@starter/shared/validators/social";
import { auth } from "../lib/auth";
import { HttpError } from "../lib/http-error";
import { getAuth, optionalAuth, requireAuth } from "../middleware/auth";
import { jsonBody } from "../middleware/body";
import { publicEdgeCache } from "../middleware/no-store";
import { requireTrustedOrigin } from "../middleware/origin";
import {
  postAuthorApplicationRateLimit,
  postFollowRateLimit,
  postSocialPublishRateLimit,
  publicExploreRateLimit,
} from "../middleware/spot-rate-limit";
import {
  getExploreOverview,
  getFollowingActivity,
  getSearchSuggestions,
  getTrendingTopics,
  markFollowingSeen,
} from "../services/discovery.service";
import {
  applyOfficialAuthor,
  exploreAuthors,
  exploreReaders,
  followUser,
  getPublicSocialPost,
  getSocialProfile,
  getUserFollowers,
  getUserFollowing,
  togglePostHighlight,
  togglePostSession,
  unfollowUser,
  unifiedExplore,
  updateMySocialProfile,
} from "../services/social.service";

export const socialRouter = Router();

const socialPublicCache = publicEdgeCache({
  maxAgeSeconds: 15,
  sMaxAgeSeconds: 45,
  swrSeconds: 180,
});

// Current user profile
socialRouter.get("/me", requireAuth, async (req, res) => {
  const userId = getAuth(req).user.id;
  const profile = await getSocialProfile(userId, userId);
  res.json({ data: profile });
});

socialRouter.patch(
  "/me",
  requireAuth,
  requireTrustedOrigin,
  jsonBody,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    const input = updateProfileBioSchema.parse(req.body);
    const profile = await updateMySocialProfile(userId, input);
    res.json({ data: profile });
  },
);

const setInitialPasswordSchema = z
  .object({
    newPassword: z
      .string()
      .min(8, "Kata sandi minimal 8 karakter.")
      .max(128, "Kata sandi maksimal 128 karakter."),
  })
  .strict();

socialRouter.post(
  "/me/set-password",
  requireAuth,
  requireTrustedOrigin,
  jsonBody,
  async (req, res) => {
    const input = setInitialPasswordSchema.parse(req.body);
    try {
      await auth.api.setPassword({
        body: { newPassword: input.newPassword },
        headers: fromNodeHeaders(req.headers),
      });
      res.json({ data: { success: true } });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Gagal mengatur kata sandi baru.";
      if (msg.toLowerCase().includes("already")) {
        throw new HttpError(
          400,
          "PASSWORD_ALREADY_SET",
          "Akun Anda sudah memiliki kata sandi. Gunakan menu Ubah Kata Sandi.",
        );
      }
      throw new HttpError(400, "SET_PASSWORD_FAILED", msg);
    }
  },
);

socialRouter.patch(
  "/profile",
  requireAuth,
  requireTrustedOrigin,
  jsonBody,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    const input = updateProfileBioSchema.parse(req.body);
    const profile = await updateMySocialProfile(userId, input);
    res.json({ data: profile });
  },
);

// Following activity feed with unread dot tracking (always private, no-store)
socialRouter.get("/following/activity", requireAuth, async (req, res) => {
  const viewerUserId = getAuth(req).user.id;
  const { limit } = followingActivityQuerySchema.parse(req.query);
  const items = await getFollowingActivity(viewerUserId, limit);
  res.json({ data: items });
});

socialRouter.post(
  "/following/seen",
  requireAuth,
  requireTrustedOrigin,
  jsonBody,
  async (req, res) => {
    const viewerUserId = getAuth(req).user.id;
    const input = markFollowingSeenSchema.parse(req.body);
    const result = await markFollowingSeen(viewerUserId, input);
    res.json({ data: result });
  },
);

// Fast multi-entity autocomplete suggestions (always private, no-store)
socialRouter.get(
  "/search/suggest",
  optionalAuth,
  publicExploreRateLimit,
  async (req, res) => {
    const viewerUserId = req.auth?.user.id ?? null;
    const { q } = searchSuggestQuerySchema.parse(req.query);
    const data = await getSearchSuggestions(viewerUserId, q);
    res.json({ data });
  },
);

// Active literacy topics aggregated from published posts and book categories (private, no-store)
socialRouter.get(
  "/trending-topics",
  optionalAuth,
  publicExploreRateLimit,
  async (req, res) => {
    const viewerUserId = req.auth?.user.id ?? null;
    const { limit } = trendingTopicsQuerySchema.parse(req.query);
    const data = await getTrendingTopics(viewerUserId, limit);
    res.json({ data });
  },
);

// Curated Explore discovery overview with category book shelves (private, no-store)
socialRouter.get(
  "/explore/overview",
  optionalAuth,
  publicExploreRateLimit,
  async (req, res) => {
    const viewerUserId = req.auth?.user.id ?? null;
    const query = exploreOverviewQuerySchema.parse(req.query);
    const data = await getExploreOverview(viewerUserId, query);
    res.json({ data });
  },
);

// Unified Explore & Search Engine
socialRouter.get(
  "/explore",
  socialPublicCache,
  optionalAuth,
  publicExploreRateLimit,
  async (req, res) => {
    const currentUserId = req.auth?.user.id;
    const query = unifiedExploreQuerySchema.parse(req.query);
    const result = await unifiedExplore(currentUserId, query);
    res.json({ data: result });
  },
);

// 4D Explore Directories: Authors & Readers
socialRouter.get(
  "/explore/authors",
  socialPublicCache,
  publicExploreRateLimit,
  optionalAuth,
  async (req, res) => {
    const currentUserId = req.auth?.user.id;
    const query =
      typeof req.query.query === "string" ? req.query.query : undefined;
    const authors = await exploreAuthors(currentUserId, query);
    res.json({ data: authors });
  },
);

socialRouter.get(
  "/explore/readers",
  socialPublicCache,
  publicExploreRateLimit,
  optionalAuth,
  async (req, res) => {
    const currentUserId = req.auth?.user.id;
    const query =
      typeof req.query.query === "string" ? req.query.query : undefined;
    const readers = await exploreReaders(currentUserId, query);
    res.json({ data: readers });
  },
);

// Official Author Application
socialRouter.post(
  "/author-applications",
  requireAuth,
  requireTrustedOrigin,
  postAuthorApplicationRateLimit,
  jsonBody,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    const input = applyAuthorSchema.parse(req.body);
    const application = await applyOfficialAuthor(userId, input);
    res.status(201).json({ data: application });
  },
);

// Public profile by username or userId
socialRouter.get("/users/:username", optionalAuth, async (req, res) => {
  const currentUserId = req.auth?.user.id;
  const username = String(req.params.username);
  const profile = await getSocialProfile(username, currentUserId);
  res.json({ data: profile });
});

// User followers list
socialRouter.get(
  "/users/:username/followers",
  optionalAuth,
  async (req, res) => {
    const currentUserId = req.auth?.user.id;
    const username = String(req.params.username);
    const followers = await getUserFollowers(username, currentUserId);
    res.json({ data: followers });
  },
);

// User following list
socialRouter.get(
  "/users/:username/following",
  optionalAuth,
  async (req, res) => {
    const currentUserId = req.auth?.user.id;
    const username = String(req.params.username);
    const following = await getUserFollowing(username, currentUserId);
    res.json({ data: following });
  },
);

// Follow user
socialRouter.post(
  "/users/:userId/follow",
  requireAuth,
  requireTrustedOrigin,
  postFollowRateLimit,
  jsonBody,
  async (req, res) => {
    const currentUserId = getAuth(req).user.id;
    const input = followUserSchema.parse({
      targetUserId: String(req.params.userId),
      ...(req.body ?? {}),
    });

    const result = await followUser(
      currentUserId,
      input.targetUserId,
      input.isSubscribedUpdates,
    );
    res.json({ data: result });
  },
);

// Unfollow user
socialRouter.delete(
  "/users/:userId/follow",
  requireAuth,
  requireTrustedOrigin,
  async (req, res) => {
    const currentUserId = getAuth(req).user.id;
    const targetUserId = String(req.params.userId);
    const result = await unfollowUser(currentUserId, targetUserId);
    res.json({ data: result });
  },
);

// Public shareable post detail (quote or session, only if isPosted === true)
socialRouter.get(
  "/posts/:type/:id",
  publicExploreRateLimit,
  optionalAuth,
  async (req, res) => {
    const { type, id } = publicSocialPostParamsSchema.parse(req.params);
    const post = await getPublicSocialPost(type, id);
    res.json({ data: post });
  },
);

// Toggle post highlight/quote to public feed
socialRouter.post(
  "/highlights/:id/toggle-post",
  requireAuth,
  requireTrustedOrigin,
  postSocialPublishRateLimit,
  jsonBody,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    const { id: highlightId } = socialResourceIdParamSchema.parse(req.params);
    const input = publishHighlightPostSchema.parse(req.body ?? {});
    const result = await togglePostHighlight(userId, highlightId, input);
    res.json({ data: result });
  },
);

// Toggle post reading session to public feed
socialRouter.post(
  "/sessions/:id/toggle-post",
  requireAuth,
  requireTrustedOrigin,
  postSocialPublishRateLimit,
  jsonBody,
  async (req, res) => {
    const userId = getAuth(req).user.id;
    const { id: sessionId } = socialResourceIdParamSchema.parse(req.params);
    const input = publishSessionPostSchema.parse(req.body ?? {});
    const result = await togglePostSession(userId, sessionId, input);
    res.json({ data: result });
  },
);
