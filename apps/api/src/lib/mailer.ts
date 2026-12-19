import { env } from "../config/env";
import { formatEmailFrom } from "./email-templates";
import { createGmailSender } from "./gmail";

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  fromName?: string;
  messageId?: string;
};

export type EmailSender = (message: EmailMessage) => Promise<void>;

/**
 * Builds an HTTP email sender backed by Resend's REST API without extra dependencies.
 */
export function createResendSender(
  apiKey: string,
  from: string,
  request = fetch,
): EmailSender {
  return async ({ to, subject, text, html, fromName }: EmailMessage) => {
    const response = await request("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: formatEmailFrom(from, fromName),
        to,
        subject,
        text,
        ...(html ? { html } : {}),
      }),
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      throw new Error(`Resend delivery failed with status ${response.status}`);
    }
  };
}

export function getEmailDeliveryHealth(): {
  driver: "resend" | "gmail" | "local";
  isConfigured: boolean;
  status: "healthy" | "dev_fallback" | "degraded";
  detail: string;
} {
  if (env.RESEND_API_KEY && (env.EMAIL_FROM || env.GMAIL_FROM)) {
    return {
      driver: "resend",
      isConfigured: true,
      status: "healthy",
      detail: "Resend API aktif",
    };
  }
  if (
    env.GMAIL_CLIENT_ID &&
    env.GMAIL_CLIENT_SECRET &&
    env.GMAIL_REFRESH_TOKEN &&
    env.GMAIL_FROM
  ) {
    return {
      driver: "gmail",
      isConfigured: true,
      status: "healthy",
      detail: "Gmail API aktif",
    };
  }
  const hasPartialConfig = Boolean(
    env.RESEND_API_KEY ||
    env.GMAIL_CLIENT_ID ||
    env.GMAIL_CLIENT_SECRET ||
    env.GMAIL_REFRESH_TOKEN,
  );
  if (env.NODE_ENV === "production" || hasPartialConfig) {
    return {
      driver: "local",
      isConfigured: false,
      status: "degraded",
      detail: hasPartialConfig
        ? "Konfigurasi email belum lengkap (mode simulasi lokal)"
        : "Pengiriman email produksi belum aktif",
    };
  }
  return {
    driver: "local",
    isConfigured: false,
    status: "dev_fallback",
    detail: "Mode simulasi lokal",
  };
}

/**
 * Returns the active email sender configured via RESEND_API_KEY or GMAIL_* env vars.
 */
export function createConfiguredEmailSender(): EmailSender | null {
  if (env.RESEND_API_KEY && (env.EMAIL_FROM || env.GMAIL_FROM)) {
    return createResendSender(
      env.RESEND_API_KEY,
      (env.EMAIL_FROM || env.GMAIL_FROM)!,
    );
  }
  if (
    env.GMAIL_CLIENT_ID &&
    env.GMAIL_CLIENT_SECRET &&
    env.GMAIL_REFRESH_TOKEN &&
    env.GMAIL_FROM
  ) {
    return createGmailSender({
      clientId: env.GMAIL_CLIENT_ID,
      clientSecret: env.GMAIL_CLIENT_SECRET,
      refreshToken: env.GMAIL_REFRESH_TOKEN,
      from: env.GMAIL_FROM,
    });
  }
  return null;
}
