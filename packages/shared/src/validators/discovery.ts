import { z } from "zod";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function optionalTrimmedString(maxLen: number) {
  return z.preprocess((value) => {
    if (typeof value !== "string") return value;
    const trimmed = value.trim();
    return trimmed.length === 0 ? undefined : trimmed;
  }, z.string().max(maxLen).optional());
}

export const discoveryEntityTypeSchema = z.enum([
  "user",
  "publisher",
  "community",
]);

export const exploreScopeSchema = z.enum([
  "top",
  "latest",
  "posts",
  "books",
  "articles",
  "groups",
  "people",
]);

export const followingActivityQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(30).default(12),
  })
  .strict();

export const markFollowingSeenSchema = z
  .object({
    entityType: discoveryEntityTypeSchema,
    entityId: z.string().trim().min(1).max(128),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.entityType !== "user" && !UUID_REGEX.test(data.entityId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["entityId"],
        message: "Format ID entitas tidak valid.",
      });
    }
  });

export const searchSuggestQuerySchema = z
  .object({
    q: z.string().trim().min(1).max(80),
  })
  .strict();

export const trendingTopicsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(12).default(6),
  })
  .strict();

export const unifiedExploreQuerySchema = z
  .object({
    q: optionalTrimmedString(120),
    category: optionalTrimmedString(64),
    topic: optionalTrimmedString(64),
    sort: z.enum(["top", "latest"]).default("top"),
    scope: exploreScopeSchema.optional(),
  })
  .strict();

export const exploreOverviewQuerySchema = z
  .object({
    category: optionalTrimmedString(64),
    language: z.preprocess(
      (value) => {
        if (typeof value !== "string") return value;
        const trimmed = value.trim().toLowerCase();
        return trimmed.length === 0 || trimmed === "all" ? undefined : trimmed;
      },
      z.enum(["id", "en"]).optional(),
    ),
    accessTier: z.enum(["all", "free", "premium"]).default("all"),
  })
  .strict();

export type DiscoveryEntityType = z.infer<typeof discoveryEntityTypeSchema>;
export type ExploreScope = z.infer<typeof exploreScopeSchema>;
export type FollowingActivityQuery = z.infer<
  typeof followingActivityQuerySchema
>;
export type MarkFollowingSeenInput = z.infer<typeof markFollowingSeenSchema>;
export type SearchSuggestQuery = z.infer<typeof searchSuggestQuerySchema>;
export type TrendingTopicsQuery = z.infer<typeof trendingTopicsQuerySchema>;
export type UnifiedExploreQuery = z.infer<typeof unifiedExploreQuerySchema>;
export type ExploreOverviewQuery = z.infer<typeof exploreOverviewQuerySchema>;
