import { z } from "zod";

export const uuidParamSchema = z.string().uuid("Format ID tidak valid");

export const adminVerifyCalendarSchema = z
  .object({
    verificationStatus: z.enum(["pending", "verified", "rejected"]).optional(),
    status: z.enum(["pending", "verified", "rejected"]).optional(),
    rejectionReason: z.string().trim().max(1000).optional().nullable(),
    reason: z.string().trim().max(500).optional().nullable(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const nextStatus = data.verificationStatus ?? data.status;
    if (!nextStatus) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["verificationStatus"],
        message: "Status verifikasi wajib diisi",
      });
      return;
    }
    if (nextStatus === "rejected") {
      const effectiveReason = (
        data.rejectionReason ??
        data.reason ??
        ""
      ).trim();
      if (effectiveReason.length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["rejectionReason"],
          message: "Alasan penolakan komunitas minimal 5 karakter",
        });
      }
    }
  });

export const adminReviewAuthorApplicationSchema = z
  .object({
    status: z.enum(["verified", "rejected"]),
    reviewNotes: z.string().trim().max(1000).optional().nullable(),
    rejectionReason: z.string().trim().max(1000).optional().nullable(),
    unlinkBooks: z.boolean().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.status === "rejected") {
      const effectiveReason = (
        data.rejectionReason ??
        data.reviewNotes ??
        ""
      ).trim();
      if (effectiveReason.length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["rejectionReason"],
          message:
            "Alasan penolakan atau pencabutan penulis minimal 5 karakter",
        });
      }
    }
  });

export const adminVerifyPublisherSchema = z
  .object({
    verificationStatus: z.enum(["pending", "verified", "rejected"]).optional(),
    status: z.enum(["pending", "verified", "rejected"]).optional(),
    rejectionReason: z.string().trim().max(1000).optional().nullable(),
    reason: z.string().trim().max(500).optional().nullable(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const nextStatus = data.verificationStatus ?? data.status;
    if (!nextStatus) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["verificationStatus"],
        message: "Status verifikasi penerbit wajib diisi",
      });
      return;
    }
    if (nextStatus === "rejected") {
      const effectiveReason = (
        data.rejectionReason ??
        data.reason ??
        ""
      ).trim();
      if (effectiveReason.length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["rejectionReason"],
          message: "Alasan penolakan penerbit minimal 5 karakter",
        });
      }
    }
  });

export const adminListQuerySchema = z
  .object({
    status: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const adminDashboardPeriodSchema = z.enum([
  "today",
  "7d",
  "30d",
  "month",
  "quarter",
]);

export const adminDashboardQuerySchema = z
  .object({
    period: adminDashboardPeriodSchema.default("30d"),
  })
  .strict();

export const adminRetentionSegmentSchema = z.enum([
  "all",
  "signed_in",
  "guest",
]);
export type AdminRetentionSegment = z.infer<typeof adminRetentionSegmentSchema>;

export const adminRetentionGranularitySchema = z.enum(["weekly", "daily"]);
export type AdminRetentionGranularity = z.infer<
  typeof adminRetentionGranularitySchema
>;

export const adminRetentionQuerySchema = z
  .object({
    segment: adminRetentionSegmentSchema.default("all"),
    granularity: adminRetentionGranularitySchema.default("weekly"),
    lookback: z.coerce.number().int().min(4).max(30).optional(),
  })
  .strict();
export type AdminRetentionQuery = z.infer<typeof adminRetentionQuerySchema>;

export const staffRoleValueSchema = z.enum([
  "super_admin",
  "finance_ops",
  "editorial_lead",
  "community_curator",
  "trust_safety",
  "support_viewer",
]);

export const adminUpdateStaffRolesSchema = z
  .object({
    roles: z.array(staffRoleValueSchema).max(6),
    reason: z
      .string()
      .trim()
      .min(5, "Alasan perubahan peran minimal 5 karakter")
      .max(500, "Alasan maksimal 500 karakter"),
  })
  .strict();

export const adminStaffSearchQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(25).default(10),
  })
  .strict();

export const adminAuditCategorySchema = z.enum([
  "users",
  "catalog",
  "partners",
  "economics",
  "finance",
  "events",
  "spots",
  "moderation",
  "drm",
  "team",
  "audit",
]);

export type AdminAuditCategory = z.infer<typeof adminAuditCategorySchema>;

function isValidIsoCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [yStr, mStr, dStr] = value.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const probe = new Date(Date.UTC(y, m - 1, d));
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
  );
}

const isoCalendarDateField = (label: string) =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, `Format ${label} harus YYYY-MM-DD`)
    .refine(isValidIsoCalendarDate, `${label} tidak valid secara kalender`);

const adminAuditLogFilterFields = {
  actorUserId: z.string().trim().max(120).optional(),
  category: adminAuditCategorySchema.optional(),
  action: z.string().trim().max(80).optional(),
  targetType: z.string().trim().max(40).optional(),
  search: z.string().trim().max(120).optional(),
  from: isoCalendarDateField("tanggal awal").optional(),
  to: isoCalendarDateField("tanggal akhir").optional(),
};

export const adminAuditLogQuerySchema = z
  .object({
    ...adminAuditLogFilterFields,
    limit: z.coerce.number().int().min(1).max(100).default(30),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict()
  .refine((data) => !data.from || !data.to || data.from <= data.to, {
    message: "Tanggal awal tidak boleh lebih besar dari tanggal akhir",
    path: ["to"],
  });

export const adminAuditLogExportQuerySchema = z
  .object(adminAuditLogFilterFields)
  .strict()
  .refine((data) => !data.from || !data.to || data.from <= data.to, {
    message: "Tanggal awal tidak boleh lebih besar dari tanggal akhir",
    path: ["to"],
  });

export const adminUserIdParamSchema = z
  .string()
  .trim()
  .min(1, "ID pengguna wajib diisi")
  .max(128, "Format ID pengguna tidak valid");

export const adminSessionIdParamSchema = z
  .string()
  .trim()
  .min(1, "ID sesi wajib diisi")
  .max(128, "Format ID sesi tidak valid")
  .regex(/^[A-Za-z0-9_-]+$/, "Format ID sesi tidak valid");

export const adminUsersFilterSchema = z.enum([
  "all",
  "nakama_active",
  "verified_author",
  "partner_manager",
  "drm_suspended",
  "banned",
  "email_unverified",
]);

export const adminUsersSortBySchema = z.enum([
  "created_at",
  "name",
  "nakama_expires_at",
]);

export const adminUsersSortDirSchema = z.enum(["asc", "desc"]);

export const adminUsersListQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    filter: adminUsersFilterSchema.default("all"),
    sortBy: adminUsersSortBySchema.default("created_at"),
    sortDir: adminUsersSortDirSchema.default("desc"),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const adminUsersSummaryQuerySchema = z
  .object({
    range: z.enum(["14d", "30d"]).default("30d"),
  })
  .strict();

export const adminUserNakamaMutationSchema = z
  .object({
    action: z.enum(["grant_extend", "revoke"]),
    days: z.coerce.number().int().min(1).max(730).optional(),
    requestId: z.string().uuid("Format requestId harus UUID").optional(),
    reason: z
      .string()
      .trim()
      .min(5, "Alasan minimal 5 karakter")
      .max(500, "Alasan maksimal 500 karakter"),
  })
  .strict()
  .refine(
    (data) =>
      data.action === "revoke" || (data.days !== undefined && data.days >= 1),
    {
      message: "Jumlah hari wajib diisi untuk memberikan/memperpanjang Nakama",
      path: ["days"],
    },
  );

export const adminUserChangeEmailSchema = z
  .object({
    newEmail: z
      .string()
      .trim()
      .email("Format alamat email tidak valid")
      .max(255, "Alamat email maksimal 255 karakter")
      .transform((v) => v.toLowerCase()),
    verifyEmail: z.boolean().default(true),
    revokeSessions: z.boolean().default(true),
    reason: z
      .string()
      .trim()
      .min(5, "Alasan perubahan email minimal 5 karakter")
      .max(500, "Alasan maksimal 500 karakter"),
  })
  .strict();

export const adminUserBanSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(5, "Alasan ban minimal 5 karakter")
      .max(500, "Alasan maksimal 500 karakter"),
    expiresInDays: z.coerce
      .number()
      .int()
      .min(1)
      .max(3650)
      .optional()
      .nullable(),
  })
  .strict();

export const adminUserActionReasonSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(5, "Alasan minimal 5 karakter")
      .max(500, "Alasan maksimal 500 karakter"),
  })
  .strict();

// Economics, Affiliates, Transactions & Escrow/WD

export const adminUpdateEconomicConfigSchema = z
  .object({
    nakamaPlatformFeeBps: z.coerce.number().int().min(0).max(9000),
    singlePurchasePlatformFeeBps: z.coerce.number().int().min(0).max(9000),
    paidEventPlatformFeeBps: z.coerce.number().int().min(0).max(5000),
    defaultPhygitalCodeFeeIdr: z.coerce.number().int().min(0).max(100000),
    escrowClearanceDaysBook: z.coerce.number().int().min(0).max(30),
    minPayoutAmountIdr: z.coerce.number().int().min(10000).max(5000000),
    makerCheckerThresholdIdr: z.coerce
      .number()
      .int()
      .min(100000)
      .max(500000000),
    reason: z
      .string()
      .trim()
      .min(5, "Alasan perubahan minimal 5 karakter")
      .max(500),
  })
  .strict()
  .refine((data) => data.makerCheckerThresholdIdr >= data.minPayoutAmountIdr, {
    message:
      "Ambang Maker-Checker tidak boleh lebih kecil dari minimum pencairan dana",
    path: ["makerCheckerThresholdIdr"],
  });

export const adminAffiliateCampaignScopeSchema = z.enum(["book", "nakama"]);
export const adminAffiliateCampaignFundedBySchema = z.enum([
  "studio",
  "platform",
]);
export const adminAffiliateCampaignStatusSchema = z.enum([
  "active",
  "paused",
  "exhausted",
  "expired",
]);

export const adminAffiliateCampaignsQuerySchema = z
  .object({
    scope: adminAffiliateCampaignScopeSchema.optional(),
    fundedBy: adminAffiliateCampaignFundedBySchema.optional(),
    status: adminAffiliateCampaignStatusSchema.optional(),
    publisherId: z.string().uuid().optional(),
    targetCommunityId: z.string().uuid().optional(),
    search: z.string().trim().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const adminCreateAffiliateCampaignSchema = z
  .object({
    name: z.string().trim().min(3).max(160),
    scope: adminAffiliateCampaignScopeSchema,
    fundedBy: adminAffiliateCampaignFundedBySchema.default("platform"),
    bookId: z.string().uuid().optional().nullable(),
    publisherId: z.string().uuid().optional().nullable(),
    targetCommunityId: z.string().uuid().optional().nullable(),
    code: z
      .string()
      .trim()
      .min(3)
      .max(48)
      .regex(/^[A-Za-z0-9_-]+$/, "Kode hanya boleh huruf, angka, - atau _"),
    commissionBps: z.coerce.number().int().min(50).max(5000),
    maxConversions: z.coerce.number().int().min(1).max(100000),
    startsAt: z.string().datetime().optional().nullable(),
    expiresAt: z.string().datetime().optional().nullable(),
    reason: z.string().trim().min(5).max(500),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.scope === "book" && !data.bookId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["bookId"],
        message: "Kampanye afiliasi buku wajib memilih buku target",
      });
    }
    if (data.startsAt && data.expiresAt && data.expiresAt <= data.startsAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["expiresAt"],
        message: "Tanggal berakhir harus lebih besar dari tanggal mulai",
      });
    }
  });

export const adminUpdateAffiliateCampaignSchema = z
  .object({
    status: z.enum(["active", "paused", "expired"]).optional(),
    commissionBps: z.coerce.number().int().min(50).max(5000).optional(),
    maxConversions: z.coerce.number().int().min(1).max(100000).optional(),
    startsAt: z.string().datetime().optional().nullable(),
    expiresAt: z.string().datetime().optional().nullable(),
    reason: z.string().trim().min(5).max(500),
  })
  .strict();

export const adminTransactionStatusSchema = z.enum([
  "pending",
  "paid",
  "failed",
  "expired",
  "canceled",
  "refunded",
]);

export const adminTransactionsQuerySchema = z
  .object({
    status: adminTransactionStatusSchema.optional(),
    type: z.enum(["all", "self", "gift", "affiliate"]).default("all"),
    from: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal awal harus YYYY-MM-DD")
      .optional(),
    to: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal akhir harus YYYY-MM-DD")
      .optional(),
    sortBy: z.enum(["created_at", "amount", "paid_at"]).default("created_at"),
    sortDir: z.enum(["asc", "desc"]).default("desc"),
    search: z.string().trim().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const adminTransactionsSummaryQuerySchema = z
  .object({
    range: z.enum(["14d", "30d", "90d", "all"]).default("30d"),
    from: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal awal harus YYYY-MM-DD")
      .optional(),
    to: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal akhir harus YYYY-MM-DD")
      .optional(),
  })
  .strict();

export const adminRefundTransactionSchema = z
  .object({
    requestId: z.string().uuid().optional(),
    reason: z
      .string()
      .trim()
      .min(5, "Alasan refund minimal 5 karakter")
      .max(500),
  })
  .strict();

export const adminRoyaltyPeriodQuerySchema = z
  .object({
    periodMonth: z
      .string()
      .regex(/^\d{4}-\d{2}$/, "Format bulan harus YYYY-MM")
      .optional(),
  })
  .strict();

export const adminLockRoyaltyPeriodSchema = z
  .object({
    periodMonth: z
      .string()
      .regex(/^\d{4}-\d{2}$/, "Format bulan harus YYYY-MM"),
    requestId: z.string().uuid().optional(),
    reason: z.string().trim().min(5).max(500),
  })
  .strict();

export const adminWalletAccountsQuerySchema = z
  .object({
    ownerType: z
      .enum([
        "platform",
        "nakama_pool",
        "publisher",
        "author",
        "community_calendar",
      ])
      .optional(),
    search: z.string().trim().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const adminWalletEntriesQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const adminBankAccountsQuerySchema = z
  .object({
    status: z.enum(["pending", "verified", "rejected"]).optional(),
    search: z.string().trim().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const adminVerifyBankAccountSchema = z
  .object({
    status: z.enum(["verified", "rejected"]),
    reason: z.string().trim().min(5).max(500),
  })
  .strict();

export const adminPayoutsQuerySchema = z
  .object({
    status: z
      .enum(["pending", "approved", "processing", "completed", "rejected"])
      .optional(),
    search: z.string().trim().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const adminProcessPayoutSchema = z
  .object({
    action: z.enum(["approve", "complete", "reject", "recover_failed"]),
    referenceNumber: z.string().trim().max(120).optional().nullable(),
    transferFeeIdr: z.coerce.number().int().min(0).max(1_000_000).optional(),
    requestId: z.string().uuid().optional(),
    reason: z.string().trim().min(5).max(500),
  })
  .strict();

// ---------------- Digital Catalog & Partner Ecosystem ---------------- //

export const adminCatalogOrphanFilterSchema = z.enum([
  "all",
  "no_publisher",
  "no_author",
  "any",
]);

export const adminCatalogSortBySchema = z.enum([
  "default",
  "createdAt",
  "publishedYear",
  "readCount",
  "ratingAvg",
]);

export const adminCatalogQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    policy: z
      .enum(["all", "free_open", "nakama_subscription", "single_purchase"])
      .default("all"),
    status: z
      .enum(["all", "active", "archived", "bulletin", "orphan"])
      .default("all"),
    publisherId: z.string().uuid().optional(),
    isWeeklyBulletin: z.enum(["all", "true", "false"]).default("all"),
    orphan: adminCatalogOrphanFilterSchema.default("all"),
    sortBy: adminCatalogSortBySchema.default("default"),
    sortDir: z.enum(["asc", "desc"]).default("desc"),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const adminUpdateBookSchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    slug: z
      .string()
      .trim()
      .min(2)
      .max(120)
      .regex(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        "Slug hanya boleh huruf kecil, angka, dan tanda hubung",
      )
      .optional(),
    author: z.string().trim().min(1).max(255).optional(),
    synopsis: z.string().trim().min(10).max(5000).optional(),
    categories: z.array(z.string().trim().min(1).max(64)).max(12).optional(),
    genres: z.array(z.string().trim().min(1).max(64)).max(12).optional(),
    collectionName: z.string().trim().max(120).optional().nullable(),
    availableLanguages: z
      .array(z.enum(["id", "en"]))
      .min(1)
      .max(5)
      .optional(),
    publishedYear: z.coerce.number().int().min(1900).max(2100).optional(),
    publisherId: z.string().uuid().optional().nullable(),
    authorUserId: z.string().trim().min(1).max(128).optional().nullable(),
    digitalPolicy: z
      .enum(["free_open", "nakama_subscription", "single_purchase"])
      .optional(),
    digitalPriceIdr: z.coerce
      .number()
      .int()
      .min(0)
      .max(5000000)
      .optional()
      .nullable(),
    authorRoyaltyShareBps: z.coerce
      .number()
      .int()
      .min(0)
      .max(10000)
      .optional()
      .nullable(),
    securityLevel: z
      .enum(["standard_blur", "strict_blur", "watermark_only"])
      .optional(),
    isWeeklyBulletin: z.boolean().optional(),
    bulletinExcerpt: z.string().trim().max(500).optional().nullable(),
    isArchived: z.boolean().optional(),
    reason: z
      .string()
      .trim()
      .min(5, "Alasan perubahan minimal 5 karakter")
      .max(500),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasMutableField =
      data.title !== undefined ||
      data.slug !== undefined ||
      data.author !== undefined ||
      data.synopsis !== undefined ||
      data.categories !== undefined ||
      data.genres !== undefined ||
      data.collectionName !== undefined ||
      data.availableLanguages !== undefined ||
      data.publishedYear !== undefined ||
      data.publisherId !== undefined ||
      data.authorUserId !== undefined ||
      data.digitalPolicy !== undefined ||
      data.digitalPriceIdr !== undefined ||
      data.authorRoyaltyShareBps !== undefined ||
      data.securityLevel !== undefined ||
      data.isWeeklyBulletin !== undefined ||
      data.bulletinExcerpt !== undefined ||
      data.isArchived !== undefined;

    if (!hasMutableField) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message: "Minimal satu perubahan data buku wajib disertakan",
      });
    }

    if (data.isArchived === true && data.isWeeklyBulletin === true) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["isWeeklyBulletin"],
        message: "Buku yang diarsipkan tidak dapat dijadikan Buletin Mingguan",
      });
    }

    if (
      data.digitalPolicy === "single_purchase" &&
      data.digitalPriceIdr !== undefined &&
      (data.digitalPriceIdr === null || data.digitalPriceIdr <= 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["digitalPriceIdr"],
        message: "Harga beli putus harus lebih dari Rp0",
      });
    }
  });

export const adminPartnerPublisherStatusSchema = z.enum([
  "all",
  "pending",
  "verified",
  "rejected",
]);

export const adminPartnerRegistrationTypeFilterSchema = z.enum([
  "all",
  "isbn_prefix",
  "association_member",
  "business_entity",
  "indie_imprint",
]);

export const adminPartnerCommunityStatusSchema = z.enum([
  "all",
  "pending",
  "verified",
  "rejected",
]);

export const adminPartnerCommunityTypeFilterSchema = z.enum([
  "all",
  "community",
  "author",
  "publisher",
]);

export const adminPartnersQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    status: z.enum(["all", "pending", "verified", "rejected"]).default("all"),
    countryCode: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{2}$/, "Kode negara harus 2 huruf ISO")
      .optional(),
    registrationType: adminPartnerRegistrationTypeFilterSchema.default("all"),
    type: adminPartnerCommunityTypeFilterSchema.default("all"),
    sortBy: z.enum(["createdAt", "name"]).default("createdAt"),
    sortDir: z.enum(["asc", "desc"]).default("desc"),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const adminPartnerPublishersQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    status: adminPartnerPublisherStatusSchema.default("all"),
    countryCode: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{2}$/, "Kode negara harus 2 huruf ISO")
      .optional(),
    registrationType: adminPartnerRegistrationTypeFilterSchema.default("all"),
    sortBy: z.enum(["createdAt", "name"]).default("createdAt"),
    sortDir: z.enum(["asc", "desc"]).default("desc"),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const adminPartnerAuthorsQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    status: z.enum(["all", "pending", "verified", "rejected"]).default("all"),
    sortBy: z.enum(["createdAt", "name"]).default("createdAt"),
    sortDir: z.enum(["asc", "desc"]).default("desc"),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const adminPartnerCommunitiesQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    status: adminPartnerCommunityStatusSchema.default("all"),
    type: adminPartnerCommunityTypeFilterSchema.default("all"),
    sortBy: z.enum(["createdAt", "name"]).default("createdAt"),
    sortDir: z.enum(["asc", "desc"]).default("desc"),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const adminAddPublisherMemberSchema = z
  .object({
    email: z.string().trim().email("Email tidak valid"),
    role: z.enum(["owner", "editor", "finance"]),
    reason: z.string().trim().min(5).max(500),
  })
  .strict();

export const adminUpdatePublisherMemberRoleSchema = z
  .object({
    role: z.enum(["owner", "editor", "finance"]),
    reason: z
      .string()
      .trim()
      .min(5, "Alasan perubahan peran minimal 5 karakter")
      .max(500),
  })
  .strict();

export const adminAddCommunityMemberSchema = z
  .object({
    email: z.string().trim().email("Email tidak valid"),
    role: z.enum(["owner", "admin", "checkin_staff", "member"]),
    reason: z.string().trim().min(5).max(500),
  })
  .strict();

export const adminUpdateCommunityMemberRoleSchema = z
  .object({
    role: z.enum(["owner", "admin", "checkin_staff", "member"]),
    reason: z
      .string()
      .trim()
      .min(5, "Alasan perubahan peran minimal 5 karakter")
      .max(500),
  })
  .strict();

export const adminRemovePartnerMemberSchema = z
  .object({
    reason: z.string().trim().min(5).max(500).optional(),
  })
  .strict();

export const adminUpdatePublisherLegalitySchema = z
  .object({
    countryCode: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{2}$/, "Kode negara harus 2 huruf ISO")
      .transform((v) => v.toUpperCase())
      .optional(),
    registrationType: z
      .enum([
        "isbn_prefix",
        "association_member",
        "business_entity",
        "indie_imprint",
      ])
      .optional()
      .nullable(),
    registrationNumber: z.string().trim().max(120).optional().nullable(),
    ikapiNumber: z.string().trim().max(80).optional().nullable(),
    city: z.string().trim().max(80).optional().nullable(),
    reason: z
      .string()
      .trim()
      .min(5, "Alasan perubahan legalitas minimal 5 karakter")
      .max(500),
  })
  .strict()
  .refine(
    (d) =>
      d.countryCode !== undefined ||
      d.registrationType !== undefined ||
      d.registrationNumber !== undefined ||
      d.ikapiNumber !== undefined ||
      d.city !== undefined,
    {
      message: "Minimal satu kolom legalitas penerbit wajib diubah",
      path: ["reason"],
    },
  );

export const adminAuthorBookLinkSchema = z
  .object({
    bookId: z.string().uuid("ID buku tidak valid"),
    action: z.enum(["link", "unlink"]),
    forceTransfer: z.boolean().optional(),
    reason: z
      .string()
      .trim()
      .min(5, "Alasan perubahan tautan buku minimal 5 karakter")
      .max(500),
  })
  .strict();

// Events, UGC Moderation & DRM Operations

export const adminEventsQuerySchema = z
  .object({
    status: z
      .enum([
        "all",
        "draft",
        "pending_review",
        "published",
        "canceled",
        "completed",
      ])
      .default("all"),
    format: z.enum(["all", "offline", "online", "hybrid"]).default("all"),
    search: z.string().trim().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const adminModerateEventSchema = z
  .object({
    status: z.enum(["published", "canceled"]),
    reason: z.string().trim().min(5).max(500),
  })
  .strict();

export const adminEventReportsQuerySchema = z
  .object({
    status: z.enum(["all", "open", "resolved", "dismissed"]).default("open"),
    search: z.string().trim().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const adminResolveEventReportSchema = z
  .object({
    status: z.enum(["resolved", "dismissed"]),
    cancelEvent: z.boolean().optional().default(false),
    resolutionNote: z.string().trim().min(5).max(500),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.status === "dismissed" && data.cancelEvent) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cancelEvent"],
        message: "Laporan yang diabaikan tidak dapat membatalkan acara.",
      });
    }
  });

export const adminModerationQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    postKind: z
      .enum(["all", "note", "article", "quote", "session"])
      .default("all"),
    maxRating: z.coerce.number().int().min(1).max(5).optional(),
    from: z.string().trim().max(32).optional(),
    to: z.string().trim().max(32).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const adminContentReportsQuerySchema = z
  .object({
    status: z.enum(["all", "open", "resolved", "dismissed"]).default("open"),
    targetType: z
      .enum(["all", "post", "reply", "quote", "session"])
      .default("all"),
    search: z.string().trim().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const adminResolveContentReportSchema = z
  .object({
    status: z.enum(["resolved", "dismissed"]),
    actionOnTarget: z.enum(["none", "unpublish"]).optional().default("none"),
    resolutionNote: z
      .string()
      .trim()
      .min(5, "Catatan resolusi minimal 5 karakter")
      .max(500),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.status === "dismissed" && data.actionOnTarget === "unpublish") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["actionOnTarget"],
        message: "Laporan yang diabaikan tidak dapat menurunkan konten.",
      });
    }
  });

export const adminModerationReasonSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(5, "Alasan moderasi minimal 5 karakter")
      .max(500),
  })
  .strict();

export const adminUnpublishFeedItemSchema = z
  .object({
    kind: z.enum(["creator_post", "quote", "session"]).default("creator_post"),
    reason: z
      .string()
      .trim()
      .min(5, "Alasan moderasi minimal 5 karakter")
      .max(500),
  })
  .strict();

export const adminDrmManualFreezeSchema = z
  .object({
    userId: z.string().trim().min(1).max(128),
    bookSlug: z
      .string()
      .trim()
      .max(120)
      .regex(/^[a-z0-9-]+$/, "Slug buku tidak valid")
      .optional()
      .nullable(),
    reason: z
      .string()
      .trim()
      .min(5, "Alasan pembekuan minimal 5 karakter")
      .max(500),
  })
  .strict();

export type AdminDashboardPeriod = z.infer<typeof adminDashboardPeriodSchema>;
export type AdminDashboardQuery = z.infer<typeof adminDashboardQuerySchema>;
export type StaffRoleValue = z.infer<typeof staffRoleValueSchema>;
export type AdminUpdateStaffRolesInput = z.infer<
  typeof adminUpdateStaffRolesSchema
>;
export type AdminAuditLogQuery = z.infer<typeof adminAuditLogQuerySchema>;
export type AdminAuditLogExportQuery = z.infer<
  typeof adminAuditLogExportQuerySchema
>;
export type AdminUsersFilter = z.infer<typeof adminUsersFilterSchema>;
export type AdminUsersSortBy = z.infer<typeof adminUsersSortBySchema>;
export type AdminUsersSortDir = z.infer<typeof adminUsersSortDirSchema>;
export type AdminUsersListQuery = z.infer<typeof adminUsersListQuerySchema>;
export type AdminUsersSummaryQuery = z.infer<
  typeof adminUsersSummaryQuerySchema
>;
export type AdminUserNakamaMutationInput = z.infer<
  typeof adminUserNakamaMutationSchema
>;
export type AdminUserChangeEmailInput = z.infer<
  typeof adminUserChangeEmailSchema
>;
export type AdminUserBanInput = z.infer<typeof adminUserBanSchema>;
export type AdminUserActionReasonInput = z.infer<
  typeof adminUserActionReasonSchema
>;
export type AdminUpdateEconomicConfigInput = z.infer<
  typeof adminUpdateEconomicConfigSchema
>;
export type AdminAffiliateCampaignsQuery = z.infer<
  typeof adminAffiliateCampaignsQuerySchema
>;
export type AdminCreateAffiliateCampaignInput = z.infer<
  typeof adminCreateAffiliateCampaignSchema
>;
export type AdminUpdateAffiliateCampaignInput = z.infer<
  typeof adminUpdateAffiliateCampaignSchema
>;
export type AdminTransactionsQuery = z.infer<
  typeof adminTransactionsQuerySchema
>;
export type AdminTransactionsSummaryQuery = z.infer<
  typeof adminTransactionsSummaryQuerySchema
>;
export type AdminRefundTransactionInput = z.infer<
  typeof adminRefundTransactionSchema
>;
export type AdminRoyaltyPeriodQuery = z.infer<
  typeof adminRoyaltyPeriodQuerySchema
>;
export type AdminLockRoyaltyPeriodInput = z.infer<
  typeof adminLockRoyaltyPeriodSchema
>;
export type AdminWalletAccountsQuery = z.infer<
  typeof adminWalletAccountsQuerySchema
>;
export type AdminWalletEntriesQuery = z.infer<
  typeof adminWalletEntriesQuerySchema
>;
export type AdminBankAccountsQuery = z.infer<
  typeof adminBankAccountsQuerySchema
>;
export type AdminVerifyBankAccountInput = z.infer<
  typeof adminVerifyBankAccountSchema
>;
export type AdminPayoutsQuery = z.infer<typeof adminPayoutsQuerySchema>;
export type AdminProcessPayoutInput = z.infer<typeof adminProcessPayoutSchema>;
export type AdminCatalogQuery = z.infer<typeof adminCatalogQuerySchema>;
export type AdminUpdateBookInput = z.infer<typeof adminUpdateBookSchema>;
export type AdminPartnersQuery = z.infer<typeof adminPartnersQuerySchema>;
export type AdminPartnerPublishersQuery = z.infer<
  typeof adminPartnerPublishersQuerySchema
>;
export type AdminPartnerAuthorsQuery = z.infer<
  typeof adminPartnerAuthorsQuerySchema
>;
export type AdminPartnerCommunitiesQuery = z.infer<
  typeof adminPartnerCommunitiesQuerySchema
>;
export type AdminAddPublisherMemberInput = z.infer<
  typeof adminAddPublisherMemberSchema
>;
export type AdminUpdatePublisherMemberRoleInput = z.infer<
  typeof adminUpdatePublisherMemberRoleSchema
>;
export type AdminAddCommunityMemberInput = z.infer<
  typeof adminAddCommunityMemberSchema
>;
export type AdminUpdateCommunityMemberRoleInput = z.infer<
  typeof adminUpdateCommunityMemberRoleSchema
>;
export type AdminRemovePartnerMemberInput = z.infer<
  typeof adminRemovePartnerMemberSchema
>;
export type AdminUpdatePublisherLegalityInput = z.infer<
  typeof adminUpdatePublisherLegalitySchema
>;
export type AdminAuthorBookLinkInput = z.infer<
  typeof adminAuthorBookLinkSchema
>;
export type AdminEventsQuery = z.infer<typeof adminEventsQuerySchema>;
export type AdminModerateEventInput = z.infer<typeof adminModerateEventSchema>;
export type AdminEventReportsQuery = z.infer<
  typeof adminEventReportsQuerySchema
>;
export type AdminResolveEventReportInput = z.infer<
  typeof adminResolveEventReportSchema
>;
export type AdminModerationQuery = z.infer<typeof adminModerationQuerySchema>;
export type AdminContentReportsQuery = z.infer<
  typeof adminContentReportsQuerySchema
>;
export type AdminResolveContentReportInput = z.infer<
  typeof adminResolveContentReportSchema
>;
export type AdminModerationReasonInput = z.infer<
  typeof adminModerationReasonSchema
>;
export type AdminUnpublishFeedItemInput = z.input<
  typeof adminUnpublishFeedItemSchema
>;
export type AdminUnpublishFeedItem = z.infer<
  typeof adminUnpublishFeedItemSchema
>;
export type AdminDrmManualFreezeInput = z.infer<
  typeof adminDrmManualFreezeSchema
>;

export type AdminVerifyCalendarInput = z.infer<
  typeof adminVerifyCalendarSchema
>;
export type AdminReviewAuthorApplicationInput = z.infer<
  typeof adminReviewAuthorApplicationSchema
>;
export type AdminVerifyPublisherInput = z.infer<
  typeof adminVerifyPublisherSchema
>;
export type AdminListQueryInput = {
  status?: string;
  limit?: number;
  offset?: number;
};
export type AdminListQueryOutput = z.infer<typeof adminListQuerySchema>;
