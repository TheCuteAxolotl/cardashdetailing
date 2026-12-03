import "server-only";
import { prisma } from "@/lib/prisma";
import { BUSINESS_GMAIL } from "@/lib/gmail-security";
import { emailConfig, gmailPassword, smtpClient } from "@/lib/owner-email";
import { ensureNotifySchema } from "@/lib/notify/schema";
import { cleanEmail } from "@/lib/notify/consent";

type DsnOption = NonNullable<Parameters<ReturnType<typeof smtpClient>["sendMail"]>[0]>["dsn"];

export type EmailResult =
  | { sent: true; id: string }
  | { sent: false; reason: "invalid_email" | "suppressed" | "not_configured" | "temporary_failure" | "permanent_failure"; detail?: string };

export async function isEmailSuppressed(email: string) {
  await ensureNotifySchema();
  const rows = await prisma.$queryRaw<{ reason: string }[]>`SELECT "reason" FROM "EmailSuppression" WHERE "email" = ${email} LIMIT 1`;
  return rows[0]?.reason || null;
}

export async function suppressEmail(email: string, reason: string) {
  await ensureNotifySchema();
  const rows = await prisma.$queryRaw<{ email: string }[]>`INSERT INTO "EmailSuppression" ("email","reason") VALUES (${email}, ${reason.slice(0, 300)}) ON CONFLICT ("email") DO NOTHING RETURNING "email"`;
  return rows.length > 0;
}

/**
 * Transactional email through the business Gmail the owner already connected
 * in Owner → Email (app password, encrypted at rest). Gmail signs mail from
 * a gmail.com address with Google's own SPF/DKIM/DMARC, and replies land in
 * the monitored business inbox. Permanent SMTP rejections (5xx) suppress the
 * address; temporary ones (4xx, timeouts) are left for a later retry.
 */
/** Message-ID we stamp on each notification so delivery reports can be matched back to it. */
export function notificationMessageId(logId: string) {
  return `<notify-${logId}@cardashdetailing.com>`;
}

export async function sendTransactionalEmail(input: { to: string; subject: string; html: string; text: string; logId?: string }): Promise<EmailResult> {
  const to = cleanEmail(input.to);
  if (!to) return { sent: false, reason: "invalid_email" };
  const suppressed = await isEmailSuppressed(to);
  if (suppressed) return { sent: false, reason: "suppressed", detail: suppressed };
  if (!(await emailConfig())) return { sent: false, reason: "not_configured", detail: "Business Gmail is not connected." };

  let transport: ReturnType<typeof smtpClient> | null = null;
  try {
    transport = smtpClient(await gmailPassword());
    const info = await transport.sendMail({
      from: { name: "Car Dash Detailing", address: BUSINESS_GMAIL },
      replyTo: BUSINESS_GMAIL,
      to,
      subject: input.subject.slice(0, 200),
      html: input.html,
      text: input.text,
      headers: { "X-Car-Dash-Notification": "transactional" },
      ...(input.logId ? {
        messageId: notificationMessageId(input.logId),
        // Ask for a delivery report (RFC 3461). If the mail server supports it, the
        // report comes back to the business inbox and marks the email Delivered;
        // if not, the email simply stays "Sent".
        dsn: { id: input.logId, return: "headers", notify: ["success", "failure", "delay"], recipient: BUSINESS_GMAIL } as unknown as DsnOption,
      } : {}),
    });
    const rejected = (info.rejected || []).map(String);
    if (rejected.length) {
      await suppressEmail(to, "Rejected by mail server");
      return { sent: false, reason: "permanent_failure", detail: "Recipient rejected" };
    }
    return { sent: true, id: String(info.messageId || "") };
  } catch (error) {
    const code = Number((error as { responseCode?: number })?.responseCode || 0);
    const detail = error instanceof Error ? error.message.slice(0, 300) : "Email failed";
    if (code >= 550 && code < 560) {
      await suppressEmail(to, `SMTP ${code}: ${detail}`);
      return { sent: false, reason: "permanent_failure", detail };
    }
    return { sent: false, reason: "temporary_failure", detail };
  } finally {
    transport?.close();
  }
}
