import {
  and,
  asc,
  desc,
  eq,
  gt,
  isNotNull,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import {
  CURATED_FEED_TOPICS,
  MAX_FEED_RULES,
  MAX_PINNED_TIMELINES,
  extractRuleTerms,
  findCuratedFeedTopic,
  normalizeFeedTopicLabel,
  normalizeFeedTopicSlug,
  type FeedTopicIconKey,
} from "@starter/shared/feed-topics";
import type {
  FeedPreferencesDto,
  FeedRuleDto,
  FeedTopicOptionDto,
  FeedTopicsDirectoryDto,
  HomeFeedItemDto,
  PinnedTimelineDto,
} from "@starter/shared/types";
import type {
  CreateFeedRuleInput,
  FeedTopicsQuery,
  PinFeedTopicInput,
  ReorderFeedPinsInput,
} from "@starter/shared/validators/creator";
import { db } from "../db";
import {
  books,
  creatorPosts,
  user,
  userFeedRules,
  userPinnedTimelines,
} from "../db/schema";
import { HttpError } from "../lib/http-error";

const DAY_MS = 86_400_000;

export type FeedBookMeta = {
  categories: string[];
  genres: string[];
  publisherId: string | null;
};

export type ActiveFeedRule = {
  id: string;
  action: "boost" | "mute";
  topicText: string;
  normalizedTerms: string[];
};

export type TopicMatchProfile = {
  phrase: string;
  slug: string;
  terms: string[];
};

function toPinnedTimelineDto(
  row: typeof userPinnedTimelines.$inferSelect,
): PinnedTimelineDto {
  return {
    id: row.id,
    topicSlug: row.topicSlug,
    topicLabel: row.topicLabel,
    iconKey: row.iconKey ?? "hash",
    position: row.position,
    createdAt: row.createdAt.toISOString(),
  };
}

function toFeedRuleDto(row: typeof userFeedRules.$inferSelect): FeedRuleDto {
  const durationDays =
    row.durationDays === 7 || row.durationDays === 30 ? row.durationDays : null;
  return {
    id: row.id,
    action: row.action,
    topicText: row.topicText,
    durationDays,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function escapeRegex(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function textMatchesTerm(haystackLower: string, termLower: string): boolean {
  if (!termLower || !haystackLower) return false;
  if (termLower.length <= 3) {
    const pattern = new RegExp(
      `(?<![a-z0-9])${escapeRegex(termLower)}(?![a-z0-9])`,
    );
    return pattern.test(haystackLower);
  }
  const pattern = new RegExp(`(?<![a-z0-9])${escapeRegex(termLower)}`);
  return pattern.test(haystackLower);
}

export function buildTopicMatchProfile(rawTopic: string): TopicMatchProfile {
  const normalizedLabel = normalizeFeedTopicLabel(rawTopic);
  const phrase = normalizedLabel.toLowerCase();
  const slug = normalizeFeedTopicSlug(normalizedLabel);
  const terms = new Set<string>();

  if (phrase) terms.add(phrase);
  if (slug && slug !== phrase) terms.add(slug);

  const exactCurated = CURATED_FEED_TOPICS.find(
    (topic) => topic.slug === slug || topic.label.toLowerCase() === phrase,
  );
  if (exactCurated) {
    terms.add(exactCurated.label.toLowerCase());
    terms.add(exactCurated.slug);
    for (const syn of exactCurated.synonyms) {
      terms.add(syn.toLowerCase());
    }
  } else {
    const parentCurated = findCuratedFeedTopic(normalizedLabel);
    if (parentCurated) {
      terms.add(parentCurated.label.toLowerCase());
      terms.add(parentCurated.slug);
    }
    for (const token of extractRuleTerms(normalizedLabel)) {
      if (token.length >= 3 || token === phrase) {
        terms.add(token);
      }
    }
  }

  return {
    phrase,
    slug,
    terms: [...terms].filter(Boolean),
  };
}

export function buildRuleMatchProfile(rule: ActiveFeedRule): TopicMatchProfile {
  const phrase = normalizeFeedTopicLabel(rule.topicText).toLowerCase();
  const slug = normalizeFeedTopicSlug(rule.topicText);
  const terms = new Set<string>();
  if (phrase) terms.add(phrase);
  if (slug) terms.add(slug);
  for (const term of rule.normalizedTerms) {
    const cleaned = term.trim().toLowerCase();
    if (cleaned) terms.add(cleaned);
  }
  return {
    phrase,
    slug,
    terms: [...terms],
  };
}

function collectPublicSearchText(
  item: HomeFeedItemDto,
  bookMeta?: FeedBookMeta,
): {
  tagSlug: string;
  tagLower: string;
  categoriesLower: string[];
  searchableLower: string;
} {
  const categories = [
    ...(bookMeta?.categories ?? []),
    ...(bookMeta?.genres ?? []),
  ];

  if (item.kind === "note" || item.kind === "article") {
    const cp = item.creatorPost;
    const tagNormalized = cp.topicTag
      ? normalizeFeedTopicLabel(cp.topicTag)
      : "";
    const tagLower = tagNormalized.toLowerCase();
    const tagSlug = tagNormalized ? normalizeFeedTopicSlug(tagNormalized) : "";

    // Anti-paywall-oracle: never inspect bodyText on paid creator posts.
    const allowedBody = cp.accessTier === "free" ? cp.bodyText : "";
    const parts = [
      cp.topicTag ?? "",
      cp.title ?? "",
      cp.excerpt ?? "",
      cp.quoteText ?? "",
      cp.quotedBook?.title ?? "",
      allowedBody,
      ...categories,
    ];

    return {
      tagSlug,
      tagLower,
      categoriesLower: categories
        .map((c) => c.trim().toLowerCase())
        .filter(Boolean),
      searchableLower: parts.join(" ").toLowerCase(),
    };
  }

  const post = item.post;
  const postBookGenres = post.book?.genres ?? [];
  const allCategories = [...categories, ...postBookGenres];
  const parts = [post.content ?? "", post.book?.title ?? "", ...allCategories];

  return {
    tagSlug: "",
    tagLower: "",
    categoriesLower: allCategories
      .map((c) => c.trim().toLowerCase())
      .filter(Boolean),
    searchableLower: parts.join(" ").toLowerCase(),
  };
}

export function itemMatchesTopicProfile(
  item: HomeFeedItemDto,
  bookMeta: FeedBookMeta | undefined,
  profile: TopicMatchProfile,
): { matched: boolean; exactTagMatch: boolean } {
  if (!profile.phrase && profile.terms.length === 0) {
    return { matched: false, exactTagMatch: false };
  }

  const fields = collectPublicSearchText(item, bookMeta);

  const exactTagMatch =
    Boolean(
      fields.tagSlug && profile.slug && fields.tagSlug === profile.slug,
    ) ||
    Boolean(
      fields.tagLower && profile.phrase && fields.tagLower === profile.phrase,
    ) ||
    Boolean(
      fields.tagLower &&
      profile.terms.some(
        (term) =>
          term === fields.tagLower ||
          normalizeFeedTopicSlug(term) === fields.tagSlug,
      ),
    );

  if (exactTagMatch) {
    return { matched: true, exactTagMatch: true };
  }

  for (const cat of fields.categoriesLower) {
    const catSlug = normalizeFeedTopicSlug(cat);
    if (
      (profile.slug && catSlug === profile.slug) ||
      (profile.phrase && cat === profile.phrase) ||
      profile.terms.some(
        (term) =>
          term === cat || (catSlug && normalizeFeedTopicSlug(term) === catSlug),
      )
    ) {
      return { matched: true, exactTagMatch: false };
    }
  }

  if (
    profile.phrase &&
    textMatchesTerm(fields.searchableLower, profile.phrase)
  ) {
    return { matched: true, exactTagMatch: false };
  }

  // Match hashtags like #startup or #teknologi even when slug has hyphens removed
  if (profile.slug) {
    const compactSlug = profile.slug.replace(/-/g, "");
    if (
      compactSlug.length >= 2 &&
      textMatchesTerm(fields.searchableLower, `#${compactSlug}`)
    ) {
      return { matched: true, exactTagMatch: false };
    }
  }

  for (const term of profile.terms) {
    if (textMatchesTerm(fields.searchableLower, term)) {
      return { matched: true, exactTagMatch: false };
    }
  }

  return { matched: false, exactTagMatch: false };
}

export function getHomeFeedItemAuthorId(item: HomeFeedItemDto): string {
  if (item.kind === "note" || item.kind === "article") {
    return item.creatorPost.author.id;
  }
  return item.post.author.id;
}

export function getHomeFeedItemBookId(item: HomeFeedItemDto): string | null {
  if (item.kind === "note" || item.kind === "article") {
    return item.creatorPost.quotedBook?.id ?? null;
  }
  return item.post.book?.id ?? null;
}

export function scoreForYouFeedItem(params: {
  item: HomeFeedItemDto;
  bookMeta?: FeedBookMeta;
  asOfMs: number;
  followedUserIds: Set<string>;
  followedPublisherIds: Set<string>;
  boostProfiles: TopicMatchProfile[];
  muteProfiles: TopicMatchProfile[];
  pinnedProfiles: TopicMatchProfile[];
}): number {
  const {
    item,
    bookMeta,
    asOfMs,
    followedUserIds,
    followedPublisherIds,
    boostProfiles,
    muteProfiles,
    pinnedProfiles,
  } = params;

  const itemMs = new Date(item.publishedAt).getTime();
  const ageHours = Math.max(0, (asOfMs - itemMs) / 3_600_000);
  const recencyScore = 40 / Math.pow(1 + ageHours / 18, 0.85);

  const likeCount =
    item.kind === "note" || item.kind === "article"
      ? item.creatorPost.likeCount
      : (item.likeCount ?? 0);
  const commentCount =
    item.kind === "note" || item.kind === "article"
      ? item.creatorPost.commentCount
      : (item.commentCount ?? 0);
  const repostCount =
    item.kind === "note" || item.kind === "article"
      ? item.creatorPost.repostCount
      : 0;
  const interactionScore = Math.min(
    18,
    4 * Math.log1p(likeCount + 2 * commentCount + 2 * repostCount),
  );

  const authorId = getHomeFeedItemAuthorId(item);
  const isFollowed =
    followedUserIds.has(authorId) ||
    Boolean(
      bookMeta?.publisherId && followedPublisherIds.has(bookMeta.publisherId),
    );
  const relationScore = isFollowed ? 14 : 0;

  let boostScore = 0;
  for (const profile of boostProfiles) {
    if (itemMatchesTopicProfile(item, bookMeta, profile).matched) {
      boostScore += 28;
      if (boostScore >= 42) {
        boostScore = 42;
        break;
      }
    }
  }

  let mutePenalty = 0;
  for (const profile of muteProfiles) {
    if (itemMatchesTopicProfile(item, bookMeta, profile).matched) {
      mutePenalty = -60;
      break;
    }
  }

  let pinScore = 0;
  if (mutePenalty === 0) {
    for (const profile of pinnedProfiles) {
      if (itemMatchesTopicProfile(item, bookMeta, profile).matched) {
        pinScore = 10;
        break;
      }
    }
  }

  return (
    recencyScore +
    interactionScore +
    relationScore +
    boostScore +
    mutePenalty +
    pinScore
  );
}

export function applyAuthorDiversityDamping<T>(
  sortedItems: T[],
  getAuthorId: (item: T) => string,
  maxConsecutive = 2,
): T[] {
  const result: T[] = [];
  const deferred: T[] = [];

  const wouldViolateStreak = (candidate: T): boolean => {
    if (result.length < maxConsecutive) return false;
    const candidateAuthor = getAuthorId(candidate);
    for (let i = 1; i <= maxConsecutive; i++) {
      if (getAuthorId(result[result.length - i]!) !== candidateAuthor) {
        return false;
      }
    }
    return true;
  };

  for (const item of sortedItems) {
    if (wouldViolateStreak(item)) {
      deferred.push(item);
      continue;
    }
    result.push(item);

    // Try flushing deferred items once a different author breaks the streak
    let progress = true;
    while (progress && deferred.length > 0) {
      progress = false;
      const idx = deferred.findIndex((d) => !wouldViolateStreak(d));
      if (idx >= 0) {
        result.push(deferred.splice(idx, 1)[0]!);
        progress = true;
      }
    }
  }

  if (deferred.length > 0) {
    result.push(...deferred);
  }
  return result;
}

export async function getUserFeedPreferences(
  userId: string,
  now = new Date(),
): Promise<FeedPreferencesDto> {
  const [pins, rules] = await Promise.all([
    db
      .select()
      .from(userPinnedTimelines)
      .where(eq(userPinnedTimelines.userId, userId))
      .orderBy(
        asc(userPinnedTimelines.position),
        asc(userPinnedTimelines.createdAt),
      ),
    db
      .select()
      .from(userFeedRules)
      .where(
        and(
          eq(userFeedRules.userId, userId),
          or(isNull(userFeedRules.expiresAt), gt(userFeedRules.expiresAt, now)),
        ),
      )
      .orderBy(desc(userFeedRules.createdAt)),
  ]);

  return {
    pinnedTimelines: pins.map(toPinnedTimelineDto),
    rules: rules.map(toFeedRuleDto),
  };
}

export async function getActiveFeedSignalsForUser(
  userId: string,
  asOf: Date,
): Promise<{
  pinnedTimelines: PinnedTimelineDto[];
  rules: ActiveFeedRule[];
}> {
  const [pins, rules] = await Promise.all([
    db
      .select()
      .from(userPinnedTimelines)
      .where(eq(userPinnedTimelines.userId, userId))
      .orderBy(
        asc(userPinnedTimelines.position),
        asc(userPinnedTimelines.createdAt),
      ),
    db
      .select()
      .from(userFeedRules)
      .where(
        and(
          eq(userFeedRules.userId, userId),
          or(
            isNull(userFeedRules.expiresAt),
            gt(userFeedRules.expiresAt, asOf),
          ),
        ),
      )
      .orderBy(desc(userFeedRules.createdAt)),
  ]);

  return {
    pinnedTimelines: pins.map(toPinnedTimelineDto),
    rules: rules.map((r) => ({
      id: r.id,
      action: r.action,
      topicText: r.topicText,
      normalizedTerms: r.normalizedTerms ?? [],
    })),
  };
}

export async function pinFeedTopic(
  userId: string,
  input: PinFeedTopicInput,
): Promise<{ pin: PinnedTimelineDto; created: boolean }> {
  const topicLabel = normalizeFeedTopicLabel(input.label);
  const topicSlug = normalizeFeedTopicSlug(topicLabel);
  const curated = findCuratedFeedTopic(topicLabel);
  const resolvedIconKey: FeedTopicIconKey =
    input.iconKey ?? curated?.iconKey ?? "hash";

  return db.transaction(async (tx) => {
    const existingRows = await tx
      .select()
      .from(userPinnedTimelines)
      .where(eq(userPinnedTimelines.userId, userId))
      .orderBy(
        asc(userPinnedTimelines.position),
        asc(userPinnedTimelines.createdAt),
      );

    const alreadyPinned = existingRows.find(
      (row) => row.topicSlug === topicSlug,
    );
    if (alreadyPinned) {
      return { pin: toPinnedTimelineDto(alreadyPinned), created: false };
    }

    if (existingRows.length >= MAX_PINNED_TIMELINES) {
      throw new HttpError(
        400,
        "FEED_PIN_LIMIT_REACHED",
        `Maksimal ${MAX_PINNED_TIMELINES} topik dapat disematkan di linimasa.`,
      );
    }

    const nextPosition =
      existingRows.length > 0
        ? Math.max(...existingRows.map((r) => r.position)) + 1
        : 0;

    const [inserted] = await tx
      .insert(userPinnedTimelines)
      .values({
        userId,
        topicSlug,
        topicLabel,
        iconKey: resolvedIconKey,
        position: nextPosition,
      })
      .onConflictDoNothing()
      .returning();

    if (inserted) {
      return { pin: toPinnedTimelineDto(inserted), created: true };
    }

    const [fallback] = await tx
      .select()
      .from(userPinnedTimelines)
      .where(
        and(
          eq(userPinnedTimelines.userId, userId),
          eq(userPinnedTimelines.topicSlug, topicSlug),
        ),
      )
      .limit(1);

    return { pin: toPinnedTimelineDto(fallback!), created: false };
  });
}

export async function unpinFeedTopic(
  userId: string,
  topicSlug: string,
): Promise<void> {
  const deleted = await db
    .delete(userPinnedTimelines)
    .where(
      and(
        eq(userPinnedTimelines.userId, userId),
        eq(userPinnedTimelines.topicSlug, topicSlug),
      ),
    )
    .returning({ id: userPinnedTimelines.id });

  if (deleted.length === 0) {
    throw new HttpError(
      404,
      "FEED_PIN_NOT_FOUND",
      "Topik tersemat tidak ditemukan.",
    );
  }
}

export async function reorderFeedPins(
  userId: string,
  input: ReorderFeedPinsInput,
): Promise<PinnedTimelineDto[]> {
  return db.transaction(async (tx) => {
    const existingRows = await tx
      .select()
      .from(userPinnedTimelines)
      .where(eq(userPinnedTimelines.userId, userId))
      .orderBy(
        asc(userPinnedTimelines.position),
        asc(userPinnedTimelines.createdAt),
      );

    const bySlug = new Map(existingRows.map((row) => [row.topicSlug, row]));
    const orderedIds: string[] = [];
    const seen = new Set<string>();

    for (const slug of input.slugs) {
      const row = bySlug.get(slug);
      if (row && !seen.has(row.id)) {
        seen.add(row.id);
        orderedIds.push(row.id);
      }
    }

    for (const row of existingRows) {
      if (!seen.has(row.id)) {
        seen.add(row.id);
        orderedIds.push(row.id);
      }
    }

    for (let idx = 0; idx < orderedIds.length; idx++) {
      await tx
        .update(userPinnedTimelines)
        .set({ position: idx })
        .where(
          and(
            eq(userPinnedTimelines.id, orderedIds[idx]!),
            eq(userPinnedTimelines.userId, userId),
          ),
        );
    }

    const updated = await tx
      .select()
      .from(userPinnedTimelines)
      .where(eq(userPinnedTimelines.userId, userId))
      .orderBy(
        asc(userPinnedTimelines.position),
        asc(userPinnedTimelines.createdAt),
      );

    return updated.map(toPinnedTimelineDto);
  });
}

export async function createFeedRule(
  userId: string,
  input: CreateFeedRuleInput,
): Promise<FeedRuleDto> {
  const now = new Date();
  const topicText = normalizeFeedTopicLabel(input.topicText);
  const termSet = new Set<string>(extractRuleTerms(topicText));
  const lowerPhrase = topicText.toLowerCase();
  if (lowerPhrase) termSet.add(lowerPhrase);

  const curated = findCuratedFeedTopic(topicText);
  if (curated) {
    termSet.add(curated.label.toLowerCase());
    termSet.add(curated.slug);
    const slug = normalizeFeedTopicSlug(topicText);
    if (slug === curated.slug || lowerPhrase === curated.label.toLowerCase()) {
      for (const syn of curated.synonyms) {
        termSet.add(syn.toLowerCase());
      }
    }
  }

  const normalizedTerms = [...termSet].slice(0, 16);
  const durationDays = input.durationDays ?? null;
  const expiresAt =
    durationDays === 7 || durationDays === 30
      ? new Date(now.getTime() + durationDays * DAY_MS)
      : null;

  return db.transaction(async (tx) => {
    const [activeCountRow] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(userFeedRules)
      .where(
        and(
          eq(userFeedRules.userId, userId),
          or(isNull(userFeedRules.expiresAt), gt(userFeedRules.expiresAt, now)),
        ),
      );

    if ((activeCountRow?.count ?? 0) >= MAX_FEED_RULES) {
      throw new HttpError(
        400,
        "FEED_RULE_LIMIT_REACHED",
        `Maksimal ${MAX_FEED_RULES} aturan minat aktif diperbolehkan.`,
      );
    }

    const [inserted] = await tx
      .insert(userFeedRules)
      .values({
        userId,
        action: input.action,
        topicText,
        normalizedTerms,
        durationDays,
        expiresAt,
      })
      .returning();

    return toFeedRuleDto(inserted!);
  });
}

export async function deleteFeedRule(
  userId: string,
  ruleId: string,
): Promise<void> {
  const deleted = await db
    .delete(userFeedRules)
    .where(and(eq(userFeedRules.id, ruleId), eq(userFeedRules.userId, userId)))
    .returning({ id: userFeedRules.id });

  if (deleted.length === 0) {
    throw new HttpError(
      404,
      "FEED_RULE_NOT_FOUND",
      "Aturan linimasa tidak ditemukan.",
    );
  }
}

export async function listFeedTopicsDirectory(
  query: FeedTopicsQuery,
): Promise<FeedTopicsDirectoryDto> {
  const [postTagRows, bookRows] = await Promise.all([
    db
      .select({
        topicTag: creatorPosts.topicTag,
        count: sql<number>`count(*)::int`,
      })
      .from(creatorPosts)
      .innerJoin(user, eq(creatorPosts.authorUserId, user.id))
      .where(
        and(
          eq(creatorPosts.status, "published"),
          isNull(creatorPosts.moderatedAt),
          isNotNull(creatorPosts.topicTag),
          or(isNull(user.banned), eq(user.banned, false)),
        ),
      )
      .groupBy(creatorPosts.topicTag)
      .orderBy(desc(sql`count(*)`))
      .limit(120),
    db
      .select({
        categories: books.categories,
        genres: books.genres,
      })
      .from(books)
      .where(eq(books.isArchived, false)),
  ]);

  const curatedStats = new Map<
    string,
    { postCount: number; bookCount: number }
  >(CURATED_FEED_TOPICS.map((t) => [t.slug, { postCount: 0, bookCount: 0 }]));

  const liveMap = new Map<
    string,
    { slug: string; label: string; postCount: number; bookCount: number }
  >();

  for (const row of postTagRows) {
    if (!row.topicTag) continue;
    const label = normalizeFeedTopicLabel(row.topicTag);
    const slug = normalizeFeedTopicSlug(label);
    if (!label || !slug) continue;

    const curated = findCuratedFeedTopic(label);
    if (curated) {
      const stat = curatedStats.get(curated.slug)!;
      stat.postCount += row.count;
    } else {
      const existing = liveMap.get(slug);
      if (existing) {
        existing.postCount += row.count;
      } else {
        liveMap.set(slug, {
          slug,
          label,
          postCount: row.count,
          bookCount: 0,
        });
      }
    }
  }

  for (const book of bookRows) {
    const rawTags = [...(book.categories ?? []), ...(book.genres ?? [])];
    const seenSlugsForBook = new Set<string>();
    for (const raw of rawTags) {
      const label = normalizeFeedTopicLabel(raw);
      const slug = normalizeFeedTopicSlug(label);
      if (!label || !slug) continue;
      const curated = findCuratedFeedTopic(label);
      const canonicalSlug = curated ? curated.slug : slug;
      if (seenSlugsForBook.has(canonicalSlug)) continue;
      seenSlugsForBook.add(canonicalSlug);

      if (curated) {
        curatedStats.get(curated.slug)!.bookCount += 1;
      } else {
        const existing = liveMap.get(slug);
        if (existing) {
          existing.bookCount += 1;
        } else {
          liveMap.set(slug, {
            slug,
            label,
            postCount: 0,
            bookCount: 1,
          });
        }
      }
    }
  }

  const qLower = query.q?.trim().toLowerCase() ?? "";
  const qSlug = qLower ? normalizeFeedTopicSlug(qLower) : "";

  const curatedTopics: FeedTopicOptionDto[] = CURATED_FEED_TOPICS.filter(
    (topic) => {
      if (!qLower) return true;
      return (
        topic.label.toLowerCase().includes(qLower) ||
        topic.slug.includes(qSlug || qLower) ||
        topic.synonyms.some((syn) => syn.toLowerCase().includes(qLower))
      );
    },
  ).map((topic) => {
    const stats = curatedStats.get(topic.slug)!;
    return {
      slug: topic.slug,
      label: topic.label,
      iconKey: topic.iconKey,
      postCount: stats.postCount,
      bookCount: stats.bookCount,
      source: "curated",
    };
  });

  const liveTopics: FeedTopicOptionDto[] = [...liveMap.values()]
    .filter((topic) => {
      if (topic.postCount + topic.bookCount <= 0) return false;
      if (!qLower) return true;
      return (
        topic.label.toLowerCase().includes(qLower) ||
        topic.slug.includes(qSlug || qLower)
      );
    })
    .sort(
      (a, b) =>
        b.postCount + b.bookCount - (a.postCount + a.bookCount) ||
        a.label.localeCompare(b.label, "id"),
    )
    .slice(0, 30)
    .map((topic) => ({
      slug: topic.slug,
      label: topic.label,
      iconKey: "hash",
      postCount: topic.postCount,
      bookCount: topic.bookCount,
      source: "live",
    }));

  return { curatedTopics, liveTopics };
}
