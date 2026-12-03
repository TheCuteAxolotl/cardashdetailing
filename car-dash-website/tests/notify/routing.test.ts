import assert from "node:assert/strict";
import { prisma, bookings, siteMap } from "./stubs/prisma";
import { smsCalls, smsMode } from "./stubs/sms";
import { mail, mailMode } from "./stubs/owneremail";
import { recordConsentEvent, smsConsentStatus, legacyBookingConsent, SMS_DISCLOSURE_VERSION, preferenceToken, readPreferenceToken } from "@/lib/notify/consent";
import { notifyCustomer, retryNotification } from "@/lib/notify/notify";
import { notifyBooking } from "@/lib/notify/booking-notices";
import { ensureNotifySchema } from "@/lib/notify/schema";
import { suppressEmail } from "@/lib/notify/email";

const alerts: string[] = [];
(globalThis as any).fetch = async (_u: string, init: any) => { alerts.push(JSON.parse(init.body).content); return new Response("ok"); };
process.env.DISCORD_WEBHOOK_URL = "https://discord.test/hook";
process.env.NEXTAUTH_SECRET = "test-secret";

let passed = 0;
async function t(name: string, fn: () => Promise<void>) {
  const s = smsCalls.length, m = mail.length, a = alerts.length;
  try { await fn(); passed++; console.log("  ✓", name); }
  catch (e) { console.log("  ✗", name, "\n   ", (e as Error).message); process.exitCode = 1; }
  void s; void m; void a;
}
let n = 0;
function booking(over: any = {}) {
  n++;
  const b = { id: "b" + n, status: "confirmed", customerName: "Test Customer", customerPhone: `(630) 555-01${String(n).padStart(2, "0")}`, customerEmail: `cust${n}@example.com`,
    serviceName: "Full Detail", preferredDate: "2026-12-05", preferredTime: "10:00", quotedPrice: 209, vehicleYear: "2021", vehicleMake: "Tesla", vehicleModel: "Model 3", vehicleTrim: null,
    notes: "Service address: 1 Main St, South Elgin, IL", userId: null, createdAt: new Date(Date.now() - 86400_000), ...over };
  bookings.set(b.id, b); return b;
}
const optIn = (phone: string, source: any = "website_booking_form") => recordConsentEvent({ phone, action: "opt_in", source, disclosureVersion: SMS_DISCLOSURE_VERSION });

(async () => {
  await ensureNotifySchema();
  console.log("Consent and routing");

  await t("Quote without SMS consent → email only", async () => {
    await recordConsentEvent({ phone: "6305550901", email: "q@example.com", action: "not_selected", source: "website_quote_form" });
    const before = smsCalls.length;
    const r = await notifyCustomer({ type: "quote_request_received", key: "q1", customerName: "Q", phone: "6305550901", email: "q@example.com",
      sms: { body: "hi" }, email_: { subject: "s", content: { preheader: "p", heading: "h", intro: "i" } } });
    assert.equal(r.sms.status, "skipped"); assert.equal(r.sms.reason, "sms_not_selected");
    assert.equal(r.email.status, "sent"); assert.equal(smsCalls.length, before);
  });

  await t("Booking without SMS consent → email only, no owner alert", async () => {
    const b = booking(); const a = alerts.length;
    await recordConsentEvent({ phone: b.customerPhone, action: "not_selected", source: "website_booking_form" });
    const r = await notifyBooking(b, "booking_request_received");
    assert.equal(r.sms.status, "skipped"); assert.equal(r.email.status, "sent"); assert.equal(alerts.length, a);
  });

  await t("Opted-in customer → SMS and email", async () => {
    const b = booking(); await optIn(b.customerPhone);
    const r = await notifyBooking(b, "booking_confirmed");
    assert.equal(r.sms.status, "sent"); assert.equal(r.email.status, "sent");
  });

  await t("Providing a phone number alone is not consent (historical customer, no record)", async () => {
    const b = booking({ notes: "Service address: x" });
    const s = await smsConsentStatus(b.customerPhone, legacyBookingConsent(b));
    assert.equal(s.state, "unknown"); assert.equal(s.eligible, false);
    const r = await notifyBooking(b, "booking_confirmed");
    assert.equal(r.sms.status, "skipped"); assert.equal(r.email.status, "sent");
  });

  await t("Older website booking with 'SMS consent: Yes' still counts", async () => {
    const b = booking({ notes: "SMS consent: Yes\nService address: x" });
    assert.equal((await smsConsentStatus(b.customerPhone, legacyBookingConsent(b))).eligible, true);
  });

  await t("Older staff-entered 'Yes' does NOT count as consent", async () => {
    const b = booking({ notes: "SMS consent: Yes\nSMS consent source: Manually booked by staff (appointment updates only)" });
    assert.equal(legacyBookingConsent(b), null);
    assert.equal((await smsConsentStatus(b.customerPhone, legacyBookingConsent(b))).eligible, false);
  });

  await t("STOP reply → opted out; email continues; owner manual text blocked", async () => {
    const b = booking(); await optIn(b.customerPhone);
    await recordConsentEvent({ phone: b.customerPhone, action: "opt_out", source: "sms_stop_keyword" });
    const r = await notifyBooking(b, "detailer_on_the_way", { manual: true, channels: ["sms", "email"], uniqueSuffix: "x1" });
    assert.equal(r.sms.status, "skipped"); assert.equal(r.sms.reason, "opted_out"); assert.equal(r.email.status, "sent");
  });

  await t("Legacy 'Yes' can never override a later STOP", async () => {
    const b = booking({ notes: "SMS consent: Yes", createdAt: new Date(Date.now() - 5 * 86400_000) });
    await recordConsentEvent({ phone: b.customerPhone, action: "opt_out", source: "sms_stop_keyword" });
    assert.equal((await smsConsentStatus(b.customerPhone, legacyBookingConsent(b))).state, "opted_out");
  });

  await t("Opted-out customer books again without ticking → still no texts", async () => {
    const b = booking(); await optIn(b.customerPhone);
    await recordConsentEvent({ phone: b.customerPhone, action: "opt_out", source: "sms_stop_keyword" });
    await recordConsentEvent({ phone: b.customerPhone, action: "not_selected", source: "website_booking_form" });
    assert.equal((await smsConsentStatus(b.customerPhone)).eligible, false);
  });

  await t("Opted-out customer gives a new valid opt-in → texts resume", async () => {
    const b = booking();
    await recordConsentEvent({ phone: b.customerPhone, action: "opt_out", source: "sms_stop_keyword" });
    await new Promise((r) => setTimeout(r, 20));
    await optIn(b.customerPhone);
    assert.equal((await smsConsentStatus(b.customerPhone)).eligible, true);
  });

  await t("Opt-in without a known disclosure version is rejected", async () => {
    await assert.rejects(() => recordConsentEvent({ phone: "6305559999", action: "opt_in", source: "website_booking_form", disclosureVersion: "made-up" }));
  });

  await t("Changed phone number has no consent of its own", async () => {
    const b = booking(); await optIn(b.customerPhone);
    const moved = { ...b, customerPhone: "(630) 555-7777" }; bookings.set(b.id, moved);
    const r = await notifyBooking(moved, "appointment_rescheduled", { uniqueSuffix: "phonechange" });
    assert.equal(r.sms.status, "skipped"); assert.equal(r.email.status, "sent");
  });

  await t("Number released after consent → not texted (reassigned-number protection)", async () => {
    const b = booking(); await optIn(b.customerPhone);
    siteMap.set("phone_released_at_+1" + b.customerPhone.replace(/\D/g, ""), String(Date.now() + 1000));
    const s = await smsConsentStatus(b.customerPhone);
    assert.equal(s.eligible, false); assert.equal(s.reason, "number_released");
  });

  await t("Invalid phone and invalid email are reported, owner alerted", async () => {
    const a = alerts.length;
    const r = await notifyCustomer({ type: "booking_confirmed", key: "bad1", customerName: "Bad Contact", phone: "123", email: "not-an-email",
      sms: { body: "x" }, email_: { subject: "s", content: { preheader: "p", heading: "h", intro: "i" } } });
    assert.equal(r.sms.reason, "invalid_phone"); assert.equal(r.email.reason, "invalid_email"); assert.equal(r.delivered, false);
    assert.equal(alerts.length, a + 1);
  });

  console.log("Failures, retries and duplicates");

  await t("SMS fails → email still sent, no owner alert", async () => {
    const b = booking(); await optIn(b.customerPhone); const a = alerts.length;
    smsMode.fail = true; const r = await notifyBooking(b, "booking_confirmed"); smsMode.fail = false;
    assert.equal(r.sms.status, "failed"); assert.equal(r.email.status, "sent"); assert.equal(alerts.length, a);
  });

  await t("Both channels fail → owner alerted", async () => {
    const b = booking(); await optIn(b.customerPhone); const a = alerts.length;
    smsMode.fail = true; mailMode.fail = 421;
    const r = await notifyBooking(b, "booking_confirmed");
    smsMode.fail = false; mailMode.fail = 0;
    assert.equal(r.delivered, false); assert.equal(alerts.length, a + 1);
  });

  await t("Permanent email rejection suppresses the address", async () => {
    const b = booking(); mailMode.fail = 550;
    const r1 = await notifyBooking(b, "booking_confirmed"); mailMode.fail = 0;
    assert.equal(r1.email.reason, "permanent_failure");
    const r2 = await notifyBooking(b, "appointment_cancelled", { uniqueSuffix: "s" });
    assert.notEqual(r2.email.status, "sent");
  });

  await t("Suppressed email is skipped", async () => {
    await suppressEmail("blocked@example.com", "test");
    const r = await notifyCustomer({ type: "invoice", key: "sup1", customerName: "S", email: "blocked@example.com", email_: { subject: "s", content: { preheader: "p", heading: "h", intro: "i" } } });
    assert.equal(r.email.reason, "suppressed");
  });

  await t("Reminder cron running twice sends once per channel", async () => {
    const b = booking(); await optIn(b.customerPhone);
    const s = smsCalls.length, m = mail.length;
    await notifyBooking(b, "appointment_reminder"); const r2 = await notifyBooking(b, "appointment_reminder");
    assert.equal(smsCalls.length, s + 1); assert.equal(mail.length, m + 1);
    assert.equal(r2.sms.status, "duplicate"); assert.equal(r2.email.status, "duplicate");
  });

  await t("Parallel runs (race) still send once", async () => {
    const b = booking(); await optIn(b.customerPhone);
    const s = smsCalls.length;
    await Promise.all([notifyBooking(b, "appointment_reminder"), notifyBooking(b, "appointment_reminder"), notifyBooking(b, "appointment_reminder")]);
    assert.equal(smsCalls.length, s + 1);
  });

  await t("Canceled before reminder → nothing sent", async () => {
    const b = booking(); await optIn(b.customerPhone);
    bookings.set(b.id, { ...b, status: "cancelled" });
    const r = await notifyBooking(b, "appointment_reminder");
    assert.equal(r.sms.status, "skipped"); assert.equal(r.email.status, "skipped"); assert.equal(r.sms.reason, "no_longer_valid");
  });

  await t("Rescheduled → old slot reminder blocked, new slot gets its own", async () => {
    const b = booking(); await optIn(b.customerPhone);
    const moved = { ...b, preferredDate: "2026-12-06", preferredTime: "13:00" }; bookings.set(b.id, moved);
    const old = await notifyBooking(b, "appointment_reminder");
    assert.equal(old.sms.reason, "no_longer_valid");
    const fresh = await notifyBooking(moved, "appointment_reminder");
    assert.equal(fresh.sms.status, "sent");
  });

  await t("Payment receipt webhook repeated → one receipt", async () => {
    const args = { type: "payment_receipt" as const, key: "payment_receipt:inv1:pay1", customerName: "P", email: "pay@example.com", email_: { subject: "s", content: { preheader: "p", heading: "h", intro: "i" } } };
    const m = mail.length; await notifyCustomer(args); await notifyCustomer(args); await notifyCustomer(args);
    assert.equal(mail.length, m + 1);
  });

  await t("Recurring plan reminder routes by consent too", async () => {
    const r = await notifyCustomer({ type: "recurring_reminder", key: "plan1:reminder:2026-12-10", customerName: "Plan", phone: "6305554444", email: "plan@example.com",
      sms: { body: "x" }, email_: { subject: "s", content: { preheader: "p", heading: "h", intro: "i" } } });
    assert.equal(r.sms.status, "skipped"); assert.equal(r.email.status, "sent");
  });

  await t("Owner retry: failed email resends; opted-out SMS retry refused", async () => {
    const b = booking(); await optIn(b.customerPhone);
    smsMode.fail = true; mailMode.fail = 421;
    await notifyBooking(b, "service_completed".replace("service_completed", "booking_confirmed") as any);
    smsMode.fail = false; mailMode.fail = 0;
    const rows = await prisma.$queryRaw`SELECT "id","channel" FROM "NotificationLog" WHERE "bookingId"=${b.id} AND "status"='failed'`;
    const emailRow = rows.find((r: any) => r.channel === "email"), smsRow = rows.find((r: any) => r.channel === "sms");
    assert.ok((await retryNotification(emailRow.id, "owner")).ok);
    assert.equal((await retryNotification(emailRow.id, "owner")).ok, false, "can't retry a sent row");
    await recordConsentEvent({ phone: b.customerPhone, action: "opt_out", source: "sms_stop_keyword" });
    const r = await retryNotification(smsRow.id, "owner");
    assert.equal(r.ok, false); assert.match(r.error || "", /opted out/i);
  });

  console.log("Audit and security");

  await t("Consent history is append-only (UPDATE/DELETE rejected)", async () => {
    await assert.rejects(() => prisma.$executeRaw`UPDATE "CommConsentEvent" SET "action"='opt_in'`);
    await assert.rejects(() => prisma.$executeRaw`DELETE FROM "CommConsentEvent"`);
  });

  await t("Preference link tokens are signed and tamper-proof", async () => {
    const tok = preferenceToken("6305551234", "a@b.com")!;
    assert.deepEqual(readPreferenceToken(tok), { phone: "+16305551234", email: "a@b.com" });
    const [p, s] = tok.split(".");
    const forged = Buffer.from(JSON.stringify({ p: "+16305550000", e: "", t: Date.now() })).toString("base64url") + "." + s;
    assert.equal(readPreferenceToken(forged), null); void p;
  });

  await t("Every email includes logo, contact info and preference link", async () => {
    const { renderEmail } = await import("@/lib/notify/templates");
    const { html, text } = renderEmail({ preheader: "p", heading: "Confirmed", intro: "i", rows: [{ label: "Service", value: "<b>x</b>" }], preferencesUrl: "https://x/prefs" });
    assert.match(html, /car-dash-logo\.png/); assert.match(html, /\(224\) 344-3451/); assert.match(html, /Text message preferences/);
    assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/, "user values are escaped"); assert.match(text, /Service: <b>x<\/b>/);
  });

  console.log(`\n${passed} passed`);
})();
