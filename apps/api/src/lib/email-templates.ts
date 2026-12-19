export type RenderedEmail = {
  subject: string;
  text: string;
  html: string;
};

const BRAND_COLORS = {
  paper: "#F6F2E9",
  card: "#FDFBF7",
  codeSurface: "#F6F2E9",
  ink: "#13110F",
  inkSecondary: "#3B3732",
  muted: "#56514B",
  rule: "#DDD6C7",
  ruleSoft: "#EAE3D5",
  accent: "#F06A24",
  // Darker tangerine shade keeps eyebrow text >= 4.5:1 on #FDFBF7.
  accentText: "#C24A0E",
} as const;

const FONT_SERIF = "Literata, Georgia, 'Times New Roman', serif";
const FONT_SANS =
  "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif";
const FONT_MONO =
  "'Red Hat Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function normalizeHttpUrl(raw: string): string {
  const parsed = new URL(raw);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Email URL must use HTTP or HTTPS");
  }
  return parsed.href;
}

function sanitizeDisplayName(name: string): string {
  return name.replace(/[\r\n"<>]/g, "").trim();
}

export function formatEmailFrom(from: string, fromName = "AnzaBook"): string {
  const trimmed = from.trim();
  if (trimmed.includes("<") && trimmed.includes(">")) return trimmed;
  const safeName = sanitizeDisplayName(fromName);
  return safeName ? `${safeName} <${trimmed}>` : trimmed;
}

type ShellInput = {
  webUrl: string;
  preheader: string;
  eyebrow: string;
  heading: string;
  bodyHtml: string;
  footerNote: string;
};

function renderEmailShell({
  webUrl,
  preheader,
  eyebrow,
  heading,
  bodyHtml,
  footerNote,
}: ShellInput): string {
  const baseUrl = normalizeHttpUrl(webUrl).replace(/\/+$/, "");
  const logoUrl = `${baseUrl}/logo-email.png`;
  const privacyUrl = `${baseUrl}/privacy`;
  const termsUrl = `${baseUrl}/terms`;
  const year = new Date().getUTCFullYear();

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:${BRAND_COLORS.paper};color:${BRAND_COLORS.ink};font-family:${FONT_SANS};-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${escapeHtml(preheader)}${"&zwnj;&nbsp;".repeat(24)}</div>
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:${BRAND_COLORS.paper};width:100%;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:520px;width:100%;background-color:${BRAND_COLORS.card};border:1px solid ${BRAND_COLORS.rule};border-radius:10px;border-collapse:separate;border-spacing:0;overflow:hidden;">
          <tr>
            <td style="height:4px;background-color:${BRAND_COLORS.accent};font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:24px 28px 20px 28px;border-bottom:1px solid ${BRAND_COLORS.ruleSoft};">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="vertical-align:middle;padding-right:12px;">
                    <a href="${escapeHtml(baseUrl)}" style="text-decoration:none;">
                      <img src="${escapeHtml(logoUrl)}" width="40" height="40" alt="AnzaBook" style="display:block;width:40px;height:40px;border:0;border-radius:10px;" />
                    </a>
                  </td>
                  <td style="vertical-align:middle;">
                    <div style="font-family:${FONT_SERIF};font-size:20px;font-weight:700;line-height:1.15;letter-spacing:0.01em;color:${BRAND_COLORS.ink};">AnzaBook</div>
                    <div style="font-family:${FONT_MONO};font-size:10px;font-weight:600;line-height:1.4;letter-spacing:0.14em;text-transform:uppercase;color:${BRAND_COLORS.muted};margin-top:2px;">Pustaka &amp; Cetak Rakyat</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 28px 24px 28px;">
              <div style="font-family:${FONT_MONO};font-size:11px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:${BRAND_COLORS.accentText};margin-bottom:8px;">${escapeHtml(eyebrow)}</div>
              <h1 style="margin:0 0 14px 0;font-family:${FONT_SERIF};font-size:24px;font-weight:700;line-height:1.25;letter-spacing:-0.01em;color:${BRAND_COLORS.ink};">${escapeHtml(heading)}</h1>
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px 22px 28px;background-color:${BRAND_COLORS.paper};border-top:1px solid ${BRAND_COLORS.ruleSoft};">
              <p style="margin:0;font-family:${FONT_SANS};font-size:12px;line-height:1.6;color:${BRAND_COLORS.muted};">${escapeHtml(footerNote)}</p>
            </td>
          </tr>
        </table>
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:520px;width:100%;">
          <tr>
            <td align="center" style="padding:18px 16px 4px 16px;font-family:${FONT_SANS};font-size:12px;line-height:1.6;color:${BRAND_COLORS.muted};">
              <a href="${escapeHtml(baseUrl)}" style="color:${BRAND_COLORS.inkSecondary};text-decoration:none;font-weight:600;">AnzaBook</a>
              <span style="color:#A39B8D;padding:0 6px;">&middot;</span>
              <a href="${escapeHtml(privacyUrl)}" style="color:${BRAND_COLORS.muted};text-decoration:underline;">Kebijakan Privasi</a>
              <span style="color:#A39B8D;padding:0 6px;">&middot;</span>
              <a href="${escapeHtml(termsUrl)}" style="color:${BRAND_COLORS.muted};text-decoration:underline;">Ketentuan Penggunaan</a>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:2px 16px 0 16px;font-family:${FONT_MONO};font-size:11px;line-height:1.5;color:${BRAND_COLORS.muted};">&copy; ${year} AnzaBook &middot; Pustaka Digital &amp; Edisi Rakyat</td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export type OtpEmailPurpose =
  "sign-in" | "email-verification" | "forget-password" | "change-email";

const OTP_COPY: Record<
  OtpEmailPurpose,
  { subjectLabel: string; eyebrow: string; heading: string; action: string }
> = {
  "sign-in": {
    subjectLabel: "kode masuk",
    eyebrow: "Kode Masuk",
    heading: "Konfirmasi masuk ke AnzaBook",
    action: "masuk ke akun AnzaBook Anda",
  },
  "email-verification": {
    subjectLabel: "kode verifikasi",
    eyebrow: "Verifikasi Email",
    heading: "Verifikasi alamat email Anda",
    action: "memverifikasi alamat email akun AnzaBook Anda",
  },
  "forget-password": {
    subjectLabel: "kode atur ulang kata sandi",
    eyebrow: "Keamanan Akun",
    heading: "Atur ulang kata sandi",
    action: "mengatur ulang kata sandi akun AnzaBook Anda",
  },
  "change-email": {
    subjectLabel: "kode ganti email",
    eyebrow: "Perubahan Email",
    heading: "Konfirmasi alamat email baru",
    action: "mengonfirmasi perubahan alamat email akun AnzaBook Anda",
  },
};

export function renderOtpEmail({
  otp,
  purpose,
  webUrl,
  recipientName,
}: {
  otp: string;
  purpose: OtpEmailPurpose;
  webUrl: string;
  recipientName?: string | null;
}): RenderedEmail {
  const copy = OTP_COPY[purpose];
  const greeting = recipientName?.trim()
    ? `Halo ${recipientName.trim()},`
    : "Halo Pembaca,";
  const subject = `${otp} adalah ${copy.subjectLabel} AnzaBook Anda`;

  const text = [
    greeting,
    "",
    `Gunakan kode verifikasi berikut untuk ${copy.action}:`,
    "",
    `  ${otp}`,
    "",
    "Kode ini berlaku selama 5 menit. Jangan bagikan kode ini kepada siapa pun.",
    "Jika Anda tidak merasa meminta kode ini, abaikan email ini.",
    "",
    "AnzaBook · Pustaka & Cetak Rakyat",
    normalizeHttpUrl(webUrl).replace(/\/+$/, ""),
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 12px 0;font-family:${FONT_SANS};font-size:15px;line-height:1.6;color:${BRAND_COLORS.inkSecondary};">${escapeHtml(greeting)}</p>
    <p style="margin:0 0 22px 0;font-family:${FONT_SANS};font-size:15px;line-height:1.6;color:${BRAND_COLORS.inkSecondary};">Masukkan kode berikut untuk ${escapeHtml(copy.action)}.</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 20px 0;">
      <tr>
        <td align="center" style="background-color:${BRAND_COLORS.codeSurface};border:1px solid ${BRAND_COLORS.rule};border-radius:8px;padding:22px 16px;">
          <div style="font-family:${FONT_MONO};font-size:10px;font-weight:600;letter-spacing:0.16em;text-transform:uppercase;color:${BRAND_COLORS.muted};margin-bottom:8px;">Kode Verifikasi</div>
          <div style="font-family:${FONT_MONO};font-size:34px;font-weight:700;line-height:1.15;letter-spacing:0.26em;padding-left:0.26em;color:${BRAND_COLORS.ink};user-select:all;">${escapeHtml(otp)}</div>
        </td>
      </tr>
    </table>
    <p style="margin:0 0 8px 0;font-family:${FONT_SANS};font-size:13px;line-height:1.6;color:${BRAND_COLORS.muted};">Kode berlaku selama <strong style="color:${BRAND_COLORS.ink};">5 menit</strong> dan hanya dapat dipakai satu kali.</p>
    <p style="margin:0;font-family:${FONT_SANS};font-size:13px;line-height:1.6;color:${BRAND_COLORS.muted};">Jangan bagikan kode ini kepada siapa pun, termasuk pihak yang mengatasnamakan AnzaBook.</p>
  `;

  const html = renderEmailShell({
    webUrl,
    preheader: `${otp} adalah kode verifikasi AnzaBook Anda. Berlaku selama 5 menit.`,
    eyebrow: copy.eyebrow,
    heading: copy.heading,
    bodyHtml,
    footerNote:
      "Jika Anda tidak merasa meminta kode ini, Anda dapat mengabaikan email ini. Akun Anda tetap aman.",
  });

  return { subject, text, html };
}

export function renderActionLinkEmail({
  subject,
  eyebrow,
  heading,
  intro,
  ctaLabel,
  url,
  expiryNote,
  webUrl,
  recipientName,
  footerNote,
}: {
  subject: string;
  eyebrow: string;
  heading: string;
  intro: string;
  ctaLabel: string;
  url: string;
  expiryNote?: string;
  webUrl: string;
  recipientName?: string | null;
  footerNote?: string;
}): RenderedEmail {
  const safeUrl = normalizeHttpUrl(url);
  const greeting = recipientName?.trim()
    ? `Halo ${recipientName.trim()},`
    : "Halo Pembaca,";
  const resolvedFooter =
    footerNote ??
    "Jika Anda tidak merasa meminta email ini, Anda dapat mengabaikannya. Akun Anda tetap aman.";

  const text = [
    greeting,
    "",
    intro,
    "",
    `${ctaLabel}: ${safeUrl}`,
    ...(expiryNote ? ["", expiryNote] : []),
    "",
    resolvedFooter,
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 12px 0;font-family:${FONT_SANS};font-size:15px;line-height:1.6;color:${BRAND_COLORS.inkSecondary};">${escapeHtml(greeting)}</p>
    <p style="margin:0 0 22px 0;font-family:${FONT_SANS};font-size:15px;line-height:1.6;color:${BRAND_COLORS.inkSecondary};">${escapeHtml(intro)}</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px 0;">
      <tr>
        <td align="center" style="background-color:${BRAND_COLORS.ink};border-radius:6px;">
          <a href="${escapeHtml(safeUrl)}" style="display:inline-block;padding:13px 22px;font-family:${FONT_SANS};font-size:14px;font-weight:600;line-height:1;color:${BRAND_COLORS.paper};text-decoration:none;border-radius:6px;">${escapeHtml(ctaLabel)}</a>
        </td>
      </tr>
    </table>
    ${expiryNote ? `<p style="margin:0 0 14px 0;font-family:${FONT_SANS};font-size:13px;line-height:1.6;color:${BRAND_COLORS.muted};">${escapeHtml(expiryNote)}</p>` : ""}
    <p style="margin:0;font-family:${FONT_SANS};font-size:12px;line-height:1.6;color:${BRAND_COLORS.muted};word-break:break-all;">Jika tombol tidak berfungsi, buka tautan ini di browser:<br /><a href="${escapeHtml(safeUrl)}" style="color:${BRAND_COLORS.accentText};text-decoration:underline;">${escapeHtml(safeUrl)}</a></p>
  `;

  const html = renderEmailShell({
    webUrl,
    preheader: intro,
    eyebrow,
    heading,
    bodyHtml,
    footerNote: resolvedFooter,
  });

  return { subject, text, html };
}
