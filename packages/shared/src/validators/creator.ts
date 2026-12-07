import { z } from "zod";

function isSafeHttpOrUploadUrl(value: string): boolean {
  if (value.startsWith("/uploads/") || value.startsWith("/api/media/")) {
    return true;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export const NOTE_MAX_LENGTH = 500;
export const NOTE_MAX_IMAGES = 4;

const safeMediaUrlSchema = z
  .string()
  .trim()
  .min(1)
  .refine((v) => isSafeHttpOrUploadUrl(v), {
    message: "URL gambar tidak valid",
  });

export const creatorPostTypeSchema = z.enum(["note", "article"]);
export const creatorPostStatusSchema = z.enum([
  "draft",
  "published",
  "unpublished",
]);
export const creatorPostAccessTierSchema = z.enum(["free", "paid"]);
export const analyticsEntityTypeSchema = z.enum([
  "user",
  "author",
  "publisher",
  "community",
]);

export const createCreatorPostSchema = z
  .object({
    requestId: z.string().uuid("Format requestId tidak valid").optional(),
    postType: creatorPostTypeSchema.default("note"),
    status: creatorPostStatusSchema.default("published"),
    accessTier: creatorPostAccessTierSchema.default("free"),
    title: z
      .string()
      .trim()
      .max(240, "Judul maksimal 240 karakter")
      .optional()
      .nullable(),
    excerpt: z
      .string()
      .trim()
      .max(600, "Cuplikan maksimal 600 karakter")
      .optional()
      .nullable(),
    coverUrl: z
      .string()
      .trim()
      .refine((v) => v === "" || isSafeHttpOrUploadUrl(v), {
        message: "URL gambar sampul tidak valid",
      })
      .optional()
      .nullable(),
    mediaUrls: z
      .array(safeMediaUrlSchema)
      .max(NOTE_MAX_IMAGES, `Maksimal ${NOTE_MAX_IMAGES} gambar per catatan`)
      .optional(),
    bodyText: z
      .string()
      .trim()
      .min(1, "Isi tulisan tidak boleh kosong")
      .max(20000, "Isi tulisan maksimal 20.000 karakter"),
    bodyJson: z.record(z.string(), z.unknown()).optional().nullable(),
    topicTag: z
      .string()
      .trim()
      .max(64, "Topik maksimal 64 karakter")
      .optional()
      .nullable(),
    quoteText: z
      .string()
      .trim()
      .max(600, "Kutipan maksimal 600 karakter")
      .optional()
      .nullable(),
    quotedBookId: z.string().uuid("ID buku tidak valid").optional().nullable(),
    spotId: z.string().uuid("ID sudut baca tidak valid").optional().nullable(),
    hasSpoiler: z.boolean().optional().default(false),
  })
  .strict()
  .refine(
    (data) =>
      data.postType !== "note" ||
      data.bodyText.trim().length <= NOTE_MAX_LENGTH,
    {
      message: `Catatan maksimal ${NOTE_MAX_LENGTH} karakter`,
      path: ["bodyText"],
    },
  )
  .refine(
    (data) =>
      data.postType !== "article" ||
      Boolean(data.title && data.title.trim().length >= 3),
    {
      message: "Judul artikel minimal 3 karakter",
      path: ["title"],
    },
  );

export const updateCreatorPostSchema = z
  .object({
    status: creatorPostStatusSchema.optional(),
    accessTier: creatorPostAccessTierSchema.optional(),
    title: z.string().trim().max(240).optional().nullable(),
    excerpt: z.string().trim().max(600).optional().nullable(),
    coverUrl: z
      .string()
      .trim()
      .refine((v) => v === "" || isSafeHttpOrUploadUrl(v), {
        message: "URL gambar sampul tidak valid",
      })
      .optional()
      .nullable(),
    mediaUrls: z
      .array(safeMediaUrlSchema)
      .max(NOTE_MAX_IMAGES, `Maksimal ${NOTE_MAX_IMAGES} gambar per catatan`)
      .optional(),
    bodyText: z.string().trim().min(1).max(20000).optional(),
    bodyJson: z.record(z.string(), z.unknown()).optional().nullable(),
    topicTag: z.string().trim().max(64).optional().nullable(),
    quoteText: z.string().trim().max(600).optional().nullable(),
    quotedBookId: z.string().uuid().optional().nullable(),
    spotId: z.string().uuid().optional().nullable(),
    hasSpoiler: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Minimal satu kolom harus diperbarui",
  });

export const listMyCreatorPostsQuerySchema = z
  .object({
    status: z.enum(["all", "draft", "published", "unpublished"]).default("all"),
    postType: z.enum(["all", "note", "article"]).default("all"),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();

export const homeFeedQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(40).default(15),
    offset: z.coerce.number().int().min(0).max(200).default(0),
    cursor: z.string().trim().max(160).optional(),
  })
  .strict();

export const studioAnalyticsQuerySchema = z
  .object({
    entityType: analyticsEntityTypeSchema.default("user"),
    entityId: z.string().trim().min(1).max(120).optional(),
    days: z.coerce
      .number()
      .int()
      .refine((d) => d === 7 || d === 30 || d === 90, {
        message: "Rentang hari harus 7, 30, atau 90",
      })
      .default(30),
  })
  .strict();

export const creatorPostIdParamSchema = z
  .object({
    id: z.string().uuid("ID karya tidak valid"),
  })
  .strict();

export const createCreatorPostReplySchema = z
  .object({
    requestId: z.string().uuid("Format requestId tidak valid").optional(),
    bodyText: z
      .string()
      .trim()
      .min(1, "Balasan tidak boleh kosong")
      .max(NOTE_MAX_LENGTH, `Balasan maksimal ${NOTE_MAX_LENGTH} karakter`),
    parentReplyId: z
      .string()
      .uuid("ID balasan induk tidak valid")
      .optional()
      .nullable(),
  })
  .strict();

export const creatorReportReasonSchema = z.enum([
  "spam",
  "harassment",
  "spoiler",
  "inappropriate",
]);

export const discussionTargetTypeSchema = z.enum([
  "note",
  "article",
  "quote",
  "session",
]);

export const discussionParamsSchema = z
  .object({
    targetType: discussionTargetTypeSchema,
    id: z.string().uuid("ID postingan tidak valid"),
  })
  .strict();

export const createCreatorReportSchema = z
  .object({
    targetType: z.enum(["post", "reply", "quote", "session"]),
    targetId: z.string().uuid("ID konten tidak valid"),
    reason: creatorReportReasonSchema,
    details: z.string().trim().max(500).optional().nullable(),
  })
  .strict();

export const targetUserIdParamSchema = z
  .object({
    userId: z.string().trim().min(1).max(120),
  })
  .strict();

export type CreateCreatorPostInput = z.infer<typeof createCreatorPostSchema>;
export type CreateCreatorPostReplyInput = z.infer<
  typeof createCreatorPostReplySchema
>;
export type CreateCreatorReportInput = z.infer<
  typeof createCreatorReportSchema
>;
export type CreatorReportReason = z.infer<typeof creatorReportReasonSchema>;
export type UpdateCreatorPostInput = z.infer<typeof updateCreatorPostSchema>;
export type ListMyCreatorPostsQuery = z.infer<
  typeof listMyCreatorPostsQuerySchema
>;
export type HomeFeedQuery = z.infer<typeof homeFeedQuerySchema>;
export type StudioAnalyticsQuery = z.infer<typeof studioAnalyticsQuerySchema>;
