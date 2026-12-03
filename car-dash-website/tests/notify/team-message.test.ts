import assert from "node:assert/strict";
import { prisma, bookings } from "./stubs/prisma";
import { smsCalls, smsMode } from "./stubs/sms";
import { mail, mailMode } from "./stubs/owneremail";
import { recordConsentEvent, SMS_DISCLOSURE_VERSION } from "@/lib/notify/consent";
import { retryTemporaryFailures } from "@/lib/notify/notify";
import { ensureNotifySchema } from "@/lib/notify/schema";
import { isEmailSuppressed } from "@/lib/notify/email";
import { notifyTeamMessage, messageDeliveries, verifyQuoteChatKey, createQuoteChatKey } from "@/lib/notify/message-notices";
import { parseDeliveryReport, applyDeliveryReport } from "@/lib/notify/bounces";

/* In-memory stand-ins for the chat tables (the notification tables are real Postgres). */
const quotes = new Map<string, any>(), quoteMsgs: any[] = [], tickets = new Map<string, any>();
const chatUpdates: any[] = [], chatUpserts: any[] = [];
prisma.quoteThread = { findUnique: async ({ where }: any) => quotes.get(where.id) || null };
prisma.quoteMessage = {
  findFirst: async ({ where }: any) => quoteMsgs.find((m) => m.threadId === where.threadId && m.sender === where.sender && m.body.startsWith(where.body?.startsWith || "")) || null,
  updateMany: async (q: any) => { chatUpdates.push({ table: "quote", ...q }); return { count: 1 }; },
};
prisma.supportTicket = { findUnique: async ({ where }: any) => tickets.get(where.id) || null };
prisma.bookingMessage = { upsert: async (q: any) => { chatUpserts.push(q); return {}; }, updateMany: async (q: any) => { chatUpdates.push({ table: "booking", ...q }); return { count: 1 }; } };

const alerts: string[] = [];
(globalThis as any).fetch = async (_u: string, init: any) => { alerts.push(JSON.parse(init.body).content); return new Response("ok"); };
process.env.DISCORD_WEBHOOK_URL = "https://discord.test/hook";
process.env.NEXTAUTH_SECRET = "test-secret";

let passed = 0, failed = 0;
async function t(name: string, fn: () => Promise<void>) {
  try { await fn(); passed++; console.log("  ✓", name); }
  catch (e) { failed++; console.log("  ✗", name, "\n   ", (e as Error).stack?.split("\n").slice(0, 3).join("\n    ")); process.exitCode = 1; }
}
let n = 0;
const uid = (p: string) => `${p}${Date.now().toString(36)}${++n}`;
function booking(over: any = {}) {
  const b = { id: uid("bk"), status: "confirmed", customerName: "Maria Lopez", customerPhone: `(630) 555-${String(1000 + n).slice(-4)}`, customerEmail: `maria${n}@example.com`,
    serviceName: "Full Detail", preferredDate: "2026-12-21", preferredTime: "9:00 AM", quotedPrice: 209, vehicleYear: "2021", vehicleMake: "Tesla", vehicleModel: "Model 3", vehicleTrim: "AWD",
    notes: "Service address: 1 Main St", userId: null, createdAt: new Date(Date.now() - 86400_000), ...over };
  bookings.set(b.id, b); return b;
}
function quote(over: any = {}) {
  const q = { id: uid("qt"), subject: "Interior detail quote", guestName: "Sam Guest", guestEmail: `sam${n}@example.com`, guestPhone: `+1630555${String(2000 + n).slice(-4)}`,
    guestVehicle: "2019 Honda CR-V", vehicle: null, service: { title: "Interior Detail" }, user: null, userId: null, createdAt: new Date(Date.now() - 3600_000), ...over };
  quotes.set(q.id, q); return q;
}
const optIn = (phone: string) => recordConsentEvent({ phone, action: "opt_in", source: "website_booking_form", disclosureVersion: SMS_DISCLOSURE_VERSION });
const sql = (q: string) => prisma.$executeRawUnsafe(q);
const row = async (ref: string, channel: string) => (await prisma.$queryRaw`SELECT * FROM "NotificationLog" WHERE "messageRef"=${ref} AND "channel"=${channel}`)[0];

(async () => {
  await ensureNotifySchema();
  console.log("Team messages from the dashboard");

  await t("Booking, NO SMS consent → email with message, sender, vehicle and secure link; no text", async () => {
    const b = booking(); const m0 = mail.length, s0 = smsCalls.length, a0 = alerts.length;
    const r = await notifyTeamMessage({ kind: "booking", conversationId: b.id, messageId: uid("m"), body: "We can come at 9 instead of 10 — does that work?", senderName: "Brandon Smith", actorId: "u1" });
    assert.equal(r!.email.status, "sent"); assert.equal(r!.sms.status, "skipped"); assert.equal(r!.sms.reason, "no_consent_record");
    assert.equal(smsCalls.length, s0); assert.equal(mail.length, m0 + 1); assert.equal(alerts.length, a0);
    const e = mail.at(-1)!;
    assert.equal(e.to, b.customerEmail); assert.match(e.subject, /New message from Brandon at Car Dash Detailing/);
    assert.match(e.html!, /We can come at 9 instead of 10/); assert.match(e.html!, /2021 Tesla Model 3 AWD/); assert.match(e.html!, /Brandon at Car Dash Detailing/);
    assert.match(e.html!, new RegExp(`/booking-chat/${b.id}`)); assert.match(e.text!, /> We can come at 9/);
    assert.match(e.messageId!, /^<notify-[a-f0-9-]+@cardashdetailing\.com>$/); assert.equal(e.dsn.notify.join(","), "success,failure,delay");
    assert.match(r!.summary, /Email sent · no text/);
  });

  await t("Booking WITH SMS consent → text only, NO email; chat message marked as SMS, not duplicated", async () => {
    const b = booking(); await optIn(b.customerPhone); const mid = uid("m"); const u0 = chatUpserts.length; const m0 = mail.length;
    const r = await notifyTeamMessage({ kind: "booking", conversationId: b.id, messageId: mid, body: "Running 10 minutes late, sorry!", senderName: "Owner" });
    assert.equal(r!.sms.status, "sent"); assert.equal(r!.email.status, "skipped"); assert.equal(r!.email.reason, "not_requested"); assert.equal(mail.length, m0, "no email");
    assert.match(r!.summary, /Text sent \(customer opted in to texts, so no email\)/);
    assert.match(smsCalls.at(-1)!.body, /Running 10 minutes late, sorry!/); assert.match(smsCalls.at(-1)!.body, /View or reply: https:\/\/cardashdetailing\.com\/booking-chat\//);
    assert.equal(chatUpserts.length, u0, "no second chat copy"); assert.equal(chatUpdates.at(-1).where.id, mid); assert.equal(chatUpdates.at(-1).data.channel, "sms");
  });

  await t("Same message sent twice (double click / retry) → only one email and one text", async () => {
    const b = booking(); await optIn(b.customerPhone); const mid = uid("m");
    await notifyTeamMessage({ kind: "booking", conversationId: b.id, messageId: mid, body: "Hi" });
    const m0 = mail.length, s0 = smsCalls.length;
    const r = await notifyTeamMessage({ kind: "booking", conversationId: b.id, messageId: mid, body: "Hi" });
    assert.equal(r!.sms.status, "duplicate"); assert.equal(mail.length, m0); assert.equal(smsCalls.length, s0);
    const c = booking(); const mid2 = uid("m");
    await notifyTeamMessage({ kind: "booking", conversationId: c.id, messageId: mid2, body: "Hi" });
    const r2 = await notifyTeamMessage({ kind: "booking", conversationId: c.id, messageId: mid2, body: "Hi" });
    assert.equal(r2!.email.status, "duplicate"); assert.equal(mail.length, m0 + 1);
  });

  await t("Guest quote, customer chose no texts → email only, with private quote-chat link that verifies", async () => {
    const q = quote(); await recordConsentEvent({ phone: q.guestPhone, action: "not_selected", source: "website_quote_form" });
    const s0 = smsCalls.length;
    const r = await notifyTeamMessage({ kind: "quote", conversationId: q.id, messageId: uid("m"), body: "Can you send a photo of the back seat?", senderName: "Brandon" });
    assert.equal(r!.email.status, "sent"); assert.equal(r!.sms.reason, "sms_not_selected"); assert.equal(smsCalls.length, s0);
    const link = mail.at(-1)!.html!.match(/https:\/\/cardashdetailing\.com\/quote-chat\/[^"]+/)![0].replace(/&amp;/g, "&");
    const key = decodeURIComponent(new URL(link).searchParams.get("key")!);
    assert.ok(verifyQuoteChatKey(q.id, q.guestEmail, key)); assert.ok(!verifyQuoteChatKey(q.id, "other@example.com", key)); assert.ok(!verifyQuoteChatKey(q.id, q.guestEmail, key + "x"));
    assert.match(mail.at(-1)!.html!, /2019 Honda CR-V/); assert.match(mail.at(-1)!.html!, /Quote reference/);
  });

  await t("Quote with legacy 'consent: Yes' but later STOP → no text, email still sent", async () => {
    const q = quote(); quoteMsgs.push({ threadId: q.id, sender: "system", body: `SMS contact: ${q.guestPhone} · consent: Yes` });
    await recordConsentEvent({ phone: q.guestPhone, action: "opt_out", source: "sms_stop_keyword" });
    const r = await notifyTeamMessage({ kind: "quote", conversationId: q.id, messageId: uid("m"), body: "Following up" });
    assert.equal(r!.sms.status, "skipped"); assert.equal(r!.sms.reason, "opted_out"); assert.equal(r!.email.status, "sent");
  });

  await t("Quote with valid consent → text only, no email", async () => {
    const q = quote(); quoteMsgs.push({ threadId: q.id, sender: "system", body: `SMS contact: ${q.guestPhone} · consent: Yes` }); const m0 = mail.length;
    const r = await notifyTeamMessage({ kind: "quote", conversationId: q.id, messageId: uid("m"), body: "Your quote is $180" });
    assert.equal(r!.sms.status, "sent"); assert.equal(r!.email.reason, "not_requested"); assert.equal(mail.length, m0); assert.equal(chatUpdates.at(-1).table, "quote");
  });

  await t("SMS-inbox reply already texted: opted-in → no email; not opted in → email", async () => {
    const q = quote(); quoteMsgs.push({ threadId: q.id, sender: "system", body: `SMS contact: ${q.guestPhone} · consent: Yes` });
    const s0 = smsCalls.length, m0 = mail.length;
    const r = await notifyTeamMessage({ kind: "quote", conversationId: q.id, messageId: uid("m"), body: "Texted reply", channels: ["email"] });
    assert.equal(r!.email.reason, "not_requested"); assert.equal(smsCalls.length, s0); assert.equal(mail.length, m0);
    const q2 = quote();
    const r2 = await notifyTeamMessage({ kind: "quote", conversationId: q2.id, messageId: uid("m"), body: "Texted reply", channels: ["email"] });
    assert.equal(r2!.email.status, "sent"); assert.equal(smsCalls.length, s0);
  });

  await t("Photo-only message → email explains photos are waiting in the conversation", async () => {
    const b = booking();
    await notifyTeamMessage({ kind: "booking", conversationId: b.id, messageId: uid("m"), body: "Photo attachment", photos: ["data:image/jpeg;base64,AA", "data:image/jpeg;base64,BB"] });
    assert.match(mail.at(-1)!.html!, /Sent you 2 photos/);
  });

  await t("Support chat reply → email with link that opens the support chat", async () => {
    const id = uid("tk"); tickets.set(id, { id, name: "Pat", email: "pat@example.com", phone: null, subject: "Gift card question" });
    const r = await notifyTeamMessage({ kind: "support", conversationId: id, messageId: uid("m"), body: "Yes, gift cards never expire." });
    assert.equal(r!.email.status, "sent"); assert.match(mail.at(-1)!.html!, new RegExp(`\\?support=${id}`)); assert.match(mail.at(-1)!.html!, /Support reference/);
  });

  console.log("Delivery status, retries and alerts");

  await t("Temporary Gmail failure → Pending, no alert yet; retried; after 3 tries → Failed + owner alert", async () => {
    const b = booking(); const mid = uid("m"); const ref = `booking:${mid}`; const a0 = alerts.length;
    mailMode.fail = 421;
    const r = await notifyTeamMessage({ kind: "booking", conversationId: b.id, messageId: mid, body: "Temp fail test" });
    assert.equal(r!.email.status, "failed"); assert.match(r!.summary, /Email pending — will retry automatically/);
    assert.equal((await row(ref, "email")).delivery, "pending"); assert.equal(alerts.length, a0, "no alert while a retry is pending");
    for (let i = 2; i <= 3; i++) {
      await sql(`UPDATE "NotificationLog" SET "updatedAt" = "updatedAt" - INTERVAL '6 minutes' WHERE "messageRef"='${ref}'`);
      await retryTemporaryFailures();
      const x = await row(ref, "email"); assert.equal(x.attempts, i);
      assert.equal(x.delivery, i < 3 ? "pending" : "failed");
    }
    assert.equal(alerts.length, a0 + 1); assert.match(alerts.at(-1)!, /could not be delivered by email after 3 tries/);
    mailMode.fail = 0;
  });

  await t("Temporary failure, then retry succeeds → Sent", async () => {
    const b = booking(); const mid = uid("m"); const ref = `booking:${mid}`;
    mailMode.fail = 451; await notifyTeamMessage({ kind: "booking", conversationId: b.id, messageId: mid, body: "Retry ok" }); mailMode.fail = 0;
    await sql(`UPDATE "NotificationLog" SET "updatedAt" = "updatedAt" - INTERVAL '6 minutes' WHERE "messageRef"='${ref}'`);
    await retryTemporaryFailures();
    const x = await row(ref, "email"); assert.equal(x.status, "sent"); assert.equal(x.delivery, "sent");
  });

  await t("Permanent rejection (550) → Failed, address paused, owner alerted right away", async () => {
    const b = booking(); const a0 = alerts.length; const mid = uid("m");
    mailMode.fail = 550; const r = await notifyTeamMessage({ kind: "booking", conversationId: b.id, messageId: mid, body: "Hard fail" }); mailMode.fail = 0;
    assert.equal(r!.email.reason, "permanent_failure"); assert.equal((await row(`booking:${mid}`, "email")).delivery, "failed");
    assert.ok(await isEmailSuppressed(b.customerEmail)); assert.equal(alerts.length, a0 + 1);
  });

  await t("Opted-in customer but the text fails → email sent instead, no owner alert", async () => {
    const b = booking(); await optIn(b.customerPhone); const a0 = alerts.length, m0 = mail.length;
    smsMode.fail = true; const r = await notifyTeamMessage({ kind: "booking", conversationId: b.id, messageId: uid("m"), body: "sms fail" }); smsMode.fail = false;
    assert.equal(r!.sms.status, "failed"); assert.equal(r!.email.status, "sent"); assert.equal(mail.length, m0 + 1); assert.equal(alerts.length, a0);
    assert.match(r!.summary, /Email sent · text failed/);
  });

  await t("Delivery report 'delivered' → status Delivered", async () => {
    const b = booking(); const mid = uid("m");
    const r = await notifyTeamMessage({ kind: "booking", conversationId: b.id, messageId: mid, body: "DSN test" });
    const logId = r!.email.logId!;
    const raw = `From: Mail Delivery Subsystem <mailer-daemon@googlemail.com>\r\nSubject: Delivery Status Notification (Success)\r\nContent-Type: multipart/report; report-type=delivery-status\r\n\r\nReporting-MTA: dns; googlemail.com\r\nOriginal-Envelope-Id: ${logId}\r\n\r\nFinal-Recipient: rfc822; ${b.customerEmail}\r\nAction: delivered\r\nStatus: 2.0.0\r\n\r\nMessage-ID: <notify-${logId}@cardashdetailing.com>\r\n`;
    const parsed = parseDeliveryReport(raw); assert.equal(parsed.logId, logId);
    assert.equal((await applyDeliveryReport(parsed)).delivered, 1);
    const d = await messageDeliveries([`booking:${mid}`]); assert.equal(d[`booking:${mid}`].email!.state, "delivered");
  });

  await t("Gmail undeliverable notice → status Bounced, address paused", async () => {
    const b = booking(); const mid = uid("m");
    const r = await notifyTeamMessage({ kind: "booking", conversationId: b.id, messageId: mid, body: "Bounce test" });
    const raw = `From: Mail Delivery Subsystem <mailer-daemon@googlemail.com>\r\nX-Failed-Recipients: ${b.customerEmail}\r\nSubject: Delivery Status Notification (Failure)\r\n\r\nReporting-MTA: dns; googlemail.com\r\n\r\nFinal-Recipient: rfc822; ${b.customerEmail}\r\nAction: failed\r\nStatus: 5.1.1\r\nDiagnostic-Code: smtp; 550-5.1.1 The email account that you tried to reach does not exist.\r\n\r\nMessage-ID: <notify-${r!.email.logId}@cardashdetailing.com>\r\n`;
    const res = await applyDeliveryReport(parseDeliveryReport(raw));
    assert.equal(res.bounced.length, 1); const x = await row(`booking:${mid}`, "email");
    assert.equal(x.delivery, "bounced"); assert.match(x.deliveryDetail, /does not exist/); assert.ok(await isEmailSuppressed(b.customerEmail));
    // A late "delivered" report can't undo a bounce.
    await applyDeliveryReport({ logId: r!.email.logId!, recipients: [{ email: b.customerEmail, action: "delivered", status: "2.0.0", diagnostic: "" }], failedRecipients: [] });
    assert.equal((await row(`booking:${mid}`, "email")).delivery, "bounced");
  });

  await t("Customer with no email and no consent → nothing deliverable → owner alerted", async () => {
    const id = uid("tk"); tickets.set(id, { id, name: "No Contact", email: null, phone: null, subject: "x" }); const a0 = alerts.length;
    const r = await notifyTeamMessage({ kind: "support", conversationId: id, messageId: uid("m"), body: "hello" });
    assert.equal(r!.email.reason, "invalid_email"); assert.equal(alerts.length, a0 + 1);
  });

  await t("Quote chat key needs the server secret and the exact email", async () => {
    assert.ok(createQuoteChatKey("abc", "A@Example.com")); assert.ok(verifyQuoteChatKey("abc", "a@example.com", createQuoteChatKey("abc", "A@Example.com")));
    assert.ok(!verifyQuoteChatKey("abd", "a@example.com", createQuoteChatKey("abc", "a@example.com")));
  });

  console.log(`\n${passed} passed, ${failed} failed`);
})();
