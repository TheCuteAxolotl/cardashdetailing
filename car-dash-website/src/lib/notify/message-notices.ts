import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getBookingChatUrl, ensureBookingChatSchema } from "@/lib/booking-chat";
import { getQuoteContact } from "@/lib/quote-sms";
import { legacyBookingConsent, smsConsentStatus, type SmsConsentStatus } from "@/lib/notify/consent";
import { mmsPhotoUrls } from "@/lib/message-photos";
import { getPublicSiteUrl } from "@/lib/twilio-sms";
import { notifyCustomer, type NotifyResult } from "@/lib/notify/notify";
import { ensureNotifySchema } from "@/lib/notify/schema";

/* ------------------------------------------------------------------ */
/* Secure links for quote conversations (guests have no login).        */
/* Same scheme as booking chat: HMAC of the thread id and the email.   */
/* ------------------------------------------------------------------ */

function secret() {
  return (process.env.NEXTAUTH_SECRET || process.env.JWT_SECRET || "").trim();
}

export function createQuoteChatKey(threadId: string, email: string) {
  const s = secret();
  if (!s || !email) return null;
  return createHmac("sha256", s).update(`quote-chat:${threadId}:${email.trim().toLowerCase()}`).digest("base64url");
}

export function verifyQuoteChatKey(threadId: string, email: string | null | undefined, candidate: string | null | undefined) {
  if (!email || !candidate) return false;
  const expected = createQuoteChatKey(threadId, email);
  if (!expected) return false;
  const a = Buffer.from(expected), b = Buffer.from(candidate.trim());
  return a.length === b.length && timingSafeEqual(a, b);
}

export function getQuoteChatUrl(threadId: string, email: string) {
  const key = createQuoteChatKey(threadId, email);
  const base = `${getPublicSiteUrl()}/quote-chat/${encodeURIComponent(threadId)}`;
  return key ? `${base}?key=${encodeURIComponent(key)}` : base;
}

/* ------------------------------------------------------------------ */
/* Notify a customer about a message the team sent from the dashboard. */
/* ------------------------------------------------------------------ */

function firstName(name: string | null | undefined) {
  const first = String(name || "").trim().split(/\s+/)[0];
  return first && first.length <= 40 ? first : "";
}

function senderLabel(name: string | null | undefined) {
  // Business or role names ("Car Dash Owner", "Admin") read badly as a first name.
  if (/car\s*dash|detailing|owner|admin|staff|team|manager/i.test(String(name || ""))) return "Car Dash Detailing";
  const first = firstName(name);
  return first ? `${first} at Car Dash Detailing` : "Car Dash Detailing";
}

const SMS_LIMIT = 1200;

export type TeamMessageNotice = {
  kind: "booking" | "quote" | "support";
  /** Booking id, quote thread id or support ticket id. */
  conversationId: string;
  /** The stored chat message (BookingMessage.id / QuoteMessage.id). Makes the notice idempotent. */
  messageId: string;
  body: string;
  photos?: string[];
  senderName?: string | null;
  actorId?: string | null;
  /** Limit channels, e.g. ["email"] when the reply was already texted. */
  channels?: ("sms" | "email")[];
};

export type TeamMessageResult = NotifyResult & { summary: string };

/**
 * Every message the owner or staff sends a customer from the dashboard goes through here:
 * - Text, when the customer has valid SMS consent (consent ledger; STOP always wins) —
 *   and then no email, unless the text fails.
 * - Otherwise email — the message, who sent it, the vehicle, and a secure button to read
 *   and reply on the website.
 * One notice per chat message (dedupe key = message id), so double clicks, retries and
 * page refreshes never send twice. The message itself stays in the existing conversation.
 */
export async function notifyTeamMessage(input: TeamMessageNotice): Promise<TeamMessageResult | null> {
  await Promise.all([ensureNotifySchema(), ensureBookingChatSchema()]);
  const text = input.body.trim() && input.body !== "Photo attachment" ? input.body.trim() : "";
  const photoCount = input.photos?.length || 0;
  const sender = senderLabel(input.senderName);
  const shown = text || `${photoCount} photo${photoCount === 1 ? "" : "s"}`;

  let customerName = "", phone: string | null = null, email: string | null = null, vehicle = "", topic = "", link = "";
  let legacy: { consent: boolean; at: Date | string | null } | null = null;
  let consent: SmsConsentStatus | undefined;
  let bookingId: string | null = null, quoteId: string | null = null;

  if (input.kind === "booking") {
    const booking = await prisma.booking.findUnique({
      where: { id: input.conversationId },
      select: { id: true, customerName: true, customerEmail: true, customerPhone: true, serviceName: true, notes: true, createdAt: true,
        vehicleYear: true, vehicleMake: true, vehicleModel: true, vehicleTrim: true, userId: true },
    });
    if (!booking) return null;
    bookingId = booking.id;
    customerName = booking.customerName;
    phone = booking.customerPhone;
    email = booking.customerEmail;
    vehicle = [booking.vehicleYear, booking.vehicleMake, booking.vehicleModel, booking.vehicleTrim].filter(Boolean).join(" ");
    topic = booking.serviceName;
    legacy = legacyBookingConsent(booking);
    link = getBookingChatUrl(booking.id, booking.customerEmail);
  } else if (input.kind === "support") {
    const ticket = await prisma.supportTicket.findUnique({ where: { id: input.conversationId }, select: { id: true, name: true, email: true, phone: true, subject: true } });
    if (!ticket) return null;
    customerName = ticket.name;
    phone = ticket.phone;
    email = ticket.email;
    topic = ticket.subject;
    // Support chats belong to a signed-in account; the link opens the chat after sign-in.
    link = `${getPublicSiteUrl()}/?support=${encodeURIComponent(ticket.id)}`;
  } else {
    const thread = await prisma.quoteThread.findUnique({
      where: { id: input.conversationId },
      select: { id: true, subject: true, guestVehicle: true, vehicle: { select: { year: true, make: true, model: true, trim: true } }, service: { select: { title: true } } },
    });
    const contact = await getQuoteContact(input.conversationId);
    if (!thread || !contact) return null;
    quoteId = thread.id;
    customerName = contact.name;
    phone = contact.phone;
    email = contact.email;
    consent = contact.consent;
    vehicle = thread.vehicle ? [thread.vehicle.year, thread.vehicle.make, thread.vehicle.model, thread.vehicle.trim].filter(Boolean).join(" ") : thread.guestVehicle || "";
    topic = thread.service?.title || thread.subject;
    link = email ? getQuoteChatUrl(thread.id, email) : `${getPublicSiteUrl()}/quote?thread=${encodeURIComponent(thread.id)}`;
  }

  // Consent is read once here and passed on, so photos are only prepared for MMS
  // when a text will actually be sent.
  consent ||= await smsConsentStatus(phone, legacy);
  const smsBody = `Car Dash Detailing — ${sender}: ${text || `sent you ${shown}.`}`.slice(0, SMS_LIMIT - 80) + `\nView or reply: ${link}`;
  const greeting = firstName(customerName);

  // One channel per customer: opted-in customers get a text only; everyone else gets
  // an email. If the text can't be sent, the email goes out instead so nobody is missed.
  const allowed = (c: "sms" | "email") => !input.channels || input.channels.includes(c);
  const primary: ("sms" | "email")[] = consent.eligible ? (allowed("sms") ? ["sms"] : []) : (allowed("email") ? ["email"] : []);
  const texting = primary.includes("sms");
  const mediaUrls = photoCount && texting ? await mmsPhotoUrls(input.photos || []).catch(() => []) : undefined;
  const send = (channels: ("sms" | "email")[], alertOnFailure: boolean) => notifyCustomer({
    type: "team_message",
    key: `team_message:${input.kind}:${input.messageId}`,
    messageRef: `${input.kind}:${input.messageId}`,
    customerName: customerName || "Customer",
    phone, email,
    consent,
    bookingId, quoteId,
    actorId: input.actorId || null,
    manual: true,
    alertOnFailure,
    skipChatHistory: true,
    channels,
    sms: { body: smsBody, includeOptOutLine: false, mediaUrls },
    email_: {
      subject: `New message from ${sender}`,
      content: {
        preheader: text ? text.slice(0, 110) : `${sender} sent you ${shown}.`,
        heading: "You have a new message",
        greeting: greeting ? `Hi ${greeting},` : "Hi,",
        intro: `${sender} sent you a message${topic ? ` about your ${input.kind === "quote" ? "quote" : input.kind === "support" ? "support request" : "booking"}` : ""}:`,
        quote: text || `Sent you ${shown}. Open the conversation to see ${photoCount === 1 ? "it" : "them"}.`,
        rows: [
          { label: "From", value: sender },
          { label: "Vehicle", value: vehicle },
          { label: input.kind === "quote" ? "Quote" : input.kind === "support" ? "Topic" : "Service", value: topic },
          ...(photoCount && text ? [{ label: "Photos", value: `${photoCount} attached — view them in the conversation` }] : []),
        ],
        button: { label: "View & reply", url: link },
        note: input.kind === "support"
          ? "Tap View & reply and sign in to answer in your support chat."
          : "Tap View & reply to answer on our website — no account or text messages needed. This link is private to you, so please don't share it.",
        reference: `#${input.conversationId.slice(-7).toUpperCase()}`,
        referenceLabel: input.kind === "quote" ? "Quote reference" : input.kind === "support" ? "Support reference" : "Booking reference",
      },
    },
  });

  // Owner alerts wait for the email fallback when a text fails.
  const result = await send(primary, !texting);
  // No text was attempted: report the consent reason (no consent, STOP, no mobile number).
  if (!consent.eligible && result.sms.status === "skipped") result.sms = { status: "skipped", reason: consent.reason };
  if (texting && result.sms.status === "failed" && email) {
    const fallback = await send(["email"], true);
    result.email = fallback.email;
    result.delivered = result.delivered || fallback.delivered;
  }

  // Keep the chat in sync: a texted reply is marked as SMS with its Twilio id, so the
  // unified timeline shows it once (history imports skip known ids).
  if (result.sms.status === "sent" && result.sms.id) {
    try {
      if (input.kind === "booking") {
        await prisma.bookingMessage.updateMany({ where: { id: input.messageId, externalSid: null }, data: { channel: "sms", externalSid: result.sms.id } });
      } else {
        await prisma.quoteMessage.updateMany({ where: { id: input.messageId, externalSid: null }, data: { externalSid: result.sms.id } });
      }
    } catch (error) { console.error("Text sent but chat message could not be linked:", error); }
  }

  return { ...result, summary: summarize(result) };
}

/** One-line result shown to the person who sent the message. */
export function summarize(result: NotifyResult) {
  if (result.sms.status === "sent" && result.email.reason === "not_requested") return "Text sent (customer opted in to texts, so no email).";
  if (result.sms.status === "duplicate" && result.email.reason === "not_requested") return "Text already sent.";
  const email = result.email.status === "sent" ? "Email sent"
    : result.email.status === "duplicate" ? "Email already sent"
    : result.email.status === "failed" ? (result.email.reason === "temporary_failure" || result.email.reason === "not_configured" ? "Email pending — will retry automatically" : "Email failed")
    : result.email.reason === "invalid_email" ? "No email address on file" : "Email not sent";
  const sms = result.sms.status === "sent" ? "text sent"
    : result.sms.status === "failed" ? "text failed"
    : result.sms.status === "duplicate" ? "text already sent"
    : result.sms.status === "skipped" && result.sms.reason === "not_requested" && result.consent.eligible ? "text not sent"
    : result.sms.reason === "not_requested" && !result.consent.eligible ? "no text (customer hasn't agreed to texts)"
    : result.sms.reason === "not_requested" ? "text not selected"
    : result.sms.reason === "opted_out" ? "no text (customer replied STOP)"
    : result.sms.reason === "invalid_phone" ? "no text (no mobile number)"
    : "no text (customer hasn't agreed to texts)";
  return `${email} · ${sms}.`;
}

/* ------------------------------------------------------------------ */
/* Delivery status per chat message, for the dashboard.                */
/* ------------------------------------------------------------------ */

export type MessageDelivery = {
  email?: { state: string; detail: string | null; at: string | null; recipient: string | null };
  sms?: { state: string; detail: string | null };
};

type Row = { messageRef: string; channel: string; status: string; reason: string | null; delivery: string | null; deliveryDetail: string | null; deliveryAt: Date | null; recipient: string | null; attempts: number };

export function emailState(row: Pick<Row, "status" | "reason" | "delivery" | "attempts">) {
  if (row.delivery) return row.delivery;
  if (row.status === "sending") return "pending";
  if (row.status === "sent") return "sent";
  if (row.status === "skipped") return "not_sent";
  return "failed";
}

export async function messageDeliveries(refs: string[]): Promise<Record<string, MessageDelivery>> {
  const unique = [...new Set(refs.filter(Boolean))].slice(0, 500);
  if (!unique.length) return {};
  await ensureNotifySchema();
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT "messageRef","channel","status","reason","delivery","deliveryDetail","deliveryAt","recipient","attempts"
    FROM "NotificationLog" WHERE "messageRef" = ANY(${unique}::text[])`;
  const out: Record<string, MessageDelivery> = {};
  for (const row of rows) {
    const entry = (out[row.messageRef] ||= {});
    if (row.channel === "email") {
      entry.email = { state: emailState(row), detail: row.deliveryDetail || row.reason, at: row.deliveryAt ? new Date(row.deliveryAt).toISOString() : null, recipient: row.recipient };
    } else {
      entry.sms = { state: row.status === "skipped" ? "not_sent" : row.status === "sending" ? "pending" : row.status, detail: row.reason };
    }
  }
  return out;
}
