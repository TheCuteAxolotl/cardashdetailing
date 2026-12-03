import "server-only";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { sendCustomerSmsWithHistory } from "@/lib/customer-sms-history";
import { ensureBookingConversation } from "@/lib/booking-chat";
import { ensureNotifySchema } from "@/lib/notify/schema";
import { cleanEmail, preferenceToken, smsConsentStatus, type SmsConsentStatus } from "@/lib/notify/consent";
import { sendTransactionalEmail } from "@/lib/notify/email";
import { renderEmail, type EmailContent } from "@/lib/notify/templates";
import { getPublicSiteUrl } from "@/lib/twilio-sms";

export type NotificationType =
  | "quote_request_received" | "quote_sent"
  | "booking_request_received" | "booking_confirmed" | "appointment_reminder"
  | "appointment_rescheduled" | "appointment_cancelled" | "detailer_on_the_way"
  | "service_delay" | "service_completed" | "invoice" | "payment_receipt"
  | "recurring_reminder" | "plan_offer";

export const NOTIFICATION_LABELS: Record<NotificationType, string> = {
  quote_request_received: "Quote request confirmation",
  quote_sent: "Quote sent",
  booking_request_received: "Booking request received",
  booking_confirmed: "Booking confirmation",
  appointment_reminder: "Appointment reminder",
  appointment_rescheduled: "Appointment rescheduled",
  appointment_cancelled: "Appointment canceled",
  detailer_on_the_way: "Detailer on the way",
  service_delay: "Service delay",
  service_completed: "Service completed",
  invoice: "Invoice",
  payment_receipt: "Payment receipt",
  recurring_reminder: "Recurring plan reminder",
  plan_offer: "Maintenance plan link",
};

export type Channel = "sms" | "email";
export type ChannelResult = { status: "sent" | "failed" | "skipped" | "duplicate"; reason?: string; id?: string };

export type NotifyInput = {
  type: NotificationType;
  /** Stable id for this exact notification, e.g. `booking_confirmed:<bookingId>`. */
  key: string;
  customerName: string;
  phone?: string | null;
  email?: string | null;
  /** Pre-computed status, or legacy consent used to compute it. */
  consent?: SmsConsentStatus;
  legacyConsent?: { consent: boolean; at: Date | string | null } | null;
  sms?: { body: string; mediaUrls?: string[]; includeOptOutLine?: boolean };
  email_?: { subject: string; content: EmailContent };
  /** Owner's selection for manual sends. Defaults to every eligible channel. */
  channels?: Channel[];
  manual?: boolean;
  actorId?: string | null;
  bookingId?: string | null;
  quoteId?: string | null;
  invoiceId?: string | null;
  /** Re-checked right before sending, so canceled/rescheduled jobs get nothing. */
  stillValid?: () => Promise<boolean>;
  /** Allow a previously failed entry to be attempted again (owner retry). */
  retry?: boolean;
};

export type NotifyResult = { sms: ChannelResult; email: ChannelResult; delivered: boolean; consent: SmsConsentStatus };

const SMS_REASON_TEXT: Record<string, string> = {
  opted_out: "Customer opted out of texts",
  sms_not_selected: "Customer did not choose text messages",
  no_consent_record: "No documented SMS consent",
  invalid_phone: "No valid mobile number",
  number_released: "Customer said this number is no longer theirs",
  not_requested: "Not selected for this send",
  no_message: "No text version for this notification",
};

export function reasonText(reason?: string | null) {
  if (!reason) return "";
  return SMS_REASON_TEXT[reason] || {
    invalid_email: "No valid email address", suppressed: "Email address is blocked after a bounce",
    not_configured: "Sending service is not connected", temporary_failure: "Temporary delivery problem",
    permanent_failure: "Address rejected the message", twilio_error: "Text provider rejected the message",
    no_longer_valid: "Appointment changed before sending", unsubscribed: "Number is unsubscribed at the carrier",
  }[reason] || reason.replace(/_/g, " ");
}

type ClaimRow = { id: string; status: string; attempts: number };

async function claim(dedupeKey: string, data: {
  type: string; channel: Channel; recipient: string | null; customerName: string; manual: boolean; actorId: string | null;
  bookingId: string | null; quoteId: string | null; invoiceId: string | null; subject: string | null; payload: unknown;
}, retry: boolean): Promise<{ ok: true; id: string } | { ok: false; existing: ClaimRow | null }> {
  const id = randomUUID();
  const inserted = await prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO "NotificationLog" ("id","dedupeKey","type","channel","status","recipient","customerName","manual","actorId","bookingId","quoteId","invoiceId","subject","payload","attempts")
    VALUES (${id}, ${dedupeKey}, ${data.type}, ${data.channel}, 'sending', ${data.recipient}, ${data.customerName}, ${data.manual}, ${data.actorId},
            ${data.bookingId}, ${data.quoteId}, ${data.invoiceId}, ${data.subject}, ${JSON.stringify(data.payload)}::jsonb, 1)
    ON CONFLICT ("dedupeKey") DO NOTHING RETURNING "id"`;
  if (inserted[0]) return { ok: true, id: inserted[0].id };
  // A skipped entry (e.g. no consent yet) may be attempted later; a failed one
  // only on an explicit retry. Sent or in-flight entries are never repeated.
  const reclaimed = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "NotificationLog" SET "status"='sending', "attempts"="attempts"+1, "updatedAt"=CURRENT_TIMESTAMP,
      "recipient"=${data.recipient}, "payload"=${JSON.stringify(data.payload)}::jsonb, "manual"=${data.manual}, "actorId"=COALESCE(${data.actorId},"actorId")
    WHERE "dedupeKey"=${dedupeKey} AND ("status"='skipped' OR (${retry}::boolean AND "status"='failed'))
    RETURNING "id"`;
  if (reclaimed[0]) return { ok: true, id: reclaimed[0].id };
  const existing = await prisma.$queryRaw<ClaimRow[]>`SELECT "id","status","attempts" FROM "NotificationLog" WHERE "dedupeKey"=${dedupeKey}`;
  return { ok: false, existing: existing[0] || null };
}

async function finish(id: string, status: "sent" | "failed" | "skipped", reason: string | null, providerId: string | null) {
  await prisma.$executeRaw`
    UPDATE "NotificationLog" SET "status"=${status}, "reason"=${reason}, "providerId"=COALESCE(${providerId},"providerId"),
      "updatedAt"=CURRENT_TIMESTAMP, "sentAt"=CASE WHEN ${status}::text='sent' THEN CURRENT_TIMESTAMP ELSE "sentAt" END
    WHERE "id"=${id}`;
}

async function recordSkip(dedupeKey: string, base: Parameters<typeof claim>[1], reason: string) {
  const got = await claim(dedupeKey, base, false);
  if (got.ok) await finish(got.id, "skipped", reason, null);
}

export async function alertOwner(text: string) {
  const webhook = process.env.DISCORD_WEBHOOK_URL?.trim();
  if (!webhook) { console.error("Owner alert (no Discord webhook):", text); return; }
  try {
    await fetch(webhook, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "Car Dash Notifications", allowed_mentions: { parse: [] }, content: text.slice(0, 1900) }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (error) { console.error("Owner alert failed:", error); }
}

/**
 * The one place customer notifications are sent from. It checks current SMS
 * consent right before texting, always offers email for transactional notices,
 * records each channel separately, never repeats a sent notice, and tells the
 * owner when nothing could be delivered.
 */
export async function notifyCustomer(input: NotifyInput): Promise<NotifyResult> {
  await ensureNotifySchema();
  const phone = input.phone || null;
  const email = cleanEmail(input.email);
  const consent = input.consent || await smsConsentStatus(phone, input.legacyConsent);
  const wanted = new Set<Channel>(input.channels || ["sms", "email"]);
  const common = {
    type: input.type, customerName: input.customerName.slice(0, 120), manual: Boolean(input.manual), actorId: input.actorId || null,
    bookingId: input.bookingId || null, quoteId: input.quoteId || null, invoiceId: input.invoiceId || null,
  };
  const result: NotifyResult = { sms: { status: "skipped" }, email: { status: "skipped" }, delivered: false, consent };

  if (input.stillValid && !(await input.stillValid())) {
    result.sms = { status: "skipped", reason: "no_longer_valid" };
    result.email = { status: "skipped", reason: "no_longer_valid" };
    return result;
  }

  // ---- SMS ----
  const smsKey = `${input.key}:sms`;
  const smsBase = { ...common, channel: "sms" as const, recipient: consent.phone, subject: null, payload: input.sms ? { body: input.sms.body, includeOptOutLine: input.sms.includeOptOutLine !== false, legacy: input.legacyConsent || null } : null };
  if (!input.sms) {
    result.sms = { status: "skipped", reason: "no_message" };
  } else if (!wanted.has("sms")) {
    result.sms = { status: "skipped", reason: "not_requested" };
  } else if (!consent.eligible) {
    result.sms = { status: "skipped", reason: consent.reason };
    await recordSkip(smsKey, smsBase, consent.reason);
  } else {
    const got = await claim(smsKey, smsBase, Boolean(input.retry));
    if (!got.ok) {
      result.sms = { status: "duplicate", reason: got.existing?.status || "exists" };
    } else if (input.stillValid && !(await input.stillValid())) {
      await finish(got.id, "skipped", "no_longer_valid", null);
      result.sms = { status: "skipped", reason: "no_longer_valid" };
    } else {
      let sent: Awaited<ReturnType<typeof sendCustomerSmsWithHistory>>;
      try {
        sent = await sendCustomerSmsWithHistory({ to: consent.phone!, body: input.sms.body, mediaUrls: input.sms.mediaUrls, includeOptOutLine: input.sms.includeOptOutLine });
      } catch (error) {
        console.error("Notification SMS error:", error);
        sent = { sent: false, reason: "twilio_error" } as never;
      }
      if (sent.sent && "sid" in sent && sent.sid) {
        await finish(got.id, "sent", null, sent.sid);
        result.sms = { status: "sent", id: sent.sid };
        if (input.bookingId) {
          try {
            const conversation = await ensureBookingConversation(input.bookingId);
            await prisma.bookingMessage.upsert({
              where: { externalSid: sent.sid }, update: {},
              create: { conversationId: conversation.id, sender: "team", channel: "sms", externalSid: sent.sid,
                body: input.sms.body + (input.sms.includeOptOutLine === false ? "" : "\nReply STOP to opt out or HELP for help.") },
            });
            await prisma.bookingConversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date() } });
          } catch (error) { console.error("SMS sent but booking chat history failed:", error); }
        }
      } else {
        const reason = ("reason" in sent && sent.reason) || "twilio_error";
        await finish(got.id, "failed", reason, null);
        result.sms = { status: "failed", reason };
      }
    }
  }

  // ---- Email ----
  const emailKey = `${input.key}:email`;
  const token = preferenceToken(consent.phone, email);
  const rendered = input.email_ ? renderEmail({ ...input.email_.content, preferencesUrl: token ? `${getPublicSiteUrl()}/preferences?token=${encodeURIComponent(token)}` : null }) : null;
  const emailBase = { ...common, channel: "email" as const, recipient: email, subject: input.email_?.subject || null, payload: rendered && input.email_ ? { subject: input.email_.subject, html: rendered.html, text: rendered.text } : null };
  if (!input.email_ || !rendered) {
    result.email = { status: "skipped", reason: "no_message" };
  } else if (!wanted.has("email")) {
    result.email = { status: "skipped", reason: "not_requested" };
  } else if (!email) {
    result.email = { status: "skipped", reason: "invalid_email" };
    await recordSkip(emailKey, emailBase, "invalid_email");
  } else {
    const got = await claim(emailKey, emailBase, Boolean(input.retry));
    if (!got.ok) {
      result.email = { status: "duplicate", reason: got.existing?.status || "exists" };
    } else {
      const sent = await sendTransactionalEmail({ to: email, subject: input.email_.subject, html: rendered.html, text: rendered.text });
      if (sent.sent) {
        await finish(got.id, "sent", null, sent.id);
        result.email = { status: "sent", id: sent.id };
      } else {
        await finish(got.id, sent.reason === "suppressed" || sent.reason === "invalid_email" ? "skipped" : "failed", sent.reason, null);
        result.email = { status: "failed", reason: sent.reason };
      }
    }
  }

  result.delivered = result.sms.status === "sent" || result.email.status === "sent"
    || result.sms.status === "duplicate" || result.email.status === "duplicate";
  const attempted = [result.sms, result.email].some((r) => r.status !== "skipped" || (r.reason && !["no_message", "not_requested", "no_longer_valid"].includes(r.reason)));
  if (!result.delivered && attempted && !input.manual) {
    await alertOwner(
      `⚠️ Couldn't reach ${input.customerName || "a customer"} — ${NOTIFICATION_LABELS[input.type]}\n` +
      `Text: ${reasonText(result.sms.reason) || result.sms.status} · Email: ${reasonText(result.email.reason) || result.email.status}\n` +
      `Please call them. ${getPublicSiteUrl()}/owner/notifications`,
    );
  }
  return result;
}

/** Re-send failed notifications that hit a temporary problem (used by cron). */
export async function retryTemporaryFailures(limit = 10) {
  await ensureNotifySchema();
  const rows = await prisma.$queryRaw<{ id: string; dedupeKey: string; channel: Channel; recipient: string | null; payload: { subject?: string; html?: string; text?: string; body?: string; includeOptOutLine?: boolean; legacy?: { consent: boolean; at: string } | null } | null }[]>`
    SELECT "id","dedupeKey","channel","recipient","payload" FROM "NotificationLog"
    WHERE "status"='failed' AND "reason" IN ('temporary_failure','not_configured','twilio_error') AND "attempts" < 3
      AND "createdAt" > CURRENT_TIMESTAMP - INTERVAL '24 hours' AND "updatedAt" < CURRENT_TIMESTAMP - INTERVAL '10 minutes'
    ORDER BY "updatedAt" ASC LIMIT ${limit}::int`;
  let resent = 0;
  for (const row of rows) {
    const reclaimed = await prisma.$queryRaw<{ id: string }[]>`
      UPDATE "NotificationLog" SET "status"='sending',"attempts"="attempts"+1,"updatedAt"=CURRENT_TIMESTAMP
      WHERE "id"=${row.id} AND "status"='failed' RETURNING "id"`;
    if (!reclaimed[0] || !row.recipient || !row.payload) continue;
    if (row.channel === "email" && row.payload.html && row.payload.subject) {
      const sent = await sendTransactionalEmail({ to: row.recipient, subject: row.payload.subject, html: row.payload.html, text: row.payload.text || "" });
      await finish(row.id, sent.sent ? "sent" : "failed", sent.sent ? null : sent.reason, sent.sent ? sent.id : null);
      if (sent.sent) resent++;
    } else if (row.channel === "sms" && row.payload.body) {
      // Consent is checked again: a STOP received since the first try wins.
      const consent = await smsConsentStatus(row.recipient, row.payload.legacy || null);
      if (!consent.eligible) { await finish(row.id, "skipped", consent.reason, null); continue; }
      const sent = await sendCustomerSmsWithHistory({ to: row.recipient, body: row.payload.body, includeOptOutLine: row.payload.includeOptOutLine });
      const sid = sent.sent && "sid" in sent ? sent.sid || null : null;
      await finish(row.id, sid ? "sent" : "failed", sid ? null : ("reason" in sent && sent.reason) || "twilio_error", sid);
      if (sid) resent++;
    }
  }
  return { checked: rows.length, resent };
}

/**
 * Owner "Retry" from the notification center. Only failed rows can be retried,
 * the row is claimed atomically (no double sends from two clicks), and texts
 * re-check consent first, so a retry can never bypass an opt-out.
 */
export async function retryNotification(id: string, actorId: string | null) {
  await ensureNotifySchema();
  const rows = await prisma.$queryRaw<{ id: string; channel: Channel; recipient: string | null; status: string; payload: { subject?: string; html?: string; text?: string; body?: string; includeOptOutLine?: boolean; legacy?: { consent: boolean; at: string } | null } | null }[]>`
    SELECT "id","channel","recipient","status","payload" FROM "NotificationLog" WHERE "id"=${id}`;
  const row = rows[0];
  if (!row) return { ok: false as const, error: "Notification not found." };
  if (row.status !== "failed") return { ok: false as const, error: "Only failed notifications can be retried." };
  if (!row.recipient || !row.payload) return { ok: false as const, error: "This notification can't be retried. Send a new one from the booking." };
  if (row.channel === "sms") {
    const consent = await smsConsentStatus(row.recipient, row.payload.legacy || null);
    if (!consent.eligible) return { ok: false as const, error: `Can't text this customer: ${reasonText(consent.reason)}.` };
  }
  const claimed = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "NotificationLog" SET "status"='sending',"attempts"="attempts"+1,"updatedAt"=CURRENT_TIMESTAMP,"manual"=true,"actorId"=${actorId}
    WHERE "id"=${id} AND "status"='failed' RETURNING "id"`;
  if (!claimed[0]) return { ok: false as const, error: "Already being retried." };
  if (row.channel === "email" && row.payload.html && row.payload.subject) {
    const sent = await sendTransactionalEmail({ to: row.recipient, subject: row.payload.subject, html: row.payload.html, text: row.payload.text || "" });
    await finish(id, sent.sent ? "sent" : "failed", sent.sent ? null : sent.reason, sent.sent ? sent.id : null);
    return sent.sent ? { ok: true as const } : { ok: false as const, error: reasonText(sent.reason) };
  }
  if (row.channel === "sms" && row.payload.body) {
    const sent = await sendCustomerSmsWithHistory({ to: row.recipient, body: row.payload.body, includeOptOutLine: row.payload.includeOptOutLine });
    const sid = sent.sent && "sid" in sent ? sent.sid || null : null;
    const reason = sid ? null : ("reason" in sent && sent.reason) || "twilio_error";
    await finish(id, sid ? "sent" : "failed", reason, sid);
    return sid ? { ok: true as const } : { ok: false as const, error: reasonText(reason) };
  }
  await finish(id, "failed", "missing_payload", null);
  return { ok: false as const, error: "Nothing to resend." };
}
