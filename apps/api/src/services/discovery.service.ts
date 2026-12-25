import {
  and,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { INTERNAL_STAFF_ROLES } from "@starter/shared/permissions";
import type {
  CommunityEventSummaryDto,
  CreatorPostDto,
  ExploreOverviewDto,
  ExplorePostItemDto,
  ExploreSpotlightDto,
  ExploreUserItemDto,
  FollowingActivityItemDto,
  FollowingActivityKind,
  HomeRecommendationItemDto,
  ManagedCommunitySummaryDto,
  ManagedPublisherSummaryDto,
  SearchSuggestResponseDto,
  TrendingTopicDto,
} from "@starter/shared/types";
import type {
  ExploreOverviewQuery,
  MarkFollowingSeenInput,
} from "@starter/shared/validators/discovery";
import { db } from "../db";
import { escapeLikePattern } from "../lib/sql-utils";
import { listCategoryShelves, toBookSummary } from "./books.service";
import { listEvents } from "./events.service";
import { listPublicFeedSocialPosts } from "./social.service";
import {
  bookHighlights,
  bookReviews,
  books,
  communityCalendarFollowers,
  communityCalendars,
  communityEvents,
  creatorPosts,
  publisherFollowers,
  publishers,
  readingSessions,
  user,
  userFollows,
} from "../db/schema";
import {
  CREATOR_POST_SUMMARY_SELECT,
  getBlockedUserIds,
  hydrateCreatorPosts,
  viewerHasPaidCreatorAccess,
} from "./creator-post-hydration";

const MAX_FOLLOWS_PER_TYPE = 200;

type ActivityRow = {
  entity_type: "user" | "publisher" | "community";
  entity_id: string;
  latest_at: string | Date;
  kind: FollowingActivityKind;
};

export async function getFollowingActivity(
  viewerUserId: string,
  limit = 12,
): Promise<FollowingActivityItemDto[]> {
  const [followedUsers, followedPubs, followedComms, blockedUserIds] =
    await Promise.all([
      db
        .select({
          id: user.id,
          name: user.name,
          username: user.username,
          image: user.image,
          authorStatus: user.authorStatus,
          followCreatedAt: userFollows.createdAt,
          lastSeenAt: userFollows.lastSeenAt,
        })
        .from(userFollows)
        .innerJoin(user, eq(userFollows.followingUserId, user.id))
        .where(
          and(
            eq(userFollows.followerUserId, viewerUserId),
            or(isNull(user.banned), eq(user.banned, false)),
          ),
        )
        .orderBy(desc(userFollows.createdAt))
        .limit(MAX_FOLLOWS_PER_TYPE),
      db
        .select({
          id: publishers.id,
          name: publishers.name,
          slug: publishers.slug,
          logoUrl: publishers.logoUrl,
          verificationStatus: publishers.verificationStatus,
          followCreatedAt: publisherFollowers.createdAt,
          lastSeenAt: publisherFollowers.lastSeenAt,
        })
        .from(publisherFollowers)
        .innerJoin(
          publishers,
          eq(publisherFollowers.publisherId, publishers.id),
        )
        .where(
          and(
            eq(publisherFollowers.userId, viewerUserId),
            eq(publishers.verificationStatus, "verified"),
          ),
        )
        .orderBy(desc(publisherFollowers.createdAt))
        .limit(MAX_FOLLOWS_PER_TYPE),
      db
        .select({
          id: communityCalendars.id,
          name: communityCalendars.name,
          slug: communityCalendars.slug,
          avatarUrl: communityCalendars.avatarUrl,
          verificationStatus: communityCalendars.verificationStatus,
          followCreatedAt: communityCalendarFollowers.createdAt,
          lastSeenAt: communityCalendarFollowers.lastSeenAt,
        })
        .from(communityCalendarFollowers)
        .innerJoin(
          communityCalendars,
          eq(communityCalendarFollowers.calendarId, communityCalendars.id),
        )
        .where(
          and(
            eq(communityCalendarFollowers.userId, viewerUserId),
            eq(communityCalendars.verificationStatus, "verified"),
          ),
        )
        .orderBy(desc(communityCalendarFollowers.createdAt))
        .limit(MAX_FOLLOWS_PER_TYPE),
      getBlockedUserIds(viewerUserId),
    ]);

  const visibleUsers = followedUsers.filter((u) => !blockedUserIds.has(u.id));
  const userIds = visibleUsers.map((u) => u.id);
  const pubIds = followedPubs.map((p) => p.id);
  const commIds = followedComms.map((c) => c.id);

  if (userIds.length === 0 && pubIds.length === 0 && commIds.length === 0) {
    return [];
  }

  // Consolidate latest activity lookup across all entity types into one UNION ALL CTE
  // so a single Home page load never saturates pg.Pool (max: 10).
  const branches: ReturnType<typeof sql>[] = [];

  if (userIds.length > 0) {
    const userIdParams = sql.join(
      userIds.map((id) => sql`${id}`),
      sql`, `,
    );
    branches.push(sql`
      SELECT 'user'::text AS entity_type,
             ${creatorPosts.authorUserId}::text AS entity_id,
             COALESCE(${creatorPosts.publishedAt}, ${creatorPosts.createdAt}) AS activity_at,
             CASE WHEN ${creatorPosts.postType} = 'article' THEN 'article' ELSE 'note' END::text AS kind
      FROM ${creatorPosts}
      WHERE ${creatorPosts.authorUserId} IN (${userIdParams})
        AND ${creatorPosts.status} = 'published'
        AND ${creatorPosts.moderatedAt} IS NULL
    `);
    branches.push(sql`
      SELECT 'user'::text AS entity_type,
             ${bookHighlights.userId}::text AS entity_id,
             COALESCE(${bookHighlights.postedAt}, ${bookHighlights.createdAt}) AS activity_at,
             'quote'::text AS kind
      FROM ${bookHighlights}
      INNER JOIN ${books} ON ${books.id} = ${bookHighlights.bookId}
      WHERE ${bookHighlights.userId} IN (${userIdParams})
        AND ${bookHighlights.isPosted} = true
        AND ${bookHighlights.moderatedAt} IS NULL
        AND ${books.isArchived} = false
    `);
    branches.push(sql`
      SELECT 'user'::text AS entity_type,
             ${readingSessions.userId}::text AS entity_id,
             COALESCE(${readingSessions.postedAt}, ${readingSessions.createdAt}) AS activity_at,
             'session'::text AS kind
      FROM ${readingSessions}
      INNER JOIN ${books} ON ${books.id} = ${readingSessions.bookId}
      WHERE ${readingSessions.userId} IN (${userIdParams})
        AND ${readingSessions.isPosted} = true
        AND ${readingSessions.moderatedAt} IS NULL
        AND ${books.isArchived} = false
    `);
    branches.push(sql`
      SELECT 'user'::text AS entity_type,
             ${books.authorUserId}::text AS entity_id,
             ${books.createdAt} AS activity_at,
             'book'::text AS kind
      FROM ${books}
      WHERE ${books.authorUserId} IN (${userIdParams})
        AND ${books.isArchived} = false
    `);
  }

  if (pubIds.length > 0) {
    const pubIdParams = sql.join(
      pubIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    );
    branches.push(sql`
      SELECT 'publisher'::text AS entity_type,
             ${books.publisherId}::text AS entity_id,
             ${books.createdAt} AS activity_at,
             'book'::text AS kind
      FROM ${books}
      WHERE ${books.publisherId} IN (${pubIdParams})
        AND ${books.isArchived} = false
    `);
  }

  if (commIds.length > 0) {
    const commIdParams = sql.join(
      commIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    );
    branches.push(sql`
      SELECT 'community'::text AS entity_type,
             ${communityEvents.calendarId}::text AS entity_id,
             ${communityEvents.createdAt} AS activity_at,
             'event'::text AS kind
      FROM ${communityEvents}
      WHERE ${communityEvents.calendarId} IN (${commIdParams})
        AND ${communityEvents.status} = 'published'
        AND ${communityEvents.visibility} = 'public'
    `);
  }

  const activityMap = new Map<
    string,
    { latestAt: Date; kind: FollowingActivityKind }
  >();

  if (branches.length > 0) {
    const unionBody = sql.join(branches, sql` UNION ALL `);
    const res = await db.execute<ActivityRow>(sql`
      WITH combined AS (${unionBody}),
      ranked AS (
        SELECT entity_type, entity_id, activity_at AS latest_at, kind,
               ROW_NUMBER() OVER (PARTITION BY entity_type, entity_id ORDER BY activity_at DESC) AS rn
        FROM combined
      )
      SELECT entity_type, entity_id, latest_at, kind
      FROM ranked
      WHERE rn = 1
    `);

    for (const row of res.rows) {
      const parsedDate =
        row.latest_at instanceof Date ? row.latest_at : new Date(row.latest_at);
      if (!Number.isNaN(parsedDate.getTime())) {
        activityMap.set(`${row.entity_type}:${row.entity_id}`, {
          latestAt: parsedDate,
          kind: row.kind,
        });
      }
    }
  }

  type CandidateItem = Omit<FollowingActivityItemDto, "followerCount"> & {
    sortTimestamp: number;
  };

  const candidates: CandidateItem[] = [];

  for (const u of visibleUsers) {
    const act = activityMap.get(`user:${u.id}`) ?? null;
    const baseline = u.lastSeenAt ?? u.followCreatedAt;
    const hasUnreadUpdate = Boolean(
      act && act.latestAt.getTime() > baseline.getTime(),
    );
    candidates.push({
      entityType: "user",
      id: u.id,
      name: u.name,
      handleOrSlug: u.username || u.id,
      avatarUrl: u.image,
      isVerified: u.authorStatus === "verified",
      latestActivityAt: act ? act.latestAt.toISOString() : null,
      latestActivityKind: act ? act.kind : null,
      lastSeenAt: u.lastSeenAt ? u.lastSeenAt.toISOString() : null,
      hasUnreadUpdate,
      isFollowing: true,
      sortTimestamp: act ? act.latestAt.getTime() : u.followCreatedAt.getTime(),
    });
  }

  for (const p of followedPubs) {
    const act = activityMap.get(`publisher:${p.id}`) ?? null;
    const baseline = p.lastSeenAt ?? p.followCreatedAt;
    const hasUnreadUpdate = Boolean(
      act && act.latestAt.getTime() > baseline.getTime(),
    );
    candidates.push({
      entityType: "publisher",
      id: p.id,
      name: p.name,
      handleOrSlug: p.slug,
      avatarUrl: p.logoUrl,
      isVerified: p.verificationStatus === "verified",
      latestActivityAt: act ? act.latestAt.toISOString() : null,
      latestActivityKind: act ? act.kind : null,
      lastSeenAt: p.lastSeenAt ? p.lastSeenAt.toISOString() : null,
      hasUnreadUpdate,
      isFollowing: true,
      sortTimestamp: act ? act.latestAt.getTime() : p.followCreatedAt.getTime(),
    });
  }

  for (const c of followedComms) {
    const act = activityMap.get(`community:${c.id}`) ?? null;
    const baseline = c.lastSeenAt ?? c.followCreatedAt;
    const hasUnreadUpdate = Boolean(
      act && act.latestAt.getTime() > baseline.getTime(),
    );
    candidates.push({
      entityType: "community",
      id: c.id,
      name: c.name,
      handleOrSlug: c.slug,
      avatarUrl: c.avatarUrl,
      isVerified: c.verificationStatus === "verified",
      latestActivityAt: act ? act.latestAt.toISOString() : null,
      latestActivityKind: act ? act.kind : null,
      lastSeenAt: c.lastSeenAt ? c.lastSeenAt.toISOString() : null,
      hasUnreadUpdate,
      isFollowing: true,
      sortTimestamp: act ? act.latestAt.getTime() : c.followCreatedAt.getTime(),
    });
  }

  candidates.sort((a, b) => {
    if (a.hasUnreadUpdate !== b.hasUnreadUpdate) {
      return a.hasUnreadUpdate ? -1 : 1;
    }
    if (b.sortTimestamp !== a.sortTimestamp) {
      return b.sortTimestamp - a.sortTimestamp;
    }
    return a.name.localeCompare(b.name, "id");
  });

  const sliced = candidates.slice(0, limit);
  const finalUserIds = sliced
    .filter((i) => i.entityType === "user")
    .map((i) => i.id);
  const finalPubIds = sliced
    .filter((i) => i.entityType === "publisher")
    .map((i) => i.id);
  const finalCommIds = sliced
    .filter((i) => i.entityType === "community")
    .map((i) => i.id);

  // Fetch followerCount strictly for the final sliced rows.
  const [userCounts, pubCounts, commCounts] = await Promise.all([
    finalUserIds.length > 0
      ? db
          .select({
            id: userFollows.followingUserId,
            count: sql<number>`count(*)::int`,
          })
          .from(userFollows)
          .where(inArray(userFollows.followingUserId, finalUserIds))
          .groupBy(userFollows.followingUserId)
      : Promise.resolve([]),
    finalPubIds.length > 0
      ? db
          .select({
            id: publisherFollowers.publisherId,
            count: sql<number>`count(*)::int`,
          })
          .from(publisherFollowers)
          .where(inArray(publisherFollowers.publisherId, finalPubIds))
          .groupBy(publisherFollowers.publisherId)
      : Promise.resolve([]),
    finalCommIds.length > 0
      ? db
          .select({
            id: communityCalendarFollowers.calendarId,
            count: sql<number>`count(*)::int`,
          })
          .from(communityCalendarFollowers)
          .where(inArray(communityCalendarFollowers.calendarId, finalCommIds))
          .groupBy(communityCalendarFollowers.calendarId)
      : Promise.resolve([]),
  ]);

  const countMap = new Map<string, number>();
  for (const r of userCounts)
    countMap.set(`user:${r.id}`, Number(r.count || 0));
  for (const r of pubCounts)
    countMap.set(`publisher:${r.id}`, Number(r.count || 0));
  for (const r of commCounts)
    countMap.set(`community:${r.id}`, Number(r.count || 0));

  return sliced.map((candidate) => ({
    entityType: candidate.entityType,
    id: candidate.id,
    name: candidate.name,
    handleOrSlug: candidate.handleOrSlug,
    avatarUrl: candidate.avatarUrl,
    isVerified: candidate.isVerified,
    latestActivityAt: candidate.latestActivityAt,
    latestActivityKind: candidate.latestActivityKind,
    lastSeenAt: candidate.lastSeenAt,
    hasUnreadUpdate: candidate.hasUnreadUpdate,
    isFollowing: candidate.isFollowing,
    followerCount: countMap.get(`${candidate.entityType}:${candidate.id}`) ?? 0,
  }));
}

export async function markFollowingSeen(
  viewerUserId: string,
  input: MarkFollowingSeenInput,
): Promise<{
  entityType: MarkFollowingSeenInput["entityType"];
  entityId: string;
  lastSeenAt: string;
}> {
  const now = new Date();
  if (input.entityType === "user") {
    await db
      .update(userFollows)
      .set({ lastSeenAt: now })
      .where(
        and(
          eq(userFollows.followerUserId, viewerUserId),
          eq(userFollows.followingUserId, input.entityId),
        ),
      );
  } else if (input.entityType === "publisher") {
    await db
      .update(publisherFollowers)
      .set({ lastSeenAt: now })
      .where(
        and(
          eq(publisherFollowers.userId, viewerUserId),
          eq(publisherFollowers.publisherId, input.entityId),
        ),
      );
  } else {
    await db
      .update(communityCalendarFollowers)
      .set({ lastSeenAt: now })
      .where(
        and(
          eq(communityCalendarFollowers.userId, viewerUserId),
          eq(communityCalendarFollowers.calendarId, input.entityId),
        ),
      );
  }

  return {
    entityType: input.entityType,
    entityId: input.entityId,
    lastSeenAt: now.toISOString(),
  };
}

function nonStaffUserFilter() {
  return or(
    isNull(user.role),
    notInArray(user.role, [...INTERNAL_STAFF_ROLES]),
  )!;
}

export async function getTrendingTopics(
  viewerUserId?: string | null,
  limit = 6,
): Promise<TrendingTopicDto[]> {
  const blockedSet = await getBlockedUserIds(viewerUserId);
  const blockedIds = [...blockedSet];
  const blockedPostSql = (col: ReturnType<typeof sql>) =>
    blockedIds.length > 0
      ? sql`AND ${col} NOT IN (${sql.join(
          blockedIds.map((id) => sql`${id}`),
          sql`, `,
        )})`
      : sql``;

  const [postTopicResult, bookCatRows] = await Promise.all([
    db.execute<{
      key: string;
      label: string;
      post_count: string | number;
      thumbnail_url: string | null;
    }>(sql`
      WITH raw_post_tags AS (
        -- 1. Published notes & articles explicit topicTag
        SELECT
          'cp:' || cp.id::text AS post_key,
          lower(btrim(cp.topic_tag)) AS key,
          btrim(cp.topic_tag) AS label,
          0 AS label_rank,
          cp.cover_url AS thumbnail_url
        FROM ${creatorPosts} cp
        INNER JOIN ${user} u ON u.id = cp.author_user_id
        WHERE cp.status = 'published'
          AND cp.moderated_at IS NULL
          AND (u.banned IS NULL OR u.banned = false)
          AND cp.topic_tag IS NOT NULL
          AND btrim(cp.topic_tag) <> ''
          ${blockedPostSql(sql`cp.author_user_id`)}

        UNION ALL

        -- 2. Published free notes & articles inline #hashtags (anti-paywall-oracle safe)
        SELECT
          'cp:' || cp.id::text AS post_key,
          lower(m[1]) AS key,
          '#' || m[1] AS label,
          1 AS label_rank,
          cp.cover_url AS thumbnail_url
        FROM ${creatorPosts} cp
        INNER JOIN ${user} u ON u.id = cp.author_user_id
        CROSS JOIN LATERAL regexp_matches(cp.body_text, '#([A-Za-z0-9_]{2,40})', 'g') AS m
        WHERE cp.status = 'published'
          AND cp.access_tier = 'free'
          AND cp.moderated_at IS NULL
          AND (u.banned IS NULL OR u.banned = false)
          AND cp.body_text LIKE '%#%'
          ${blockedPostSql(sql`cp.author_user_id`)}

        UNION ALL

        -- 3. Published notes & articles quoting a book inherit its categories
        SELECT
          'cp:' || cp.id::text AS post_key,
          lower(btrim(cat)) AS key,
          btrim(cat) AS label,
          0 AS label_rank,
          COALESCE(cp.cover_url, b.cover_url) AS thumbnail_url
        FROM ${creatorPosts} cp
        INNER JOIN ${user} u ON u.id = cp.author_user_id
        INNER JOIN ${books} b ON b.id = cp.quoted_book_id AND b.is_archived = false
        CROSS JOIN LATERAL jsonb_array_elements_text(b.categories) AS cat
        WHERE cp.status = 'published'
          AND cp.moderated_at IS NULL
          AND (u.banned IS NULL OR u.banned = false)
          AND jsonb_typeof(b.categories) = 'array'
          AND btrim(cat) <> ''
          ${blockedPostSql(sql`cp.author_user_id`)}

        UNION ALL

        -- 4. Public posted quotes inline #hashtags
        SELECT
          'bh:' || bh.id::text AS post_key,
          lower(m[1]) AS key,
          '#' || m[1] AS label,
          1 AS label_rank,
          NULL::text AS thumbnail_url
        FROM ${bookHighlights} bh
        INNER JOIN ${user} u ON u.id = bh.user_id
        CROSS JOIN LATERAL regexp_matches(
          COALESCE(bh.post_caption, '') || ' ' || COALESCE(bh.note, ''),
          '#([A-Za-z0-9_]{2,40})',
          'g'
        ) AS m
        WHERE bh.is_posted = true
          AND bh.moderated_at IS NULL
          AND (u.banned IS NULL OR u.banned = false)
          AND (bh.post_caption LIKE '%#%' OR bh.note LIKE '%#%')
          ${blockedPostSql(sql`bh.user_id`)}

        UNION ALL

        -- 5. Public posted quotes inherit referenced book categories
        SELECT
          'bh:' || bh.id::text AS post_key,
          lower(btrim(cat)) AS key,
          btrim(cat) AS label,
          0 AS label_rank,
          b.cover_url AS thumbnail_url
        FROM ${bookHighlights} bh
        INNER JOIN ${user} u ON u.id = bh.user_id
        INNER JOIN ${books} b ON b.id = bh.book_id AND b.is_archived = false
        CROSS JOIN LATERAL jsonb_array_elements_text(b.categories) AS cat
        WHERE bh.is_posted = true
          AND bh.moderated_at IS NULL
          AND (u.banned IS NULL OR u.banned = false)
          AND jsonb_typeof(b.categories) = 'array'
          AND btrim(cat) <> ''
          ${blockedPostSql(sql`bh.user_id`)}

        UNION ALL

        -- 6. Public reading sessions inline #hashtags
        SELECT
          'rs:' || rs.id::text AS post_key,
          lower(m[1]) AS key,
          '#' || m[1] AS label,
          1 AS label_rank,
          NULL::text AS thumbnail_url
        FROM ${readingSessions} rs
        INNER JOIN ${user} u ON u.id = rs.user_id
        CROSS JOIN LATERAL regexp_matches(
          COALESCE(rs.title, '') || ' ' || COALESCE(rs.note, ''),
          '#([A-Za-z0-9_]{2,40})',
          'g'
        ) AS m
        WHERE rs.is_posted = true
          AND rs.moderated_at IS NULL
          AND (u.banned IS NULL OR u.banned = false)
          AND (rs.title LIKE '%#%' OR rs.note LIKE '%#%')
          ${blockedPostSql(sql`rs.user_id`)}

        UNION ALL

        -- 7. Public reading sessions inherit referenced book categories
        SELECT
          'rs:' || rs.id::text AS post_key,
          lower(btrim(cat)) AS key,
          btrim(cat) AS label,
          0 AS label_rank,
          b.cover_url AS thumbnail_url
        FROM ${readingSessions} rs
        INNER JOIN ${user} u ON u.id = rs.user_id
        INNER JOIN ${books} b ON b.id = rs.book_id AND b.is_archived = false
        CROSS JOIN LATERAL jsonb_array_elements_text(b.categories) AS cat
        WHERE rs.is_posted = true
          AND rs.moderated_at IS NULL
          AND (u.banned IS NULL OR u.banned = false)
          AND jsonb_typeof(b.categories) = 'array'
          AND btrim(cat) <> ''
          ${blockedPostSql(sql`rs.user_id`)}

        UNION ALL

        -- 8. Public book reviews inline #hashtags
        SELECT
          'br:' || br.id::text AS post_key,
          lower(m[1]) AS key,
          '#' || m[1] AS label,
          1 AS label_rank,
          NULL::text AS thumbnail_url
        FROM ${bookReviews} br
        INNER JOIN ${user} u ON u.id = br.user_id
        CROSS JOIN LATERAL regexp_matches(br.content, '#([A-Za-z0-9_]{2,40})', 'g') AS m
        WHERE (u.banned IS NULL OR u.banned = false)
          AND br.content LIKE '%#%'
          ${blockedPostSql(sql`br.user_id`)}

        UNION ALL

        -- 9. Public book reviews inherit referenced book categories
        SELECT
          'br:' || br.id::text AS post_key,
          lower(btrim(cat)) AS key,
          btrim(cat) AS label,
          0 AS label_rank,
          b.cover_url AS thumbnail_url
        FROM ${bookReviews} br
        INNER JOIN ${user} u ON u.id = br.user_id
        INNER JOIN ${books} b ON b.id = br.book_id AND b.is_archived = false
        CROSS JOIN LATERAL jsonb_array_elements_text(b.categories) AS cat
        WHERE (u.banned IS NULL OR u.banned = false)
          AND jsonb_typeof(b.categories) = 'array'
          AND btrim(cat) <> ''
          ${blockedPostSql(sql`br.user_id`)}

        UNION ALL

        -- 10. Public events on verified calendars inline #hashtags
        SELECT
          'ev:' || ev.id::text AS post_key,
          lower(m[1]) AS key,
          '#' || m[1] AS label,
          1 AS label_rank,
          ev.cover_url AS thumbnail_url
        FROM ${communityEvents} ev
        INNER JOIN ${communityCalendars} cal ON cal.id = ev.calendar_id
        CROSS JOIN LATERAL regexp_matches(ev.description, '#([A-Za-z0-9_]{2,40})', 'g') AS m
        WHERE ev.status = 'published'
          AND ev.visibility = 'public'
          AND cal.verification_status = 'verified'
          AND ev.description LIKE '%#%'

        UNION ALL

        -- 11. Public events on verified calendars linked to a book inherit its categories
        SELECT
          'ev:' || ev.id::text AS post_key,
          lower(btrim(cat)) AS key,
          btrim(cat) AS label,
          0 AS label_rank,
          COALESCE(ev.cover_url, b.cover_url) AS thumbnail_url
        FROM ${communityEvents} ev
        INNER JOIN ${communityCalendars} cal ON cal.id = ev.calendar_id
        INNER JOIN ${books} b ON b.id = ev.book_id AND b.is_archived = false
        CROSS JOIN LATERAL jsonb_array_elements_text(b.categories) AS cat
        WHERE ev.status = 'published'
          AND ev.visibility = 'public'
          AND cal.verification_status = 'verified'
          AND jsonb_typeof(b.categories) = 'array'
          AND btrim(cat) <> ''
      )
      SELECT
        key,
        (array_agg(label ORDER BY label_rank ASC, label ASC))[1] AS label,
        count(DISTINCT post_key)::int AS post_count,
        max(thumbnail_url) AS thumbnail_url
      FROM raw_post_tags
      GROUP BY key
      ORDER BY count(DISTINCT post_key) DESC, key ASC
      LIMIT 16
    `),
    db.execute<{
      key: string;
      label: string;
      book_count: string | number;
      thumbnail_url: string | null;
    }>(sql`
      SELECT
        lower(btrim(cat)) AS key,
        min(btrim(cat)) AS label,
        count(*)::int AS book_count,
        min(${books.coverUrl}) AS thumbnail_url
      FROM ${books},
           jsonb_array_elements_text(${books.categories}) AS cat
      WHERE ${books.isArchived} = false
        AND jsonb_typeof(${books.categories}) = 'array'
        AND btrim(cat) <> ''
      GROUP BY lower(btrim(cat))
      ORDER BY count(*) DESC, lower(btrim(cat)) ASC
      LIMIT 16
    `),
  ]);

  const merged = new Map<string, TrendingTopicDto>();
  for (const row of postTopicResult.rows) {
    merged.set(row.key, {
      slug: row.key,
      label: row.label,
      kind: "topic",
      postCount: Number(row.post_count || 0),
      bookCount: 0,
      thumbnailUrl: row.thumbnail_url ?? null,
    });
  }
  for (const row of bookCatRows.rows) {
    const existing = merged.get(row.key);
    const bookCount = Number(row.book_count || 0);
    if (existing) {
      existing.bookCount = bookCount;
      if (!existing.thumbnailUrl && row.thumbnail_url) {
        existing.thumbnailUrl = row.thumbnail_url;
      }
    } else {
      merged.set(row.key, {
        slug: row.key,
        label: row.label,
        kind: "category",
        postCount: 0,
        bookCount,
        thumbnailUrl: row.thumbnail_url ?? null,
      });
    }
  }

  return [...merged.values()]
    .sort((a, b) => {
      // Weight live discussion posts above static book-only categories so active topics surface immediately.
      const scoreB = b.postCount * 10 + b.bookCount;
      const scoreA = a.postCount * 10 + a.bookCount;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return a.label.localeCompare(b.label, "id");
    })
    .slice(0, limit);
}

export async function getSearchSuggestions(
  viewerUserId: string | null | undefined,
  rawQuery: string,
): Promise<SearchSuggestResponseDto> {
  const cleanQ = rawQuery.replace(/^@+/, "").trim();
  if (!cleanQ) {
    return {
      topics: [],
      people: [],
      publishers: [],
      communities: [],
      books: [],
    };
  }

  const qLower = cleanQ.toLowerCase();
  const escaped = escapeLikePattern(cleanQ);
  const prefixPattern = `${escaped}%`;
  const pattern = `%${escaped}%`;
  const useTrgmOrder = cleanQ.length >= 3;

  const blockedSet = await getBlockedUserIds(viewerUserId);
  const blockedIds = [...blockedSet];

  const userConds = [
    nonStaffUserFilter(),
    or(isNull(user.banned), eq(user.banned, false))!,
    or(ilike(user.name, pattern), ilike(user.username, pattern))!,
  ];
  if (blockedIds.length > 0) {
    userConds.push(notInArray(user.id, blockedIds));
  }

  const topicPostConds = [
    eq(creatorPosts.status, "published"),
    isNull(creatorPosts.moderatedAt),
    sql`${creatorPosts.topicTag} IS NOT NULL`,
    ilike(creatorPosts.topicTag, pattern),
    or(isNull(user.banned), eq(user.banned, false))!,
  ];
  if (blockedIds.length > 0) {
    topicPostConds.push(notInArray(creatorPosts.authorUserId, blockedIds));
  }

  const [userRows, pubRows, commRows, bookRows, topicPostRows, bookCatRows] =
    await Promise.all([
      db
        .select({
          id: user.id,
          name: user.name,
          username: user.username,
          image: user.image,
          bio: user.bio,
          locationCity: user.locationCity,
          authorStatus: user.authorStatus,
        })
        .from(user)
        .where(and(...userConds))
        .orderBy(
          sql`CASE
            WHEN lower(coalesce(${user.username}, '')) = ${qLower} THEN 0
            WHEN coalesce(${user.username}, '') ILIKE ${prefixPattern} THEN 1
            WHEN lower(${user.name}) = ${qLower} THEN 2
            WHEN ${user.name} ILIKE ${prefixPattern} THEN 3
            WHEN coalesce(${user.username}, '') ILIKE ${pattern} THEN 4
            WHEN ${user.name} ILIKE ${pattern} THEN 5
            ELSE 6
          END ASC`,
          useTrgmOrder
            ? sql`GREATEST(similarity(coalesce(${user.username}, ''), ${cleanQ}), similarity(${user.name}, ${cleanQ})) DESC`
            : desc(user.authorStatus),
          desc(user.createdAt),
        )
        .limit(3),
      db
        .select({
          id: publishers.id,
          name: publishers.name,
          slug: publishers.slug,
          description: publishers.description,
          logoUrl: publishers.logoUrl,
          headerImageUrl: publishers.headerImageUrl,
          city: publishers.city,
          topics: publishers.topics,
          verificationStatus: publishers.verificationStatus,
        })
        .from(publishers)
        .where(
          and(
            eq(publishers.verificationStatus, "verified"),
            or(
              ilike(publishers.slug, pattern),
              ilike(publishers.name, pattern),
              ilike(publishers.city, pattern),
            ),
          ),
        )
        .orderBy(
          sql`CASE
            WHEN lower(${publishers.slug}) = ${qLower} THEN 0
            WHEN ${publishers.slug} ILIKE ${prefixPattern} THEN 1
            WHEN lower(${publishers.name}) = ${qLower} THEN 2
            WHEN ${publishers.name} ILIKE ${prefixPattern} THEN 3
            WHEN ${publishers.slug} ILIKE ${pattern} THEN 4
            WHEN ${publishers.name} ILIKE ${pattern} THEN 5
            ELSE 6
          END ASC`,
          useTrgmOrder
            ? sql`similarity(${publishers.name}, ${cleanQ}) DESC`
            : desc(publishers.createdAt),
        )
        .limit(3),
      db
        .select({
          id: communityCalendars.id,
          name: communityCalendars.name,
          slug: communityCalendars.slug,
          description: communityCalendars.description,
          avatarUrl: communityCalendars.avatarUrl,
          coverUrl: communityCalendars.coverUrl,
          city: communityCalendars.city,
          verificationStatus: communityCalendars.verificationStatus,
        })
        .from(communityCalendars)
        .where(
          and(
            eq(communityCalendars.verificationStatus, "verified"),
            or(
              ilike(communityCalendars.slug, pattern),
              ilike(communityCalendars.name, pattern),
              ilike(communityCalendars.city, pattern),
            ),
          ),
        )
        .orderBy(
          sql`CASE
            WHEN lower(${communityCalendars.slug}) = ${qLower} THEN 0
            WHEN ${communityCalendars.slug} ILIKE ${prefixPattern} THEN 1
            WHEN lower(${communityCalendars.name}) = ${qLower} THEN 2
            WHEN ${communityCalendars.name} ILIKE ${prefixPattern} THEN 3
            WHEN ${communityCalendars.slug} ILIKE ${pattern} THEN 4
            WHEN ${communityCalendars.name} ILIKE ${pattern} THEN 5
            ELSE 6
          END ASC`,
          useTrgmOrder
            ? sql`similarity(${communityCalendars.name}, ${cleanQ}) DESC`
            : desc(communityCalendars.createdAt),
        )
        .limit(3),
      db
        .select({
          book: books,
          publisher: {
            name: publishers.name,
            slug: publishers.slug,
            logoUrl: publishers.logoUrl,
          },
          authorUserImage: user.image,
          authorUsername: user.username,
        })
        .from(books)
        .leftJoin(publishers, eq(books.publisherId, publishers.id))
        .leftJoin(user, eq(books.authorUserId, user.id))
        .where(
          and(
            eq(books.isArchived, false),
            or(ilike(books.title, pattern), ilike(books.author, pattern)),
          ),
        )
        .orderBy(
          useTrgmOrder
            ? sql`GREATEST(similarity(${books.title}, ${cleanQ}), similarity(${books.author}, ${cleanQ})) DESC`
            : desc(books.readCount),
        )
        .limit(3),
      db
        .select({
          key: sql<string>`lower(btrim(${creatorPosts.topicTag}))`,
          label: sql<string>`min(btrim(${creatorPosts.topicTag}))`,
          postCount: sql<number>`count(*)::int`,
        })
        .from(creatorPosts)
        .innerJoin(user, eq(creatorPosts.authorUserId, user.id))
        .where(and(...topicPostConds))
        .groupBy(sql`lower(btrim(${creatorPosts.topicTag}))`)
        .limit(3),
      db.execute<{
        key: string;
        label: string;
        book_count: string | number;
      }>(sql`
        SELECT
          lower(btrim(cat)) AS key,
          min(btrim(cat)) AS label,
          count(*)::int AS book_count
        FROM ${books},
             jsonb_array_elements_text(${books.categories}) AS cat
        WHERE ${books.isArchived} = false
          AND jsonb_typeof(${books.categories}) = 'array'
          AND cat ILIKE ${pattern}
        GROUP BY lower(btrim(cat))
        LIMIT 3
      `),
    ]);

  const uIds = userRows.map((u) => u.id);
  const pIds = pubRows.map((p) => p.id);
  const cIds = commRows.map((c) => c.id);

  const [uStats, pStats, cStats] = await Promise.all([
    uIds.length > 0
      ? db
          .select({
            id: userFollows.followingUserId,
            count: sql<number>`count(*)::int`,
            isFollowing: viewerUserId
              ? sql<boolean>`coalesce(bool_or(${userFollows.followerUserId} = ${viewerUserId}), false)`
              : sql<boolean>`false`,
          })
          .from(userFollows)
          .where(inArray(userFollows.followingUserId, uIds))
          .groupBy(userFollows.followingUserId)
      : Promise.resolve([]),
    pIds.length > 0
      ? db
          .select({
            id: publisherFollowers.publisherId,
            count: sql<number>`count(*)::int`,
            isFollowing: viewerUserId
              ? sql<boolean>`coalesce(bool_or(${publisherFollowers.userId} = ${viewerUserId}), false)`
              : sql<boolean>`false`,
          })
          .from(publisherFollowers)
          .where(inArray(publisherFollowers.publisherId, pIds))
          .groupBy(publisherFollowers.publisherId)
      : Promise.resolve([]),
    cIds.length > 0
      ? db
          .select({
            id: communityCalendarFollowers.calendarId,
            count: sql<number>`count(*)::int`,
            isFollowing: viewerUserId
              ? sql<boolean>`coalesce(bool_or(${communityCalendarFollowers.userId} = ${viewerUserId}), false)`
              : sql<boolean>`false`,
          })
          .from(communityCalendarFollowers)
          .where(inArray(communityCalendarFollowers.calendarId, cIds))
          .groupBy(communityCalendarFollowers.calendarId)
      : Promise.resolve([]),
  ]);

  const uMap = new Map(
    uStats.map((r) => [
      r.id,
      { count: Number(r.count || 0), isFollowing: Boolean(r.isFollowing) },
    ]),
  );
  const pMap = new Map(
    pStats.map((r) => [
      r.id,
      { count: Number(r.count || 0), isFollowing: Boolean(r.isFollowing) },
    ]),
  );
  const cMap = new Map(
    cStats.map((r) => [
      r.id,
      { count: Number(r.count || 0), isFollowing: Boolean(r.isFollowing) },
    ]),
  );

  const people: ExploreUserItemDto[] = userRows.map((u) => {
    const st = uMap.get(u.id);
    return {
      id: u.id,
      name: u.name,
      username: u.username,
      image: u.image,
      bio: u.bio,
      locationCity: u.locationCity,
      authorStatus: u.authorStatus,
      followerCount: st?.count ?? 0,
      isFollowing: st?.isFollowing ?? false,
    };
  });

  const publishersList: ManagedPublisherSummaryDto[] = pubRows.map((p) => {
    const st = pMap.get(p.id);
    return {
      id: p.id,
      name: p.name,
      slug: p.slug,
      description: p.description,
      logoUrl: p.logoUrl,
      headerImageUrl: p.headerImageUrl,
      city: p.city,
      topics: p.topics ?? [],
      verificationStatus: p.verificationStatus,
      role: null,
      followerCount: st?.count ?? 0,
      isFollowing: st?.isFollowing ?? false,
    };
  });

  const communities: ManagedCommunitySummaryDto[] = commRows.map((c) => {
    const st = cMap.get(c.id);
    return {
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description,
      avatarUrl: c.avatarUrl,
      coverUrl: c.coverUrl,
      city: c.city,
      verificationStatus:
        c.verificationStatus as ManagedCommunitySummaryDto["verificationStatus"],
      role: "member",
      followerCount: st?.count ?? 0,
      isFollowing: st?.isFollowing ?? false,
    };
  });

  const topicMap = new Map<string, TrendingTopicDto>();
  for (const row of topicPostRows) {
    topicMap.set(row.key, {
      slug: row.key,
      label: row.label,
      kind: "topic",
      postCount: Number(row.postCount || 0),
      bookCount: 0,
      thumbnailUrl: null,
    });
  }
  for (const row of bookCatRows.rows) {
    const existing = topicMap.get(row.key);
    if (existing) {
      existing.bookCount = Number(row.book_count || 0);
    } else {
      topicMap.set(row.key, {
        slug: row.key,
        label: row.label,
        kind: "category",
        postCount: 0,
        bookCount: Number(row.book_count || 0),
        thumbnailUrl: null,
      });
    }
  }

  return {
    topics: [...topicMap.values()].slice(0, 4),
    people,
    publishers: publishersList,
    communities,
    books: bookRows.map(
      ({ book, publisher, authorUserImage, authorUsername }) =>
        toBookSummary(book, publisher, authorUserImage, authorUsername),
    ),
  };
}

export async function getExploreOverview(
  viewerUserId: string | null,
  query: ExploreOverviewQuery,
): Promise<ExploreOverviewDto> {
  // Wave 1 (max 4 parallel tasks to protect pg.Pool max: 10):
  // blockedIds, categoryShelves, trendingTopics, topBooks.
  const topBookConditions = [eq(books.isArchived, false)];
  if (query.language) {
    topBookConditions.push(
      sql`${books.availableLanguages} @> ${JSON.stringify([query.language])}::jsonb`,
    );
  }
  if (query.accessTier === "free" || query.accessTier === "premium") {
    topBookConditions.push(eq(books.accessTier, query.accessTier));
  }
  if (query.category) {
    topBookConditions.push(
      sql`${books.categories} @> ${JSON.stringify([query.category])}::jsonb`,
    );
  }

  const [blockedIds, categoryShelves, trendingTopics, topBookRows] =
    await Promise.all([
      getBlockedUserIds(viewerUserId),
      listCategoryShelves({
        language: query.language,
        accessTier: query.accessTier,
        limit: 18,
      }),
      getTrendingTopics(viewerUserId, 6),
      db
        .select({
          book: books,
          publisher: {
            slug: publishers.slug,
            name: publishers.name,
            logoUrl: publishers.logoUrl,
          },
          authorUserImage: user.image,
          authorUsername: user.username,
        })
        .from(books)
        .leftJoin(publishers, eq(books.publisherId, publishers.id))
        .leftJoin(user, eq(books.authorUserId, user.id))
        .where(and(...topBookConditions))
        .orderBy(
          desc(books.readCount),
          desc(books.ratingAvg),
          desc(books.createdAt),
        )
        .limit(5),
    ]);

  const topBooks = topBookRows.map(
    ({ book, publisher, authorUserImage, authorUsername }) =>
      toBookSummary(book, publisher, authorUserImage, authorUsername),
  );

  // Wave 2 (max 4 parallel tasks):
  // upcoming public events on verified calendars, featured notes + articles,
  // featured public social posts (quotes/sessions), and top creators.
  const fetchFeaturedCreatorPosts = async (): Promise<{
    featuredNotes: CreatorPostDto[];
    featuredArticles: CreatorPostDto[];
  }> => {
    const blockedArr = [...blockedIds];
    const blockedSql =
      blockedArr.length > 0
        ? sql`AND cp.author_user_id NOT IN (${sql.join(
            blockedArr.map((id) => sql`${id}`),
            sql`, `,
          )})`
        : sql``;

    const rankedIds = await db.execute<{ id: string; post_type: string }>(sql`
      WITH ranked AS (
        SELECT cp.id,
               cp.post_type,
               ROW_NUMBER() OVER (
                 PARTITION BY cp.post_type
                 ORDER BY COALESCE(cp.published_at, cp.created_at) DESC, cp.id DESC
               ) AS rn
        FROM ${creatorPosts} cp
        INNER JOIN ${user} u ON u.id = cp.author_user_id
        WHERE cp.status = 'published'
          AND cp.moderated_at IS NULL
          AND (u.banned IS NULL OR u.banned = false)
          ${blockedSql}
      )
      SELECT id, post_type
      FROM ranked
      WHERE (post_type = 'note' AND rn <= 4)
         OR (post_type = 'article' AND rn <= 3)
      ORDER BY post_type, rn
    `);

    const postIds = rankedIds.rows.map((r) => r.id);
    if (postIds.length === 0) {
      return { featuredNotes: [], featuredArticles: [] };
    }

    const [rawRows, hasPaidAccess] = await Promise.all([
      db
        .select(CREATOR_POST_SUMMARY_SELECT)
        .from(creatorPosts)
        .where(inArray(creatorPosts.id, postIds))
        .orderBy(
          desc(
            sql`COALESCE(${creatorPosts.publishedAt}, ${creatorPosts.createdAt})`,
          ),
          desc(creatorPosts.id),
        ),
      viewerHasPaidCreatorAccess(viewerUserId),
    ]);

    const hydrated = await hydrateCreatorPosts(rawRows, {
      viewerUserId,
      viewerHasPaidAccess: hasPaidAccess,
      includeFullBody: false,
    });
    return {
      featuredNotes: hydrated.filter((p) => p.postType === "note").slice(0, 4),
      featuredArticles: hydrated
        .filter((p) => p.postType === "article")
        .slice(0, 3),
    };
  };

  const fetchVerifiedUpcomingEvents = async (): Promise<
    CommunityEventSummaryDto[]
  > => {
    // Pass undefined viewerUserId + verifiedOnly so SQL strictly enforces
    // published + public visibility on verified calendars without pending-calendar starvation.
    const { data: candidates } = await listEvents(
      { filter: "upcoming", limit: 3, offset: 0 },
      undefined,
      undefined,
      { verifiedOnly: true },
    );
    return candidates
      .filter((ev) => ev.status === "published" && ev.visibility === "public")
      .slice(0, 3);
  };

  const fetchFeaturedSocialPosts = async (): Promise<ExplorePostItemDto[]> => {
    const items = await listPublicFeedSocialPosts({
      limit: 4,
      excludeUserIds: blockedIds,
    });
    return items
      .sort(
        (a, b) =>
          Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
          b.id.localeCompare(a.id),
      )
      .slice(0, 4);
  };

  const fetchTopCreators = async (): Promise<HomeRecommendationItemDto[]> => {
    const blockedArr = [...blockedIds];
    const blockedUserClause =
      blockedArr.length > 0
        ? sql`AND u.id NOT IN (${sql.join(
            blockedArr.map((id) => sql`${id}`),
            sql`, `,
          )})`
        : sql``;
    const staffRolesSql = sql.join(
      INTERNAL_STAFF_ROLES.map((role) => sql`${role}`),
      sql`, `,
    );
    const userIsFollowingSql = viewerUserId
      ? sql`COALESCE(bool_or(uf.follower_user_id = ${viewerUserId}), false)`
      : sql`false`;
    const pubIsFollowingSql = viewerUserId
      ? sql`COALESCE(bool_or(pf.user_id = ${viewerUserId}), false)`
      : sql`false`;
    const commIsFollowingSql = viewerUserId
      ? sql`COALESCE(bool_or(cf.user_id = ${viewerUserId}), false)`
      : sql`false`;

    type TopCreatorRow = {
      entity_type: "user" | "publisher" | "community";
      id: string;
      name: string;
      handle_or_slug: string;
      subtitle: string;
      avatar_url: string | null;
      follower_count: string | number;
      is_following: boolean;
    };

    const res = await db.execute<TopCreatorRow>(sql`
      WITH ranked_entities AS (
        SELECT
          'user'::text AS entity_type,
          u.id::text AS id,
          u.name,
          COALESCE(NULLIF(u.username, ''), u.id) AS handle_or_slug,
          CASE
            WHEN u.location_city IS NOT NULL AND u.location_city <> '' THEN 'Penulis · ' || u.location_city
            ELSE 'Penulis Terverifikasi'
          END AS subtitle,
          u.image AS avatar_url,
          COUNT(uf.follower_user_id)::int AS follower_count,
          ${userIsFollowingSql} AS is_following
        FROM ${user} u
        LEFT JOIN ${userFollows} uf ON uf.following_user_id = u.id
        WHERE u.author_status = 'verified'
          AND (u.banned IS NULL OR u.banned = false)
          AND (u.role IS NULL OR u.role NOT IN (${staffRolesSql}))
          ${blockedUserClause}
        GROUP BY u.id

        UNION ALL

        SELECT
          'publisher'::text AS entity_type,
          p.id::text AS id,
          p.name,
          p.slug AS handle_or_slug,
          CASE
            WHEN p.city IS NOT NULL AND p.city <> '' THEN 'Penerbit · ' || p.city
            ELSE 'Penerbit Mitra'
          END AS subtitle,
          p.logo_url AS avatar_url,
          COUNT(pf.user_id)::int AS follower_count,
          ${pubIsFollowingSql} AS is_following
        FROM ${publishers} p
        LEFT JOIN ${publisherFollowers} pf ON pf.publisher_id = p.id
        WHERE p.verification_status = 'verified'
        GROUP BY p.id

        UNION ALL

        SELECT
          'community'::text AS entity_type,
          c.id::text AS id,
          c.name,
          c.slug AS handle_or_slug,
          CASE
            WHEN c.city IS NOT NULL AND c.city <> '' THEN 'Komunitas · ' || c.city
            ELSE 'Komunitas Literasi'
          END AS subtitle,
          c.avatar_url AS avatar_url,
          COUNT(cf.user_id)::int AS follower_count,
          ${commIsFollowingSql} AS is_following
        FROM ${communityCalendars} c
        LEFT JOIN ${communityCalendarFollowers} cf ON cf.calendar_id = c.id
        WHERE c.verification_status = 'verified'
        GROUP BY c.id
      )
      SELECT entity_type, id, name, handle_or_slug, subtitle, avatar_url, follower_count, is_following
      FROM ranked_entities
      ORDER BY follower_count DESC, name ASC
      LIMIT 5
    `);

    return res.rows.map((row) => ({
      entityType: row.entity_type,
      id: row.id,
      name: row.name,
      handleOrSlug: row.handle_or_slug,
      subtitle: row.subtitle,
      avatarUrl: row.avatar_url,
      isVerified: true,
      followerCount: Number(row.follower_count || 0),
      isFollowing: Boolean(row.is_following),
    }));
  };

  // Run Wave 2 in two tight pairs so peak parallel connections stay <= 5 on pg.Pool (max: 10).
  const [upcomingEvents, { featuredNotes, featuredArticles }] =
    await Promise.all([
      fetchVerifiedUpcomingEvents(),
      fetchFeaturedCreatorPosts(),
    ]);

  const [featuredSocialPosts, topCreators] = await Promise.all([
    fetchFeaturedSocialPosts(),
    fetchTopCreators(),
  ]);

  let spotlight: ExploreSpotlightDto | null = null;
  const leadArticle = featuredArticles[0];
  const leadEvent = upcomingEvents[0];
  const leadBook = topBooks[0];
  const leadNote = featuredNotes[0];

  if (leadArticle) {
    spotlight = {
      kind: "article",
      id: leadArticle.id,
      title: leadArticle.title || "Esai Pilihan AnzaBook",
      subtitle:
        leadArticle.excerpt ||
        leadArticle.quoteText ||
        `Oleh ${leadArticle.author.name}`,
      href: `/articles/${encodeURIComponent(leadArticle.id)}`,
      coverBook: null,
      imageUrl: leadArticle.coverUrl,
      badgeLabel: "Esai Pilihan",
    };
  } else if (leadBook) {
    spotlight = {
      kind: "book",
      id: leadBook.id,
      title: leadBook.title,
      subtitle: leadBook.synopsis
        ? leadBook.synopsis.slice(0, 160)
        : `Ditulis oleh ${leadBook.author}`,
      href: `/books/${encodeURIComponent(leadBook.slug)}`,
      coverBook: leadBook,
      imageUrl: leadBook.coverUrl || null,
      badgeLabel: "Pustaka Sorotan",
    };
  } else if (leadEvent) {
    spotlight = {
      kind: "event",
      id: leadEvent.id,
      title: leadEvent.title,
      subtitle: leadEvent.description.slice(0, 160),
      href: `/events/${encodeURIComponent(leadEvent.slug)}`,
      coverBook: leadEvent.bookSummary ?? null,
      imageUrl: leadEvent.coverUrl || null,
      badgeLabel: "Agenda Terdekat",
    };
  } else if (leadNote) {
    spotlight = {
      kind: "note",
      id: leadNote.id,
      title: leadNote.topicTag
        ? `Diskusi ${leadNote.topicTag}`
        : `Utasan oleh ${leadNote.author.name}`,
      subtitle: leadNote.bodyText.slice(0, 160),
      href: `/notes/${encodeURIComponent(leadNote.id)}`,
      coverBook: null,
      imageUrl: leadNote.mediaUrls[0] ?? null,
      badgeLabel: "Utasan Pilihan",
    };
  }

  return {
    spotlight,
    trendingTopics,
    categoryShelves,
    featuredNotes,
    featuredSocialPosts,
    featuredArticles,
    upcomingEvents,
    topBooks,
    topCreators,
  };
}
