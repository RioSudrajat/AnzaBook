import { and, desc, eq, gte, ilike, isNull, lt, or, sql } from "drizzle-orm";
import type {
  AdminBookPurchaseRowDto,
  AdminMembershipOrderRowDto,
  AdminPaginatedResponse,
  AdminPayoutBankAccountDto,
  AdminPayoutDisbursementDto,
  AdminRoyaltyAllocationRowDto,
  AdminRoyaltyPreviewDto,
  AdminTransactionsSummaryDto,
  AdminWalletAccountDto,
  AdminWalletLedgerEntryDto,
} from "@starter/shared/types";
import type {
  AdminLockRoyaltyPeriodInput,
  AdminPayoutsQuery,
  AdminProcessPayoutInput,
  AdminRefundTransactionInput,
  AdminTransactionsQuery,
  AdminVerifyBankAccountInput,
  AdminWalletAccountsQuery,
} from "@starter/shared/validators/admin";
import { db } from "../db";
import {
  bookPurchases,
  books,
  membershipOrders,
  payoutBankAccounts,
  payoutDisbursements,
  publishers,
  readingSessions,
  royaltySettlements,
  user,
  walletAccounts,
  walletLedgerEntries,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import { recordAdminAudit } from "./admin-audit.service";
import {
  getActiveEconomicConfig,
  type AdminActorContext,
} from "./admin-economics.service";
import {
  ensureWalletAccount,
  lockWalletAccountForUpdate,
  recordWalletEntry,
} from "./ledger.service";
import { recalculateMembershipEntitlement } from "./membership.service";
import { getActivePayoutGateway } from "./payout-gateway";

function getDefaultPeriodMonth(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function getMonthDateRange(periodMonth: string): { start: Date; end: Date } {
  const [yStr, mStr] = periodMonth.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, 1, 0, 0, 0));
  return { start, end };
}

// ---------------- Transactions & Orders (Tab 6) ---------------- //

export async function getAdminTransactionsSummary(): Promise<AdminTransactionsSummaryDto> {
  const [memAgg, bookAgg] = await Promise.all([
    db
      .select({
        gross: sql<number>`COALESCE(SUM(CASE WHEN ${membershipOrders.status} = 'paid' THEN ${membershipOrders.priceIdr} ELSE 0 END), 0)::int`,
        tax: sql<number>`COALESCE(SUM(CASE WHEN ${membershipOrders.status} = 'paid' THEN COALESCE(${membershipOrders.taxIdr}, 0) ELSE 0 END), 0)::int`,
        net: sql<number>`COALESCE(SUM(CASE WHEN ${membershipOrders.status} = 'paid' THEN COALESCE(${membershipOrders.subtotalIdr}, ${membershipOrders.priceIdr}) ELSE 0 END), 0)::int`,
        paidCount: sql<number>`COUNT(*) FILTER (WHERE ${membershipOrders.status} = 'paid')::int`,
        pendingCount: sql<number>`COUNT(*) FILTER (WHERE ${membershipOrders.status} = 'pending')::int`,
        refundedCount: sql<number>`COUNT(*) FILTER (WHERE ${membershipOrders.status} = 'refunded')::int`,
      })
      .from(membershipOrders),
    db
      .select({
        gross: sql<number>`COALESCE(SUM(CASE WHEN ${bookPurchases.status} = 'paid' THEN ${bookPurchases.priceIdr} ELSE 0 END), 0)::int`,
        tax: sql<number>`COALESCE(SUM(CASE WHEN ${bookPurchases.status} = 'paid' THEN COALESCE(${bookPurchases.taxIdr}, 0) ELSE 0 END), 0)::int`,
        net: sql<number>`COALESCE(SUM(CASE WHEN ${bookPurchases.status} = 'paid' THEN COALESCE(${bookPurchases.subtotalIdr}, ${bookPurchases.priceIdr}) ELSE 0 END), 0)::int`,
        paidCount: sql<number>`COUNT(*) FILTER (WHERE ${bookPurchases.status} = 'paid')::int`,
        pendingCount: sql<number>`COUNT(*) FILTER (WHERE ${bookPurchases.status} = 'pending')::int`,
        refundedCount: sql<number>`COUNT(*) FILTER (WHERE ${bookPurchases.status} = 'refunded')::int`,
      })
      .from(bookPurchases),
  ]);

  const m = memAgg[0];
  const b = bookAgg[0];

  return {
    grossIdr: (m?.gross ?? 0) + (b?.gross ?? 0),
    taxIdr: (m?.tax ?? 0) + (b?.tax ?? 0),
    netIdr: (m?.net ?? 0) + (b?.net ?? 0),
    paidCount: (m?.paidCount ?? 0) + (b?.paidCount ?? 0),
    pendingCount: (m?.pendingCount ?? 0) + (b?.pendingCount ?? 0),
    refundedCount: (m?.refundedCount ?? 0) + (b?.refundedCount ?? 0),
  };
}

export async function listAdminMembershipOrders(
  query: AdminTransactionsQuery,
): Promise<AdminPaginatedResponse<AdminMembershipOrderRowDto>> {
  const conditions = [];
  if (query.status && query.status !== "all") {
    conditions.push(eq(membershipOrders.status, query.status as never));
  }
  if (query.search?.trim()) {
    const pattern = `%${query.search.trim()}%`;
    conditions.push(
      or(
        ilike(user.name, pattern),
        ilike(user.email, pattern),
        ilike(membershipOrders.paidTransactionId, pattern),
        sql`${membershipOrders.id}::text ILIKE ${pattern}`,
      ),
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(membershipOrders)
      .innerJoin(user, eq(membershipOrders.buyerId, user.id))
      .where(whereClause),
    db
      .select({
        order: membershipOrders,
        buyerName: user.name,
        buyerEmail: user.email,
      })
      .from(membershipOrders)
      .innerJoin(user, eq(membershipOrders.buyerId, user.id))
      .where(whereClause)
      .orderBy(desc(membershipOrders.createdAt))
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(({ order, buyerName, buyerEmail }) => ({
      id: order.id,
      buyerId: order.buyerId ?? "",
      buyerName,
      buyerEmail,
      beneficiaryId: order.beneficiaryId ?? "",
      isGift: order.buyerId !== order.beneficiaryId,
      planId: order.planId,
      priceIdr: order.priceIdr,
      subtotalIdr: order.subtotalIdr ?? null,
      taxIdr: order.taxIdr ?? null,
      status: order.status,
      paidTransactionId: order.paidTransactionId ?? null,
      affiliateCalendarId: order.affiliateCalendarId ?? null,
      paidAt: order.paidAt ? order.paidAt.toISOString() : null,
      accessRevokedAt: order.accessRevokedAt
        ? order.accessRevokedAt.toISOString()
        : null,
      createdAt: order.createdAt.toISOString(),
    })),
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + rows.length < total,
    },
  };
}

export async function listAdminBookPurchases(
  query: AdminTransactionsQuery,
): Promise<AdminPaginatedResponse<AdminBookPurchaseRowDto>> {
  const conditions = [];
  if (query.status && query.status !== "all") {
    conditions.push(eq(bookPurchases.status, query.status as never));
  }
  if (query.search?.trim()) {
    const pattern = `%${query.search.trim()}%`;
    conditions.push(
      or(
        ilike(user.name, pattern),
        ilike(user.email, pattern),
        ilike(books.title, pattern),
        sql`${bookPurchases.id}::text ILIKE ${pattern}`,
      ),
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(bookPurchases)
      .leftJoin(user, eq(bookPurchases.userId, user.id))
      .innerJoin(books, eq(bookPurchases.bookId, books.id))
      .where(whereClause),
    db
      .select({
        purchase: bookPurchases,
        buyerName: user.name,
        buyerEmail: user.email,
        bookTitle: books.title,
        bookSlug: books.slug,
      })
      .from(bookPurchases)
      .leftJoin(user, eq(bookPurchases.userId, user.id))
      .innerJoin(books, eq(bookPurchases.bookId, books.id))
      .where(whereClause)
      .orderBy(desc(bookPurchases.createdAt), desc(bookPurchases.id))
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(
      ({ purchase, buyerName, buyerEmail, bookTitle, bookSlug }) => ({
        id: purchase.id,
        userId: purchase.userId,
        buyerName: buyerName ?? "Akun Dihapus",
        buyerEmail: buyerEmail ?? "-",
        bookId: purchase.bookId,
        bookTitle,
        bookSlug,
        priceIdr: purchase.priceIdr,
        platformFeeIdr: purchase.anzabookNetIdr,
        affiliateFeeIdr: purchase.affiliateCommissionIdr,
        netPublisherIdr: purchase.publisherShareIdr,
        status: purchase.status,
        paymentMethod: purchase.paymentMethod ?? null,
        paidAt: purchase.paidAt ? purchase.paidAt.toISOString() : null,
        createdAt: purchase.createdAt.toISOString(),
      }),
    ),
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + rows.length < total,
    },
  };
}

export async function refundAdminMembershipOrder(
  actor: AdminActorContext,
  orderId: string,
  input: AdminRefundTransactionInput,
) {
  return db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(membershipOrders)
      .where(eq(membershipOrders.id, orderId))
      .for("update")
      .limit(1);

    if (!order) {
      throw new HttpError(404, "ORDER_NOT_FOUND", "Order tidak ditemukan.");
    }
    if (order.status === "refunded") {
      throw new HttpError(
        409,
        "ORDER_ALREADY_REFUNDED",
        "Order ini sudah di-refund sebelumnya.",
      );
    }
    if (order.status !== "paid") {
      throw new HttpError(
        409,
        "ORDER_NOT_PAID",
        "Hanya order berstatus lunas (paid) yang dapat di-refund.",
      );
    }

    const now = new Date();
    await tx
      .update(membershipOrders)
      .set({
        status: "refunded",
        accessRevokedAt: now,
      })
      .where(eq(membershipOrders.id, orderId));

    const targetMembershipUserId = order.beneficiaryId ?? order.buyerId;
    if (targetMembershipUserId) {
      await tx
        .select({ id: user.id })
        .from(user)
        .where(eq(user.id, targetMembershipUserId))
        .for("no key update");
      await recalculateMembershipEntitlement(tx, targetMembershipUserId, {
        now,
        keepCanceledRow: true,
      });
    }

    // Reverse any unreleased pending_escrow ledger entries associated with this order.
    const pendingEntries = await tx
      .select()
      .from(walletLedgerEntries)
      .where(
        and(
          eq(walletLedgerEntries.referenceType, "membership_order"),
          eq(walletLedgerEntries.referenceId, orderId),
          eq(walletLedgerEntries.bucket, "pending_escrow"),
          isNull(walletLedgerEntries.releasedAt),
        ),
      );

    for (const entry of pendingEntries) {
      if (entry.amountIdr <= 0) continue;
      await lockWalletAccountForUpdate(tx, entry.walletAccountId);
      await tx
        .update(walletLedgerEntries)
        .set({ releasedAt: now })
        .where(eq(walletLedgerEntries.id, entry.id));

      await recordWalletEntry(tx, {
        walletAccountId: entry.walletAccountId,
        bucket: "pending_escrow",
        entryType: "refund_reversal",
        amountIdr: -entry.amountIdr,
        referenceType: "membership_order",
        referenceId: orderId,
        note: `Pembalikan escrow akibat refund: ${input.reason}`,
      });
    }

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "finance.order.refund",
        targetType: "membership_order",
        targetId: orderId,
        reason: input.reason,
        metadata: {
          previousStatus: order.status,
          priceIdr: order.priceIdr,
          reversedEntriesCount: pendingEntries.length,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return {
      orderId,
      status: "refunded",
      accessRevokedAt: now.toISOString(),
    };
  });
}

// ---------------- Monthly Nakama Pool Royalties (Tab 7.1) ---------------- //

export async function previewMonthlyRoyaltySettlement(
  periodMonthInput?: string,
): Promise<AdminRoyaltyPreviewDto> {
  const periodMonth = periodMonthInput || getDefaultPeriodMonth();

  const existingLocked = await db
    .select()
    .from(royaltySettlements)
    .where(eq(royaltySettlements.periodMonth, periodMonth))
    .orderBy(desc(royaltySettlements.nakamaShareIdr));

  if (existingLocked.length > 0) {
    const first = existingLocked[0]!;
    return {
      periodMonth,
      isLocked: true,
      netNakamaRevenueIdr: first.netNakamaRevenueIdr,
      nakamaPlatformFeeBps: first.nakamaPlatformFeeBpsSnapshot,
      creatorPoolIdr: first.creatorPoolIdr,
      validMinutesPlatform: first.validMinutesPlatform,
      allocations: existingLocked.map((row) => ({
        recipientKey: row.recipientKey,
        recipientType: row.recipientType,
        recipientLabel: row.recipientLabel,
        publisherId: row.publisherId ?? null,
        authorUserId: row.authorUserId ?? null,
        validMinutesRecipient: row.validMinutesRecipient,
        sharePercent:
          row.validMinutesPlatform > 0
            ? Number(
                (
                  (row.validMinutesRecipient / row.validMinutesPlatform) *
                  100
                ).toFixed(2),
              )
            : 0,
        nakamaShareIdr: row.nakamaShareIdr,
        status: row.status,
        lockedAt: row.lockedAt ? row.lockedAt.toISOString() : null,
      })),
    };
  }

  const { start, end } = getMonthDateRange(periodMonth);
  const config = await getActiveEconomicConfig();

  const [revRows, sessionRows] = await Promise.all([
    db
      .select({
        netIdr: sql<number>`COALESCE(SUM(COALESCE(${membershipOrders.subtotalIdr}, ${membershipOrders.priceIdr})), 0)::int`,
      })
      .from(membershipOrders)
      .where(
        and(
          eq(membershipOrders.status, "paid"),
          gte(membershipOrders.paidAt, start),
          lt(membershipOrders.paidAt, end),
        ),
      ),
    db
      .select({
        userId: readingSessions.userId,
        bookId: readingSessions.bookId,
        durationSeconds: readingSessions.durationSeconds,
        bookReadingMinutes: books.readingMinutes,
        publisherId: books.publisherId,
        publisherName: publishers.name,
        authorUserId: books.authorUserId,
        authorName: books.author,
        authorRoyaltyShareBps: books.authorRoyaltyShareBps,
      })
      .from(readingSessions)
      .innerJoin(books, eq(readingSessions.bookId, books.id))
      .leftJoin(publishers, eq(books.publisherId, publishers.id))
      .where(
        and(
          eq(readingSessions.isValidForRoyalty, true),
          gte(readingSessions.createdAt, start),
          lt(readingSessions.createdAt, end),
        ),
      ),
  ]);

  const netNakamaRevenueIdr = revRows[0]?.netIdr ?? 0;
  const creatorPoolIdr = Math.round(
    (netNakamaRevenueIdr * (10000 - config.nakamaPlatformFeeBps)) / 10000,
  );

  // Anti-fraud cap: max 1.5x book.readingMinutes per reader per book per month.
  const userBookMinutes = new Map<
    string,
    {
      rawMinutes: number;
      capMinutes: number;
      publisherId: string | null;
      publisherName: string | null;
      authorUserId: string | null;
      authorName: string;
      authorRoyaltyShareBps: number | null;
    }
  >();

  for (const row of sessionRows) {
    const key = `${row.userId}:${row.bookId}`;
    const minutes = row.durationSeconds / 60;
    const cap = Math.max(15, Math.round(row.bookReadingMinutes * 1.5));
    const cur = userBookMinutes.get(key);
    if (cur) {
      cur.rawMinutes += minutes;
    } else {
      userBookMinutes.set(key, {
        rawMinutes: minutes,
        capMinutes: cap,
        publisherId: row.publisherId ?? null,
        publisherName: row.publisherName ?? null,
        authorUserId: row.authorUserId ?? null,
        authorName: row.authorName,
        authorRoyaltyShareBps: row.authorRoyaltyShareBps ?? null,
      });
    }
  }

  const recipientMap = new Map<
    string,
    {
      recipientKey: string;
      recipientType: "publisher" | "author";
      recipientLabel: string;
      publisherId: string | null;
      authorUserId: string | null;
      minutes: number;
    }
  >();

  const addMinutes = (
    recipientKey: string,
    recipientType: "publisher" | "author",
    recipientLabel: string,
    publisherId: string | null,
    authorUserId: string | null,
    minutes: number,
  ) => {
    if (minutes <= 0) return;
    const cur = recipientMap.get(recipientKey);
    if (cur) {
      cur.minutes += minutes;
    } else {
      recipientMap.set(recipientKey, {
        recipientKey,
        recipientType,
        recipientLabel,
        publisherId,
        authorUserId,
        minutes,
      });
    }
  };

  for (const entry of userBookMinutes.values()) {
    const capped = Math.min(entry.rawMinutes, entry.capMinutes);
    if (entry.publisherId) {
      const coSplitBps =
        entry.authorUserId &&
        entry.authorRoyaltyShareBps !== null &&
        entry.authorRoyaltyShareBps > 0
          ? Math.min(10000, entry.authorRoyaltyShareBps)
          : 0;

      if (coSplitBps > 0 && entry.authorUserId) {
        const authorMins = (capped * coSplitBps) / 10000;
        const pubMins = capped - authorMins;
        addMinutes(
          `publisher:${entry.publisherId}`,
          "publisher",
          entry.publisherName ?? "Penerbit Mitra",
          entry.publisherId,
          null,
          pubMins,
        );
        addMinutes(
          `author:${entry.authorUserId}`,
          "author",
          entry.authorName,
          null,
          entry.authorUserId,
          authorMins,
        );
      } else {
        addMinutes(
          `publisher:${entry.publisherId}`,
          "publisher",
          entry.publisherName ?? "Penerbit Mitra",
          entry.publisherId,
          null,
          capped,
        );
      }
    } else if (entry.authorUserId) {
      addMinutes(
        `author:${entry.authorUserId}`,
        "author",
        entry.authorName,
        null,
        entry.authorUserId,
        capped,
      );
    }
  }

  let validMinutesPlatform = 0;
  for (const rec of recipientMap.values()) {
    validMinutesPlatform += Math.round(rec.minutes);
  }

  const allocations: AdminRoyaltyAllocationRowDto[] = Array.from(
    recipientMap.values(),
  )
    .map((rec) => {
      const mins = Math.round(rec.minutes);
      const ratio = validMinutesPlatform > 0 ? mins / validMinutesPlatform : 0;
      return {
        recipientKey: rec.recipientKey,
        recipientType: rec.recipientType,
        recipientLabel: rec.recipientLabel,
        publisherId: rec.publisherId,
        authorUserId: rec.authorUserId,
        validMinutesRecipient: mins,
        sharePercent: Number((ratio * 100).toFixed(2)),
        nakamaShareIdr: Math.round(creatorPoolIdr * ratio),
        status: "draft" as const,
        lockedAt: null,
      };
    })
    .sort((a, b) => b.nakamaShareIdr - a.nakamaShareIdr);

  return {
    periodMonth,
    isLocked: false,
    netNakamaRevenueIdr,
    nakamaPlatformFeeBps: config.nakamaPlatformFeeBps,
    creatorPoolIdr,
    validMinutesPlatform,
    allocations,
  };
}

export async function lockMonthlyRoyaltySettlement(
  actor: AdminActorContext,
  input: AdminLockRoyaltyPeriodInput,
): Promise<AdminRoyaltyPreviewDto> {
  const preview = await previewMonthlyRoyaltySettlement(input.periodMonth);
  if (preview.isLocked) {
    throw new HttpError(
      409,
      "ROYALTY_PERIOD_ALREADY_LOCKED",
      `Periode royalti ${input.periodMonth} sudah dikunci sebelumnya.`,
    );
  }

  const now = new Date();

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: royaltySettlements.id })
      .from(royaltySettlements)
      .where(eq(royaltySettlements.periodMonth, input.periodMonth))
      .limit(1);

    if (existing) {
      throw new HttpError(
        409,
        "ROYALTY_PERIOD_ALREADY_LOCKED",
        `Periode royalti ${input.periodMonth} sudah dikunci sebelumnya.`,
      );
    }

    for (const row of preview.allocations) {
      const [inserted] = await tx
        .insert(royaltySettlements)
        .values({
          periodMonth: input.periodMonth,
          recipientKey: row.recipientKey,
          recipientType: row.recipientType,
          recipientLabel: row.recipientLabel,
          publisherId: row.publisherId,
          authorUserId: row.authorUserId,
          netNakamaRevenueIdr: preview.netNakamaRevenueIdr,
          nakamaPlatformFeeBpsSnapshot: preview.nakamaPlatformFeeBps,
          creatorPoolIdr: preview.creatorPoolIdr,
          validMinutesRecipient: row.validMinutesRecipient,
          validMinutesPlatform: preview.validMinutesPlatform,
          nakamaShareIdr: row.nakamaShareIdr,
          status: "locked",
          lockedByUserId: actor.id,
          lockedAt: now,
        })
        .returning({ id: royaltySettlements.id });

      if (row.nakamaShareIdr > 0) {
        const ownerId =
          row.recipientType === "publisher"
            ? (row.publisherId ?? row.recipientKey)
            : (row.authorUserId ?? row.recipientKey);
        const wallet = await ensureWalletAccount(tx, {
          ownerType: row.recipientType,
          ownerId,
          ownerLabel: row.recipientLabel,
        });
        await recordWalletEntry(tx, {
          walletAccountId: wallet.id,
          bucket: "available_balance",
          entryType: "nakama_settlement",
          amountIdr: row.nakamaShareIdr,
          referenceType: "royalty_settlement",
          referenceId: inserted?.id ?? input.periodMonth,
          note: `Royalti Nakama Pool periode ${input.periodMonth}`,
        });
      }
    }

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "finance.royalty.lock",
        targetType: "royalty_settlement",
        targetId: input.periodMonth,
        reason: input.reason,
        metadata: {
          netNakamaRevenueIdr: preview.netNakamaRevenueIdr,
          creatorPoolIdr: preview.creatorPoolIdr,
          recipientsCount: preview.allocations.length,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );
  });

  return previewMonthlyRoyaltySettlement(input.periodMonth);
}

// ---------------- Escrow Wallets, Bank Accounts & WD (Tab 7.2 - 7.4) ---------------- //

export async function listWalletAccounts(
  query: AdminWalletAccountsQuery,
): Promise<AdminPaginatedResponse<AdminWalletAccountDto>> {
  const conditions = [];
  if (query.ownerType) {
    conditions.push(eq(walletAccounts.ownerType, query.ownerType));
  }
  if (query.search?.trim()) {
    const pattern = `%${query.search.trim()}%`;
    conditions.push(
      or(
        ilike(walletAccounts.ownerLabel, pattern),
        ilike(walletAccounts.ownerId, pattern),
      ),
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(walletAccounts)
      .where(whereClause),
    db
      .select()
      .from(walletAccounts)
      .where(whereClause)
      .orderBy(
        desc(walletAccounts.availableBalanceIdr),
        desc(walletAccounts.updatedAt),
      )
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map((w) => ({
      id: w.id,
      ownerType: w.ownerType,
      ownerId: w.ownerId,
      ownerLabel: w.ownerLabel ?? null,
      pendingEscrowIdr: w.pendingEscrowIdr,
      availableBalanceIdr: w.availableBalanceIdr,
      heldForPayoutIdr: w.heldForPayoutIdr,
      updatedAt: w.updatedAt.toISOString(),
    })),
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + rows.length < total,
    },
  };
}

export async function listWalletLedgerEntries(
  walletAccountId: string,
  limit = 50,
): Promise<AdminWalletLedgerEntryDto[]> {
  const rows = await db
    .select()
    .from(walletLedgerEntries)
    .where(eq(walletLedgerEntries.walletAccountId, walletAccountId))
    .orderBy(desc(walletLedgerEntries.createdAt))
    .limit(limit);

  return rows.map((e) => ({
    id: e.id,
    walletAccountId: e.walletAccountId,
    bucket: e.bucket,
    entryType: e.entryType,
    amountIdr: e.amountIdr,
    referenceType: e.referenceType,
    referenceId: e.referenceId,
    note: e.note ?? null,
    releaseEligibleAt: e.releaseEligibleAt
      ? e.releaseEligibleAt.toISOString()
      : null,
    releasedAt: e.releasedAt ? e.releasedAt.toISOString() : null,
    createdAt: e.createdAt.toISOString(),
  }));
}

export async function listPayoutBankAccounts(
  status?: string,
): Promise<AdminPayoutBankAccountDto[]> {
  const whereClause =
    status && status !== "all"
      ? eq(payoutBankAccounts.verificationStatus, status as never)
      : undefined;

  const rows = await db
    .select()
    .from(payoutBankAccounts)
    .where(whereClause)
    .orderBy(desc(payoutBankAccounts.createdAt))
    .limit(100);

  return rows.map((b) => ({
    id: b.id,
    ownerType: b.ownerType,
    ownerId: b.ownerId,
    ownerLabel: b.ownerLabel ?? null,
    bankCode: b.bankCode,
    bankName: b.bankName,
    accountNumberLast4: b.accountNumberLast4,
    accountHolderName: b.accountHolderName,
    verificationStatus: b.verificationStatus,
    rejectionReason: b.rejectionReason ?? null,
    verifiedAt: b.verifiedAt ? b.verifiedAt.toISOString() : null,
    createdAt: b.createdAt.toISOString(),
  }));
}

export async function verifyPayoutBankAccount(
  actor: AdminActorContext,
  bankAccountId: string,
  input: AdminVerifyBankAccountInput,
): Promise<AdminPayoutBankAccountDto> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(payoutBankAccounts)
      .where(eq(payoutBankAccounts.id, bankAccountId))
      .limit(1);

    if (!existing) {
      throw new HttpError(
        404,
        "BANK_ACCOUNT_NOT_FOUND",
        "Rekening bank mitra tidak ditemukan.",
      );
    }

    const now = new Date();
    const [updated] = await tx
      .update(payoutBankAccounts)
      .set({
        verificationStatus: input.status,
        rejectionReason: input.status === "rejected" ? input.reason : null,
        verifiedByUserId: actor.id,
        verifiedAt: input.status === "verified" ? now : null,
      })
      .where(eq(payoutBankAccounts.id, bankAccountId))
      .returning();

    if (!updated) {
      throw new HttpError(
        500,
        "BANK_VERIFY_FAILED",
        "Gagal memperbarui verifikasi rekening bank.",
      );
    }

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorRole: actor.role,
        action:
          input.status === "verified"
            ? "finance.bank.verify"
            : "finance.bank.reject",
        targetType: "payout_bank_account",
        targetId: updated.id,
        reason: input.reason,
        metadata: {
          bankName: updated.bankName,
          accountNumberLast4: updated.accountNumberLast4,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return {
      id: updated.id,
      ownerType: updated.ownerType,
      ownerId: updated.ownerId,
      ownerLabel: updated.ownerLabel ?? null,
      bankCode: updated.bankCode,
      bankName: updated.bankName,
      accountNumberLast4: updated.accountNumberLast4,
      accountHolderName: updated.accountHolderName,
      verificationStatus: updated.verificationStatus,
      rejectionReason: updated.rejectionReason ?? null,
      verifiedAt: updated.verifiedAt ? updated.verifiedAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
    };
  });
}

export async function listPayoutDisbursements(
  query: AdminPayoutsQuery,
): Promise<AdminPaginatedResponse<AdminPayoutDisbursementDto>> {
  const whereClause = query.status
    ? eq(payoutDisbursements.status, query.status)
    : undefined;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(payoutDisbursements)
      .where(whereClause),
    db
      .select({
        payout: payoutDisbursements,
        walletOwnerLabel: walletAccounts.ownerLabel,
        walletOwnerType: walletAccounts.ownerType,
        bankName: payoutBankAccounts.bankName,
        accountNumberLast4: payoutBankAccounts.accountNumberLast4,
        accountHolderName: payoutBankAccounts.accountHolderName,
      })
      .from(payoutDisbursements)
      .innerJoin(
        walletAccounts,
        eq(payoutDisbursements.walletAccountId, walletAccounts.id),
      )
      .innerJoin(
        payoutBankAccounts,
        eq(payoutDisbursements.bankAccountId, payoutBankAccounts.id),
      )
      .where(whereClause)
      .orderBy(desc(payoutDisbursements.createdAt))
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(
      ({
        payout,
        walletOwnerLabel,
        walletOwnerType,
        bankName,
        accountNumberLast4,
        accountHolderName,
      }) => ({
        id: payout.id,
        walletAccountId: payout.walletAccountId,
        walletOwnerLabel: walletOwnerLabel ?? null,
        walletOwnerType,
        bankAccountId: payout.bankAccountId,
        bankName,
        accountNumberLast4,
        accountHolderName,
        amountIdr: payout.amountIdr,
        transferFeeIdr: payout.transferFeeIdr,
        status: payout.status,
        executionMode: payout.executionMode,
        referenceNumber: payout.referenceNumber ?? null,
        rejectionReason: payout.rejectionReason ?? null,
        approvedByUserId: payout.approvedByUserId ?? null,
        processedByUserId: payout.processedByUserId ?? null,
        processedAt: payout.processedAt
          ? payout.processedAt.toISOString()
          : null,
        createdAt: payout.createdAt.toISOString(),
      }),
    ),
    meta: {
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + rows.length < total,
    },
  };
}

export async function processPayoutDisbursement(
  actor: AdminActorContext,
  disbursementId: string,
  input: AdminProcessPayoutInput,
) {
  const config = await getActiveEconomicConfig();

  if (input.action !== "complete") {
    return db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          payout: payoutDisbursements,
          bank: payoutBankAccounts,
        })
        .from(payoutDisbursements)
        .innerJoin(
          payoutBankAccounts,
          eq(payoutDisbursements.bankAccountId, payoutBankAccounts.id),
        )
        .where(eq(payoutDisbursements.id, disbursementId))
        .for("update")
        .limit(1);

      if (!row) {
        throw new HttpError(
          404,
          "PAYOUT_NOT_FOUND",
          "Pengajuan pencairan dana tidak ditemukan.",
        );
      }

      const { payout, bank } = row;

      if (
        payout.status === "completed" ||
        payout.status === "rejected" ||
        payout.status === "processing"
      ) {
        throw new HttpError(
          409,
          "PAYOUT_ALREADY_FINALIZED",
          "Pengajuan pencairan dana ini sudah selesai atau sedang diproses.",
        );
      }

      const lockedWallet = await lockWalletAccountForUpdate(
        tx,
        payout.walletAccountId,
      );

      if (input.action === "approve") {
        if (payout.status !== "pending") {
          throw new HttpError(
            409,
            "PAYOUT_NOT_PENDING",
            "Hanya pengajuan berstatus menunggu yang dapat disetujui.",
          );
        }
        if (bank.verificationStatus !== "verified") {
          throw new HttpError(
            400,
            "BANK_NOT_VERIFIED",
            "Rekening bank tujuan harus terverifikasi sebelum disetujui.",
          );
        }

        await tx
          .update(payoutDisbursements)
          .set({
            status: "approved",
            approvedByUserId: actor.id,
          })
          .where(eq(payoutDisbursements.id, disbursementId));

        await recordAdminAudit(
          {
            actorUserId: actor.id,
            actorRole: actor.role,
            action: "finance.payout.approve",
            targetType: "payout_disbursement",
            targetId: disbursementId,
            reason: input.reason,
            metadata: { amountIdr: payout.amountIdr },
            reqId: actor.reqId ?? null,
            ipAddress: actor.ipAddress ?? null,
          },
          tx,
        );

        return { id: disbursementId, status: "approved" as const };
      }

      // action === "reject"
      if (lockedWallet.heldForPayoutIdr < payout.amountIdr) {
        throw new HttpError(
          409,
          "INSUFFICIENT_HELD_BALANCE",
          "Saldo tertahan WD tidak mencukupi untuk dikembalikan.",
        );
      }

      await recordWalletEntry(tx, {
        walletAccountId: payout.walletAccountId,
        bucket: "held_for_payout",
        entryType: "payout_rejected",
        amountIdr: -payout.amountIdr,
        referenceType: "payout_disbursement",
        referenceId: disbursementId,
        note: `WD ditolak: ${input.reason}`,
      });

      await recordWalletEntry(tx, {
        walletAccountId: payout.walletAccountId,
        bucket: "available_balance",
        entryType: "payout_rejected",
        amountIdr: payout.amountIdr,
        referenceType: "payout_disbursement",
        referenceId: disbursementId,
        note: `Pengembalian saldo dari WD yang ditolak`,
      });

      const now = new Date();
      await tx
        .update(payoutDisbursements)
        .set({
          status: "rejected",
          rejectionReason: input.reason,
          processedByUserId: actor.id,
          processedAt: now,
        })
        .where(eq(payoutDisbursements.id, disbursementId));

      await recordAdminAudit(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "finance.payout.reject",
          targetType: "payout_disbursement",
          targetId: disbursementId,
          reason: input.reason,
          metadata: { amountIdr: payout.amountIdr },
          reqId: actor.reqId ?? null,
          ipAddress: actor.ipAddress ?? null,
        },
        tx,
      );

      return { id: disbursementId, status: "rejected" as const };
    });
  }

  // Phase 1 DB transaction: claim row into `processing` so DB row locks are NOT held across external gateway I/O.
  const claimed = await db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        payout: payoutDisbursements,
        bank: payoutBankAccounts,
      })
      .from(payoutDisbursements)
      .innerJoin(
        payoutBankAccounts,
        eq(payoutDisbursements.bankAccountId, payoutBankAccounts.id),
      )
      .where(eq(payoutDisbursements.id, disbursementId))
      .for("update")
      .limit(1);

    if (!row) {
      throw new HttpError(
        404,
        "PAYOUT_NOT_FOUND",
        "Pengajuan pencairan dana tidak ditemukan.",
      );
    }

    const { payout, bank } = row;
    if (
      payout.status === "completed" ||
      payout.status === "rejected" ||
      payout.status === "processing"
    ) {
      throw new HttpError(
        409,
        "PAYOUT_ALREADY_FINALIZED",
        "Pengajuan pencairan dana ini sudah selesai atau sedang diproses.",
      );
    }

    const lockedWallet = await lockWalletAccountForUpdate(
      tx,
      payout.walletAccountId,
    );

    if (bank.verificationStatus !== "verified") {
      throw new HttpError(
        400,
        "BANK_NOT_VERIFIED",
        "Rekening bank tujuan harus terverifikasi sebelum pencairan.",
      );
    }

    const requiresMakerChecker =
      payout.amountIdr >= config.makerCheckerThresholdIdr;
    if (requiresMakerChecker) {
      if (payout.status !== "approved" || !payout.approvedByUserId) {
        throw new HttpError(
          400,
          "MAKER_CHECKER_APPROVAL_REQUIRED",
          "Nominal di atas ambang Maker-Checker wajib disetujui terlebih dahulu.",
        );
      }
      if (payout.approvedByUserId === actor.id) {
        throw new HttpError(
          403,
          "MAKER_CHECKER_SAME_ACTOR",
          "Eksekusi transfer di atas ambang Maker-Checker harus dilakukan oleh staf berbeda dari penyetuju.",
        );
      }
    }

    if (lockedWallet.heldForPayoutIdr < payout.amountIdr) {
      throw new HttpError(
        409,
        "INSUFFICIENT_HELD_BALANCE",
        "Saldo tertahan WD tidak mencukupi.",
      );
    }

    const previousStatus = payout.status;
    await tx
      .update(payoutDisbursements)
      .set({ status: "processing" })
      .where(eq(payoutDisbursements.id, disbursementId));

    return { payout, bank, previousStatus };
  });

  // Phase 2: External gateway I/O outside any DB lock.
  const gateway = getActivePayoutGateway();
  let dispatchResult;
  try {
    dispatchResult = await gateway.dispatch({
      disbursementId,
      amountIdr: claimed.payout.amountIdr,
      bankCode: claimed.bank.bankCode,
      bankName: claimed.bank.bankName,
      accountNumberLast4: claimed.bank.accountNumberLast4,
      accountHolderName: claimed.bank.accountHolderName,
      referenceNumber: input.referenceNumber,
    });
  } catch (err) {
    // Revert back to previous status so an operator can retry or reject cleanly.
    await db
      .update(payoutDisbursements)
      .set({ status: claimed.previousStatus })
      .where(
        and(
          eq(payoutDisbursements.id, disbursementId),
          eq(payoutDisbursements.status, "processing"),
        ),
      );
    throw new HttpError(
      400,
      "PAYOUT_GATEWAY_REJECTED",
      err instanceof Error ? err.message : "Gagal mengeksekusi transfer.",
    );
  }

  // Phase 3 DB transaction: settle ledger & finalize payout status.
  return db.transaction(async (tx) => {
    await lockWalletAccountForUpdate(tx, claimed.payout.walletAccountId);

    await recordWalletEntry(tx, {
      walletAccountId: claimed.payout.walletAccountId,
      bucket: "held_for_payout",
      entryType: "payout_settled",
      amountIdr: -claimed.payout.amountIdr,
      referenceType: "payout_disbursement",
      referenceId: disbursementId,
      note: `Transfer selesai (${dispatchResult.referenceNumber})`,
    });

    await tx
      .update(payoutDisbursements)
      .set({
        status: "completed",
        executionMode: dispatchResult.executionMode,
        referenceNumber: dispatchResult.referenceNumber,
        processedByUserId: actor.id,
        processedAt: dispatchResult.completedAt,
      })
      .where(eq(payoutDisbursements.id, disbursementId));

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "finance.payout.complete",
        targetType: "payout_disbursement",
        targetId: disbursementId,
        reason: input.reason,
        metadata: {
          amountIdr: claimed.payout.amountIdr,
          referenceNumber: dispatchResult.referenceNumber,
          executionMode: dispatchResult.executionMode,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return {
      id: disbursementId,
      status: "completed" as const,
      referenceNumber: dispatchResult.referenceNumber,
    };
  });
}
