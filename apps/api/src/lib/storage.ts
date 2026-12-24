import { createHash, createHmac, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { env } from "../config/env";
import { HttpError } from "./http-error";
import { getWorkerContext, type R2BucketLike } from "./worker-context";

export type ValidatedImageType = {
  mime: "image/jpeg" | "image/png" | "image/webp";
  ext: "jpg" | "png" | "webp";
};

export type ValidatedAudioType = {
  mime: "audio/mpeg" | "audio/mp4" | "audio/wav" | "audio/ogg" | "audio/webm";
  ext: "mp3" | "m4a" | "wav" | "ogg" | "webm";
};

export interface StorageProvider {
  putObject(key: string, buffer: Buffer, contentType: string): Promise<string>;
  readObject(key: string): Promise<Buffer | null>;
  headObject(key: string): Promise<boolean>;
  deleteObject(key: string): Promise<void>;
  getPublicUrl(key: string): string;
}

/**
 * Validates real image binary magic bytes (JPEG, PNG, WebP) so spoofed MIME headers are rejected.
 */
export function detectValidatedImageType(
  buffer: Buffer,
): ValidatedImageType | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mime: "image/webp", ext: "webp" };
  }

  return null;
}

function resolveSafeKeyPath(rootDir: string, key: string): string {
  const normalized = path.posix.normalize(key).replace(/^\/+/, "");
  if (!normalized || normalized.startsWith("..") || normalized.includes("\0")) {
    throw new HttpError(400, "INVALID_MEDIA_KEY", "Kunci media tidak valid.");
  }
  const resolved = path.resolve(rootDir, normalized);
  const rootResolved = path.resolve(rootDir);
  if (
    resolved !== rootResolved &&
    !resolved.startsWith(`${rootResolved}${path.sep}`)
  ) {
    throw new HttpError(400, "INVALID_MEDIA_KEY", "Kunci media tidak valid.");
  }
  return resolved;
}

export class LocalStorageProvider implements StorageProvider {
  private readonly rootDir: string;

  constructor(rootDir?: string) {
    this.rootDir =
      rootDir ??
      env.STORAGE_LOCAL_DIR ??
      (env.isTest
        ? path.join(os.tmpdir(), "anzabook-test-uploads")
        : path.resolve(process.cwd(), ".data/uploads"));
  }

  async putObject(key: string, buffer: Buffer): Promise<string> {
    const filePath = resolveSafeKeyPath(this.rootDir, key);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, buffer);
    return key;
  }

  async readObject(key: string): Promise<Buffer | null> {
    try {
      const filePath = resolveSafeKeyPath(this.rootDir, key);
      return await fs.readFile(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw error;
    }
  }

  async headObject(key: string): Promise<boolean> {
    try {
      const filePath = resolveSafeKeyPath(this.rootDir, key);
      await fs.access(filePath);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return false;
      }
      throw error;
    }
  }

  async deleteObject(key: string): Promise<void> {
    try {
      const filePath = resolveSafeKeyPath(this.rootDir, key);
      await fs.unlink(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
  }

  getPublicUrl(key: string): string {
    const base = env.BETTER_AUTH_URL.replace(/\/+$/, "");
    const cleanKey = key.replace(/^\/+/, "");
    return `${base}/api/media/${cleanKey}`;
  }
}

function sha256Hex(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

function normalizeObjectKey(key: string): string {
  const normalized = path.posix.normalize(key).replace(/^\/+/, "");
  if (
    !normalized ||
    normalized === "." ||
    normalized.startsWith("..") ||
    normalized.includes("\0")
  ) {
    throw new HttpError(400, "INVALID_MEDIA_KEY", "Kunci media tidak valid.");
  }
  return normalized;
}

export class R2StorageProvider implements StorageProvider {
  private readonly host: string;
  private readonly bucket: string;
  private readonly accessKeyId: string;
  private readonly secretAccessKey: string;
  private readonly publicDomain?: string;

  constructor(options: {
    accountId: string;
    bucket: string;
    accessKeyId: string;
    secretAccessKey: string;
    publicDomain?: string;
  }) {
    this.host = `${options.accountId}.r2.cloudflarestorage.com`;
    this.bucket = options.bucket;
    this.accessKeyId = options.accessKeyId;
    this.secretAccessKey = options.secretAccessKey;
    this.publicDomain = options.publicDomain?.replace(/\/+$/, "");
  }

  private signAndFetch(
    method: "GET" | "HEAD" | "PUT" | "DELETE",
    key: string,
    body?: Buffer,
    contentType?: string,
  ): Promise<Response> {
    const cleanKey = normalizeObjectKey(key);
    const encodedPath = `/${encodeURIComponent(this.bucket)}/${cleanKey
      .split("/")
      .map((seg) => encodeURIComponent(seg))
      .join("/")}`;
    const payload = body ?? Buffer.alloc(0);
    const payloadHash = sha256Hex(payload);
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);

    const headersToSign: Record<string, string> = {
      host: this.host,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
    };
    if (contentType) {
      headersToSign["content-type"] = contentType;
    }

    const sortedKeys = Object.keys(headersToSign).sort();
    const canonicalHeaders = sortedKeys
      .map((k) => `${k}:${headersToSign[k].trim()}\n`)
      .join("");
    const signedHeaders = sortedKeys.join(";");
    const canonicalRequest = [
      method,
      encodedPath,
      "",
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join("\n");

    const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join("\n");

    const kDate = hmacSha256(`AWS4${this.secretAccessKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, "auto");
    const kService = hmacSha256(kRegion, "s3");
    const kSigning = hmacSha256(kService, "aws4_request");
    const signature = hmacSha256(kSigning, stringToSign).toString("hex");

    const authHeader = `AWS4-HMAC-SHA256 Credential=${this.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    return fetch(`https://${this.host}${encodedPath}`, {
      method,
      headers: {
        ...headersToSign,
        Authorization: authHeader,
      },
      body: method === "PUT" ? new Uint8Array(payload) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  }

  async putObject(
    key: string,
    buffer: Buffer,
    contentType: string,
  ): Promise<string> {
    const cleanKey = normalizeObjectKey(key);
    const res = await this.signAndFetch("PUT", cleanKey, buffer, contentType);
    if (!res.ok) {
      throw new HttpError(
        502,
        "STORAGE_UPLOAD_FAILED",
        "Gagal menyimpan media ke penyimpanan objek.",
      );
    }
    return cleanKey;
  }

  async readObject(key: string): Promise<Buffer | null> {
    const cleanKey = normalizeObjectKey(key);
    const res = await this.signAndFetch("GET", cleanKey);
    if (res.status === 404) {
      return null;
    }
    if (!res.ok) {
      throw new HttpError(
        502,
        "STORAGE_READ_FAILED",
        "Gagal membaca media dari penyimpanan objek.",
      );
    }
    return Buffer.from(await res.arrayBuffer());
  }

  async headObject(key: string): Promise<boolean> {
    const cleanKey = normalizeObjectKey(key);
    const res = await this.signAndFetch("HEAD", cleanKey);
    if (res.status === 404) {
      return false;
    }
    if (!res.ok) {
      throw new HttpError(
        502,
        "STORAGE_READ_FAILED",
        "Gagal memeriksa media di penyimpanan objek.",
      );
    }
    return true;
  }

  async deleteObject(key: string): Promise<void> {
    const cleanKey = normalizeObjectKey(key);
    const res = await this.signAndFetch("DELETE", cleanKey);
    if (res.status !== 404 && !res.ok) {
      throw new HttpError(
        502,
        "STORAGE_DELETE_FAILED",
        "Gagal menghapus media dari penyimpanan objek.",
      );
    }
  }

  getPublicUrl(key: string): string {
    const cleanKey = normalizeObjectKey(key);
    if (this.publicDomain) {
      return `${this.publicDomain}/${cleanKey}`;
    }
    const base = env.BETTER_AUTH_URL.replace(/\/+$/, "");
    return `${base}/api/media/${cleanKey}`;
  }
}

export class WorkersR2StorageProvider implements StorageProvider {
  private readonly bucket: R2BucketLike;
  private readonly publicDomain?: string;

  constructor(options: { bucket: R2BucketLike; publicDomain?: string }) {
    this.bucket = options.bucket;
    this.publicDomain = options.publicDomain?.replace(/\/+$/, "");
  }

  async putObject(
    key: string,
    buffer: Buffer,
    contentType: string,
  ): Promise<string> {
    const cleanKey = normalizeObjectKey(key);
    await this.bucket.put(cleanKey, new Uint8Array(buffer), {
      httpMetadata: {
        contentType,
        cacheControl: cleanKey.startsWith("images/")
          ? "public, max-age=31536000, immutable"
          : "public, max-age=3600, stale-while-revalidate=86400",
      },
    });
    return cleanKey;
  }

  async readObject(key: string): Promise<Buffer | null> {
    const cleanKey = normalizeObjectKey(key);
    const obj = await this.bucket.get(cleanKey);
    if (!obj) return null;
    return Buffer.from(await obj.arrayBuffer());
  }

  async headObject(key: string): Promise<boolean> {
    const cleanKey = normalizeObjectKey(key);
    const obj = await this.bucket.head(cleanKey);
    return obj !== null;
  }

  async deleteObject(key: string): Promise<void> {
    const cleanKey = normalizeObjectKey(key);
    await this.bucket.delete(cleanKey);
  }

  getPublicUrl(key: string): string {
    const cleanKey = normalizeObjectKey(key);
    if (this.publicDomain) {
      return `${this.publicDomain}/${cleanKey}`;
    }
    const base = env.BETTER_AUTH_URL.replace(/\/+$/, "");
    return `${base}/api/media/${cleanKey}`;
  }
}

export function getStorageDriverHealth(): {
  driver: "s3" | "local" | "r2-binding";
  isConfigured: boolean;
  status: "healthy" | "dev_fallback" | "degraded";
  detail: string;
} {
  if (getWorkerContext()?.mediaBucket) {
    return {
      driver: "r2-binding",
      isConfigured: true,
      status: "healthy",
      detail: "Cloudflare R2 binding aktif",
    };
  }
  const hasAllR2Credentials = Boolean(
    env.R2_ACCOUNT_ID &&
    env.R2_ACCESS_KEY_ID &&
    env.R2_SECRET_ACCESS_KEY &&
    env.R2_BUCKET_NAME,
  );
  if (env.STORAGE_DRIVER === "s3" && hasAllR2Credentials) {
    return {
      driver: "s3",
      isConfigured: true,
      status: "healthy",
      detail: "Cloudflare R2 aktif",
    };
  }
  if (
    env.STORAGE_DRIVER === "s3" ||
    env.STORAGE_DRIVER === "r2-binding" ||
    env.NODE_ENV === "production"
  ) {
    return {
      driver: "local",
      isConfigured: false,
      status: "degraded",
      detail:
        env.STORAGE_DRIVER === "s3"
          ? "Kredensial Cloudflare R2 belum lengkap (fallback lokal)"
          : env.STORAGE_DRIVER === "r2-binding"
            ? "Binding Cloudflare R2 belum terpasang (fallback lokal)"
            : "Penyimpanan lokal aktif di produksi",
    };
  }
  return {
    driver: "local",
    isConfigured: false,
    status: "dev_fallback",
    detail: "Penyimpanan lokal",
  };
}

let cachedStorage: StorageProvider | null = null;

export function getStorageService(): StorageProvider {
  const workersBucket = getWorkerContext()?.mediaBucket;
  if (workersBucket) {
    return new WorkersR2StorageProvider({
      bucket: workersBucket,
      publicDomain: env.R2_PUBLIC_DOMAIN,
    });
  }
  if (!cachedStorage) {
    if (
      env.STORAGE_DRIVER === "s3" &&
      env.R2_ACCOUNT_ID &&
      env.R2_ACCESS_KEY_ID &&
      env.R2_SECRET_ACCESS_KEY &&
      env.R2_BUCKET_NAME
    ) {
      cachedStorage = new R2StorageProvider({
        accountId: env.R2_ACCOUNT_ID,
        bucket: env.R2_BUCKET_NAME,
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
        publicDomain: env.R2_PUBLIC_DOMAIN,
      });
    } else {
      cachedStorage = new LocalStorageProvider();
    }
  }
  return cachedStorage;
}

export async function storeValidatedOgPng(
  key: string,
  buffer: Buffer,
): Promise<{
  key: string;
  url: string;
  bytes: number;
}> {
  const cleanKey = normalizeObjectKey(key);
  if (!cleanKey.startsWith("og/") || !cleanKey.endsWith(".png")) {
    throw new HttpError(
      400,
      "INVALID_MEDIA_KEY",
      "Kunci kartu pratinjau tidak valid.",
    );
  }
  if (buffer.length === 0) {
    throw new HttpError(400, "EMPTY_FILE", "Berkas gambar tidak boleh kosong.");
  }
  if (buffer.length > 1024 * 1024) {
    throw new HttpError(
      413,
      "FILE_TOO_LARGE",
      "Ukuran kartu pratinjau maksimal 1 MB.",
    );
  }
  const detected = detectValidatedImageType(buffer);
  if (!detected || detected.ext !== "png") {
    throw new HttpError(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      "Format kartu pratinjau harus PNG yang valid.",
    );
  }
  const storage = getStorageService();
  await storage.putObject(cleanKey, buffer, "image/png");
  return {
    key: cleanKey,
    url: storage.getPublicUrl(cleanKey),
    bytes: buffer.length,
  };
}

/**
 * Validates real audio binary magic bytes (MP3, M4A/MP4, WAV, OGG, WebM) so spoofed MIME headers are rejected.
 */
export function detectValidatedAudioType(
  buffer: Buffer,
): ValidatedAudioType | null {
  if (buffer.length < 12) return null;

  // MP3 with ID3 tag or MPEG frame sync (0xFF 0xE0..0xFF)
  if (buffer.subarray(0, 3).toString("ascii") === "ID3") {
    return { mime: "audio/mpeg", ext: "mp3" };
  }
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) {
    return { mime: "audio/mpeg", ext: "mp3" };
  }

  // M4A / MP4 audio: bytes 4..8 === "ftyp"
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") {
    return { mime: "audio/mp4", ext: "m4a" };
  }

  // WAV: "RIFF" .... "WAVE"
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WAVE"
  ) {
    return { mime: "audio/wav", ext: "wav" };
  }

  // OGG: "OggS"
  if (buffer.subarray(0, 4).toString("ascii") === "OggS") {
    return { mime: "audio/ogg", ext: "ogg" };
  }

  // WebM (MediaRecorder output): EBML header 1A 45 DF A3 with "webm" DocType
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3 &&
    buffer.subarray(0, 64).toString("latin1").toLowerCase().includes("webm")
  ) {
    return { mime: "audio/webm", ext: "webm" };
  }

  return null;
}

export async function storeValidatedAudio(buffer: Buffer): Promise<{
  key: string;
  url: string;
  contentType: string;
  bytes: number;
}> {
  if (buffer.length === 0) {
    throw new HttpError(400, "EMPTY_FILE", "Berkas audio tidak boleh kosong.");
  }
  if (buffer.length > 25 * 1024 * 1024) {
    throw new HttpError(413, "FILE_TOO_LARGE", "Ukuran audio maksimal 25 MB.");
  }
  const detected = detectValidatedAudioType(buffer);
  if (!detected) {
    throw new HttpError(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      "Format audio harus MP3, M4A, WAV, OGG, atau WEBM yang valid.",
    );
  }

  const key = `audio/${randomUUID()}.${detected.ext}`;
  const storage = getStorageService();
  await storage.putObject(key, buffer, detected.mime);

  return {
    key,
    url: storage.getPublicUrl(key),
    contentType: detected.mime,
    bytes: buffer.length,
  };
}

export async function storeValidatedImage(buffer: Buffer): Promise<{
  key: string;
  url: string;
  contentType: string;
  bytes: number;
}> {
  if (buffer.length === 0) {
    throw new HttpError(400, "EMPTY_FILE", "Berkas gambar tidak boleh kosong.");
  }
  if (buffer.length > 5 * 1024 * 1024) {
    throw new HttpError(413, "FILE_TOO_LARGE", "Ukuran gambar maksimal 5 MB.");
  }
  const detected = detectValidatedImageType(buffer);
  if (!detected) {
    throw new HttpError(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      "Format gambar harus JPG, PNG, atau WebP yang valid.",
    );
  }

  const key = `images/${randomUUID()}.${detected.ext}`;
  const storage = getStorageService();
  await storage.putObject(key, buffer, detected.mime);

  return {
    key,
    url: storage.getPublicUrl(key),
    contentType: detected.mime,
    bytes: buffer.length,
  };
}
