import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import type {
  AdminAuditLogDto,
  AdminCatalogBookDetailDto,
  AdminCatalogBookRowDto,
  AdminCatalogPolicyChartPointDto,
  AdminCatalogSummaryDto,
  AdminPaginatedResponse,
  BookDistributionModel,
} from "@starter/shared/types";
import type {
  AdminCatalogQuery,
  AdminUpdateBookInput,
} from "@starter/shared/validators/admin";
import { db } from "../db";
import {
  adminAuditLogs,
  bookChapters,
  bookPrintEditions,
  books,
  publishers,
  user,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import { escapeLikePattern } from "../lib/sql-utils";
import { recordAdminAudit } from "./admin-audit.service";
import type { AdminActorContext } from "./admin-economics.service";

function deriveAccessTier(policy: BookDistributionModel): "free" | "premium" {
  return policy === "free_open" ? "free" : "premium";
}

function getPgErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== "object") return undefined;
  const direct = (err as { code?: unknown }).code;
  if (typeof direct === "string") return direct;
  const cause = (err as { cause?: unknown }).cause;
  if (cause && typeof cause === "object") {
    const nested = (cause as { code?: unknown }).code;
    if (typeof nested === "string") return nested;
  }
  return undefined;
}

function isUserActivelyBanned(target: {
  banned: boolean | null;
  banExpires: Date | null;
}): boolean {
  if (!target.banned) return false;
  if (!target.banExpires) return true;
  return target.banExpires.getTime() > Date.now();
}

const POLICY_LABELS: Record<BookDistributionModel, string> = {
  free_open: "Gratis Terbuka",
  nakama_subscription: "Langganan Nakama",
  single_purchase: "Beli Putus",
};

export async function getAdminCatalogSummary(): Promise<AdminCatalogSummaryDto> {
  const [[row], policyRows] = await Promise.all([
    db
      .select({
        totalBooks: sql<number>`COUNT(*)::int`,
        activeBooksCount: sql<number>`COUNT(*) FILTER (WHERE ${books.isArchived} = false)::int`,
        freeOpenCount: sql<number>`COUNT(*) FILTER (WHERE ${books.digitalPolicy} = 'free_open')::int`,
        nakamaCount: sql<number>`COUNT(*) FILTER (WHERE ${books.digitalPolicy} = 'nakama_subscription')::int`,
        singlePurchaseCount: sql<number>`COUNT(*) FILTER (WHERE ${books.digitalPolicy} = 'single_purchase')::int`,
        weeklyBulletinCount: sql<number>`COUNT(*) FILTER (WHERE ${books.isWeeklyBulletin} = true AND ${books.isArchived} = false)::int`,
        archivedCount: sql<number>`COUNT(*) FILTER (WHERE ${books.isArchived} = true)::int`,
        orphanPublisherCount: sql<number>`COUNT(*) FILTER (WHERE ${books.publisherId} IS NULL)::int`,
        orphanAuthorCount: sql<number>`COUNT(*) FILTER (WHERE ${books.authorUserId} IS NULL)::int`,
        orphanCount: sql<number>`COUNT(*) FILTER (WHERE ${books.publisherId} IS NULL OR ${books.authorUserId} IS NULL)::int`,
        totalReads: sql<number>`COALESCE(SUM(${books.readCount}), 0)::int`,
      })
      .from(books),
    db
      .select({
        policy: books.digitalPolicy,
        activeCount: sql<number>`COUNT(*) FILTER (WHERE ${books.isArchived} = false)::int`,
        archivedCount: sql<number>`COUNT(*) FILTER (WHERE ${books.isArchived} = true)::int`,
        totalReads: sql<number>`COALESCE(SUM(${books.readCount}), 0)::int`,
      })
      .from(books)
      .groupBy(books.digitalPolicy),
  ]);

  const policyMap = new Map(policyRows.map((item) => [item.policy, item]));
  const orderedPolicies: BookDistributionModel[] = [
    "free_open",
    "nakama_subscription",
    "single_purchase",
  ];
  const policyDistribution: AdminCatalogPolicyChartPointDto[] =
    orderedPolicies.map((policy) => {
      const bucket = policyMap.get(policy);
      return {
        policy,
        label: POLICY_LABELS[policy],
        activeCount: bucket?.activeCount ?? 0,
        archivedCount: bucket?.archivedCount ?? 0,
        totalReads: bucket?.totalReads ?? 0,
      };
    });

  return {
    totalBooks: row?.totalBooks ?? 0,
    activeBooksCount: row?.activeBooksCount ?? 0,
    freeOpenCount: row?.freeOpenCount ?? 0,
    nakamaCount: row?.nakamaCount ?? 0,
    singlePurchaseCount: row?.singlePurchaseCount ?? 0,
    weeklyBulletinCount: row?.weeklyBulletinCount ?? 0,
    archivedCount: row?.archivedCount ?? 0,
    orphanCount: row?.orphanCount ?? 0,
    orphanPublisherCount: row?.orphanPublisherCount ?? 0,
    orphanAuthorCount: row?.orphanAuthorCount ?? 0,
    totalReads: row?.totalReads ?? 0,
    policyDistribution,
  };
}

export async function listAdminCatalogBooks(
  query: AdminCatalogQuery,
): Promise<AdminPaginatedResponse<AdminCatalogBookRowDto>> {
  const conditions = [];

  if (query.policy !== "all") {
    conditions.push(eq(books.digitalPolicy, query.policy));
  }

  if (query.publisherId) {
    conditions.push(eq(books.publisherId, query.publisherId));
  }

  if (query.status === "active") {
    conditions.push(eq(books.isArchived, false));
  } else if (query.status === "archived") {
    conditions.push(eq(books.isArchived, true));
  } else if (query.status === "bulletin") {
    conditions.push(
      and(eq(books.isWeeklyBulletin, true), eq(books.isArchived, false)),
    );
  } else if (query.status === "orphan") {
    conditions.push(or(isNull(books.publisherId), isNull(books.authorUserId)));
  }

  if (query.isWeeklyBulletin === "true") {
    conditions.push(eq(books.isWeeklyBulletin, true));
  } else if (query.isWeeklyBulletin === "false") {
    conditions.push(eq(books.isWeeklyBulletin, false));
  }

  if (query.orphan === "no_publisher") {
    conditions.push(isNull(books.publisherId));
  } else if (query.orphan === "no_author") {
    conditions.push(isNull(books.authorUserId));
  } else if (query.orphan === "any") {
    conditions.push(or(isNull(books.publisherId), isNull(books.authorUserId)));
  }

  if (query.search?.trim()) {
    const escaped = escapeLikePattern(query.search.trim());
    const pattern = `%${escaped}%`;
    conditions.push(
      or(
        ilike(books.title, pattern),
        ilike(books.author, pattern),
        ilike(books.slug, pattern),
        sql`EXISTS (
          SELECT 1
          FROM ${bookPrintEditions}
          WHERE ${bookPrintEditions.bookId} = ${books.id}
            AND ${bookPrintEditions.isbn} ILIKE ${pattern} ESCAPE '\\'
        )`,
      ),
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const dir = query.sortDir === "asc" ? asc : desc;
  const orderByColumns =
    query.sortBy === "readCount"
      ? [dir(books.readCount), desc(books.id)]
      : query.sortBy === "ratingAvg"
        ? [dir(books.ratingAvg), desc(books.ratingCount), desc(books.id)]
        : query.sortBy === "publishedYear"
          ? [dir(books.publishedYear), desc(books.createdAt), desc(books.id)]
          : query.sortBy === "createdAt"
            ? [dir(books.createdAt), desc(books.id)]
            : [
                desc(books.isWeeklyBulletin),
                desc(books.createdAt),
                desc(books.id),
              ];

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(books)
      .where(whereClause),
    db
      .select({
        book: books,
        publisherName: publishers.name,
        publisherSlug: publishers.slug,
        authorUsername: user.username,
      })
      .from(books)
      .leftJoin(publishers, eq(books.publisherId, publishers.id))
      .leftJoin(user, eq(books.authorUserId, user.id))
      .where(whereClause)
      .orderBy(...orderByColumns)
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;
  const pageIds = rows.map(({ book }) => book.id);

  const [chapterStats, isbnRows] =
    pageIds.length > 0
      ? await Promise.all([
          db
            .select({
              bookId: bookChapters.bookId,
              chaptersCount: sql<number>`COUNT(*)::int`,
              audioChaptersCount: sql<number>`COUNT(*) FILTER (WHERE ${bookChapters.audioUrl} IS NOT NULL AND ${bookChapters.audioUrl} <> '')::int`,
            })
            .from(bookChapters)
            .where(inArray(bookChapters.bookId, pageIds))
            .groupBy(bookChapters.bookId),
          db
            .select({
              bookId: bookPrintEditions.bookId,
              isbn: sql<string | null>`MIN(${bookPrintEditions.isbn})`,
            })
            .from(bookPrintEditions)
            .where(inArray(bookPrintEditions.bookId, pageIds))
            .groupBy(bookPrintEditions.bookId),
        ])
      : [[], []];

  const chapterMap = new Map(chapterStats.map((c) => [c.bookId, c]));
  const isbnMap = new Map(isbnRows.map((i) => [i.bookId, i.isbn ?? null]));

  return {
    data: rows.map(({ book, publisherName, publisherSlug, authorUsername }) => {
      const ch = chapterMap.get(book.id);
      return {
        id: book.id,
        slug: book.slug,
        title: book.title,
        author: book.author,
        authorUserId: book.authorUserId ?? null,
        authorUsername: authorUsername ?? null,
        coverUrl: book.coverUrl,
        coverColor: book.coverColor,
        publisherId: book.publisherId ?? null,
        publisherName: publisherName ?? null,
        publisherSlug: publisherSlug ?? null,
        digitalPolicy: book.digitalPolicy,
        accessTier: book.accessTier,
        digitalPriceIdr: book.digitalPriceIdr ?? null,
        authorRoyaltyShareBps: book.authorRoyaltyShareBps ?? null,
        securityLevel: book.securityLevel,
        isWeeklyBulletin: book.isWeeklyBulletin,
        bulletinExcerpt: book.bulletinExcerpt ?? null,
        isArchived: book.isArchived,
        publishedYear: book.publishedYear,
        genres: book.genres ?? [],
        readCount: book.readCount,
        ratingAvg: book.ratingAvg,
        ratingCount: book.ratingCount,
        shareCount: book.shareCount,
        chaptersCount: ch?.chaptersCount ?? 0,
        audioChaptersCount: ch?.audioChaptersCount ?? 0,
        isbn: isbnMap.get(book.id) ?? null,
        createdAt: book.createdAt.toISOString(),
      };
    }),
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + rows.length < total,
    },
  };
}

export async function getAdminCatalogBookDetail(
  bookId: string,
): Promise<AdminCatalogBookDetailDto> {
  const [row] = await db
    .select({
      book: books,
      publisherName: publishers.name,
      publisherSlug: publishers.slug,
      authorUsername: user.username,
      authorAccountName: user.name,
      authorAccountEmail: user.email,
    })
    .from(books)
    .leftJoin(publishers, eq(books.publisherId, publishers.id))
    .leftJoin(user, eq(books.authorUserId, user.id))
    .where(eq(books.id, bookId))
    .limit(1);

  if (!row) {
    throw new HttpError(404, "BOOK_NOT_FOUND", "Buku tidak ditemukan.");
  }

  const [chaptersRows, isbnRows, auditRows, publisherOptionRows] =
    await Promise.all([
      db
        .select({
          id: bookChapters.id,
          chapterNumber: bookChapters.chapterNumber,
          titleId: bookChapters.titleId,
          titleEn: bookChapters.titleEn,
          isBlueprintSummary: bookChapters.isBlueprintSummary,
          audioUrl: bookChapters.audioUrl,
          audioDurationSec: bookChapters.audioDurationSec,
          wordCount: bookChapters.wordCount,
          createdAt: bookChapters.createdAt,
        })
        .from(bookChapters)
        .where(eq(bookChapters.bookId, bookId))
        .orderBy(asc(bookChapters.chapterNumber)),
      db
        .select({ isbn: bookPrintEditions.isbn })
        .from(bookPrintEditions)
        .where(eq(bookPrintEditions.bookId, bookId))
        .limit(1),
      db
        .select()
        .from(adminAuditLogs)
        .where(
          and(
            eq(adminAuditLogs.targetType, "book"),
            eq(adminAuditLogs.targetId, bookId),
          ),
        )
        .orderBy(desc(adminAuditLogs.createdAt))
        .limit(10),
      db
        .select({
          id: publishers.id,
          slug: publishers.slug,
          name: publishers.name,
          verificationStatus: publishers.verificationStatus,
        })
        .from(publishers)
        .orderBy(asc(publishers.name))
        .limit(100),
    ]);

  const audioChaptersCount = chaptersRows.filter((c) =>
    Boolean(c.audioUrl && c.audioUrl.trim().length > 0),
  ).length;

  const recentAuditLogs: AdminAuditLogDto[] = auditRows.map((log) => ({
    id: log.id,
    actorUserId: log.actorUserId ?? null,
    actorName: log.actorName ?? "Sistem",
    actorEmail: log.actorEmail ?? "-",
    actorRole: log.actorRole,
    action: log.action,
    targetType: log.targetType,
    targetId: log.targetId ?? null,
    reason: log.reason ?? null,
    metadataJson: (log.metadataJson as Record<string, unknown> | null) ?? null,
    reqId: log.reqId ?? null,
    ipAddress: null,
    createdAt: log.createdAt.toISOString(),
  }));

  const { book } = row;
  return {
    id: book.id,
    slug: book.slug,
    title: book.title,
    author: book.author,
    authorUserId: book.authorUserId ?? null,
    authorUsername: row.authorUsername ?? null,
    authorAccountName: row.authorAccountName ?? null,
    authorAccountEmail: row.authorAccountEmail ?? null,
    coverUrl: book.coverUrl,
    coverColor: book.coverColor,
    publisherId: book.publisherId ?? null,
    publisherName: row.publisherName ?? null,
    publisherSlug: row.publisherSlug ?? null,
    digitalPolicy: book.digitalPolicy,
    accessTier: book.accessTier,
    digitalPriceIdr: book.digitalPriceIdr ?? null,
    authorRoyaltyShareBps: book.authorRoyaltyShareBps ?? null,
    securityLevel: book.securityLevel,
    isWeeklyBulletin: book.isWeeklyBulletin,
    bulletinExcerpt: book.bulletinExcerpt ?? null,
    isArchived: book.isArchived,
    publishedYear: book.publishedYear,
    readCount: book.readCount,
    ratingAvg: book.ratingAvg,
    ratingCount: book.ratingCount,
    shareCount: book.shareCount,
    chaptersCount: chaptersRows.length,
    audioChaptersCount,
    isbn: isbnRows[0]?.isbn ?? null,
    createdAt: book.createdAt.toISOString(),
    synopsis: book.synopsis,
    categories: book.categories ?? [],
    genres: book.genres ?? [],
    collectionName: book.collectionName ?? null,
    availableLanguages: book.availableLanguages ?? ["id"],
    pageCount: book.pageCount,
    readingMinutes: book.readingMinutes,
    audioDurationMinutes: book.audioDurationMinutes,
    chapters: chaptersRows.map((ch) => ({
      id: ch.id,
      chapterNumber: ch.chapterNumber,
      titleId: ch.titleId,
      titleEn: ch.titleEn ?? null,
      isBlueprintSummary: ch.isBlueprintSummary,
      hasAudio: Boolean(ch.audioUrl && ch.audioUrl.trim().length > 0),
      audioDurationSec: ch.audioDurationSec ?? null,
      wordCount: ch.wordCount,
      createdAt: ch.createdAt.toISOString(),
    })),
    recentAuditLogs,
    publisherOptions: publisherOptionRows,
  };
}

export async function updateAdminCatalogBook(
  actor: AdminActorContext,
  bookId: string,
  input: AdminUpdateBookInput,
): Promise<AdminCatalogBookRowDto> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(books)
      .where(eq(books.id, bookId))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new HttpError(404, "BOOK_NOT_FOUND", "Buku tidak ditemukan.");
    }

    const nextPolicy = input.digitalPolicy ?? existing.digitalPolicy;
    const nextArchived = input.isArchived ?? existing.isArchived;

    let nextPrice =
      input.digitalPriceIdr !== undefined
        ? input.digitalPriceIdr
        : existing.digitalPriceIdr;

    if (nextPolicy === "single_purchase") {
      if (nextPrice === null || nextPrice <= 0) {
        throw new HttpError(
          400,
          "INVALID_SINGLE_PURCHASE_PRICE",
          "Buku dengan skema Beli Putus wajib memiliki harga digital lebih dari Rp0.",
        );
      }
    } else if (
      input.digitalPolicy !== undefined &&
      input.digitalPriceIdr === undefined
    ) {
      nextPrice = null;
    }

    let nextBulletin =
      input.isWeeklyBulletin !== undefined
        ? input.isWeeklyBulletin
        : existing.isWeeklyBulletin;
    if (nextArchived) {
      if (input.isWeeklyBulletin === true) {
        throw new HttpError(
          400,
          "ARCHIVED_BOOK_CANNOT_BE_BULLETIN",
          "Buku yang diarsipkan tidak dapat dijadikan Buletin Mingguan.",
        );
      }
      nextBulletin = false;
    }

    if (input.publisherId !== undefined && input.publisherId !== null) {
      const [pubCheck] = await tx
        .select({ id: publishers.id })
        .from(publishers)
        .where(eq(publishers.id, input.publisherId))
        .limit(1);
      if (!pubCheck) {
        throw new HttpError(
          404,
          "PUBLISHER_NOT_FOUND",
          "Penerbit tujuan tidak ditemukan.",
        );
      }
    }

    if (input.authorUserId !== undefined && input.authorUserId !== null) {
      const [authorCheck] = await tx
        .select({
          id: user.id,
          banned: user.banned,
          banExpires: user.banExpires,
        })
        .from(user)
        .where(eq(user.id, input.authorUserId))
        .limit(1);
      if (!authorCheck) {
        throw new HttpError(
          404,
          "USER_NOT_FOUND",
          "Akun penulis tujuan tidak ditemukan.",
        );
      }
      if (isUserActivelyBanned(authorCheck)) {
        throw new HttpError(
          409,
          "USER_BANNED",
          "Akun yang sedang diblokir tidak dapat ditautkan sebagai penulis buku.",
        );
      }
    }

    const patch: Partial<typeof books.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (input.title !== undefined) patch.title = input.title;
    if (input.slug !== undefined) patch.slug = input.slug;
    if (input.author !== undefined) patch.author = input.author;
    if (input.synopsis !== undefined) patch.synopsis = input.synopsis;
    if (input.categories !== undefined) patch.categories = input.categories;
    if (input.genres !== undefined) patch.genres = input.genres;
    if (input.collectionName !== undefined) {
      patch.collectionName = input.collectionName || null;
    }
    if (input.availableLanguages !== undefined) {
      patch.availableLanguages = input.availableLanguages;
    }
    if (input.publishedYear !== undefined) {
      patch.publishedYear = input.publishedYear;
    }
    if (input.publisherId !== undefined) patch.publisherId = input.publisherId;
    if (input.authorUserId !== undefined) {
      patch.authorUserId = input.authorUserId;
    }
    if (input.digitalPolicy !== undefined) {
      patch.digitalPolicy = nextPolicy;
      patch.accessTier = deriveAccessTier(nextPolicy);
    }
    if (
      input.digitalPriceIdr !== undefined ||
      (input.digitalPolicy !== undefined && nextPolicy !== "single_purchase")
    ) {
      patch.digitalPriceIdr = nextPrice;
    }
    if (input.authorRoyaltyShareBps !== undefined) {
      patch.authorRoyaltyShareBps = input.authorRoyaltyShareBps;
    }
    if (input.securityLevel !== undefined) {
      patch.securityLevel = input.securityLevel;
    }
    if (
      input.isWeeklyBulletin !== undefined ||
      (nextArchived && existing.isWeeklyBulletin)
    ) {
      patch.isWeeklyBulletin = nextBulletin;
    }
    if (input.bulletinExcerpt !== undefined) {
      patch.bulletinExcerpt = input.bulletinExcerpt;
    }
    if (input.isArchived !== undefined) {
      patch.isArchived = nextArchived;
    }

    let updated: typeof books.$inferSelect | undefined;
    try {
      [updated] = await tx
        .update(books)
        .set(patch)
        .where(eq(books.id, bookId))
        .returning();
    } catch (err) {
      if (getPgErrorCode(err) === "23505") {
        throw new HttpError(
          409,
          "BOOK_SLUG_CONFLICT",
          "Slug buku tersebut sudah digunakan oleh judul lain.",
        );
      }
      throw err;
    }

    if (!updated) {
      throw new HttpError(500, "BOOK_UPDATE_FAILED", "Gagal memperbarui buku.");
    }

    const action =
      input.isArchived !== undefined && input.isArchived !== existing.isArchived
        ? input.isArchived
          ? "catalog.book.archive"
          : "catalog.book.restore"
        : input.isWeeklyBulletin !== undefined &&
            input.isWeeklyBulletin !== existing.isWeeklyBulletin
          ? "catalog.book.bulletin"
          : "catalog.book.update";

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action,
        targetType: "book",
        targetId: updated.id,
        reason: input.reason,
        metadata: {
          slug: updated.slug,
          before: {
            title: existing.title,
            slug: existing.slug,
            publisherId: existing.publisherId,
            authorUserId: existing.authorUserId,
            digitalPolicy: existing.digitalPolicy,
            accessTier: existing.accessTier,
            digitalPriceIdr: existing.digitalPriceIdr,
            authorRoyaltyShareBps: existing.authorRoyaltyShareBps,
            securityLevel: existing.securityLevel,
            isWeeklyBulletin: existing.isWeeklyBulletin,
            isArchived: existing.isArchived,
          },
          after: {
            title: updated.title,
            slug: updated.slug,
            publisherId: updated.publisherId,
            authorUserId: updated.authorUserId,
            digitalPolicy: updated.digitalPolicy,
            accessTier: updated.accessTier,
            digitalPriceIdr: updated.digitalPriceIdr,
            authorRoyaltyShareBps: updated.authorRoyaltyShareBps,
            securityLevel: updated.securityLevel,
            isWeeklyBulletin: updated.isWeeklyBulletin,
            isArchived: updated.isArchived,
          },
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    const [pub] = updated.publisherId
      ? await tx
          .select({ name: publishers.name, slug: publishers.slug })
          .from(publishers)
          .where(eq(publishers.id, updated.publisherId))
          .limit(1)
      : [];

    const [authorAccount] = updated.authorUserId
      ? await tx
          .select({ username: user.username })
          .from(user)
          .where(eq(user.id, updated.authorUserId))
          .limit(1)
      : [];

    const [chapterStat] = await tx
      .select({
        chaptersCount: sql<number>`COUNT(*)::int`,
        audioChaptersCount: sql<number>`COUNT(*) FILTER (WHERE ${bookChapters.audioUrl} IS NOT NULL AND ${bookChapters.audioUrl} <> '')::int`,
      })
      .from(bookChapters)
      .where(eq(bookChapters.bookId, updated.id));

    const [isbnRow] = await tx
      .select({ isbn: bookPrintEditions.isbn })
      .from(bookPrintEditions)
      .where(eq(bookPrintEditions.bookId, updated.id))
      .limit(1);

    return {
      id: updated.id,
      slug: updated.slug,
      title: updated.title,
      author: updated.author,
      authorUserId: updated.authorUserId ?? null,
      authorUsername: authorAccount?.username ?? null,
      coverUrl: updated.coverUrl,
      coverColor: updated.coverColor,
      publisherId: updated.publisherId ?? null,
      publisherName: pub?.name ?? null,
      publisherSlug: pub?.slug ?? null,
      digitalPolicy: updated.digitalPolicy,
      accessTier: updated.accessTier,
      digitalPriceIdr: updated.digitalPriceIdr ?? null,
      authorRoyaltyShareBps: updated.authorRoyaltyShareBps ?? null,
      securityLevel: updated.securityLevel,
      isWeeklyBulletin: updated.isWeeklyBulletin,
      bulletinExcerpt: updated.bulletinExcerpt ?? null,
      isArchived: updated.isArchived,
      publishedYear: updated.publishedYear,
      genres: updated.genres ?? [],
      readCount: updated.readCount,
      ratingAvg: updated.ratingAvg,
      ratingCount: updated.ratingCount,
      shareCount: updated.shareCount,
      chaptersCount: chapterStat?.chaptersCount ?? 0,
      audioChaptersCount: chapterStat?.audioChaptersCount ?? 0,
      isbn: isbnRow?.isbn ?? null,
      createdAt: updated.createdAt.toISOString(),
    };
  });
}
