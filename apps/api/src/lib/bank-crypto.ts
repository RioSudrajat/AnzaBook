import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import { env } from "../config/env";
import { HttpError } from "./http-error";

const ENCRYPTION_PREFIX = "v1:";
const IV_BYTES = 12;

function resolveEncryptionKey(): Buffer {
  if (env.BANK_ENCRYPTION_KEY) {
    return createHash("sha256")
      .update(env.BANK_ENCRYPTION_KEY, "utf8")
      .digest();
  }
  // Derive a domain-separated 256-bit key from BETTER_AUTH_SECRET when a dedicated key is not supplied.
  return Buffer.from(
    hkdfSync(
      "sha256",
      env.BETTER_AUTH_SECRET,
      "anzabook-bank-account-salt-v1",
      "anzabook-payout-bank-aes-256-gcm",
      32,
    ),
  );
}

export function normalizeBankAccountNumber(raw: string): string {
  return raw.replace(/[^0-9]/g, "");
}

export function extractAccountLast4(raw: string): string {
  const digits = normalizeBankAccountNumber(raw);
  if (digits.length < 4) {
    throw new HttpError(
      400,
      "INVALID_BANK_ACCOUNT",
      "Nomor rekening harus terdiri dari minimal 4 digit angka.",
    );
  }
  return digits.slice(-4);
}

export function encryptBankAccountNumber(raw: string): string {
  const digits = normalizeBankAccountNumber(raw);
  if (digits.length < 6 || digits.length > 32) {
    throw new HttpError(
      400,
      "INVALID_BANK_ACCOUNT",
      "Nomor rekening harus terdiri dari 6 hingga 32 digit angka.",
    );
  }

  const key = resolveEncryptionKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(digits, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${ENCRYPTION_PREFIX}${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptBankAccountNumber(ciphertext: string): string {
  if (!ciphertext.startsWith(ENCRYPTION_PREFIX)) {
    throw new HttpError(
      500,
      "BANK_ACCOUNT_DECRYPTION_FAILED",
      "Format enkripsi nomor rekening tidak valid atau belum terenkripsi.",
    );
  }

  const parts = ciphertext.slice(ENCRYPTION_PREFIX.length).split(":");
  if (parts.length !== 3) {
    throw new HttpError(
      500,
      "BANK_ACCOUNT_DECRYPTION_FAILED",
      "Data enkripsi nomor rekening rusak.",
    );
  }

  const [ivHex, tagHex, dataHex] = parts;
  if (!ivHex || !tagHex || !dataHex) {
    throw new HttpError(
      500,
      "BANK_ACCOUNT_DECRYPTION_FAILED",
      "Data enkripsi nomor rekening tidak lengkap.",
    );
  }

  try {
    const key = resolveEncryptionKey();
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivHex, "hex"),
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, "hex")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    throw new HttpError(
      500,
      "BANK_ACCOUNT_DECRYPTION_FAILED",
      "Gagal mendekripsi nomor rekening tujuan.",
    );
  }
}

export function isEncryptedBankAccountNumber(value: string): boolean {
  return value.startsWith(ENCRYPTION_PREFIX) && value.split(":").length === 4;
}
