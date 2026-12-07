import { and, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import type {
  AdminCatalogBookRowDto,
  AdminCatalogSummaryDto,
  AdminPaginatedResponse,
} from "@starter/shared/types";
import type {
  AdminCatalogQuery,
  AdminUpdateBookInput,
} from "@starter/shared/validators/admin";
import { db } from "../db";
import { books, publishers } from "../db/schema";
import { HttpError } from "../lib/http-error";
import { recordAdminAudit } from "./admin-audit.service";
import type { AdminActorContext } from "./admin-economics.service";

export async function getAdminCatalogSummary(): Promise<AdminCatalogSummaryDto> {
  const [row] = await db
    .select({
      totalBooks: sql<number>`COUNT(*)::int`,
      freeOpenCount: sql<number>`COUNT(*) FILTER (WHERE ${books.digitalPolicy} = 'free_open')::int`,
      nakamaCount: sql<number>`COUNT(*) FILTER (WHERE ${books.digitalPolicy} = 'nakama_subscription')::int`,
      singlePurchaseCount: sql<number>`COUNT(*) FILTER (WHERE ${books.digitalPolicy} = 'single_purchase')::int`,
      weeklyBulletinCount: sql<number>`COUNT(*) FILTER (WHERE ${books.isWeeklyBulletin} = true)::int`,
      archivedCount: sql<number>`COUNT(*) FILTER (WHERE ${books.isArchived} = true)::int`,
      orphanCount: sql<number>`COUNT(*) FILTER (WHERE ${books.publisherId} IS NULL)::int`,
    })
    .from(books);

  return {
    totalBooks: row?.totalBooks ?? 0,
    freeOpenCount: row?.freeOpenCount ?? 0,
    nakamaCount: row?.nakamaCount ?? 0,
    singlePurchaseCount: row?.singlePurchaseCount ?? 0,
    weeklyBulletinCount: row?.weeklyBulletinCount ?? 0,
    archivedCount: row?.archivedCount ?? 0,
    orphanCount: row?.orphanCount ?? 0,
  };
}

export async function listAdminCatalogBooks(
  query: AdminCatalogQuery,
): Promise<AdminPaginatedResponse<AdminCatalogBookRowDto>> {
  const conditions = [];

  if (query.policy !== "all") {
    conditions.push(eq(books.digitalPolicy, query.policy));
  }

  if (query.status === "active") {
    conditions.push(eq(books.isArchived, false));
  } else if (query.status === "archived") {
    conditions.push(eq(books.isArchived, true));
  } else if (query.status === "bulletin") {
    conditions.push(eq(books.isWeeklyBulletin, true));
  } else if (query.status === "orphan") {
    conditions.push(isNull(books.publisherId));
  }

  if (query.search?.trim()) {
    const pattern = `%${query.search.trim()}%`;
    conditions.push(
      or(
        ilike(books.title, pattern),
        ilike(books.author, pattern),
        ilike(books.slug, pattern),
      ),
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(books)
      .where(whereClause),
    db
      .select({
        book: books,
        publisherName: publishers.name,
      })
      .from(books)
      .leftJoin(publishers, eq(books.publisherId, publishers.id))
      .where(whereClause)
      .orderBy(desc(books.isWeeklyBulletin), desc(books.createdAt))
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(({ book, publisherName }) => ({
      id: book.id,
      slug: book.slug,
      title: book.title,
      author: book.author,
      authorUserId: book.authorUserId ?? null,
      coverUrl: book.coverUrl,
      publisherId: book.publisherId ?? null,
      publisherName: publisherName ?? null,
      digitalPolicy: book.digitalPolicy,
      digitalPriceIdr: book.digitalPriceIdr ?? null,
      authorRoyaltyShareBps: book.authorRoyaltyShareBps ?? null,
      securityLevel: book.securityLevel,
      isWeeklyBulletin: book.isWeeklyBulletin,
      bulletinExcerpt: book.bulletinExcerpt ?? null,
      isArchived: book.isArchived,
      readCount: book.readCount,
      ratingAvg: book.ratingAvg,
      ratingCount: book.ratingCount,
      createdAt: book.createdAt.toISOString(),
    })),
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + rows.length < total,
    },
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
      .limit(1);

    if (!existing) {
      throw new HttpError(404, "BOOK_NOT_FOUND", "Buku tidak ditemukan.");
    }

    const patch: Partial<typeof books.$inferInsert> = {};
    if (input.digitalPolicy !== undefined)
      patch.digitalPolicy = input.digitalPolicy;
    if (input.digitalPriceIdr !== undefined)
      patch.digitalPriceIdr = input.digitalPriceIdr;
    if (input.authorRoyaltyShareBps !== undefined) {
      patch.authorRoyaltyShareBps = input.authorRoyaltyShareBps;
    }
    if (input.securityLevel !== undefined)
      patch.securityLevel = input.securityLevel;
    if (input.isWeeklyBulletin !== undefined) {
      patch.isWeeklyBulletin = input.isWeeklyBulletin;
    }
    if (input.bulletinExcerpt !== undefined) {
      patch.bulletinExcerpt = input.bulletinExcerpt;
    }
    if (input.isArchived !== undefined) patch.isArchived = input.isArchived;

    const [updated] = await tx
      .update(books)
      .set(patch)
      .where(eq(books.id, bookId))
      .returning();

    if (!updated) {
      throw new HttpError(500, "BOOK_UPDATE_FAILED", "Gagal memperbarui buku.");
    }

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorRole: actor.role,
        action:
          input.isArchived !== undefined &&
          input.isArchived !== existing.isArchived
            ? input.isArchived
              ? "catalog.book.archive"
              : "catalog.book.restore"
            : input.isWeeklyBulletin !== undefined &&
                input.isWeeklyBulletin !== existing.isWeeklyBulletin
              ? "catalog.book.bulletin"
              : "catalog.book.update",
        targetType: "book",
        targetId: updated.id,
        reason: input.reason,
        metadata: {
          slug: updated.slug,
          digitalPolicy: updated.digitalPolicy,
          digitalPriceIdr: updated.digitalPriceIdr,
          isWeeklyBulletin: updated.isWeeklyBulletin,
          isArchived: updated.isArchived,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    const [pub] = updated.publisherId
      ? await tx
          .select({ name: publishers.name })
          .from(publishers)
          .where(eq(publishers.id, updated.publisherId))
          .limit(1)
      : [];

    return {
      id: updated.id,
      slug: updated.slug,
      title: updated.title,
      author: updated.author,
      authorUserId: updated.authorUserId ?? null,
      coverUrl: updated.coverUrl,
      publisherId: updated.publisherId ?? null,
      publisherName: pub?.name ?? null,
      digitalPolicy: updated.digitalPolicy,
      digitalPriceIdr: updated.digitalPriceIdr ?? null,
      authorRoyaltyShareBps: updated.authorRoyaltyShareBps ?? null,
      securityLevel: updated.securityLevel,
      isWeeklyBulletin: updated.isWeeklyBulletin,
      bulletinExcerpt: updated.bulletinExcerpt ?? null,
      isArchived: updated.isArchived,
      readCount: updated.readCount,
      ratingAvg: updated.ratingAvg,
      ratingCount: updated.ratingCount,
      createdAt: updated.createdAt.toISOString(),
    };
  });
}
