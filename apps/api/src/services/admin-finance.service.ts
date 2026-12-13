import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  lt,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type {
  AdminBookPurchaseRowDto,
  AdminMembershipOrderRowDto,
  AdminPaginatedResponse,
  AdminPayoutBankAccountDto,
  AdminPayoutDisbursementDto,
  AdminRoyaltyAllocationRowDto,
  AdminRoyaltyPreviewDto,
  AdminTransactionDetailDto,
  AdminTransactionsDailyPointDto,
  AdminTransactionsSummaryDto,
  AdminWalletAccountDto,
  AdminWalletLedgerEntryDto,
} from "@starter/shared/types";
import type {
  AdminBankAccountsQuery,
  AdminLockRoyaltyPeriodInput,
  AdminPayoutsQuery,
  AdminProcessPayoutInput,
  AdminRefundTransactionInput,
  AdminTransactionsQuery,
  AdminTransactionsSummaryQuery,
  AdminVerifyBankAccountInput,
  AdminWalletAccountsQuery,
  AdminWalletEntriesQuery,
} from "@starter/shared/validators/admin";
import { db } from "../db";
import {
  affiliateCampaigns,
  bookPaymentEvents,
  bookPurchases,
  books,
  communityCalendars,
  membershipOrders,
  membershipPaymentEvents,
  payoutBankAccounts,
  payoutDisbursements,
  royaltySettlements,
  user,
  walletAccounts,
  walletLedgerEntries,
} from "../db/schema";
import {
  decryptBankAccountNumber,
  isEncryptedBankAccountNumber,
} from "../lib/bank-crypto";
import { buildCsvDocument } from "../lib/csv";
import { HttpError } from "../lib/http-error";
import { escapeLikePattern } from "../lib/sql-utils";
import { recordAdminAudit } from "./admin-audit.service";
import {
  getActiveEconomicConfig,
  type AdminActorContext,
} from "./admin-economics.service";
import { reconcileBookPurchasePayment } from "./books.service";
import {
  ensureWalletAccount,
  lockWalletAccountForUpdate,
  lockWalletAccountsOrdered,
  recordWalletEntry,
  reverseOrderWalletEntries,
  type DbOrTx,
} from "./ledger.service";
import {
  membershipGateway,
  recalculateMembershipEntitlement,
  reconcileMembershipPayment,
} from "./membership.service";
import { getActivePayoutGateway } from "./payout-gateway";

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function isPgUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as { code?: string; cause?: { code?: string } };
  return record.code === "23505" || record.cause?.code === "23505";
}

function getWibYearMonth(date: Date): { year: number; month: number } {
  const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
  };
}

export function getDefaultPeriodMonthWib(now = new Date()): string {
  const { year, month } = getWibYearMonth(now);
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function getWibMonthDateRange(periodMonth: string): {
  start: Date;
  end: Date;
} {
  const [yStr, mStr] = periodMonth.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0) - WIB_OFFSET_MS);
  const end = new Date(Date.UTC(year, month, 1, 0, 0, 0) - WIB_OFFSET_MS);
  return { start, end };
}

function parseWibDayRange(
  from?: string,
  to?: string,
): { start?: Date; endExclusive?: Date } {
  let start: Date | undefined;
  let endExclusive: Date | undefined;
  if (from) {
    const [y, m, d] = from.split("-").map(Number);
    start = new Date(Date.UTC(y!, m! - 1, d!, 0, 0, 0) - WIB_OFFSET_MS);
  }
  if (to) {
    const [y, m, d] = to.split("-").map(Number);
    endExclusive = new Date(
      Date.UTC(y!, m! - 1, d! + 1, 0, 0, 0) - WIB_OFFSET_MS,
    );
  }
  return { start, endExclusive };
}

/**
 * Allocates an integer pool across positive floating weights using the largest-remainder method
 * so SUM(allocated) === poolIdr with zero over-allocation and zero dust loss.
 */
export function allocateLargestRemainder(
  poolIdr: number,
  weights: number[],
): number[] {
  const totalWeight = weights.reduce((sum, w) => sum + Math.max(0, w), 0);
  if (poolIdr <= 0 || totalWeight <= 0 || weights.length === 0) {
    return weights.map(() => 0);
  }

  const exact = weights.map((w, idx) => {
    const raw = (poolIdr * Math.max(0, w)) / totalWeight;
    const floor = Math.floor(raw);
    return { idx, floor, remainder: raw - floor };
  });

  const allocatedFloor = exact.reduce((sum, item) => sum + item.floor, 0);
  let remaining = poolIdr - allocatedFloor;

  const sortedByRemainder = [...exact].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    return a.idx - b.idx;
  });

  const result = exact.map((item) => item.floor);
  for (let i = 0; i < sortedByRemainder.length && remaining > 0; i += 1) {
    const target = sortedByRemainder[i]!;
    result[target.idx] = (result[target.idx] ?? 0) + 1;
    remaining -= 1;
  }

  return result;
}

// ---------------- Transactions & Orders (Tab 6) ---------------- //

export async function getAdminTransactionsSummary(
  query: Partial<AdminTransactionsSummaryQuery> = {},
): Promise<AdminTransactionsSummaryDto> {
  const range = query.range ?? "30d";
  const now = new Date();
  const { start: explicitStart, endExclusive: explicitEnd } = parseWibDayRange(
    query.from,
    query.to,
  );

  let rangeStart = explicitStart;
  const rangeEnd = explicitEnd;
  let seriesDays = 30;

  if (!rangeStart && range !== "all") {
    seriesDays = range === "14d" ? 14 : range === "90d" ? 90 : 30;
    const todayWib = new Date(now.getTime() + WIB_OFFSET_MS);
    const startWibUtc =
      Date.UTC(
        todayWib.getUTCFullYear(),
        todayWib.getUTCMonth(),
        todayWib.getUTCDate() - (seriesDays - 1),
        0,
        0,
        0,
      ) - WIB_OFFSET_MS;
    rangeStart = new Date(startWibUtc);
  }

  const memConditions = [];
  const bookConditions = [];
  if (rangeStart) {
    memConditions.push(gte(membershipOrders.createdAt, rangeStart));
    bookConditions.push(gte(bookPurchases.createdAt, rangeStart));
  }
  if (rangeEnd) {
    memConditions.push(lt(membershipOrders.createdAt, rangeEnd));
    bookConditions.push(lt(bookPurchases.createdAt, rangeEnd));
  }

  const memWhere = memConditions.length > 0 ? and(...memConditions) : undefined;
  const bookWhere =
    bookConditions.length > 0 ? and(...bookConditions) : undefined;

  const seriesStartDate =
    rangeStart ??
    new Date(
      Date.UTC(
        new Date(now.getTime() + WIB_OFFSET_MS).getUTCFullYear(),
        new Date(now.getTime() + WIB_OFFSET_MS).getUTCMonth(),
        new Date(now.getTime() + WIB_OFFSET_MS).getUTCDate() - 29,
        0,
        0,
        0,
      ) - WIB_OFFSET_MS,
    );
  const effectiveSeriesDays = Math.min(seriesDays, 30);

  const [memAgg, bookAgg, dailyResult] = await Promise.all([
    db
      .select({
        gross: sql<number>`COALESCE(SUM(CASE WHEN ${membershipOrders.status} = 'paid' THEN ${membershipOrders.priceIdr} ELSE 0 END), 0)::int`,
        tax: sql<number>`COALESCE(SUM(CASE WHEN ${membershipOrders.status} = 'paid' THEN COALESCE(${membershipOrders.taxIdr}, 0) ELSE 0 END), 0)::int`,
        net: sql<number>`COALESCE(SUM(CASE WHEN ${membershipOrders.status} = 'paid' THEN COALESCE(${membershipOrders.subtotalIdr}, ${membershipOrders.priceIdr}) ELSE 0 END), 0)::int`,
        affiliate: sql<number>`COALESCE(SUM(CASE WHEN ${membershipOrders.status} = 'paid' THEN ${membershipOrders.affiliateCommissionIdr} ELSE 0 END), 0)::int`,
        paidCount: sql<number>`COUNT(*) FILTER (WHERE ${membershipOrders.status} = 'paid')::int`,
        pendingCount: sql<number>`COUNT(*) FILTER (WHERE ${membershipOrders.status} = 'pending')::int`,
        failedCount: sql<number>`COUNT(*) FILTER (WHERE ${membershipOrders.status} = 'failed')::int`,
        expiredCount: sql<number>`COUNT(*) FILTER (WHERE ${membershipOrders.status} = 'expired')::int`,
        canceledCount: sql<number>`COUNT(*) FILTER (WHERE ${membershipOrders.status} = 'canceled')::int`,
        refundedCount: sql<number>`COUNT(*) FILTER (WHERE ${membershipOrders.status} = 'refunded')::int`,
      })
      .from(membershipOrders)
      .where(memWhere),
    db
      .select({
        gross: sql<number>`COALESCE(SUM(CASE WHEN ${bookPurchases.status} = 'paid' THEN ${bookPurchases.priceIdr} ELSE 0 END), 0)::int`,
        tax: sql<number>`COALESCE(SUM(CASE WHEN ${bookPurchases.status} = 'paid' THEN COALESCE(${bookPurchases.taxIdr}, 0) ELSE 0 END), 0)::int`,
        net: sql<number>`COALESCE(SUM(CASE WHEN ${bookPurchases.status} = 'paid' THEN COALESCE(${bookPurchases.subtotalIdr}, ${bookPurchases.priceIdr}) ELSE 0 END), 0)::int`,
        affiliate: sql<number>`COALESCE(SUM(CASE WHEN ${bookPurchases.status} = 'paid' THEN ${bookPurchases.affiliateCommissionIdr} ELSE 0 END), 0)::int`,
        paidCount: sql<number>`COUNT(*) FILTER (WHERE ${bookPurchases.status} = 'paid')::int`,
        pendingCount: sql<number>`COUNT(*) FILTER (WHERE ${bookPurchases.status} = 'pending')::int`,
        failedCount: sql<number>`COUNT(*) FILTER (WHERE ${bookPurchases.status} = 'failed')::int`,
        expiredCount: sql<number>`COUNT(*) FILTER (WHERE ${bookPurchases.status} = 'expired')::int`,
        canceledCount: sql<number>`COUNT(*) FILTER (WHERE ${bookPurchases.status} = 'canceled')::int`,
        refundedCount: sql<number>`COUNT(*) FILTER (WHERE ${bookPurchases.status} = 'refunded')::int`,
      })
      .from(bookPurchases)
      .where(bookWhere),
    db.execute<{
      day: string;
      nakama_net_idr: number;
      book_net_idr: number;
      tax_idr: number;
      issue_count: number;
    }>(sql`
      WITH days AS (
        SELECT generate_series(
          (now() AT TIME ZONE 'Asia/Jakarta')::date - (${effectiveSeriesDays - 1})::int,
          (now() AT TIME ZONE 'Asia/Jakarta')::date,
          interval '1 day'
        )::date AS d
      ),
      mem_daily AS (
        SELECT
          (COALESCE(paid_at, created_at) AT TIME ZONE 'Asia/Jakarta')::date AS d,
          COALESCE(SUM(CASE WHEN status = 'paid' THEN COALESCE(subtotal_idr, price_idr) ELSE 0 END), 0)::int AS nakama_net,
          COALESCE(SUM(CASE WHEN status = 'paid' THEN COALESCE(tax_idr, 0) ELSE 0 END), 0)::int AS tax_amt,
          COUNT(*) FILTER (WHERE status IN ('pending', 'failed', 'expired'))::int AS issues
        FROM membership_orders
        WHERE created_at >= ${seriesStartDate}
        GROUP BY 1
      ),
      book_daily AS (
        SELECT
          (COALESCE(paid_at, created_at) AT TIME ZONE 'Asia/Jakarta')::date AS d,
          COALESCE(SUM(CASE WHEN status = 'paid' THEN COALESCE(subtotal_idr, price_idr) ELSE 0 END), 0)::int AS book_net,
          COALESCE(SUM(CASE WHEN status = 'paid' THEN COALESCE(tax_idr, 0) ELSE 0 END), 0)::int AS tax_amt,
          COUNT(*) FILTER (WHERE status IN ('pending', 'failed', 'expired'))::int AS issues
        FROM book_purchases
        WHERE created_at >= ${seriesStartDate}
        GROUP BY 1
      )
      SELECT
        to_char(days.d, 'YYYY-MM-DD') AS day,
        COALESCE(m.nakama_net, 0)::int AS nakama_net_idr,
        COALESCE(b.book_net, 0)::int AS book_net_idr,
        (COALESCE(m.tax_amt, 0) + COALESCE(b.tax_amt, 0))::int AS tax_idr,
        (COALESCE(m.issues, 0) + COALESCE(b.issues, 0))::int AS issue_count
      FROM days
      LEFT JOIN mem_daily m ON m.d = days.d
      LEFT JOIN book_daily b ON b.d = days.d
      ORDER BY days.d ASC
    `),
  ]);

  const m = memAgg[0];
  const b = bookAgg[0];
  const dailySeries: AdminTransactionsDailyPointDto[] = dailyResult.rows.map(
    (row) => ({
      date: row.day,
      nakamaNetIdr: Number(row.nakama_net_idr ?? 0),
      bookNetIdr: Number(row.book_net_idr ?? 0),
      taxIdr: Number(row.tax_idr ?? 0),
      issueCount: Number(row.issue_count ?? 0),
    }),
  );

  return {
    grossIdr: (m?.gross ?? 0) + (b?.gross ?? 0),
    taxIdr: (m?.tax ?? 0) + (b?.tax ?? 0),
    netIdr: (m?.net ?? 0) + (b?.net ?? 0),
    affiliateCommissionIdr: (m?.affiliate ?? 0) + (b?.affiliate ?? 0),
    paidCount: (m?.paidCount ?? 0) + (b?.paidCount ?? 0),
    pendingCount: (m?.pendingCount ?? 0) + (b?.pendingCount ?? 0),
    failedCount: (m?.failedCount ?? 0) + (b?.failedCount ?? 0),
    expiredCount: (m?.expiredCount ?? 0) + (b?.expiredCount ?? 0),
    canceledCount: (m?.canceledCount ?? 0) + (b?.canceledCount ?? 0),
    refundedCount: (m?.refundedCount ?? 0) + (b?.refundedCount ?? 0),
    dailySeries,
  };
}

export async function listAdminMembershipOrders(
  query: Partial<AdminTransactionsQuery>,
): Promise<AdminPaginatedResponse<AdminMembershipOrderRowDto>> {
  const limit = query.limit ?? 25;
  const offset = query.offset ?? 0;
  const sortBy = query.sortBy ?? "created_at";
  const sortDir = query.sortDir ?? "desc";

  const beneficiaryUser = alias(user, "beneficiary_user");
  const conditions = [];
  if (query.status) {
    conditions.push(eq(membershipOrders.status, query.status));
  }
  if (query.type === "gift") {
    conditions.push(
      sql`${membershipOrders.buyerId} IS DISTINCT FROM ${membershipOrders.beneficiaryId}`,
    );
  } else if (query.type === "self") {
    conditions.push(
      sql`${membershipOrders.buyerId} IS NOT DISTINCT FROM ${membershipOrders.beneficiaryId}`,
    );
  } else if (query.type === "affiliate") {
    conditions.push(
      or(
        isNotNull(membershipOrders.affiliateCampaignId),
        isNotNull(membershipOrders.affiliateCalendarId),
      ),
    );
  }
  const { start, endExclusive } = parseWibDayRange(query.from, query.to);
  if (start) conditions.push(gte(membershipOrders.createdAt, start));
  if (endExclusive)
    conditions.push(lt(membershipOrders.createdAt, endExclusive));

  if (query.search?.trim()) {
    const pattern = `%${escapeLikePattern(query.search.trim())}%`;
    conditions.push(
      or(
        ilike(user.name, pattern),
        ilike(user.email, pattern),
        ilike(user.username, pattern),
        ilike(beneficiaryUser.name, pattern),
        ilike(beneficiaryUser.username, pattern),
        ilike(affiliateCampaigns.code, pattern),
        ilike(membershipOrders.paidTransactionId, pattern),
        sql`${membershipOrders.id}::text ILIKE ${pattern}`,
      ),
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const orderByClauses =
    sortBy === "amount"
      ? [
          sortDir === "asc"
            ? asc(membershipOrders.priceIdr)
            : desc(membershipOrders.priceIdr),
          desc(membershipOrders.id),
        ]
      : sortBy === "paid_at"
        ? [
            sortDir === "asc"
              ? sql`${membershipOrders.paidAt} ASC NULLS LAST`
              : sql`${membershipOrders.paidAt} DESC NULLS LAST`,
            desc(membershipOrders.id),
          ]
        : [
            sortDir === "asc"
              ? asc(membershipOrders.createdAt)
              : desc(membershipOrders.createdAt),
            sortDir === "asc"
              ? asc(membershipOrders.id)
              : desc(membershipOrders.id),
          ];

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(membershipOrders)
      .leftJoin(user, eq(membershipOrders.buyerId, user.id))
      .leftJoin(
        beneficiaryUser,
        eq(membershipOrders.beneficiaryId, beneficiaryUser.id),
      )
      .leftJoin(
        affiliateCampaigns,
        eq(membershipOrders.affiliateCampaignId, affiliateCampaigns.id),
      )
      .where(whereClause),
    db
      .select({
        order: membershipOrders,
        buyerName: user.name,
        buyerEmail: user.email,
        beneficiaryName: beneficiaryUser.name,
        beneficiaryUsername: beneficiaryUser.username,
        affiliateCampaignCode: affiliateCampaigns.code,
        affiliateCalendarName: communityCalendars.name,
      })
      .from(membershipOrders)
      .leftJoin(user, eq(membershipOrders.buyerId, user.id))
      .leftJoin(
        beneficiaryUser,
        eq(membershipOrders.beneficiaryId, beneficiaryUser.id),
      )
      .leftJoin(
        affiliateCampaigns,
        eq(membershipOrders.affiliateCampaignId, affiliateCampaigns.id),
      )
      .leftJoin(
        communityCalendars,
        eq(membershipOrders.affiliateCalendarId, communityCalendars.id),
      )
      .where(whereClause)
      .orderBy(...orderByClauses)
      .limit(limit)
      .offset(offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(
      ({
        order,
        buyerName,
        buyerEmail,
        beneficiaryName,
        beneficiaryUsername,
        affiliateCampaignCode,
        affiliateCalendarName,
      }) => ({
        id: order.id,
        buyerId: order.buyerId ?? null,
        buyerName: buyerName ?? "Akun Dihapus",
        buyerEmail: buyerEmail ?? "-",
        beneficiaryId: order.beneficiaryId ?? null,
        beneficiaryName: beneficiaryName ?? null,
        beneficiaryUsername:
          beneficiaryUsername ?? order.recipientUsername ?? null,
        isGift:
          Boolean(order.buyerId && order.beneficiaryId) &&
          order.buyerId !== order.beneficiaryId,
        planId: order.planId,
        months: order.months,
        priceIdr: order.priceIdr,
        subtotalIdr: order.subtotalIdr ?? null,
        taxIdr: order.taxIdr ?? null,
        taxRateBps: order.taxRateBps ?? null,
        platformFeeBpsSnapshot: order.platformFeeBpsSnapshot ?? null,
        affiliateCampaignId: order.affiliateCampaignId ?? null,
        affiliateCampaignCode: affiliateCampaignCode ?? null,
        affiliateCommissionIdr: order.affiliateCommissionIdr ?? 0,
        affiliateCalendarId: order.affiliateCalendarId ?? null,
        affiliateCalendarName: affiliateCalendarName ?? null,
        status: order.status,
        paidTransactionId: order.paidTransactionId ?? null,
        paidAt: order.paidAt ? order.paidAt.toISOString() : null,
        accessRevokedAt: order.accessRevokedAt
          ? order.accessRevokedAt.toISOString()
          : null,
        createdAt: order.createdAt.toISOString(),
      }),
    ),
    meta: {
      total,
      limit,
      offset,
      hasMore: offset + rows.length < total,
    },
  };
}

export async function listAdminBookPurchases(
  query: Partial<AdminTransactionsQuery>,
): Promise<AdminPaginatedResponse<AdminBookPurchaseRowDto>> {
  const limit = query.limit ?? 25;
  const offset = query.offset ?? 0;
  const sortBy = query.sortBy ?? "created_at";
  const sortDir = query.sortDir ?? "desc";

  const conditions = [];
  if (query.status) {
    conditions.push(eq(bookPurchases.status, query.status));
  }
  if (query.type === "affiliate") {
    conditions.push(
      or(
        isNotNull(bookPurchases.affiliateCampaignId),
        isNotNull(bookPurchases.affiliateCalendarId),
      ),
    );
  }
  const { start, endExclusive } = parseWibDayRange(query.from, query.to);
  if (start) conditions.push(gte(bookPurchases.createdAt, start));
  if (endExclusive) conditions.push(lt(bookPurchases.createdAt, endExclusive));

  if (query.search?.trim()) {
    const pattern = `%${escapeLikePattern(query.search.trim())}%`;
    conditions.push(
      or(
        ilike(user.name, pattern),
        ilike(user.email, pattern),
        ilike(books.title, pattern),
        ilike(affiliateCampaigns.code, pattern),
        ilike(bookPurchases.paidTransactionId, pattern),
        sql`${bookPurchases.id}::text ILIKE ${pattern}`,
      ),
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const orderByClauses =
    sortBy === "amount"
      ? [
          sortDir === "asc"
            ? asc(bookPurchases.priceIdr)
            : desc(bookPurchases.priceIdr),
          desc(bookPurchases.id),
        ]
      : sortBy === "paid_at"
        ? [
            sortDir === "asc"
              ? sql`${bookPurchases.paidAt} ASC NULLS LAST`
              : sql`${bookPurchases.paidAt} DESC NULLS LAST`,
            desc(bookPurchases.id),
          ]
        : [
            sortDir === "asc"
              ? asc(bookPurchases.createdAt)
              : desc(bookPurchases.createdAt),
            sortDir === "asc" ? asc(bookPurchases.id) : desc(bookPurchases.id),
          ];

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(bookPurchases)
      .leftJoin(user, eq(bookPurchases.userId, user.id))
      .innerJoin(books, eq(bookPurchases.bookId, books.id))
      .leftJoin(
        affiliateCampaigns,
        eq(bookPurchases.affiliateCampaignId, affiliateCampaigns.id),
      )
      .where(whereClause),
    db
      .select({
        purchase: bookPurchases,
        buyerName: user.name,
        buyerEmail: user.email,
        bookTitle: books.title,
        bookSlug: books.slug,
        affiliateCampaignCode: affiliateCampaigns.code,
        affiliateCalendarName: communityCalendars.name,
      })
      .from(bookPurchases)
      .leftJoin(user, eq(bookPurchases.userId, user.id))
      .innerJoin(books, eq(bookPurchases.bookId, books.id))
      .leftJoin(
        affiliateCampaigns,
        eq(bookPurchases.affiliateCampaignId, affiliateCampaigns.id),
      )
      .leftJoin(
        communityCalendars,
        eq(bookPurchases.affiliateCalendarId, communityCalendars.id),
      )
      .where(whereClause)
      .orderBy(...orderByClauses)
      .limit(limit)
      .offset(offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(
      ({
        purchase,
        buyerName,
        buyerEmail,
        bookTitle,
        bookSlug,
        affiliateCampaignCode,
        affiliateCalendarName,
      }) => ({
        id: purchase.id,
        userId: purchase.userId,
        buyerName: buyerName ?? "Akun Dihapus",
        buyerEmail: buyerEmail ?? "-",
        bookId: purchase.bookId,
        bookTitle,
        bookSlug,
        priceIdr: purchase.priceIdr,
        subtotalIdr: purchase.subtotalIdr ?? null,
        taxIdr: purchase.taxIdr ?? null,
        taxRateBps: purchase.taxRateBps ?? null,
        platformFeeBpsSnapshot: purchase.platformFeeBpsSnapshot ?? null,
        platformFeeIdr: purchase.anzabookNetIdr,
        affiliateFeeIdr: purchase.affiliateCommissionIdr,
        affiliateCampaignId: purchase.affiliateCampaignId ?? null,
        affiliateCampaignCode: affiliateCampaignCode ?? null,
        affiliateCalendarName: affiliateCalendarName ?? null,
        netPublisherIdr: purchase.publisherShareIdr,
        authorShareIdr: purchase.authorShareIdr,
        status: purchase.status,
        paymentMethod: purchase.paymentMethod ?? null,
        paidTransactionId: purchase.paidTransactionId ?? null,
        paidAt: purchase.paidAt ? purchase.paidAt.toISOString() : null,
        accessRevokedAt: purchase.accessRevokedAt
          ? purchase.accessRevokedAt.toISOString()
          : null,
        createdAt: purchase.createdAt.toISOString(),
      }),
    ),
    meta: {
      total,
      limit,
      offset,
      hasMore: offset + rows.length < total,
    },
  };
}

export async function getAdminTransactionDetail(
  kind: "membership" | "book",
  orderId: string,
): Promise<AdminTransactionDetailDto> {
  if (kind === "membership") {
    const beneficiaryUser = alias(user, "beneficiary_detail");
    const [orderRow, events, ledgerRows] = await Promise.all([
      db
        .select({
          order: membershipOrders,
          buyerName: user.name,
          buyerEmail: user.email,
          beneficiaryName: beneficiaryUser.name,
          beneficiaryUsername: beneficiaryUser.username,
          affiliateCampaignCode: affiliateCampaigns.code,
          affiliateCalendarName: communityCalendars.name,
        })
        .from(membershipOrders)
        .leftJoin(user, eq(membershipOrders.buyerId, user.id))
        .leftJoin(
          beneficiaryUser,
          eq(membershipOrders.beneficiaryId, beneficiaryUser.id),
        )
        .leftJoin(
          affiliateCampaigns,
          eq(membershipOrders.affiliateCampaignId, affiliateCampaigns.id),
        )
        .leftJoin(
          communityCalendars,
          eq(membershipOrders.affiliateCalendarId, communityCalendars.id),
        )
        .where(eq(membershipOrders.id, orderId))
        .limit(1),
      db
        .select()
        .from(membershipPaymentEvents)
        .where(eq(membershipPaymentEvents.orderId, orderId))
        .orderBy(desc(membershipPaymentEvents.createdAt)),
      db
        .select({
          entry: walletLedgerEntries,
          walletOwnerType: walletAccounts.ownerType,
          walletOwnerLabel: walletAccounts.ownerLabel,
        })
        .from(walletLedgerEntries)
        .innerJoin(
          walletAccounts,
          eq(walletLedgerEntries.walletAccountId, walletAccounts.id),
        )
        .where(
          and(
            eq(walletLedgerEntries.referenceType, "membership_order"),
            eq(walletLedgerEntries.referenceId, orderId),
          ),
        )
        .orderBy(desc(walletLedgerEntries.createdAt)),
    ]);

    const item = orderRow[0];
    if (!item) {
      throw new HttpError(404, "ORDER_NOT_FOUND", "Order tidak ditemukan.");
    }

    return {
      kind: "membership",
      order: {
        id: item.order.id,
        buyerId: item.order.buyerId ?? null,
        buyerName: item.buyerName ?? "Akun Dihapus",
        buyerEmail: item.buyerEmail ?? "-",
        beneficiaryId: item.order.beneficiaryId ?? null,
        beneficiaryName: item.beneficiaryName ?? null,
        beneficiaryUsername:
          item.beneficiaryUsername ?? item.order.recipientUsername ?? null,
        isGift:
          Boolean(item.order.buyerId && item.order.beneficiaryId) &&
          item.order.buyerId !== item.order.beneficiaryId,
        planId: item.order.planId,
        months: item.order.months,
        priceIdr: item.order.priceIdr,
        subtotalIdr: item.order.subtotalIdr ?? null,
        taxIdr: item.order.taxIdr ?? null,
        taxRateBps: item.order.taxRateBps ?? null,
        platformFeeBpsSnapshot: item.order.platformFeeBpsSnapshot ?? null,
        affiliateCampaignId: item.order.affiliateCampaignId ?? null,
        affiliateCampaignCode: item.affiliateCampaignCode ?? null,
        affiliateCommissionIdr: item.order.affiliateCommissionIdr ?? 0,
        affiliateCalendarId: item.order.affiliateCalendarId ?? null,
        affiliateCalendarName: item.affiliateCalendarName ?? null,
        status: item.order.status,
        paidTransactionId: item.order.paidTransactionId ?? null,
        paidAt: item.order.paidAt ? item.order.paidAt.toISOString() : null,
        accessRevokedAt: item.order.accessRevokedAt
          ? item.order.accessRevokedAt.toISOString()
          : null,
        createdAt: item.order.createdAt.toISOString(),
      },
      paymentEvents: events.map((e) => ({
        transactionId: e.transactionId,
        status: e.status,
        createdAt: e.createdAt.toISOString(),
      })),
      ledgerEntries: ledgerRows.map(
        ({ entry, walletOwnerType, walletOwnerLabel }) => ({
          id: entry.id,
          walletAccountId: entry.walletAccountId,
          walletOwnerType,
          walletOwnerLabel: walletOwnerLabel ?? null,
          bucket: entry.bucket,
          entryType: entry.entryType,
          amountIdr: entry.amountIdr,
          note: entry.note ?? null,
          releaseEligibleAt: entry.releaseEligibleAt
            ? entry.releaseEligibleAt.toISOString()
            : null,
          releasedAt: entry.releasedAt ? entry.releasedAt.toISOString() : null,
          createdAt: entry.createdAt.toISOString(),
        }),
      ),
    };
  }

  const [purchaseRow, events, ledgerRows] = await Promise.all([
    db
      .select({
        purchase: bookPurchases,
        buyerName: user.name,
        buyerEmail: user.email,
        bookTitle: books.title,
        bookSlug: books.slug,
        affiliateCampaignCode: affiliateCampaigns.code,
        affiliateCalendarName: communityCalendars.name,
      })
      .from(bookPurchases)
      .leftJoin(user, eq(bookPurchases.userId, user.id))
      .innerJoin(books, eq(bookPurchases.bookId, books.id))
      .leftJoin(
        affiliateCampaigns,
        eq(bookPurchases.affiliateCampaignId, affiliateCampaigns.id),
      )
      .leftJoin(
        communityCalendars,
        eq(bookPurchases.affiliateCalendarId, communityCalendars.id),
      )
      .where(eq(bookPurchases.id, orderId))
      .limit(1),
    db
      .select()
      .from(bookPaymentEvents)
      .where(eq(bookPaymentEvents.purchaseId, orderId))
      .orderBy(desc(bookPaymentEvents.createdAt)),
    db
      .select({
        entry: walletLedgerEntries,
        walletOwnerType: walletAccounts.ownerType,
        walletOwnerLabel: walletAccounts.ownerLabel,
      })
      .from(walletLedgerEntries)
      .innerJoin(
        walletAccounts,
        eq(walletLedgerEntries.walletAccountId, walletAccounts.id),
      )
      .where(
        and(
          eq(walletLedgerEntries.referenceType, "book_purchase"),
          eq(walletLedgerEntries.referenceId, orderId),
        ),
      )
      .orderBy(desc(walletLedgerEntries.createdAt)),
  ]);

  const item = purchaseRow[0];
  if (!item) {
    throw new HttpError(
      404,
      "ORDER_NOT_FOUND",
      "Transaksi buku tidak ditemukan.",
    );
  }

  return {
    kind: "book",
    order: {
      id: item.purchase.id,
      userId: item.purchase.userId,
      buyerName: item.buyerName ?? "Akun Dihapus",
      buyerEmail: item.buyerEmail ?? "-",
      bookId: item.purchase.bookId,
      bookTitle: item.bookTitle,
      bookSlug: item.bookSlug,
      priceIdr: item.purchase.priceIdr,
      subtotalIdr: item.purchase.subtotalIdr ?? null,
      taxIdr: item.purchase.taxIdr ?? null,
      taxRateBps: item.purchase.taxRateBps ?? null,
      platformFeeBpsSnapshot: item.purchase.platformFeeBpsSnapshot ?? null,
      platformFeeIdr: item.purchase.anzabookNetIdr,
      affiliateFeeIdr: item.purchase.affiliateCommissionIdr,
      affiliateCampaignId: item.purchase.affiliateCampaignId ?? null,
      affiliateCampaignCode: item.affiliateCampaignCode ?? null,
      affiliateCalendarName: item.affiliateCalendarName ?? null,
      netPublisherIdr: item.purchase.publisherShareIdr,
      authorShareIdr: item.purchase.authorShareIdr,
      status: item.purchase.status,
      paymentMethod: item.purchase.paymentMethod ?? null,
      paidTransactionId: item.purchase.paidTransactionId ?? null,
      paidAt: item.purchase.paidAt ? item.purchase.paidAt.toISOString() : null,
      accessRevokedAt: item.purchase.accessRevokedAt
        ? item.purchase.accessRevokedAt.toISOString()
        : null,
      createdAt: item.purchase.createdAt.toISOString(),
    },
    paymentEvents: events.map((e) => ({
      transactionId: e.transactionId,
      status: e.status,
      createdAt: e.createdAt.toISOString(),
    })),
    ledgerEntries: ledgerRows.map(
      ({ entry, walletOwnerType, walletOwnerLabel }) => ({
        id: entry.id,
        walletAccountId: entry.walletAccountId,
        walletOwnerType,
        walletOwnerLabel: walletOwnerLabel ?? null,
        bucket: entry.bucket,
        entryType: entry.entryType,
        amountIdr: entry.amountIdr,
        note: entry.note ?? null,
        releaseEligibleAt: entry.releaseEligibleAt
          ? entry.releaseEligibleAt.toISOString()
          : null,
        releasedAt: entry.releasedAt ? entry.releasedAt.toISOString() : null,
        createdAt: entry.createdAt.toISOString(),
      }),
    ),
  };
}

export async function reconcileAdminOrderGateway(
  actor: AdminActorContext,
  kind: "membership" | "book",
  orderId: string,
): Promise<{
  orderId: string;
  kind: "membership" | "book";
  previousStatus: string;
  currentStatus: string;
  gatewayMatched: boolean;
}> {
  let previousStatus: string;
  if (kind === "membership") {
    const [order] = await db
      .select({ id: membershipOrders.id, status: membershipOrders.status })
      .from(membershipOrders)
      .where(eq(membershipOrders.id, orderId))
      .limit(1);
    if (!order) {
      throw new HttpError(404, "ORDER_NOT_FOUND", "Order tidak ditemukan.");
    }
    previousStatus = order.status;
  } else {
    const [order] = await db
      .select({ id: bookPurchases.id, status: bookPurchases.status })
      .from(bookPurchases)
      .where(eq(bookPurchases.id, orderId))
      .limit(1);
    if (!order) {
      throw new HttpError(
        404,
        "ORDER_NOT_FOUND",
        "Transaksi buku tidak ditemukan.",
      );
    }
    previousStatus = order.status;
  }

  const gateway = membershipGateway();
  const payment = await gateway.getPayment(orderId);
  if (payment) {
    if (kind === "membership") {
      await reconcileMembershipPayment(payment);
    } else {
      await reconcileBookPurchasePayment(payment);
    }
  }

  let currentStatus = previousStatus;
  if (kind === "membership") {
    const [after] = await db
      .select({ status: membershipOrders.status })
      .from(membershipOrders)
      .where(eq(membershipOrders.id, orderId))
      .limit(1);
    currentStatus = after?.status ?? previousStatus;
  } else {
    const [after] = await db
      .select({ status: bookPurchases.status })
      .from(bookPurchases)
      .where(eq(bookPurchases.id, orderId))
      .limit(1);
    currentStatus = after?.status ?? previousStatus;
  }

  await recordAdminAudit({
    actorUserId: actor.id,
    actorName: actor.name ?? null,
    actorEmail: actor.email ?? null,
    actorRole: actor.role,
    action: "finance.order.reconcile",
    targetType: kind === "membership" ? "membership_order" : "book_purchase",
    targetId: orderId,
    reason: `Rekonsiliasi status gateway Midtrans (${previousStatus} -> ${currentStatus})`,
    metadata: {
      kind,
      previousStatus,
      currentStatus,
      gatewayMatched: Boolean(payment),
    },
    reqId: actor.reqId ?? null,
    ipAddress: actor.ipAddress ?? null,
  });

  return {
    orderId,
    kind,
    previousStatus,
    currentStatus,
    gatewayMatched: Boolean(payment),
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

    // Check if this order's paid month was already locked in royalty_settlements.
    const orderMonth = getDefaultPeriodMonthWib(
      order.paidAt ?? order.createdAt,
    );
    const [lockedPeriod] = await tx
      .select({ id: royaltySettlements.id })
      .from(royaltySettlements)
      .where(eq(royaltySettlements.periodMonth, orderMonth))
      .limit(1);

    const reversal = await reverseOrderWalletEntries(tx, {
      referenceType: "membership_order",
      referenceId: orderId,
      reason: input.reason,
      now,
    });

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "finance.order.refund",
        targetType: "membership_order",
        targetId: orderId,
        reason: input.reason,
        metadata: {
          previousStatus: order.status,
          priceIdr: order.priceIdr,
          reversedEntriesCount: reversal.reversedEntriesCount,
          reversedAmountIdr: reversal.reversedAmountIdr,
          clawbackShortfallIdr: reversal.clawbackShortfallIdr,
          postSettlementPeriodLocked: Boolean(lockedPeriod),
          orderMonth,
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
      reversedEntriesCount: reversal.reversedEntriesCount,
      reversedAmountIdr: reversal.reversedAmountIdr,
      clawbackShortfallIdr: reversal.clawbackShortfallIdr,
    };
  });
}

export async function refundAdminBookPurchase(
  actor: AdminActorContext,
  purchaseId: string,
  input: AdminRefundTransactionInput,
) {
  return db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(bookPurchases)
      .where(eq(bookPurchases.id, purchaseId))
      .for("update")
      .limit(1);

    if (!order) {
      throw new HttpError(
        404,
        "ORDER_NOT_FOUND",
        "Transaksi pembelian buku tidak ditemukan.",
      );
    }
    if (order.status === "refunded") {
      throw new HttpError(
        409,
        "ORDER_ALREADY_REFUNDED",
        "Transaksi buku ini sudah di-refund sebelumnya.",
      );
    }
    if (order.status !== "paid") {
      throw new HttpError(
        409,
        "ORDER_NOT_PAID",
        "Hanya transaksi berstatus lunas yang dapat di-refund.",
      );
    }

    const now = new Date();
    await tx
      .update(bookPurchases)
      .set({
        status: "refunded",
        accessRevokedAt: now,
      })
      .where(eq(bookPurchases.id, purchaseId));

    const reversal = await reverseOrderWalletEntries(tx, {
      referenceType: "book_purchase",
      referenceId: purchaseId,
      reason: input.reason,
      now,
    });

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "finance.book_order.refund",
        targetType: "book_purchase",
        targetId: purchaseId,
        reason: input.reason,
        metadata: {
          previousStatus: order.status,
          bookId: order.bookId,
          priceIdr: order.priceIdr,
          reversedEntriesCount: reversal.reversedEntriesCount,
          reversedAmountIdr: reversal.reversedAmountIdr,
          clawbackShortfallIdr: reversal.clawbackShortfallIdr,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return {
      orderId: purchaseId,
      status: "refunded",
      accessRevokedAt: now.toISOString(),
      reversedEntriesCount: reversal.reversedEntriesCount,
      reversedAmountIdr: reversal.reversedAmountIdr,
      clawbackShortfallIdr: reversal.clawbackShortfallIdr,
    };
  });
}

export async function exportAdminTransactionsCsv(
  kind: "membership" | "book",
  query: Partial<AdminTransactionsQuery>,
): Promise<string> {
  const cappedQuery = { ...query, limit: 1000, offset: 0 };
  if (kind === "membership") {
    const result = await listAdminMembershipOrders(cappedQuery);
    return buildCsvDocument(
      [
        "ID Order",
        "Pembeli",
        "Email Pembeli",
        "Penerima",
        "Gift",
        "Paket",
        "Nominal Kotor (IDR)",
        "Nominal Bersih (IDR)",
        "PPN (IDR)",
        "Kode Afiliasi",
        "Komisi Afiliasi (IDR)",
        "Status",
        "ID Transaksi Midtrans",
        "Waktu Bayar",
        "Waktu Dibuat",
      ],
      result.data.map((row) => [
        row.id,
        row.buyerName,
        row.buyerEmail,
        row.beneficiaryName ?? row.beneficiaryUsername ?? row.buyerName,
        row.isGift ? "Ya" : "Tidak",
        row.planId,
        row.priceIdr,
        row.subtotalIdr ?? row.priceIdr,
        row.taxIdr ?? 0,
        row.affiliateCampaignCode ?? "",
        row.affiliateCommissionIdr,
        row.status,
        row.paidTransactionId ?? "",
        row.paidAt ?? "",
        row.createdAt,
      ]),
    );
  }

  const result = await listAdminBookPurchases(cappedQuery);
  return buildCsvDocument(
    [
      "ID Order",
      "Pembeli",
      "Email Pembeli",
      "Judul Buku",
      "Nominal Kotor (IDR)",
      "Nominal Bersih (IDR)",
      "PPN (IDR)",
      "Fee Platform (IDR)",
      "Hak Penerbit (IDR)",
      "Hak Penulis (IDR)",
      "Komisi Afiliasi (IDR)",
      "Kode Afiliasi",
      "Status",
      "Metode",
      "Waktu Bayar",
      "Waktu Dibuat",
    ],
    result.data.map((row) => [
      row.id,
      row.buyerName,
      row.buyerEmail,
      row.bookTitle,
      row.priceIdr,
      row.subtotalIdr ?? row.priceIdr,
      row.taxIdr ?? 0,
      row.platformFeeIdr,
      row.netPublisherIdr,
      row.authorShareIdr,
      row.affiliateFeeIdr,
      row.affiliateCampaignCode ?? "",
      row.status,
      row.paymentMethod ?? "",
      row.paidAt ?? "",
      row.createdAt,
    ]),
  );
}

// ---------------- Monthly Nakama Pool Royalties (Tab 7.1) ---------------- //

async function computeMonthlyRoyaltyPreviewInternal(
  txOrDb: DbOrTx,
  periodMonth: string,
  now = new Date(),
): Promise<AdminRoyaltyPreviewDto> {
  const existingLocked = await txOrDb
    .select()
    .from(royaltySettlements)
    .where(eq(royaltySettlements.periodMonth, periodMonth))
    .orderBy(desc(royaltySettlements.nakamaShareIdr));

  if (existingLocked.length > 0) {
    const first = existingLocked[0]!;
    return {
      periodMonth,
      isLocked: true,
      canLock: false,
      lockBlockedReason: `Periode ${periodMonth} sudah dikunci.`,
      netNakamaRevenueIdr: first.netNakamaRevenueIdr,
      nakamaPlatformFeeBps: first.nakamaPlatformFeeBpsSnapshot,
      creatorPoolIdr: first.creatorPoolIdr,
      validMinutesPlatform: first.validMinutesPlatform,
      orphanMinutesExcluded: 0,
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

  const { start, end } = getWibMonthDateRange(periodMonth);
  const config = await getActiveEconomicConfig(txOrDb);

  // Run revenue sum and capped per-(user,book) reading aggregation sequentially so a single tx client is safe in pg.
  const revRows = await txOrDb
    .select({
      netIdr: sql<number>`COALESCE(SUM(COALESCE(${membershipOrders.subtotalIdr}, ${membershipOrders.priceIdr})), 0)::int`,
    })
    .from(membershipOrders)
    .where(
      and(
        eq(membershipOrders.status, "paid"),
        sql`COALESCE(${membershipOrders.paidAt}, ${membershipOrders.createdAt}) >= ${start}`,
        sql`COALESCE(${membershipOrders.paidAt}, ${membershipOrders.createdAt}) < ${end}`,
      ),
    );
  const cappedBookRows = await txOrDb.execute<{
    publisher_id: string | null;
    publisher_name: string | null;
    author_user_id: string | null;
    author_name: string;
    author_royalty_share_bps: number | null;
    capped_minutes: string;
  }>(sql`
      WITH user_book_capped AS (
        SELECT
          rs.book_id,
          LEAST(
            SUM(rs.duration_seconds)::double precision / 60.0,
            GREATEST(1.0, b.reading_minutes::double precision * 1.5)
          ) AS capped_mins
        FROM reading_sessions rs
        INNER JOIN books b ON b.id = rs.book_id
        WHERE rs.is_valid_for_royalty = true
          AND rs.created_at >= ${start}
          AND rs.created_at < ${end}
        GROUP BY rs.user_id, rs.book_id, b.reading_minutes
      )
      SELECT
        b.publisher_id,
        p.name AS publisher_name,
        b.author_user_id,
        b.author AS author_name,
        b.author_royalty_share_bps,
        SUM(ubc.capped_mins)::text AS capped_minutes
      FROM user_book_capped ubc
      INNER JOIN books b ON b.id = ubc.book_id
      LEFT JOIN publishers p ON p.id = b.publisher_id
      GROUP BY
        b.publisher_id,
        p.name,
        b.author_user_id,
        b.author,
        b.author_royalty_share_bps
    `);

  const netNakamaRevenueIdr = revRows[0]?.netIdr ?? 0;
  const creatorPoolIdr = Math.round(
    (netNakamaRevenueIdr * (10000 - config.nakamaPlatformFeeBps)) / 10000,
  );

  const recipientMap = new Map<
    string,
    {
      recipientKey: string;
      recipientType: "publisher" | "author";
      recipientLabel: string;
      publisherId: string | null;
      authorUserId: string | null;
      exactMinutes: number;
    }
  >();

  let orphanExactMinutes = 0;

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
      cur.exactMinutes += minutes;
    } else {
      recipientMap.set(recipientKey, {
        recipientKey,
        recipientType,
        recipientLabel,
        publisherId,
        authorUserId,
        exactMinutes: minutes,
      });
    }
  };

  for (const row of cappedBookRows.rows) {
    const capped = Number(row.capped_minutes ?? 0);
    if (!Number.isFinite(capped) || capped <= 0) continue;

    if (row.publisher_id) {
      const coSplitBps =
        row.author_user_id &&
        row.author_royalty_share_bps !== null &&
        Number(row.author_royalty_share_bps) > 0
          ? Math.min(10000, Number(row.author_royalty_share_bps))
          : 0;

      if (coSplitBps > 0 && row.author_user_id) {
        const authorMins = (capped * coSplitBps) / 10000;
        const pubMins = capped - authorMins;
        addMinutes(
          `publisher:${row.publisher_id}`,
          "publisher",
          row.publisher_name ?? "Penerbit Mitra",
          row.publisher_id,
          null,
          pubMins,
        );
        addMinutes(
          `author:${row.author_user_id}`,
          "author",
          row.author_name,
          null,
          row.author_user_id,
          authorMins,
        );
      } else {
        addMinutes(
          `publisher:${row.publisher_id}`,
          "publisher",
          row.publisher_name ?? "Penerbit Mitra",
          row.publisher_id,
          null,
          capped,
        );
      }
    } else if (row.author_user_id) {
      addMinutes(
        `author:${row.author_user_id}`,
        "author",
        row.author_name,
        null,
        row.author_user_id,
        capped,
      );
    } else {
      orphanExactMinutes += capped;
    }
  }

  const recipients = Array.from(recipientMap.values()).sort(
    (a, b) => b.exactMinutes - a.exactMinutes,
  );
  const totalExactMinutes = recipients.reduce(
    (sum, r) => sum + r.exactMinutes,
    0,
  );
  const validMinutesPlatform = Math.round(totalExactMinutes);
  const shares = allocateLargestRemainder(
    creatorPoolIdr,
    recipients.map((r) => r.exactMinutes),
  );

  const allocations: AdminRoyaltyAllocationRowDto[] = recipients.map(
    (rec, idx) => {
      const ratio =
        totalExactMinutes > 0 ? rec.exactMinutes / totalExactMinutes : 0;
      return {
        recipientKey: rec.recipientKey,
        recipientType: rec.recipientType,
        recipientLabel: rec.recipientLabel,
        publisherId: rec.publisherId,
        authorUserId: rec.authorUserId,
        validMinutesRecipient: Math.max(
          rec.exactMinutes > 0 ? 1 : 0,
          Math.round(rec.exactMinutes),
        ),
        sharePercent: Number((ratio * 100).toFixed(2)),
        nakamaShareIdr: shares[idx] ?? 0,
        status: "draft" as const,
        lockedAt: null,
      };
    },
  );

  let canLock = true;
  let lockBlockedReason: string | null = null;
  if (now < end) {
    canLock = false;
    lockBlockedReason =
      "Periode bulan ini belum berakhir (masih berjalan). Tutup buku baru dapat dilakukan setelah bulan berakhir (WIB).";
  } else if (allocations.length === 0 || creatorPoolIdr <= 0) {
    canLock = false;
    lockBlockedReason =
      "Belum ada omzet Nakama lunas atau sesi baca valid untuk dikunci pada periode ini.";
  }

  return {
    periodMonth,
    isLocked: false,
    canLock,
    lockBlockedReason,
    netNakamaRevenueIdr,
    nakamaPlatformFeeBps: config.nakamaPlatformFeeBps,
    creatorPoolIdr,
    validMinutesPlatform,
    orphanMinutesExcluded: Math.round(orphanExactMinutes),
    allocations,
  };
}

export async function previewMonthlyRoyaltySettlement(
  periodMonthInput?: string,
): Promise<AdminRoyaltyPreviewDto> {
  const periodMonth = periodMonthInput || getDefaultPeriodMonthWib();
  return computeMonthlyRoyaltyPreviewInternal(db, periodMonth);
}

export async function lockMonthlyRoyaltySettlement(
  actor: AdminActorContext,
  input: AdminLockRoyaltyPeriodInput,
): Promise<AdminRoyaltyPreviewDto> {
  const now = new Date();
  const { end } = getWibMonthDateRange(input.periodMonth);
  if (now < end) {
    throw new HttpError(
      400,
      "ROYALTY_PERIOD_NOT_CLOSED",
      `Periode ${input.periodMonth} belum berakhir (WIB) sehingga belum dapat dikunci.`,
    );
  }

  await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${`royalty:${input.periodMonth}`}))`,
    );

    const preview = await computeMonthlyRoyaltyPreviewInternal(
      tx,
      input.periodMonth,
      now,
    );
    if (preview.isLocked) {
      throw new HttpError(
        409,
        "ROYALTY_PERIOD_ALREADY_LOCKED",
        `Periode royalti ${input.periodMonth} sudah dikunci sebelumnya.`,
      );
    }

    if (preview.allocations.length === 0 || preview.creatorPoolIdr <= 0) {
      throw new HttpError(
        400,
        "ROYALTY_PERIOD_EMPTY",
        `Tidak ada alokasi royalti atau Creator Pool aktif pada periode ${input.periodMonth}.`,
      );
    }

    // Ensure nakama_pool and all recipient wallets exist, then lock all wallets in ascending ID order.
    const poolWallet = await ensureWalletAccount(tx, {
      ownerType: "nakama_pool",
      ownerId: "nakama_pool",
      ownerLabel: "Cadangan Nakama Creator Pool",
    });

    const recipientWallets = new Map<string, string>();
    for (const row of preview.allocations) {
      if (row.nakamaShareIdr <= 0) continue;
      const ownerId =
        row.recipientType === "publisher"
          ? (row.publisherId ?? row.recipientKey)
          : (row.authorUserId ?? row.recipientKey);
      const wallet = await ensureWalletAccount(tx, {
        ownerType: row.recipientType,
        ownerId,
        ownerLabel: row.recipientLabel,
      });
      recipientWallets.set(row.recipientKey, wallet.id);
    }

    const lockedWallets = await lockWalletAccountsOrdered(tx, [
      poolWallet.id,
      ...recipientWallets.values(),
    ]);
    const poolWalletState = lockedWallets.get(poolWallet.id);

    let totalCreditedIdr = 0;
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

      const walletId = recipientWallets.get(row.recipientKey);
      if (row.nakamaShareIdr > 0 && walletId) {
        await recordWalletEntry(tx, {
          walletAccountId: walletId,
          bucket: "available_balance",
          entryType: "nakama_settlement",
          amountIdr: row.nakamaShareIdr,
          referenceType: "royalty_settlement",
          referenceId: inserted?.id ?? input.periodMonth,
          idempotencyKey: `royalty_settlement:credit:${input.periodMonth}:${row.recipientKey}`,
          note: `Royalti Nakama Pool periode ${input.periodMonth}`,
        });
        totalCreditedIdr += row.nakamaShareIdr;
      }
    }

    // Debit nakama_pool reserve up to available balance so double-entry cash reconciliation stays balanced.
    const availablePoolIdr = poolWalletState?.availableBalanceIdr ?? 0;
    const poolDebitIdr = Math.min(totalCreditedIdr, availablePoolIdr);
    const poolReserveShortfallIdr = totalCreditedIdr - poolDebitIdr;
    if (poolDebitIdr > 0) {
      await recordWalletEntry(tx, {
        walletAccountId: poolWallet.id,
        bucket: "available_balance",
        entryType: "nakama_settlement",
        amountIdr: -poolDebitIdr,
        referenceType: "royalty_settlement",
        referenceId: input.periodMonth,
        idempotencyKey: `royalty_settlement:pool_debit:${input.periodMonth}`,
        note: `Distribusi Creator Pool Nakama periode ${input.periodMonth}`,
      });
    }

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "finance.royalty.lock",
        targetType: "royalty_settlement",
        targetId: input.periodMonth,
        reason: input.reason,
        metadata: {
          netNakamaRevenueIdr: preview.netNakamaRevenueIdr,
          creatorPoolIdr: preview.creatorPoolIdr,
          totalCreditedIdr,
          poolDebitIdr,
          poolReserveShortfallIdr,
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

export async function exportRoyaltySettlementCsv(
  periodMonthInput?: string,
): Promise<string> {
  const preview = await previewMonthlyRoyaltySettlement(periodMonthInput);
  return buildCsvDocument(
    [
      "Periode",
      "Penerima",
      "Tipe",
      "Menit Baca Valid",
      "Porsi (%)",
      "Hak Royalti (IDR)",
      "Omzet Bersih Nakama (IDR)",
      "Creator Pool (IDR)",
      "Status",
      "Tanggal Dikunci",
    ],
    preview.allocations.map((row) => [
      preview.periodMonth,
      row.recipientLabel,
      row.recipientType === "publisher" ? "Penerbit Mitra" : "Penulis",
      row.validMinutesRecipient,
      row.sharePercent,
      row.nakamaShareIdr,
      preview.netNakamaRevenueIdr,
      preview.creatorPoolIdr,
      row.status,
      row.lockedAt ?? "",
    ]),
  );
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
    const pattern = `%${escapeLikePattern(query.search.trim())}%`;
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
        desc(walletAccounts.id),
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
  query: Partial<AdminWalletEntriesQuery> = {},
): Promise<AdminPaginatedResponse<AdminWalletLedgerEntryDto>> {
  const limit = query.limit ?? 25;
  const offset = query.offset ?? 0;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(walletLedgerEntries)
      .where(eq(walletLedgerEntries.walletAccountId, walletAccountId)),
    db
      .select()
      .from(walletLedgerEntries)
      .where(eq(walletLedgerEntries.walletAccountId, walletAccountId))
      .orderBy(
        desc(walletLedgerEntries.createdAt),
        desc(walletLedgerEntries.id),
      )
      .limit(limit)
      .offset(offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map((e) => ({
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
    })),
    meta: {
      total,
      limit,
      offset,
      hasMore: offset + rows.length < total,
    },
  };
}

export async function listPayoutBankAccounts(
  query: Partial<AdminBankAccountsQuery> = {},
): Promise<AdminPaginatedResponse<AdminPayoutBankAccountDto>> {
  const limit = query.limit ?? 25;
  const offset = query.offset ?? 0;
  const conditions = [];
  if (query.status) {
    conditions.push(eq(payoutBankAccounts.verificationStatus, query.status));
  }
  if (query.search?.trim()) {
    const pattern = `%${escapeLikePattern(query.search.trim())}%`;
    conditions.push(
      or(
        ilike(payoutBankAccounts.ownerLabel, pattern),
        ilike(payoutBankAccounts.bankName, pattern),
        ilike(payoutBankAccounts.accountHolderName, pattern),
        ilike(payoutBankAccounts.accountNumberLast4, pattern),
      ),
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(payoutBankAccounts)
      .where(whereClause),
    // Explicit column projection: never load accountNumberEncrypted into list memory.
    db
      .select({
        id: payoutBankAccounts.id,
        ownerType: payoutBankAccounts.ownerType,
        ownerId: payoutBankAccounts.ownerId,
        ownerLabel: payoutBankAccounts.ownerLabel,
        bankCode: payoutBankAccounts.bankCode,
        bankName: payoutBankAccounts.bankName,
        accountNumberLast4: payoutBankAccounts.accountNumberLast4,
        accountHolderName: payoutBankAccounts.accountHolderName,
        verificationStatus: payoutBankAccounts.verificationStatus,
        rejectionReason: payoutBankAccounts.rejectionReason,
        verifiedAt: payoutBankAccounts.verifiedAt,
        createdAt: payoutBankAccounts.createdAt,
      })
      .from(payoutBankAccounts)
      .where(whereClause)
      .orderBy(desc(payoutBankAccounts.createdAt), desc(payoutBankAccounts.id))
      .limit(limit)
      .offset(offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map((b) => ({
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
    })),
    meta: {
      total,
      limit,
      offset,
      hasMore: offset + rows.length < total,
    },
  };
}

export async function verifyPayoutBankAccount(
  actor: AdminActorContext,
  bankAccountId: string,
  input: AdminVerifyBankAccountInput,
): Promise<AdminPayoutBankAccountDto> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        id: payoutBankAccounts.id,
        ownerType: payoutBankAccounts.ownerType,
        ownerId: payoutBankAccounts.ownerId,
        verificationStatus: payoutBankAccounts.verificationStatus,
      })
      .from(payoutBankAccounts)
      .where(eq(payoutBankAccounts.id, bankAccountId))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new HttpError(
        404,
        "BANK_ACCOUNT_NOT_FOUND",
        "Rekening bank mitra tidak ditemukan.",
      );
    }

    if (existing.ownerType === "author" && existing.ownerId === actor.id) {
      throw new HttpError(
        403,
        "SELF_BANK_VERIFY_FORBIDDEN",
        "Anda tidak dapat memverifikasi rekening bank milik akun Anda sendiri.",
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
      .returning({
        id: payoutBankAccounts.id,
        ownerType: payoutBankAccounts.ownerType,
        ownerId: payoutBankAccounts.ownerId,
        ownerLabel: payoutBankAccounts.ownerLabel,
        bankCode: payoutBankAccounts.bankCode,
        bankName: payoutBankAccounts.bankName,
        accountNumberLast4: payoutBankAccounts.accountNumberLast4,
        accountHolderName: payoutBankAccounts.accountHolderName,
        verificationStatus: payoutBankAccounts.verificationStatus,
        rejectionReason: payoutBankAccounts.rejectionReason,
        verifiedAt: payoutBankAccounts.verifiedAt,
        createdAt: payoutBankAccounts.createdAt,
      });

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
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action:
          input.status === "verified"
            ? "finance.bank.verify"
            : "finance.bank.reject",
        targetType: "payout_bank_account",
        targetId: updated.id,
        reason: input.reason,
        metadata: {
          previousStatus: existing.verificationStatus,
          nextStatus: updated.verificationStatus,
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
  query: Partial<AdminPayoutsQuery> = {},
): Promise<AdminPaginatedResponse<AdminPayoutDisbursementDto>> {
  const limit = query.limit ?? 25;
  const offset = query.offset ?? 0;

  const conditions = [];
  if (query.status) {
    conditions.push(eq(payoutDisbursements.status, query.status));
  }
  if (query.search?.trim()) {
    const pattern = `%${escapeLikePattern(query.search.trim())}%`;
    conditions.push(
      or(
        ilike(walletAccounts.ownerLabel, pattern),
        ilike(payoutBankAccounts.bankName, pattern),
        ilike(payoutBankAccounts.accountHolderName, pattern),
        ilike(payoutDisbursements.referenceNumber, pattern),
        sql`${payoutDisbursements.id}::text ILIKE ${pattern}`,
      ),
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(payoutDisbursements)
      .innerJoin(
        walletAccounts,
        eq(payoutDisbursements.walletAccountId, walletAccounts.id),
      )
      .innerJoin(
        payoutBankAccounts,
        eq(payoutDisbursements.bankAccountId, payoutBankAccounts.id),
      )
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
      .orderBy(
        desc(payoutDisbursements.createdAt),
        desc(payoutDisbursements.id),
      )
      .limit(limit)
      .offset(offset),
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
        requiresMakerChecker: payout.requiresMakerChecker,
        status: payout.status,
        executionMode: payout.executionMode,
        referenceNumber: payout.referenceNumber ?? null,
        gatewayTransactionId: payout.gatewayTransactionId ?? null,
        rejectionReason: payout.rejectionReason ?? null,
        requestedByUserId: payout.requestedByUserId ?? null,
        approvedByUserId: payout.approvedByUserId ?? null,
        processedByUserId: payout.processedByUserId ?? null,
        processingStartedAt: payout.processingStartedAt
          ? payout.processingStartedAt.toISOString()
          : null,
        processedAt: payout.processedAt
          ? payout.processedAt.toISOString()
          : null,
        createdAt: payout.createdAt.toISOString(),
      }),
    ),
    meta: {
      total,
      limit,
      offset,
      hasMore: offset + rows.length < total,
    },
  };
}

export async function exportPayoutDisbursementsCsv(
  query: Partial<AdminPayoutsQuery> = {},
): Promise<string> {
  const result = await listPayoutDisbursements({
    ...query,
    limit: 1000,
    offset: 0,
  });
  return buildCsvDocument(
    [
      "ID Pencairan",
      "Mitra",
      "Tipe Mitra",
      "Bank",
      "4 Digit Akhir",
      "Pemilik Rekening",
      "Nominal (IDR)",
      "Biaya Transfer (IDR)",
      "Maker-Checker",
      "Status",
      "Mode Eksekusi",
      "Nomor Referensi",
      "Waktu Diproses",
      "Waktu Pengajuan",
    ],
    result.data.map((row) => [
      row.id,
      row.walletOwnerLabel ?? row.walletAccountId,
      row.walletOwnerType,
      row.bankName,
      row.accountNumberLast4,
      row.accountHolderName,
      row.amountIdr,
      row.transferFeeIdr,
      row.requiresMakerChecker ? "Ya" : "Tidak",
      row.status,
      row.executionMode,
      row.referenceNumber ?? "",
      row.processedAt ?? "",
      row.createdAt,
    ]),
  );
}

export async function processPayoutDisbursement(
  actor: AdminActorContext,
  disbursementId: string,
  input: AdminProcessPayoutInput,
) {
  const config = await getActiveEconomicConfig();

  if (input.action === "recover_failed") {
    return db.transaction(async (tx) => {
      const [payout] = await tx
        .select()
        .from(payoutDisbursements)
        .where(eq(payoutDisbursements.id, disbursementId))
        .for("update")
        .limit(1);

      if (!payout) {
        throw new HttpError(
          404,
          "PAYOUT_NOT_FOUND",
          "Pengajuan pencairan dana tidak ditemukan.",
        );
      }
      if (payout.status !== "processing") {
        throw new HttpError(
          409,
          "PAYOUT_NOT_PROCESSING",
          "Pemulihan hanya berlaku untuk pencairan yang terjebak di status sedang diproses.",
        );
      }

      const nextStatus = payout.approvedByUserId ? "approved" : "pending";
      await tx
        .update(payoutDisbursements)
        .set({
          status: nextStatus,
          processingStartedAt: null,
        })
        .where(
          and(
            eq(payoutDisbursements.id, disbursementId),
            eq(payoutDisbursements.status, "processing"),
          ),
        );

      await recordAdminAudit(
        {
          actorUserId: actor.id,
          actorName: actor.name ?? null,
          actorEmail: actor.email ?? null,
          actorRole: actor.role,
          action: "finance.payout.recover",
          targetType: "payout_disbursement",
          targetId: disbursementId,
          reason: input.reason,
          metadata: {
            previousStatus: "processing",
            restoredStatus: nextStatus,
            amountIdr: payout.amountIdr,
          },
          reqId: actor.reqId ?? null,
          ipAddress: actor.ipAddress ?? null,
        },
        tx,
      );

      return { id: disbursementId, status: nextStatus };
    });
  }

  if (input.action !== "complete") {
    return db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          payout: payoutDisbursements,
          bankVerificationStatus: payoutBankAccounts.verificationStatus,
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

      const { payout, bankVerificationStatus } = row;

      if (payout.requestedByUserId && payout.requestedByUserId === actor.id) {
        throw new HttpError(
          403,
          "SELF_PAYOUT_FORBIDDEN",
          "Anda tidak dapat menyetujui atau menolak pengajuan pencairan dana yang Anda ajukan sendiri.",
        );
      }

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
        if (bankVerificationStatus !== "verified") {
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
            actorName: actor.name ?? null,
            actorEmail: actor.email ?? null,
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
        idempotencyKey: `payout_reject:hold_debit:${disbursementId}`,
        note: `WD ditolak: ${input.reason}`,
      });

      await recordWalletEntry(tx, {
        walletAccountId: payout.walletAccountId,
        bucket: "available_balance",
        entryType: "payout_rejected",
        amountIdr: payout.amountIdr,
        referenceType: "payout_disbursement",
        referenceId: disbursementId,
        idempotencyKey: `payout_reject:avail_credit:${disbursementId}`,
        note: "Pengembalian saldo dari WD yang ditolak",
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
          actorName: actor.name ?? null,
          actorEmail: actor.email ?? null,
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

  // Phase 1 DB transaction: validate rules, check duplicate reference, and claim `processing`.
  const gateway = getActivePayoutGateway();
  const normalizedRef = input.referenceNumber?.trim() || null;

  const claimed = await db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        payout: payoutDisbursements,
        bank: {
          id: payoutBankAccounts.id,
          bankCode: payoutBankAccounts.bankCode,
          bankName: payoutBankAccounts.bankName,
          accountNumberEncrypted: payoutBankAccounts.accountNumberEncrypted,
          accountNumberLast4: payoutBankAccounts.accountNumberLast4,
          accountHolderName: payoutBankAccounts.accountHolderName,
          verificationStatus: payoutBankAccounts.verificationStatus,
        },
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
    if (payout.requestedByUserId && payout.requestedByUserId === actor.id) {
      throw new HttpError(
        403,
        "SELF_PAYOUT_FORBIDDEN",
        "Anda tidak dapat mengeksekusi transfer untuk pengajuan WD yang Anda ajukan sendiri.",
      );
    }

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

    const effectiveTransferFee = input.transferFeeIdr ?? payout.transferFeeIdr;
    if (effectiveTransferFee < 0 || effectiveTransferFee >= payout.amountIdr) {
      throw new HttpError(
        400,
        "INVALID_TRANSFER_FEE",
        "Biaya transfer harus lebih kecil dari nominal pencairan.",
      );
    }

    if (normalizedRef) {
      const [dupRef] = await tx
        .select({ id: payoutDisbursements.id })
        .from(payoutDisbursements)
        .where(
          and(
            eq(payoutDisbursements.referenceNumber, normalizedRef),
            ne(payoutDisbursements.id, disbursementId),
          ),
        )
        .limit(1);
      if (dupRef) {
        throw new HttpError(
          409,
          "DUPLICATE_REFERENCE_NUMBER",
          `Nomor referensi transfer ${normalizedRef} sudah pernah digunakan pada pencairan lain.`,
        );
      }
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

    // Anti-smurfing + snapshot Maker-Checker enforcement:
    // Require 2-actor approval if snapshot flag was set, single amount >= threshold,
    // or cumulative 24h WDs on the same wallet reach the threshold.
    const dayAgo = new Date(Date.now() - DAY_MS);
    const [recent24h] = await tx
      .select({
        total: sql<number>`COALESCE(SUM(${payoutDisbursements.amountIdr}), 0)::int`,
      })
      .from(payoutDisbursements)
      .where(
        and(
          eq(payoutDisbursements.walletAccountId, payout.walletAccountId),
          ne(payoutDisbursements.id, disbursementId),
          inArray(payoutDisbursements.status, [
            "approved",
            "processing",
            "completed",
          ]),
          gte(payoutDisbursements.createdAt, dayAgo),
        ),
      );
    const cumulative24hIdr = (recent24h?.total ?? 0) + payout.amountIdr;

    const requiresMakerChecker =
      payout.requiresMakerChecker ||
      payout.amountIdr >= config.makerCheckerThresholdIdr ||
      cumulative24hIdr >= config.makerCheckerThresholdIdr;

    if (requiresMakerChecker) {
      if (payout.status !== "approved" || !payout.approvedByUserId) {
        throw new HttpError(
          400,
          "MAKER_CHECKER_APPROVAL_REQUIRED",
          "Nominal di atas ambang Maker-Checker (termasuk akumulasi 24 jam) wajib disetujui terlebih dahulu.",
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
      .set({
        status: "processing",
        requiresMakerChecker,
        transferFeeIdr: effectiveTransferFee,
        processingStartedAt: new Date(),
      })
      .where(eq(payoutDisbursements.id, disbursementId));

    const decryptedAccountNumber =
      gateway.mode !== "manual_ref" &&
      isEncryptedBankAccountNumber(bank.accountNumberEncrypted)
        ? decryptBankAccountNumber(bank.accountNumberEncrypted)
        : undefined;

    return {
      payout,
      bank: {
        bankCode: bank.bankCode,
        bankName: bank.bankName,
        accountNumber: decryptedAccountNumber,
        accountNumberLast4: bank.accountNumberLast4,
        accountHolderName: bank.accountHolderName,
      },
      effectiveTransferFee,
      previousStatus,
    };
  });

  // Phase 2: External gateway I/O outside any DB lock.
  let dispatchResult;
  try {
    dispatchResult = await gateway.dispatch({
      disbursementId,
      amountIdr: claimed.payout.amountIdr,
      transferFeeIdr: claimed.effectiveTransferFee,
      bankCode: claimed.bank.bankCode,
      bankName: claimed.bank.bankName,
      accountNumber: claimed.bank.accountNumber,
      accountNumberLast4: claimed.bank.accountNumberLast4,
      accountHolderName: claimed.bank.accountHolderName,
      referenceNumber: normalizedRef,
    });
  } catch (err) {
    await db
      .update(payoutDisbursements)
      .set({ status: claimed.previousStatus, processingStartedAt: null })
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

  // Phase 3 DB transaction: settle ledger & finalize payout status strictly from `processing`.
  try {
    return await db.transaction(async (tx) => {
      const [current] = await tx
        .select({
          id: payoutDisbursements.id,
          status: payoutDisbursements.status,
          amountIdr: payoutDisbursements.amountIdr,
          walletAccountId: payoutDisbursements.walletAccountId,
        })
        .from(payoutDisbursements)
        .where(
          and(
            eq(payoutDisbursements.id, disbursementId),
            eq(payoutDisbursements.status, "processing"),
          ),
        )
        .for("update")
        .limit(1);

      if (!current) {
        throw new HttpError(
          409,
          "PAYOUT_STATE_CONFLICT",
          "Status pencairan berubah saat penyelesaian berlangsung.",
        );
      }

      const lockedWallet = await lockWalletAccountForUpdate(
        tx,
        current.walletAccountId,
      );
      if (lockedWallet.heldForPayoutIdr < current.amountIdr) {
        throw new HttpError(
          409,
          "INSUFFICIENT_HELD_BALANCE",
          "Saldo tertahan WD tidak mencukupi saat penyelesaian.",
        );
      }

      await recordWalletEntry(tx, {
        walletAccountId: current.walletAccountId,
        bucket: "held_for_payout",
        entryType: "payout_settled",
        amountIdr: -current.amountIdr,
        referenceType: "payout_disbursement",
        referenceId: disbursementId,
        idempotencyKey: `payout_settled:hold_debit:${disbursementId}`,
        note: `Transfer selesai (${dispatchResult.referenceNumber})`,
      });

      await tx
        .update(payoutDisbursements)
        .set({
          status: "completed",
          executionMode: dispatchResult.executionMode,
          referenceNumber: dispatchResult.referenceNumber,
          gatewayTransactionId: dispatchResult.gatewayTransactionId ?? null,
          transferFeeIdr: claimed.effectiveTransferFee,
          processedByUserId: actor.id,
          processedAt: dispatchResult.completedAt,
        })
        .where(
          and(
            eq(payoutDisbursements.id, disbursementId),
            eq(payoutDisbursements.status, "processing"),
          ),
        );

      await recordAdminAudit(
        {
          actorUserId: actor.id,
          actorName: actor.name ?? null,
          actorEmail: actor.email ?? null,
          actorRole: actor.role,
          action: "finance.payout.complete",
          targetType: "payout_disbursement",
          targetId: disbursementId,
          reason: input.reason,
          metadata: {
            amountIdr: current.amountIdr,
            transferFeeIdr: claimed.effectiveTransferFee,
            netTransferredIdr: current.amountIdr - claimed.effectiveTransferFee,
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
  } catch (error) {
    if (isPgUniqueViolation(error)) {
      await db
        .update(payoutDisbursements)
        .set({ status: claimed.previousStatus, processingStartedAt: null })
        .where(
          and(
            eq(payoutDisbursements.id, disbursementId),
            eq(payoutDisbursements.status, "processing"),
          ),
        );
      throw new HttpError(
        409,
        "DUPLICATE_REFERENCE_NUMBER",
        "Nomor referensi transfer sudah digunakan pada pencairan lain.",
      );
    }
    throw error;
  }
}
