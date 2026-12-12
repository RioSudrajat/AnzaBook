import { z } from "zod";

export const partnerOwnerTypeSchema = z.enum([
  "publisher",
  "author",
  "community_calendar",
]);

export const partnerWalletScopeQuerySchema = z
  .object({
    ownerType: partnerOwnerTypeSchema,
    ownerId: z.string().trim().min(1).max(160),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const partnerRegisterBankAccountSchema = z
  .object({
    ownerType: partnerOwnerTypeSchema,
    ownerId: z.string().trim().min(1).max(160),
    bankCode: z
      .string()
      .trim()
      .min(2, "Kode bank minimal 2 karakter")
      .max(32)
      .regex(/^[A-Za-z0-9_-]+$/, "Kode bank tidak valid"),
    bankName: z.string().trim().min(2, "Nama bank wajib diisi").max(120),
    accountNumber: z
      .string()
      .trim()
      .min(6, "Nomor rekening minimal 6 digit")
      .max(36, "Nomor rekening maksimal 36 karakter")
      .regex(/^[0-9\s-]+$/, "Nomor rekening hanya boleh berisi angka"),
    accountHolderName: z
      .string()
      .trim()
      .min(3, "Nama pemilik rekening minimal 3 karakter")
      .max(160),
  })
  .strict();

export const partnerCreatePayoutRequestSchema = z
  .object({
    ownerType: partnerOwnerTypeSchema,
    ownerId: z.string().trim().min(1).max(160),
    bankAccountId: z.string().uuid("Rekening bank tujuan tidak valid"),
    amountIdr: z.coerce.number().int().min(10000).max(1_000_000_000),
    requestId: z.string().uuid("Format requestId harus UUID"),
  })
  .strict();

export const partnerCreateAffiliateCampaignSchema = z
  .object({
    ownerType: z.enum(["publisher", "author"]),
    ownerId: z.string().trim().min(1).max(160),
    bookId: z.string().uuid("Buku target tidak valid"),
    name: z.string().trim().min(3, "Nama kampanye minimal 3 karakter").max(160),
    code: z
      .string()
      .trim()
      .min(3, "Kode kampanye minimal 3 karakter")
      .max(48)
      .regex(/^[A-Za-z0-9_-]+$/, "Kode hanya boleh huruf, angka, - atau _"),
    targetCommunityId: z.string().uuid().optional().nullable(),
    commissionBps: z.coerce.number().int().min(100).max(5000),
    maxConversions: z.coerce.number().int().min(1).max(100000),
    startsAt: z.string().datetime().optional().nullable(),
    expiresAt: z.string().datetime().optional().nullable(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.startsAt && data.expiresAt && data.expiresAt <= data.startsAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["expiresAt"],
        message: "Tanggal berakhir harus lebih besar dari tanggal mulai",
      });
    }
  });

export const partnerUpdateAffiliateCampaignSchema = z
  .object({
    ownerType: z.enum(["publisher", "author"]),
    ownerId: z.string().trim().min(1).max(160),
    status: z.enum(["active", "paused", "expired"]).optional(),
    maxConversions: z.coerce.number().int().min(1).max(100000).optional(),
    expiresAt: z.string().datetime().optional().nullable(),
  })
  .strict();

export type PartnerOwnerType = z.infer<typeof partnerOwnerTypeSchema>;
export type PartnerWalletScopeQuery = z.infer<
  typeof partnerWalletScopeQuerySchema
>;
export type PartnerRegisterBankAccountInput = z.infer<
  typeof partnerRegisterBankAccountSchema
>;
export type PartnerCreatePayoutRequestInput = z.infer<
  typeof partnerCreatePayoutRequestSchema
>;
export type PartnerCreateAffiliateCampaignInput = z.infer<
  typeof partnerCreateAffiliateCampaignSchema
>;
export type PartnerUpdateAffiliateCampaignInput = z.infer<
  typeof partnerUpdateAffiliateCampaignSchema
>;
