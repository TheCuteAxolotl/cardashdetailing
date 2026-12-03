import "server-only";
import { prisma } from "@/lib/prisma";
import { emailConfig, withMailbox } from "@/lib/owner-email";
import { ensureNotifySchema } from "@/lib/notify/schema";
import { cleanEmail } from "@/lib/notify/consent";
import { suppressEmail } from "@/lib/notify/email";
import { NOTIFICATION_LABELS, type NotificationType } from "@/lib/notify/notify";
import { alertOwnerOnce } from "@/lib/notify/owner-alerts";
import { getPublicSiteUrl } from "@/lib/twilio-sms";

const MARKER = "notify_bounce_scan_last_at";
const SCAN_EVERY_MS = 5 * 60_000;

export type DeliveryReport = {
  logId: string | null;
  recipients: { email: string; action: string; status: string; diagnostic: string }[];
  failedRecipients: string[];
};

/**
 * Reads one delivery report from mailer-daemon. Two kinds arrive in the business inbox:
 *  - delivery reports we asked for (RFC 3464, "Action: delivered" / "failed" / "delayed"),
 *    tagged with our envelope id (the notification log id), and
 *  - Gmail's undeliverable notices, which carry X-Failed-Recipients and usually the
 *    original headers, including our Message-ID <notify-LOGID@cardashdetailing.com>.
 */
export function parseDeliveryReport(raw: string): DeliveryReport {
  const text = raw.replace(/\r\n/g, "\n").replace(/\n[ \t]+/g, " ");
  const envelope = text.match(/^Original-Envelope-Id:\s*([A-Za-z0-9-]{8,80})\s*$/im)?.[1] || null;
  const messageId = text.match(/notify-([A-Za-z0-9-]{8,80})@cardashdetailing\.com/i)?.[1] || null;
  const recipients: DeliveryReport["recipients"] = [];
  for (const block of text.split(/\n\s*\n/)) {
    const recipient = block.match(/^Final-Recipient:\s*[^;\n]*;\s*([^\s\n]+)/im)?.[1];
    const action = block.match(/^Action:\s*([a-z]+)/im)?.[1]?.toLowerCase();
    if (!recipient || !action) continue;
    const email = cleanEmail(recipient.replace(/^<|>$/g, ""));
    if (!email) continue;
    recipients.push({
      email, action,
      status: block.match(/^Status:\s*([0-9.]+)/im)?.[1] || "",
      diagnostic: (block.match(/^Diagnostic-Code:\s*(.+)$/im)?.[1] || "").slice(0, 300),
    });
  }
  const failedRecipients = [...text.matchAll(/^X-Failed-Recipients:\s*(.+)$/gim)]
    .flatMap((m) => m[1].split(","))
    .map((part) => cleanEmail(part))
    .filter((e): e is string => Boolean(e));
  return { logId: envelope || messageId, recipients, failedRecipients };
}

type Changed = { id: string; recipient: string; customerName: string | null; type: NotificationType };

/** Apply one parsed report. Returns the notifications that just bounced (for one owner alert). */
export async function applyDeliveryReport(report: DeliveryReport): Promise<{ delivered: number; bounced: Changed[] }> {
  let delivered = 0;
  const bounced: Changed[] = [];
  const failedSet = new Set(report.failedRecipients);
  for (const r of report.recipients) if (r.action === "failed") failedSet.add(r.email);

  if (report.logId) {
    const deliveredTo = report.recipients.find((r) => r.action === "delivered");
    const failedTo = report.recipients.find((r) => r.action === "failed");
    if (deliveredTo && !failedTo) {
      const rows = await prisma.$queryRaw<{ id: string }[]>`
        UPDATE "NotificationLog" SET "delivery"='delivered', "deliveryAt"=CURRENT_TIMESTAMP,
          "deliveryDetail"=${`Recipient mail server confirmed delivery${deliveredTo.status ? ` (${deliveredTo.status})` : ""}`}, "updatedAt"=CURRENT_TIMESTAMP
        WHERE "id"=${report.logId} AND "channel"='email' AND "delivery"='sent' RETURNING "id"`;
      delivered += rows.length;
    } else if (report.recipients.some((r) => r.action === "delayed")) {
      await prisma.$executeRaw`
        UPDATE "NotificationLog" SET "deliveryDetail"='Recipient server delayed delivery; Gmail is still trying', "updatedAt"=CURRENT_TIMESTAMP
        WHERE "id"=${report.logId} AND "channel"='email' AND "delivery"='sent'`;
    }
    if (failedTo || failedSet.size) {
      const detail = (failedTo?.diagnostic || failedTo?.status || "Gmail reported the address undeliverable").slice(0, 300);
      const rows = await prisma.$queryRaw<Changed[]>`
        UPDATE "NotificationLog" SET "delivery"='bounced', "deliveryAt"=CURRENT_TIMESTAMP, "deliveryDetail"=${detail},
          "status"='failed', "reason"='bounced', "updatedAt"=CURRENT_TIMESTAMP
        WHERE "id"=${report.logId} AND "channel"='email' AND COALESCE("delivery",'sent') <> 'bounced'
        RETURNING "id","recipient","customerName","type"`;
      bounced.push(...rows);
    }
  }

  // Older emails (sent before Message-IDs were stamped) are matched by address.
  for (const email of failedSet) {
    const fresh = await suppressEmail(email, "Bounced (Gmail delivery failure notice)");
    if (!fresh || report.logId) continue;
    const rows = await prisma.$queryRaw<Changed[]>`
      UPDATE "NotificationLog" SET "delivery"='bounced', "deliveryAt"=CURRENT_TIMESTAMP, "deliveryDetail"='Gmail reported the address undeliverable',
        "status"='failed', "reason"='bounced', "updatedAt"=CURRENT_TIMESTAMP
      WHERE "channel"='email' AND "recipient"=${email} AND "status"='sent' AND "sentAt" > CURRENT_TIMESTAMP - INTERVAL '3 days'
      RETURNING "id","recipient","customerName","type"`;
    bounced.push(...rows);
  }
  return { delivered, bounced };
}

/**
 * Checks the business inbox for delivery reports at most every 5 minutes (cron) and
 * updates each email's status: Delivered, or Bounced (address paused + owner alert).
 */
export async function processEmailBounces(options: { force?: boolean } = {}) {
  if (!(await emailConfig())) return { checked: 0, delivered: 0, bounced: 0 };
  const marker = await prisma.siteContent.findUnique({ where: { key: MARKER }, select: { value: true } });
  if (!options.force && marker && Date.now() - Number(marker.value || 0) < SCAN_EVERY_MS) return { checked: 0, delivered: 0, bounced: 0 };
  await prisma.siteContent.upsert({ where: { key: MARKER }, create: { key: MARKER, value: String(Date.now()) }, update: { value: String(Date.now()) } });
  await ensureNotifySchema();

  const reports = await withMailbox("inbox", async (client) => {
    const since = new Date(Date.now() - 3 * 86400_000);
    const ids = await client.search({ from: "mailer-daemon", since }, { uid: true });
    const found: DeliveryReport[] = [];
    for (const uid of (ids || []).slice(-60)) {
      const message = await client.fetchOne(uid, { size: true }, { uid: true });
      if (!message || (message.size || 0) > 400_000) continue;
      const full = await client.fetchOne(uid, { source: true }, { uid: true });
      const source = full && full.source ? full.source.toString("utf8") : "";
      if (source) found.push(parseDeliveryReport(source));
    }
    return found;
  });

  let delivered = 0;
  const bounced: Changed[] = [];
  for (const report of reports) {
    const result = await applyDeliveryReport(report);
    delivered += result.delivered;
    bounced.push(...result.bounced);
  }
  for (const b of bounced.slice(0, 20)) {
    await alertOwnerOnce({
      key: `bounced:${b.id}`, kind: "bounced", customerName: b.customerName,
      title: `Email bounced — ${b.customerName || "Customer"} (${b.recipient})`, detail: NOTIFICATION_LABELS[b.type] || "notification",
      text: `📭 Email bounced — ${b.customerName || "Customer"} (${b.recipient}) did not get: ${NOTIFICATION_LABELS[b.type] || "notification"}. The address is paused. Check it or call them. ${getPublicSiteUrl()}/owner/notifications`,
    });
  }
  return { checked: reports.length, delivered, bounced: bounced.length };
}
