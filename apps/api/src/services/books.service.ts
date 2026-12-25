import {
  and,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "../db";
import { env } from "../config/env";
import {
  bookChapters,
  bookClaimCodes,
  bookPaymentEvents,
  bookPrintEditions,
  bookPurchases,
  bookReaders,
  books,
  communityCalendars,
  communityEvents,
  eventRsvps,
  publisherMembers,
  publishers,
  storeBranches,
  storeInventories,
  user,
  userShelves,
} from "../db/schema";
import { hasStaffAccess } from "@starter/shared/permissions";
import { HttpError } from "../lib/http-error";
import { escapeLikePattern } from "../lib/sql-utils";
import {
  claimAffiliateCampaignAtomic,
  getActiveEconomicConfig,
  resolveActiveAffiliateCampaign,
  type ClaimedAffiliateCampaign,
} from "./admin-economics.service";
import { incrementAnalyticsRollup } from "./analytics-rollup.service";
import {
  ensureWalletAccount,
  lockWalletAccountsOrdered,
  recordWalletEntry,
  reverseOrderWalletEntries,
  type DbOrTx,
} from "./ledger.service";
import {
  assertReaderNotSuspended,
  createGuestDrmWatermark,
  enforceChapterWindowRateLimit,
  issueOrGetDrmWatermarkSession,
} from "./drm.service";
import { getActiveMembership, membershipGateway } from "./membership.service";
import type { VerifiedPayment } from "./membership-payment";
import { membershipTaxBreakdown, nextOrderStatus } from "./membership-policy";
import {
  countContentWords,
  extractPlainParagraphs,
  extractTiptapParagraphs,
  type TiptapTextNode,
} from "@starter/shared/reading-progress";
import type {
  BookCheckoutInput,
  ListBooksQuery,
  ReadBookQuery,
  StockQuery,
} from "@starter/shared/validators/books";
import type { PurchaseBookInput } from "@starter/shared/validators/publisher";
import type {
  AccessTier,
  BookChapterSummaryDto,
  BookDetailDto,
  BookDistributionModel,
  BookPurchaseDto,
  BookPurchaseOrderDto,
  BookReaderPayloadDto,
  BookSummaryDto,
  CategoryShelfDto,
  CommunityEventSummaryDto,
  EditionTier,
  PartnerType,
  StoreStockItemDto,
} from "@starter/shared/types";

export async function listBookChapters(
  bookId: string,
  userId?: string,
): Promise<BookChapterSummaryDto[]> {
  const [chapters, hasEventAccess] = await Promise.all([
    db
      .select({
        id: bookChapters.id,
        chapterNumber: bookChapters.chapterNumber,
        title: bookChapters.titleId,
        wordCount: sql<number>`CASE WHEN ${bookChapters.wordCount} > 0 THEN ${bookChapters.wordCount} ELSE COALESCE(array_length(regexp_split_to_array(NULLIF(trim(${bookChapters.contentId}), ''), E'\\s+'), 1), 0) END::int`,
      })
      .from(bookChapters)
      .where(eq(bookChapters.bookId, bookId))
      .orderBy(bookChapters.chapterNumber),
    userId
      ? hasActiveEventBookSampleAccess(bookId, userId)
      : Promise.resolve(false),
  ]);

  return chapters.map((chapter) => ({
    id: chapter.id,
    chapterNumber: chapter.chapterNumber,
    title: chapter.title,
    isSample:
      chapter.chapterNumber === 1 ||
      (hasEventAccess && chapter.chapterNumber === 2),
    wordCount: Number(chapter.wordCount || 0),
  }));
}

export async function hasActiveEventBookSampleAccess(
  bookId: string,
  userId: string,
): Promise<boolean> {
  const [activeRsvp] = await db
    .select({ id: eventRsvps.id })
    .from(eventRsvps)
    .innerJoin(communityEvents, eq(eventRsvps.eventId, communityEvents.id))
    .where(
      and(
        eq(eventRsvps.userId, userId),
        eq(eventRsvps.status, "going"),
        eq(communityEvents.bookId, bookId),
      ),
    )
    .limit(1);

  return !!activeRsvp;
}

async function hasClaimedBook(
  bookId: string,
  userId: string,
): Promise<boolean> {
  const [claim] = await db
    .select({ id: bookClaimCodes.id })
    .from(bookClaimCodes)
    .where(
      and(
        eq(bookClaimCodes.bookId, bookId),
        eq(bookClaimCodes.claimedByUserId, userId),
        env.isProduction ? eq(bookClaimCodes.isDemo, false) : undefined,
      ),
    )
    .limit(1);
  return !!claim;
}

export async function hasPurchasedBook(
  bookId: string,
  userId: string,
): Promise<boolean> {
  const [purchase] = await db
    .select({ id: bookPurchases.id })
    .from(bookPurchases)
    .where(
      and(
        eq(bookPurchases.bookId, bookId),
        eq(bookPurchases.userId, userId),
        eq(bookPurchases.status, "paid"),
        isNull(bookPurchases.accessRevokedAt),
      ),
    )
    .limit(1);
  return !!purchase;
}

export async function getBookReadAccess(
  book: Pick<typeof books.$inferSelect, "id" | "digitalPolicy">,
  userId: string,
): Promise<{
  hasFullAccess: boolean;
  accessExpiresAt: string | null;
  hasEventSampleAccess: boolean;
}> {
  const hasEventSampleAccess = await hasActiveEventBookSampleAccess(
    book.id,
    userId,
  );

  // 1. free_open is open for everyone logged in
  if (book.digitalPolicy === "free_open") {
    return { hasFullAccess: true, accessExpiresAt: null, hasEventSampleAccess };
  }

  // 2. Physical claim code unlocks all paid digital policies
  const isClaimed = await hasClaimedBook(book.id, userId);
  if (isClaimed) {
    return { hasFullAccess: true, accessExpiresAt: null, hasEventSampleAccess };
  }

  // 3. Single purchase: permanent digital purchase required. Nakama membership does NOT unlock.
  if (book.digitalPolicy === "single_purchase") {
    const isPurchased = await hasPurchasedBook(book.id, userId);
    return {
      hasFullAccess: isPurchased,
      accessExpiresAt: null,
      hasEventSampleAccess,
    };
  }

  // 4. Nakama subscription: active Nakama membership unlocks
  const membership =
    book.digitalPolicy === "nakama_subscription"
      ? await getActiveMembership(userId)
      : null;

  return {
    hasFullAccess: !!membership,
    accessExpiresAt: membership?.expiresAt.toISOString() ?? null,
    hasEventSampleAccess,
  };
}

export function computeSinglePurchaseSplit(input: {
  netSubtotalIdr: number;
  platformFeeBps: number;
  book: {
    publisherId: string | null;
    authorUserId: string | null;
    authorRoyaltyShareBps: number | null;
  };
  campaign: Pick<
    ClaimedAffiliateCampaign,
    "commissionBps" | "fundedBy" | "targetCommunityId"
  > | null;
}): {
  anzabookNetIdr: number;
  affiliateCommissionIdr: number;
  publisherShareIdr: number;
  authorShareIdr: number;
} {
  const net = Math.max(0, Math.round(input.netSubtotalIdr));
  const basePlatformFeeIdr = Math.round((net * input.platformFeeBps) / 10_000);
  const basePartnerPoolIdr = net - basePlatformFeeIdr;

  let anzabookNetIdr = basePlatformFeeIdr;
  let partnerTotalIdr = basePartnerPoolIdr;
  let affiliateCommissionIdr = 0;

  if (input.campaign && input.campaign.commissionBps > 0) {
    const rawCommission = Math.round(
      (net * input.campaign.commissionBps) / 10_000,
    );
    // Founder Decision #2: studio-created campaigns deduct from partner share; platform promos deduct from platform fee.
    if (input.campaign.fundedBy === "studio") {
      affiliateCommissionIdr = Math.min(rawCommission, basePartnerPoolIdr);
      partnerTotalIdr = basePartnerPoolIdr - affiliateCommissionIdr;
    } else {
      affiliateCommissionIdr = Math.min(rawCommission, basePlatformFeeIdr);
      anzabookNetIdr = basePlatformFeeIdr - affiliateCommissionIdr;
    }
  }

  let publisherShareIdr = 0;
  let authorShareIdr = 0;

  if (
    input.book.publisherId &&
    input.book.authorUserId &&
    input.book.authorRoyaltyShareBps !== null &&
    input.book.authorRoyaltyShareBps > 0
  ) {
    authorShareIdr = Math.round(
      (partnerTotalIdr * input.book.authorRoyaltyShareBps) / 10_000,
    );
    publisherShareIdr = partnerTotalIdr - authorShareIdr;
  } else if (input.book.publisherId) {
    publisherShareIdr = partnerTotalIdr;
  } else if (input.book.authorUserId) {
    authorShareIdr = partnerTotalIdr;
  } else {
    anzabookNetIdr += partnerTotalIdr;
  }

  return {
    anzabookNetIdr,
    affiliateCommissionIdr,
    publisherShareIdr,
    authorShareIdr,
  };
}

async function recordBookPurchaseLedgerEntries(
  tx: DbOrTx,
  input: {
    orderId: string;
    paidAt: Date;
    escrowClearanceDays: number;
    book: {
      title: string;
      publisherId: string | null;
      authorUserId: string | null;
    };
    anzabookNetIdr: number;
    publisherShareIdr: number;
    authorShareIdr: number;
    affiliateCalendarId: string | null;
    affiliateCommissionIdr: number;
  },
) {
  const pubRow =
    input.book.publisherId && input.publisherShareIdr > 0
      ? await tx
          .select({ name: publishers.name })
          .from(publishers)
          .where(eq(publishers.id, input.book.publisherId))
          .limit(1)
      : [];
  const authorRow =
    input.book.authorUserId && input.authorShareIdr > 0
      ? await tx
          .select({ name: user.name })
          .from(user)
          .where(eq(user.id, input.book.authorUserId))
          .limit(1)
      : [];
  const comRow =
    input.affiliateCalendarId && input.affiliateCommissionIdr > 0
      ? await tx
          .select({ name: communityCalendars.name })
          .from(communityCalendars)
          .where(eq(communityCalendars.id, input.affiliateCalendarId))
          .limit(1)
      : [];

  const partnerBucket =
    input.escrowClearanceDays > 0 ? "pending_escrow" : "available_balance";
  const releaseEligibleAt =
    input.escrowClearanceDays > 0
      ? new Date(
          input.paidAt.getTime() + input.escrowClearanceDays * 86_400_000,
        )
      : null;

  const walletsToCredit: Array<{
    walletId: string;
    bucket: "pending_escrow" | "available_balance";
    entryType: "platform_fee" | "sale_credit" | "affiliate_commission";
    amountIdr: number;
    idempotencyKey: string;
    note: string;
    releaseEligibleAt: Date | null;
  }> = [];

  if (input.anzabookNetIdr > 0) {
    const platformWallet = await ensureWalletAccount(tx, {
      ownerType: "platform",
      ownerId: "anzabook",
      ownerLabel: "Pendapatan Platform AnzaBook",
    });
    walletsToCredit.push({
      walletId: platformWallet.id,
      bucket: "available_balance",
      entryType: "platform_fee",
      amountIdr: input.anzabookNetIdr,
      idempotencyKey: `book_purchase:platform:${input.orderId}`,
      note: `Fee platform pembelian buku "${input.book.title}"`,
      releaseEligibleAt: null,
    });
  }

  if (input.book.publisherId && input.publisherShareIdr > 0) {
    const pubWallet = await ensureWalletAccount(tx, {
      ownerType: "publisher",
      ownerId: input.book.publisherId,
      ownerLabel: pubRow[0]?.name ?? "Penerbit Mitra",
    });
    walletsToCredit.push({
      walletId: pubWallet.id,
      bucket: partnerBucket,
      entryType: "sale_credit",
      amountIdr: input.publisherShareIdr,
      idempotencyKey: `book_purchase:publisher:${input.orderId}`,
      note: `Penjualan digital buku "${input.book.title}"`,
      releaseEligibleAt,
    });
  }

  if (input.book.authorUserId && input.authorShareIdr > 0) {
    const authorWallet = await ensureWalletAccount(tx, {
      ownerType: "author",
      ownerId: input.book.authorUserId,
      ownerLabel: authorRow[0]?.name ?? "Penulis",
    });
    walletsToCredit.push({
      walletId: authorWallet.id,
      bucket: partnerBucket,
      entryType: "sale_credit",
      amountIdr: input.authorShareIdr,
      idempotencyKey: `book_purchase:author:${input.orderId}`,
      note: `Royalti penjualan buku "${input.book.title}"`,
      releaseEligibleAt,
    });
  }

  if (input.affiliateCalendarId && input.affiliateCommissionIdr > 0) {
    const comWallet = await ensureWalletAccount(tx, {
      ownerType: "community_calendar",
      ownerId: input.affiliateCalendarId,
      ownerLabel: comRow[0]?.name ?? "Komunitas Literasi",
    });
    walletsToCredit.push({
      walletId: comWallet.id,
      bucket: partnerBucket,
      entryType: "affiliate_commission",
      amountIdr: input.affiliateCommissionIdr,
      idempotencyKey: `book_purchase:affiliate:${input.orderId}`,
      note: `Komisi afiliasi pembelian buku "${input.book.title}"`,
      releaseEligibleAt,
    });
  }

  if (walletsToCredit.length > 0) {
    await lockWalletAccountsOrdered(
      tx,
      walletsToCredit.map((item) => item.walletId),
    );
    for (const item of walletsToCredit) {
      await recordWalletEntry(tx, {
        walletAccountId: item.walletId,
        bucket: item.bucket,
        entryType: item.entryType,
        amountIdr: item.amountIdr,
        referenceType: "book_purchase",
        referenceId: input.orderId,
        idempotencyKey: item.idempotencyKey,
        note: item.note,
        releaseEligibleAt: item.releaseEligibleAt,
      });
    }
  }
}

function toBookPurchaseDto(
  purchase: typeof bookPurchases.$inferSelect,
  book?: Pick<typeof books.$inferSelect, "slug" | "title" | "coverUrl">,
): BookPurchaseDto {
  return {
    id: purchase.id,
    userId: purchase.userId,
    bookId: purchase.bookId,
    bookSlug: book?.slug,
    bookTitle: book?.title,
    bookCoverUrl: book?.coverUrl,
    priceIdr: purchase.priceIdr,
    tax:
      purchase.subtotalIdr === null ||
      purchase.taxIdr === null ||
      purchase.taxRateBps === null
        ? null
        : {
            subtotalIdr: purchase.subtotalIdr,
            taxIdr: purchase.taxIdr,
            rateBps: purchase.taxRateBps,
          },
    publisherShareIdr: purchase.publisherShareIdr,
    authorShareIdr: purchase.authorShareIdr,
    affiliateCalendarId: purchase.affiliateCalendarId,
    affiliateCommissionIdr: purchase.affiliateCommissionIdr,
    anzabookNetIdr: purchase.anzabookNetIdr,
    status: purchase.status,
    paymentMethod: purchase.paymentMethod,
    checkoutUrl: purchase.checkoutUrl,
    createdAt: purchase.createdAt.toISOString(),
    paidAt: purchase.paidAt?.toISOString() ?? null,
  };
}

const BOOK_DAY_MS = 24 * 60 * 60 * 1000;
const BOOK_CHECKOUT_WINDOW_MS = 10 * 60 * 1000;
const BOOK_CHECKOUT_LIMIT = 6;

function toBookPurchaseOrderDto(
  purchase: typeof bookPurchases.$inferSelect,
  book: Pick<typeof books.$inferSelect, "slug" | "title" | "coverUrl">,
): BookPurchaseOrderDto {
  const awaitingPayment =
    purchase.status === "pending" || purchase.status === "failed";
  const linkExpired =
    awaitingPayment &&
    Boolean(
      purchase.checkoutCreatedAt &&
      Date.now() - purchase.checkoutCreatedAt.getTime() >= BOOK_DAY_MS,
    );
  return {
    id: purchase.id,
    bookId: purchase.bookId,
    bookSlug: book.slug,
    bookTitle: book.title,
    bookCoverUrl: book.coverUrl,
    priceIdr: purchase.priceIdr,
    tax:
      purchase.subtotalIdr === null ||
      purchase.taxIdr === null ||
      purchase.taxRateBps === null
        ? null
        : {
            subtotalIdr: purchase.subtotalIdr,
            taxIdr: purchase.taxIdr,
            rateBps: purchase.taxRateBps,
          },
    status: linkExpired ? "expired" : purchase.status,
    checkoutUrl: awaitingPayment && !linkExpired ? purchase.checkoutUrl : null,
    createdAt: purchase.createdAt.toISOString(),
    paidAt: purchase.paidAt?.toISOString() ?? null,
  };
}

async function reserveBookCheckoutOrder(
  userId: string,
  slug: string,
  input: BookCheckoutInput,
) {
  return db.transaction(async (tx) => {
    await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, userId))
      .for("no key update");

    const [book] = await tx
      .select()
      .from(books)
      .where(and(eq(books.slug, slug), eq(books.isArchived, false)))
      .limit(1);

    if (!book) {
      throw new HttpError(404, "BOOK_NOT_FOUND", "Buku tidak ditemukan.");
    }
    if (
      book.digitalPolicy !== "single_purchase" ||
      book.digitalPriceIdr === null ||
      book.digitalPriceIdr <= 0
    ) {
      throw new HttpError(
        400,
        "BOOK_NOT_PURCHASABLE",
        "Buku ini tidak tersedia untuk pembelian satuan digital.",
      );
    }

    const [existingRequest] = await tx
      .select()
      .from(bookPurchases)
      .where(
        and(
          eq(bookPurchases.userId, userId),
          eq(bookPurchases.requestId, input.requestId),
        ),
      );
    if (existingRequest) {
      if (existingRequest.bookId !== book.id) {
        throw new HttpError(
          409,
          "CHECKOUT_CONFLICT",
          "Pesanan buku berubah. Buat pesanan baru.",
        );
      }
      return { purchaseId: existingRequest.id, book };
    }

    const [alreadyPaid] = await tx
      .select({ id: bookPurchases.id })
      .from(bookPurchases)
      .where(
        and(
          eq(bookPurchases.bookId, book.id),
          eq(bookPurchases.userId, userId),
          eq(bookPurchases.status, "paid"),
        ),
      );
    if (alreadyPaid) {
      throw new HttpError(
        409,
        "BOOK_ALREADY_PURCHASED",
        "Buku ini sudah Anda miliki secara penuh.",
      );
    }

    const recent = await tx
      .select({ id: bookPurchases.id })
      .from(bookPurchases)
      .where(
        and(
          eq(bookPurchases.userId, userId),
          gt(
            bookPurchases.createdAt,
            new Date(Date.now() - BOOK_CHECKOUT_WINDOW_MS),
          ),
        ),
      )
      .limit(BOOK_CHECKOUT_LIMIT);
    if (recent.length >= BOOK_CHECKOUT_LIMIT) {
      throw new HttpError(
        429,
        "CHECKOUT_RATE_LIMIT",
        "Terlalu banyak percobaan pembayaran buku. Coba lagi nanti.",
      );
    }

    const rateBps = env.membershipTaxRateBps;
    if (rateBps === null) {
      throw new HttpError(
        503,
        "PAYMENT_UNAVAILABLE",
        "Perhitungan pajak pembayaran belum tersedia.",
      );
    }
    const tax = membershipTaxBreakdown(book.digitalPriceIdr, rateBps);
    const grossPriceIdr = tax.subtotalIdr + tax.taxIdr;
    const subtotalForShare = tax.subtotalIdr;

    const config = await getActiveEconomicConfig(tx);
    const campaign = input.affiliateCode
      ? await resolveActiveAffiliateCampaign(tx, {
          code: input.affiliateCode,
          scope: "book",
          bookId: book.id,
        })
      : null;

    if (input.affiliateCode && !campaign) {
      throw new HttpError(
        400,
        "AFFILIATE_CODE_INVALID",
        "Kode kampanye afiliasi tidak valid, sudah habis kuota, atau tidak berlaku untuk buku ini.",
      );
    }

    const affiliateCalendarId = campaign?.targetCommunityId ?? null;
    const split = computeSinglePurchaseSplit({
      netSubtotalIdr: subtotalForShare,
      platformFeeBps: config.singlePurchasePlatformFeeBps,
      book,
      campaign,
    });

    const [inserted] = await tx
      .insert(bookPurchases)
      .values({
        requestId: input.requestId,
        userId,
        bookId: book.id,
        priceIdr: grossPriceIdr,
        subtotalIdr: tax.subtotalIdr,
        taxIdr: tax.taxIdr,
        taxRateBps: tax.rateBps,
        currency: "IDR",
        platformFeeBpsSnapshot: config.singlePurchasePlatformFeeBps,
        publisherShareIdr: split.publisherShareIdr,
        authorShareIdr: split.authorShareIdr,
        affiliateCampaignId: campaign?.id ?? null,
        affiliateCalendarId,
        affiliateCommissionIdr: split.affiliateCommissionIdr,
        anzabookNetIdr: split.anzabookNetIdr,
        status: "pending",
        paymentMethod: "qris",
      })
      .returning({ id: bookPurchases.id });

    return { purchaseId: inserted.id, book };
  });
}

export async function startBookCheckout(
  userId: string,
  slug: string,
  input: BookCheckoutInput,
): Promise<BookPurchaseOrderDto> {
  const gateway = membershipGateway();
  const { purchaseId, book } = await reserveBookCheckoutOrder(
    userId,
    slug,
    input,
  );

  return db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(bookPurchases)
      .where(
        and(eq(bookPurchases.id, purchaseId), eq(bookPurchases.userId, userId)),
      )
      .for("update");

    if (!order) {
      throw new HttpError(404, "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.");
    }
    if (order.checkoutUrl || order.status !== "pending") {
      return toBookPurchaseOrderDto(order, book);
    }

    const subtotalIdr = order.subtotalIdr ?? order.priceIdr;
    const taxIdr = order.taxIdr ?? 0;

    const checkoutUrl = await gateway.createBookCheckout({
      id: order.id,
      bookSlug: book.slug,
      bookTitle: book.title,
      priceIdr: order.priceIdr,
      subtotalIdr,
      taxIdr,
    });

    const [updated] = await tx
      .update(bookPurchases)
      .set({
        checkoutUrl,
        checkoutCreatedAt: new Date(),
      })
      .where(eq(bookPurchases.id, order.id))
      .returning();

    return toBookPurchaseOrderDto(updated, book);
  });
}

export async function listMyBookPurchases(
  userId: string,
): Promise<BookPurchaseOrderDto[]> {
  const rows = await db
    .select({
      purchase: bookPurchases,
      book: {
        slug: books.slug,
        title: books.title,
        coverUrl: books.coverUrl,
      },
    })
    .from(bookPurchases)
    .innerJoin(books, eq(bookPurchases.bookId, books.id))
    .where(eq(bookPurchases.userId, userId))
    .orderBy(desc(bookPurchases.createdAt))
    .limit(50);

  return rows.map((row) => toBookPurchaseOrderDto(row.purchase, row.book));
}

export async function getBookPurchaseOrder(
  userId: string,
  purchaseId: string,
): Promise<BookPurchaseOrderDto> {
  const [row] = await db
    .select({
      purchase: bookPurchases,
      book: {
        slug: books.slug,
        title: books.title,
        coverUrl: books.coverUrl,
      },
    })
    .from(bookPurchases)
    .innerJoin(books, eq(bookPurchases.bookId, books.id))
    .where(
      and(eq(bookPurchases.id, purchaseId), eq(bookPurchases.userId, userId)),
    )
    .limit(1);

  if (!row) {
    throw new HttpError(
      404,
      "ORDER_NOT_FOUND",
      "Pesanan buku tidak ditemukan.",
    );
  }

  return toBookPurchaseOrderDto(row.purchase, row.book);
}

export async function bookPurchaseOrderExists(
  orderId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: bookPurchases.id })
    .from(bookPurchases)
    .where(eq(bookPurchases.id, orderId))
    .limit(1);
  return Boolean(row);
}

export async function reconcileBookPurchasePayment(payment: VerifiedPayment) {
  await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(bookPurchases)
      .where(eq(bookPurchases.id, payment.orderId))
      .for("update");

    if (!order) return;

    if (
      order.priceIdr !== payment.priceIdr ||
      order.currency !== payment.currency
    ) {
      throw new HttpError(
        409,
        "PAYMENT_AMOUNT_MISMATCH",
        "Nominal pembayaran tidak cocok dengan harga buku.",
      );
    }

    if (
      order.paidTransactionId &&
      order.paidTransactionId !== payment.transactionId
    ) {
      return;
    }

    const [event] = await tx
      .insert(bookPaymentEvents)
      .values({
        purchaseId: order.id,
        transactionId: payment.transactionId,
        status: payment.status,
      })
      .onConflictDoNothing()
      .returning({ purchaseId: bookPaymentEvents.purchaseId });
    if (!event) return;

    const status = nextOrderStatus(order.status, payment.status);
    if (status === order.status) return;

    const changedToPaid = status === "paid";
    const paidAt = changedToPaid
      ? new Date(
          Math.max(
            order.createdAt.getTime(),
            Math.min(payment.paidAt?.getTime() ?? Date.now(), Date.now()),
          ),
        )
      : order.paidAt;

    const [bookRow] = await tx
      .select({
        id: books.id,
        title: books.title,
        publisherId: books.publisherId,
        authorUserId: books.authorUserId,
        authorRoyaltyShareBps: books.authorRoyaltyShareBps,
      })
      .from(books)
      .where(eq(books.id, order.bookId))
      .limit(1);

    let finalPublisherShare = order.publisherShareIdr;
    let finalAuthorShare = order.authorShareIdr;
    let finalAffiliateCommission = order.affiliateCommissionIdr;
    let finalAnzabookNet = order.anzabookNetIdr;
    let finalCampaignId = order.affiliateCampaignId;
    let finalAffiliateCalendarId = order.affiliateCalendarId;

    const config = await getActiveEconomicConfig(tx);

    if (changedToPaid && bookRow) {
      const netSubtotal = order.subtotalIdr ?? order.priceIdr;
      const feeBps =
        order.platformFeeBpsSnapshot ?? config.singlePurchasePlatformFeeBps;
      let claimedCampaign: ClaimedAffiliateCampaign | null = null;
      if (order.affiliateCampaignId) {
        claimedCampaign = await claimAffiliateCampaignAtomic(tx, {
          campaignId: order.affiliateCampaignId,
          scope: "book",
          bookId: bookRow.id,
          now: paidAt ?? new Date(),
        });
      }

      const split = computeSinglePurchaseSplit({
        netSubtotalIdr: netSubtotal,
        platformFeeBps: feeBps,
        book: bookRow,
        campaign: claimedCampaign,
      });

      finalPublisherShare = split.publisherShareIdr;
      finalAuthorShare = split.authorShareIdr;
      finalAffiliateCommission = split.affiliateCommissionIdr;
      finalAnzabookNet = split.anzabookNetIdr;
      finalCampaignId = claimedCampaign?.id ?? null;
      finalAffiliateCalendarId = claimedCampaign?.targetCommunityId ?? null;
    }

    await tx
      .update(bookPurchases)
      .set({
        status,
        paidAt,
        paidTransactionId: changedToPaid
          ? payment.transactionId
          : order.paidTransactionId,
        publisherShareIdr: finalPublisherShare,
        authorShareIdr: finalAuthorShare,
        affiliateCampaignId: finalCampaignId,
        affiliateCalendarId: finalAffiliateCalendarId,
        affiliateCommissionIdr: finalAffiliateCommission,
        anzabookNetIdr: finalAnzabookNet,
        accessRevokedAt:
          status === "refunded" ? new Date() : order.accessRevokedAt,
      })
      .where(eq(bookPurchases.id, order.id));

    if (changedToPaid && bookRow) {
      await recordBookPurchaseLedgerEntries(tx, {
        orderId: order.id,
        paidAt: paidAt ?? new Date(),
        escrowClearanceDays: config.escrowClearanceDaysBook,
        book: bookRow,
        anzabookNetIdr: finalAnzabookNet,
        publisherShareIdr: finalPublisherShare,
        authorShareIdr: finalAuthorShare,
        affiliateCalendarId: finalAffiliateCalendarId,
        affiliateCommissionIdr: finalAffiliateCommission,
      });

      if (bookRow.publisherId && finalPublisherShare > 0) {
        await incrementAnalyticsRollup(tx, {
          entityType: "publisher",
          entityId: bookRow.publisherId,
          revenueNetIdr: finalPublisherShare,
        });
      }
      if (bookRow.authorUserId && finalAuthorShare > 0) {
        await incrementAnalyticsRollup(tx, {
          entityType: "author",
          entityId: bookRow.authorUserId,
          revenueNetIdr: finalAuthorShare,
        });
      }
      if (finalAffiliateCalendarId && finalAffiliateCommission > 0) {
        await incrementAnalyticsRollup(tx, {
          entityType: "community",
          entityId: finalAffiliateCalendarId,
          revenueNetIdr: finalAffiliateCommission,
        });
      }
    } else if (status === "refunded") {
      await reverseOrderWalletEntries(tx, {
        referenceType: "book_purchase",
        referenceId: order.id,
        reason: "Refund otomatis melalui notifikasi payment gateway",
      });
    }
  });
}

export async function purchaseDigitalBook(
  userId: string,
  slug: string,
  input?: PurchaseBookInput,
): Promise<BookPurchaseDto> {
  if (env.MIDTRANS_ENV === "production") {
    throw new HttpError(
      503,
      "PAYMENT_UNAVAILABLE",
      "Pembelian buku satuan langsung belum tersedia pada mode produksi.",
    );
  }

  const [book] = await db
    .select()
    .from(books)
    .where(and(eq(books.slug, slug), eq(books.isArchived, false)))
    .limit(1);

  if (!book) {
    throw new HttpError(404, "BOOK_NOT_FOUND", "Buku tidak ditemukan.");
  }

  if (
    book.digitalPriceIdr === null ||
    book.digitalPriceIdr <= 0 ||
    book.digitalPolicy !== "single_purchase"
  ) {
    throw new HttpError(
      400,
      "BOOK_NOT_PURCHASABLE",
      "Buku ini tidak tersedia untuk pembelian satuan digital.",
    );
  }

  if (input?.bookId && input.bookId !== book.id) {
    throw new HttpError(
      422,
      "BOOK_ID_MISMATCH",
      "ID buku tidak cocok dengan slug buku.",
    );
  }

  const alreadyPurchased = await hasPurchasedBook(book.id, userId);
  if (alreadyPurchased) {
    throw new HttpError(
      409,
      "BOOK_ALREADY_PURCHASED",
      "Buku ini sudah Anda beli.",
    );
  }

  const rateBps = env.membershipTaxRateBps ?? 0;
  const tax = membershipTaxBreakdown(book.digitalPriceIdr, rateBps);
  const grossPriceIdr = tax.subtotalIdr + tax.taxIdr;
  const paidAt = new Date();

  const purchase = await db.transaction(async (tx) => {
    await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, userId))
      .for("no key update");

    const [existing] = await tx
      .select({ id: bookPurchases.id })
      .from(bookPurchases)
      .where(
        and(
          eq(bookPurchases.bookId, book.id),
          eq(bookPurchases.userId, userId),
          eq(bookPurchases.status, "paid"),
          isNull(bookPurchases.accessRevokedAt),
        ),
      );

    if (existing) {
      throw new HttpError(
        409,
        "BOOK_ALREADY_PURCHASED",
        "Buku ini sudah Anda beli.",
      );
    }

    const config = await getActiveEconomicConfig(tx);
    let claimedCampaign: ClaimedAffiliateCampaign | null = null;
    if (input?.affiliateCode) {
      claimedCampaign = await claimAffiliateCampaignAtomic(tx, {
        code: input.affiliateCode,
        scope: "book",
        bookId: book.id,
        now: paidAt,
      });
      if (!claimedCampaign) {
        throw new HttpError(
          400,
          "AFFILIATE_CODE_INVALID",
          "Kode kampanye afiliasi tidak valid, sudah habis kuota, atau tidak berlaku untuk buku ini.",
        );
      }
    }

    const split = computeSinglePurchaseSplit({
      netSubtotalIdr: tax.subtotalIdr,
      platformFeeBps: config.singlePurchasePlatformFeeBps,
      book,
      campaign: claimedCampaign,
    });

    const [inserted] = await tx
      .insert(bookPurchases)
      .values({
        userId,
        bookId: book.id,
        priceIdr: grossPriceIdr,
        subtotalIdr: tax.subtotalIdr,
        taxIdr: tax.taxIdr,
        taxRateBps: tax.rateBps,
        currency: "IDR",
        platformFeeBpsSnapshot: config.singlePurchasePlatformFeeBps,
        publisherShareIdr: split.publisherShareIdr,
        authorShareIdr: split.authorShareIdr,
        affiliateCampaignId: claimedCampaign?.id ?? null,
        affiliateCalendarId: claimedCampaign?.targetCommunityId ?? null,
        affiliateCommissionIdr: split.affiliateCommissionIdr,
        anzabookNetIdr: split.anzabookNetIdr,
        status: "paid",
        paidAt,
        paymentMethod: input?.paymentMethod || "manual_or_midtrans",
      })
      .returning();

    await recordBookPurchaseLedgerEntries(tx, {
      orderId: inserted.id,
      paidAt,
      escrowClearanceDays: config.escrowClearanceDaysBook,
      book,
      anzabookNetIdr: split.anzabookNetIdr,
      publisherShareIdr: split.publisherShareIdr,
      authorShareIdr: split.authorShareIdr,
      affiliateCalendarId: claimedCampaign?.targetCommunityId ?? null,
      affiliateCommissionIdr: split.affiliateCommissionIdr,
    });

    if (book.publisherId && split.publisherShareIdr > 0) {
      await incrementAnalyticsRollup(tx, {
        entityType: "publisher",
        entityId: book.publisherId,
        revenueNetIdr: split.publisherShareIdr,
      });
    }
    if (book.authorUserId && split.authorShareIdr > 0) {
      await incrementAnalyticsRollup(tx, {
        entityType: "author",
        entityId: book.authorUserId,
        revenueNetIdr: split.authorShareIdr,
      });
    }
    if (
      claimedCampaign?.targetCommunityId &&
      split.affiliateCommissionIdr > 0
    ) {
      await incrementAnalyticsRollup(tx, {
        entityType: "community",
        entityId: claimedCampaign.targetCommunityId,
        revenueNetIdr: split.affiliateCommissionIdr,
      });
    }

    return inserted;
  });

  return toBookPurchaseDto(purchase, book);
}

function splitParagraphs(text: string): string[] {
  return text
    .split(/\n\n+/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

function parseTipTapDoc(
  raw: string | null | undefined,
): (TiptapTextNode & { content: TiptapTextNode[] }) | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{") || !trimmed.includes('"type"')) return null;
  try {
    const parsed = JSON.parse(trimmed) as TiptapTextNode;
    if (parsed && parsed.type === "doc" && Array.isArray(parsed.content)) {
      return parsed as TiptapTextNode & { content: TiptapTextNode[] };
    }
  } catch {
    return null;
  }
  return null;
}

function truncateSingleParagraph(paragraph: string): string {
  const cutoff = Math.min(750, Math.ceil(paragraph.length / 2));
  const excerpt = paragraph.slice(0, cutoff);
  const lastWordBreak = excerpt.lastIndexOf(" ");
  return (lastWordBreak > 0 ? excerpt.slice(0, lastWordBreak) : excerpt) + "…";
}

function collectTipTapNodesUpToParagraphs(
  nodes: readonly TiptapTextNode[],
  limit: number,
): TiptapTextNode[] {
  const out: TiptapTextNode[] = [];
  let collected = 0;

  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    if (node.type === "nakamaPaywall") continue;
    const nodeParagraphs = extractTiptapParagraphs(node);
    if (nodeParagraphs.length === 0) {
      out.push(node);
      continue;
    }
    if (collected >= limit) break;

    if (collected + nodeParagraphs.length <= limit) {
      out.push(node);
      collected += nodeParagraphs.length;
      continue;
    }

    if (Array.isArray(node.content)) {
      const remaining = limit - collected;
      const slicedChildren = collectTipTapNodesUpToParagraphs(
        node.content,
        remaining,
      );
      if (slicedChildren.length > 0) {
        out.push({ ...node, content: slicedChildren });
        collected += extractTiptapParagraphs({
          ...node,
          content: slicedChildren,
        }).length;
      }
    }
    break;
  }

  return out;
}

export function getPreviewParagraphCount(text: string): number {
  const parsedDoc = parseTipTapDoc(text);
  if (parsedDoc) {
    const paywallIdx = parsedDoc.content.findIndex(
      (node) => node?.type === "nakamaPaywall",
    );
    if (paywallIdx !== -1) {
      const beforeCount = extractTiptapParagraphs({
        type: "doc",
        content: parsedDoc.content.slice(0, paywallIdx),
      }).length;
      if (beforeCount > 0) return beforeCount;
    }
  }

  const totalParagraphs = extractPlainParagraphs(text).length;
  return Math.min(3, Math.max(1, totalParagraphs - 1));
}

export function previewText(text: string | null, count: number): string | null {
  if (text === null) return null;

  const parsedDoc = parseTipTapDoc(text);
  if (parsedDoc) {
    const paywallIdx = parsedDoc.content.findIndex(
      (node) => node?.type === "nakamaPaywall",
    );
    if (paywallIdx !== -1) {
      const beforePaywall = parsedDoc.content.slice(0, paywallIdx);
      const beforeParagraphs = extractTiptapParagraphs({
        type: "doc",
        content: beforePaywall,
      });
      if (beforeParagraphs.length > 0) {
        const sliced = collectTipTapNodesUpToParagraphs(
          beforePaywall,
          Math.max(1, count),
        );
        return JSON.stringify({ type: "doc", content: sliced });
      }
    }

    const allParagraphs = extractTiptapParagraphs(parsedDoc);
    if (allParagraphs.length === 0) {
      return JSON.stringify({ type: "doc", content: [] });
    }
    if (allParagraphs.length === 1) {
      return JSON.stringify({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: truncateSingleParagraph(allParagraphs[0]),
              },
            ],
          },
        ],
      });
    }

    const limit = Math.max(
      1,
      Math.min(count, Math.max(1, allParagraphs.length - 1)),
    );
    const sliced = collectTipTapNodesUpToParagraphs(parsedDoc.content, limit);
    return JSON.stringify({ type: "doc", content: sliced });
  }

  const paragraphs = splitParagraphs(text);
  if (paragraphs.length === 1) {
    return truncateSingleParagraph(paragraphs[0]);
  }
  return paragraphs
    .slice(0, Math.min(count, paragraphs.length - 1))
    .join("\n\n");
}

export async function getReadableParagraphCount(
  slug: string,
  chapterId: string,
  userId: string,
) {
  const [chapter] = await db
    .select({
      id: books.id,
      digitalPolicy: books.digitalPolicy,
      chapterNumber: bookChapters.chapterNumber,
      contentId: bookChapters.contentId,
    })
    .from(bookChapters)
    .innerJoin(books, eq(bookChapters.bookId, books.id))
    .where(
      and(
        eq(books.slug, slug),
        eq(books.isArchived, false),
        eq(bookChapters.id, chapterId),
      ),
    )
    .limit(1);

  if (!chapter)
    throw new HttpError(404, "CHAPTER_NOT_FOUND", "Bab tidak ditemukan.");
  const { hasFullAccess, hasEventSampleAccess } = await getBookReadAccess(
    chapter,
    userId,
  );
  if (hasFullAccess) return extractPlainParagraphs(chapter.contentId).length;
  if (
    hasEventSampleAccess &&
    (chapter.chapterNumber === 1 || chapter.chapterNumber === 2)
  ) {
    return extractPlainParagraphs(chapter.contentId).length;
  }
  if (chapter.chapterNumber === 1)
    return getPreviewParagraphCount(chapter.contentId);
  throw new HttpError(
    403,
    "FORBIDDEN_DIGITAL_ACCESS",
    "Bab ini memerlukan akses naskah lengkap.",
  );
}

export type BookSummaryPublisher = {
  name: string | null;
  slug: string | null;
  logoUrl: string | null;
};

export function toBookSummary(
  row: typeof books.$inferSelect,
  publisher?: BookSummaryPublisher | null,
  authorAvatarFallback?: string | null,
  authorUsername?: string | null,
): BookSummaryDto {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    author: row.author,
    authorAvatar: row.authorAvatar ?? authorAvatarFallback ?? null,
    editor: row.editor,
    editorAvatar: row.editorAvatar,
    coverUrl: row.coverUrl,
    coverColor: row.coverColor,
    synopsis: row.synopsis,
    bulletinExcerpt: row.bulletinExcerpt,
    publishedYear: row.publishedYear,
    pageCount: row.pageCount,
    totalChapters: row.totalChapters,
    readingMinutes: row.readingMinutes,
    audioDurationMinutes: row.audioDurationMinutes,
    digitalPolicy: row.digitalPolicy as BookDistributionModel,
    accessTier: (row.accessTier as AccessTier) || "free",
    hasPhysical: row.hasPhysical,
    isWeeklyBulletin: row.isWeeklyBulletin,
    rakyatPriceIdr: row.rakyatPriceIdr,
    standardPriceIdr: row.standardPriceIdr,
    ratingAvg: row.ratingAvg,
    ratingCount: row.ratingCount,
    readCount: row.readCount,
    shareCount: row.shareCount,
    availableLanguages: (row.availableLanguages as string[]) || ["id"],
    categories: (row.categories as string[]) || [],
    collectionName: row.collectionName,
    genres: (row.genres as string[]) || [],
    publisherId: row.publisherId,
    publisherSlug: publisher?.slug ?? null,
    publisherName: publisher?.name ?? null,
    publisherLogoUrl: publisher?.logoUrl ?? null,
    authorUserId: row.authorUserId,
    authorUsername: authorUsername ?? null,
    digitalPriceIdr: row.digitalPriceIdr,
    authorRoyaltyShareBps: row.authorRoyaltyShareBps,
    isArchived: row.isArchived,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listBooks(query: ListBooksQuery) {
  const conditions: (SQL<unknown> | undefined)[] = [
    eq(books.isArchived, false),
  ];
  if (query.search) {
    const keyword = `%${query.search}%`;
    conditions.push(
      or(ilike(books.title, keyword), ilike(books.author, keyword)),
    );
  }
  if (query.category) {
    conditions.push(
      sql`${books.categories} @> ${JSON.stringify([query.category])}::jsonb`,
    );
  }
  if (query.topic) {
    const topicPattern = `%${escapeLikePattern(query.topic)}%`;
    conditions.push(
      sql`(
        (jsonb_typeof(${books.categories}) = 'array' AND exists (
          select 1 from jsonb_array_elements_text(${books.categories}) as cat where cat ilike ${topicPattern}
        )) OR (jsonb_typeof(${books.genres}) = 'array' AND exists (
          select 1 from jsonb_array_elements_text(${books.genres}) as g where g ilike ${topicPattern}
        )) OR ${books.title} ilike ${topicPattern}
      )`,
    );
  }
  if (query.language) {
    conditions.push(
      sql`${books.availableLanguages} @> ${JSON.stringify([query.language])}::jsonb`,
    );
  }
  if (query.accessTier && query.accessTier !== "all") {
    conditions.push(eq(books.accessTier, query.accessTier));
  }
  if (query.digitalPolicy && query.digitalPolicy !== "all") {
    conditions.push(eq(books.digitalPolicy, query.digitalPolicy));
  }
  if (query.collection) {
    conditions.push(eq(books.collectionName, query.collection));
  }
  if (query.publisher) {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        query.publisher,
      );
    const [pub] = await db
      .select({ id: publishers.id })
      .from(publishers)
      .where(
        isUuid
          ? or(
              eq(publishers.id, query.publisher),
              eq(publishers.slug, query.publisher),
            )
          : eq(publishers.slug, query.publisher),
      )
      .limit(1);
    if (pub) {
      conditions.push(eq(books.publisherId, pub.id));
    } else {
      conditions.push(sql`1 = 0`);
    }
  }

  const hasFilters = Boolean(
    query.search ||
    query.category ||
    query.topic ||
    query.language ||
    (query.accessTier && query.accessTier !== "all") ||
    (query.digitalPolicy && query.digitalPolicy !== "all") ||
    query.collection ||
    query.publisher ||
    query.offset > 0,
  );

  const [rows, bulletinQueryRow] = await Promise.all([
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
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(books.isWeeklyBulletin), desc(books.createdAt), books.id)
      .limit(query.limit + 1)
      .offset(query.offset),
    hasFilters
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
          .where(
            and(eq(books.isWeeklyBulletin, true), eq(books.isArchived, false)),
          )
          .orderBy(desc(books.createdAt), desc(books.id))
          .limit(1)
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
  ]);

  const data = rows
    .slice(0, query.limit)
    .map(({ book, publisher, authorUserImage, authorUsername }) =>
      toBookSummary(book, publisher, authorUserImage, authorUsername),
    );

  const bulletinFromData = !hasFilters
    ? (data.find((b) => b.isWeeklyBulletin) ?? null)
    : null;

  return {
    data,
    bulletin:
      bulletinFromData ??
      (bulletinQueryRow
        ? toBookSummary(
            bulletinQueryRow.book,
            bulletinQueryRow.publisher,
            bulletinQueryRow.authorUserImage,
            bulletinQueryRow.authorUsername,
          )
        : null),
    meta: {
      limit: query.limit,
      offset: query.offset,
      hasMore: rows.length > query.limit,
    },
  };
}

export async function getBookBySlug(
  slug: string,
  userId?: string,
): Promise<BookDetailDto | null> {
  const [bookRow] = await db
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
    .where(eq(books.slug, slug))
    .limit(1);

  if (!bookRow) return null;
  const { book, publisher, authorUserImage, authorUsername } = bookRow;

  const [hasClaimedDigital, hasPurchasedDigital] = userId
    ? await Promise.all([
        hasClaimedBook(book.id, userId),
        hasPurchasedBook(book.id, userId),
      ])
    : [false, false];

  if (book.isArchived) {
    let isTeam = Boolean(userId && book.authorUserId === userId);
    if (!isTeam && userId && book.publisherId) {
      const [member] = await db
        .select({ id: publisherMembers.id })
        .from(publisherMembers)
        .where(
          and(
            eq(publisherMembers.publisherId, book.publisherId),
            eq(publisherMembers.userId, userId),
          ),
        )
        .limit(1);
      isTeam = Boolean(member);
    }
    if (!hasPurchasedDigital && !hasClaimedDigital && !isTeam) {
      return null;
    }
  }

  const [editions, stocks, chapters, [shelfCountRow], eventRows] =
    await Promise.all([
      db
        .select()
        .from(bookPrintEditions)
        .where(eq(bookPrintEditions.bookId, book.id)),
      db
        .select({
          id: storeInventories.id,
          branchName: storeBranches.branchName,
          partnerType: storeBranches.chainName,
          city: storeBranches.city,
          address: storeBranches.address,
          latitude: storeBranches.latitude,
          longitude: storeBranches.longitude,
          rakyatStock: storeInventories.rakyatStock,
          standardStock: storeInventories.standardStock,
          lastStockCheck: storeInventories.lastSyncedAt,
        })
        .from(storeInventories)
        .innerJoin(
          storeBranches,
          eq(storeInventories.branchId, storeBranches.id),
        )
        .where(eq(storeInventories.bookId, book.id)),
      listBookChapters(book.id),
      db
        .select({ count: sql<number>`count(*)` })
        .from(userShelves)
        .where(eq(userShelves.bookId, book.id)),
      db
        .select({
          event: communityEvents,
          calendar: communityCalendars,
        })
        .from(communityEvents)
        .innerJoin(
          communityCalendars,
          eq(communityEvents.calendarId, communityCalendars.id),
        )
        .where(
          and(
            eq(communityEvents.bookId, book.id),
            eq(communityEvents.status, "published"),
            eq(communityCalendars.verificationStatus, "verified"),
          ),
        )
        .orderBy(communityEvents.startsAt)
        .limit(5),
    ]);

  const eventIds = eventRows.map((row) => row.event.id);
  const goingCountMap = new Map<string, number>();
  if (eventIds.length > 0) {
    const goingCounts = await db
      .select({
        eventId: eventRsvps.eventId,
        count: sql<number>`count(*)`,
      })
      .from(eventRsvps)
      .where(
        and(
          inArray(eventRsvps.eventId, eventIds),
          eq(eventRsvps.status, "going"),
        ),
      )
      .groupBy(eventRsvps.eventId);
    for (const row of goingCounts) {
      goingCountMap.set(row.eventId, Number(row.count || 0));
    }
  }

  const upcomingEvents = eventRows.map(({ event: ev, calendar: cal }) => ({
    id: ev.id,
    slug: ev.slug,
    calendarId: ev.calendarId,
    calendarName: cal.name,
    calendarSlug: cal.slug,
    calendarAvatarUrl: cal.avatarUrl,
    bookId: ev.bookId,
    bookSummary: null,
    featuredWork: ev.featuredWork,
    title: ev.title,
    description: ev.description,
    coverUrl: ev.coverUrl,
    themePreset: ev.themePreset as CommunityEventSummaryDto["themePreset"],
    visibility: ev.visibility as CommunityEventSummaryDto["visibility"],
    eventType: ev.eventType as CommunityEventSummaryDto["eventType"],
    categoryTag: ev.categoryTag,
    coHosts: ev.coHosts,
    format: ev.format as CommunityEventSummaryDto["format"],
    district: ev.district,
    city: ev.city,
    venueName: ev.hideAddressUntilApproved ? null : ev.venueName,
    venueAddress: ev.hideAddressUntilApproved ? null : ev.venueAddress,
    hideAddressUntilApproved: ev.hideAddressUntilApproved,
    isAddressHidden: ev.hideAddressUntilApproved,
    latitude: ev.hideAddressUntilApproved ? null : ev.latitude,
    longitude: ev.hideAddressUntilApproved ? null : ev.longitude,
    startsAt: ev.startsAt.toISOString(),
    endsAt: ev.endsAt.toISOString(),
    timezone: ev.timezone,
    capacity: ev.capacity,
    requiresApproval: ev.requiresApproval,
    allowWaitlist: ev.allowWaitlist,
    status: ev.status as CommunityEventSummaryDto["status"],
    attendeeCount: goingCountMap.get(ev.id) ?? 0,
    attendeesPreview: [],
    userRsvpStatus: null,
  }));

  return {
    ...toBookSummary(book, publisher, authorUserImage, authorUsername),
    chapters,
    editions: editions.map((e) => ({
      id: e.id,
      bookId: e.bookId,
      tier: e.tier as EditionTier,
      tierName: e.tierName,
      paperType: e.paperType,
      coverType: e.coverType,
      bindingType: e.bindingType,
      priceIdr: e.priceIdr,
      traditionalStorePriceIdr: e.traditionalPriceIdr,
      savingsPercent: e.savingsPercent,
      weightGrams: e.weightGrams,
      inStock: e.inStock,
    })),
    storeStocks: stocks.map((s) => ({
      id: s.id,
      branchName: s.branchName,
      partnerType: s.partnerType as PartnerType,
      city: s.city,
      address: s.address,
      latitude: s.latitude,
      longitude: s.longitude,
      rakyatStock: s.rakyatStock,
      standardStock: s.standardStock,
      lastStockCheck: s.lastStockCheck.toISOString(),
    })),
    hasClaimedDigital,
    hasPurchasedDigital,
    checkoutAvailable: Boolean(env.MIDTRANS_SERVER_KEY),
    isArchived: book.isArchived,
    totalShelved: Number(shelfCountRow?.count || 0),
    upcomingEvents,
  };
}

export async function getBookStock(
  slug: string,
  query: StockQuery,
): Promise<StoreStockItemDto[]> {
  const [book] = await db
    .select({ id: books.id })
    .from(books)
    .where(and(eq(books.slug, slug), eq(books.isArchived, false)))
    .limit(1);

  if (!book)
    throw new HttpError(404, "BOOK_NOT_FOUND", "Buku tidak ditemukan.");

  const conditions = [eq(storeInventories.bookId, book.id)];
  if (query.city) {
    conditions.push(
      ilike(storeBranches.city, `%${escapeLikePattern(query.city)}%`),
    );
  }
  if (query.partner && query.partner !== "all") {
    conditions.push(eq(storeBranches.chainName, query.partner));
  }

  const rows = await db
    .select({
      id: storeInventories.id,
      branchName: storeBranches.branchName,
      partnerType: storeBranches.chainName,
      city: storeBranches.city,
      address: storeBranches.address,
      latitude: storeBranches.latitude,
      longitude: storeBranches.longitude,
      rakyatStock: storeInventories.rakyatStock,
      standardStock: storeInventories.standardStock,
      lastStockCheck: storeInventories.lastSyncedAt,
    })
    .from(storeInventories)
    .innerJoin(storeBranches, eq(storeInventories.branchId, storeBranches.id))
    .where(and(...conditions));

  return rows.map((s) => ({
    id: s.id,
    branchName: s.branchName,
    partnerType: s.partnerType as PartnerType,
    city: s.city,
    address: s.address,
    latitude: s.latitude,
    longitude: s.longitude,
    rakyatStock: s.rakyatStock,
    standardStock: s.standardStock,
    lastStockCheck: s.lastStockCheck.toISOString(),
  }));
}

export async function claimPrintCode(
  slug: string,
  userId: string,
  code: string,
) {
  const [book] = await db
    .select({ id: books.id })
    .from(books)
    .where(and(eq(books.slug, slug), eq(books.isArchived, false)))
    .limit(1);

  if (!book)
    throw new HttpError(404, "BOOK_NOT_FOUND", "Buku tidak ditemukan.");

  const [claimRow] = await db
    .select()
    .from(bookClaimCodes)
    .where(
      and(
        eq(bookClaimCodes.bookId, book.id),
        eq(bookClaimCodes.code, code),
        env.isProduction ? eq(bookClaimCodes.isDemo, false) : undefined,
      ),
    )
    .limit(1);

  if (!claimRow) {
    throw new HttpError(
      404,
      "INVALID_CLAIM_CODE",
      "Kode klaim tidak ditemukan pada buku ini.",
    );
  }

  if (claimRow.claimedByUserId) {
    throw new HttpError(
      409,
      "CLAIM_CODE_ALREADY_USED",
      "Kode klaim fisik ini sudah digunakan.",
    );
  }

  const [claimed] = await db
    .update(bookClaimCodes)
    .set({ claimedByUserId: userId, claimedAt: new Date() })
    .where(
      and(
        eq(bookClaimCodes.id, claimRow.id),
        isNull(bookClaimCodes.claimedByUserId),
      ),
    )
    .returning({ id: bookClaimCodes.id });

  if (!claimed) {
    throw new HttpError(
      409,
      "CLAIM_CODE_ALREADY_USED",
      "Kode klaim fisik ini sudah digunakan.",
    );
  }

  return {
    success: true,
    message: "Buku fisik berhasil diklaim. Akses digital terbuka penuh.",
  };
}

const BOOK_READ_COOLDOWN_MS = 3_000;
const BOOK_READ_COOLDOWN_MAX_KEYS = 5000;
const bookReadCooldownCache = new Map<string, number>();

export function _resetBookReadCooldowns(): void {
  bookReadCooldownCache.clear();
}

async function recordBookReadOpen(
  bookId: string,
  userId: string | null,
  ipAddress?: string | null,
): Promise<boolean> {
  const now = Date.now();
  const actorKey = userId
    ? `u:${userId}:${bookId}`
    : `g:${ipAddress || "anon"}:${bookId}`;
  const lastRecordedAt = bookReadCooldownCache.get(actorKey);
  let shouldIncrementReadCount =
    lastRecordedAt === undefined ||
    now - lastRecordedAt >= BOOK_READ_COOLDOWN_MS;

  if (userId) {
    const [existingReader] = await db
      .select({
        id: bookReaders.id,
        lastOpenedAt: bookReaders.lastOpenedAt,
      })
      .from(bookReaders)
      .where(
        and(eq(bookReaders.bookId, bookId), eq(bookReaders.userId, userId)),
      )
      .limit(1);

    if (
      existingReader &&
      now - existingReader.lastOpenedAt.getTime() < BOOK_READ_COOLDOWN_MS
    ) {
      shouldIncrementReadCount = false;
    }

    if (!shouldIncrementReadCount) {
      return false;
    }

    await db
      .insert(bookReaders)
      .values({
        bookId,
        userId,
        openCount: 1,
        firstOpenedAt: new Date(now),
        lastOpenedAt: new Date(now),
      })
      .onConflictDoUpdate({
        target: [bookReaders.bookId, bookReaders.userId],
        set: {
          openCount: sql`${bookReaders.openCount} + 1`,
          lastOpenedAt: new Date(now),
        },
      });
  } else if (!shouldIncrementReadCount) {
    return false;
  }

  if (
    !bookReadCooldownCache.has(actorKey) &&
    bookReadCooldownCache.size >= BOOK_READ_COOLDOWN_MAX_KEYS
  ) {
    const oldestKey = bookReadCooldownCache.keys().next().value;
    if (oldestKey !== undefined) {
      bookReadCooldownCache.delete(oldestKey);
    }
  }
  bookReadCooldownCache.delete(actorKey);
  bookReadCooldownCache.set(actorKey, now);

  await db
    .update(books)
    .set({
      readCount: sql`${books.readCount} + 1`,
    })
    .where(eq(books.id, bookId));

  return true;
}

export async function incrementBookShareCount(
  slug: string,
): Promise<{ shareCount: number }> {
  const [updated] = await db
    .update(books)
    .set({
      shareCount: sql`${books.shareCount} + 1`,
    })
    .where(and(eq(books.slug, slug), eq(books.isArchived, false)))
    .returning({ shareCount: books.shareCount });

  if (!updated) {
    throw new HttpError(404, "BOOK_NOT_FOUND", "Buku tidak ditemukan.");
  }

  return { shareCount: updated.shareCount };
}

export async function getBookReaderPayload(
  slug: string,
  userId: string | null,
  query: ReadBookQuery,
  authSessionId?: string | null,
  requestContext?: {
    userRole?: string | null;
    userAgent?: string | null;
    ipAddress?: string | null;
    skipReadCount?: boolean;
  },
): Promise<BookReaderPayloadDto & { watermark: string }> {
  const [book] = await db
    .select()
    .from(books)
    .where(eq(books.slug, slug))
    .limit(1);

  if (!book)
    throw new HttpError(404, "BOOK_NOT_FOUND", "Buku tidak ditemukan.");

  if (userId) {
    await assertReaderNotSuspended(userId, requestContext?.userRole);
  }

  // Guests are always limited to the Chapter 1 excerpt, even on free_open books,
  // so readers sign in to unlock full reading and track progress.
  const access = userId
    ? await getBookReadAccess(book, userId)
    : {
        hasFullAccess: false,
        accessExpiresAt: null,
        hasEventSampleAccess: false,
      };

  if (book.isArchived) {
    const [hasClaimedDigital, hasPurchasedDigital] = userId
      ? await Promise.all([
          hasClaimedBook(book.id, userId),
          hasPurchasedBook(book.id, userId),
        ])
      : [false, false];
    let isTeam =
      Boolean(userId && book.authorUserId === userId) ||
      hasStaffAccess(requestContext?.userRole);
    if (!isTeam && userId && book.publisherId) {
      const [member] = await db
        .select({ id: publisherMembers.id })
        .from(publisherMembers)
        .where(
          and(
            eq(publisherMembers.publisherId, book.publisherId),
            eq(publisherMembers.userId, userId),
          ),
        )
        .limit(1);
      isTeam = Boolean(member);
    }
    if (!hasPurchasedDigital && !hasClaimedDigital && !isTeam) {
      throw new HttpError(404, "BOOK_NOT_FOUND", "Buku tidak ditemukan.");
    }
  }
  const requestedChapterNum = query.chapter;
  const isSampleAllowed =
    requestedChapterNum === 1 ||
    (access.hasEventSampleAccess && requestedChapterNum === 2);

  if (!access.hasFullAccess && !isSampleAllowed) {
    if (!userId && book.digitalPolicy === "free_open") {
      throw new HttpError(
        403,
        "GUEST_SIGNIN_REQUIRED",
        "Masuk atau daftar akun gratis untuk membaca bab berikutnya dan menyimpan progres baca Anda.",
      );
    }
    throw new HttpError(
      403,
      "FORBIDDEN_DIGITAL_ACCESS",
      "Akses bab penuh ini memerlukan klaim kode buku fisik atau keanggotaan aktif.",
    );
  }

  const continuous =
    query.continuous === "true" &&
    access.hasFullAccess &&
    query.mode === "full";
  const windowSize = continuous
    ? Math.min(2, Math.max(1, query.windowSize ?? 2))
    : 1;
  const maxChapterNum = requestedChapterNum + windowSize - 1;
  const rows = await db
    .select()
    .from(bookChapters)
    .where(
      and(
        eq(bookChapters.bookId, book.id),
        continuous
          ? and(
              gte(bookChapters.chapterNumber, requestedChapterNum),
              lte(bookChapters.chapterNumber, maxChapterNum),
            )
          : eq(bookChapters.chapterNumber, requestedChapterNum),
      ),
    )
    .orderBy(bookChapters.chapterNumber);

  const chapters = rows.map((row) => {
    const isUnlockedSample =
      access.hasEventSampleAccess &&
      (row.chapterNumber === 1 || row.chapterNumber === 2);
    const isFullChapter = access.hasFullAccess || isUnlockedSample;

    const previewCount = isFullChapter
      ? 0
      : getPreviewParagraphCount(row.contentId);
    const fullWordCount = countContentWords(row.contentId || row.contentEn);
    const contentId = isFullChapter
      ? row.contentId
      : (previewText(row.contentId, previewCount) ?? "");
    const contentEn = isFullChapter
      ? row.contentEn
      : previewText(row.contentEn, previewCount);
    const blueprintPreviewCount = isFullChapter
      ? 0
      : getPreviewParagraphCount(row.blueprintContent);
    const blueprintContent =
      query.mode === "blueprint"
        ? isFullChapter
          ? row.blueprintContent
          : (previewText(row.blueprintContent, blueprintPreviewCount) ?? "")
        : "";
    const canPlayAudio = isFullChapter && query.mode !== "blueprint";
    return {
      id: row.id,
      chapterNumber: row.chapterNumber,
      title: row.titleId,
      contentId: query.mode === "full" ? contentId : "",
      contentEn: query.mode === "full" ? contentEn : null,
      blueprintContent,
      audioUrl: canPlayAudio ? row.audioUrl : null,
      audioDurationSeconds: canPlayAudio ? row.audioDurationSec : null,
      fullWordCount,
      isPreviewTruncated: !isFullChapter,
    };
  });
  const currentChapter = chapters.find(
    (chapter) => chapter.chapterNumber === requestedChapterNum,
  );
  if (!currentChapter) {
    throw new HttpError(404, "CHAPTER_NOT_FOUND", "Bab tidak ditemukan.");
  }

  const [allChapters, watermarkCode] = await Promise.all([
    listBookChapters(book.id, userId ?? undefined),
    userId
      ? issueOrGetDrmWatermarkSession({
          userId,
          bookId: book.id,
          authSessionId,
        })
      : Promise.resolve(
          createGuestDrmWatermark(book.id, requestContext?.ipAddress),
        ),
  ]);

  if (userId) {
    await enforceChapterWindowRateLimit({
      userId,
      userRole: requestContext?.userRole ?? null,
      bookId: book.id,
      bookSlug: book.slug,
      requestedChapterNum,
      deliveredChapters: rows.map((row) => row.chapterNumber),
      watermarkCode,
      userAgent: requestContext?.userAgent ?? null,
      ipAddress: requestContext?.ipAddress ?? null,
    });
  }

  const didIncrementRead = !requestContext?.skipReadCount
    ? await recordBookReadOpen(book.id, userId, requestContext?.ipAddress)
    : false;

  return {
    book: toBookSummary(
      didIncrementRead ? { ...book, readCount: book.readCount + 1 } : book,
    ),
    mode: query.mode,
    currentChapter,
    chapters,
    allChapters,
    ...access,
    watermark: watermarkCode,
  };
}

export async function listAuthors() {
  const rows = await db
    .select({
      name: books.author,
      avatarUrl: sql<string | null>`max(${books.authorAvatar})`,
      bookCount: sql<number>`count(*)`,
    })
    .from(books)
    .where(eq(books.isArchived, false))
    .groupBy(books.author);

  return rows.map((row) => ({
    name: row.name,
    avatarUrl: row.avatarUrl,
    bookCount: Number(row.bookCount || 0),
  }));
}

export async function listCollections() {
  const rows = await db
    .select({
      name: books.collectionName,
      bookCount: sql<number>`count(*)`,
      coverUrl: sql<string | null>`min(${books.coverUrl})`,
    })
    .from(books)
    .where(
      and(
        eq(books.isArchived, false),
        sql`${books.collectionName} is not null`,
      ),
    )
    .groupBy(books.collectionName);

  return rows
    .filter(
      (
        row,
      ): row is { name: string; bookCount: number; coverUrl: string | null } =>
        Boolean(row.name),
    )
    .map((row) => ({
      name: row.name,
      slug: row.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      bookCount: Number(row.bookCount || 0),
      coverUrl: row.coverUrl ?? undefined,
    }));
}

export async function listCategories() {
  const result = await db.execute<{
    name: string;
    book_count: string | number;
  }>(
    sql`select cat as name, count(*) as book_count from ${books}, jsonb_array_elements_text(${books.categories}) as cat where ${books.isArchived} = false group by cat`,
  );
  return result.rows.map((row) => ({
    name: row.name,
    bookCount: Number(row.book_count || 0),
  }));
}

export async function listCategoryShelves(filters?: {
  language?: "id" | "en";
  accessTier?: "all" | "free" | "premium";
  limit?: number;
}): Promise<CategoryShelfDto[]> {
  const maxShelves = Math.min(Math.max(filters?.limit ?? 18, 1), 40);
  const filterClauses = [
    sql`${books.isArchived} = false`,
    sql`jsonb_typeof(${books.categories}) = 'array'`,
  ];

  if (filters?.language) {
    filterClauses.push(
      sql`${books.availableLanguages} @> ${JSON.stringify([filters.language])}::jsonb`,
    );
  }
  if (filters?.accessTier === "free" || filters?.accessTier === "premium") {
    filterClauses.push(sql`${books.accessTier} = ${filters.accessTier}`);
  }

  const whereFiltered = sql.join(filterClauses, sql` AND `);

  type ShelfRankRow = {
    cat_name: string;
    book_count: string | number;
    book_id: string;
    rn: string | number;
  };

  const rankedResult = await db.execute<ShelfRankRow>(sql`
    WITH filtered_books AS (
      SELECT ${books.id} AS id,
             ${books.categories} AS categories,
             ${books.readCount} AS read_count,
             ${books.ratingAvg} AS rating_avg,
             ${books.createdAt} AS created_at
      FROM ${books}
      WHERE ${whereFiltered}
    ),
    expanded AS (
      SELECT DISTINCT
             NULLIF(btrim(cat), '') AS cat_name,
             fb.id AS book_id,
             fb.read_count,
             fb.rating_avg,
             fb.created_at
      FROM filtered_books fb
      CROSS JOIN LATERAL jsonb_array_elements_text(fb.categories) AS cat
      WHERE NULLIF(btrim(cat), '') IS NOT NULL
    ),
    ranked AS (
      SELECT cat_name,
             book_id,
             COUNT(*) OVER (PARTITION BY cat_name)::int AS book_count,
             ROW_NUMBER() OVER (
               PARTITION BY cat_name
               ORDER BY read_count DESC, rating_avg DESC, created_at DESC, book_id ASC
             ) AS rn
      FROM expanded
    ),
    top_cats AS (
      SELECT cat_name, MAX(book_count)::int AS book_count
      FROM ranked
      GROUP BY cat_name
      ORDER BY MAX(book_count) DESC, cat_name ASC
      LIMIT ${maxShelves}
    )
    SELECT r.cat_name, tc.book_count, r.book_id, r.rn
    FROM ranked r
    INNER JOIN top_cats tc ON tc.cat_name = r.cat_name
    WHERE r.rn <= 3
    ORDER BY tc.book_count DESC, r.cat_name ASC, r.rn ASC
  `);

  if (rankedResult.rows.length === 0) {
    return [];
  }

  const uniqueBookIds = [
    ...new Set(rankedResult.rows.map((row) => row.book_id)),
  ];
  const bookRows = await db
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
    .where(inArray(books.id, uniqueBookIds));

  const bookMap = new Map<string, BookSummaryDto>();
  for (const row of bookRows) {
    bookMap.set(
      row.book.id,
      toBookSummary(
        row.book,
        row.publisher,
        row.authorUserImage,
        row.authorUsername,
      ),
    );
  }

  const shelvesMap = new Map<string, CategoryShelfDto>();
  for (const row of rankedResult.rows) {
    const book = bookMap.get(row.book_id);
    if (!book) continue;
    let shelf = shelvesMap.get(row.cat_name);
    if (!shelf) {
      const slug = row.cat_name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      shelf = {
        name: row.cat_name,
        slug: slug || row.cat_name.toLowerCase(),
        bookCount: Number(row.book_count || 0),
        previewBooks: [],
      };
      shelvesMap.set(row.cat_name, shelf);
    }
    if (shelf.previewBooks.length < 3) {
      shelf.previewBooks.push(book);
    }
  }

  return [...shelvesMap.values()];
}
