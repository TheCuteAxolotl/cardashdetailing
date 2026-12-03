import { getPublicSiteUrl } from "@/lib/twilio-sms";

/** Branded, table-based email that renders in Gmail, Outlook, Apple Mail and phones. */

export type EmailRow = { label: string; value: string };
export type EmailContent = {
  preheader: string;
  heading: string;
  greeting?: string;
  intro: string;
  /** A message from the team, shown as a quoted block under the intro. */
  quote?: string;
  rows?: EmailRow[];
  button?: { label: string; url: string };
  secondary?: { label: string; url: string };
  note?: string;
  reference?: string;
  referenceLabel?: string;
  preferencesUrl?: string | null;
};

const BUSINESS = {
  name: "Car Dash Detailing",
  phone: "(224) 344-3451",
  phoneHref: "tel:+12243443451",
  email: "cardashdetailing.il@gmail.com",
  area: "Mobile detailing · South Elgin, IL",
};

function esc(value: string) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

export function renderEmail(content: EmailContent) {
  const site = getPublicSiteUrl();
  const gold = "#c9a55c", ink = "#1b1a18", charcoal = "#222120", muted = "#6d6860", line = "#e8e3d9";
  const rows = (content.rows || []).filter((row) => row.value && row.value.trim());
  const rowsHtml = rows.length ? `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 4px;border:1px solid ${line};border-radius:12px;border-collapse:separate;">
      ${rows.map((row, i) => `<tr>
        <td style="padding:12px 16px;${i ? `border-top:1px solid ${line};` : ""}font:600 12px/1.4 Arial,Helvetica,sans-serif;color:${muted};text-transform:uppercase;letter-spacing:.06em;width:38%;vertical-align:top;">${esc(row.label)}</td>
        <td style="padding:12px 16px;${i ? `border-top:1px solid ${line};` : ""}font:15px/1.45 Arial,Helvetica,sans-serif;color:${ink};vertical-align:top;">${esc(row.value).replace(/\n/g, "<br>")}</td>
      </tr>`).join("")}
    </table>` : "";
  const button = content.button ? `
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 6px;"><tr>
      <td bgcolor="${gold}" style="border-radius:999px;">
        <a href="${esc(content.button.url)}" style="display:inline-block;padding:14px 26px;font:700 15px Arial,Helvetica,sans-serif;color:#17140f;text-decoration:none;border-radius:999px;">${esc(content.button.label)}</a>
      </td></tr></table>` : "";
  const secondary = content.secondary ? `<p style="margin:12px 0 0;font:14px Arial,Helvetica,sans-serif;"><a href="${esc(content.secondary.url)}" style="color:#8a6a2e;">${esc(content.secondary.label)}</a></p>` : "";

  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(content.heading)}</title></head>
<body style="margin:0;padding:0;background:#f4f1ea;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(content.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ea;"><tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">
    <tr><td bgcolor="${charcoal}" style="background:${charcoal};border-radius:16px 16px 0 0;padding:22px 28px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td><img src="${site}/car-dash-logo.png" width="44" height="44" alt="Car Dash Detailing" style="display:block;border:0;border-radius:50%;"></td>
        <td align="right" style="font:700 11px Arial,Helvetica,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:${gold};">Car Dash Detailing</td>
      </tr></table>
    </td></tr>
    <tr><td bgcolor="#ffffff" style="background:#ffffff;padding:30px 28px 28px;border-left:1px solid ${line};border-right:1px solid ${line};">
      <h1 style="margin:0;font:700 24px/1.25 Arial,Helvetica,sans-serif;color:${ink};">${esc(content.heading)}</h1>
      ${content.greeting ? `<p style="margin:18px 0 0;font:16px/1.6 Arial,Helvetica,sans-serif;color:${ink};">${esc(content.greeting)}</p>` : ""}
      <p style="margin:${content.greeting ? "8px" : "16px"} 0 0;font:16px/1.6 Arial,Helvetica,sans-serif;color:#3a3732;">${esc(content.intro)}</p>
      ${content.quote ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0 0;"><tr><td style="border-left:4px solid ${gold};background:#faf6ee;border-radius:0 10px 10px 0;padding:14px 18px;font:16px/1.6 Arial,Helvetica,sans-serif;color:${ink};">${esc(content.quote).replace(/\n/g, "<br>")}</td></tr></table>` : ""}
      ${rowsHtml}${button}${secondary}
      ${content.note ? `<p style="margin:22px 0 0;padding:14px 16px;background:#faf6ee;border-radius:10px;font:14px/1.55 Arial,Helvetica,sans-serif;color:#4a463f;">${esc(content.note)}</p>` : ""}
      ${content.reference ? `<p style="margin:22px 0 0;font:13px Arial,Helvetica,sans-serif;color:${muted};">${esc(content.referenceLabel || "Booking reference")}: <strong style="color:${ink};">${esc(content.reference)}</strong></p>` : ""}
    </td></tr>
    <tr><td bgcolor="${charcoal}" style="background:${charcoal};border-radius:0 0 16px 16px;padding:22px 28px;font:13px/1.7 Arial,Helvetica,sans-serif;color:#cfc8bb;">
      <strong style="color:#ffffff;">${BUSINESS.name}</strong> · ${BUSINESS.area}<br>
      <a href="${BUSINESS.phoneHref}" style="color:${gold};text-decoration:none;">${BUSINESS.phone}</a> ·
      <a href="mailto:${BUSINESS.email}" style="color:${gold};text-decoration:none;">${BUSINESS.email}</a> ·
      <a href="${site}" style="color:${gold};text-decoration:none;">cardashdetailing.com</a><br>
      <span style="color:#9b9488;">You're receiving this because you requested or booked service with Car Dash Detailing. Reply to this email to reach us.${content.preferencesUrl ? ` <a href="${esc(content.preferencesUrl)}" style="color:#cfc8bb;">Text message preferences</a>` : ""}</span>
    </td></tr>
  </table>
</td></tr></table></body></html>`;

  const text = [
    content.heading, "",
    ...(content.greeting ? [content.greeting] : []),
    content.intro, "",
    ...(content.quote ? [content.quote.split("\n").map((l) => `> ${l}`).join("\n"), ""] : []),
    ...rows.map((row) => `${row.label}: ${row.value}`),
    ...(content.button ? ["", `${content.button.label}: ${content.button.url}`] : []),
    ...(content.secondary ? [`${content.secondary.label}: ${content.secondary.url}`] : []),
    ...(content.note ? ["", content.note] : []),
    ...(content.reference ? ["", `${content.referenceLabel || "Booking reference"}: ${content.reference}`] : []),
    "", "—", `${BUSINESS.name} · ${BUSINESS.phone} · ${BUSINESS.email} · ${site}`,
    ...(content.preferencesUrl ? [`Text message preferences: ${content.preferencesUrl}`] : []),
  ].join("\n");

  return { html, text };
}
