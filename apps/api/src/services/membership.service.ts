import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gt, isNotNull, isNull, ne } from "drizzle-orm";
import type {
  MembershipCheckoutInput,
  MembershipOrderDto,
  MembershipPlanDto,
  MembershipRecipientDto,
  MembershipSummaryDto,
} from "@starter/shared/validators/membership";
import { env } from "../config/env";
import { db } from "../db";
import {
  books,
  communityCalendars,
  communityWalletLedgers,
  membershipAdjustments,
  membershipOrders,
  membershipPaymentEvents,
  membershipReminders,
  memberships,
  user,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import { incrementAnalyticsRollup } from "./analytics-rollup.service";
import { resolveCommunityAffiliateAttribution } from "./books.service";
import {
  createMidtransGateway,
  type VerifiedPayment,
} from "./membership-payment";
import {
  getMembershipStatus,
  membershipExpiresAt,
  membershipPlans,
  membershipTaxBreakdown,
  nextOrderStatus,
} from "./membership-policy";

const DAY_MS = 24 * 60 * 60 * 1000;
const CHECKOUT_WINDOW_MS = 10 * 60 * 1000;
const CHECKOUT_LIMIT = 6;
type Order = typeof membershipOrders.$inferSelect;
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function listMembershipPlans(): MembershipPlanDto[] {
  const rate = env.membershipTaxRateBps;
  return membershipPlans.map(({ subtotalIdr, ...plan }) => {
    const tax =
      rate === null ? null : membershipTaxBreakdown(subtotalIdr, rate);
    return { ...plan, priceIdr: subtotalIdr + (tax?.taxIdr ?? 0), tax };
  });
}

function requireTaxRate() {
  const rate = env.membershipTaxRateBps;
  if (rate === null) {
    throw new HttpError(
      503,
      "PAYMENT_UNAVAILABLE",
      "Perhitungan pajak pembayaran belum tersedia.",
    );
  }
  return rate;
}

function legacyTaxSnapshot(totalIdr: number) {
  // Orders created before tax snapshots already have a fixed gross amount.
  const taxRateBps = requireTaxRate();
  const taxIdr = Math.round((totalIdr * taxRateBps) / (10_000 + taxRateBps));
  return { subtotalIdr: totalIdr - taxIdr, taxIdr, taxRateBps };
}

export function membershipGateway() {
  if (!env.MIDTRANS_SERVER_KEY) {
    throw new HttpError(
      503,
      "PAYMENT_UNAVAILABLE",
      "Pembayaran QRIS belum tersedia.",
    );
  }
  return createMidtransGateway({
    key: env.MIDTRANS_SERVER_KEY,
    mode: env.MIDTRANS_ENV,
    webUrl: env.WEB_URL,
  });
}

function toOrder(order: Order): MembershipOrderDto {
  const awaitingPayment =
    order.status === "pending" || order.status === "failed";
  const linkExpired =
    awaitingPayment &&
    Boolean(
      order.checkoutCreatedAt &&
      Date.now() - order.checkoutCreatedAt.getTime() >= DAY_MS,
    );
  return {
    id: order.id,
    planId: order.planId,
    months: order.months,
    priceIdr: order.priceIdr,
    tax:
      order.subtotalIdr === null ||
      order.taxIdr === null ||
      order.taxRateBps === null
        ? null
        : {
            subtotalIdr: order.subtotalIdr,
            taxIdr: order.taxIdr,
            rateBps: order.taxRateBps,
          },
    status: linkExpired ? "expired" : order.status,
    accessRevoked:
      order.buyerId === order.beneficiaryId && order.accessRevokedAt !== null,
    recipientUsername: order.recipientUsername,
    bookSlug: order.bookSlug,
    checkoutUrl: awaitingPayment && !linkExpired ? order.checkoutUrl : null,
    createdAt: order.createdAt.toISOString(),
    paidAt: order.paidAt?.toISOString() ?? null,
  };
}

export async function getActiveMembership(userId: string, now = new Date()) {
  const [membership] = await db
    .select({ expiresAt: memberships.expiresAt })
    .from(memberships)
    .where(
      and(
        eq(memberships.userId, userId),
        gt(memberships.expiresAt, now),
        isNull(memberships.canceledAt),
      ),
    );
  return membership ?? null;
}

export async function getMembershipSummary(
  userId: string,
  connection: typeof db | Transaction = db,
): Promise<MembershipSummaryDto> {
  const [account] = await connection
    .select({
      username: user.username,
      expiresAt: memberships.expiresAt,
      canceledAt: memberships.canceledAt,
      reminderEmailsEnabled: user.membershipReminderEmails,
    })
    .from(user)
    .leftJoin(memberships, eq(memberships.userId, user.id))
    .where(eq(user.id, userId));
  const expiresAt = account?.expiresAt ?? null;
  return {
    username: account?.username ?? null,
    expiresAt: expiresAt?.toISOString() ?? null,
    status: account?.canceledAt
      ? "canceled"
      : getMembershipStatus(expiresAt, new Date()),
    checkoutAvailable: Boolean(env.MIDTRANS_SERVER_KEY),
    reminderEmailsEnabled: account?.reminderEmailsEnabled ?? true,
  };
}

export async function cancelMembership(
  userId: string,
  expectedExpiry: Date,
): Promise<MembershipSummaryDto> {
  return db.transaction(async (tx) => {
    // Payment reconciliation and reminder delivery take the same beneficiary lock.
    await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, userId))
      .for("no key update");
    const now = new Date();
    const [current] = await tx
      .select({ expiresAt: memberships.expiresAt })
      .from(memberships)
      .where(
        and(
          eq(memberships.userId, userId),
          gt(memberships.expiresAt, now),
          isNull(memberships.canceledAt),
        ),
      );
    if (!current) return getMembershipSummary(userId, tx);
    if (current.expiresAt.getTime() !== expectedExpiry.getTime()) {
      throw new HttpError(
        409,
        "MEMBERSHIP_CHANGED",
        "Masa aktif Nakama berubah. Buka konfirmasi baru untuk membatalkan.",
      );
    }

    await tx
      .update(memberships)
      .set({ expiresAt: now, canceledAt: now })
      .where(eq(memberships.userId, userId));
    await tx
      .update(membershipOrders)
      .set({ accessRevokedAt: now })
      .where(
        and(
          eq(membershipOrders.beneficiaryId, userId),
          eq(membershipOrders.status, "paid"),
          isNull(membershipOrders.accessRevokedAt),
        ),
      );
    await cancelPendingReminders(tx, userId, now);
    return getMembershipSummary(userId, tx);
  });
}

export async function setMembershipReminderEmails(
  userId: string,
  enabled: boolean,
) {
  await db
    .update(user)
    .set({ membershipReminderEmails: enabled })
    .where(eq(user.id, userId));
  return getMembershipSummary(userId);
}

export async function setMembershipUsername(userId: string, username: string) {
  try {
    const [updated] = await db
      .update(user)
      .set({ username })
      .where(eq(user.id, userId))
      .returning({ username: user.username });
    if (updated) return { username: updated.username ?? username };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.cause as { code?: string } | undefined)?.code === "23505"
    ) {
      throw new HttpError(409, "USERNAME_TAKEN", "Username sudah digunakan.");
    }
    throw error;
  }
  throw new HttpError(404, "USER_NOT_FOUND", "Akun pengguna tidak ditemukan.");
}

async function findRecipient(
  connection: typeof db | Transaction,
  payerId: string,
  username: string,
) {
  const [recipient] = await connection
    .select({ id: user.id, displayName: user.name })
    .from(user)
    .where(and(eq(user.username, username), ne(user.id, payerId)));
  if (!recipient)
    throw new HttpError(
      404,
      "RECIPIENT_NOT_FOUND",
      "Username penerima tidak ditemukan.",
    );
  return recipient;
}

export async function getMembershipRecipient(
  userId: string,
  username: string,
): Promise<MembershipRecipientDto> {
  const recipient = await findRecipient(db, userId, username);
  return { username, displayName: recipient.displayName };
}

async function reserveOrder(buyerId: string, input: MembershipCheckoutInput) {
  return db.transaction(async (tx) => {
    await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, buyerId))
      .for("no key update");
    const [existing] = await tx
      .select()
      .from(membershipOrders)
      .where(
        and(
          eq(membershipOrders.buyerId, buyerId),
          eq(membershipOrders.requestId, input.requestId),
        ),
      );
    if (existing) {
      if (
        existing.planId !== input.planId ||
        existing.recipientUsername !== (input.recipientUsername ?? null) ||
        existing.bookSlug !== (input.bookSlug ?? null)
      ) {
        throw new HttpError(
          409,
          "CHECKOUT_CONFLICT",
          "Pilihan pesanan berubah. Buat pesanan baru.",
        );
      }
      return existing.id;
    }

    const recent = await tx
      .select({ id: membershipOrders.id })
      .from(membershipOrders)
      .where(
        and(
          eq(membershipOrders.buyerId, buyerId),
          gt(
            membershipOrders.createdAt,
            new Date(Date.now() - CHECKOUT_WINDOW_MS),
          ),
        ),
      )
      .limit(CHECKOUT_LIMIT);
    if (recent.length >= CHECKOUT_LIMIT) {
      throw new HttpError(
        429,
        "CHECKOUT_RATE_LIMIT",
        "Terlalu banyak percobaan pembayaran. Coba lagi nanti.",
      );
    }

    const plan = membershipPlans.find((entry) => entry.id === input.planId);
    if (!plan)
      throw new HttpError(
        404,
        "PLAN_NOT_FOUND",
        "Paket Nakama tidak ditemukan.",
      );
    if (input.bookSlug) {
      const [book] = await tx
        .select({ id: books.id })
        .from(books)
        .where(eq(books.slug, input.bookSlug));
      if (!book)
        throw new HttpError(404, "BOOK_NOT_FOUND", "Buku tidak ditemukan.");
    }
    const recipient = input.recipientUsername
      ? await findRecipient(tx, buyerId, input.recipientUsername)
      : null;
    const tax = membershipTaxBreakdown(plan.subtotalIdr, requireTaxRate());

    let affiliateCalendarId = input.affiliateCalendarId ?? null;
    if (!affiliateCalendarId && input.affiliateCalendarSlug) {
      const [cal] = await tx
        .select({ id: communityCalendars.id })
        .from(communityCalendars)
        .where(eq(communityCalendars.slug, input.affiliateCalendarSlug))
        .limit(1);
      if (cal) affiliateCalendarId = cal.id;
    }
    if (!affiliateCalendarId) {
      affiliateCalendarId = await resolveCommunityAffiliateAttribution(buyerId);
    }

    const [order] = await tx
      .insert(membershipOrders)
      .values({
        buyerId,
        beneficiaryId: recipient?.id ?? buyerId,
        recipientUsername: input.recipientUsername,
        bookSlug: input.bookSlug,
        requestId: input.requestId,
        planId: plan.id,
        months: plan.months,
        priceIdr: tax.subtotalIdr + tax.taxIdr,
        subtotalIdr: tax.subtotalIdr,
        taxIdr: tax.taxIdr,
        taxRateBps: tax.rateBps,
        affiliateCalendarId,
      })
      .returning({ id: membershipOrders.id });
    return order.id;
  });
}

export async function startMembershipCheckout(
  buyerId: string,
  input: MembershipCheckoutInput,
) {
  const gateway = membershipGateway();
  const orderId = await reserveOrder(buyerId, input);
  return db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(membershipOrders)
      .where(
        and(
          eq(membershipOrders.id, orderId),
          eq(membershipOrders.buyerId, buyerId),
        ),
      )
      .for("update");
    if (!order)
      throw new HttpError(404, "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.");
    if (order.checkoutUrl || order.status !== "pending") return toOrder(order);

    // Recreating a Snap token invalidates the previous token for this order.
    const tax =
      order.subtotalIdr === null ||
      order.taxIdr === null ||
      order.taxRateBps === null
        ? legacyTaxSnapshot(order.priceIdr)
        : {
            subtotalIdr: order.subtotalIdr,
            taxIdr: order.taxIdr,
            taxRateBps: order.taxRateBps,
          };
    const checkoutUrl = await gateway.createCheckout({ ...order, ...tax });
    const [updated] = await tx
      .update(membershipOrders)
      .set({
        ...tax,
        checkoutUrl,
        checkoutCreatedAt: new Date(),
      })
      .where(eq(membershipOrders.id, orderId))
      .returning();
    return toOrder(updated);
  });
}

export async function listMembershipOrders(buyerId: string) {
  const orders = await db
    .select()
    .from(membershipOrders)
    .where(eq(membershipOrders.buyerId, buyerId))
    .orderBy(desc(membershipOrders.createdAt))
    .limit(50);
  return orders.map(toOrder);
}

export async function getMembershipOrder(buyerId: string, orderId: string) {
  const [order] = await db
    .select()
    .from(membershipOrders)
    .where(
      and(
        eq(membershipOrders.id, orderId),
        eq(membershipOrders.buyerId, buyerId),
      ),
    );
  if (!order)
    throw new HttpError(404, "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.");
  return toOrder(order);
}

export async function membershipOrderExists(orderId: string) {
  const [order] = await db
    .select({ id: membershipOrders.id })
    .from(membershipOrders)
    .where(eq(membershipOrders.id, orderId));
  return Boolean(order);
}

async function cancelPendingReminders(
  tx: Transaction,
  userId: string,
  now: Date,
  keepExpiry?: Date | null,
) {
  await tx
    .update(membershipReminders)
    .set({ canceledAt: now })
    .where(
      and(
        eq(membershipReminders.userId, userId),
        isNull(membershipReminders.sentAt),
        isNull(membershipReminders.canceledAt),
        keepExpiry ? ne(membershipReminders.expiresAt, keepExpiry) : undefined,
      ),
    );
}

export async function computePaidMembershipExpiresAt(
  tx: Transaction,
  userId: string,
): Promise<Date | null> {
  const orders = await tx
    .select({
      months: membershipOrders.months,
      paidAt: membershipOrders.paidAt,
    })
    .from(membershipOrders)
    .where(
      and(
        eq(membershipOrders.beneficiaryId, userId),
        eq(membershipOrders.status, "paid"),
        isNotNull(membershipOrders.paidAt),
        isNull(membershipOrders.accessRevokedAt),
      ),
    )
    .orderBy(asc(membershipOrders.paidAt), asc(membershipOrders.id));

  return membershipExpiresAt(
    orders.flatMap(({ months, paidAt }) =>
      paidAt ? [{ months, paidAt }] : [],
    ),
  );
}

export async function recalculateMembershipEntitlement(
  tx: Transaction,
  userId: string,
  options: { now?: Date; keepCanceledRow?: boolean } = {},
): Promise<{
  expiresAt: Date | null;
  paidExpiresAt: Date | null;
  complimentaryDaysBalance: number;
  isNakamaActive: boolean;
}> {
  const now = options.now ?? new Date();
  const [orders, adjustments] = await Promise.all([
    tx
      .select({
        id: membershipOrders.id,
        months: membershipOrders.months,
        paidAt: membershipOrders.paidAt,
      })
      .from(membershipOrders)
      .where(
        and(
          eq(membershipOrders.beneficiaryId, userId),
          eq(membershipOrders.status, "paid"),
          isNotNull(membershipOrders.paidAt),
          isNull(membershipOrders.accessRevokedAt),
        ),
      )
      .orderBy(asc(membershipOrders.paidAt), asc(membershipOrders.id)),
    tx
      .select({
        id: membershipAdjustments.id,
        days: membershipAdjustments.days,
        grantedAt: membershipAdjustments.grantedAt,
      })
      .from(membershipAdjustments)
      .where(
        and(
          eq(membershipAdjustments.userId, userId),
          isNull(membershipAdjustments.revokedAt),
        ),
      )
      .orderBy(
        asc(membershipAdjustments.grantedAt),
        asc(membershipAdjustments.id),
      ),
  ]);

  const paidOrders = orders.flatMap(({ id, months, paidAt }) =>
    paidAt ? [{ id, months, paidAt }] : [],
  );
  const paidExpiresAt = membershipExpiresAt(paidOrders);

  type TimelineEvent =
    | { kind: "paid"; at: Date; id: string; months: number }
    | { kind: "comp"; at: Date; id: string; days: number };

  const events: TimelineEvent[] = [
    ...paidOrders.map((o) => ({
      kind: "paid" as const,
      at: o.paidAt,
      id: o.id,
      months: o.months,
    })),
    ...adjustments.map((a) => ({
      kind: "comp" as const,
      at: a.grantedAt,
      id: a.id,
      days: a.days,
    })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime() || a.id.localeCompare(b.id));

  let expiresAt: Date | null = null;
  for (const ev of events) {
    const start: Date = expiresAt && expiresAt > ev.at ? expiresAt : ev.at;
    if (ev.kind === "paid") {
      expiresAt = membershipExpiresAt([{ paidAt: start, months: ev.months }]);
    } else {
      expiresAt = new Date(start.getTime() + ev.days * DAY_MS);
    }
  }

  const floor = paidExpiresAt && paidExpiresAt > now ? paidExpiresAt : now;
  const complimentaryDaysBalance =
    expiresAt && expiresAt > floor
      ? Math.ceil((expiresAt.getTime() - floor.getTime()) / DAY_MS)
      : 0;

  await cancelPendingReminders(tx, userId, now, expiresAt);

  if (!expiresAt) {
    if (options.keepCanceledRow) {
      const [existing] = await tx
        .select({
          userId: memberships.userId,
          expiresAt: memberships.expiresAt,
        })
        .from(memberships)
        .where(eq(memberships.userId, userId))
        .limit(1);
      if (existing) {
        const clamped =
          existing.expiresAt.getTime() < now.getTime()
            ? existing.expiresAt
            : now;
        await tx
          .update(memberships)
          .set({ canceledAt: now, expiresAt: clamped })
          .where(eq(memberships.userId, userId));
      }
    } else {
      await tx
        .delete(memberships)
        .where(
          and(eq(memberships.userId, userId), isNull(memberships.canceledAt)),
        );
    }
    return {
      expiresAt: null,
      paidExpiresAt,
      complimentaryDaysBalance: 0,
      isNakamaActive: false,
    };
  }

  await tx
    .insert(memberships)
    .values({ userId, expiresAt, canceledAt: null })
    .onConflictDoUpdate({
      target: memberships.userId,
      set: { expiresAt, canceledAt: null },
    });

  if (expiresAt > now) {
    await tx
      .insert(membershipReminders)
      .values([
        {
          userId,
          expiresAt,
          kind: "expiring",
          dueAt: new Date(expiresAt.getTime() - 7 * DAY_MS),
        },
        { userId, expiresAt, kind: "expired", dueAt: expiresAt },
      ])
      .onConflictDoUpdate({
        target: [
          membershipReminders.userId,
          membershipReminders.expiresAt,
          membershipReminders.kind,
        ],
        set: { canceledAt: null },
      });
  }

  return {
    expiresAt,
    paidExpiresAt,
    complimentaryDaysBalance,
    isNakamaActive: expiresAt.getTime() > now.getTime(),
  };
}

async function refreshEntitlement(tx: Transaction, userId: string) {
  await recalculateMembershipEntitlement(tx, userId);
}

export async function reconcileMembershipPayment(payment: VerifiedPayment) {
  await db.transaction(async (tx) => {
    const [reference] = await tx
      .select({ beneficiaryId: membershipOrders.beneficiaryId })
      .from(membershipOrders)
      .where(eq(membershipOrders.id, payment.orderId));
    if (!reference) return;

    // Serialize grants, refunds, and reminder checks for the same beneficiary.
    if (reference.beneficiaryId) {
      await tx
        .select({ id: user.id })
        .from(user)
        .where(eq(user.id, reference.beneficiaryId))
        .for("no key update");
    }
    const [order] = await tx
      .select()
      .from(membershipOrders)
      .where(eq(membershipOrders.id, payment.orderId))
      .for("update");
    if (!order) return;
    if (
      order.priceIdr !== payment.priceIdr ||
      order.currency !== payment.currency
    ) {
      throw new HttpError(
        409,
        "PAYMENT_AMOUNT_MISMATCH",
        "Nominal pembayaran tidak cocok dengan pesanan.",
      );
    }
    if (
      order.paidTransactionId &&
      order.paidTransactionId !== payment.transactionId
    ) {
      return;
    }

    const [event] = await tx
      .insert(membershipPaymentEvents)
      .values({
        orderId: order.id,
        transactionId: payment.transactionId,
        status: payment.status,
      })
      .onConflictDoNothing()
      .returning({ orderId: membershipPaymentEvents.orderId });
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
    await tx
      .update(membershipOrders)
      .set({
        status,
        paidAt,
        paidTransactionId: changedToPaid
          ? payment.transactionId
          : order.paidTransactionId,
      })
      .where(eq(membershipOrders.id, order.id));

    if (order.beneficiaryId && (changedToPaid || status === "refunded")) {
      await refreshEntitlement(tx, order.beneficiaryId);
    }

    // Idempotent 10% community affiliate commission on paid Nakama membership
    if (order.affiliateCalendarId && changedToPaid) {
      const [existingLedger] = await tx
        .select({ id: communityWalletLedgers.id })
        .from(communityWalletLedgers)
        .where(
          and(
            eq(communityWalletLedgers.calendarId, order.affiliateCalendarId),
            eq(communityWalletLedgers.entryType, "affiliate_nakama"),
            eq(communityWalletLedgers.sourceOrderId, order.id),
          ),
        )
        .limit(1);

      if (!existingLedger) {
        const commissionIdr = Math.round(order.priceIdr * 0.1);
        if (commissionIdr > 0) {
          await tx.insert(communityWalletLedgers).values({
            calendarId: order.affiliateCalendarId,
            entryType: "affiliate_nakama",
            amountIdr: commissionIdr,
            sourceOrderId: order.id,
            description: "Komisi afiliasi langganan Nakama",
          });
          await incrementAnalyticsRollup(tx, {
            entityType: "community",
            entityId: order.affiliateCalendarId,
            revenueNetIdr: commissionIdr,
          });
        }
      }
    }
  });
}

export async function confirmMembershipOrder(
  orderId: string,
  transactionId = "manual-" + randomUUID(),
) {
  const [order] = await db
    .select()
    .from(membershipOrders)
    .where(eq(membershipOrders.id, orderId));
  if (!order) {
    throw new HttpError(404, "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.");
  }
  await reconcileMembershipPayment({
    orderId: order.id,
    transactionId,
    priceIdr: order.priceIdr,
    currency: "IDR",
    status: "paid",
    paidAt: new Date(),
  });
}
