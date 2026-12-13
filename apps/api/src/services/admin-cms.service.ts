import { randomBytes } from "node:crypto";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type {
  AdminOverviewDto,
  BookClaimBatchDto,
  PublisherDto,
} from "@starter/shared/types";
import type {
  AdminListQueryInput,
  AdminReviewAuthorApplicationInput,
  AdminVerifyCalendarInput,
  AdminVerifyPublisherInput,
} from "@starter/shared/validators/admin";
import type { CreateClaimBatchInput } from "@starter/shared/validators/publisher";
import { db } from "../db";
import {
  authorApplications,
  bookClaimBatches,
  bookClaimCodes,
  books,
  communityCalendars,
  publishers,
  user,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import { recordAdminAudit } from "./admin-audit.service";
export { listAdminSpots, moderateAdminSpot } from "./admin-spots.service";

export type AdminCmsActor = {
  id: string;
  name?: string | null;
  email?: string | null;
  role: string;
  reqId?: string | null;
  ipAddress?: string | null;
};

function isCmsUserActivelyBanned(target: {
  banned: boolean | null;
  banExpires: Date | null;
}): boolean {
  if (!target.banned) return false;
  if (!target.banExpires) return true;
  return target.banExpires.getTime() > Date.now();
}

function generateClaimCode(): string {
  return `ANZ-${randomBytes(6).toString("hex").toUpperCase()}`;
}

export async function getAdminOverview(
  options: { includeFinance?: boolean } = { includeFinance: true },
): Promise<AdminOverviewDto> {
  const includeFinance = options.includeFinance ?? true;

  const [countsResult, financeResult] = await Promise.all([
    db.execute<{ queue_key: string; cnt: number }>(sql`
      SELECT 'calendars'::text AS queue_key, count(*)::int AS cnt FROM community_calendars WHERE verification_status = 'pending'
      UNION ALL
      SELECT 'authors'::text, count(*)::int FROM author_applications WHERE status = 'pending'
      UNION ALL
      SELECT 'publishers'::text, count(*)::int FROM publishers WHERE verification_status = 'pending'
      UNION ALL
      SELECT 'spots'::text, count(*)::int FROM reading_spots WHERE status = 'pending_review'
      UNION ALL
      SELECT 'spot_reports'::text, count(*)::int FROM reading_spot_reports WHERE status = 'open'
      UNION ALL
      SELECT 'events'::text, count(*)::int FROM community_events WHERE status = 'pending_review'
      UNION ALL
      SELECT 'event_reports'::text, count(*)::int FROM event_reports WHERE status = 'open'
      UNION ALL
      SELECT 'content_reports'::text, count(*)::int FROM creator_content_reports WHERE status = 'open'
      UNION ALL
      SELECT 'drm_appeals'::text, count(*)::int FROM drm_reader_suspensions WHERE status = 'appeal_pending'
      UNION ALL
      SELECT 'drm_high_24h'::text, count(*)::int FROM drm_security_events WHERE risk_level = 'high' AND created_at >= NOW() - interval '24 hours'
    `),
    includeFinance
      ? db.execute<{
          nakama_platform_fee_bps: number;
          membership_net_total: string | number;
          single_total_sales: string | number;
          single_publisher_share: string | number;
          single_net_anzabook: string | number;
          net_affiliate_commissions: string | number;
        }>(sql`
          SELECT
            COALESCE(
              (SELECT nakama_platform_fee_bps FROM platform_economic_configs WHERE is_active = true ORDER BY created_at DESC LIMIT 1),
              4500
            )::int AS nakama_platform_fee_bps,
            (SELECT COALESCE(SUM(COALESCE(subtotal_idr, price_idr)), 0)::bigint FROM membership_orders WHERE status = 'paid') AS membership_net_total,
            (SELECT COALESCE(SUM(COALESCE(subtotal_idr, price_idr)), 0)::bigint FROM book_purchases WHERE status = 'paid') AS single_total_sales,
            (SELECT COALESCE(SUM(publisher_share_idr + author_share_idr), 0)::bigint FROM book_purchases WHERE status = 'paid') AS single_publisher_share,
            (SELECT COALESCE(SUM(anzabook_net_idr), 0)::bigint FROM book_purchases WHERE status = 'paid') AS single_net_anzabook,
            (
              SELECT GREATEST(
                COALESCE(
                  SUM(
                    CASE
                      WHEN wle.entry_type = 'affiliate_commission' THEN wle.amount_idr
                      WHEN wle.entry_type = 'refund_reversal'
                        AND EXISTS (
                          SELECT 1
                          FROM wallet_ledger_entries orig
                          WHERE orig.wallet_account_id = wle.wallet_account_id
                            AND orig.reference_type = wle.reference_type
                            AND orig.reference_id = wle.reference_id
                            AND orig.entry_type = 'affiliate_commission'
                        )
                      THEN -ABS(wle.amount_idr)
                      ELSE 0
                    END
                  ),
                  0
                ),
                0
              )::bigint
              FROM wallet_ledger_entries wle
              WHERE wle.entry_type IN ('affiliate_commission', 'refund_reversal')
            ) AS net_affiliate_commissions
        `)
      : Promise.resolve(null),
  ]);

  const countMap = new Map<string, number>();
  for (const row of countsResult.rows) {
    countMap.set(row.queue_key, Number(row.cnt ?? 0));
  }

  let estimatedNakamaRoyaltyPoolIdr = 0;
  let totalSinglePurchaseSalesIdr = 0;
  let totalPublisherShareIdr = 0;
  let totalAffiliateCommissionsIdr = 0;
  let totalNetAnzabookIdr = 0;

  const finRow = financeResult?.rows[0];
  if (finRow) {
    const platformFeeBps = Number(finRow.nakama_platform_fee_bps ?? 4500);
    const creatorPoolBps = Math.max(0, 10_000 - platformFeeBps);
    const membershipNetTotal = Number(finRow.membership_net_total ?? 0);
    estimatedNakamaRoyaltyPoolIdr = Math.round(
      (membershipNetTotal * creatorPoolBps) / 10_000,
    );
    const nakamaPlatformFeeIdr =
      membershipNetTotal - estimatedNakamaRoyaltyPoolIdr;
    totalSinglePurchaseSalesIdr = Number(finRow.single_total_sales ?? 0);
    totalPublisherShareIdr = Number(finRow.single_publisher_share ?? 0);
    totalAffiliateCommissionsIdr = Number(
      finRow.net_affiliate_commissions ?? 0,
    );
    totalNetAnzabookIdr =
      Number(finRow.single_net_anzabook ?? 0) + nakamaPlatformFeeIdr;
  }

  return {
    pendingCalendarsCount: countMap.get("calendars") ?? 0,
    pendingAuthorsCount: countMap.get("authors") ?? 0,
    pendingPublishersCount: countMap.get("publishers") ?? 0,
    pendingSpotsCount: countMap.get("spots") ?? 0,
    openSpotReportsCount: countMap.get("spot_reports") ?? 0,
    pendingEventsCount: countMap.get("events") ?? 0,
    openEventReportsCount: countMap.get("event_reports") ?? 0,
    openContentReportsCount: countMap.get("content_reports") ?? 0,
    pendingDrmAppealsCount: countMap.get("drm_appeals") ?? 0,
    highRiskDrmEvents24hCount: countMap.get("drm_high_24h") ?? 0,
    estimatedNakamaRoyaltyPoolIdr,
    totalSinglePurchaseSalesIdr,
    totalPublisherShareIdr,
    totalAffiliateCommissionsIdr,
    totalNetAnzabookIdr,
  };
}

export async function listAdminCalendars(query: AdminListQueryInput) {
  const validStatuses = new Set(["pending", "verified", "rejected"]);
  const whereClause =
    query.status && validStatuses.has(query.status)
      ? eq(
          communityCalendars.verificationStatus,
          query.status as "pending" | "verified" | "rejected",
        )
      : undefined;

  const rows = await db
    .select({
      id: communityCalendars.id,
      slug: communityCalendars.slug,
      name: communityCalendars.name,
      type: communityCalendars.type,
      description: communityCalendars.description,
      avatarUrl: communityCalendars.avatarUrl,
      coverUrl: communityCalendars.coverUrl,
      city: communityCalendars.city,
      contactEmail: communityCalendars.contactEmail,
      socialLinks: communityCalendars.socialLinks,
      verificationStatus: communityCalendars.verificationStatus,
      rejectionReason: communityCalendars.rejectionReason,
      verificationDocuments: communityCalendars.verificationDocuments,
      createdByUserId: communityCalendars.createdByUserId,
      creatorName: user.name,
      creatorEmail: user.email,
      createdAt: communityCalendars.createdAt,
      updatedAt: communityCalendars.updatedAt,
    })
    .from(communityCalendars)
    .leftJoin(user, eq(communityCalendars.createdByUserId, user.id))
    .where(whereClause)
    .orderBy(desc(communityCalendars.createdAt), desc(communityCalendars.id))
    .limit(query.limit ?? 50)
    .offset(query.offset ?? 0);

  return rows.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function verifyAdminCalendar(
  id: string,
  input: AdminVerifyCalendarInput,
  actor?: AdminCmsActor,
) {
  const status = (input.verificationStatus || input.status)!;
  return await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(communityCalendars)
      .where(eq(communityCalendars.id, id))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new HttpError(
        404,
        "NOT_FOUND",
        "Kalender komunitas tidak ditemukan.",
      );
    }

    const effectiveRejectionReason =
      status === "rejected"
        ? (input.rejectionReason ?? input.reason ?? "").trim()
        : null;

    if (
      status === "rejected" &&
      (!effectiveRejectionReason || effectiveRejectionReason.length < 5)
    ) {
      throw new HttpError(
        400,
        "REJECTION_REASON_REQUIRED",
        "Alasan penolakan komunitas wajib diisi minimal 5 karakter.",
      );
    }

    const [updated] = await tx
      .update(communityCalendars)
      .set({
        verificationStatus: status,
        rejectionReason: effectiveRejectionReason,
        updatedAt: new Date(),
      })
      .where(eq(communityCalendars.id, id))
      .returning();

    if (!updated) {
      throw new HttpError(
        404,
        "NOT_FOUND",
        "Kalender komunitas tidak ditemukan.",
      );
    }

    if (actor) {
      await recordAdminAudit(
        {
          actorUserId: actor.id,
          actorName: actor.name ?? null,
          actorEmail: actor.email ?? null,
          actorRole: actor.role,
          action: "partners.calendar.verify",
          targetType: "community_calendar",
          targetId: id,
          reason:
            effectiveRejectionReason ??
            input.reason?.trim() ??
            `Status komunitas diubah dari ${existing.verificationStatus} ke ${status}`,
          metadata: {
            previousStatus: existing.verificationStatus,
            status,
            slug: updated.slug,
          },
          reqId: actor.reqId ?? null,
          ipAddress: actor.ipAddress ?? null,
        },
        tx,
      );
    }

    return {
      ...updated,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  });
}

export async function listAdminAuthorApplications(query: AdminListQueryInput) {
  const validStatuses = new Set(["pending", "verified", "rejected"]);
  const whereClause =
    query.status && validStatuses.has(query.status)
      ? eq(
          authorApplications.status,
          query.status as "pending" | "verified" | "rejected",
        )
      : undefined;

  const rows = await db
    .select({
      id: authorApplications.id,
      userId: authorApplications.userId,
      displayName: authorApplications.displayName,
      bio: authorApplications.bio,
      portfolioUrl: authorApplications.portfolioUrl,
      avatarUrl: authorApplications.avatarUrl,
      locationCity: authorApplications.locationCity,
      socialLinks: authorApplications.socialLinks,
      claimedBookId: authorApplications.claimedBookId,
      claimedBookTitle: books.title,
      claimedBookCover: books.coverUrl,
      claimedBookSlug: books.slug,
      status: authorApplications.status,
      rejectionReason: authorApplications.rejectionReason,
      verificationDocuments: authorApplications.verificationDocuments,
      reviewedByUserId: authorApplications.reviewedByUserId,
      reviewNotes: authorApplications.reviewNotes,
      userName: user.name,
      userEmail: user.email,
      userUsername: user.username,
      createdAt: authorApplications.createdAt,
      updatedAt: authorApplications.updatedAt,
    })
    .from(authorApplications)
    .leftJoin(user, eq(authorApplications.userId, user.id))
    .leftJoin(books, eq(authorApplications.claimedBookId, books.id))
    .where(whereClause)
    .orderBy(desc(authorApplications.createdAt), desc(authorApplications.id))
    .limit(query.limit ?? 50)
    .offset(query.offset ?? 0);

  const reviewerIds = Array.from(
    new Set(
      rows
        .map((r) => r.reviewedByUserId)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const reviewerRows =
    reviewerIds.length > 0
      ? await db
          .select({ id: user.id, name: user.name })
          .from(user)
          .where(inArray(user.id, reviewerIds))
      : [];
  const reviewerMap = new Map(reviewerRows.map((r) => [r.id, r.name]));

  return rows.map((r) => ({
    ...r,
    reviewerName: r.reviewedByUserId
      ? (reviewerMap.get(r.reviewedByUserId) ?? null)
      : null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function reviewAdminAuthorApplication(
  id: string,
  reviewerUserId: string,
  input: AdminReviewAuthorApplicationInput,
  actor?: AdminCmsActor,
) {
  return await db.transaction(async (tx) => {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id,
      );
    const [app] = isUuid
      ? await tx
          .select()
          .from(authorApplications)
          .where(eq(authorApplications.id, id))
          .for("update")
          .limit(1)
      : [];

    if (!app) {
      const [directUser] = await tx
        .select({
          id: user.id,
          name: user.name,
          authorStatus: user.authorStatus,
          banned: user.banned,
          banExpires: user.banExpires,
          createdAt: user.createdAt,
        })
        .from(user)
        .where(
          and(
            eq(user.id, id),
            inArray(user.authorStatus, ["pending", "verified", "rejected"]),
          ),
        )
        .for("update")
        .limit(1);

      if (!directUser) {
        throw new HttpError(
          404,
          "NOT_FOUND",
          "Aplikasi penulis tidak ditemukan.",
        );
      }

      if (input.status === "verified" && isCmsUserActivelyBanned(directUser)) {
        throw new HttpError(
          409,
          "USER_BANNED",
          "Akun yang sedang diblokir tidak dapat disetujui sebagai Penulis Resmi.",
        );
      }

      const effectiveRejectionReason =
        input.status === "rejected"
          ? (input.rejectionReason ?? input.reviewNotes ?? "").trim()
          : null;

      if (
        input.status === "rejected" &&
        (!effectiveRejectionReason || effectiveRejectionReason.length < 5)
      ) {
        throw new HttpError(
          400,
          "REJECTION_REASON_REQUIRED",
          "Alasan penolakan atau pencabutan penulis wajib diisi minimal 5 karakter.",
        );
      }

      let unlinkedBookCount = 0;
      const now = new Date();
      if (input.status === "verified") {
        await tx
          .update(user)
          .set({
            authorStatus: "verified",
            updatedAt: now,
          })
          .where(eq(user.id, directUser.id));
      } else {
        await tx
          .update(user)
          .set({
            authorStatus: "rejected",
            updatedAt: now,
          })
          .where(eq(user.id, directUser.id));

        if (input.unlinkBooks === true) {
          const unlinked = await tx
            .update(books)
            .set({ authorUserId: null, updatedAt: now })
            .where(eq(books.authorUserId, directUser.id))
            .returning({ id: books.id });
          unlinkedBookCount = unlinked.length;
        }
      }

      await recordAdminAudit(
        {
          actorUserId: actor?.id ?? reviewerUserId,
          actorName: actor?.name ?? null,
          actorEmail: actor?.email ?? null,
          actorRole: actor?.role ?? "editorial_lead",
          action:
            directUser.authorStatus === "verified" &&
            input.status === "rejected"
              ? "partners.author_application.revoke"
              : "partners.author_application.review",
          targetType: "author_application",
          targetId: directUser.id,
          reason:
            effectiveRejectionReason ??
            input.reviewNotes ??
            `Status penulis resmi diubah ke ${input.status}`,
          metadata: {
            source: "direct_user",
            previousStatus: directUser.authorStatus,
            nextStatus: input.status,
            userId: directUser.id,
            unlinkBooks: Boolean(input.unlinkBooks),
            unlinkedBookCount,
          },
          reqId: actor?.reqId ?? null,
          ipAddress: actor?.ipAddress ?? null,
        },
        tx,
      );

      return {
        id: directUser.id,
        userId: directUser.id,
        displayName: directUser.name,
        status: input.status,
        rejectionReason: effectiveRejectionReason,
        reviewedByUserId: reviewerUserId,
        reviewNotes: input.reviewNotes ?? null,
        createdAt: directUser.createdAt.toISOString(),
        updatedAt: now.toISOString(),
      };
    }

    const [currentUser] = await tx
      .select({
        id: user.id,
        socialLinks: user.socialLinks,
        banned: user.banned,
        banExpires: user.banExpires,
      })
      .from(user)
      .where(eq(user.id, app.userId))
      .for("update")
      .limit(1);

    if (!currentUser) {
      throw new HttpError(
        404,
        "USER_NOT_FOUND",
        "Akun pengaju penulis tidak ditemukan.",
      );
    }

    if (input.status === "verified" && isCmsUserActivelyBanned(currentUser)) {
      throw new HttpError(
        409,
        "USER_BANNED",
        "Akun yang sedang diblokir tidak dapat disetujui sebagai Penulis Resmi.",
      );
    }

    const effectiveRejectionReason =
      input.status === "rejected"
        ? (input.rejectionReason ?? input.reviewNotes ?? "").trim()
        : null;

    if (
      input.status === "rejected" &&
      (!effectiveRejectionReason || effectiveRejectionReason.length < 5)
    ) {
      throw new HttpError(
        400,
        "REJECTION_REASON_REQUIRED",
        "Alasan penolakan atau pencabutan penulis wajib diisi minimal 5 karakter.",
      );
    }

    let unlinkedBookCount = 0;

    if (input.status === "verified") {
      if (app.claimedBookId) {
        const [claimedBook] = await tx
          .select({ id: books.id, authorUserId: books.authorUserId })
          .from(books)
          .where(eq(books.id, app.claimedBookId))
          .for("update")
          .limit(1);

        if (
          claimedBook &&
          claimedBook.authorUserId &&
          claimedBook.authorUserId !== app.userId
        ) {
          throw new HttpError(
            409,
            "BOOK_ALREADY_CLAIMED",
            "Buku yang diklaim pada pengajuan ini sudah tertaut ke akun penulis lain.",
          );
        }
      }

      const approvedPatch: Partial<typeof user.$inferInsert> = {
        authorStatus: "verified",
        name: app.displayName,
        bio: app.bio,
        updatedAt: new Date(),
      };
      if (app.avatarUrl) {
        approvedPatch.image = app.avatarUrl;
      }
      if (app.locationCity) {
        approvedPatch.locationCity = app.locationCity;
      }
      if (app.socialLinks) {
        approvedPatch.socialLinks = {
          ...(currentUser.socialLinks ?? {}),
          ...app.socialLinks,
        };
      }

      await tx.update(user).set(approvedPatch).where(eq(user.id, app.userId));

      if (app.claimedBookId) {
        await tx
          .update(books)
          .set({
            authorUserId: app.userId,
            updatedAt: new Date(),
          })
          .where(eq(books.id, app.claimedBookId));
      }
    } else if (input.status === "rejected") {
      // Guard against an older historical application overwriting a newer verified application.
      const [otherVerified] = await tx
        .select({ id: authorApplications.id })
        .from(authorApplications)
        .where(
          and(
            eq(authorApplications.userId, app.userId),
            eq(authorApplications.status, "verified"),
            ne(authorApplications.id, app.id),
          ),
        )
        .limit(1);

      if (!otherVerified) {
        await tx
          .update(user)
          .set({
            authorStatus: "rejected",
            updatedAt: new Date(),
          })
          .where(eq(user.id, app.userId));
      }

      if (input.unlinkBooks === true) {
        const unlinked = await tx
          .update(books)
          .set({ authorUserId: null, updatedAt: new Date() })
          .where(eq(books.authorUserId, app.userId))
          .returning({ id: books.id });
        unlinkedBookCount = unlinked.length;
      }
    }

    const [updatedApp] = await tx
      .update(authorApplications)
      .set({
        status: input.status,
        rejectionReason: effectiveRejectionReason,
        reviewedByUserId: reviewerUserId,
        reviewNotes: input.reviewNotes ?? null,
        updatedAt: new Date(),
      })
      .where(eq(authorApplications.id, id))
      .returning();

    await recordAdminAudit(
      {
        actorUserId: actor?.id ?? reviewerUserId,
        actorName: actor?.name ?? null,
        actorEmail: actor?.email ?? null,
        actorRole: actor?.role ?? "editorial_lead",
        action:
          app.status === "verified" && input.status === "rejected"
            ? "partners.author_application.revoke"
            : "partners.author_application.review",
        targetType: "author_application",
        targetId: id,
        reason:
          effectiveRejectionReason ??
          input.reviewNotes ??
          `Pengajuan penulis ${input.status}`,
        metadata: {
          previousStatus: app.status,
          status: input.status,
          applicantUserId: app.userId,
          claimedBookId: app.claimedBookId ?? null,
          unlinkBooks: Boolean(input.unlinkBooks),
          unlinkedBookCount,
        },
        reqId: actor?.reqId ?? null,
        ipAddress: actor?.ipAddress ?? null,
      },
      tx,
    );

    return {
      ...updatedApp,
      createdAt: updatedApp.createdAt.toISOString(),
      updatedAt: updatedApp.updatedAt.toISOString(),
    };
  });
}

export async function listAdminPublishers(
  query: AdminListQueryInput,
): Promise<PublisherDto[]> {
  const validStatuses = new Set(["pending", "verified", "rejected"]);
  const whereClause =
    query.status && validStatuses.has(query.status)
      ? eq(
          publishers.verificationStatus,
          query.status as "pending" | "verified" | "rejected",
        )
      : undefined;

  const rows = await db
    .select()
    .from(publishers)
    .where(whereClause)
    .orderBy(desc(publishers.createdAt), desc(publishers.id))
    .limit(query.limit ?? 50)
    .offset(query.offset ?? 0);

  return rows.map((p) => ({
    ...p,
    verifiedAt: p.verifiedAt ? p.verifiedAt.toISOString() : null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  }));
}

export async function verifyAdminPublisher(
  id: string,
  input: AdminVerifyPublisherInput,
  actor?: AdminCmsActor,
): Promise<PublisherDto> {
  const status = (input.verificationStatus || input.status)!;

  return await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(publishers)
      .where(eq(publishers.id, id))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new HttpError(404, "NOT_FOUND", "Penerbit tidak ditemukan.");
    }

    const effectiveRejectionReason =
      status === "rejected"
        ? (input.rejectionReason ?? input.reason ?? "").trim()
        : null;

    if (
      status === "rejected" &&
      (!effectiveRejectionReason || effectiveRejectionReason.length < 5)
    ) {
      throw new HttpError(
        400,
        "REJECTION_REASON_REQUIRED",
        "Alasan penolakan penerbit wajib diisi minimal 5 karakter.",
      );
    }

    // Preserve original verifiedAt on idempotent re-verification.
    const verifiedAt =
      status === "verified" ? (existing.verifiedAt ?? new Date()) : null;

    const [updated] = await tx
      .update(publishers)
      .set({
        verificationStatus: status,
        rejectionReason: effectiveRejectionReason,
        verifiedAt,
        updatedAt: new Date(),
      })
      .where(eq(publishers.id, id))
      .returning();

    if (!updated) {
      throw new HttpError(404, "NOT_FOUND", "Penerbit tidak ditemukan.");
    }

    if (actor) {
      await recordAdminAudit(
        {
          actorUserId: actor.id,
          actorName: actor.name ?? null,
          actorEmail: actor.email ?? null,
          actorRole: actor.role,
          action: "partners.publisher.verify",
          targetType: "publisher",
          targetId: id,
          reason:
            effectiveRejectionReason ??
            input.reason?.trim() ??
            `Status penerbit diubah dari ${existing.verificationStatus} ke ${status}`,
          metadata: {
            previousStatus: existing.verificationStatus,
            status,
            slug: updated.slug,
          },
          reqId: actor.reqId ?? null,
          ipAddress: actor.ipAddress ?? null,
        },
        tx,
      );
    }

    return {
      ...updated,
      verifiedAt: updated.verifiedAt ? updated.verifiedAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  });
}

export async function createAdminClaimBatch(
  input: CreateClaimBatchInput,
  actor?: AdminCmsActor,
): Promise<{
  batch: BookClaimBatchDto;
  codes: string[];
}> {
  return await db.transaction(async (tx) => {
    const [pub] = await tx
      .select()
      .from(publishers)
      .where(eq(publishers.id, input.publisherId));

    if (!pub) {
      throw new HttpError(404, "NOT_FOUND", "Penerbit tidak ditemukan.");
    }

    const [book] = await tx
      .select()
      .from(books)
      .where(eq(books.id, input.bookId));

    if (!book) {
      throw new HttpError(404, "NOT_FOUND", "Buku tidak ditemukan.");
    }
    if (book.publisherId && book.publisherId !== input.publisherId) {
      throw new HttpError(
        400,
        "BOOK_PUBLISHER_MISMATCH",
        "Buku yang dipilih tidak terdaftar di bawah penerbit tersebut.",
      );
    }

    // Check existing batches for this book
    const [existingCountRow] = await tx
      .select({ count: sql<number>`count(*)` })
      .from(bookClaimBatches)
      .where(eq(bookClaimBatches.bookId, input.bookId));

    const existingBatchesCount = Number(existingCountRow?.count ?? 0);
    const isFirstBatch = existingBatchesCount === 0;

    const billingStatus = isFirstBatch ? "free_tier" : "unbilled";
    const unitFeeIdr = isFirstBatch ? 0 : (pub.claimCodeFeeIdr ?? 2000);

    const [batch] = await tx
      .insert(bookClaimBatches)
      .values({
        bookId: input.bookId,
        publisherId: input.publisherId,
        batchName: input.batchName,
        totalCodes: input.totalCodes,
        unitFeeIdr,
        billingStatus,
      })
      .returning();

    const generatedCodes: string[] = [];
    const codeRecords: {
      bookId: string;
      batchId: string;
      code: string;
      isDemo: boolean;
    }[] = [];

    for (let i = 0; i < input.totalCodes; i++) {
      const code = generateClaimCode();
      generatedCodes.push(code);
      codeRecords.push({
        bookId: input.bookId,
        batchId: batch.id,
        code,
        isDemo: false,
      });
    }

    // Insert codes in chunks to prevent query parameter limits
    const CHUNK_SIZE = 500;
    for (let i = 0; i < codeRecords.length; i += CHUNK_SIZE) {
      const chunk = codeRecords.slice(i, i + CHUNK_SIZE);
      await tx.insert(bookClaimCodes).values(chunk);
    }

    if (actor) {
      await recordAdminAudit(
        {
          actorUserId: actor.id,
          actorName: actor.name ?? null,
          actorEmail: actor.email ?? null,
          actorRole: actor.role,
          action: "finance.claim_batch.create",
          targetType: "claim_batch",
          targetId: batch.id,
          reason: `Membuat batch klaim ${input.batchName} (${input.totalCodes} kode)`,
          metadata: {
            bookId: input.bookId,
            publisherId: input.publisherId,
            totalCodes: input.totalCodes,
            unitFeeIdr,
            billingStatus,
          },
          reqId: actor.reqId ?? null,
          ipAddress: actor.ipAddress ?? null,
        },
        tx,
      );
    }

    return {
      batch: {
        id: batch.id,
        bookId: batch.bookId,
        bookSlug: book.slug,
        bookTitle: book.title,
        publisherId: batch.publisherId,
        publisherName: pub.name,
        batchName: batch.batchName,
        totalCodes: batch.totalCodes,
        unitFeeIdr: batch.unitFeeIdr,
        billingStatus: batch.billingStatus,
        createdAt: batch.createdAt.toISOString(),
      },
      codes: generatedCodes,
    };
  });
}

export async function getAdminClaimBatchCodes(batchId: string) {
  const [batchRow] = await db
    .select({
      id: bookClaimBatches.id,
      bookId: bookClaimBatches.bookId,
      bookSlug: books.slug,
      bookTitle: books.title,
      publisherId: bookClaimBatches.publisherId,
      publisherName: publishers.name,
      batchName: bookClaimBatches.batchName,
      totalCodes: bookClaimBatches.totalCodes,
      unitFeeIdr: bookClaimBatches.unitFeeIdr,
      billingStatus: bookClaimBatches.billingStatus,
      createdAt: bookClaimBatches.createdAt,
    })
    .from(bookClaimBatches)
    .leftJoin(books, eq(bookClaimBatches.bookId, books.id))
    .leftJoin(publishers, eq(bookClaimBatches.publisherId, publishers.id))
    .where(eq(bookClaimBatches.id, batchId));

  if (!batchRow) {
    throw new HttpError(404, "NOT_FOUND", "Batch kode klaim tidak ditemukan.");
  }

  const codes = await db
    .select({
      id: bookClaimCodes.id,
      code: bookClaimCodes.code,
      isDemo: bookClaimCodes.isDemo,
      claimedByUserId: bookClaimCodes.claimedByUserId,
      claimedAt: bookClaimCodes.claimedAt,
      createdAt: bookClaimCodes.createdAt,
    })
    .from(bookClaimCodes)
    .where(eq(bookClaimCodes.batchId, batchId))
    .orderBy(desc(bookClaimCodes.createdAt));

  return {
    batch: {
      ...batchRow,
      createdAt: batchRow.createdAt.toISOString(),
    },
    codes: codes.map((c) => ({
      ...c,
      claimedAt: c.claimedAt ? c.claimedAt.toISOString() : null,
      createdAt: c.createdAt.toISOString(),
    })),
  };
}
