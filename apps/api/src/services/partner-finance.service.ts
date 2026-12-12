import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type {
  AdminPayoutBankAccountDto,
  AdminPayoutDisbursementDto,
  AffiliateCampaignDto,
  PartnerFinanceOverviewDto,
} from "@starter/shared/types";
import type {
  PartnerCreateAffiliateCampaignInput,
  PartnerCreatePayoutRequestInput,
  PartnerOwnerType,
  PartnerRegisterBankAccountInput,
  PartnerUpdateAffiliateCampaignInput,
  PartnerWalletScopeQuery,
} from "@starter/shared/validators/partner-finance";
import { db } from "../db";
import {
  affiliateCampaigns,
  books,
  communityCalendarMembers,
  communityCalendars,
  payoutBankAccounts,
  payoutDisbursements,
  publisherMembers,
  publishers,
  user,
  walletLedgerEntries,
} from "../db/schema";
import {
  encryptBankAccountNumber,
  extractAccountLast4,
  normalizeBankAccountNumber,
} from "../lib/bank-crypto";
import { HttpError } from "../lib/http-error";
import {
  getActiveEconomicConfig,
  getPublicEconomicRates,
} from "./admin-economics.service";
import {
  ensureWalletAccount,
  lockWalletAccountForUpdate,
  recordWalletEntry,
  type DbOrTx,
} from "./ledger.service";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isPgUniqueViolation(err: unknown): boolean {
  const code =
    (err as { code?: string; cause?: { code?: string } })?.code ??
    (err as { cause?: { code?: string } })?.cause?.code;
  return code === "23505";
}

type ResolvedPartnerScope = {
  ownerType: PartnerOwnerType;
  ownerId: string;
  ownerLabel: string;
};

async function resolveAndAuthorizePartnerScope(
  userId: string,
  ownerType: PartnerOwnerType,
  rawOwnerId: string,
  mode: "read" | "write" | "affiliate",
  executor: DbOrTx = db,
): Promise<ResolvedPartnerScope> {
  if (ownerType === "publisher") {
    const isUuid = UUID_REGEX.test(rawOwnerId);
    const [pub] = await executor
      .select({
        id: publishers.id,
        name: publishers.name,
      })
      .from(publishers)
      .where(
        isUuid
          ? or(eq(publishers.id, rawOwnerId), eq(publishers.slug, rawOwnerId))
          : eq(publishers.slug, rawOwnerId),
      )
      .limit(1);

    if (!pub) {
      throw new HttpError(
        404,
        "PUBLISHER_NOT_FOUND",
        "Penerbit tidak ditemukan.",
      );
    }

    const [member] = await executor
      .select({ role: publisherMembers.role })
      .from(publisherMembers)
      .where(
        and(
          eq(publisherMembers.publisherId, pub.id),
          eq(publisherMembers.userId, userId),
        ),
      )
      .limit(1);

    const allowedRoles =
      mode === "affiliate"
        ? (["owner", "finance", "editor"] as const)
        : (["owner", "finance"] as const);

    if (!member || !(allowedRoles as readonly string[]).includes(member.role)) {
      throw new HttpError(
        403,
        "FORBIDDEN",
        mode === "affiliate"
          ? "Hanya pemilik, editor, atau tim keuangan penerbit yang dapat mengelola afiliasi."
          : "Hanya pemilik atau tim keuangan penerbit yang dapat mengakses dompet dan penarikan dana.",
      );
    }

    return {
      ownerType: "publisher",
      ownerId: pub.id,
      ownerLabel: pub.name,
    };
  }

  if (ownerType === "author") {
    if (rawOwnerId !== userId) {
      throw new HttpError(
        403,
        "FORBIDDEN",
        "Anda hanya dapat mengakses dompet penulis milik akun Anda sendiri.",
      );
    }

    const [authorRow] = await executor
      .select({
        id: user.id,
        name: user.name,
        authorPenName: user.authorPenName,
      })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);

    if (!authorRow) {
      throw new HttpError(
        404,
        "USER_NOT_FOUND",
        "Akun pengguna tidak ditemukan.",
      );
    }

    return {
      ownerType: "author",
      ownerId: authorRow.id,
      ownerLabel: authorRow.authorPenName?.trim() || authorRow.name,
    };
  }

  // community_calendar
  const isUuid = UUID_REGEX.test(rawOwnerId);
  const [cal] = await executor
    .select({
      id: communityCalendars.id,
      name: communityCalendars.name,
    })
    .from(communityCalendars)
    .where(
      isUuid
        ? or(
            eq(communityCalendars.id, rawOwnerId),
            eq(communityCalendars.slug, rawOwnerId),
          )
        : eq(communityCalendars.slug, rawOwnerId),
    )
    .limit(1);

  if (!cal) {
    throw new HttpError(
      404,
      "CALENDAR_NOT_FOUND",
      "Kalender komunitas tidak ditemukan.",
    );
  }

  const [member] = await executor
    .select({ role: communityCalendarMembers.role })
    .from(communityCalendarMembers)
    .where(
      and(
        eq(communityCalendarMembers.calendarId, cal.id),
        eq(communityCalendarMembers.userId, userId),
      ),
    )
    .limit(1);

  if (!member || (member.role !== "owner" && member.role !== "admin")) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Hanya pemilik atau admin komunitas yang dapat mengakses keuangan komunitas.",
    );
  }

  return {
    ownerType: "community_calendar",
    ownerId: cal.id,
    ownerLabel: cal.name,
  };
}

function toBankAccountDto(
  row: {
    id: string;
    ownerType: string;
    ownerId: string;
    bankCode: string;
    bankName: string;
    accountNumberLast4: string;
    accountHolderName: string;
    verificationStatus: string;
    rejectionReason: string | null;
    verifiedAt: Date | null;
    createdAt: Date;
  },
  ownerLabel: string,
): AdminPayoutBankAccountDto {
  return {
    id: row.id,
    ownerType: row.ownerType as AdminPayoutBankAccountDto["ownerType"],
    ownerId: row.ownerId,
    ownerLabel,
    bankCode: row.bankCode,
    bankName: row.bankName,
    accountNumberLast4: row.accountNumberLast4,
    accountHolderName: row.accountHolderName,
    verificationStatus:
      row.verificationStatus as AdminPayoutBankAccountDto["verificationStatus"],
    rejectionReason: row.rejectionReason,
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function toDisbursementDto(row: {
  id: string;
  walletAccountId: string;
  walletOwnerLabel: string | null;
  walletOwnerType: string;
  bankAccountId: string;
  bankName: string;
  accountNumberLast4: string;
  accountHolderName: string;
  amountIdr: number;
  transferFeeIdr: number;
  requiresMakerChecker: boolean;
  status: string;
  executionMode: string;
  referenceNumber: string | null;
  gatewayTransactionId: string | null;
  rejectionReason: string | null;
  requestedByUserId: string | null;
  approvedByUserId: string | null;
  processedByUserId: string | null;
  processingStartedAt: Date | null;
  processedAt: Date | null;
  createdAt: Date;
}): AdminPayoutDisbursementDto {
  return {
    id: row.id,
    walletAccountId: row.walletAccountId,
    walletOwnerLabel: row.walletOwnerLabel,
    walletOwnerType: row.walletOwnerType,
    bankAccountId: row.bankAccountId,
    bankName: row.bankName,
    accountNumberLast4: row.accountNumberLast4,
    accountHolderName: row.accountHolderName,
    amountIdr: row.amountIdr,
    transferFeeIdr: row.transferFeeIdr,
    requiresMakerChecker: row.requiresMakerChecker,
    status: row.status as AdminPayoutDisbursementDto["status"],
    executionMode:
      row.executionMode as AdminPayoutDisbursementDto["executionMode"],
    referenceNumber: row.referenceNumber,
    gatewayTransactionId: row.gatewayTransactionId,
    rejectionReason: row.rejectionReason,
    requestedByUserId: row.requestedByUserId,
    approvedByUserId: row.approvedByUserId,
    processedByUserId: row.processedByUserId,
    processingStartedAt: row.processingStartedAt?.toISOString() ?? null,
    processedAt: row.processedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getPartnerFinanceOverview(
  userId: string,
  query: PartnerWalletScopeQuery,
): Promise<PartnerFinanceOverviewDto> {
  const scope = await resolveAndAuthorizePartnerScope(
    userId,
    query.ownerType,
    query.ownerId,
    "read",
  );

  const [wallet, rates] = await Promise.all([
    ensureWalletAccount(db, {
      ownerType: scope.ownerType,
      ownerId: scope.ownerId,
      ownerLabel: scope.ownerLabel,
    }),
    getPublicEconomicRates(),
  ]);

  const [bankRows, disbursementRows, countRow, entryRows] = await Promise.all([
    db
      .select({
        id: payoutBankAccounts.id,
        ownerType: payoutBankAccounts.ownerType,
        ownerId: payoutBankAccounts.ownerId,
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
      .where(
        and(
          eq(payoutBankAccounts.ownerType, scope.ownerType),
          eq(payoutBankAccounts.ownerId, scope.ownerId),
        ),
      )
      .orderBy(desc(payoutBankAccounts.createdAt), desc(payoutBankAccounts.id)),
    db
      .select({
        id: payoutDisbursements.id,
        walletAccountId: payoutDisbursements.walletAccountId,
        bankAccountId: payoutDisbursements.bankAccountId,
        bankName: payoutBankAccounts.bankName,
        accountNumberLast4: payoutBankAccounts.accountNumberLast4,
        accountHolderName: payoutBankAccounts.accountHolderName,
        amountIdr: payoutDisbursements.amountIdr,
        transferFeeIdr: payoutDisbursements.transferFeeIdr,
        requiresMakerChecker: payoutDisbursements.requiresMakerChecker,
        status: payoutDisbursements.status,
        executionMode: payoutDisbursements.executionMode,
        referenceNumber: payoutDisbursements.referenceNumber,
        gatewayTransactionId: payoutDisbursements.gatewayTransactionId,
        rejectionReason: payoutDisbursements.rejectionReason,
        requestedByUserId: payoutDisbursements.requestedByUserId,
        approvedByUserId: payoutDisbursements.approvedByUserId,
        processedByUserId: payoutDisbursements.processedByUserId,
        processingStartedAt: payoutDisbursements.processingStartedAt,
        processedAt: payoutDisbursements.processedAt,
        createdAt: payoutDisbursements.createdAt,
      })
      .from(payoutDisbursements)
      .innerJoin(
        payoutBankAccounts,
        eq(payoutDisbursements.bankAccountId, payoutBankAccounts.id),
      )
      .where(eq(payoutDisbursements.walletAccountId, wallet.id))
      .orderBy(
        desc(payoutDisbursements.createdAt),
        desc(payoutDisbursements.id),
      )
      .limit(30),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(walletLedgerEntries)
      .where(eq(walletLedgerEntries.walletAccountId, wallet.id)),
    db
      .select()
      .from(walletLedgerEntries)
      .where(eq(walletLedgerEntries.walletAccountId, wallet.id))
      .orderBy(
        desc(walletLedgerEntries.createdAt),
        desc(walletLedgerEntries.id),
      )
      .limit(query.limit + 1)
      .offset(query.offset),
  ]);

  const hasMore = entryRows.length > query.limit;
  const pageEntries = hasMore ? entryRows.slice(0, query.limit) : entryRows;

  return {
    wallet: {
      id: wallet.id,
      ownerType:
        wallet.ownerType as PartnerFinanceOverviewDto["wallet"]["ownerType"],
      ownerId: wallet.ownerId,
      ownerLabel: wallet.ownerLabel ?? scope.ownerLabel,
      pendingEscrowIdr: wallet.pendingEscrowIdr,
      availableBalanceIdr: wallet.availableBalanceIdr,
      heldForPayoutIdr: wallet.heldForPayoutIdr,
      updatedAt: wallet.updatedAt.toISOString(),
    },
    rates,
    bankAccounts: bankRows.map((row) =>
      toBankAccountDto(row, scope.ownerLabel),
    ),
    disbursements: disbursementRows.map((row) =>
      toDisbursementDto({
        ...row,
        walletOwnerLabel: wallet.ownerLabel ?? scope.ownerLabel,
        walletOwnerType: wallet.ownerType,
      }),
    ),
    entries: pageEntries.map((row) => ({
      id: row.id,
      walletAccountId: row.walletAccountId,
      bucket:
        row.bucket as PartnerFinanceOverviewDto["entries"][number]["bucket"],
      entryType: row.entryType,
      amountIdr: row.amountIdr,
      referenceType: row.referenceType,
      referenceId: row.referenceId,
      note: row.note,
      releaseEligibleAt: row.releaseEligibleAt?.toISOString() ?? null,
      releasedAt: row.releasedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    })),
    entriesMeta: {
      limit: query.limit,
      offset: query.offset,
      hasMore,
      total: Number(countRow[0]?.total ?? 0),
    },
  };
}

export async function registerPartnerBankAccount(
  userId: string,
  input: PartnerRegisterBankAccountInput,
): Promise<AdminPayoutBankAccountDto> {
  const scope = await resolveAndAuthorizePartnerScope(
    userId,
    input.ownerType,
    input.ownerId,
    "write",
  );

  const normalizedNumber = normalizeBankAccountNumber(input.accountNumber);
  if (normalizedNumber.length < 6 || normalizedNumber.length > 32) {
    throw new HttpError(
      422,
      "INVALID_BANK_ACCOUNT_NUMBER",
      "Nomor rekening harus terdiri dari 6 sampai 32 digit angka.",
    );
  }

  const encrypted = encryptBankAccountNumber(normalizedNumber);
  const last4 = extractAccountLast4(normalizedNumber);

  const [created] = await db
    .insert(payoutBankAccounts)
    .values({
      ownerType: scope.ownerType,
      ownerId: scope.ownerId,
      bankCode: input.bankCode.trim().toUpperCase(),
      bankName: input.bankName.trim(),
      accountNumberEncrypted: encrypted,
      accountNumberLast4: last4,
      accountHolderName: input.accountHolderName.trim(),
      verificationStatus: "pending",
    })
    .returning({
      id: payoutBankAccounts.id,
      ownerType: payoutBankAccounts.ownerType,
      ownerId: payoutBankAccounts.ownerId,
      bankCode: payoutBankAccounts.bankCode,
      bankName: payoutBankAccounts.bankName,
      accountNumberLast4: payoutBankAccounts.accountNumberLast4,
      accountHolderName: payoutBankAccounts.accountHolderName,
      verificationStatus: payoutBankAccounts.verificationStatus,
      rejectionReason: payoutBankAccounts.rejectionReason,
      verifiedAt: payoutBankAccounts.verifiedAt,
      createdAt: payoutBankAccounts.createdAt,
    });

  return toBankAccountDto(created, scope.ownerLabel);
}

export async function createPartnerPayoutRequest(
  userId: string,
  input: PartnerCreatePayoutRequestInput,
): Promise<AdminPayoutDisbursementDto> {
  const scope = await resolveAndAuthorizePartnerScope(
    userId,
    input.ownerType,
    input.ownerId,
    "write",
  );

  return db.transaction(async (tx) => {
    const wallet = await ensureWalletAccount(tx, {
      ownerType: scope.ownerType,
      ownerId: scope.ownerId,
      ownerLabel: scope.ownerLabel,
    });

    const findExistingByRequestId = async () => {
      const [existing] = await tx
        .select({
          id: payoutDisbursements.id,
          walletAccountId: payoutDisbursements.walletAccountId,
          bankAccountId: payoutDisbursements.bankAccountId,
          bankName: payoutBankAccounts.bankName,
          accountNumberLast4: payoutBankAccounts.accountNumberLast4,
          accountHolderName: payoutBankAccounts.accountHolderName,
          amountIdr: payoutDisbursements.amountIdr,
          transferFeeIdr: payoutDisbursements.transferFeeIdr,
          requiresMakerChecker: payoutDisbursements.requiresMakerChecker,
          status: payoutDisbursements.status,
          executionMode: payoutDisbursements.executionMode,
          referenceNumber: payoutDisbursements.referenceNumber,
          gatewayTransactionId: payoutDisbursements.gatewayTransactionId,
          rejectionReason: payoutDisbursements.rejectionReason,
          requestedByUserId: payoutDisbursements.requestedByUserId,
          approvedByUserId: payoutDisbursements.approvedByUserId,
          processedByUserId: payoutDisbursements.processedByUserId,
          processingStartedAt: payoutDisbursements.processingStartedAt,
          processedAt: payoutDisbursements.processedAt,
          createdAt: payoutDisbursements.createdAt,
        })
        .from(payoutDisbursements)
        .innerJoin(
          payoutBankAccounts,
          eq(payoutDisbursements.bankAccountId, payoutBankAccounts.id),
        )
        .where(eq(payoutDisbursements.requestId, input.requestId))
        .limit(1);

      if (!existing) return null;
      if (existing.walletAccountId !== wallet.id) {
        throw new HttpError(
          409,
          "REQUEST_ID_CONFLICT",
          "Request ID penarikan sudah digunakan oleh dompet lain.",
        );
      }

      return toDisbursementDto({
        ...existing,
        walletOwnerLabel: wallet.ownerLabel ?? scope.ownerLabel,
        walletOwnerType: wallet.ownerType,
      });
    };

    const existingIdempotent = await findExistingByRequestId();
    if (existingIdempotent) return existingIdempotent;

    const config = await getActiveEconomicConfig(tx);
    if (input.amountIdr < config.minPayoutAmountIdr) {
      throw new HttpError(
        422,
        "BELOW_MIN_PAYOUT",
        `Minimal penarikan dana saat ini adalah Rp${config.minPayoutAmountIdr.toLocaleString("id-ID")}.`,
      );
    }

    const [bank] = await tx
      .select({
        id: payoutBankAccounts.id,
        ownerType: payoutBankAccounts.ownerType,
        ownerId: payoutBankAccounts.ownerId,
        bankName: payoutBankAccounts.bankName,
        accountNumberLast4: payoutBankAccounts.accountNumberLast4,
        accountHolderName: payoutBankAccounts.accountHolderName,
        verificationStatus: payoutBankAccounts.verificationStatus,
      })
      .from(payoutBankAccounts)
      .where(eq(payoutBankAccounts.id, input.bankAccountId))
      .limit(1);

    if (
      !bank ||
      bank.ownerType !== scope.ownerType ||
      bank.ownerId !== scope.ownerId
    ) {
      throw new HttpError(
        404,
        "BANK_ACCOUNT_NOT_FOUND",
        "Rekening bank tujuan tidak ditemukan untuk mitra ini.",
      );
    }

    if (bank.verificationStatus !== "verified") {
      throw new HttpError(
        409,
        "BANK_NOT_VERIFIED",
        "Rekening bank harus terverifikasi oleh tim keuangan AnzaBook sebelum digunakan untuk penarikan.",
      );
    }

    const lockedWallet = await lockWalletAccountForUpdate(tx, wallet.id);
    if (lockedWallet.availableBalanceIdr < input.amountIdr) {
      throw new HttpError(
        409,
        "INSUFFICIENT_BALANCE",
        `Saldo tersedia tidak mencukupi (tersedia Rp${lockedWallet.availableBalanceIdr.toLocaleString("id-ID")}).`,
      );
    }

    const requiresMakerChecker =
      input.amountIdr >= config.makerCheckerThresholdIdr;

    let inserted: typeof payoutDisbursements.$inferSelect;
    try {
      const [created] = await tx
        .insert(payoutDisbursements)
        .values({
          walletAccountId: lockedWallet.id,
          bankAccountId: bank.id,
          amountIdr: input.amountIdr,
          transferFeeIdr: 0,
          requestId: input.requestId,
          requiresMakerChecker,
          status: "pending",
          executionMode: "manual_ref",
          requestedByUserId: userId,
        })
        .returning();
      inserted = created;
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        const retryExisting = await findExistingByRequestId();
        if (retryExisting) return retryExisting;
      }
      throw err;
    }

    await recordWalletEntry(tx, {
      walletAccountId: lockedWallet.id,
      bucket: "available_balance",
      entryType: "payout_hold",
      amountIdr: -input.amountIdr,
      referenceType: "payout_disbursement",
      referenceId: inserted.id,
      idempotencyKey: `payout_hold:debit:${inserted.id}`,
      note: `Penahanan saldo untuk pengajuan penarikan ke ${bank.bankName} ••••${bank.accountNumberLast4}`,
    });

    await recordWalletEntry(tx, {
      walletAccountId: lockedWallet.id,
      bucket: "held_for_payout",
      entryType: "payout_hold",
      amountIdr: input.amountIdr,
      referenceType: "payout_disbursement",
      referenceId: inserted.id,
      idempotencyKey: `payout_hold:credit:${inserted.id}`,
      note: `Dana antrean pencairan ke ${bank.bankName} ••••${bank.accountNumberLast4}`,
    });

    return toDisbursementDto({
      id: inserted.id,
      walletAccountId: inserted.walletAccountId,
      walletOwnerLabel: wallet.ownerLabel ?? scope.ownerLabel,
      walletOwnerType: wallet.ownerType,
      bankAccountId: inserted.bankAccountId,
      bankName: bank.bankName,
      accountNumberLast4: bank.accountNumberLast4,
      accountHolderName: bank.accountHolderName,
      amountIdr: inserted.amountIdr,
      transferFeeIdr: inserted.transferFeeIdr,
      requiresMakerChecker: inserted.requiresMakerChecker,
      status: inserted.status,
      executionMode: inserted.executionMode,
      referenceNumber: inserted.referenceNumber,
      gatewayTransactionId: inserted.gatewayTransactionId,
      rejectionReason: inserted.rejectionReason,
      requestedByUserId: inserted.requestedByUserId,
      approvedByUserId: inserted.approvedByUserId,
      processedByUserId: inserted.processedByUserId,
      processingStartedAt: inserted.processingStartedAt,
      processedAt: inserted.processedAt,
      createdAt: inserted.createdAt,
    });
  });
}

async function hydrateCampaignDtos(
  rows: Array<typeof affiliateCampaigns.$inferSelect>,
): Promise<AffiliateCampaignDto[]> {
  if (rows.length === 0) return [];

  const bookIds = Array.from(
    new Set(rows.map((r) => r.bookId).filter((v): v is string => Boolean(v))),
  );
  const pubIds = Array.from(
    new Set(
      rows.map((r) => r.publisherId).filter((v): v is string => Boolean(v)),
    ),
  );
  const calIds = Array.from(
    new Set(
      rows
        .map((r) => r.targetCommunityId)
        .filter((v): v is string => Boolean(v)),
    ),
  );

  const [bookRows, pubRows, calRows] = await Promise.all([
    bookIds.length > 0
      ? db
          .select({ id: books.id, title: books.title, slug: books.slug })
          .from(books)
          .where(inArray(books.id, bookIds))
      : [],
    pubIds.length > 0
      ? db
          .select({ id: publishers.id, name: publishers.name })
          .from(publishers)
          .where(inArray(publishers.id, pubIds))
      : [],
    calIds.length > 0
      ? db
          .select({ id: communityCalendars.id, name: communityCalendars.name })
          .from(communityCalendars)
          .where(inArray(communityCalendars.id, calIds))
      : [],
  ]);

  const bookMap = new Map(bookRows.map((b) => [b.id, b]));
  const pubMap = new Map(pubRows.map((p) => [p.id, p.name]));
  const calMap = new Map(calRows.map((c) => [c.id, c.name]));

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    scope: row.scope as AffiliateCampaignDto["scope"],
    fundedBy: row.fundedBy as AffiliateCampaignDto["fundedBy"],
    bookId: row.bookId,
    bookTitle: row.bookId ? (bookMap.get(row.bookId)?.title ?? null) : null,
    bookSlug: row.bookId ? (bookMap.get(row.bookId)?.slug ?? null) : null,
    publisherId: row.publisherId,
    publisherName: row.publisherId
      ? (pubMap.get(row.publisherId) ?? null)
      : null,
    targetCommunityId: row.targetCommunityId,
    targetCommunityName: row.targetCommunityId
      ? (calMap.get(row.targetCommunityId) ?? null)
      : null,
    code: row.code,
    commissionBps: row.commissionBps,
    maxConversions: row.maxConversions,
    claimedConversions: row.claimedConversions,
    status: row.status as AffiliateCampaignDto["status"],
    startsAt: row.startsAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function listPartnerAffiliateCampaigns(
  userId: string,
  ownerType: "publisher" | "author",
  ownerId: string,
): Promise<AffiliateCampaignDto[]> {
  const scope = await resolveAndAuthorizePartnerScope(
    userId,
    ownerType,
    ownerId,
    "affiliate",
  );

  if (scope.ownerType === "publisher") {
    const ownedBooks = await db
      .select({ id: books.id })
      .from(books)
      .where(eq(books.publisherId, scope.ownerId));
    const ownedBookIds = ownedBooks.map((b) => b.id);

    const rows = await db
      .select()
      .from(affiliateCampaigns)
      .where(
        ownedBookIds.length > 0
          ? or(
              eq(affiliateCampaigns.publisherId, scope.ownerId),
              inArray(affiliateCampaigns.bookId, ownedBookIds),
            )
          : eq(affiliateCampaigns.publisherId, scope.ownerId),
      )
      .orderBy(desc(affiliateCampaigns.createdAt), desc(affiliateCampaigns.id))
      .limit(100);

    return hydrateCampaignDtos(rows);
  }

  const authorBooks = await db
    .select({ id: books.id })
    .from(books)
    .where(
      and(eq(books.authorUserId, scope.ownerId), isNull(books.publisherId)),
    );
  const authorBookIds = authorBooks.map((b) => b.id);
  if (authorBookIds.length === 0) return [];

  const rows = await db
    .select()
    .from(affiliateCampaigns)
    .where(inArray(affiliateCampaigns.bookId, authorBookIds))
    .orderBy(desc(affiliateCampaigns.createdAt), desc(affiliateCampaigns.id))
    .limit(100);

  return hydrateCampaignDtos(rows);
}

export async function createPartnerAffiliateCampaign(
  userId: string,
  input: PartnerCreateAffiliateCampaignInput,
): Promise<AffiliateCampaignDto> {
  const scope = await resolveAndAuthorizePartnerScope(
    userId,
    input.ownerType,
    input.ownerId,
    "affiliate",
  );

  const [book] = await db
    .select({
      id: books.id,
      title: books.title,
      publisherId: books.publisherId,
      authorUserId: books.authorUserId,
      digitalPolicy: books.digitalPolicy,
    })
    .from(books)
    .where(eq(books.id, input.bookId))
    .limit(1);

  if (!book) {
    throw new HttpError(404, "BOOK_NOT_FOUND", "Buku target tidak ditemukan.");
  }

  const ownsBook =
    scope.ownerType === "publisher"
      ? book.publisherId === scope.ownerId
      : book.authorUserId === scope.ownerId && book.publisherId === null;

  if (!ownsBook) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Anda hanya dapat membuat kampanye afiliasi untuk buku milik studio ini.",
    );
  }

  if (book.digitalPolicy !== "single_purchase") {
    throw new HttpError(
      422,
      "BOOK_NOT_SINGLE_PURCHASE",
      "Kampanye afiliasi buku hanya tersedia untuk buku dengan model beli satuan.",
    );
  }

  const config = await getActiveEconomicConfig();
  const maxPartnerCommissionBps = Math.max(
    0,
    10_000 - config.singlePurchasePlatformFeeBps,
  );
  if (input.commissionBps > maxPartnerCommissionBps) {
    throw new HttpError(
      422,
      "COMMISSION_EXCEEDS_NET_SHARE",
      `Komisi afiliasi buku tidak boleh melebihi porsi mitra (${(maxPartnerCommissionBps / 100).toFixed(2)}%).`,
    );
  }

  if (input.targetCommunityId) {
    const [cal] = await db
      .select({ id: communityCalendars.id })
      .from(communityCalendars)
      .where(eq(communityCalendars.id, input.targetCommunityId))
      .limit(1);
    if (!cal) {
      throw new HttpError(
        404,
        "CALENDAR_NOT_FOUND",
        "Komunitas target tidak ditemukan.",
      );
    }
  }

  try {
    const [created] = await db
      .insert(affiliateCampaigns)
      .values({
        name: input.name.trim(),
        scope: "book",
        fundedBy: "studio",
        bookId: book.id,
        publisherId: scope.ownerType === "publisher" ? scope.ownerId : null,
        targetCommunityId: input.targetCommunityId ?? null,
        code: input.code.trim().toUpperCase(),
        commissionBps: input.commissionBps,
        maxConversions: input.maxConversions,
        claimedConversions: 0,
        status: "active",
        startsAt: input.startsAt ? new Date(input.startsAt) : new Date(),
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
      })
      .returning();

    const [dto] = await hydrateCampaignDtos([created]);
    return dto;
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      throw new HttpError(
        409,
        "DUPLICATE_CAMPAIGN_CODE",
        "Kode kampanye afiliasi sudah digunakan. Pilih kode lain.",
      );
    }
    throw err;
  }
}

export async function updatePartnerAffiliateCampaign(
  userId: string,
  campaignId: string,
  input: PartnerUpdateAffiliateCampaignInput,
): Promise<AffiliateCampaignDto> {
  if (!UUID_REGEX.test(campaignId)) {
    throw new HttpError(
      404,
      "CAMPAIGN_NOT_FOUND",
      "Kampanye afiliasi tidak ditemukan.",
    );
  }

  const scope = await resolveAndAuthorizePartnerScope(
    userId,
    input.ownerType,
    input.ownerId,
    "affiliate",
  );

  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(affiliateCampaigns)
      .where(eq(affiliateCampaigns.id, campaignId))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new HttpError(
        404,
        "CAMPAIGN_NOT_FOUND",
        "Kampanye afiliasi tidak ditemukan.",
      );
    }

    if (existing.fundedBy !== "studio" || existing.scope !== "book") {
      throw new HttpError(
        403,
        "FORBIDDEN",
        "Hanya kampanye buku yang didanai studio ini yang dapat diubah dari Studio.",
      );
    }

    let ownsCampaign = false;
    if (scope.ownerType === "publisher") {
      if (existing.publisherId === scope.ownerId) {
        ownsCampaign = true;
      } else if (existing.bookId) {
        const [book] = await tx
          .select({ publisherId: books.publisherId })
          .from(books)
          .where(eq(books.id, existing.bookId))
          .limit(1);
        ownsCampaign = book?.publisherId === scope.ownerId;
      }
    } else if (existing.bookId) {
      const [book] = await tx
        .select({
          authorUserId: books.authorUserId,
          publisherId: books.publisherId,
        })
        .from(books)
        .where(eq(books.id, existing.bookId))
        .limit(1);
      ownsCampaign =
        book?.authorUserId === scope.ownerId && book?.publisherId === null;
    }

    if (!ownsCampaign) {
      throw new HttpError(
        403,
        "FORBIDDEN",
        "Anda tidak memiliki izin mengubah kampanye afiliasi ini.",
      );
    }

    const nextMax = input.maxConversions ?? existing.maxConversions;
    if (nextMax < existing.claimedConversions) {
      throw new HttpError(
        422,
        "INVALID_MAX_CONVERSIONS",
        `Kuota maksimal tidak boleh lebih kecil dari klaim saat ini (${existing.claimedConversions}).`,
      );
    }

    let nextStatus = input.status ?? existing.status;
    if (
      existing.status === "exhausted" &&
      input.maxConversions !== undefined &&
      input.maxConversions > existing.claimedConversions &&
      !input.status
    ) {
      nextStatus = "active";
    }

    const [row] = await tx
      .update(affiliateCampaigns)
      .set({
        status: nextStatus,
        maxConversions: nextMax,
        expiresAt:
          input.expiresAt !== undefined
            ? input.expiresAt
              ? new Date(input.expiresAt)
              : null
            : existing.expiresAt,
      })
      .where(eq(affiliateCampaigns.id, campaignId))
      .returning();

    return row;
  });

  const [dto] = await hydrateCampaignDtos([updated]);
  return dto;
}
