import { z } from "zod";

// Environment values are loaded by Node (`--env-file-if-exists` in the package
// scripts) from the repository root's .env.local and .env. Values already in the
// process environment win, so a supplied DATABASE_URL is never overridden.

const origin = (message: string) =>
  z.url().refine((value) => {
    const url = new URL(value);
    return (
      ["http:", "https:"].includes(url.protocol) &&
      url.pathname === "/" &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password
    );
  }, message);

const schema = z
  .object({
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
    // Defaults to BETTER_AUTH_URL's port (4000 when it has none).
    PORT: z.coerce.number().int().min(1).max(65535).optional(),
    HOST: z.string().default("0.0.0.0"),
    DATABASE_URL: z.url().refine((value) => {
      const url = new URL(value);
      return (
        ["postgres:", "postgresql:"].includes(url.protocol) &&
        Boolean(url.hostname) &&
        url.pathname.length > 1 &&
        !url.hash
      );
    }, "Set DATABASE_URL to a PostgreSQL connection string or run pnpm run setup."),
    BETTER_AUTH_SECRET: z
      .string()
      .min(32, "Run pnpm run setup to generate a secret."),
    BANK_ENCRYPTION_KEY: z
      .string()
      .trim()
      .min(32, "BANK_ENCRYPTION_KEY must be at least 32 characters.")
      .optional(),
    GOOGLE_CLIENT_ID: z.string().trim().optional(),
    GOOGLE_CLIENT_SECRET: z.string().trim().optional(),
    BETTER_AUTH_URL: origin(
      "Use the API's origin, e.g. http://localhost:4000.",
    ).default("http://localhost:4000"),
    WEB_URL: origin(
      "Use the web app's origin, e.g. http://localhost:3000.",
    ).default("http://localhost:3000"),
    TRUSTED_ORIGINS: z
      .string()
      .optional()
      .transform((value) =>
        (value ?? "")
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
      )
      .pipe(
        z.array(origin("TRUSTED_ORIGINS must be comma-separated origins.")),
      ),
    COOKIE_DOMAIN: z
      .string()
      .regex(/^\.?[a-z0-9.-]+$/i, "Use a parent domain such as .example.com.")
      .optional(),
    // A hop count or subnet list. `true` would trust any X-Forwarded-For a
    // client sends, letting it pick the IP that rate limits are counted by.
    TRUST_PROXY: z
      .string()
      .refine(
        (value) => value !== "true",
        "Use a hop count (e.g. 1) or a subnet list such as loopback; true trusts any client-supplied X-Forwarded-For.",
      )
      .optional(),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .optional(),
    LOG_SQL: z
      .enum(["true", "false", "1", "0"])
      .optional()
      .transform((value) => value === "true" || value === "1"),
    MIDTRANS_SERVER_KEY: z.string().min(1).optional(),
    MIDTRANS_CLIENT_KEY: z.string().min(1).optional(),
    MIDTRANS_ENV: z.enum(["sandbox", "production"]).default("sandbox"),
    MEMBERSHIP_TAX_RATE_BPS: z.preprocess(
      (value) =>
        typeof value === "string" && value.trim() === "" ? undefined : value,
      z.coerce.number().int().min(0).max(10_000).optional(),
    ),
    GMAIL_CLIENT_ID: z.string().min(1).optional(),
    GMAIL_CLIENT_SECRET: z.string().min(1).optional(),
    GMAIL_REFRESH_TOKEN: z.string().min(1).optional(),
    GMAIL_FROM: z.email().optional(),
    RESEND_API_KEY: z.string().trim().min(1).optional(),
    EMAIL_FROM: z.string().trim().min(1).optional(),
    ENABLE_EMAIL_PASSWORD_AUTH: z
      .enum(["true", "false", "1", "0"])
      .optional()
      .transform((value) =>
        value === undefined ? true : value === "true" || value === "1",
      ),
    STORAGE_DRIVER: z.enum(["local", "s3", "r2-binding"]).default("local"),
    STORAGE_LOCAL_DIR: z.string().trim().optional(),
    R2_ACCOUNT_ID: z.string().trim().min(1).optional(),
    R2_ACCESS_KEY_ID: z.string().trim().min(1).optional(),
    R2_SECRET_ACCESS_KEY: z.string().trim().min(1).optional(),
    R2_BUCKET_NAME: z.string().trim().min(1).optional(),
    R2_PUBLIC_DOMAIN: origin(
      "R2_PUBLIC_DOMAIN must be an HTTP(S) origin.",
    ).optional(),
  })
  .superRefine((values, ctx) => {
    if (values.STORAGE_DRIVER === "s3") {
      for (const key of [
        "R2_ACCOUNT_ID",
        "R2_ACCESS_KEY_ID",
        "R2_SECRET_ACCESS_KEY",
        "R2_BUCKET_NAME",
      ] as const) {
        if (!values[key]) {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `${key} is required when STORAGE_DRIVER=s3.`,
          });
        }
      }
    }
    if (
      Boolean(values.GOOGLE_CLIENT_ID) !== Boolean(values.GOOGLE_CLIENT_SECRET)
    ) {
      ctx.addIssue({
        code: "custom",
        path: [
          values.GOOGLE_CLIENT_ID ? "GOOGLE_CLIENT_SECRET" : "GOOGLE_CLIENT_ID",
        ],
        message: "Set both Google OAuth credentials to enable Google sign-in.",
      });
    }
    if (values.RESEND_API_KEY && !values.EMAIL_FROM && !values.GMAIL_FROM) {
      ctx.addIssue({
        code: "custom",
        path: ["EMAIL_FROM"],
        message: "EMAIL_FROM is required when RESEND_API_KEY is set.",
      });
    }
    if (
      values.MIDTRANS_ENV === "production" &&
      values.MIDTRANS_SERVER_KEY &&
      values.MEMBERSHIP_TAX_RATE_BPS === undefined
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["MEMBERSHIP_TAX_RATE_BPS"],
        message:
          "Set the effective membership tax rate before enabling live payments.",
      });
    }
  });

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Field names and messages only: never print the values themselves.
  const problems = parsed.error.issues
    .map((issue) => `  ${issue.path.join(".")}: ${issue.message}`)
    .join("\n");
  console.error(`Invalid API environment:\n${problems}`);
  const isWorkersRuntime =
    typeof navigator !== "undefined" &&
    navigator.userAgent === "Cloudflare-Workers";
  if (!isWorkersRuntime && typeof process.exit === "function") {
    process.exit(1);
  }
  throw new Error(`Invalid API environment:\n${problems}`);
}

const values = parsed.data;

export const env = {
  ...values,
  enableEmailPasswordAuth: values.ENABLE_EMAIL_PASSWORD_AUTH,
  membershipTaxRateBps:
    values.MEMBERSHIP_TAX_RATE_BPS ??
    (values.MIDTRANS_ENV === "sandbox" ? 1100 : null),
  PORT: values.PORT ?? (Number(new URL(values.BETTER_AUTH_URL).port) || 4000),
  isProduction: values.NODE_ENV === "production",
  isTest: values.NODE_ENV === "test",
  // Browser origins allowed to call the API with cookies.
  trustedOrigins: [
    ...new Set([
      new URL(values.WEB_URL).origin,
      ...values.TRUSTED_ORIGINS.map((value) => new URL(value).origin),
    ]),
  ],
  logLevel:
    values.LOG_LEVEL ??
    (values.NODE_ENV === "production"
      ? "info"
      : values.NODE_ENV === "test"
        ? "silent"
        : "debug"),
};

// Express "trust proxy": off, a hop count, or a list of subnets.
export function trustProxySetting(value = env.TRUST_PROXY) {
  if (value === undefined || value === "" || value === "false") return false;
  if (/^\d+$/.test(value)) return Number(value);
  return value;
}
