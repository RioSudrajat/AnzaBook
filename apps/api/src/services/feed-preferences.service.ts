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
  bookHighlights,
  books,
  creatorPosts,
  readingSessions,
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

type CompiledMatchGroup = {
  phrase: string;
  slug: string;
  phraseRegex: RegExp;
  requiredTokenRegexes: RegExp[];
  compactHashtagRegex: RegExp | null;
};

export type TopicMatchProfile = {
  phrase: string;
  slug: string;
  sqlTagVariants: string[];
  groups: CompiledMatchGroup[];
};

export type ExtractedFeedText = {
  tagSlug: string;
  tagLower: string;
  categoriesLower: string[];
  categorySlugs: string[];
  searchableLower: string;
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

function compileTermRegex(termLower: string): RegExp {
  if (termLower.length <= 3) {
    return new RegExp(`(?<![a-z0-9])${escapeRegex(termLower)}(?![a-z0-9])`);
  }
  return new RegExp(`(?<![a-z0-9])${escapeRegex(termLower)}`);
}

function compileMatchGroup(rawPhrase: string): CompiledMatchGroup | null {
  const normalized = normalizeFeedTopicLabel(rawPhrase).toLowerCase();
  const slug = normalizeFeedTopicSlug(normalized);
  if (!normalized || !slug) return null;

  const tokens = extractRuleTerms(normalized);
  const requiredTokenRegexes =
    tokens.length > 1 ? tokens.map(compileTermRegex) : [];
  const compactSlug = slug.replace(/-/g, "");
  const compactHashtagRegex =
    compactSlug.length >= 2 ? compileTermRegex(`#${compactSlug}`) : null;

  return {
    phrase: normalized,
    slug,
    phraseRegex: compileTermRegex(normalized),
    requiredTokenRegexes,
    compactHashtagRegex,
  };
}

export function buildTopicMatchProfile(rawTopic: string): TopicMatchProfile {
  const normalizedLabel = normalizeFeedTopicLabel(rawTopic);
  const phrase = normalizedLabel.toLowerCase();
  const slug = normalizeFeedTopicSlug(normalizedLabel);

  const rawGroups = new Set<string>();
  const sqlVariants = new Set<string>();

  if (phrase) {
    rawGroups.add(phrase);
    sqlVariants.add(phrase);
  }
  if (slug) {
    sqlVariants.add(slug);
  }

  const exactCurated = CURATED_FEED_TOPICS.find(
    (topic) => topic.slug === slug || topic.label.toLowerCase() === phrase,
  );
  if (exactCurated) {
    rawGroups.add(exactCurated.label.toLowerCase());
    sqlVariants.add(exactCurated.label.toLowerCase());
    sqlVariants.add(exactCurated.slug);
    for (const syn of exactCurated.synonyms) {
      const synLower = syn.toLowerCase();
      rawGroups.add(synLower);
      sqlVariants.add(synLower);
      const synSlug = normalizeFeedTopicSlug(synLower);
      if (synSlug) sqlVariants.add(synSlug);
    }
  } else {
    // If custom topic is an explicit synonym of a curated topic (e.g. "tech"),
    // include the curated topic's canonical label without pulling unrelated sibling synonyms.
    const parentCurated = findCuratedFeedTopic(normalizedLabel);
    if (parentCurated) {
      rawGroups.add(parentCurated.label.toLowerCase());
      sqlVariants.add(parentCurated.label.toLowerCase());
      sqlVariants.add(parentCurated.slug);
    }
  }

  const groups: CompiledMatchGroup[] = [];
  const seenSlugs = new Set<string>();
  for (const entry of rawGroups) {
    const compiled = compileMatchGroup(entry);
    if (compiled && !seenSlugs.has(compiled.slug)) {
      seenSlugs.add(compiled.slug);
      groups.push(compiled);
    }
  }

  return {
    phrase,
    slug,
    sqlTagVariants: [...sqlVariants].filter(Boolean),
    groups,
  };
}

export function buildRuleMatchProfile(rule: ActiveFeedRule): TopicMatchProfile {
  const normalizedLabel = normalizeFeedTopicLabel(rule.topicText);
  const phrase = normalizedLabel.toLowerCase();
  const slug = normalizeFeedTopicSlug(normalizedLabel);

  const rawGroups = new Set<string>();
  if (phrase) rawGroups.add(phrase);

  const exactCurated = CURATED_FEED_TOPICS.find(
    (topic) => topic.slug === slug || topic.label.toLowerCase() === phrase,
  );
  if (exactCurated) {
    rawGroups.add(exactCurated.label.toLowerCase());
    for (const syn of exactCurated.synonyms) {
      rawGroups.add(syn.toLowerCase());
    }
  } else {
    const parentCurated = findCuratedFeedTopic(normalizedLabel);
    if (parentCurated) {
      rawGroups.add(parentCurated.label.toLowerCase());
    }
  }

  const groups: CompiledMatchGroup[] = [];
  const seenSlugs = new Set<string>();
  for (const entry of rawGroups) {
    const compiled = compileMatchGroup(entry);
    if (compiled && !seenSlugs.has(compiled.slug)) {
      seenSlugs.add(compiled.slug);
      groups.push(compiled);
    }
  }

  return {
    phrase,
    slug,
    sqlTagVariants: [...rawGroups],
    groups,
  };
}

export function extractPublicFeedText(
  item: HomeFeedItemDto,
  bookMeta?: FeedBookMeta,
): ExtractedFeedText {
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

    // Anti-paywall-oracle & Workers CPU guard: never inspect paid bodyText or 60 KB article bodies.
    const allowedBody =
      cp.accessTier === "free" && cp.postType === "note" ? cp.bodyText : "";
    const parts = [
      cp.topicTag ?? "",
      cp.title ?? "",
      cp.excerpt ?? "",
      cp.quoteText ?? "",
      cp.quotedBook?.title ?? "",
      allowedBody,
      ...categories,
    ];

    const categoriesLower = categories
      .map((c) => c.trim().toLowerCase())
      .filter(Boolean);

    return {
      tagSlug,
      tagLower,
      categoriesLower,
      categorySlugs: categoriesLower
        .map((c) => normalizeFeedTopicSlug(c))
        .filter(Boolean),
      searchableLower: parts.join(" ").toLowerCase(),
    };
  }

  const post = item.post;
  const postBookGenres = post.book?.genres ?? [];
  const allCategories = [...categories, ...postBookGenres];
  const parts = [post.content ?? "", post.book?.title ?? "", ...allCategories];
  const categoriesLower = allCategories
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);

  return {
    tagSlug: "",
    tagLower: "",
    categoriesLower,
    categorySlugs: categoriesLower
      .map((c) => normalizeFeedTopicSlug(c))
      .filter(Boolean),
    searchableLower: parts.join(" ").toLowerCase(),
  };
}

export function matchesExtractedFeedText(
  fields: ExtractedFeedText,
  profile: TopicMatchProfile,
): { matched: boolean; exactTagMatch: boolean } {
  if (profile.groups.length === 0) {
    return { matched: false, exactTagMatch: false };
  }

  for (const group of profile.groups) {
    if (
      (fields.tagSlug && fields.tagSlug === group.slug) ||
      (fields.tagLower && fields.tagLower === group.phrase)
    ) {
      return { matched: true, exactTagMatch: true };
    }
  }

  for (const group of profile.groups) {
    if (
      fields.categorySlugs.includes(group.slug) ||
      fields.categoriesLower.includes(group.phrase)
    ) {
      return { matched: true, exactTagMatch: false };
    }
  }

  for (const group of profile.groups) {
    if (group.phraseRegex.test(fields.searchableLower)) {
      return { matched: true, exactTagMatch: false };
    }
    if (
      group.compactHashtagRegex &&
      group.compactHashtagRegex.test(fields.searchableLower)
    ) {
      return { matched: true, exactTagMatch: false };
    }
    // Multi-word phrase matches only when ALL non-trivial tokens appear (AND),
    // preventing e.g. "spoiler novel" from matching unrelated "novel" posts.
    if (
      group.requiredTokenRegexes.length > 1 &&
      group.requiredTokenRegexes.every((rx) => rx.test(fields.searchableLower))
    ) {
      return { matched: true, exactTagMatch: false };
    }
  }

  return { matched: false, exactTagMatch: false };
}

export function itemMatchesTopicProfile(
  item: HomeFeedItemDto,
  bookMeta: FeedBookMeta | undefined,
  profile: TopicMatchProfile,
): { matched: boolean; exactTagMatch: boolean } {
  return matchesExtractedFeedText(
    extractPublicFeedText(item, bookMeta),
    profile,
  );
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
  extractedText?: ExtractedFeedText;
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

  const hasTextProfiles =
    boostProfiles.length > 0 ||
    muteProfiles.length > 0 ||
    pinnedProfiles.length > 0;
  const fields = hasTextProfiles
    ? (params.extractedText ?? extractPublicFeedText(item, bookMeta))
    : null;

  let boostScore = 0;
  if (fields) {
    for (const profile of boostProfiles) {
      if (matchesExtractedFeedText(fields, profile).matched) {
        boostScore += 28;
        if (boostScore >= 42) {
          boostScore = 42;
          break;
        }
      }
    }
  }

  let mutePenalty = 0;
  if (fields) {
    for (const profile of muteProfiles) {
      if (matchesExtractedFeedText(fields, profile).matched) {
        mutePenalty = -60;
        break;
      }
    }
  }

  let pinScore = 0;
  if (fields && mutePenalty === 0) {
    for (const profile of pinnedProfiles) {
      if (matchesExtractedFeedText(fields, profile).matched) {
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

    // Flush deferred items once a different author breaks the streak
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
    // Serialize concurrent pin mutations per user so the 12-pin cap is race-safe.
    await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, userId))
      .for("update");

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
    await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, userId))
      .for("update");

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
  const lowerPhrase = topicText.toLowerCase();
  const slug = normalizeFeedTopicSlug(topicText);

  const termSet = new Set<string>();
  if (lowerPhrase) termSet.add(lowerPhrase);

  const curated = findCuratedFeedTopic(topicText);
  if (curated) {
    termSet.add(curated.label.toLowerCase());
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
    // Serialize concurrent rule inserts per user so the 20-rule cap is race-safe.
    await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, userId))
      .for("update");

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
  const [
    postTagRows,
    linkedPostBookRows,
    quoteBookRows,
    sessionBookRows,
    bookRows,
  ] = await Promise.all([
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
      .from(creatorPosts)
      .innerJoin(user, eq(creatorPosts.authorUserId, user.id))
      .innerJoin(books, eq(creatorPosts.quotedBookId, books.id))
      .where(
        and(
          eq(creatorPosts.status, "published"),
          isNull(creatorPosts.moderatedAt),
          isNull(creatorPosts.topicTag),
          eq(books.isArchived, false),
          or(isNull(user.banned), eq(user.banned, false)),
        ),
      )
      .limit(300),
    db
      .select({
        categories: books.categories,
        genres: books.genres,
      })
      .from(bookHighlights)
      .innerJoin(user, eq(bookHighlights.userId, user.id))
      .innerJoin(books, eq(bookHighlights.bookId, books.id))
      .where(
        and(
          eq(bookHighlights.isPosted, true),
          isNull(bookHighlights.moderatedAt),
          eq(books.isArchived, false),
          or(isNull(user.banned), eq(user.banned, false)),
        ),
      )
      .limit(300),
    db
      .select({
        categories: books.categories,
        genres: books.genres,
      })
      .from(readingSessions)
      .innerJoin(user, eq(readingSessions.userId, user.id))
      .innerJoin(books, eq(readingSessions.bookId, books.id))
      .where(
        and(
          eq(readingSessions.isPosted, true),
          isNull(readingSessions.moderatedAt),
          eq(books.isArchived, false),
          or(isNull(user.banned), eq(user.banned, false)),
        ),
      )
      .limit(300),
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

  const recordFeedPostTags = (
    categories: string[] | null,
    genres: string[] | null,
  ) => {
    const rawTags = [...(categories ?? []), ...(genres ?? [])];
    const seen = new Set<string>();
    for (const raw of rawTags) {
      const label = normalizeFeedTopicLabel(raw);
      const slug = normalizeFeedTopicSlug(label);
      if (!label || !slug) continue;
      const curated = findCuratedFeedTopic(label);
      const canonicalSlug = curated ? curated.slug : slug;
      if (seen.has(canonicalSlug)) continue;
      seen.add(canonicalSlug);

      if (curated) {
        curatedStats.get(curated.slug)!.postCount += 1;
      } else {
        const existing = liveMap.get(slug);
        if (existing) {
          existing.postCount += 1;
        } else {
          liveMap.set(slug, {
            slug,
            label,
            postCount: 1,
            bookCount: 0,
          });
        }
      }
    }
  };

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

  for (const row of [
    ...linkedPostBookRows,
    ...quoteBookRows,
    ...sessionBookRows,
  ]) {
    recordFeedPostTags(row.categories, row.genres);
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
      if (topic.postCount <= 0) return false;
      if (!qLower) return true;
      return (
        topic.label.toLowerCase().includes(qLower) ||
        topic.slug.includes(qSlug || qLower)
      );
    })
    .sort(
      (a, b) =>
        b.postCount - a.postCount || a.label.localeCompare(b.label, "id"),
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
