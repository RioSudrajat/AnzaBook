import {
  and,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { db } from "../db";
import {
  authorApplications,
  bookHighlights,
  bookReviews,
  books,
  communityCalendarFollowers,
  communityCalendarMembers,
  communityCalendars,
  creatorPostLikes,
  creatorPostReplies,
  creatorPosts,
  memberships,
  publisherApprovedWriters,
  publisherFollowers,
  publisherMembers,
  publishers,
  readingSessions,
  readingSpots,
  user,
  userBlocks,
  userFollows,
  userShelves,
} from "../db/schema";
import {
  hasStaffAccess,
  INTERNAL_STAFF_ROLES,
} from "@starter/shared/permissions";
import { HttpError } from "../lib/http-error";
import { escapeLikePattern } from "../lib/sql-utils";
import { incrementAnalyticsRollup } from "./analytics-rollup.service";
import { toBookSummary } from "./books.service";
import {
  buildCreatorPostDto,
  CREATOR_POST_SUMMARY_SELECT,
  hydrateCreatorPosts,
} from "./creator-post-hydration";
import {
  quotePostConfigSchema,
  sessionPostConfigSchema,
  type ApplyAuthorInput,
  type PublicSocialPostType,
  type PublishHighlightPostInput,
  type PublishSessionPostInput,
  type UpdateProfileBioInput,
} from "@starter/shared/validators/social";
import type {
  AuthorDirectoryItemDto,
  BookSummaryDto,
  CreatorPostDto,
  ExplorePostItemDto,
  ExploreUserItemDto,
  HighlightColor,
  ManagedCommunitySummaryDto,
  ManagedPublisherSummaryDto,
  PublicProfileReviewDto,
  ReaderDirectoryItemDto,
  ShelfItemDto,
  SocialProfileDto,
  SocialRelationItemDto,
  TrendingTopicDto,
  UnifiedExploreResultDto,
  QuotePostConfig,
  SessionPostConfig,
} from "@starter/shared/types";
import type { ExploreScope } from "@starter/shared/validators/discovery";

const readingDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const dayMs = 86_400_000;

type PublicAuthorPreview = {
  id: string;
  name: string;
  username: string | null;
  image: string | null;
};

type PublicBookPreview = {
  id: string;
  slug: string;
  title: string;
  author: string;
  coverColor: string | null;
  coverUrl: string | null;
  publishedYear?: number | null;
  genres?: string[];
  pageCount?: number | null;
};

function parseQuotePostConfig(raw: unknown): QuotePostConfig | null {
  if (!raw) return null;
  const parsed = quotePostConfigSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function parseSessionPostConfig(raw: unknown): SessionPostConfig | null {
  if (!raw) return null;
  const parsed = sessionPostConfigSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function buildSanitizedSessionContent(params: {
  note: string | null;
  durationSeconds: number;
  pagesRead: number;
  showDuration: boolean;
  showPages: boolean;
}): string {
  if (params.note && params.note.trim().length > 0) {
    return params.note;
  }
  const parts: string[] = [];
  if (params.showDuration && params.durationSeconds > 0) {
    const minutes = Math.round(params.durationSeconds / 60);
    parts.push(
      minutes >= 1 ? `${minutes} menit` : `${params.durationSeconds} detik`,
    );
  }
  if (params.showPages && params.pagesRead > 0) {
    parts.push(`${params.pagesRead} halaman`);
  }
  if (parts.length > 0) {
    return `Menyelesaikan sesi membaca (${parts.join(" · ")}).`;
  }
  return "Menyelesaikan sesi membaca.";
}

function mapPublicQuoteRow(row: {
  id: string;
  selectedText: string;
  note: string | null;
  postCaption: string | null;
  postConfig: unknown;
  color: string;
  chapterNumber: number;
  pageNumber: number;
  createdAt: Date;
  postedAt: Date | null;
  author: PublicAuthorPreview;
  book: PublicBookPreview;
}): ExplorePostItemDto {
  const postConfig = parseQuotePostConfig(row.postConfig);
  return {
    id: row.id,
    type: "quote",
    content: row.selectedText,
    note: postConfig?.includeNote === true ? row.note : null,
    postCaption: row.postCaption,
    postConfig,
    chapterNumber: row.chapterNumber,
    pageNumber: row.pageNumber,
    createdAt: (row.postedAt || row.createdAt).toISOString(),
    author: row.author,
    book: row.book,
    color: row.color as HighlightColor,
  };
}

function mapPublicSessionRow(row: {
  id: string;
  title: string | null;
  note: string | null;
  pagesRead: number;
  wordsRead: number | null;
  durationSeconds: number;
  avgWpm: number;
  startProgressPercent: number | null;
  endProgressPercent: number | null;
  startChapterNumber: number | null;
  endChapterNumber: number | null;
  highlightsCount: number;
  postConfig: unknown;
  createdAt: Date;
  postedAt: Date | null;
  author: PublicAuthorPreview;
  book: PublicBookPreview;
}): ExplorePostItemDto {
  const postConfig = parseSessionPostConfig(row.postConfig);
  const showWpm = postConfig?.showWpm !== false;
  const showDuration = postConfig?.showDuration !== false;
  const showPages = postConfig?.showPages !== false;

  const base: ExplorePostItemDto = {
    id: row.id,
    type: "session",
    title: row.title,
    content: buildSanitizedSessionContent({
      note: row.note,
      durationSeconds: row.durationSeconds,
      pagesRead: row.pagesRead,
      showDuration,
      showPages,
    }),
    note: row.note,
    createdAt: (row.postedAt || row.createdAt).toISOString(),
    author: row.author,
    book: row.book,
    avgWpm: showWpm ? row.avgWpm : null,
    wordsRead: showPages ? row.wordsRead : null,
    startProgressPercent: row.startProgressPercent,
    endProgressPercent: row.endProgressPercent,
    startChapterNumber: row.startChapterNumber,
    endChapterNumber: row.endChapterNumber,
    highlightsCount: row.highlightsCount,
    postConfig,
  };

  if (showDuration) {
    base.durationSeconds = row.durationSeconds;
  }
  if (showPages) {
    base.pagesRead = row.pagesRead;
  }
  return base;
}

function calculateStreak(sessions: { createdAt: Date }[]): number {
  if (!sessions.length) return 0;
  const activeDays = new Set(
    sessions.map(({ createdAt }) => Date.parse(readingDay.format(createdAt))),
  );
  let streakDay = Date.parse(readingDay.format(new Date()));
  if (!activeDays.has(streakDay)) streakDay -= dayMs;
  let currentStreakDays = 0;
  while (activeDays.has(streakDay)) {
    currentStreakDays++;
    streakDay -= dayMs;
  }
  return currentStreakDays;
}

export async function generateUniqueUsername(
  name: string,
  excludeUserId?: string,
): Promise<string> {
  let base = (name || "nakama")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 24);
  if (!base || base.length < 3) base = "nakama";

  let candidate = base;
  let suffix = 1;
  while (true) {
    const [existing] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.username, candidate))
      .limit(1);
    if (!existing || (excludeUserId && existing.id === excludeUserId)) break;
    candidate = `${base}${suffix}`;
    suffix++;
  }
  return candidate;
}

export async function getSocialProfile(
  targetUserIdOrUsername: string,
  currentUserId?: string,
): Promise<SocialProfileDto> {
  const cleanHandle = targetUserIdOrUsername
    .replace(/^@/, "")
    .trim()
    .toLowerCase();

  let [targetUser] = await db
    .select()
    .from(user)
    .where(
      or(
        eq(user.username, cleanHandle),
        eq(user.username, targetUserIdOrUsername),
        eq(user.id, targetUserIdOrUsername),
      ),
    )
    .limit(1);

  if (!targetUser) {
    throw new HttpError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  if (currentUserId && currentUserId !== targetUser.id) {
    const [blockRow] = await db
      .select({ id: userBlocks.id })
      .from(userBlocks)
      .where(
        or(
          and(
            eq(userBlocks.blockerUserId, currentUserId),
            eq(userBlocks.blockedUserId, targetUser.id),
          ),
          and(
            eq(userBlocks.blockerUserId, targetUser.id),
            eq(userBlocks.blockedUserId, currentUserId),
          ),
        ),
      )
      .limit(1);
    if (blockRow) {
      throw new HttpError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
    }
  }

  // Auto-generate unique username for legacy users without a handle
  if (!targetUser.username) {
    const generatedUsername = await generateUniqueUsername(
      targetUser.name,
      targetUser.id,
    );
    await db
      .update(user)
      .set({ username: generatedUsername })
      .where(eq(user.id, targetUser.id));
    targetUser = { ...targetUser, username: generatedUsername };
  }

  // Fetch independent profile metrics, relations, and activities in parallel.
  const isSelf = currentUserId === targetUser.id;
  const callerEmail = targetUser.email.trim().toLowerCase();

  const [
    [followerCountRow],
    [userFollowingCountRow],
    [commFollowingCountRow],
    [pubFollowingCountRow],
    [booksPublishedRow],
    [readingDurationRow],
    followRow,
    managedPubRows,
    managedCommunityRows,
    shelfRows,
    reviewRows,
    quoteRows,
    sessionRows,
    noteRows,
    approvedRow,
  ] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)` })
      .from(userFollows)
      .where(eq(userFollows.followingUserId, targetUser.id)),
    db
      .select({ count: sql<number>`count(*)` })
      .from(userFollows)
      .where(eq(userFollows.followerUserId, targetUser.id)),
    db
      .select({ count: sql<number>`count(*)` })
      .from(communityCalendarFollowers)
      .where(eq(communityCalendarFollowers.userId, targetUser.id)),
    db
      .select({ count: sql<number>`count(*)` })
      .from(publisherFollowers)
      .where(eq(publisherFollowers.userId, targetUser.id)),
    db
      .select({ count: sql<number>`count(*)` })
      .from(books)
      .where(
        and(eq(books.authorUserId, targetUser.id), eq(books.isArchived, false)),
      ),
    db
      .select({
        totalSeconds: sql<number>`coalesce(sum(${readingSessions.durationSeconds}), 0)`,
      })
      .from(readingSessions)
      .where(eq(readingSessions.userId, targetUser.id)),
    currentUserId && currentUserId !== targetUser.id
      ? db
          .select({
            id: userFollows.id,
            isSubscribedUpdates: userFollows.isSubscribedUpdates,
          })
          .from(userFollows)
          .where(
            and(
              eq(userFollows.followerUserId, currentUserId),
              eq(userFollows.followingUserId, targetUser.id),
            ),
          )
          .limit(1)
          .then((rows) => rows[0] ?? null)
      : Promise.resolve(null),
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
        rejectionReason: publishers.rejectionReason,
        role: publisherMembers.role,
      })
      .from(publisherMembers)
      .innerJoin(publishers, eq(publisherMembers.publisherId, publishers.id))
      .where(eq(publisherMembers.userId, targetUser.id)),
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
        rejectionReason: communityCalendars.rejectionReason,
        role: communityCalendarMembers.role,
      })
      .from(communityCalendars)
      .innerJoin(
        communityCalendarMembers,
        eq(communityCalendars.id, communityCalendarMembers.calendarId),
      )
      .where(eq(communityCalendarMembers.userId, targetUser.id)),
    db
      .select({
        shelf: userShelves,
        book: books,
        publisher: {
          name: publishers.name,
          slug: publishers.slug,
          logoUrl: publishers.logoUrl,
        },
        authorUserImage: user.image,
        authorUsername: user.username,
      })
      .from(userShelves)
      .innerJoin(books, eq(userShelves.bookId, books.id))
      .leftJoin(publishers, eq(books.publisherId, publishers.id))
      .leftJoin(user, eq(books.authorUserId, user.id))
      .where(
        and(
          eq(userShelves.userId, targetUser.id),
          eq(books.isArchived, false),
          or(
            eq(userShelves.shelfStatus, "reading"),
            eq(userShelves.shelfStatus, "finished"),
          ),
        ),
      )
      .orderBy(desc(userShelves.updatedAt))
      .limit(60),
    db
      .select({
        review: bookReviews,
        book: books,
        publisher: {
          name: publishers.name,
          slug: publishers.slug,
          logoUrl: publishers.logoUrl,
        },
        authorUserImage: user.image,
        authorUsername: user.username,
      })
      .from(bookReviews)
      .innerJoin(books, eq(bookReviews.bookId, books.id))
      .leftJoin(publishers, eq(books.publisherId, publishers.id))
      .leftJoin(user, eq(books.authorUserId, user.id))
      .where(
        and(eq(bookReviews.userId, targetUser.id), eq(books.isArchived, false)),
      )
      .orderBy(desc(bookReviews.createdAt))
      .limit(30),
    db
      .select({ quote: bookHighlights, book: books })
      .from(bookHighlights)
      .innerJoin(books, eq(bookHighlights.bookId, books.id))
      .where(
        and(
          eq(bookHighlights.userId, targetUser.id),
          eq(bookHighlights.isPosted, true),
          eq(books.isArchived, false),
        ),
      )
      .orderBy(desc(bookHighlights.createdAt))
      .limit(30),
    db
      .select({ session: readingSessions, book: books })
      .from(readingSessions)
      .innerJoin(books, eq(readingSessions.bookId, books.id))
      .where(
        and(
          eq(readingSessions.userId, targetUser.id),
          eq(readingSessions.isPosted, true),
          eq(books.isArchived, false),
        ),
      )
      .orderBy(desc(readingSessions.createdAt))
      .limit(30),
    db
      .select(CREATOR_POST_SUMMARY_SELECT)
      .from(creatorPosts)
      .where(
        and(
          eq(creatorPosts.authorUserId, targetUser.id),
          eq(creatorPosts.postType, "note"),
          eq(creatorPosts.status, "published"),
          eq(creatorPosts.accessTier, "free"),
          isNull(creatorPosts.moderatedAt),
        ),
      )
      .orderBy(desc(creatorPosts.publishedAt), desc(creatorPosts.createdAt))
      .limit(30),
    isSelf
      ? db
          .select({ id: publisherApprovedWriters.id })
          .from(publisherApprovedWriters)
          .where(
            and(
              ne(publisherApprovedWriters.status, "revoked"),
              callerEmail
                ? or(
                    eq(publisherApprovedWriters.userId, targetUser.id),
                    ilike(publisherApprovedWriters.invitedEmail, callerEmail),
                  )
                : eq(publisherApprovedWriters.userId, targetUser.id),
            ),
          )
          .limit(1)
          .then((rows) => rows[0] ?? null)
      : Promise.resolve(null),
  ]);

  const totalFollowingCount =
    Number(userFollowingCountRow?.count || 0) +
    Number(commFollowingCountRow?.count || 0) +
    Number(pubFollowingCountRow?.count || 0);

  const totalReadingMinutes = Math.round(
    Number(readingDurationRow?.totalSeconds || 0) / 60,
  );

  const isFollowing = Boolean(followRow);
  const isSubscribedUpdates = followRow?.isSubscribedUpdates ?? false;

  const visiblePubRows = isSelf
    ? managedPubRows
    : managedPubRows.filter((p) => p.verificationStatus === "verified");

  const managedPublishers: ManagedPublisherSummaryDto[] = visiblePubRows.map(
    (p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      description: p.description,
      logoUrl: p.logoUrl,
      headerImageUrl: p.headerImageUrl,
      city: p.city,
      topics: p.topics ?? [],
      verificationStatus: p.verificationStatus,
      rejectionReason: isSelf ? p.rejectionReason : null,
      role: p.role,
    }),
  );

  const pubMember = visiblePubRows[0] || null;

  const visibleCommunityRows = isSelf
    ? managedCommunityRows
    : managedCommunityRows.filter((c) => c.verificationStatus === "verified");

  const managedCommunities: ManagedCommunitySummaryDto[] =
    visibleCommunityRows.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description,
      avatarUrl: c.avatarUrl,
      coverUrl: c.coverUrl,
      city: c.city,
      verificationStatus:
        c.verificationStatus as ManagedCommunitySummaryDto["verificationStatus"],
      rejectionReason: isSelf ? c.rejectionReason : null,
      role: c.role as ManagedCommunitySummaryDto["role"],
    }));

  const ownedCommunity =
    visibleCommunityRows.find((c) => c.role === "owner") ||
    visibleCommunityRows[0] ||
    null;

  // Get author's published books
  let publishedBooks: BookSummaryDto[] = [];
  if (
    targetUser.authorStatus === "verified" ||
    Number(booksPublishedRow?.count || 0) > 0
  ) {
    const bookRows = await db
      .select({
        book: books,
        publisher: {
          name: publishers.name,
          slug: publishers.slug,
          logoUrl: publishers.logoUrl,
        },
      })
      .from(books)
      .leftJoin(publishers, eq(books.publisherId, publishers.id))
      .where(
        and(eq(books.authorUserId, targetUser.id), eq(books.isArchived, false)),
      )
      .orderBy(desc(books.publishedYear));
    publishedBooks = bookRows.map(({ book, publisher }) =>
      toBookSummary(book, publisher, targetUser.image, targetUser.username),
    );
  }

  const publicShelves: ShelfItemDto[] = shelfRows.map(
    ({ shelf, book, publisher, authorUserImage, authorUsername }) => ({
      id: shelf.id,
      bookId: shelf.bookId,
      book: toBookSummary(book, publisher, authorUserImage, authorUsername),
      shelfStatus: shelf.shelfStatus as ShelfItemDto["shelfStatus"],
      favorite: shelf.favorite,
      progressPercent: shelf.progressPercent,
      updatedAt: shelf.updatedAt.toISOString(),
    }),
  );

  const publicReviews: PublicProfileReviewDto[] = reviewRows.map(
    ({ review, book, publisher, authorUserImage, authorUsername }) => ({
      id: review.id,
      rating: review.ratingHalfSteps / 2,
      content: review.content,
      createdAt: review.createdAt.toISOString(),
      book: toBookSummary(book, publisher, authorUserImage, authorUsername),
    }),
  );

  const authorPreview = {
    id: targetUser.id,
    name: targetUser.name,
    username: targetUser.username,
    image: targetUser.image,
  };

  const publicActivities: ExplorePostItemDto[] = [
    ...reviewRows.map(({ review, book }) => ({
      id: review.id,
      type: "review" as const,
      content: review.content,
      createdAt: review.createdAt.toISOString(),
      author: authorPreview,
      book: {
        id: book.id,
        slug: book.slug,
        title: book.title,
        author: book.author,
        coverColor: book.coverColor,
        coverUrl: book.coverUrl,
        publishedYear: book.publishedYear,
        genres: (book.genres as string[]) || [],
        pageCount: book.pageCount,
      },
      rating: review.ratingHalfSteps / 2,
    })),
    ...quoteRows.map(({ quote, book }) =>
      mapPublicQuoteRow({
        id: quote.id,
        selectedText: quote.selectedText,
        note: quote.note,
        postCaption: quote.postCaption,
        postConfig: quote.postConfig,
        color: quote.color,
        chapterNumber: quote.chapterNumber,
        pageNumber: quote.pageNumber,
        createdAt: quote.createdAt,
        postedAt: quote.postedAt,
        author: authorPreview,
        book: {
          id: book.id,
          slug: book.slug,
          title: book.title,
          author: book.author,
          coverColor: book.coverColor,
          coverUrl: book.coverUrl,
          publishedYear: book.publishedYear,
          genres: (book.genres as string[]) || [],
          pageCount: book.pageCount,
        },
      }),
    ),
    ...sessionRows.map(({ session, book }) =>
      mapPublicSessionRow({
        id: session.id,
        title: session.title,
        note: session.note,
        pagesRead: session.pagesRead,
        wordsRead: session.wordsRead,
        durationSeconds: session.durationSeconds,
        avgWpm: session.avgWpm,
        startProgressPercent: session.startProgressPercent,
        endProgressPercent: session.endProgressPercent,
        startChapterNumber: session.startChapterNumber,
        endChapterNumber: session.endChapterNumber,
        highlightsCount: session.highlightsCount,
        postConfig: session.postConfig,
        createdAt: session.createdAt,
        postedAt: session.postedAt,
        author: authorPreview,
        book: {
          id: book.id,
          slug: book.slug,
          title: book.title,
          author: book.author,
          coverColor: book.coverColor,
          coverUrl: book.coverUrl,
          publishedYear: book.publishedYear,
          genres: (book.genres as string[]) || [],
          pageCount: book.pageCount,
        },
      }),
    ),
  ];

  publicActivities.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  const publicNotes: CreatorPostDto[] =
    noteRows.length > 0
      ? await hydrateCreatorPosts(noteRows, {
          viewerUserId: currentUserId ?? null,
          viewerHasPaidAccess: false,
          includeFullBody: true,
        })
      : [];

  const booksCompletedCount = publicShelves.filter(
    (item) => item.shelfStatus === "finished",
  ).length;

  const isApprovedWriter = Boolean(approvedRow);
  const isPublisherEditorial = managedPubRows.some(
    (p) => p.role === "owner" || p.role === "editor",
  );
  const canAccessAuthorStudio =
    targetUser.authorStatus === "verified" ||
    isApprovedWriter ||
    isPublisherEditorial;

  return {
    id: targetUser.id,
    name: targetUser.name,
    username: targetUser.username,
    image: targetUser.image,
    headerImage: targetUser.socialLinks?.headerImage ?? null,
    bio: targetUser.bio ?? "",
    locationCity: targetUser.locationCity,
    socialLinks: targetUser.socialLinks ?? null,
    authorStatus: targetUser.authorStatus,
    followersCount: Number(followerCountRow?.count || 0),
    followingCount: totalFollowingCount,
    isFollowing,
    isSubscribedUpdates,
    ...(isSelf ? { isApprovedWriter, canAccessAuthorStudio } : {}),
    booksPublishedCount: Number(booksPublishedRow?.count || 0),
    totalReadingMinutes,
    isPublisher: !!pubMember,
    publisherSlug: pubMember?.slug ?? null,
    publisherName: pubMember?.name ?? null,
    isCommunityOwner: !!ownedCommunity,
    ownedCommunitySlug: ownedCommunity?.slug ?? null,
    ownedCommunityName: ownedCommunity?.name ?? null,
    managedCommunities,
    managedPublishers,
    publishedBooks,
    publicShelves,
    publicReviews,
    publicActivities,
    publicNotes,
    booksCompletedCount,
    createdAt: targetUser.createdAt.toISOString(),
  };
}

export async function updateMySocialProfile(
  userId: string,
  input: UpdateProfileBioInput,
): Promise<SocialProfileDto> {
  const [existingUser] = await db
    .select()
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  if (!existingUser) {
    throw new HttpError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  const updateData: Partial<typeof user.$inferInsert> = {};

  if (input.name !== undefined) {
    const trimmedName = input.name.trim();
    if (trimmedName) {
      updateData.name = trimmedName;
    }
  }

  if (input.username !== undefined) {
    const cleanUsername = input.username
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "");
    if (cleanUsername && cleanUsername !== existingUser.username) {
      const [collision] = await db
        .select({ id: user.id })
        .from(user)
        .where(
          and(eq(user.username, cleanUsername), sql`${user.id} != ${userId}`),
        )
        .limit(1);
      if (collision) {
        throw new HttpError(
          409,
          "USERNAME_TAKEN",
          `Username @${cleanUsername} sudah digunakan. Silakan pilih handle lain.`,
        );
      }
      updateData.username = cleanUsername;
    }
  }

  if (input.image !== undefined) {
    updateData.image = input.image?.trim() || null;
  }

  if (input.bio !== undefined) updateData.bio = input.bio;
  if (input.locationCity !== undefined)
    updateData.locationCity = input.locationCity;

  if (input.socialLinks !== undefined || input.headerImage !== undefined) {
    const currentSocial = existingUser.socialLinks || {};
    const mergedSocial = {
      ...currentSocial,
      ...(input.socialLinks || {}),
    };
    if (input.headerImage !== undefined) {
      mergedSocial.headerImage = input.headerImage?.trim() || undefined;
    }
    updateData.socialLinks = mergedSocial;
  }

  if (Object.keys(updateData).length > 0) {
    await db.update(user).set(updateData).where(eq(user.id, userId));
  }

  return getSocialProfile(userId, userId);
}

export async function followUser(
  followerUserId: string,
  targetUserId: string,
  isSubscribedUpdates = true,
): Promise<{ success: boolean; isFollowing: boolean }> {
  if (followerUserId === targetUserId) {
    throw new HttpError(
      400,
      "CANNOT_FOLLOW_SELF",
      "Tidak dapat mengikuti diri sendiri.",
    );
  }

  const [targetUser] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, targetUserId))
    .limit(1);

  if (!targetUser) {
    throw new HttpError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  const [blockRow] = await db
    .select({ id: userBlocks.id })
    .from(userBlocks)
    .where(
      or(
        and(
          eq(userBlocks.blockerUserId, followerUserId),
          eq(userBlocks.blockedUserId, targetUserId),
        ),
        and(
          eq(userBlocks.blockerUserId, targetUserId),
          eq(userBlocks.blockedUserId, followerUserId),
        ),
      ),
    )
    .limit(1);
  if (blockRow) {
    throw new HttpError(
      403,
      "USER_BLOCKED",
      "Tidak dapat mengikuti pengguna ini karena hubungan akun diblokir.",
    );
  }

  const [existingFollow] = await db
    .select({ id: userFollows.id })
    .from(userFollows)
    .where(
      and(
        eq(userFollows.followerUserId, followerUserId),
        eq(userFollows.followingUserId, targetUserId),
      ),
    )
    .limit(1);

  await db
    .insert(userFollows)
    .values({
      followerUserId,
      followingUserId: targetUserId,
      isSubscribedUpdates,
    })
    .onConflictDoUpdate({
      target: [userFollows.followerUserId, userFollows.followingUserId],
      set: {
        isSubscribedUpdates,
        updatedAt: new Date(),
      },
    });

  if (!existingFollow) {
    await incrementAnalyticsRollup(db, {
      entityType: "user",
      entityId: targetUserId,
      followersDelta: 1,
    });
    await incrementAnalyticsRollup(db, {
      entityType: "author",
      entityId: targetUserId,
      followersDelta: 1,
    });
  }

  return { success: true, isFollowing: true };
}

export async function unfollowUser(
  followerUserId: string,
  targetUserId: string,
): Promise<{ success: boolean; isFollowing: boolean }> {
  const deleted = await db
    .delete(userFollows)
    .where(
      and(
        eq(userFollows.followerUserId, followerUserId),
        eq(userFollows.followingUserId, targetUserId),
      ),
    )
    .returning({ id: userFollows.id });

  if (deleted.length > 0) {
    await incrementAnalyticsRollup(db, {
      entityType: "user",
      entityId: targetUserId,
      followersDelta: -1,
    });
    await incrementAnalyticsRollup(db, {
      entityType: "author",
      entityId: targetUserId,
      followersDelta: -1,
    });
  }

  return { success: true, isFollowing: false };
}

export async function applyOfficialAuthor(
  userId: string,
  input: ApplyAuthorInput,
) {
  const [existingUser] = await db
    .select({
      authorStatus: user.authorStatus,
      socialLinks: user.socialLinks,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  if (existingUser?.authorStatus === "verified") {
    throw new HttpError(
      400,
      "AUTHOR_APPLICATION_ALREADY_EXISTS",
      "Akun Anda sudah berstatus sebagai Penulis Resmi.",
    );
  }

  const [pendingApp] = await db
    .select({ id: authorApplications.id })
    .from(authorApplications)
    .where(
      and(
        eq(authorApplications.userId, userId),
        eq(authorApplications.status, "pending"),
      ),
    )
    .limit(1);

  if (pendingApp) {
    throw new HttpError(
      400,
      "AUTHOR_APPLICATION_ALREADY_EXISTS",
      "Pengajuan penulis Anda sedang diproses atau sudah diverifikasi.",
    );
  }

  const resolvedDisplayName = input.displayName.trim();

  if (input.claimedBookId) {
    const [claimedBook] = await db
      .select({ id: books.id, authorUserId: books.authorUserId })
      .from(books)
      .where(eq(books.id, input.claimedBookId))
      .limit(1);

    if (!claimedBook) {
      throw new HttpError(
        404,
        "BOOK_NOT_FOUND",
        "Buku yang diklaim tidak ditemukan di katalog.",
      );
    }
    if (claimedBook.authorUserId && claimedBook.authorUserId !== userId) {
      throw new HttpError(
        409,
        "BOOK_ALREADY_CLAIMED",
        "Buku tersebut sudah tertaut ke akun Penulis Resmi lain.",
      );
    }
  }

  let result: typeof authorApplications.$inferSelect;
  try {
    result = await db.transaction(async (tx) => {
      const [insertedApp] = await tx
        .insert(authorApplications)
        .values({
          userId,
          displayName: resolvedDisplayName,
          bio: input.bio,
          portfolioUrl: input.portfolioUrl || null,
          avatarUrl: input.avatarImage?.trim() || null,
          locationCity: input.locationCity?.trim() || null,
          socialLinks: input.socialLinks ?? null,
          claimedBookId: input.claimedBookId || null,
          verificationDocuments: input.verificationDocuments ?? null,
          status: "pending",
        })
        .returning();

      // Only mark authorStatus as pending; proposed profile fields are synced upon admin approval.
      await tx
        .update(user)
        .set({ authorStatus: "pending", updatedAt: new Date() })
        .where(eq(user.id, userId));

      return insertedApp;
    });
  } catch (err) {
    const pgErr = err as { code?: string; cause?: { code?: string } };
    const code = pgErr?.code ?? pgErr?.cause?.code;
    if (code === "23505") {
      throw new HttpError(
        400,
        "AUTHOR_APPLICATION_ALREADY_EXISTS",
        "Pengajuan penulis Anda sedang diproses atau sudah diverifikasi.",
      );
    }
    if (code === "23503") {
      throw new HttpError(
        404,
        "BOOK_NOT_FOUND",
        "Buku yang diklaim tidak ditemukan di katalog.",
      );
    }
    throw err;
  }

  return {
    id: result.id,
    userId: result.userId,
    displayName: result.displayName,
    bio: result.bio,
    portfolioUrl: result.portfolioUrl,
    avatarUrl: result.avatarUrl,
    locationCity: result.locationCity,
    socialLinks: result.socialLinks,
    claimedBookId: result.claimedBookId,
    verificationDocuments: result.verificationDocuments,
    status: result.status,
    createdAt: result.createdAt.toISOString(),
  };
}

function nonAdminUserCondition() {
  const staffChecks = INTERNAL_STAFF_ROLES.map(
    (staffRole) =>
      sql`(',' || replace(${user.role}, ' ', '') || ',') not like ${`%,${staffRole},%`}`,
  );
  return sql`(${user.role} is null or (${sql.join(staffChecks, sql` and `)}))`;
}

async function loadUserDirectoryStats(
  userIds: string[],
  currentUserId?: string,
) {
  const followerCountMap = new Map<string, number>();
  const bookCountMap = new Map<string, number>();
  const finishedCountMap = new Map<string, number>();
  const followedSet = new Set<string>();

  if (userIds.length === 0) {
    return { followerCountMap, bookCountMap, finishedCountMap, followedSet };
  }

  const userIdList = sql.join(
    userIds.map((id) => sql`${id}`),
    sql`, `,
  );
  const isFollowingSql = currentUserId
    ? sql`COALESCE(bool_or(${userFollows.followerUserId} = ${currentUserId}), false)`
    : sql`false`;

  type StatRow = {
    kind: "followers" | "books" | "finished";
    user_id: string;
    cnt: string | number;
    is_following: boolean;
  };

  // Single consolidated query across follows, authored books, and finished shelves
  // to stay well within pg.Pool (max: 10) and explore query budgets.
  const res = await db.execute<StatRow>(sql`
    SELECT 'followers'::text AS kind,
           ${userFollows.followingUserId} AS user_id,
           COUNT(*)::int AS cnt,
           ${isFollowingSql} AS is_following
    FROM ${userFollows}
    WHERE ${userFollows.followingUserId} IN (${userIdList})
    GROUP BY ${userFollows.followingUserId}

    UNION ALL

    SELECT 'books'::text AS kind,
           ${books.authorUserId} AS user_id,
           COUNT(*)::int AS cnt,
           false AS is_following
    FROM ${books}
    WHERE ${books.authorUserId} IN (${userIdList})
    GROUP BY ${books.authorUserId}

    UNION ALL

    SELECT 'finished'::text AS kind,
           ${userShelves.userId} AS user_id,
           COUNT(*)::int AS cnt,
           false AS is_following
    FROM ${userShelves}
    WHERE ${userShelves.userId} IN (${userIdList})
      AND ${userShelves.shelfStatus} = 'finished'
    GROUP BY ${userShelves.userId}
  `);

  for (const row of res.rows) {
    if (!row.user_id) continue;
    const count = Number(row.cnt || 0);
    if (row.kind === "followers") {
      followerCountMap.set(row.user_id, count);
      if (row.is_following) {
        followedSet.add(row.user_id);
      }
    } else if (row.kind === "books") {
      bookCountMap.set(row.user_id, count);
    } else if (row.kind === "finished") {
      finishedCountMap.set(row.user_id, count);
    }
  }

  return { followerCountMap, bookCountMap, finishedCountMap, followedSet };
}

export async function exploreAuthors(
  currentUserId?: string,
  query?: string,
): Promise<AuthorDirectoryItemDto[]> {
  const searchPattern = query?.trim() ? `%${query.trim()}%` : null;
  const authorRows = await db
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
    .where(
      and(
        nonAdminUserCondition(),
        ne(user.authorStatus, "rejected"),
        or(
          eq(user.authorStatus, "verified"),
          sql`exists (select 1 from ${books} where ${books.authorUserId} = ${user.id})`,
        ),
        searchPattern
          ? or(
              ilike(user.name, searchPattern),
              ilike(user.username, searchPattern),
            )
          : undefined,
      ),
    )
    .orderBy(desc(user.createdAt))
    .limit(50);

  const authorIds = authorRows.map((a) => a.id);
  const { followerCountMap, bookCountMap, followedSet } =
    await loadUserDirectoryStats(authorIds, currentUserId);

  return authorRows.map((a) => ({
    id: a.id,
    name: a.name,
    username: a.username,
    image: a.image,
    bio: a.bio,
    locationCity: a.locationCity,
    authorStatus: a.authorStatus,
    bookCount: bookCountMap.get(a.id) ?? 0,
    followerCount: followerCountMap.get(a.id) ?? 0,
    isFollowing: currentUserId ? followedSet.has(a.id) : false,
  }));
}

export async function exploreReaders(
  currentUserId?: string,
  query?: string,
): Promise<ReaderDirectoryItemDto[]> {
  const searchPattern = query?.trim() ? `%${query.trim()}%` : null;
  const userRows = await db
    .select({
      id: user.id,
      name: user.name,
      username: user.username,
      image: user.image,
      bio: user.bio,
      locationCity: user.locationCity,
    })
    .from(user)
    .where(
      and(
        nonAdminUserCondition(),
        searchPattern
          ? or(
              ilike(user.name, searchPattern),
              ilike(user.username, searchPattern),
            )
          : undefined,
      ),
    )
    .orderBy(desc(user.createdAt))
    .limit(50);

  const userIds = userRows.map((u) => u.id);
  if (userIds.length === 0) return [];

  const [{ followerCountMap, finishedCountMap, followedSet }, allSessions] =
    await Promise.all([
      loadUserDirectoryStats(userIds, currentUserId),
      db
        .select({
          userId: readingSessions.userId,
          createdAt: readingSessions.createdAt,
        })
        .from(readingSessions)
        .where(inArray(readingSessions.userId, userIds))
        .orderBy(desc(readingSessions.createdAt)),
    ]);

  const sessionsByUser = new Map<string, { createdAt: Date }[]>();
  for (const row of allSessions) {
    const list = sessionsByUser.get(row.userId);
    if (list) list.push({ createdAt: row.createdAt });
    else sessionsByUser.set(row.userId, [{ createdAt: row.createdAt }]);
  }

  return userRows.map((u) => ({
    id: u.id,
    name: u.name,
    username: u.username,
    image: u.image,
    bio: u.bio,
    locationCity: u.locationCity,
    booksReadCount: finishedCountMap.get(u.id) ?? 0,
    streakDays: calculateStreak(sessionsByUser.get(u.id) ?? []),
    followerCount: followerCountMap.get(u.id) ?? 0,
    isFollowing: currentUserId ? followedSet.has(u.id) : false,
  }));
}

export async function getUserFollowers(
  usernameOrId: string,
  currentUserId?: string,
): Promise<SocialRelationItemDto[]> {
  const profile = await getSocialProfile(usernameOrId, currentUserId);
  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      username: user.username,
      image: user.image,
      bio: user.bio,
      authorStatus: user.authorStatus,
    })
    .from(userFollows)
    .innerJoin(user, eq(userFollows.followerUserId, user.id))
    .where(eq(userFollows.followingUserId, profile.id))
    .orderBy(desc(userFollows.createdAt))
    .limit(50);

  const otherIds = rows
    .map((r) => r.id)
    .filter((id) => currentUserId && id !== currentUserId);

  const followedRows =
    currentUserId && otherIds.length > 0
      ? await db
          .select({ followingUserId: userFollows.followingUserId })
          .from(userFollows)
          .where(
            and(
              eq(userFollows.followerUserId, currentUserId),
              inArray(userFollows.followingUserId, otherIds),
            ),
          )
      : [];
  const followedSet = new Set(followedRows.map((f) => f.followingUserId));

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    username: r.username,
    image: r.image,
    bio: r.bio,
    role: r.authorStatus === "verified" ? "Penulis Resmi" : "Pembaca",
    type: r.authorStatus === "verified" ? "author" : "user",
    href: `/u/@${r.username || r.id}`,
    isFollowing: currentUserId ? followedSet.has(r.id) : false,
  }));
}

export async function getUserFollowing(
  usernameOrId: string,
  currentUserId?: string,
): Promise<SocialRelationItemDto[]> {
  const profile = await getSocialProfile(usernameOrId, currentUserId);

  const [userRows, commRows, pubRows] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        username: user.username,
        image: user.image,
        bio: user.bio,
        authorStatus: user.authorStatus,
      })
      .from(userFollows)
      .innerJoin(user, eq(userFollows.followingUserId, user.id))
      .where(eq(userFollows.followerUserId, profile.id))
      .orderBy(desc(userFollows.createdAt))
      .limit(50),
    db
      .select({
        id: communityCalendars.id,
        name: communityCalendars.name,
        slug: communityCalendars.slug,
        avatarUrl: communityCalendars.avatarUrl,
        description: communityCalendars.description,
        city: communityCalendars.city,
      })
      .from(communityCalendarFollowers)
      .innerJoin(
        communityCalendars,
        eq(communityCalendarFollowers.calendarId, communityCalendars.id),
      )
      .where(
        and(
          eq(communityCalendarFollowers.userId, profile.id),
          eq(communityCalendars.verificationStatus, "verified"),
        ),
      )
      .orderBy(desc(communityCalendarFollowers.createdAt))
      .limit(50),
    db
      .select({
        id: publishers.id,
        name: publishers.name,
        slug: publishers.slug,
        logoUrl: publishers.logoUrl,
        description: publishers.description,
        city: publishers.city,
      })
      .from(publisherFollowers)
      .innerJoin(publishers, eq(publisherFollowers.publisherId, publishers.id))
      .where(
        and(
          eq(publisherFollowers.userId, profile.id),
          eq(publishers.verificationStatus, "verified"),
        ),
      )
      .orderBy(desc(publisherFollowers.createdAt))
      .limit(50),
  ]);

  const isOwnList = Boolean(currentUserId && currentUserId === profile.id);
  const userIds = userRows.map((r) => r.id);
  const commIds = commRows.map((c) => c.id);
  const pubIds = pubRows.map((p) => p.id);

  const [viewerUserFollows, viewerCommFollows, viewerPubFollows] =
    currentUserId && !isOwnList
      ? await Promise.all([
          userIds.length > 0
            ? db
                .select({ id: userFollows.followingUserId })
                .from(userFollows)
                .where(
                  and(
                    eq(userFollows.followerUserId, currentUserId),
                    inArray(userFollows.followingUserId, userIds),
                  ),
                )
            : Promise.resolve([]),
          commIds.length > 0
            ? db
                .select({ id: communityCalendarFollowers.calendarId })
                .from(communityCalendarFollowers)
                .where(
                  and(
                    eq(communityCalendarFollowers.userId, currentUserId),
                    inArray(communityCalendarFollowers.calendarId, commIds),
                  ),
                )
            : Promise.resolve([]),
          pubIds.length > 0
            ? db
                .select({ id: publisherFollowers.publisherId })
                .from(publisherFollowers)
                .where(
                  and(
                    eq(publisherFollowers.userId, currentUserId),
                    inArray(publisherFollowers.publisherId, pubIds),
                  ),
                )
            : Promise.resolve([]),
        ])
      : [[], [], []];

  const viewerUserSet = new Set(viewerUserFollows.map((r) => r.id));
  const viewerCommSet = new Set(viewerCommFollows.map((r) => r.id));
  const viewerPubSet = new Set(viewerPubFollows.map((r) => r.id));

  const results: SocialRelationItemDto[] = [
    ...userRows.map((r) => ({
      id: r.id,
      name: r.name,
      username: r.username,
      image: r.image,
      bio: r.bio,
      role: r.authorStatus === "verified" ? "Penulis Resmi" : "Pembaca",
      type: (r.authorStatus === "verified" ? "author" : "user") as
        "author" | "user",
      href: `/u/@${r.username || r.id}`,
      isFollowing: isOwnList
        ? true
        : currentUserId
          ? currentUserId === r.id || viewerUserSet.has(r.id)
          : false,
    })),
    ...commRows.map((c) => ({
      id: c.id,
      name: c.name,
      username: c.slug,
      image: c.avatarUrl,
      bio:
        c.description ||
        (c.city ? `Komunitas Literasi ${c.city}` : "Komunitas Literasi"),
      role: "Komunitas Literasi",
      type: "community" as const,
      href: `/c/${c.slug}`,
      isFollowing: isOwnList
        ? true
        : currentUserId
          ? viewerCommSet.has(c.id)
          : false,
    })),
    ...pubRows.map((p) => ({
      id: p.id,
      name: p.name,
      username: p.slug,
      image: p.logoUrl,
      bio:
        p.description ||
        (p.city ? `Mitra Penerbit ${p.city}` : "Mitra Penerbit Resmi"),
      role: "Mitra Penerbit Resmi",
      type: "publisher" as const,
      href: `/p/${p.slug}`,
      isFollowing: isOwnList
        ? true
        : currentUserId
          ? viewerPubSet.has(p.id)
          : false,
    })),
  ];

  return results;
}

async function getViewerExploreContext(viewerUserId?: string): Promise<{
  blockedIds: string[];
  hasPaidAccess: boolean;
}> {
  if (!viewerUserId) {
    return { blockedIds: [], hasPaidAccess: false };
  }
  const now = new Date();
  const res = await db.execute<{
    blocked_ids: string[] | null;
    has_paid_access: boolean;
    role: string | null;
  }>(sql`
    SELECT
      COALESCE(
        (
          SELECT array_agg(DISTINCT CASE WHEN ${userBlocks.blockerUserId} = ${viewerUserId} THEN ${userBlocks.blockedUserId} ELSE ${userBlocks.blockerUserId} END)
          FROM ${userBlocks}
          WHERE ${userBlocks.blockerUserId} = ${viewerUserId} OR ${userBlocks.blockedUserId} = ${viewerUserId}
        ),
        ARRAY[]::text[]
      ) AS blocked_ids,
      EXISTS (
        SELECT 1 FROM ${memberships}
        WHERE ${memberships.userId} = ${viewerUserId}
          AND ${memberships.expiresAt} > ${now}
          AND ${memberships.canceledAt} IS NULL
      ) AS has_paid_access,
      (SELECT ${user.role} FROM ${user} WHERE ${user.id} = ${viewerUserId} LIMIT 1) AS role
  `);
  const row = res.rows[0];
  return {
    blockedIds: Array.isArray(row?.blocked_ids) ? row.blocked_ids : [],
    hasPaidAccess:
      Boolean(row?.has_paid_access) || hasStaffAccess(row?.role ?? null),
  };
}

export async function unifiedExplore(
  currentUserId?: string,
  params: {
    q?: string;
    category?: string;
    topic?: string;
    sort?: "top" | "latest";
    scope?: ExploreScope;
  } = {},
): Promise<UnifiedExploreResultDto> {
  const rawQ = params.q?.trim() || "";
  const cleanQ = rawQ.replace(/^@+/, "").trim();
  const qLower = cleanQ.toLowerCase();
  const escapedQ = cleanQ ? escapeLikePattern(cleanQ) : "";
  const prefixPattern = escapedQ ? `${escapedQ}%` : null;
  const searchPattern = escapedQ ? `%${escapedQ}%` : null;

  const cleanCategory = params.category?.trim() || "";
  const categoryPattern = cleanCategory
    ? `%${escapeLikePattern(cleanCategory)}%`
    : null;

  const cleanTopic = params.topic?.trim() || "";
  const topicLower = cleanTopic.toLowerCase();
  const topicPattern = cleanTopic ? `%${escapeLikePattern(cleanTopic)}%` : null;

  const { blockedIds, hasPaidAccess } =
    await getViewerExploreContext(currentUserId);
  const blockedSet = new Set(blockedIds);

  const scope = params.scope;
  const isCategoryOrTopicOnly =
    !searchPattern && Boolean(topicLower || categoryPattern);
  const needEntityScope =
    !scope || scope === "top" || scope === "people" || scope === "groups";
  const needUsers = needEntityScope && !isCategoryOrTopicOnly;
  const needBooks = !scope || scope === "top" || scope === "books";
  const needCommunities = needEntityScope && !isCategoryOrTopicOnly;
  const needPublishers = needEntityScope;
  const needSocialPosts =
    !scope || scope === "top" || scope === "latest" || scope === "posts";
  const needCreatorPosts =
    !scope ||
    scope === "top" ||
    scope === "latest" ||
    scope === "posts" ||
    scope === "articles";

  const userConds = [
    nonAdminUserCondition(),
    or(isNull(user.banned), eq(user.banned, false))!,
  ];
  if (blockedIds.length > 0) {
    userConds.push(notInArray(user.id, blockedIds));
  }
  if (searchPattern) {
    userConds.push(
      or(
        ilike(user.name, searchPattern),
        ilike(user.username, searchPattern),
        ilike(user.bio, searchPattern),
      )!,
    );
  }
  const userCondition = and(...userConds)!;

  const bookConditions = [eq(books.isArchived, false)];
  if (searchPattern) {
    bookConditions.push(
      or(
        ilike(books.title, searchPattern),
        ilike(books.author, searchPattern),
        ilike(books.synopsis, searchPattern),
      )!,
    );
  }
  const effectiveBookCatPattern = categoryPattern ?? topicPattern;
  const bookCategoryMatchSql = effectiveBookCatPattern
    ? sql`(
        (jsonb_typeof(${books.categories}) = 'array' AND exists (
          select 1 from jsonb_array_elements_text(${books.categories}) as cat where cat ilike ${effectiveBookCatPattern}
        )) OR (jsonb_typeof(${books.genres}) = 'array' AND exists (
          select 1 from jsonb_array_elements_text(${books.genres}) as g where g ilike ${effectiveBookCatPattern}
        ))
      )`
    : null;
  if (bookCategoryMatchSql) {
    bookConditions.push(bookCategoryMatchSql);
  }

  const commConditions = [
    eq(communityCalendars.verificationStatus, "verified"),
  ];
  if (searchPattern) {
    commConditions.push(
      or(
        ilike(communityCalendars.slug, searchPattern),
        ilike(communityCalendars.name, searchPattern),
        ilike(communityCalendars.city, searchPattern),
        ilike(communityCalendars.description, searchPattern),
      )!,
    );
  }

  const pubConditions = [eq(publishers.verificationStatus, "verified")];
  if (searchPattern) {
    pubConditions.push(
      or(
        ilike(publishers.slug, searchPattern),
        ilike(publishers.name, searchPattern),
        ilike(publishers.city, searchPattern),
        ilike(publishers.description, searchPattern),
        sql`(jsonb_typeof(${publishers.topics}) = 'array' AND exists (
          select 1 from jsonb_array_elements_text(${publishers.topics}) as t where t ilike ${searchPattern}
        ))`,
      )!,
    );
  } else if (effectiveBookCatPattern) {
    pubConditions.push(
      sql`(jsonb_typeof(${publishers.topics}) = 'array' AND exists (
        select 1 from jsonb_array_elements_text(${publishers.topics}) as t where t ilike ${effectiveBookCatPattern}
      ))`,
    );
  }

  const reviewConditions = [
    eq(books.isArchived, false),
    or(isNull(user.banned), eq(user.banned, false))!,
  ];
  if (blockedIds.length > 0) {
    reviewConditions.push(notInArray(bookReviews.userId, blockedIds));
  }
  if (bookCategoryMatchSql) {
    reviewConditions.push(bookCategoryMatchSql);
  }
  if (searchPattern) {
    reviewConditions.push(
      or(
        ilike(bookReviews.content, searchPattern),
        ilike(books.title, searchPattern),
        ilike(books.author, searchPattern),
      )!,
    );
  }

  const quoteConditions = [
    eq(bookHighlights.isPosted, true),
    isNull(bookHighlights.moderatedAt),
    eq(books.isArchived, false),
    or(isNull(user.banned), eq(user.banned, false))!,
  ];
  if (blockedIds.length > 0) {
    quoteConditions.push(notInArray(bookHighlights.userId, blockedIds));
  }
  if (bookCategoryMatchSql) {
    quoteConditions.push(bookCategoryMatchSql);
  }
  if (searchPattern) {
    quoteConditions.push(
      or(
        ilike(bookHighlights.selectedText, searchPattern),
        ilike(bookHighlights.postCaption, searchPattern),
        and(
          sql`coalesce((${bookHighlights.postConfig} ->> 'includeNote')::boolean, false) = true`,
          ilike(bookHighlights.note, searchPattern),
        ),
        ilike(books.title, searchPattern),
        ilike(books.author, searchPattern),
      )!,
    );
  }

  const sessionConditions = [
    eq(readingSessions.isPosted, true),
    isNull(readingSessions.moderatedAt),
    eq(books.isArchived, false),
    or(isNull(user.banned), eq(user.banned, false))!,
  ];
  if (blockedIds.length > 0) {
    sessionConditions.push(notInArray(readingSessions.userId, blockedIds));
  }
  if (bookCategoryMatchSql) {
    sessionConditions.push(bookCategoryMatchSql);
  }
  if (searchPattern) {
    sessionConditions.push(
      or(
        ilike(readingSessions.title, searchPattern),
        ilike(readingSessions.note, searchPattern),
        ilike(books.title, searchPattern),
        ilike(books.author, searchPattern),
      )!,
    );
  }

  const creatorPostConditions = [
    eq(creatorPosts.status, "published"),
    isNull(creatorPosts.moderatedAt),
    or(isNull(user.banned), eq(user.banned, false))!,
  ];
  if (blockedIds.length > 0) {
    creatorPostConditions.push(
      notInArray(creatorPosts.authorUserId, blockedIds),
    );
  }
  if (scope === "articles") {
    creatorPostConditions.push(eq(creatorPosts.postType, "article"));
  } else if (scope === "posts") {
    creatorPostConditions.push(eq(creatorPosts.postType, "note"));
  }
  if (topicLower) {
    creatorPostConditions.push(
      sql`lower(${creatorPosts.topicTag}) = ${topicLower}`,
    );
  } else if (categoryPattern) {
    creatorPostConditions.push(ilike(creatorPosts.topicTag, categoryPattern));
  }
  if (searchPattern) {
    // Gate bodyText matching in SQL to prevent paywall content-oracle probing.
    const canMatchBodySql = hasPaidAccess
      ? sql`true`
      : currentUserId
        ? or(
            eq(creatorPosts.accessTier, "free"),
            eq(creatorPosts.authorUserId, currentUserId),
          )!
        : eq(creatorPosts.accessTier, "free");

    creatorPostConditions.push(
      or(
        ilike(creatorPosts.title, searchPattern),
        ilike(creatorPosts.excerpt, searchPattern),
        ilike(creatorPosts.topicTag, searchPattern),
        ilike(creatorPosts.quoteText, searchPattern),
        and(canMatchBodySql, ilike(creatorPosts.bodyText, searchPattern)),
      )!,
    );
  }

  const userOrderBy =
    searchPattern && prefixPattern
      ? [
          sql`CASE
            WHEN lower(coalesce(${user.username}, '')) = ${qLower} THEN 0
            WHEN coalesce(${user.username}, '') ILIKE ${prefixPattern} THEN 1
            WHEN lower(${user.name}) = ${qLower} THEN 2
            WHEN ${user.name} ILIKE ${prefixPattern} THEN 3
            WHEN coalesce(${user.username}, '') ILIKE ${searchPattern} THEN 4
            WHEN ${user.name} ILIKE ${searchPattern} THEN 5
            ELSE 6
          END ASC`,
          sql`CASE WHEN ${user.authorStatus} = 'verified' THEN 0 ELSE 1 END ASC`,
          desc(user.createdAt),
        ]
      : [desc(user.authorStatus), desc(user.createdAt)];

  const commOrderBy =
    searchPattern && prefixPattern
      ? [
          sql`CASE
            WHEN lower(${communityCalendars.slug}) = ${qLower} THEN 0
            WHEN ${communityCalendars.slug} ILIKE ${prefixPattern} THEN 1
            WHEN lower(${communityCalendars.name}) = ${qLower} THEN 2
            WHEN ${communityCalendars.name} ILIKE ${prefixPattern} THEN 3
            WHEN ${communityCalendars.slug} ILIKE ${searchPattern} THEN 4
            WHEN ${communityCalendars.name} ILIKE ${searchPattern} THEN 5
            ELSE 6
          END ASC`,
          desc(communityCalendars.createdAt),
        ]
      : [desc(communityCalendars.createdAt)];

  const pubOrderBy =
    searchPattern && prefixPattern
      ? [
          sql`CASE
            WHEN lower(${publishers.slug}) = ${qLower} THEN 0
            WHEN ${publishers.slug} ILIKE ${prefixPattern} THEN 1
            WHEN lower(${publishers.name}) = ${qLower} THEN 2
            WHEN ${publishers.name} ILIKE ${prefixPattern} THEN 3
            WHEN ${publishers.slug} ILIKE ${searchPattern} THEN 4
            WHEN ${publishers.name} ILIKE ${searchPattern} THEN 5
            ELSE 6
          END ASC`,
          desc(publishers.createdAt),
        ]
      : [desc(publishers.createdAt)];

  // Split primary queries into two bounded waves (max 4 queries each) to protect pg.Pool (max: 10).
  const [userRows, bookRows, commRows, pubRows] = await Promise.all([
    needUsers
      ? db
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
          .where(userCondition)
          .orderBy(...userOrderBy)
          .limit(12)
      : Promise.resolve([]),
    needBooks
      ? db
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
          .where(and(...bookConditions))
          .orderBy(
            params.sort === "latest"
              ? desc(books.publishedYear)
              : desc(books.ratingAvg),
          )
          .limit(12)
      : Promise.resolve([]),
    needCommunities
      ? db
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
          .where(and(...commConditions))
          .orderBy(...commOrderBy)
          .limit(8)
      : Promise.resolve([]),
    needPublishers
      ? db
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
          .where(and(...pubConditions))
          .orderBy(...pubOrderBy)
          .limit(8)
      : Promise.resolve([]),
  ]);

  const [reviewRows, quoteRows, sessionRows, creatorPostRows] =
    await Promise.all([
      needSocialPosts
        ? db
            .select({
              id: bookReviews.id,
              content: bookReviews.content,
              ratingHalfSteps: bookReviews.ratingHalfSteps,
              createdAt: bookReviews.createdAt,
              user: {
                id: user.id,
                name: user.name,
                username: user.username,
                image: user.image,
              },
              book: {
                id: books.id,
                slug: books.slug,
                title: books.title,
                author: books.author,
                coverColor: books.coverColor,
                coverUrl: books.coverUrl,
                publishedYear: books.publishedYear,
                genres: books.genres,
                pageCount: books.pageCount,
              },
            })
            .from(bookReviews)
            .innerJoin(user, eq(bookReviews.userId, user.id))
            .innerJoin(books, eq(bookReviews.bookId, books.id))
            .where(and(...reviewConditions))
            .orderBy(desc(bookReviews.createdAt))
            .limit(12)
        : Promise.resolve([]),
      needSocialPosts
        ? db
            .select({
              id: bookHighlights.id,
              selectedText: bookHighlights.selectedText,
              note: bookHighlights.note,
              postCaption: bookHighlights.postCaption,
              postConfig: bookHighlights.postConfig,
              color: bookHighlights.color,
              chapterNumber: bookHighlights.chapterNumber,
              pageNumber: bookHighlights.pageNumber,
              createdAt: bookHighlights.createdAt,
              postedAt: bookHighlights.postedAt,
              user: {
                id: user.id,
                name: user.name,
                username: user.username,
                image: user.image,
              },
              book: {
                id: books.id,
                slug: books.slug,
                title: books.title,
                author: books.author,
                coverColor: books.coverColor,
                coverUrl: books.coverUrl,
                publishedYear: books.publishedYear,
                genres: books.genres,
                pageCount: books.pageCount,
              },
            })
            .from(bookHighlights)
            .innerJoin(user, eq(bookHighlights.userId, user.id))
            .innerJoin(books, eq(bookHighlights.bookId, books.id))
            .where(and(...quoteConditions))
            .orderBy(desc(bookHighlights.createdAt))
            .limit(12)
        : Promise.resolve([]),
      needSocialPosts
        ? db
            .select({
              id: readingSessions.id,
              title: readingSessions.title,
              note: readingSessions.note,
              pagesRead: readingSessions.pagesRead,
              wordsRead: readingSessions.wordsRead,
              durationSeconds: readingSessions.durationSeconds,
              avgWpm: readingSessions.avgWpm,
              startProgressPercent: readingSessions.startProgressPercent,
              endProgressPercent: readingSessions.endProgressPercent,
              startChapterNumber: readingSessions.startChapterNumber,
              endChapterNumber: readingSessions.endChapterNumber,
              highlightsCount: readingSessions.highlightsCount,
              postConfig: readingSessions.postConfig,
              createdAt: readingSessions.createdAt,
              postedAt: readingSessions.postedAt,
              user: {
                id: user.id,
                name: user.name,
                username: user.username,
                image: user.image,
              },
              book: {
                id: books.id,
                slug: books.slug,
                title: books.title,
                author: books.author,
                coverColor: books.coverColor,
                coverUrl: books.coverUrl,
                publishedYear: books.publishedYear,
                genres: books.genres,
                pageCount: books.pageCount,
              },
            })
            .from(readingSessions)
            .innerJoin(user, eq(readingSessions.userId, user.id))
            .innerJoin(books, eq(readingSessions.bookId, books.id))
            .where(and(...sessionConditions))
            .orderBy(desc(readingSessions.createdAt))
            .limit(15)
        : Promise.resolve([]),
      needCreatorPosts
        ? db
            .select({
              post: CREATOR_POST_SUMMARY_SELECT,
              author: {
                id: user.id,
                name: user.name,
                username: user.username,
                image: user.image,
                authorStatus: user.authorStatus,
              },
              quotedBook: {
                id: books.id,
                slug: books.slug,
                title: books.title,
                author: books.author,
                coverUrl: books.coverUrl,
                coverColor: books.coverColor,
              },
              spot: {
                id: readingSpots.id,
                slug: readingSpots.slug,
                name: readingSpots.name,
                city: readingSpots.city,
              },
              bookmarkedByMe: currentUserId
                ? sql<boolean>`EXISTS (
                    SELECT 1 FROM creator_post_bookmarks cpb
                    WHERE cpb.post_id = ${creatorPosts.id}
                      AND cpb.user_id = ${currentUserId}
                  )`
                : sql<boolean>`false`,
            })
            .from(creatorPosts)
            .innerJoin(user, eq(creatorPosts.authorUserId, user.id))
            .leftJoin(books, eq(creatorPosts.quotedBookId, books.id))
            .leftJoin(readingSpots, eq(creatorPosts.spotId, readingSpots.id))
            .where(and(...creatorPostConditions))
            .orderBy(
              params.sort === "latest"
                ? desc(creatorPosts.publishedAt)
                : desc(creatorPosts.likeCount),
              desc(creatorPosts.createdAt),
            )
            .limit(20)
        : Promise.resolve([]),
    ]);

  const userIds = userRows.map((u) => u.id);
  const commIds = commRows.map((c) => c.id);
  const pubIds = pubRows.map((p) => p.id);

  // Batch aggregate counts + viewer follow checks using single grouped queries per table.
  const [userStats, commFollowStats, pubFollowStats] = await Promise.all([
    loadUserDirectoryStats(userIds, currentUserId),
    commIds.length > 0
      ? db
          .select({
            calendarId: communityCalendarFollowers.calendarId,
            count: sql<number>`count(*)::int`,
            isFollowing: currentUserId
              ? sql<boolean>`coalesce(bool_or(${communityCalendarFollowers.userId} = ${currentUserId}), false)`
              : sql<boolean>`false`,
          })
          .from(communityCalendarFollowers)
          .where(inArray(communityCalendarFollowers.calendarId, commIds))
          .groupBy(communityCalendarFollowers.calendarId)
      : Promise.resolve([]),
    pubIds.length > 0
      ? db
          .select({
            publisherId: publisherFollowers.publisherId,
            count: sql<number>`count(*)::int`,
            isFollowing: currentUserId
              ? sql<boolean>`coalesce(bool_or(${publisherFollowers.userId} = ${currentUserId}), false)`
              : sql<boolean>`false`,
          })
          .from(publisherFollowers)
          .where(inArray(publisherFollowers.publisherId, pubIds))
          .groupBy(publisherFollowers.publisherId)
      : Promise.resolve([]),
  ]);

  const users: ExploreUserItemDto[] = userRows.map((u) => ({
    id: u.id,
    name: u.name,
    username: u.username,
    image: u.image,
    bio: u.bio,
    locationCity: u.locationCity,
    authorStatus: u.authorStatus,
    followerCount: userStats.followerCountMap.get(u.id) ?? 0,
    bookCount: userStats.bookCountMap.get(u.id) ?? 0,
    booksReadCount: userStats.finishedCountMap.get(u.id) ?? 0,
    streakDays: 0,
    isFollowing: currentUserId ? userStats.followedSet.has(u.id) : false,
  }));

  const booksList = bookRows.map(
    ({ book, publisher, authorUserImage, authorUsername }) =>
      toBookSummary(book, publisher, authorUserImage, authorUsername),
  );

  const commStatsMap = new Map(
    commFollowStats.map((r) => [
      r.calendarId,
      { count: Number(r.count || 0), isFollowing: Boolean(r.isFollowing) },
    ]),
  );
  const communities: ManagedCommunitySummaryDto[] = commRows.map((c) => {
    const st = commStatsMap.get(c.id);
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

  const pubStatsMap = new Map(
    pubFollowStats.map((r) => [
      r.publisherId,
      { count: Number(r.count || 0), isFollowing: Boolean(r.isFollowing) },
    ]),
  );
  const publishersList: ManagedPublisherSummaryDto[] = pubRows.map((p) => {
    const st = pubStatsMap.get(p.id);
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

  // Batch-hydrate like/reply counts for quote & session posts AND viewer likedByMe for notes & articles in one likes query.
  const visibleCreatorRows = creatorPostRows.filter(
    (row) => !blockedSet.has(row.post.authorUserId),
  );
  const creatorPostIds = visibleCreatorRows.map((row) => row.post.id);
  const quoteIds = quoteRows.map((q) => q.id);
  const sessionIds = sessionRows.map((s) => s.id);
  const socialPostIds = [...quoteIds, ...sessionIds];
  const allLikePostIds = currentUserId
    ? [...socialPostIds, ...creatorPostIds]
    : socialPostIds;
  const socialLikeMap = new Map<string, { count: number; liked: boolean }>();
  const socialReplyMap = new Map<string, number>();

  if (allLikePostIds.length > 0 || socialPostIds.length > 0) {
    const [likeStats, replyStats] = await Promise.all([
      allLikePostIds.length > 0
        ? db
            .select({
              targetType: creatorPostLikes.targetType,
              postId: creatorPostLikes.postId,
              count: sql<number>`count(*)::int`,
              liked: currentUserId
                ? sql<boolean>`coalesce(bool_or(${creatorPostLikes.userId} = ${currentUserId}), false)`
                : sql<boolean>`false`,
            })
            .from(creatorPostLikes)
            .where(
              and(
                inArray(
                  creatorPostLikes.targetType,
                  currentUserId
                    ? ["note", "article", "quote", "session"]
                    : ["quote", "session"],
                ),
                inArray(creatorPostLikes.postId, allLikePostIds),
              ),
            )
            .groupBy(creatorPostLikes.targetType, creatorPostLikes.postId)
        : Promise.resolve([]),
      socialPostIds.length > 0
        ? db
            .select({
              targetType: creatorPostReplies.targetType,
              postId: creatorPostReplies.postId,
              count: sql<number>`count(*)::int`,
            })
            .from(creatorPostReplies)
            .where(
              and(
                inArray(creatorPostReplies.targetType, ["quote", "session"]),
                inArray(creatorPostReplies.postId, socialPostIds),
              ),
            )
            .groupBy(creatorPostReplies.targetType, creatorPostReplies.postId)
        : Promise.resolve([]),
    ]);

    for (const r of likeStats) {
      socialLikeMap.set(`${r.targetType}:${r.postId}`, {
        count: Number(r.count || 0),
        liked: Boolean(r.liked),
      });
    }
    for (const r of replyStats) {
      socialReplyMap.set(`${r.targetType}:${r.postId}`, Number(r.count || 0));
    }
  }

  const hydratedCreatorPosts: CreatorPostDto[] = visibleCreatorRows.map(
    ({ post, author, quotedBook, spot, bookmarkedByMe }) =>
      buildCreatorPostDto({
        row: post,
        author,
        quotedBook: quotedBook?.id ? quotedBook : null,
        spot: spot?.id ? spot : null,
        likedByMe: currentUserId
          ? Boolean(socialLikeMap.get(`${post.postType}:${post.id}`)?.liked)
          : false,
        bookmarkedByMe: Boolean(bookmarkedByMe),
        viewerContext: {
          viewerUserId: currentUserId ?? null,
          viewerHasPaidAccess: hasPaidAccess,
          includeFullBody: false,
        },
        includeFullBody: false,
      }),
  );

  const articlesList = hydratedCreatorPosts.filter(
    (p) => p.postType === "article",
  );

  const posts: ExplorePostItemDto[] = [
    ...reviewRows.map((r) => ({
      id: r.id,
      type: "review" as const,
      content: r.content,
      createdAt: r.createdAt.toISOString(),
      author: r.user,
      book: r.book,
      rating: r.ratingHalfSteps / 2,
    })),
    ...quoteRows.map((q) => {
      const likeInfo = socialLikeMap.get(`quote:${q.id}`);
      return {
        ...mapPublicQuoteRow({
          id: q.id,
          selectedText: q.selectedText,
          note: q.note,
          postCaption: q.postCaption,
          postConfig: q.postConfig,
          color: q.color,
          chapterNumber: q.chapterNumber,
          pageNumber: q.pageNumber,
          createdAt: q.createdAt,
          postedAt: q.postedAt,
          author: q.user,
          book: q.book,
        }),
        likeCount: likeInfo?.count ?? 0,
        commentCount: socialReplyMap.get(`quote:${q.id}`) ?? 0,
        likedByMe: likeInfo?.liked ?? false,
      };
    }),
    ...sessionRows.map((s) => {
      const likeInfo = socialLikeMap.get(`session:${s.id}`);
      return {
        ...mapPublicSessionRow({
          id: s.id,
          title: s.title,
          note: s.note,
          pagesRead: s.pagesRead,
          wordsRead: s.wordsRead,
          durationSeconds: s.durationSeconds,
          avgWpm: s.avgWpm,
          startProgressPercent: s.startProgressPercent,
          endProgressPercent: s.endProgressPercent,
          startChapterNumber: s.startChapterNumber,
          endChapterNumber: s.endChapterNumber,
          highlightsCount: s.highlightsCount,
          postConfig: s.postConfig,
          createdAt: s.createdAt,
          postedAt: s.postedAt,
          author: s.user,
          book: s.book,
        }),
        likeCount: likeInfo?.count ?? 0,
        commentCount: socialReplyMap.get(`session:${s.id}`) ?? 0,
        likedByMe: likeInfo?.liked ?? false,
      };
    }),
  ];

  posts.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  // Derive matched topics directly from matched creatorPosts & books (zero extra DB queries).
  const topicBuckets = new Map<string, TrendingTopicDto>();
  for (const cp of hydratedCreatorPosts) {
    const label = cp.topicTag?.trim();
    if (!label) continue;
    const key = label.toLowerCase();
    const existing = topicBuckets.get(key);
    if (existing) {
      existing.postCount += 1;
    } else {
      topicBuckets.set(key, {
        slug: key,
        label,
        kind: "topic",
        postCount: 1,
        bookCount: 0,
        thumbnailUrl: cp.coverUrl ?? cp.quotedBook?.coverUrl ?? null,
      });
    }
  }
  for (const b of booksList) {
    for (const cat of b.categories ?? []) {
      const label = cat.trim();
      if (!label) continue;
      if (cleanQ && !label.toLowerCase().includes(cleanQ.toLowerCase())) {
        continue;
      }
      const key = label.toLowerCase();
      const existing = topicBuckets.get(key);
      if (existing) {
        existing.bookCount += 1;
        if (!existing.thumbnailUrl && b.coverUrl) {
          existing.thumbnailUrl = b.coverUrl;
        }
      } else {
        topicBuckets.set(key, {
          slug: key,
          label,
          kind: "category",
          postCount: 0,
          bookCount: 1,
          thumbnailUrl: b.coverUrl ?? null,
        });
      }
    }
  }
  const topics = [...topicBuckets.values()]
    .sort((a, b) => b.postCount + b.bookCount - (a.postCount + a.bookCount))
    .slice(0, 6);

  return {
    users,
    books: booksList,
    posts,
    communities,
    publishers: publishersList,
    creatorPosts: hydratedCreatorPosts,
    articles: articlesList,
    topics,
  };
}

const MAX_PUBLIC_QUOTE_CHARS = 400;

export async function togglePostHighlight(
  userId: string,
  highlightId: string,
  input: PublishHighlightPostInput = {},
): Promise<{
  id: string;
  isPosted: boolean;
  postCaption: string | null;
  postConfig: QuotePostConfig | null;
  postedAt: string | null;
}> {
  const [existing] = await db
    .select({
      id: bookHighlights.id,
      selectedText: bookHighlights.selectedText,
      isPosted: bookHighlights.isPosted,
      postCaption: bookHighlights.postCaption,
      postConfig: bookHighlights.postConfig,
      postedAt: bookHighlights.postedAt,
      moderatedAt: bookHighlights.moderatedAt,
    })
    .from(bookHighlights)
    .where(
      and(
        eq(bookHighlights.id, highlightId),
        eq(bookHighlights.userId, userId),
      ),
    )
    .limit(1);

  if (!existing) {
    throw new HttpError(404, "HIGHLIGHT_NOT_FOUND", "Kutipan tidak ditemukan.");
  }

  const nextStatus =
    input.isPosted !== undefined ? input.isPosted : !existing.isPosted;

  if (nextStatus && existing.moderatedAt) {
    throw new HttpError(
      403,
      "POST_MODERATED",
      "Kutipan ini telah diturunkan oleh tim moderasi dan tidak dapat dibagikan ulang ke feed publik.",
    );
  }

  // DRM-05 public excerpt cap
  if (
    nextStatus &&
    existing.selectedText.trim().length > MAX_PUBLIC_QUOTE_CHARS
  ) {
    throw new HttpError(
      422,
      "EXCERPT_TOO_LONG",
      `Kutipan yang dibagikan ke publik maksimal ${MAX_PUBLIC_QUOTE_CHARS} karakter sesuai ketentuan DRM-05.`,
    );
  }

  const nextCaption =
    input.postCaption !== undefined
      ? input.postCaption || null
      : existing.postCaption;
  const nextConfig =
    input.postConfig !== undefined ? input.postConfig : existing.postConfig;
  const postedAt = nextStatus ? (existing.postedAt ?? new Date()) : null;

  await db
    .update(bookHighlights)
    .set({
      isPosted: nextStatus,
      postCaption: nextCaption,
      postConfig: nextConfig,
      postedAt,
    })
    .where(eq(bookHighlights.id, highlightId));

  return {
    id: highlightId,
    isPosted: nextStatus,
    postCaption: nextCaption,
    postConfig: nextConfig ?? null,
    postedAt: postedAt ? postedAt.toISOString() : null,
  };
}

export async function togglePostSession(
  userId: string,
  sessionId: string,
  input: PublishSessionPostInput = {},
): Promise<{
  id: string;
  isPosted: boolean;
  title: string | null;
  note: string | null;
  postConfig: SessionPostConfig | null;
  postedAt: string | null;
}> {
  const [existing] = await db
    .select({
      id: readingSessions.id,
      isPosted: readingSessions.isPosted,
      title: readingSessions.title,
      note: readingSessions.note,
      postConfig: readingSessions.postConfig,
      postedAt: readingSessions.postedAt,
      moderatedAt: readingSessions.moderatedAt,
    })
    .from(readingSessions)
    .where(
      and(
        eq(readingSessions.id, sessionId),
        eq(readingSessions.userId, userId),
      ),
    )
    .limit(1);

  if (!existing) {
    throw new HttpError(
      404,
      "SESSION_NOT_FOUND",
      "Sesi membaca tidak ditemukan.",
    );
  }

  const nextStatus =
    input.isPosted !== undefined ? input.isPosted : !existing.isPosted;

  if (nextStatus && existing.moderatedAt) {
    throw new HttpError(
      403,
      "POST_MODERATED",
      "Sesi membaca ini telah diturunkan oleh tim moderasi dan tidak dapat dibagikan ulang ke feed publik.",
    );
  }
  const nextTitle =
    input.title !== undefined ? input.title || null : existing.title;
  const nextNote =
    input.note !== undefined ? input.note || null : existing.note;
  const nextConfig =
    input.postConfig !== undefined ? input.postConfig : existing.postConfig;
  const postedAt = nextStatus ? (existing.postedAt ?? new Date()) : null;

  await db
    .update(readingSessions)
    .set({
      isPosted: nextStatus,
      title: nextTitle,
      note: nextNote,
      postConfig: nextConfig,
      postedAt,
    })
    .where(eq(readingSessions.id, sessionId));

  return {
    id: sessionId,
    isPosted: nextStatus,
    title: nextTitle,
    note: nextNote,
    postConfig: nextConfig ?? null,
    postedAt: postedAt ? postedAt.toISOString() : null,
  };
}

export async function getPublicSocialPost(
  type: PublicSocialPostType,
  id: string,
): Promise<ExplorePostItemDto> {
  if (type === "quote") {
    const [row] = await db
      .select({
        id: bookHighlights.id,
        selectedText: bookHighlights.selectedText,
        note: bookHighlights.note,
        postCaption: bookHighlights.postCaption,
        postConfig: bookHighlights.postConfig,
        color: bookHighlights.color,
        chapterNumber: bookHighlights.chapterNumber,
        pageNumber: bookHighlights.pageNumber,
        createdAt: bookHighlights.createdAt,
        postedAt: bookHighlights.postedAt,
        user: {
          id: user.id,
          name: user.name,
          username: user.username,
          image: user.image,
        },
        book: {
          id: books.id,
          slug: books.slug,
          title: books.title,
          author: books.author,
          coverColor: books.coverColor,
          coverUrl: books.coverUrl,
          publishedYear: books.publishedYear,
          genres: books.genres,
          pageCount: books.pageCount,
        },
      })
      .from(bookHighlights)
      .innerJoin(user, eq(bookHighlights.userId, user.id))
      .innerJoin(books, eq(bookHighlights.bookId, books.id))
      .where(and(eq(bookHighlights.id, id), eq(bookHighlights.isPosted, true)))
      .limit(1);

    if (!row) {
      throw new HttpError(
        404,
        "POST_NOT_FOUND",
        "Postingan tidak ditemukan atau bersifat privat.",
      );
    }

    return mapPublicQuoteRow({
      id: row.id,
      selectedText: row.selectedText,
      note: row.note,
      postCaption: row.postCaption,
      postConfig: row.postConfig,
      color: row.color,
      chapterNumber: row.chapterNumber,
      pageNumber: row.pageNumber,
      createdAt: row.createdAt,
      postedAt: row.postedAt,
      author: row.user,
      book: row.book,
    });
  }

  const [row] = await db
    .select({
      id: readingSessions.id,
      title: readingSessions.title,
      note: readingSessions.note,
      pagesRead: readingSessions.pagesRead,
      wordsRead: readingSessions.wordsRead,
      durationSeconds: readingSessions.durationSeconds,
      avgWpm: readingSessions.avgWpm,
      startProgressPercent: readingSessions.startProgressPercent,
      endProgressPercent: readingSessions.endProgressPercent,
      startChapterNumber: readingSessions.startChapterNumber,
      endChapterNumber: readingSessions.endChapterNumber,
      highlightsCount: readingSessions.highlightsCount,
      postConfig: readingSessions.postConfig,
      createdAt: readingSessions.createdAt,
      postedAt: readingSessions.postedAt,
      user: {
        id: user.id,
        name: user.name,
        username: user.username,
        image: user.image,
      },
      book: {
        id: books.id,
        slug: books.slug,
        title: books.title,
        author: books.author,
        coverColor: books.coverColor,
        coverUrl: books.coverUrl,
        publishedYear: books.publishedYear,
        genres: books.genres,
        pageCount: books.pageCount,
      },
    })
    .from(readingSessions)
    .innerJoin(user, eq(readingSessions.userId, user.id))
    .innerJoin(books, eq(readingSessions.bookId, books.id))
    .where(and(eq(readingSessions.id, id), eq(readingSessions.isPosted, true)))
    .limit(1);

  if (!row) {
    throw new HttpError(
      404,
      "POST_NOT_FOUND",
      "Postingan tidak ditemukan atau bersifat privat.",
    );
  }

  return mapPublicSessionRow({
    id: row.id,
    title: row.title,
    note: row.note,
    pagesRead: row.pagesRead,
    wordsRead: row.wordsRead,
    durationSeconds: row.durationSeconds,
    avgWpm: row.avgWpm,
    startProgressPercent: row.startProgressPercent,
    endProgressPercent: row.endProgressPercent,
    startChapterNumber: row.startChapterNumber,
    endChapterNumber: row.endChapterNumber,
    highlightsCount: row.highlightsCount,
    postConfig: row.postConfig,
    createdAt: row.createdAt,
    postedAt: row.postedAt,
    author: row.user,
    book: row.book,
  });
}

export async function listPublicFeedSocialPosts(options: {
  limit: number;
  cursorDate?: Date | null;
  excludeUserIds?: Set<string>;
  includeAuthorIds?: string[];
  includePublisherIds?: string[];
}): Promise<ExplorePostItemDto[]> {
  const {
    limit,
    cursorDate,
    excludeUserIds,
    includeAuthorIds,
    includePublisherIds,
  } = options;
  const blockedArr =
    excludeUserIds && excludeUserIds.size > 0 ? [...excludeUserIds] : [];
  const quoteConditions = [
    eq(bookHighlights.isPosted, true),
    isNull(bookHighlights.moderatedAt),
    eq(books.isArchived, false),
    or(isNull(user.banned), eq(user.banned, false)),
  ];
  const sessionConditions = [
    eq(readingSessions.isPosted, true),
    isNull(readingSessions.moderatedAt),
    eq(books.isArchived, false),
    or(isNull(user.banned), eq(user.banned, false)),
  ];
  if (includeAuthorIds !== undefined || includePublisherIds !== undefined) {
    const authors = includeAuthorIds ?? [];
    const pubIds = includePublisherIds ?? [];
    if (authors.length === 0 && pubIds.length === 0) {
      return [];
    }
    const quoteOwnerChecks = [];
    const sessionOwnerChecks = [];
    if (authors.length > 0) {
      quoteOwnerChecks.push(inArray(bookHighlights.userId, authors));
      sessionOwnerChecks.push(inArray(readingSessions.userId, authors));
    }
    if (pubIds.length > 0) {
      quoteOwnerChecks.push(inArray(books.publisherId, pubIds));
      sessionOwnerChecks.push(inArray(books.publisherId, pubIds));
    }
    quoteConditions.push(
      quoteOwnerChecks.length === 1
        ? quoteOwnerChecks[0]!
        : or(...quoteOwnerChecks)!,
    );
    sessionConditions.push(
      sessionOwnerChecks.length === 1
        ? sessionOwnerChecks[0]!
        : or(...sessionOwnerChecks)!,
    );
  }
  if (blockedArr.length > 0) {
    quoteConditions.push(notInArray(bookHighlights.userId, blockedArr));
    sessionConditions.push(notInArray(readingSessions.userId, blockedArr));
  }
  if (cursorDate) {
    quoteConditions.push(
      sql`COALESCE(${bookHighlights.postedAt}, ${bookHighlights.createdAt}) <= ${cursorDate}`,
    );
    sessionConditions.push(
      sql`COALESCE(${readingSessions.postedAt}, ${readingSessions.createdAt}) <= ${cursorDate}`,
    );
  }

  const [quoteRows, sessionRows] = await Promise.all([
    db
      .select({
        id: bookHighlights.id,
        selectedText: bookHighlights.selectedText,
        note: bookHighlights.note,
        postCaption: bookHighlights.postCaption,
        postConfig: bookHighlights.postConfig,
        color: bookHighlights.color,
        chapterNumber: bookHighlights.chapterNumber,
        pageNumber: bookHighlights.pageNumber,
        createdAt: bookHighlights.createdAt,
        postedAt: bookHighlights.postedAt,
        user: {
          id: user.id,
          name: user.name,
          username: user.username,
          image: user.image,
        },
        book: {
          id: books.id,
          slug: books.slug,
          title: books.title,
          author: books.author,
          coverColor: books.coverColor,
          coverUrl: books.coverUrl,
          publishedYear: books.publishedYear,
          genres: books.genres,
          pageCount: books.pageCount,
        },
      })
      .from(bookHighlights)
      .innerJoin(user, eq(bookHighlights.userId, user.id))
      .innerJoin(books, eq(bookHighlights.bookId, books.id))
      .where(and(...quoteConditions))
      .orderBy(
        desc(
          sql`COALESCE(${bookHighlights.postedAt}, ${bookHighlights.createdAt})`,
        ),
        desc(bookHighlights.id),
      )
      .limit(limit),
    db
      .select({
        id: readingSessions.id,
        title: readingSessions.title,
        note: readingSessions.note,
        pagesRead: readingSessions.pagesRead,
        wordsRead: readingSessions.wordsRead,
        durationSeconds: readingSessions.durationSeconds,
        avgWpm: readingSessions.avgWpm,
        startProgressPercent: readingSessions.startProgressPercent,
        endProgressPercent: readingSessions.endProgressPercent,
        startChapterNumber: readingSessions.startChapterNumber,
        endChapterNumber: readingSessions.endChapterNumber,
        highlightsCount: readingSessions.highlightsCount,
        postConfig: readingSessions.postConfig,
        createdAt: readingSessions.createdAt,
        postedAt: readingSessions.postedAt,
        user: {
          id: user.id,
          name: user.name,
          username: user.username,
          image: user.image,
        },
        book: {
          id: books.id,
          slug: books.slug,
          title: books.title,
          author: books.author,
          coverColor: books.coverColor,
          coverUrl: books.coverUrl,
          publishedYear: books.publishedYear,
          genres: books.genres,
          pageCount: books.pageCount,
        },
      })
      .from(readingSessions)
      .innerJoin(user, eq(readingSessions.userId, user.id))
      .innerJoin(books, eq(readingSessions.bookId, books.id))
      .where(and(...sessionConditions))
      .orderBy(
        desc(
          sql`COALESCE(${readingSessions.postedAt}, ${readingSessions.createdAt})`,
        ),
        desc(readingSessions.id),
      )
      .limit(limit),
  ]);

  return [
    ...quoteRows.map((row) =>
      mapPublicQuoteRow({
        id: row.id,
        selectedText: row.selectedText,
        note: row.note,
        postCaption: row.postCaption,
        postConfig: row.postConfig,
        color: row.color,
        chapterNumber: row.chapterNumber,
        pageNumber: row.pageNumber,
        createdAt: row.createdAt,
        postedAt: row.postedAt,
        author: row.user,
        book: row.book,
      }),
    ),
    ...sessionRows.map((row) =>
      mapPublicSessionRow({
        id: row.id,
        title: row.title,
        note: row.note,
        pagesRead: row.pagesRead,
        wordsRead: row.wordsRead,
        durationSeconds: row.durationSeconds,
        avgWpm: row.avgWpm,
        startProgressPercent: row.startProgressPercent,
        endProgressPercent: row.endProgressPercent,
        startChapterNumber: row.startChapterNumber,
        endChapterNumber: row.endChapterNumber,
        highlightsCount: row.highlightsCount,
        postConfig: row.postConfig,
        createdAt: row.createdAt,
        postedAt: row.postedAt,
        author: row.user,
        book: row.book,
      }),
    ),
  ];
}
