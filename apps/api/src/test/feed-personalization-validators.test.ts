import { describe, expect, it } from "vitest";
import {
  CURATED_FEED_TOPICS,
  extractRuleTerms,
  findCuratedFeedTopic,
  normalizeFeedTopicLabel,
  normalizeFeedTopicSlug,
} from "@starter/shared/feed-topics";
import {
  createFeedRuleSchema,
  feedTopicsQuerySchema,
  homeFeedQuerySchema,
  pinFeedTopicSchema,
  reorderFeedPinsSchema,
} from "@starter/shared/validators/creator";

describe("feed personalization shared registry & validators", () => {
  it("normalizes topic labels, slugs, and rule terms cleanly and safely", () => {
    expect(normalizeFeedTopicLabel("  #Tech_Startup!!  ")).toBe(
      "Tech_Startup!!",
    );
    expect(normalizeFeedTopicLabel("  ###   Filsafat   Modern  ")).toBe(
      "Filsafat Modern",
    );
    expect(normalizeFeedTopicSlug("  #Startup & Bisnis  ")).toBe(
      "startup-bisnis",
    );
    expect(normalizeFeedTopicSlug("  %AI_Idea%  ")).toBe("ai-idea");
    expect(normalizeFeedTopicSlug("   ###   ")).toBe("");

    expect(extractRuleTerms("  #Teknologi AI & Startup_2026  ")).toEqual([
      "teknologi",
      "ai",
      "startup_2026",
    ]);
    expect(extractRuleTerms("a b  filsafat  stoik")).toEqual([
      "filsafat",
      "stoik",
    ]);
  });

  it("includes literacy and general curated topics searchable by label or synonym", () => {
    expect(CURATED_FEED_TOPICS.length).toBeGreaterThanOrEqual(12);
    expect(findCuratedFeedTopic("tech")?.slug).toBe("teknologi");
    expect(findCuratedFeedTopic("startup")?.slug).toBe("startup-bisnis");
    expect(findCuratedFeedTopic("filsafat")?.slug).toBe("filsafat");
    expect(findCuratedFeedTopic("idea")?.slug).toBe("gagasan-esai");
  });

  it("validates homeFeedQuerySchema modes, topic requirement, and asOf timestamp", () => {
    expect(homeFeedQuerySchema.parse({})).toEqual({
      mode: "for_you",
      topic: undefined,
      asOf: undefined,
      limit: 15,
      offset: 0,
      cursor: undefined,
    });

    expect(
      homeFeedQuerySchema.parse({
        mode: "topic",
        topic: "  #Teknologi  ",
        limit: "12",
      }),
    ).toMatchObject({
      mode: "topic",
      topic: "Teknologi",
      limit: 12,
    });

    // mode=topic requires a non-empty alphanumeric topic (min 2 chars)
    expect(() =>
      homeFeedQuerySchema.parse({ mode: "topic", topic: "   " }),
    ).toThrow();
    expect(() => homeFeedQuerySchema.parse({ mode: "topic" })).toThrow();
    expect(() =>
      homeFeedQuerySchema.parse({ mode: "topic", topic: "!" }),
    ).toThrow();
    expect(() =>
      homeFeedQuerySchema.parse({ mode: "topic", topic: "!!!" }),
    ).toThrow();

    // unknown mode or extra fields rejected
    expect(() => homeFeedQuerySchema.parse({ mode: "invalid" })).toThrow();
    expect(() =>
      homeFeedQuerySchema.parse({ mode: "for_you", extra: "bad" }),
    ).toThrow();
  });

  it("validates pinFeedTopicSchema, reorderFeedPinsSchema, createFeedRuleSchema, and feedTopicsQuerySchema", () => {
    expect(pinFeedTopicSchema.parse({ label: "  #Startup  " })).toEqual({
      label: "Startup",
      iconKey: undefined,
    });
    expect(() => pinFeedTopicSchema.parse({ label: "   ###  " })).toThrow();
    expect(() => pinFeedTopicSchema.parse({ label: "a".repeat(65) })).toThrow();

    expect(
      reorderFeedPinsSchema.parse({ slugs: ["teknologi", "filsafat"] }),
    ).toEqual({ slugs: ["teknologi", "filsafat"] });
    expect(() => reorderFeedPinsSchema.parse({ slugs: [] })).toThrow();

    expect(
      createFeedRuleSchema.parse({
        action: "boost",
        topicText: "  Teknologi AI  ",
        durationDays: 7,
      }),
    ).toEqual({
      action: "boost",
      topicText: "Teknologi AI",
      durationDays: 7,
    });

    expect(
      createFeedRuleSchema.parse({
        action: "mute",
        topicText: "spoiler",
        durationDays: null,
      }),
    ).toEqual({
      action: "mute",
      topicText: "spoiler",
      durationDays: null,
    });

    expect(() =>
      createFeedRuleSchema.parse({
        action: "boost",
        topicText: "ok",
        durationDays: 14,
      }),
    ).toThrow();

    expect(() =>
      createFeedRuleSchema.parse({
        action: "mute",
        topicText: "!!!",
        durationDays: 7,
      }),
    ).toThrow();

    expect(feedTopicsQuerySchema.parse({ q: "  startup  " })).toEqual({
      q: "startup",
    });
    expect(feedTopicsQuerySchema.parse({ q: "   " })).toEqual({
      q: undefined,
    });
  });
});
