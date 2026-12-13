import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { isSuperAdminRole } from "@starter/shared/permissions";
import type {
  AdminPaginatedResponse,
  AffiliateCampaignDto,
  PlatformEconomicConfigDto,
  PublicEconomicRatesDto,
} from "@starter/shared/types";
import type {
  AdminAffiliateCampaignsQuery,
  AdminCreateAffiliateCampaignInput,
  AdminUpdateAffiliateCampaignInput,
  AdminUpdateEconomicConfigInput,
} from "@starter/shared/validators/admin";
import { db } from "../db";
import {
  affiliateCampaigns,
  books,
  communityCalendars,
  platformEconomicConfigs,
  publishers,
  user,
  type AffiliateCampaignScope,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import { escapeLikePattern } from "../lib/sql-utils";
import { recordAdminAudit } from "./admin-audit.service";
import type { DbOrTx } from "./ledger.service";

export type AdminActorContext = {
  id: string;
  name?: string | null;
  email?: string | null;
  role: string;
  reqId?: string | null;
  ipAddress?: string | null;
};

const DEFAULT_CONFIG = {
  nakamaPlatformFeeBps: 4500,
  singlePurchasePlatformFeeBps: 1500,
  paidEventPlatformFeeBps: 500,
  defaultPhygitalCodeFeeIdr: 2500,
  escrowClearanceDaysBook: 3,
  minPayoutAmountIdr: 50000,
  makerCheckerThresholdIdr: 5000000,
};

function mapEconomicConfig(
  row: typeof platformEconomicConfigs.$inferSelect,
  updatedByName?: string | null,
): PlatformEconomicConfigDto {
  return {
    id: row.id,
    nakamaPlatformFeeBps: row.nakamaPlatformFeeBps,
    nakamaCreatorPoolBps: 10000 - row.nakamaPlatformFeeBps,
    singlePurchasePlatformFeeBps: row.singlePurchasePlatformFeeBps,
    paidEventPlatformFeeBps: row.paidEventPlatformFeeBps,
    defaultPhygitalCodeFeeIdr: row.defaultPhygitalCodeFeeIdr,
    escrowClearanceDaysBook: row.escrowClearanceDaysBook,
    minPayoutAmountIdr: row.minPayoutAmountIdr,
    makerCheckerThresholdIdr: row.makerCheckerThresholdIdr,
    updatedByUserId: row.updatedByUserId ?? null,
    updatedByName: updatedByName ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function isPgUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as { code?: string; cause?: { code?: string } };
  return record.code === "23505" || record.cause?.code === "23505";
}

export async function getActiveEconomicConfig(
  txOrDb: DbOrTx = db,
): Promise<PlatformEconomicConfigDto> {
  const [active] = await txOrDb
    .select({
      config: platformEconomicConfigs,
      updatedByName: user.name,
    })
    .from(platformEconomicConfigs)
    .leftJoin(user, eq(platformEconomicConfigs.updatedByUserId, user.id))
    .where(eq(platformEconomicConfigs.isActive, true))
    .orderBy(
      desc(platformEconomicConfigs.createdAt),
      desc(platformEconomicConfigs.id),
    )
    .limit(1);

  if (active) {
    return mapEconomicConfig(active.config, active.updatedByName);
  }

  // Safe concurrent cold-start initialization guarded by partial unique index is_active = true.
  const [created] = await txOrDb
    .insert(platformEconomicConfigs)
    .values({
      ...DEFAULT_CONFIG,
      isActive: true,
    })
    .onConflictDoNothing()
    .returning();

  if (created) {
    return mapEconomicConfig(created, null);
  }

  const [refetched] = await txOrDb
    .select({
      config: platformEconomicConfigs,
      updatedByName: user.name,
    })
    .from(platformEconomicConfigs)
    .leftJoin(user, eq(platformEconomicConfigs.updatedByUserId, user.id))
    .where(eq(platformEconomicConfigs.isActive, true))
    .orderBy(
      desc(platformEconomicConfigs.createdAt),
      desc(platformEconomicConfigs.id),
    )
    .limit(1);

  if (!refetched) {
    throw new HttpError(
      500,
      "ECONOMIC_CONFIG_INIT_FAILED",
      "Gagal menginisialisasi konfigurasi ekonomi.",
    );
  }
  return mapEconomicConfig(refetched.config, refetched.updatedByName);
}

export async function getPublicEconomicRates(): Promise<PublicEconomicRatesDto> {
  const active = await getActiveEconomicConfig();
  return {
    nakamaPlatformFeeBps: active.nakamaPlatformFeeBps,
    nakamaCreatorPoolBps: active.nakamaCreatorPoolBps,
    singlePurchasePlatformFeeBps: active.singlePurchasePlatformFeeBps,
    paidEventPlatformFeeBps: active.paidEventPlatformFeeBps,
    escrowClearanceDaysBook: active.escrowClearanceDaysBook,
    minPayoutAmountIdr: active.minPayoutAmountIdr,
    updatedAt: active.createdAt,
  };
}

export async function updateEconomicConfig(
  actor: AdminActorContext,
  input: AdminUpdateEconomicConfigInput,
): Promise<PlatformEconomicConfigDto> {
  // Q1 Defense-in-Depth: Only Super Admin may mutate fee percentages or Maker-Checker thresholds.
  if (!isSuperAdminRole(actor.role)) {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Hanya Super Admin yang dapat mengubah konfigurasi tarif platform dan ambang Maker-Checker.",
    );
  }

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext('economics:config'))`,
    );

    const [previous] = await tx
      .select()
      .from(platformEconomicConfigs)
      .where(eq(platformEconomicConfigs.isActive, true))
      .orderBy(
        desc(platformEconomicConfigs.createdAt),
        desc(platformEconomicConfigs.id),
      )
      .for("update")
      .limit(1);

    await tx
      .update(platformEconomicConfigs)
      .set({ isActive: false })
      .where(eq(platformEconomicConfigs.isActive, true));

    const [created] = await tx
      .insert(platformEconomicConfigs)
      .values({
        nakamaPlatformFeeBps: input.nakamaPlatformFeeBps,
        singlePurchasePlatformFeeBps: input.singlePurchasePlatformFeeBps,
        paidEventPlatformFeeBps: input.paidEventPlatformFeeBps,
        defaultPhygitalCodeFeeIdr: input.defaultPhygitalCodeFeeIdr,
        escrowClearanceDaysBook: input.escrowClearanceDaysBook,
        minPayoutAmountIdr: input.minPayoutAmountIdr,
        makerCheckerThresholdIdr: input.makerCheckerThresholdIdr,
        isActive: true,
        updatedByUserId: actor.id,
      })
      .returning();

    if (!created) {
      throw new HttpError(
        500,
        "ECONOMIC_CONFIG_SAVE_FAILED",
        "Gagal menyimpan konfigurasi ekonomi baru.",
      );
    }

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "economics.config.update",
        targetType: "economic_config",
        targetId: created.id,
        reason: input.reason,
        metadata: {
          previousConfigId: previous?.id ?? null,
          before: previous
            ? {
                nakamaPlatformFeeBps: previous.nakamaPlatformFeeBps,
                singlePurchasePlatformFeeBps:
                  previous.singlePurchasePlatformFeeBps,
                paidEventPlatformFeeBps: previous.paidEventPlatformFeeBps,
                escrowClearanceDaysBook: previous.escrowClearanceDaysBook,
                minPayoutAmountIdr: previous.minPayoutAmountIdr,
                makerCheckerThresholdIdr: previous.makerCheckerThresholdIdr,
              }
            : null,
          after: {
            nakamaPlatformFeeBps: created.nakamaPlatformFeeBps,
            singlePurchasePlatformFeeBps: created.singlePurchasePlatformFeeBps,
            paidEventPlatformFeeBps: created.paidEventPlatformFeeBps,
            escrowClearanceDaysBook: created.escrowClearanceDaysBook,
            minPayoutAmountIdr: created.minPayoutAmountIdr,
            makerCheckerThresholdIdr: created.makerCheckerThresholdIdr,
          },
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    const [actorRow] = await tx
      .select({ name: user.name })
      .from(user)
      .where(eq(user.id, actor.id))
      .limit(1);

    return mapEconomicConfig(created, actorRow?.name ?? null);
  });
}

async function hydrateAffiliateCampaign(
  tx: DbOrTx,
  campaign: typeof affiliateCampaigns.$inferSelect,
): Promise<AffiliateCampaignDto> {
  const [bookRow, pubRow, comRow] = await Promise.all([
    campaign.bookId
      ? tx
          .select({ title: books.title, slug: books.slug })
          .from(books)
          .where(eq(books.id, campaign.bookId))
          .limit(1)
      : Promise.resolve([]),
    campaign.publisherId
      ? tx
          .select({ name: publishers.name })
          .from(publishers)
          .where(eq(publishers.id, campaign.publisherId))
          .limit(1)
      : Promise.resolve([]),
    campaign.targetCommunityId
      ? tx
          .select({ name: communityCalendars.name })
          .from(communityCalendars)
          .where(eq(communityCalendars.id, campaign.targetCommunityId))
          .limit(1)
      : Promise.resolve([]),
  ]);

  return {
    id: campaign.id,
    name: campaign.name,
    scope: campaign.scope,
    fundedBy: campaign.fundedBy,
    bookId: campaign.bookId ?? null,
    bookTitle: bookRow[0]?.title ?? null,
    bookSlug: bookRow[0]?.slug ?? null,
    publisherId: campaign.publisherId ?? null,
    publisherName: pubRow[0]?.name ?? null,
    targetCommunityId: campaign.targetCommunityId ?? null,
    targetCommunityName: comRow[0]?.name ?? null,
    code: campaign.code,
    commissionBps: campaign.commissionBps,
    maxConversions: campaign.maxConversions,
    claimedConversions: campaign.claimedConversions,
    status: campaign.status,
    startsAt: campaign.startsAt.toISOString(),
    expiresAt: campaign.expiresAt ? campaign.expiresAt.toISOString() : null,
    createdAt: campaign.createdAt.toISOString(),
  };
}

export async function listAffiliateCampaigns(
  query: AdminAffiliateCampaignsQuery,
): Promise<AdminPaginatedResponse<AffiliateCampaignDto>> {
  const conditions = [];
  if (query.scope) {
    conditions.push(eq(affiliateCampaigns.scope, query.scope));
  }
  if (query.fundedBy) {
    conditions.push(eq(affiliateCampaigns.fundedBy, query.fundedBy));
  }
  if (query.status) {
    conditions.push(eq(affiliateCampaigns.status, query.status));
  }
  if (query.publisherId) {
    conditions.push(eq(affiliateCampaigns.publisherId, query.publisherId));
  }
  if (query.targetCommunityId) {
    conditions.push(
      eq(affiliateCampaigns.targetCommunityId, query.targetCommunityId),
    );
  }
  if (query.search?.trim()) {
    const pattern = `%${escapeLikePattern(query.search.trim())}%`;
    conditions.push(
      or(
        ilike(affiliateCampaigns.name, pattern),
        ilike(affiliateCampaigns.code, pattern),
      ),
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRows, rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(affiliateCampaigns)
      .where(whereClause),
    db
      .select({
        campaign: affiliateCampaigns,
        bookTitle: books.title,
        bookSlug: books.slug,
        publisherName: publishers.name,
        communityName: communityCalendars.name,
      })
      .from(affiliateCampaigns)
      .leftJoin(books, eq(affiliateCampaigns.bookId, books.id))
      .leftJoin(publishers, eq(affiliateCampaigns.publisherId, publishers.id))
      .leftJoin(
        communityCalendars,
        eq(affiliateCampaigns.targetCommunityId, communityCalendars.id),
      )
      .where(whereClause)
      .orderBy(desc(affiliateCampaigns.createdAt), desc(affiliateCampaigns.id))
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(
      ({ campaign, bookTitle, bookSlug, publisherName, communityName }) => ({
        id: campaign.id,
        name: campaign.name,
        scope: campaign.scope,
        fundedBy: campaign.fundedBy,
        bookId: campaign.bookId ?? null,
        bookTitle: bookTitle ?? null,
        bookSlug: bookSlug ?? null,
        publisherId: campaign.publisherId ?? null,
        publisherName: publisherName ?? null,
        targetCommunityId: campaign.targetCommunityId ?? null,
        targetCommunityName: communityName ?? null,
        code: campaign.code,
        commissionBps: campaign.commissionBps,
        maxConversions: campaign.maxConversions,
        claimedConversions: campaign.claimedConversions,
        status: campaign.status,
        startsAt: campaign.startsAt.toISOString(),
        expiresAt: campaign.expiresAt ? campaign.expiresAt.toISOString() : null,
        createdAt: campaign.createdAt.toISOString(),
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

export async function createAffiliateCampaign(
  actor: AdminActorContext,
  input: AdminCreateAffiliateCampaignInput,
): Promise<AffiliateCampaignDto> {
  const normalizedCode = input.code.trim().toUpperCase();
  const now = new Date();
  const startsAt = input.startsAt ? new Date(input.startsAt) : now;
  const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;

  if (expiresAt && expiresAt <= now) {
    throw new HttpError(
      400,
      "AFFILIATE_EXPIRES_IN_PAST",
      "Tanggal berakhir kampanye harus berada di masa depan.",
    );
  }

  return db.transaction(async (tx) => {
    let resolvedPublisherId = input.publisherId ?? null;

    if (input.bookId) {
      const [book] = await tx
        .select({ id: books.id, publisherId: books.publisherId })
        .from(books)
        .where(eq(books.id, input.bookId))
        .limit(1);
      if (!book) {
        throw new HttpError(
          404,
          "BOOK_NOT_FOUND",
          "Buku target kampanye tidak ditemukan.",
        );
      }
      if (!resolvedPublisherId && book.publisherId) {
        resolvedPublisherId = book.publisherId;
      }
    }

    if (resolvedPublisherId) {
      const [pub] = await tx
        .select({ id: publishers.id })
        .from(publishers)
        .where(eq(publishers.id, resolvedPublisherId))
        .limit(1);
      if (!pub) {
        throw new HttpError(
          404,
          "PUBLISHER_NOT_FOUND",
          "Penerbit yang dipilih tidak ditemukan.",
        );
      }
    }

    if (input.targetCommunityId) {
      const [com] = await tx
        .select({ id: communityCalendars.id })
        .from(communityCalendars)
        .where(eq(communityCalendars.id, input.targetCommunityId))
        .limit(1);
      if (!com) {
        throw new HttpError(
          404,
          "COMMUNITY_NOT_FOUND",
          "Komunitas target kampanye tidak ditemukan.",
        );
      }
    }

    let created: typeof affiliateCampaigns.$inferSelect | undefined;
    try {
      const [row] = await tx
        .insert(affiliateCampaigns)
        .values({
          name: input.name,
          scope: input.scope,
          fundedBy: input.fundedBy ?? "platform",
          bookId: input.scope === "book" ? (input.bookId ?? null) : null,
          publisherId: resolvedPublisherId,
          targetCommunityId: input.targetCommunityId ?? null,
          code: normalizedCode,
          commissionBps: input.commissionBps,
          maxConversions: input.maxConversions,
          startsAt,
          expiresAt,
          createdByUserId: actor.id,
        })
        .returning();
      created = row;
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new HttpError(
          409,
          "AFFILIATE_CODE_EXISTS",
          `Kode kampanye ${normalizedCode} sudah digunakan.`,
        );
      }
      throw error;
    }

    if (!created) {
      throw new HttpError(
        500,
        "AFFILIATE_CREATE_FAILED",
        "Gagal membuat kampanye afiliasi.",
      );
    }

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "economics.affiliate.create",
        targetType: "affiliate_campaign",
        targetId: created.id,
        reason: input.reason,
        metadata: {
          code: created.code,
          scope: created.scope,
          fundedBy: created.fundedBy,
          commissionBps: created.commissionBps,
          maxConversions: created.maxConversions,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return hydrateAffiliateCampaign(tx, created);
  });
}

export async function updateAffiliateCampaign(
  actor: AdminActorContext,
  campaignId: string,
  input: AdminUpdateAffiliateCampaignInput,
): Promise<AffiliateCampaignDto> {
  const now = new Date();
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(affiliateCampaigns)
      .where(eq(affiliateCampaigns.id, campaignId))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new HttpError(
        404,
        "AFFILIATE_NOT_FOUND",
        "Kampanye afiliasi tidak ditemukan.",
      );
    }

    const nextMax = input.maxConversions ?? existing.maxConversions;
    if (nextMax < existing.claimedConversions) {
      throw new HttpError(
        400,
        "AFFILIATE_QUOTA_BELOW_CLAIMED",
        "Kuota maksimal tidak boleh lebih kecil dari klaim yang sudah terjadi.",
      );
    }

    const nextStartsAt =
      input.startsAt !== undefined
        ? input.startsAt
          ? new Date(input.startsAt)
          : existing.startsAt
        : existing.startsAt;
    const nextExpiresAt =
      input.expiresAt !== undefined
        ? input.expiresAt
          ? new Date(input.expiresAt)
          : null
        : existing.expiresAt;

    if (nextExpiresAt && nextExpiresAt <= nextStartsAt) {
      throw new HttpError(
        400,
        "AFFILIATE_INVALID_DATE_RANGE",
        "Tanggal berakhir harus lebih besar dari tanggal mulai.",
      );
    }

    let nextStatus = input.status ?? existing.status;
    if (nextStatus === "active") {
      if (existing.claimedConversions >= nextMax) {
        throw new HttpError(
          400,
          "AFFILIATE_QUOTA_EXHAUSTED",
          "Tambahkan kuota maksimal terlebih dahulu sebelum mengaktifkan kembali kampanye yang sudah habis.",
        );
      }
      if (nextExpiresAt && nextExpiresAt <= now) {
        throw new HttpError(
          400,
          "AFFILIATE_ALREADY_EXPIRED",
          "Perpanjang tanggal berakhir terlebih dahulu sebelum mengaktifkan kembali kampanye kedaluwarsa.",
        );
      }
    } else if (
      existing.status === "exhausted" &&
      nextMax > existing.claimedConversions &&
      !input.status
    ) {
      nextStatus = "active";
    }

    const [updated] = await tx
      .update(affiliateCampaigns)
      .set({
        status: nextStatus,
        commissionBps: input.commissionBps ?? existing.commissionBps,
        maxConversions: nextMax,
        startsAt: nextStartsAt,
        expiresAt: nextExpiresAt,
      })
      .where(eq(affiliateCampaigns.id, campaignId))
      .returning();

    if (!updated) {
      throw new HttpError(
        500,
        "AFFILIATE_UPDATE_FAILED",
        "Gagal memperbarui kampanye afiliasi.",
      );
    }

    await recordAdminAudit(
      {
        actorUserId: actor.id,
        actorName: actor.name ?? null,
        actorEmail: actor.email ?? null,
        actorRole: actor.role,
        action: "economics.affiliate.update",
        targetType: "affiliate_campaign",
        targetId: updated.id,
        reason: input.reason,
        metadata: {
          previousStatus: existing.status,
          nextStatus: updated.status,
          previousMaxConversions: existing.maxConversions,
          nextMaxConversions: updated.maxConversions,
          previousCommissionBps: existing.commissionBps,
          nextCommissionBps: updated.commissionBps,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return hydrateAffiliateCampaign(tx, updated);
  });
}

export type ClaimedAffiliateCampaign = {
  id: string;
  code: string;
  scope: AffiliateCampaignScope;
  fundedBy: "studio" | "platform";
  commissionBps: number;
  targetCommunityId: string | null;
  bookId: string | null;
  publisherId: string | null;
};

/**
 * Validates an explicit affiliate campaign code without incrementing quota yet
 * (used when reserving a pending Midtrans checkout order).
 */
export async function resolveActiveAffiliateCampaign(
  tx: DbOrTx,
  input: {
    code: string;
    scope: AffiliateCampaignScope;
    bookId?: string | null;
    now?: Date;
  },
): Promise<ClaimedAffiliateCampaign | null> {
  const normalizedCode = input.code.trim().toUpperCase();
  if (!normalizedCode) return null;
  const now = input.now ?? new Date();

  const [row] = await tx
    .select({
      id: affiliateCampaigns.id,
      code: affiliateCampaigns.code,
      scope: affiliateCampaigns.scope,
      fundedBy: affiliateCampaigns.fundedBy,
      commissionBps: affiliateCampaigns.commissionBps,
      targetCommunityId: affiliateCampaigns.targetCommunityId,
      bookId: affiliateCampaigns.bookId,
      publisherId: affiliateCampaigns.publisherId,
      status: affiliateCampaigns.status,
      maxConversions: affiliateCampaigns.maxConversions,
      claimedConversions: affiliateCampaigns.claimedConversions,
      startsAt: affiliateCampaigns.startsAt,
      expiresAt: affiliateCampaigns.expiresAt,
    })
    .from(affiliateCampaigns)
    .where(eq(affiliateCampaigns.code, normalizedCode))
    .limit(1);

  if (!row) return null;
  if (row.scope !== input.scope) return null;
  if (row.scope === "book" && row.bookId && row.bookId !== input.bookId) {
    return null;
  }
  if (row.status !== "active") return null;
  if (row.claimedConversions >= row.maxConversions) return null;
  if (row.startsAt > now) return null;
  if (row.expiresAt && row.expiresAt <= now) return null;

  return {
    id: row.id,
    code: row.code,
    scope: row.scope,
    fundedBy: row.fundedBy,
    commissionBps: row.commissionBps,
    targetCommunityId: row.targetCommunityId ?? null,
    bookId: row.bookId ?? null,
    publisherId: row.publisherId ?? null,
  };
}

/**
 * Atomically claims 1 conversion slot from a quota-bound affiliate campaign inside a payment transaction.
 */
export async function claimAffiliateCampaignAtomic(
  tx: DbOrTx,
  input: {
    campaignId?: string | null;
    code?: string | null;
    scope: AffiliateCampaignScope;
    bookId?: string | null;
    now?: Date;
  },
): Promise<ClaimedAffiliateCampaign | null> {
  const now = input.now ?? new Date();
  const normalizedCode = input.code?.trim().toUpperCase() || null;
  if (!input.campaignId && !normalizedCode) return null;

  const matchClause = input.campaignId
    ? sql`id = ${input.campaignId}`
    : sql`code = ${normalizedCode}`;
  const bookClause =
    input.scope === "book"
      ? sql`AND (book_id IS NULL OR book_id = ${input.bookId ?? null})`
      : sql``;

  const result = await tx.execute<{
    id: string;
    code: string;
    scope: AffiliateCampaignScope;
    funded_by: "studio" | "platform";
    commission_bps: number;
    target_community_id: string | null;
    book_id: string | null;
    publisher_id: string | null;
  }>(
    sql`
      UPDATE affiliate_campaigns
      SET
        claimed_conversions = claimed_conversions + 1,
        status = CASE
          WHEN claimed_conversions + 1 >= max_conversions THEN 'exhausted'
          ELSE status
        END
      WHERE ${matchClause}
        AND scope = ${input.scope}
        AND status = 'active'
        AND claimed_conversions < max_conversions
        AND starts_at <= ${now}
        AND (expires_at IS NULL OR expires_at > ${now})
        ${bookClause}
      RETURNING
        id,
        code,
        scope,
        funded_by,
        commission_bps,
        target_community_id,
        book_id,
        publisher_id
    `,
  );

  const claimed = result.rows[0];
  if (!claimed) return null;

  return {
    id: claimed.id,
    code: claimed.code,
    scope: claimed.scope,
    fundedBy: claimed.funded_by,
    commissionBps: Number(claimed.commission_bps),
    targetCommunityId: claimed.target_community_id ?? null,
    bookId: claimed.book_id ?? null,
    publisherId: claimed.publisher_id ?? null,
  };
}
