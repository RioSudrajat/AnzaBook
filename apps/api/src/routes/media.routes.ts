import express, { Router } from "express";
import { and, eq } from "drizzle-orm";
import { hasStaffAccess } from "@starter/shared/permissions";
import { db } from "../db";
import {
  bookHighlights,
  books,
  communityEvents,
  publisherMembers,
  readingSessions,
} from "../db/schema";
import { HttpError } from "../lib/http-error";
import {
  getStorageService,
  storeValidatedAudio,
  storeValidatedImage,
  storeValidatedOgPng,
} from "../lib/storage";
import { getAuth, requireAuth } from "../middleware/auth";
import { requireTrustedOrigin } from "../middleware/origin";
import { postMediaUploadRateLimit } from "../middleware/spot-rate-limit";
import { isCalendarManager } from "../services/events.service";

const SAFE_IMAGE_FILENAME_REGEX = /^[0-9a-f-]{36}\.(jpg|png|webp)$/i;
const SAFE_AUDIO_FILENAME_REGEX = /^[0-9a-f-]{36}\.(mp3|m4a|wav|ogg|webm)$/i;
const SAFE_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,120}$/;
const SAFE_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const AUDIO_EXT_TO_MIME: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  ogg: "audio/ogg",
  webm: "audio/webm",
};

const rawPngBody = express.raw({
  type: ["image/png", "application/octet-stream"],
  limit: "1mb",
});

export const mediaRouter = Router();

mediaRouter.post(
  "/upload-image",
  requireAuth,
  requireTrustedOrigin,
  postMediaUploadRateLimit,
  express.raw({
    type: ["image/jpeg", "image/png", "image/webp", "application/octet-stream"],
    limit: "5mb",
  }),
  async (req, res) => {
    const rawBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const stored = await storeValidatedImage(rawBuffer);
    res.status(201).json({ data: stored });
  },
);

mediaRouter.post(
  "/upload-audio",
  requireAuth,
  requireTrustedOrigin,
  postMediaUploadRateLimit,
  express.raw({
    type: [
      "audio/mpeg",
      "audio/mp3",
      "audio/mp4",
      "audio/x-m4a",
      "audio/m4a",
      "audio/wav",
      "audio/x-wav",
      "audio/ogg",
      "audio/webm",
      "video/webm",
      "application/octet-stream",
    ],
    limit: "25mb",
  }),
  async (req, res) => {
    const rawBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const stored = await storeValidatedAudio(rawBuffer);
    res.status(201).json({ data: stored });
  },
);

mediaRouter.post(
  "/og/book/:slug",
  requireAuth,
  requireTrustedOrigin,
  postMediaUploadRateLimit,
  rawPngBody,
  async (req, res) => {
    const slug = String(req.params.slug || "").trim();
    if (!SAFE_SLUG_REGEX.test(slug)) {
      throw new HttpError(400, "INVALID_SLUG", "Slug buku tidak valid.");
    }
    const auth = getAuth(req);
    const [book] = await db
      .select({
        id: books.id,
        authorUserId: books.authorUserId,
        publisherId: books.publisherId,
      })
      .from(books)
      .where(eq(books.slug, slug))
      .limit(1);
    if (!book) {
      throw new HttpError(404, "NOT_FOUND", "Buku tidak ditemukan.");
    }
    let allowed =
      hasStaffAccess(auth.user.role) || book.authorUserId === auth.user.id;
    if (!allowed && book.publisherId) {
      const [membership] = await db
        .select({ id: publisherMembers.id })
        .from(publisherMembers)
        .where(
          and(
            eq(publisherMembers.publisherId, book.publisherId),
            eq(publisherMembers.userId, auth.user.id),
          ),
        )
        .limit(1);
      allowed = Boolean(membership);
    }
    if (!allowed) {
      throw new HttpError(
        403,
        "FORBIDDEN",
        "Tidak diizinkan memperbarui kartu pratinjau buku ini.",
      );
    }
    const rawBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const stored = await storeValidatedOgPng(`og/books/${slug}.png`, rawBuffer);
    res.status(201).json({ data: stored });
  },
);

mediaRouter.post(
  "/og/event/:slug",
  requireAuth,
  requireTrustedOrigin,
  postMediaUploadRateLimit,
  rawPngBody,
  async (req, res) => {
    const slug = String(req.params.slug || "").trim();
    if (!SAFE_SLUG_REGEX.test(slug)) {
      throw new HttpError(400, "INVALID_SLUG", "Slug acara tidak valid.");
    }
    const auth = getAuth(req);
    const [event] = await db
      .select({
        id: communityEvents.id,
        calendarId: communityEvents.calendarId,
      })
      .from(communityEvents)
      .where(eq(communityEvents.slug, slug))
      .limit(1);
    if (!event) {
      throw new HttpError(404, "NOT_FOUND", "Acara tidak ditemukan.");
    }
    const allowed =
      hasStaffAccess(auth.user.role) ||
      (await isCalendarManager(
        event.calendarId,
        auth.user.id,
        auth.user.role || "user",
      ));
    if (!allowed) {
      throw new HttpError(
        403,
        "FORBIDDEN",
        "Tidak diizinkan memperbarui kartu pratinjau acara ini.",
      );
    }
    const rawBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const stored = await storeValidatedOgPng(
      `og/events/${slug}.png`,
      rawBuffer,
    );
    res.status(201).json({ data: stored });
  },
);

mediaRouter.post(
  "/og/post/:type/:id",
  requireAuth,
  requireTrustedOrigin,
  postMediaUploadRateLimit,
  rawPngBody,
  async (req, res) => {
    const type = String(req.params.type || "").trim();
    const id = String(req.params.id || "").trim();
    if ((type !== "quote" && type !== "session") || !SAFE_UUID_REGEX.test(id)) {
      throw new HttpError(
        400,
        "INVALID_POST",
        "Identitas postingan tidak valid.",
      );
    }
    const auth = getAuth(req);
    const isStaff = hasStaffAccess(auth.user.role);
    if (type === "quote") {
      const [row] = await db
        .select({ userId: bookHighlights.userId })
        .from(bookHighlights)
        .where(eq(bookHighlights.id, id))
        .limit(1);
      if (!row) {
        throw new HttpError(404, "NOT_FOUND", "Kutipan tidak ditemukan.");
      }
      if (!isStaff && row.userId !== auth.user.id) {
        throw new HttpError(
          403,
          "FORBIDDEN",
          "Hanya pemilik postingan yang dapat memperbarui kartu pratinjau.",
        );
      }
    } else {
      const [row] = await db
        .select({ userId: readingSessions.userId })
        .from(readingSessions)
        .where(eq(readingSessions.id, id))
        .limit(1);
      if (!row) {
        throw new HttpError(404, "NOT_FOUND", "Sesi baca tidak ditemukan.");
      }
      if (!isStaff && row.userId !== auth.user.id) {
        throw new HttpError(
          403,
          "FORBIDDEN",
          "Hanya pemilik postingan yang dapat memperbarui kartu pratinjau.",
        );
      }
    }
    const rawBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const stored = await storeValidatedOgPng(
      `og/posts/${type}/${id}.png`,
      rawBuffer,
    );
    res.status(201).json({ data: stored });
  },
);

mediaRouter.get("/og-resolve", async (req, res) => {
  res.setHeader(
    "Cache-Control",
    "public, max-age=300, stale-while-revalidate=3600",
  );
  const kind = String(req.query.kind || "");
  const storage = getStorageService();

  if (kind === "book") {
    const slug = String(req.query.slug || "").trim();
    if (!SAFE_SLUG_REGEX.test(slug)) {
      res.json({ data: { url: null } });
      return;
    }
    const key = `og/books/${slug}.png`;
    const exists = await storage.headObject(key);
    res.json({ data: { url: exists ? storage.getPublicUrl(key) : null } });
    return;
  }

  if (kind === "event") {
    const slug = String(req.query.slug || "").trim();
    if (!SAFE_SLUG_REGEX.test(slug)) {
      res.json({ data: { url: null } });
      return;
    }
    const key = `og/events/${slug}.png`;
    const exists = await storage.headObject(key);
    res.json({ data: { url: exists ? storage.getPublicUrl(key) : null } });
    return;
  }

  if (kind === "post") {
    const type = String(req.query.type || "").trim();
    const id = String(req.query.id || "").trim();
    const bookSlug = String(req.query.bookSlug || "").trim();
    if ((type === "quote" || type === "session") && SAFE_UUID_REGEX.test(id)) {
      const postKey = `og/posts/${type}/${id}.png`;
      if (await storage.headObject(postKey)) {
        res.json({ data: { url: storage.getPublicUrl(postKey) } });
        return;
      }
    }
    if (bookSlug && SAFE_SLUG_REGEX.test(bookSlug)) {
      const bookKey = `og/books/${bookSlug}.png`;
      if (await storage.headObject(bookKey)) {
        res.json({ data: { url: storage.getPublicUrl(bookKey) } });
        return;
      }
    }
    res.json({ data: { url: null } });
    return;
  }

  res.status(400).json({
    error: { code: "INVALID_KIND", message: "Jenis kartu tidak dikenal." },
  });
});

mediaRouter.get("/og/books/:filename", async (req, res) => {
  const filename = String(req.params.filename || "");
  if (
    !filename.endsWith(".png") ||
    !SAFE_SLUG_REGEX.test(filename.slice(0, -4))
  ) {
    throw new HttpError(404, "NOT_FOUND", "Berkas tidak ditemukan.");
  }
  const buffer = await getStorageService().readObject(`og/books/${filename}`);
  if (!buffer) {
    throw new HttpError(404, "NOT_FOUND", "Berkas tidak ditemukan.");
  }
  res.setHeader("Content-Type", "image/png");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  res.setHeader(
    "Cache-Control",
    "public, max-age=3600, stale-while-revalidate=86400",
  );
  res.send(buffer);
});

mediaRouter.get("/og/events/:filename", async (req, res) => {
  const filename = String(req.params.filename || "");
  if (
    !filename.endsWith(".png") ||
    !SAFE_SLUG_REGEX.test(filename.slice(0, -4))
  ) {
    throw new HttpError(404, "NOT_FOUND", "Berkas tidak ditemukan.");
  }
  const buffer = await getStorageService().readObject(`og/events/${filename}`);
  if (!buffer) {
    throw new HttpError(404, "NOT_FOUND", "Berkas tidak ditemukan.");
  }
  res.setHeader("Content-Type", "image/png");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  res.setHeader(
    "Cache-Control",
    "public, max-age=1800, stale-while-revalidate=86400",
  );
  res.send(buffer);
});

mediaRouter.get("/og/posts/:type/:filename", async (req, res) => {
  const type = String(req.params.type || "");
  const filename = String(req.params.filename || "");
  if (
    (type !== "quote" && type !== "session") ||
    !filename.endsWith(".png") ||
    !SAFE_UUID_REGEX.test(filename.slice(0, -4))
  ) {
    throw new HttpError(404, "NOT_FOUND", "Berkas tidak ditemukan.");
  }
  const buffer = await getStorageService().readObject(
    `og/posts/${type}/${filename}`,
  );
  if (!buffer) {
    throw new HttpError(404, "NOT_FOUND", "Berkas tidak ditemukan.");
  }
  res.setHeader("Content-Type", "image/png");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  res.setHeader(
    "Cache-Control",
    "public, max-age=3600, stale-while-revalidate=86400",
  );
  res.send(buffer);
});

mediaRouter.get("/images/:filename", async (req, res) => {
  const filename = String(req.params.filename || "");
  if (!SAFE_IMAGE_FILENAME_REGEX.test(filename)) {
    throw new HttpError(404, "NOT_FOUND", "Berkas tidak ditemukan.");
  }

  const ext = filename.split(".").pop()?.toLowerCase() ?? "png";
  const mime = EXT_TO_MIME[ext] ?? "application/octet-stream";
  const buffer = await getStorageService().readObject(`images/${filename}`);
  if (!buffer) {
    throw new HttpError(404, "NOT_FOUND", "Berkas tidak ditemukan.");
  }

  res.setHeader("Content-Type", mime);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.send(buffer);
});

mediaRouter.get("/audio/:filename", async (req, res) => {
  const filename = String(req.params.filename || "");
  if (!SAFE_AUDIO_FILENAME_REGEX.test(filename)) {
    throw new HttpError(404, "NOT_FOUND", "Berkas tidak ditemukan.");
  }

  const ext = filename.split(".").pop()?.toLowerCase() ?? "mp3";
  const mime = AUDIO_EXT_TO_MIME[ext] ?? "application/octet-stream";
  const buffer = await getStorageService().readObject(`audio/${filename}`);
  if (!buffer) {
    throw new HttpError(404, "NOT_FOUND", "Berkas tidak ditemukan.");
  }

  res.setHeader("Content-Type", mime);
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");

  const rangeHeader = req.headers.range;
  if (typeof rangeHeader === "string" && rangeHeader.startsWith("bytes=")) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (match) {
      const start = match[1] ? Number.parseInt(match[1], 10) : 0;
      const end = match[2]
        ? Math.min(buffer.length - 1, Number.parseInt(match[2], 10))
        : buffer.length - 1;
      if (
        Number.isFinite(start) &&
        Number.isFinite(end) &&
        start <= end &&
        start < buffer.length
      ) {
        res.status(206);
        res.setHeader(
          "Content-Range",
          `bytes ${start}-${end}/${buffer.length}`,
        );
        res.setHeader("Content-Length", String(end - start + 1));
        res.send(buffer.subarray(start, end + 1));
        return;
      }
    }
  }

  res.setHeader("Content-Length", String(buffer.length));
  res.send(buffer);
});
