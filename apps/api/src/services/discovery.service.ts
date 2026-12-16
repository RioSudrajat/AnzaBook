import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type {
  FollowingActivityItemDto,
  FollowingActivityKind,
} from "@starter/shared/types";
import type { MarkFollowingSeenInput } from "@starter/shared/validators/discovery";
import { db } from "../db";
import {
  bookHighlights,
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
import { getBlockedUserIds } from "./creator-post-hydration";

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
      sortTimestamp: act
        ? act.latestAt.getTime()
        : u.followCreatedAt.getTime(),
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
      sortTimestamp: act
        ? act.latestAt.getTime()
        : p.followCreatedAt.getTime(),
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
      sortTimestamp: act
        ? act.latestAt.getTime()
        : c.followCreatedAt.getTime(),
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
  for (const r of userCounts) countMap.set(`user:${r.id}`, Number(r.count || 0));
  for (const r of pubCounts)
    countMap.set(`publisher:${r.id}`, Number(r.count || 0));
  for (const r of commCounts)
    countMap.set(`community:${r.id}`, Number(r.count || 0));

  return sliced.map(({ sortTimestamp: _unused, ...item }) => ({
    ...item,
    followerCount: countMap.get(`${item.entityType}:${item.id}`) ?? 0,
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
