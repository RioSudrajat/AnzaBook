import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { listBooksQuerySchema } from "@starter/shared/validators/books";
import {
  exploreOverviewQuerySchema,
  followingActivityQuerySchema,
  markFollowingSeenSchema,
  searchSuggestQuerySchema,
  unifiedExploreQuerySchema,
} from "@starter/shared/validators/discovery";

describe("discovery validators", () => {
  it("validates followingActivityQuerySchema bounds and defaults", () => {
    expect(followingActivityQuerySchema.parse({})).toEqual({ limit: 12 });
    expect(followingActivityQuerySchema.parse({ limit: "8" })).toEqual({
      limit: 8,
    });
    expect(() => followingActivityQuerySchema.parse({ limit: 0 })).toThrow();
    expect(() => followingActivityQuerySchema.parse({ limit: 50 })).toThrow();
    expect(() =>
      followingActivityQuerySchema.parse({ limit: 8, extra: "nope" }),
    ).toThrow();
  });

  it("enforces UUID entityId for publisher/community and allows text IDs for user in markFollowingSeenSchema", () => {
    const validUuid = "11111111-2222-4333-8444-555555555555";
    expect(
      markFollowingSeenSchema.parse({
        entityType: "user",
        entityId: "user_text_id_123",
      }),
    ).toEqual({ entityType: "user", entityId: "user_text_id_123" });

    expect(
      markFollowingSeenSchema.parse({
        entityType: "publisher",
        entityId: validUuid,
      }),
    ).toEqual({ entityType: "publisher", entityId: validUuid });

    expect(() =>
      markFollowingSeenSchema.parse({
        entityType: "publisher",
        entityId: "not-a-uuid",
      }),
    ).toThrow();

    expect(() =>
      markFollowingSeenSchema.parse({
        entityType: "community",
        entityId: "bad-id",
      }),
    ).toThrow();

    expect(() =>
      markFollowingSeenSchema.parse({
        entityType: "user",
        entityId: "ok",
        unknownKey: true,
      }),
    ).toThrow();
  });

  it("trims and bounds searchSuggestQuerySchema", () => {
    expect(searchSuggestQuerySchema.parse({ q: "  filsafat  " })).toEqual({
      q: "filsafat",
    });
    expect(() => searchSuggestQuerySchema.parse({ q: "   " })).toThrow();
    expect(() =>
      searchSuggestQuerySchema.parse({ q: "a".repeat(81) }),
    ).toThrow();
  });

  it("defaults sort, normalizes empty strings, and validates scope/topic in unifiedExploreQuerySchema", () => {
    expect(unifiedExploreQuerySchema.parse({})).toEqual({
      q: undefined,
      category: undefined,
      topic: undefined,
      sort: "top",
      scope: undefined,
    });

    expect(
      unifiedExploreQuerySchema.parse({
        q: "   ",
        category: "",
        topic: "  Filsafat  ",
        scope: "articles",
      }),
    ).toEqual({
      q: undefined,
      category: undefined,
      topic: "Filsafat",
      sort: "top",
      scope: "articles",
    });

    expect(() =>
      unifiedExploreQuerySchema.parse({ q: "x".repeat(121) }),
    ).toThrow();
    expect(() =>
      unifiedExploreQuerySchema.parse({ scope: "invalid" }),
    ).toThrow();
  });

  it("validates exploreOverviewQuerySchema defaults and filters", () => {
    expect(exploreOverviewQuerySchema.parse({})).toEqual({
      category: undefined,
      language: undefined,
      accessTier: "all",
    });
    expect(
      exploreOverviewQuerySchema.parse({
        category: " Filsafat ",
        language: "id",
        accessTier: "free",
      }),
    ).toEqual({
      category: "Filsafat",
      language: "id",
      accessTier: "free",
    });
    expect(() =>
      exploreOverviewQuerySchema.parse({ language: "fr" }),
    ).toThrow();
  });

  it("supports topic filter in listBooksQuerySchema and prevents double-stringify in markFollowingSeenApi", () => {
    expect(listBooksQuerySchema.parse({ topic: "Filsafat" })).toMatchObject({
      topic: "Filsafat",
    });

    const webApiSource = readFileSync(
      resolve(process.cwd(), "../web/src/features/discovery/api.ts"),
      "utf8",
    );
    expect(webApiSource).not.toMatch(/body:\s*JSON\.stringify\(/);
  });
});
