import { randomBytes } from "node:crypto";
import { and, desc, eq, ilike, inArray, ne, or, sql } from "drizzle-orm";
import type {
  AdminOverviewDto,
  AdminSpotModerationItemDto,
  BookClaimBatchDto,
  PublisherDto,
  ReadingSpotReportDto,
} from "@starter/shared/types";
import type {
  AdminListQueryInput,
  AdminReviewAuthorApplicationInput,
  AdminVerifyCalendarInput,
  AdminVerifyPublisherInput,
} from "@starter/shared/validators/admin";
import type { CreateClaimBatchInput } from "@starter/shared/validators/publisher";
import type {
  ListAdminSpotsQuery,
  ModerateSpotInput,
} from "@starter/shared/validators/spots";
import { db } from "../db";
import {
  authorApplications,
  bookClaimBatches,
  bookClaimCodes,
  bookPurchases,
  books,
  communityCalendars,
  membershipOrders,
  publishers,
  readingSpotReports,
  readingSpots,
  user,
  walletLedgerEntries,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import { recordAdminAudit } from "./admin-audit.service";
import { getActiveEconomicConfig } from "./admin-economics.service";
import { countRecentHighRiskDrmEvents24h } from "./drm.service";
import { toSpotSummary } from "./spots.service";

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

  const [
    [pendingCalRow],
    [pendingAuthorRow],
    [pendingPubRow],
    [pendingSpotsRow],
    [openSpotReportsRow],
    financeBundle,
    highRiskDrmEvents24hCount,
  ] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)` })
      .from(communityCalendars)
      .where(eq(communityCalendars.verificationStatus, "pending")),
    db
      .select({ count: sql<number>`count(*)` })
      .from(authorApplications)
      .where(eq(authorApplications.status, "pending")),
    db
      .select({ count: sql<number>`count(*)` })
      .from(publishers)
      .where(eq(publishers.verificationStatus, "pending")),
    db
      .select({ count: sql<number>`count(*)` })
      .from(readingSpots)
      .where(eq(readingSpots.status, "pending_review")),
    db
      .select({ count: sql<number>`count(*)` })
      .from(readingSpotReports)
      .where(eq(readingSpotReports.status, "open")),
    includeFinance
      ? Promise.all([
          getActiveEconomicConfig(),
          db
            .select({
              total: sql<number>`COALESCE(SUM(COALESCE(subtotal_idr, price_idr)), 0)`,
            })
            .from(membershipOrders)
            .where(eq(membershipOrders.status, "paid")),
          db
            .select({
              totalSales: sql<number>`COALESCE(SUM(COALESCE(subtotal_idr, price_idr)), 0)`,
              totalPublisherShare: sql<number>`COALESCE(SUM(publisher_share_idr + author_share_idr), 0)`,
              totalNetAnzabook: sql<number>`COALESCE(SUM(anzabook_net_idr), 0)`,
            })
            .from(bookPurchases)
            .where(eq(bookPurchases.status, "paid")),
          db
            .select({
              totalAffiliate: sql<number>`COALESCE(SUM(GREATEST(amount_idr, 0)), 0)`,
            })
            .from(walletLedgerEntries)
            .where(eq(walletLedgerEntries.entryType, "affiliate_commission")),
        ])
      : Promise.resolve(null),
    countRecentHighRiskDrmEvents24h(),
  ]);

  let estimatedNakamaRoyaltyPoolIdr = 0;
  let totalSinglePurchaseSalesIdr = 0;
  let totalPublisherShareIdr = 0;
  let totalAffiliateCommissionsIdr = 0;
  let totalNetAnzabookIdr = 0;

  if (financeBundle) {
    const [config, [membershipRevRow], [singlePurchaseRevRow], [affiliateRow]] =
      financeBundle;
    const membershipNetTotal = Number(membershipRevRow?.total ?? 0);
    estimatedNakamaRoyaltyPoolIdr = Math.round(
      (membershipNetTotal * config.nakamaCreatorPoolBps) / 10_000,
    );
    totalSinglePurchaseSalesIdr = Number(singlePurchaseRevRow?.totalSales ?? 0);
    totalPublisherShareIdr = Number(
      singlePurchaseRevRow?.totalPublisherShare ?? 0,
    );
    totalAffiliateCommissionsIdr = Number(affiliateRow?.totalAffiliate ?? 0);
    totalNetAnzabookIdr = Number(singlePurchaseRevRow?.totalNetAnzabook ?? 0);
  }

  return {
    pendingCalendarsCount: Number(pendingCalRow?.count ?? 0),
    pendingAuthorsCount: Number(pendingAuthorRow?.count ?? 0),
    pendingPublishersCount: Number(pendingPubRow?.count ?? 0),
    pendingSpotsCount: Number(pendingSpotsRow?.count ?? 0),
    openSpotReportsCount: Number(openSpotReportsRow?.count ?? 0),
    highRiskDrmEvents24hCount,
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

const SPOT_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function escapeSpotLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export async function listAdminSpots(
  query: ListAdminSpotsQuery,
): Promise<AdminSpotModerationItemDto[]> {
  const conditions = [];

  if (query.status) {
    conditions.push(eq(readingSpots.status, query.status));
  }

  if (query.hasOpenReports === true) {
    conditions.push(
      sql`exists (
        select 1 from ${readingSpotReports}
        where ${readingSpotReports.spotId} = ${readingSpots.id}
          and ${readingSpotReports.status} = 'open'
      )`,
    );
  } else if (query.hasOpenReports === false) {
    conditions.push(
      sql`not exists (
        select 1 from ${readingSpotReports}
        where ${readingSpotReports.spotId} = ${readingSpots.id}
          and ${readingSpotReports.status} = 'open'
      )`,
    );
  }

  if (query.q) {
    const pattern = `%${escapeSpotLikePattern(query.q)}%`;
    conditions.push(
      or(
        ilike(readingSpots.name, pattern),
        ilike(readingSpots.city, pattern),
        ilike(readingSpots.address, pattern),
        ilike(readingSpots.district, pattern),
      )!,
    );
  }

  const rows = await db
    .select({
      spot: readingSpots,
      submitterName: user.name,
      submitterEmail: user.email,
    })
    .from(readingSpots)
    .leftJoin(user, eq(readingSpots.submittedByUserId, user.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(readingSpots.createdAt))
    .limit(query.limit)
    .offset(query.offset);

  if (rows.length === 0) return [];

  const spotIds = rows.map((r) => r.spot.id);
  const reportRows = await db
    .select({
      report: readingSpotReports,
      reporterName: user.name,
    })
    .from(readingSpotReports)
    .leftJoin(user, eq(readingSpotReports.reporterUserId, user.id))
    .where(inArray(readingSpotReports.spotId, spotIds))
    .orderBy(desc(readingSpotReports.createdAt));

  const openCountBySpot = new Map<string, number>();
  const recentReportsBySpot = new Map<string, ReadingSpotReportDto[]>();

  for (const row of reportRows) {
    const sid = row.report.spotId;
    if (row.report.status === "open") {
      openCountBySpot.set(sid, (openCountBySpot.get(sid) ?? 0) + 1);
    }
    const list = recentReportsBySpot.get(sid) ?? [];
    if (list.length < 10) {
      list.push({
        id: row.report.id,
        spotId: row.report.spotId,
        reviewId: row.report.reviewId,
        reporterUserId: row.report.reporterUserId,
        reporterName: row.reporterName ?? null,
        reasonType: row.report.reasonType,
        details: row.report.details,
        status: row.report.status,
        createdAt: row.report.createdAt.toISOString(),
      });
      recentReportsBySpot.set(sid, list);
    }
  }

  return rows.map(({ spot, submitterName, submitterEmail }) => ({
    ...toSpotSummary(spot),
    status: spot.status,
    source: spot.source,
    rejectionReason: spot.rejectionReason,
    submittedByUserId: spot.submittedByUserId,
    submitterName: submitterName ?? null,
    submitterEmail: submitterEmail ?? null,
    openReportsCount: openCountBySpot.get(spot.id) ?? 0,
    recentReports: recentReportsBySpot.get(spot.id) ?? [],
    createdAt: spot.createdAt.toISOString(),
    updatedAt: spot.updatedAt.toISOString(),
  }));
}

export async function moderateAdminSpot(
  id: string,
  input: ModerateSpotInput,
  actor?: AdminCmsActor,
): Promise<AdminSpotModerationItemDto> {
  if (!SPOT_UUID_REGEX.test(id)) {
    throw new HttpError(404, "SPOT_NOT_FOUND", "Sudut baca tidak ditemukan.");
  }

  return await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(readingSpots)
      .where(eq(readingSpots.id, id))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new HttpError(404, "SPOT_NOT_FOUND", "Sudut baca tidak ditemukan.");
    }

    const patch: Partial<typeof readingSpots.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (input.action === "approve" || input.action === "reopen") {
      patch.status = "published";
      patch.rejectionReason = null;
    } else if (input.action === "reject") {
      patch.status = "rejected";
      patch.rejectionReason = input.rejectionReason?.trim() ?? null;
    } else if (input.action === "mark_closed") {
      patch.status = "closed";
      if (input.rejectionReason !== undefined) {
        patch.rejectionReason = input.rejectionReason.trim() || null;
      }
    }

    if (input.verifiedBadge !== undefined)
      patch.verifiedBadge = input.verifiedBadge;
    if (input.name !== undefined) patch.name = input.name;
    if (input.category !== undefined) patch.category = input.category;
    if (input.description !== undefined) patch.description = input.description;
    if (input.address !== undefined) patch.address = input.address;
    if (input.district !== undefined) patch.district = input.district;
    if (input.city !== undefined) patch.city = input.city;
    if (input.province !== undefined) patch.province = input.province;
    if (input.openingHoursText !== undefined)
      patch.openingHoursText = input.openingHoursText;
    if (input.priceRange !== undefined) patch.priceRange = input.priceRange;
    if (input.noiseLevel !== undefined) patch.noiseLevel = input.noiseLevel;
    if (input.facilities !== undefined) patch.facilities = input.facilities;
    if (input.googleMapsUrl !== undefined) {
      patch.googleMapsUrl =
        input.googleMapsUrl && input.googleMapsUrl.trim() !== ""
          ? input.googleMapsUrl.trim()
          : null;
    }
    if (input.coverUrl !== undefined) {
      patch.coverUrl =
        input.coverUrl && input.coverUrl.trim() !== ""
          ? input.coverUrl.trim()
          : null;
    }

    const [updated] = await tx
      .update(readingSpots)
      .set(patch)
      .where(eq(readingSpots.id, id))
      .returning();

    await tx
      .update(readingSpotReports)
      .set({ status: "resolved" })
      .where(
        and(
          eq(readingSpotReports.spotId, id),
          eq(readingSpotReports.status, "open"),
        ),
      );

    let submitterName: string | null = null;
    let submitterEmail: string | null = null;
    if (updated.submittedByUserId) {
      const [submitter] = await tx
        .select({ name: user.name, email: user.email })
        .from(user)
        .where(eq(user.id, updated.submittedByUserId))
        .limit(1);
      submitterName = submitter?.name ?? null;
      submitterEmail = submitter?.email ?? null;
    }

    const recentReportRows = await tx
      .select({
        report: readingSpotReports,
        reporterName: user.name,
      })
      .from(readingSpotReports)
      .leftJoin(user, eq(readingSpotReports.reporterUserId, user.id))
      .where(eq(readingSpotReports.spotId, id))
      .orderBy(desc(readingSpotReports.createdAt))
      .limit(10);

    if (actor) {
      await recordAdminAudit(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: `spots.${input.action}`,
          targetType: "reading_spot",
          targetId: id,
          reason:
            input.rejectionReason ?? `Moderasi sudut baca: ${input.action}`,
          metadata: {
            action: input.action,
            status: updated.status,
            verifiedBadge: updated.verifiedBadge,
          },
          reqId: actor.reqId ?? null,
          ipAddress: actor.ipAddress ?? null,
        },
        tx,
      );
    }

    return {
      ...toSpotSummary(updated),
      status: updated.status,
      source: updated.source,
      rejectionReason: updated.rejectionReason,
      submittedByUserId: updated.submittedByUserId,
      submitterName,
      submitterEmail,
      openReportsCount: 0,
      recentReports: recentReportRows.map((r) => ({
        id: r.report.id,
        spotId: r.report.spotId,
        reviewId: r.report.reviewId,
        reporterUserId: r.report.reporterUserId,
        reporterName: r.reporterName ?? null,
        reasonType: r.report.reasonType,
        details: r.report.details,
        status: r.report.status,
        createdAt: r.report.createdAt.toISOString(),
      })),
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  });
}
