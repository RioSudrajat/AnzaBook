import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin, emailOTP } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import {
  ac,
  ADMIN_ROLES,
  DEFAULT_ROLE,
  hasStaffAccess,
  roles,
} from "@starter/shared/permissions";
import { siteConfig } from "@starter/shared/site";
import { env } from "../config/env";
import { db } from "../db";
import * as schema from "../db/schema";
import { createUserWindowLimiter } from "../middleware/user-rate-limit";
import { renderActionLinkEmail, renderOtpEmail } from "./email-templates";
import { HttpError } from "./http-error";
import { logger } from "./logger";
import { createConfiguredEmailSender } from "./mailer";
import { getWorkerContext } from "./worker-context";

const isWorkersRuntime =
  typeof navigator !== "undefined" &&
  navigator.userAgent === "Cloudflare-Workers";

const authLog = logger.child({ module: "better-auth" });
const emailSender = createConfiguredEmailSender();
const resetDeliveryContext = new AsyncLocalStorage<{
  strictDelivery: boolean;
}>();

export function isEmailDeliveryConfigured(): boolean {
  return Boolean(emailSender);
}
const otpPerEmailLimiter = createUserWindowLimiter({
  limit: 3,
  windowMs: 60_000,
  code: "OTP_RATE_LIMIT",
  message:
    "Terlalu banyak permintaan kode OTP untuk email ini. Tunggu 1 menit lalu coba lagi.",
});

function sanitizeUserAvatarUrl(raw: unknown): string | null | undefined {
  if (raw === null || raw === undefined || raw === "")
    return raw as null | undefined;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith("/uploads/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return trimmed.slice(0, 2048);
    }
  } catch {
    // Reject unsafe or malformed image URLs.
  }
  return null;
}

// Set by app.ts from Express's req.ip on every request (see TRUST_PROXY).
export const CLIENT_IP_HEADER = "x-starter-client-ip";

// Test-only in-memory capture for delivered plaintext OTPs when storeOTP: "hashed" is active.
const testOtpInbox = new Map<string, string>();

export function getLastTestOtp(email: string): string | undefined {
  if (!env.isTest) return undefined;
  return testOtpInbox.get(email.trim().toLowerCase());
}

export const auth = betterAuth({
  appName: siteConfig.name,
  // The API's public origin. Better Auth serves /api/auth/* from here and sets
  // the session cookie for this host (or COOKIE_DOMAIN in production).
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  // The web app lives on another origin. Better Auth rejects cookie-carrying
  // mutations from any origin not listed here.
  trustedOrigins: env.trustedOrigins,
  database: drizzleAdapter(db, { provider: "pg", schema }),
  user: {
    additionalFields: {
      username: {
        type: "string",
        required: false,
        input: false,
      },
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (userData) => {
          const emailLocalPart = (userData.email || "")
            .split("@")[0]
            ?.replace(/[._-]+/g, " ")
            .trim();
          const rawName = (userData.name || "").trim();
          const derivedName =
            !rawName || rawName === userData.email
              ? (emailLocalPart || "Pembaca AnzaBook")
                  .split(/\s+/)
                  .map((part) =>
                    part ? part[0]!.toUpperCase() + part.slice(1) : "",
                  )
                  .join(" ")
                  .slice(0, 80)
              : rawName;

          let base = derivedName
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9_]/g, "")
            .slice(0, 24);
          if (!base || base.length < 3) base = "nakama";

          let candidate = base;
          for (let attempt = 0; attempt < 8; attempt++) {
            const [existing] = await db
              .select({ id: schema.user.id })
              .from(schema.user)
              .where(eq(schema.user.username, candidate))
              .limit(1);
            if (!existing) break;
            candidate = `${base.slice(0, 20)}_${randomBytes(3).toString("hex")}`;
          }
          return {
            data: {
              ...userData,
              name: derivedName,
              username: candidate,
              image: sanitizeUserAvatarUrl(userData.image),
            },
          };
        },
      },
    },
    account: {
      create: {
        before: async (accountData) => {
          if (accountData.providerId !== "credential" && accountData.userId) {
            const [owner] = await db
              .select({ role: schema.user.role })
              .from(schema.user)
              .where(eq(schema.user.id, accountData.userId))
              .limit(1);
            if (owner && hasStaffAccess(owner.role)) {
              const existingAccounts = await db
                .select({ id: schema.account.id })
                .from(schema.account)
                .where(eq(schema.account.userId, accountData.userId))
                .limit(1);
              if (existingAccounts.length > 0) {
                throw new Error(
                  "Penautan akun lintas penyedia dibatasi untuk akun staf internal.",
                );
              }
            }
          }
          return { data: accountData };
        },
      },
    },
  },
  account: {
    accountLinking: {
      enabled: true,
      trustedProviders: ["google"],
      allowDifferentEmails: false,
    },
  },
  ...(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? {
        socialProviders: {
          google: {
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
            disableIdTokenSignIn: true,
          },
        },
      }
    : {}),
  emailAndPassword: {
    enabled: env.enableEmailPasswordAuth,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    requireEmailVerification: false,
    ...(emailSender || !env.isProduction
      ? {
          sendResetPassword: async ({ user: targetUser, url }) => {
            if (!emailSender) {
              if (!env.isTest) {
                authLog.info(
                  { userId: targetUser.id, url },
                  "Tautan reset kata sandi (mode dev tanpa email provider)",
                );
              }
              return;
            }
            // Await within createGmailSender/createResendSender's 5s timeout so
            // serverless runtimes do not freeze before delivery finishes.
            try {
              const emailContent = renderActionLinkEmail({
                subject: "Atur ulang kata sandi AnzaBook",
                eyebrow: "Keamanan Akun",
                heading: "Atur ulang kata sandi Anda",
                intro:
                  "Kami menerima permintaan untuk mengatur ulang kata sandi akun AnzaBook Anda. Klik tombol di bawah untuk membuat kata sandi baru.",
                ctaLabel: "Buat Kata Sandi Baru",
                url,
                expiryNote: "Tautan ini berlaku selama 1 jam.",
                webUrl: env.WEB_URL,
                recipientName: targetUser.name,
              });
              await emailSender({
                to: targetUser.email,
                ...emailContent,
              });
            } catch (err) {
              authLog.warn(
                { err, userId: targetUser.id },
                "Gagal mengirim email reset kata sandi",
              );
              if (resetDeliveryContext.getStore()?.strictDelivery) {
                throw new HttpError(
                  503,
                  "EMAIL_DELIVERY_FAILED",
                  "Gagal mengirim email reset kata sandi melalui layanan email. Coba lagi beberapa saat lagi.",
                );
              }
            }
          },
        }
      : {}),
  },
  ...(emailSender
    ? {
        emailVerification: {
          sendVerificationEmail: async ({ user, url }) => {
            const emailContent = renderActionLinkEmail({
              subject: "Verifikasi email AnzaBook",
              eyebrow: "Verifikasi Email",
              heading: "Konfirmasi alamat email Anda",
              intro:
                "Selesaikan pendaftaran akun AnzaBook Anda dengan memverifikasi alamat email ini.",
              ctaLabel: "Verifikasi Email",
              url,
              webUrl: env.WEB_URL,
              recipientName: user.name,
            });
            await emailSender({
              to: user.email,
              ...emailContent,
            }).catch(() => authLog.warn("Gagal mengirim email verifikasi"));
          },
        },
      }
    : {}),
  rateLimit: {
    // Better Auth only turns its limiter on by itself when NODE_ENV is
    // production, so a server started without it would accept unlimited
    // sign-in attempts. Keep it on everywhere except the API tests.
    enabled: !env.isTest,
    storage: env.isTest ? "memory" : "database",
    modelName: "rateLimit",
    // The web server reads every visitor's session during SSR, all from its
    // own IP. Don't let that shared address exhaust a per-IP bucket; sign-in,
    // sign-up, and password routes keep their strict per-client limits.
    customRules: { "/get-session": false },
  },
  advanced: {
    cookiePrefix: siteConfig.id,
    // Rate limits and session IPs use the address Express resolved, never a
    // client-supplied X-Forwarded-For.
    ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    // Production: share the cookie between app.example.com and
    // api.example.com so the web server can read the session during SSR.
    ...(env.COOKIE_DOMAIN
      ? {
          crossSubDomainCookies: { enabled: true, domain: env.COOKIE_DOMAIN },
        }
      : {}),
    ...(isWorkersRuntime
      ? {
          backgroundTasks: {
            handler: (promise: Promise<unknown>) => {
              const safePromise = promise.catch((err) => {
                authLog.warn({ err }, "Background auth task failed");
              });
              // Keep the isolate alive until OTP/email fetches finish after HTTP 200.
              getWorkerContext()?.waitUntil?.(safePromise);
            },
          },
        }
      : {}),
  },
  logger: {
    level: env.isProduction ? "warn" : "info",
    log: (level, message, ...args) => {
      const [first] = args;
      const fields = first instanceof Error ? { err: first } : { args };
      if (level === "error") authLog.error(fields, message);
      else if (level === "warn") authLog.warn(fields, message);
      else if (level === "debug") authLog.debug(fields, message);
      else authLog.info(fields, message);
    },
  },
  plugins: [
    // Roles come from the access control in @starter/shared/permissions. New
    // accounts get DEFAULT_ROLE; `role` is not accepted from signup input, so
    // nobody can grant themselves one. Use pnpm role:set to promote an account.
    admin({
      ac,
      roles,
      defaultRole: DEFAULT_ROLE,
      adminRoles: ADMIN_ROLES,
    }),
    emailOTP({
      otpLength: 6,
      expiresIn: 300,
      storeOTP: "hashed",
      rateLimit: { window: 60, max: 3 },
      changeEmail: { enabled: true, verifyCurrentEmail: true },
      sendVerificationOTP: async ({ email, otp, type }) => {
        if (env.isTest) {
          testOtpInbox.set(email.trim().toLowerCase(), otp);
        } else {
          otpPerEmailLimiter(email.trim().toLowerCase());
        }
        if (!emailSender) {
          if (env.isProduction) {
            authLog.error(
              { email, type },
              "Provider email belum dikonfigurasi di produksi untuk pengiriman OTP",
            );
            throw new Error(
              "Layanan pengiriman email OTP belum tersedia. Hubungi administrator.",
            );
          }
          if (!env.isTest) {
            authLog.info(
              { email, otp, type },
              "Kode OTP AnzaBook (mode dev tanpa email provider)",
            );
          }
          return;
        }
        const emailContent = renderOtpEmail({
          otp,
          purpose: type,
          webUrl: env.WEB_URL,
        });
        await emailSender({
          to: email,
          ...emailContent,
        }).catch((err) => {
          authLog.warn({ err, email, type }, "Gagal mengirim email kode OTP");
        });
      },
    }),
  ],
});

export type AuthSession = NonNullable<
  Awaited<ReturnType<typeof auth.api.getSession>>
>;

export async function dispatchAdminPasswordResetEmail(
  email: string,
): Promise<{ deliveryMode: "email" | "dev_log" }> {
  if (!emailSender && env.isProduction) {
    throw new HttpError(
      503,
      "EMAIL_PROVIDER_UNAVAILABLE",
      "Layanan pengiriman email belum dikonfigurasi di server. Hubungi administrator sistem.",
    );
  }
  await resetDeliveryContext.run({ strictDelivery: true }, async () => {
    await auth.api.requestPasswordReset({
      body: {
        email,
        redirectTo: `${env.WEB_URL}/reset-password`,
      },
    });
  });
  return { deliveryMode: emailSender ? "email" : "dev_log" };
}
