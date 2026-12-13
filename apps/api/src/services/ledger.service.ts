import { and, eq, gt, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import type { AdminCashReconciliationDto } from "@starter/shared/types";
import { db } from "../db";
import {
  affiliateCampaigns,
  payoutBankAccounts,
  payoutDisbursements,
  walletAccounts,
  walletLedgerEntries,
  type WalletBucket,
  type WalletEntryType,
  type WalletOwnerType,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import { logger } from "../lib/logger";
import { recordAdminAudit } from "./admin-audit.service";

export type DbOrTx = Pick<
  typeof db,
  "select" | "insert" | "update" | "delete" | "execute"
>;

export async function ensureWalletAccount(
  tx: DbOrTx,
  input: {
    ownerType: WalletOwnerType;
    ownerId: string;
    ownerLabel?: string | null;
  },
) {
  const [existing] = await tx
    .select()
    .from(walletAccounts)
    .where(
      and(
        eq(walletAccounts.ownerType, input.ownerType),
        eq(walletAccounts.ownerId, input.ownerId),
      ),
    )
    .limit(1);

  if (existing) {
    if (input.ownerLabel && existing.ownerLabel !== input.ownerLabel) {
      const [updated] = await tx
        .update(walletAccounts)
        .set({ ownerLabel: input.ownerLabel })
        .where(eq(walletAccounts.id, existing.id))
        .returning();
      return updated ?? existing;
    }
    return existing;
  }

  const [created] = await tx
    .insert(walletAccounts)
    .values({
      ownerType: input.ownerType,
      ownerId: input.ownerId,
      ownerLabel: input.ownerLabel ?? null,
    })
    .onConflictDoNothing()
    .returning();

  if (created) return created;

  const [refetched] = await tx
    .select()
    .from(walletAccounts)
    .where(
      and(
        eq(walletAccounts.ownerType, input.ownerType),
        eq(walletAccounts.ownerId, input.ownerId),
      ),
    )
    .limit(1);

  if (!refetched) {
    throw new HttpError(500, "WALLET_INIT_FAILED", "Gagal menyiapkan dompet.");
  }
  return refetched;
}

export async function recordWalletEntry(
  tx: DbOrTx,
  input: {
    walletAccountId: string;
    bucket: WalletBucket;
    entryType: WalletEntryType;
    amountIdr: number;
    referenceType: string;
    referenceId: string;
    idempotencyKey?: string | null;
    note?: string | null;
    releaseEligibleAt?: Date | null;
  },
) {
  const values = {
    walletAccountId: input.walletAccountId,
    bucket: input.bucket,
    entryType: input.entryType,
    amountIdr: input.amountIdr,
    referenceType: input.referenceType,
    referenceId: input.referenceId,
    idempotencyKey: input.idempotencyKey ?? null,
    note: input.note ?? null,
    releaseEligibleAt: input.releaseEligibleAt ?? null,
  };

  let entry: typeof walletLedgerEntries.$inferSelect | undefined;
  if (input.idempotencyKey) {
    const [inserted] = await tx
      .insert(walletLedgerEntries)
      .values(values)
      .onConflictDoNothing()
      .returning();

    if (!inserted) {
      const [existing] = await tx
        .select()
        .from(walletLedgerEntries)
        .where(eq(walletLedgerEntries.idempotencyKey, input.idempotencyKey))
        .limit(1);
      return existing;
    }
    entry = inserted;
  } else {
    const [inserted] = await tx
      .insert(walletLedgerEntries)
      .values(values)
      .returning();
    entry = inserted;
  }

  if (!entry) return undefined;

  if (input.bucket === "pending_escrow") {
    await tx
      .update(walletAccounts)
      .set({
        pendingEscrowIdr: sql`${walletAccounts.pendingEscrowIdr} + ${input.amountIdr}`,
      })
      .where(eq(walletAccounts.id, input.walletAccountId));
  } else if (input.bucket === "available_balance") {
    await tx
      .update(walletAccounts)
      .set({
        availableBalanceIdr: sql`${walletAccounts.availableBalanceIdr} + ${input.amountIdr}`,
      })
      .where(eq(walletAccounts.id, input.walletAccountId));
  } else {
    await tx
      .update(walletAccounts)
      .set({
        heldForPayoutIdr: sql`${walletAccounts.heldForPayoutIdr} + ${input.amountIdr}`,
      })
      .where(eq(walletAccounts.id, input.walletAccountId));
  }

  return entry;
}

export async function lockWalletAccountForUpdate(
  tx: DbOrTx,
  walletAccountId: string,
) {
  const result = await tx.execute<{
    id: string;
    pending_escrow_idr: number;
    available_balance_idr: number;
    held_for_payout_idr: number;
  }>(
    sql`SELECT id, pending_escrow_idr, available_balance_idr, held_for_payout_idr
        FROM wallet_accounts
        WHERE id = ${walletAccountId}
        FOR UPDATE`,
  );
  const row = result.rows[0];
  if (!row) {
    throw new HttpError(404, "WALLET_NOT_FOUND", "Dompet tidak ditemukan.");
  }
  return {
    id: row.id,
    pendingEscrowIdr: Number(row.pending_escrow_idr),
    availableBalanceIdr: Number(row.available_balance_idr),
    heldForPayoutIdr: Number(row.held_for_payout_idr),
  };
}

/**
 * Locks multiple wallet rows in deterministic ascending ID order to prevent circular deadlocks.
 */
export async function lockWalletAccountsOrdered(
  tx: DbOrTx,
  walletAccountIds: string[],
): Promise<
  Map<
    string,
    {
      id: string;
      pendingEscrowIdr: number;
      availableBalanceIdr: number;
      heldForPayoutIdr: number;
    }
  >
> {
  const uniqueSorted = [...new Set(walletAccountIds)].sort();
  const locked = new Map<
    string,
    {
      id: string;
      pendingEscrowIdr: number;
      availableBalanceIdr: number;
      heldForPayoutIdr: number;
    }
  >();
  if (uniqueSorted.length === 0) return locked;

  const rows = await tx
    .select({
      id: walletAccounts.id,
      pendingEscrowIdr: walletAccounts.pendingEscrowIdr,
      availableBalanceIdr: walletAccounts.availableBalanceIdr,
      heldForPayoutIdr: walletAccounts.heldForPayoutIdr,
    })
    .from(walletAccounts)
    .where(inArray(walletAccounts.id, uniqueSorted))
    .orderBy(walletAccounts.id)
    .for("update");

  for (const row of rows) {
    locked.set(row.id, {
      id: row.id,
      pendingEscrowIdr: Number(row.pendingEscrowIdr),
      availableBalanceIdr: Number(row.availableBalanceIdr),
      heldForPayoutIdr: Number(row.heldForPayoutIdr),
    });
  }
  return locked;
}

export async function releaseMaturedEscrow(
  now = new Date(),
  actor?: {
    id: string;
    name?: string | null;
    email?: string | null;
    role: string;
    reqId?: string | null;
    ipAddress?: string | null;
  },
  options: { batchLimit?: number; reason?: string } = {},
): Promise<{
  releasedEntriesCount: number;
  releasedAmountIdr: number;
  hasMore: boolean;
}> {
  const batchLimit = Math.min(Math.max(options.batchLimit ?? 100, 1), 250);

  return db.transaction(async (tx) => {
    const maturedResult = await tx.execute<{
      id: string;
      wallet_account_id: string;
      amount_idr: number;
      reference_type: string;
      reference_id: string;
    }>(
      sql`
        SELECT id, wallet_account_id, amount_idr, reference_type, reference_id
        FROM wallet_ledger_entries
        WHERE bucket = 'pending_escrow'
          AND released_at IS NULL
          AND amount_idr > 0
          AND release_eligible_at <= ${now}
        ORDER BY wallet_account_id ASC, release_eligible_at ASC, id ASC
        LIMIT ${batchLimit + 1}
        FOR UPDATE SKIP LOCKED
      `,
    );

    const hasMore = maturedResult.rows.length > batchLimit;
    const batch = maturedResult.rows.slice(0, batchLimit);

    if (batch.length > 0) {
      await lockWalletAccountsOrdered(
        tx,
        batch.map((item) => item.wallet_account_id),
      );
    }

    let releasedAmountIdr = 0;
    let releasedEntriesCount = 0;

    for (const item of batch) {
      const amount = Number(item.amount_idr);
      if (amount <= 0) continue;

      const [claimed] = await tx
        .update(walletLedgerEntries)
        .set({ releasedAt: now })
        .where(
          and(
            eq(walletLedgerEntries.id, item.id),
            isNull(walletLedgerEntries.releasedAt),
          ),
        )
        .returning({ id: walletLedgerEntries.id });

      if (!claimed) continue;

      await recordWalletEntry(tx, {
        walletAccountId: item.wallet_account_id,
        bucket: "pending_escrow",
        entryType: "escrow_release",
        amountIdr: -amount,
        referenceType: item.reference_type,
        referenceId: item.reference_id,
        idempotencyKey: `escrow_release:debit:${item.id}`,
        note: `Kliring escrow selesai (${item.id.slice(0, 8)})`,
      });

      await recordWalletEntry(tx, {
        walletAccountId: item.wallet_account_id,
        bucket: "available_balance",
        entryType: "escrow_release",
        amountIdr: amount,
        referenceType: item.reference_type,
        referenceId: item.reference_id,
        idempotencyKey: `escrow_release:credit:${item.id}`,
        note: `Dana tersedia dari kliring escrow (${item.id.slice(0, 8)})`,
      });

      releasedAmountIdr += amount;
      releasedEntriesCount += 1;
    }

    if (actor) {
      await recordAdminAudit(
        {
          actorUserId: actor.id,
          actorName: actor.name ?? null,
          actorEmail: actor.email ?? null,
          actorRole: actor.role,
          action: "finance.escrow.release",
          targetType: "escrow",
          targetId: null,
          reason:
            options.reason?.trim() ||
            `Rilis kliring escrow matang (${releasedEntriesCount} entri)`,
          metadata: { releasedEntriesCount, releasedAmountIdr, hasMore },
          reqId: actor.reqId ?? null,
          ipAddress: actor.ipAddress ?? null,
        },
        tx,
      );
    }

    return {
      releasedEntriesCount,
      releasedAmountIdr,
      hasMore,
    };
  });
}

export async function reverseOrderWalletEntries(
  tx: DbOrTx,
  input: {
    referenceType: "membership_order" | "book_purchase";
    referenceId: string;
    reason: string;
    now?: Date;
  },
): Promise<{
  reversedEntriesCount: number;
  reversedAmountIdr: number;
  clawbackShortfallIdr: number;
}> {
  const now = input.now ?? new Date();
  const originalEntries = await tx
    .select()
    .from(walletLedgerEntries)
    .where(
      and(
        eq(walletLedgerEntries.referenceType, input.referenceType),
        eq(walletLedgerEntries.referenceId, input.referenceId),
        gt(walletLedgerEntries.amountIdr, 0),
        inArray(walletLedgerEntries.entryType, [
          "sale_credit",
          "platform_fee",
          "affiliate_commission",
          "nakama_settlement",
        ]),
      ),
    );

  if (originalEntries.length === 0) {
    return {
      reversedEntriesCount: 0,
      reversedAmountIdr: 0,
      clawbackShortfallIdr: 0,
    };
  }

  const lockedWallets = await lockWalletAccountsOrdered(
    tx,
    originalEntries.map((entry) => entry.walletAccountId),
  );

  let reversedEntriesCount = 0;
  let reversedAmountIdr = 0;
  let clawbackShortfallIdr = 0;

  for (const entry of originalEntries) {
    const walletState = lockedWallets.get(entry.walletAccountId);
    if (!walletState) continue;

    if (entry.bucket === "pending_escrow") {
      // Attempt atomic claim so concurrent releaseMaturedEscrow cannot double-debit pending_escrow.
      const [claimed] = await tx
        .update(walletLedgerEntries)
        .set({ releasedAt: now })
        .where(
          and(
            eq(walletLedgerEntries.id, entry.id),
            isNull(walletLedgerEntries.releasedAt),
          ),
        )
        .returning({ id: walletLedgerEntries.id });

      if (claimed) {
        const deduct = Math.min(entry.amountIdr, walletState.pendingEscrowIdr);
        if (deduct > 0) {
          await recordWalletEntry(tx, {
            walletAccountId: entry.walletAccountId,
            bucket: "pending_escrow",
            entryType: "refund_reversal",
            amountIdr: -deduct,
            referenceType: input.referenceType,
            referenceId: input.referenceId,
            idempotencyKey: `refund_reversal:escrow:${entry.id}`,
            note: `Pembatalan escrow karena refund: ${input.reason}`,
          });
          walletState.pendingEscrowIdr -= deduct;
          reversedEntriesCount += 1;
          reversedAmountIdr += deduct;
        }
        clawbackShortfallIdr += entry.amountIdr - deduct;
      } else {
        // Escrow was already cleared to available_balance -> claw back from available_balance.
        const clawback = Math.min(
          entry.amountIdr,
          walletState.availableBalanceIdr,
        );
        if (clawback > 0) {
          await recordWalletEntry(tx, {
            walletAccountId: entry.walletAccountId,
            bucket: "available_balance",
            entryType: "refund_reversal",
            amountIdr: -clawback,
            referenceType: input.referenceType,
            referenceId: input.referenceId,
            idempotencyKey: `refund_reversal:clawback:${entry.id}`,
            note: `Penarikan balik dana pasca-kliring karena refund: ${input.reason}`,
          });
          walletState.availableBalanceIdr -= clawback;
          reversedEntriesCount += 1;
          reversedAmountIdr += clawback;
        }
        clawbackShortfallIdr += entry.amountIdr - clawback;
      }
      continue;
    }

    if (entry.bucket === "available_balance") {
      const deduct = Math.min(entry.amountIdr, walletState.availableBalanceIdr);
      if (deduct > 0) {
        await recordWalletEntry(tx, {
          walletAccountId: entry.walletAccountId,
          bucket: "available_balance",
          entryType: "refund_reversal",
          amountIdr: -deduct,
          referenceType: input.referenceType,
          referenceId: input.referenceId,
          idempotencyKey: `refund_reversal:avail:${entry.id}`,
          note: `Pembalikan saldo karena refund: ${input.reason}`,
        });
        walletState.availableBalanceIdr -= deduct;
        reversedEntriesCount += 1;
        reversedAmountIdr += deduct;
      }
      clawbackShortfallIdr += entry.amountIdr - deduct;
    }
  }

  return { reversedEntriesCount, reversedAmountIdr, clawbackShortfallIdr };
}

export async function expireElapsedAffiliateCampaigns(
  now = new Date(),
): Promise<number> {
  const expired = await db
    .update(affiliateCampaigns)
    .set({ status: "expired" })
    .where(
      and(
        eq(affiliateCampaigns.status, "active"),
        isNotNull(affiliateCampaigns.expiresAt),
        lte(affiliateCampaigns.expiresAt, now),
      ),
    )
    .returning({ id: affiliateCampaigns.id });
  return expired.length;
}

export function startFinanceBackgroundWorker(intervalMs = 15 * 60_000) {
  const tick = async () => {
    try {
      const now = new Date();
      const [escrow, expiredCampaigns] = await Promise.all([
        releaseMaturedEscrow(now),
        expireElapsedAffiliateCampaigns(now),
      ]);
      if (escrow.releasedEntriesCount > 0 || expiredCampaigns > 0) {
        logger.info(
          {
            releasedEntriesCount: escrow.releasedEntriesCount,
            releasedAmountIdr: escrow.releasedAmountIdr,
            expiredCampaigns,
          },
          "Finance background maintenance completed",
        );
      }
    } catch (error) {
      logger.warn({ err: error }, "Finance background maintenance tick failed");
    }
  };

  const timer = setInterval(() => {
    void tick();
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}

export async function getCashReconciliation(): Promise<AdminCashReconciliationDto> {
  const now = new Date();
  const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const [walletRows, maturityRows, pendingBankRows, pendingPayoutRows] =
    await Promise.all([
      db
        .select({
          ownerType: walletAccounts.ownerType,
          pending: sql<number>`COALESCE(SUM(${walletAccounts.pendingEscrowIdr}), 0)::int`,
          available: sql<number>`COALESCE(SUM(${walletAccounts.availableBalanceIdr}), 0)::int`,
          held: sql<number>`COALESCE(SUM(${walletAccounts.heldForPayoutIdr}), 0)::int`,
        })
        .from(walletAccounts)
        .groupBy(walletAccounts.ownerType),
      db
        .select({
          maturedNowIdr: sql<number>`COALESCE(SUM(CASE WHEN ${walletLedgerEntries.releaseEligibleAt} <= ${now} THEN ${walletLedgerEntries.amountIdr} ELSE 0 END), 0)::int`,
          maturedNowCount: sql<number>`COUNT(*) FILTER (WHERE ${walletLedgerEntries.releaseEligibleAt} <= ${now})::int`,
          dueWithin24hIdr: sql<number>`COALESCE(SUM(CASE WHEN ${walletLedgerEntries.releaseEligibleAt} > ${now} AND ${walletLedgerEntries.releaseEligibleAt} <= ${in24h} THEN ${walletLedgerEntries.amountIdr} ELSE 0 END), 0)::int`,
          dueLaterIdr: sql<number>`COALESCE(SUM(CASE WHEN ${walletLedgerEntries.releaseEligibleAt} > ${in24h} OR ${walletLedgerEntries.releaseEligibleAt} IS NULL THEN ${walletLedgerEntries.amountIdr} ELSE 0 END), 0)::int`,
        })
        .from(walletLedgerEntries)
        .where(
          and(
            eq(walletLedgerEntries.bucket, "pending_escrow"),
            isNull(walletLedgerEntries.releasedAt),
            gt(walletLedgerEntries.amountIdr, 0),
          ),
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(payoutBankAccounts)
        .where(eq(payoutBankAccounts.verificationStatus, "pending")),
      db
        .select({
          pending: sql<number>`count(*) FILTER (WHERE ${payoutDisbursements.status} IN ('pending', 'approved'))::int`,
          processing: sql<number>`count(*) FILTER (WHERE ${payoutDisbursements.status} = 'processing')::int`,
        })
        .from(payoutDisbursements),
    ]);

  let platformRevenueIdr = 0;
  let nakamaPoolReserveIdr = 0;
  let partnerPendingEscrowIdr = 0;
  let partnerAvailableBalanceIdr = 0;
  let partnerHeldForPayoutIdr = 0;

  for (const row of walletRows) {
    if (row.ownerType === "platform") {
      platformRevenueIdr += row.pending + row.available + row.held;
    } else if (row.ownerType === "nakama_pool") {
      nakamaPoolReserveIdr += row.pending + row.available + row.held;
    } else {
      partnerPendingEscrowIdr += row.pending;
      partnerAvailableBalanceIdr += row.available;
      partnerHeldForPayoutIdr += row.held;
    }
  }

  const maturity = maturityRows[0];
  const pendingPayout = pendingPayoutRows[0];

  return {
    platformRevenueIdr,
    nakamaPoolReserveIdr,
    partnerPendingEscrowIdr,
    partnerAvailableBalanceIdr,
    partnerHeldForPayoutIdr,
    totalCustodyIdr:
      platformRevenueIdr +
      nakamaPoolReserveIdr +
      partnerPendingEscrowIdr +
      partnerAvailableBalanceIdr +
      partnerHeldForPayoutIdr,
    escrowMaturity: {
      maturedNowIdr: maturity?.maturedNowIdr ?? 0,
      maturedNowCount: maturity?.maturedNowCount ?? 0,
      dueWithin24hIdr: maturity?.dueWithin24hIdr ?? 0,
      dueLaterIdr: maturity?.dueLaterIdr ?? 0,
    },
    pendingCounts: {
      pendingBankAccounts: pendingBankRows[0]?.count ?? 0,
      pendingDisbursements: pendingPayout?.pending ?? 0,
      processingDisbursements: pendingPayout?.processing ?? 0,
    },
  };
}
