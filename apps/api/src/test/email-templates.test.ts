import { describe, expect, it, vi } from "vitest";
import {
  formatEmailFrom,
  renderActionLinkEmail,
  renderOtpEmail,
} from "../lib/email-templates";
import { createGmailSender } from "../lib/gmail";
import { createResendSender } from "../lib/mailer";

describe("email templates & branded senders", () => {
  it("formats display names safely without header injection", () => {
    expect(formatEmailFrom("sender@example.com")).toBe(
      "AnzaBook <sender@example.com>",
    );
    expect(formatEmailFrom("sender@example.com", 'Anza\r\n"Book"<test>')).toBe(
      "AnzaBooktest <sender@example.com>",
    );
    expect(formatEmailFrom("AnzaBook <no-reply@avens.my.id>")).toBe(
      "AnzaBook <no-reply@avens.my.id>",
    );
  });

  it("renders OTP email with AnzaBook logo PNG, legal links, preheader, and escaped HTML", () => {
    const email = renderOtpEmail({
      otp: "520526",
      purpose: "sign-in",
      webUrl: "https://avens.my.id/",
      recipientName: '<script>alert("x")</script>',
    });

    expect(email.subject).toBe("520526 adalah kode masuk AnzaBook Anda");
    expect(email.text).toContain("520526");
    expect(email.text).toContain("5 menit");
    expect(email.html).toContain("https://avens.my.id/logo-email.png");
    expect(email.html).toContain("https://avens.my.id/privacy");
    expect(email.html).toContain("https://avens.my.id/terms");
    expect(email.html).toContain("520526");
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
  });

  it("rejects non-HTTP URLs in renderActionLinkEmail", () => {
    expect(() =>
      renderActionLinkEmail({
        subject: "Test",
        eyebrow: "Test",
        heading: "Test",
        intro: "Test",
        ctaLabel: "Open",
        url: "javascript:alert(1)",
        webUrl: "https://avens.my.id",
      }),
    ).toThrow("Email URL must use HTTP or HTTPS");
  });

  it("sends multipart/alternative MIME via Gmail API when html is provided", async () => {
    const requests: { url: string; init?: RequestInit }[] = [];
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      requests.push({ url, init });
      if (url.includes("oauth2.googleapis.com")) {
        return new Response(
          JSON.stringify({ access_token: "tok", expires_in: 3600 }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ id: "msg-1" }), { status: 200 });
    });

    const send = createGmailSender(
      {
        clientId: "cid",
        clientSecret: "csec",
        refreshToken: "rtok",
        from: "sender@gmail.com",
      },
      mockFetch as unknown as typeof fetch,
    );

    const rendered = renderOtpEmail({
      otp: "123456",
      purpose: "sign-in",
      webUrl: "https://avens.my.id",
    });

    await send({
      to: "reader@gmail.com",
      ...rendered,
    });

    const sendCall = requests.find((r) => r.url.includes("gmail.googleapis"));
    expect(sendCall).toBeDefined();
    const payload = JSON.parse(String(sendCall!.init?.body)) as { raw: string };
    const decodedMime = Buffer.from(payload.raw, "base64url").toString("utf8");

    expect(decodedMime).toContain("From: AnzaBook <sender@gmail.com>");
    expect(decodedMime).toContain("multipart/alternative");
    expect(decodedMime).toContain("Content-Type: text/plain; charset=UTF-8");
    expect(decodedMime).toContain("Content-Type: text/html; charset=UTF-8");
    expect(decodedMime).toContain("Content-Transfer-Encoding: base64");

    const boundaryMatch = decodedMime.match(/boundary="([^"]+)"/);
    expect(boundaryMatch).not.toBeNull();
    const parts = decodedMime.split(`--${boundaryMatch![1]}`);
    const htmlPartB64 = parts[2].split("\r\n\r\n")[1].replace(/\r\n/g, "");
    const htmlDecoded = Buffer.from(htmlPartB64, "base64").toString("utf8");
    expect(htmlDecoded).toContain("123456");
    expect(htmlDecoded).toContain("logo-email.png");
  });

  it("keeps plain-text MIME for Gmail reminders without html", async () => {
    const requests: { url: string; init?: RequestInit }[] = [];
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      requests.push({ url, init });
      if (url.includes("oauth2.googleapis.com")) {
        return new Response(
          JSON.stringify({ access_token: "tok", expires_in: 3600 }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ id: "msg-2" }), { status: 200 });
    });

    const send = createGmailSender(
      {
        clientId: "cid",
        clientSecret: "csec",
        refreshToken: "rtok",
        from: "sender@gmail.com",
      },
      mockFetch as unknown as typeof fetch,
    );

    await send({
      to: "reader@gmail.com",
      subject: "Pengingat",
      text: "Isi pengingat",
    });

    const sendCall = requests.find((r) => r.url.includes("gmail.googleapis"));
    const payload = JSON.parse(String(sendCall!.init?.body)) as { raw: string };
    const decodedMime = Buffer.from(payload.raw, "base64url").toString("utf8");
    expect(decodedMime).toContain("From: AnzaBook <sender@gmail.com>");
    expect(decodedMime).toContain("Content-Type: text/plain; charset=UTF-8");
    expect(decodedMime).not.toContain("multipart/alternative");
  });

  it("sends display name and html payload via Resend", async () => {
    let body = "";
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      body = String(init?.body);
      return new Response(JSON.stringify({ id: "re-1" }), { status: 200 });
    });

    const send = createResendSender(
      "re_test",
      "no-reply@avens.my.id",
      mockFetch as unknown as typeof fetch,
    );
    await send({
      to: "reader@gmail.com",
      subject: "Test",
      text: "Halo",
      html: "<p>Halo</p>",
    });

    const parsed = JSON.parse(body);
    expect(parsed.from).toBe("AnzaBook <no-reply@avens.my.id>");
    expect(parsed.html).toBe("<p>Halo</p>");
  });
});
