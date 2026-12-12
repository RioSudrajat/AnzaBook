import { z } from "zod";
import { bookSlugSchema } from "./books";

export const membershipPlanId = z.enum(["quarterly", "semiannual", "yearly"]);
export const membershipOrderStatus = z.enum([
  "pending",
  "paid",
  "failed",
  "canceled",
  "expired",
  "refunded",
]);
export const membershipOrderId = z.uuid();

export function parseMidtransCheckoutUrl(value: string): URL | null {
  const url = URL.parse(value);
  if (!url || url.username || url.password) return null;
  if (
    url.origin !== "https://app.sandbox.midtrans.com" &&
    url.origin !== "https://app.midtrans.com"
  ) {
    return null;
  }
  return /^\/snap\/(?:v[34]\/redirection|v2\/vtweb)\/[^/]+$/.test(url.pathname)
    ? url
    : null;
}

const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_]{2,23}$/, {
    message: "Gunakan 3–24 huruf, angka, atau garis bawah.",
  });

export const membershipUsernameSchema = z.strictObject({ username });
export const membershipRemindersSchema = z.strictObject({
  enabled: z.boolean(),
});
export const membershipCancelSchema = z.strictObject({
  confirm: z.literal(true),
  expiresAt: z.iso.datetime(),
});

export const membershipCheckoutSchema = z.strictObject({
  planId: membershipPlanId,
  requestId: z.uuid(),
  recipientUsername: username.optional(),
  bookSlug: bookSlugSchema.shape.slug.optional(),
  affiliateCode: z
    .string()
    .trim()
    .min(3)
    .max(48)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional()
    .nullable(),
  affiliateCalendarId: z.string().uuid().optional().nullable(),
  affiliateCalendarSlug: z.string().optional().nullable(),
});

export type MembershipPlanId = z.infer<typeof membershipPlanId>;
export type MembershipOrderStatus = z.infer<typeof membershipOrderStatus>;
export type MembershipCheckoutInput = z.infer<typeof membershipCheckoutSchema>;
export type MembershipCancelInput = z.infer<typeof membershipCancelSchema>;

export type MembershipTaxDto = {
  subtotalIdr: number;
  taxIdr: number;
  rateBps: number;
};

export type MembershipPlanDto = {
  id: MembershipPlanId;
  months: 3 | 6 | 12;
  /** Total payable when tax is configured. */
  priceIdr: number;
  tax: MembershipTaxDto | null;
};

export type MembershipSummaryDto = {
  username: string | null;
  expiresAt: string | null;
  status: "inactive" | "active" | "expired" | "canceled";
  checkoutAvailable: boolean;
  reminderEmailsEnabled: boolean;
};

export type MembershipRecipientDto = {
  username: string;
  displayName: string;
};

export type MembershipOrderDto = {
  id: string;
  planId: MembershipPlanId;
  months: number;
  priceIdr: number;
  tax: MembershipTaxDto | null;
  status: MembershipOrderStatus;
  accessRevoked: boolean;
  recipientUsername: string | null;
  bookSlug: string | null;
  checkoutUrl: string | null;
  createdAt: string;
  paidAt: string | null;
};
