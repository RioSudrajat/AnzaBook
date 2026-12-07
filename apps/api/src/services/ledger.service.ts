import { and, eq, isNull, lte, sql } from "drizzle-orm";
import type { AdminCashReconciliationDto } from "@starter/shared/types";
import { db } from "../db";
import {
  walletAccounts,
  walletLedgerEntries,
  type WalletBucket,
  type WalletEntryType,
  type WalletOwnerType,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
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
    note?: string | null;
    releaseEligibleAt?: Date | null;
  },
) {
  const [entry] = await tx
    .insert(walletLedgerEntries)
    .values({
      walletAccountId: input.walletAccountId,
      bucket: input.bucket,
      entryType: input.entryType,
      amountIdr: input.amountIdr,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      note: input.note ?? null,
      releaseEligibleAt: input.releaseEligibleAt ?? null,
    })
    .returning();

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

// Lock wallet row with SELECT ... FOR UPDATE before moving funds into payout hold.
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

export async function releaseMaturedEscrow(
  now = new Date(),
  actor?: {
    id: string;
    role: string;
    reqId?: string | null;
    ipAddress?: string | null;
  },
): Promise<{
  releasedEntriesCount: number;
  releasedAmountIdr: number;
}> {
  return db.transaction(async (tx) => {
    const matured = await tx
      .select()
      .from(walletLedgerEntries)
      .where(
        and(
          eq(walletLedgerEntries.bucket, "pending_escrow"),
          isNull(walletLedgerEntries.releasedAt),
          lte(walletLedgerEntries.releaseEligibleAt, now),
        ),
      );

    let releasedAmountIdr = 0;
    let releasedEntriesCount = 0;

    for (const item of matured) {
      if (item.amountIdr <= 0) continue;

      await lockWalletAccountForUpdate(tx, item.walletAccountId);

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
        walletAccountId: item.walletAccountId,
        bucket: "pending_escrow",
        entryType: "escrow_release",
        amountIdr: -item.amountIdr,
        referenceType: item.referenceType,
        referenceId: item.referenceId,
        note: `Kliring escrow selesai (${item.id})`,
      });

      await recordWalletEntry(tx, {
        walletAccountId: item.walletAccountId,
        bucket: "available_balance",
        entryType: "escrow_release",
        amountIdr: item.amountIdr,
        referenceType: item.referenceType,
        referenceId: item.referenceId,
        note: `Dana tersedia dari kliring escrow (${item.id})`,
      });

      releasedAmountIdr += item.amountIdr;
      releasedEntriesCount += 1;
    }

    if (actor) {
      await recordAdminAudit(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "finance.escrow.release",
          targetType: "escrow",
          targetId: null,
          reason: `Rilis kliring escrow matang (${releasedEntriesCount} entri)`,
          metadata: { releasedEntriesCount, releasedAmountIdr },
          reqId: actor.reqId ?? null,
          ipAddress: actor.ipAddress ?? null,
        },
        tx,
      );
    }

    return { releasedEntriesCount, releasedAmountIdr };
  });
}

export async function getCashReconciliation(): Promise<AdminCashReconciliationDto> {
  const rows = await db
    .select({
      ownerType: walletAccounts.ownerType,
      pending: sql<number>`COALESCE(SUM(${walletAccounts.pendingEscrowIdr}), 0)::int`,
      available: sql<number>`COALESCE(SUM(${walletAccounts.availableBalanceIdr}), 0)::int`,
      held: sql<number>`COALESCE(SUM(${walletAccounts.heldForPayoutIdr}), 0)::int`,
    })
    .from(walletAccounts)
    .groupBy(walletAccounts.ownerType);

  let platformRevenueIdr = 0;
  let nakamaPoolReserveIdr = 0;
  let partnerPendingEscrowIdr = 0;
  let partnerAvailableBalanceIdr = 0;
  let partnerHeldForPayoutIdr = 0;

  for (const row of rows) {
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
  };
}
