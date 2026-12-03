import "server-only";
import { prisma } from "@/lib/prisma";
import { emailConfig, withMailbox } from "@/lib/owner-email";
import { ensureNotifySchema } from "@/lib/notify/schema";
import { cleanEmail } from "@/lib/notify/consent";
import { suppressEmail } from "@/lib/notify/email";
import { alertOwner } from "@/lib/notify/notify";

const MARKER = "notify_bounce_scan_last_at";

/**
 * Gmail reports undeliverable mail by sending a "Delivery Status Notification"
 * from mailer-daemon to the business inbox. At most every 30 minutes, read the
 * recent ones, suppress the failed addresses, and mark the matching emails as
 * failed so the owner sees them in Notifications.
 */
export async function processEmailBounces() {
  if (!(await emailConfig())) return { checked: 0, bounced: 0 };
  const marker = await prisma.siteContent.findUnique({ where: { key: MARKER }, select: { value: true } });
  if (marker && Date.now() - Number(marker.value || 0) < 30 * 60_000) return { checked: 0, bounced: 0 };
  await prisma.siteContent.upsert({ where: { key: MARKER }, create: { key: MARKER, value: String(Date.now()) }, update: { value: String(Date.now()) } });
  await ensureNotifySchema();

  const failed = await withMailbox("inbox", async (client) => {
    const since = new Date(Date.now() - 3 * 86400_000);
    const ids = await client.search({ from: "mailer-daemon", since }, { uid: true });
    const addresses = new Set<string>();
    for (const uid of (ids || []).slice(-40)) {
      const message = await client.fetchOne(uid, { headers: ["x-failed-recipients"], source: false }, { uid: true });
      const header = message && message.headers ? message.headers.toString("utf8") : "";
      for (const match of header.matchAll(/x-failed-recipients:\s*([^\r\n]+)/gi)) {
        for (const part of match[1].split(",")) {
          const email = cleanEmail(part);
          if (email) addresses.add(email);
        }
      }
    }
    return [...addresses];
  });

  const fresh: string[] = [];
  for (const email of failed) {
    if (!(await suppressEmail(email, "Bounced (Gmail delivery failure notice)"))) continue;
    fresh.push(email);
    await prisma.$executeRaw`
      UPDATE "NotificationLog" SET "status"='failed', "reason"='permanent_failure', "updatedAt"=CURRENT_TIMESTAMP
      WHERE "channel"='email' AND "recipient"=${email} AND "status"='sent' AND "sentAt" > CURRENT_TIMESTAMP - INTERVAL '3 days'`;
  }
  if (fresh.length) {
    await alertOwner(`📭 Email couldn't be delivered to: ${fresh.slice(0, 10).join(", ")}. These addresses are paused. Check the customer's email or call them. https://cardashdetailing.com/owner/notifications`);
  }
  return { checked: failed.length, bounced: fresh.length };
}
