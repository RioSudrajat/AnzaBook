import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import type {
  AdminPaginatedResponse,
  AffiliateCampaignDto,
  PlatformEconomicConfigDto,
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
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import { recordAdminAudit } from "./admin-audit.service";

export type AdminActorContext = {
  id: string;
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
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getActiveEconomicConfig(): Promise<PlatformEconomicConfigDto> {
  const [active] = await db
    .select()
    .from(platformEconomicConfigs)
    .where(eq(platformEconomicConfigs.isActive, true))
    .orderBy(desc(platformEconomicConfigs.createdAt))
    .limit(1);

  if (active) {
    return mapEconomicConfig(active);
  }

  const [created] = await db
    .insert(platformEconomicConfigs)
    .values({
      ...DEFAULT_CONFIG,
      isActive: true,
    })
    .returning();

  if (!created) {
    throw new HttpError(
      500,
      "ECONOMIC_CONFIG_INIT_FAILED",
      "Gagal menginisialisasi konfigurasi ekonomi.",
    );
  }
  return mapEconomicConfig(created);
}

export async function updateEconomicConfig(
  actor: AdminActorContext,
  input: AdminUpdateEconomicConfigInput,
): Promise<PlatformEconomicConfigDto> {
  return db.transaction(async (tx) => {
    const [previous] = await tx
      .select()
      .from(platformEconomicConfigs)
      .where(eq(platformEconomicConfigs.isActive, true))
      .orderBy(desc(platformEconomicConfigs.createdAt))
      .limit(1);

    if (previous) {
      await tx
        .update(platformEconomicConfigs)
        .set({ isActive: false })
        .where(eq(platformEconomicConfigs.id, previous.id));
    }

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
        actorRole: actor.role,
        action: "economics.config.update",
        targetType: "economic_config",
        targetId: created.id,
        reason: input.reason,
        metadata: {
          previousConfigId: previous?.id ?? null,
          nakamaPlatformFeeBps: created.nakamaPlatformFeeBps,
          singlePurchasePlatformFeeBps: created.singlePurchasePlatformFeeBps,
          paidEventPlatformFeeBps: created.paidEventPlatformFeeBps,
          escrowClearanceDaysBook: created.escrowClearanceDaysBook,
          minPayoutAmountIdr: created.minPayoutAmountIdr,
          makerCheckerThresholdIdr: created.makerCheckerThresholdIdr,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return mapEconomicConfig(created);
  });
}

export async function listAffiliateCampaigns(
  query: AdminAffiliateCampaignsQuery,
): Promise<AdminPaginatedResponse<AffiliateCampaignDto>> {
  const conditions = [];
  if (query.scope) {
    conditions.push(eq(affiliateCampaigns.scope, query.scope));
  }
  if (query.status) {
    conditions.push(eq(affiliateCampaigns.status, query.status));
  }
  if (query.search?.trim()) {
    const pattern = `%${query.search.trim()}%`;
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
      .orderBy(desc(affiliateCampaigns.createdAt))
      .limit(query.limit)
      .offset(query.offset),
  ]);

  const total = countRows[0]?.count ?? 0;

  return {
    data: rows.map(({ campaign, bookTitle, publisherName, communityName }) => ({
      id: campaign.id,
      name: campaign.name,
      scope: campaign.scope,
      bookId: campaign.bookId ?? null,
      bookTitle: bookTitle ?? null,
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
    })),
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

  return db.transaction(async (tx) => {
    const [dup] = await tx
      .select({ id: affiliateCampaigns.id })
      .from(affiliateCampaigns)
      .where(eq(affiliateCampaigns.code, normalizedCode))
      .limit(1);

    if (dup) {
      throw new HttpError(
        409,
        "AFFILIATE_CODE_EXISTS",
        `Kode kampanye ${normalizedCode} sudah digunakan.`,
      );
    }

    const [created] = await tx
      .insert(affiliateCampaigns)
      .values({
        name: input.name,
        scope: input.scope,
        bookId: input.bookId ?? null,
        publisherId: input.publisherId ?? null,
        targetCommunityId: input.targetCommunityId ?? null,
        code: normalizedCode,
        commissionBps: input.commissionBps,
        maxConversions: input.maxConversions,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        createdByUserId: actor.id,
      })
      .returning();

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
        actorRole: actor.role,
        action: "economics.affiliate.create",
        targetType: "affiliate_campaign",
        targetId: created.id,
        reason: input.reason,
        metadata: {
          code: created.code,
          scope: created.scope,
          commissionBps: created.commissionBps,
          maxConversions: created.maxConversions,
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return {
      id: created.id,
      name: created.name,
      scope: created.scope,
      bookId: created.bookId ?? null,
      bookTitle: null,
      publisherId: created.publisherId ?? null,
      publisherName: null,
      targetCommunityId: created.targetCommunityId ?? null,
      targetCommunityName: null,
      code: created.code,
      commissionBps: created.commissionBps,
      maxConversions: created.maxConversions,
      claimedConversions: created.claimedConversions,
      status: created.status,
      startsAt: created.startsAt.toISOString(),
      expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
      createdAt: created.createdAt.toISOString(),
    };
  });
}

export async function updateAffiliateCampaign(
  actor: AdminActorContext,
  campaignId: string,
  input: AdminUpdateAffiliateCampaignInput,
): Promise<AffiliateCampaignDto> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(affiliateCampaigns)
      .where(eq(affiliateCampaigns.id, campaignId))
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

    const [updated] = await tx
      .update(affiliateCampaigns)
      .set({
        status: input.status ?? existing.status,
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
        },
        reqId: actor.reqId ?? null,
        ipAddress: actor.ipAddress ?? null,
      },
      tx,
    );

    return {
      id: updated.id,
      name: updated.name,
      scope: updated.scope,
      bookId: updated.bookId ?? null,
      bookTitle: null,
      publisherId: updated.publisherId ?? null,
      publisherName: null,
      targetCommunityId: updated.targetCommunityId ?? null,
      targetCommunityName: null,
      code: updated.code,
      commissionBps: updated.commissionBps,
      maxConversions: updated.maxConversions,
      claimedConversions: updated.claimedConversions,
      status: updated.status,
      startsAt: updated.startsAt.toISOString(),
      expiresAt: updated.expiresAt ? updated.expiresAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
    };
  });
}
