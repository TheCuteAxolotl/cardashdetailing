import assert from "node:assert/strict";
import { prisma, bookings, siteMap } from "./stubs/prisma";
import { smsCalls, smsMode } from "./stubs/sms";
import { mail } from "./stubs/owneremail";
import { recordConsentEvent, SMS_DISCLOSURE_VERSION } from "@/lib/notify/consent";
import { retryTemporaryFailures } from "@/lib/notify/notify";
import { ensureNotifySchema } from "@/lib/notify/schema";
import { notifyBooking } from "@/lib/notify/booking-notices";
import { alertOwnerOnce, listOwnerAlerts, resolveOwnerAlert, setAutomaticReminders, remindersOffFor } from "@/lib/notify/owner-alerts";
import { notifyPlan, smsKey } from "@/lib/cash-plan-sms";

/* Extra stub surface used by these flows. Bookings also mirrored into Postgres for SQL joins. */
const sql = (q: string) => prisma.$executeRawUnsafe(q);
prisma.siteContent.findMany = async ({ where }: any) => [...siteMap.keys()].filter((k) => where.key.in.includes(k)).map((key) => ({ key }));
prisma.siteContent.deleteMany = async ({ where }: any) => { siteMap.delete(where.key); return { count: 1 }; };
prisma.siteContent.update = async ({ where, data }: any) => { siteMap.set(where.key, data.value); return {}; };
prisma.siteContent.updateMany = async ({ where, data }: any) => { if (siteMap.get(where.key) === where.value) { siteMap.set(where.key, data.value); return { count: 1 }; } return { count: 0 }; };
prisma.booking.findFirst = async () => null;
prisma.user = { findUnique: async () => null };

const alerts: string[] = [];
(globalThis as any).fetch = async (_u: string, init: any) => { alerts.push(JSON.parse(init.body).content); return new Response("ok"); };
process.env.DISCORD_WEBHOOK_URL = "https://discord.test/hook";

let passed = 0, failed = 0;
async function t(name: string, fn: () => Promise<void>) {
  try { await fn(); passed++; console.log("  ✓", name); }
  catch (e) { failed++; console.log("  ✗", name, "\n   ", (e as Error).stack?.split("\n").slice(0, 3).join("\n    ")); process.exitCode = 1; }
}
let n = 0;
async function booking(over: any = {}) {
  n++;
  const b = { id: `bk${n}x${Date.now().toString(36)}`, status: "confirmed", customerName: "Kevin Lazar", customerPhone: `+1224523${String(1000 + n).slice(-4)}`, customerEmail: "",
    serviceName: "Monthly plan · Maintenance detail", preferredDate: "2026-12-05", preferredTime: "2:00 PM", quotedPrice: 40, vehicleYear: "2026", vehicleMake: "Tesla",
    vehicleModel: "Cyber Truck", vehicleTrim: "", notes: "Booking source: SMS / website message\nSMS consent: No consent recorded from website booking flow", userId: null,
    createdAt: new Date(Date.now() - 86400_000), ...over };
  bookings.set(b.id, b);
  await sql(`INSERT INTO "Booking"("id","status") VALUES ('${b.id}','${b.status}') ON CONFLICT ("id") DO UPDATE SET "status"=EXCLUDED."status"`);
  return b;
}
async function setStatus(b: any, status: string) { b.status = status; await sql(`UPDATE "Booking" SET "status"='${status}' WHERE "id"='${b.id}'`); }
const alertRow = async (key: string) => (await prisma.$queryRaw`SELECT * FROM "OwnerAlert" WHERE "key"=${key}`)[0];

function plan(over: any = {}) {
  n++;
  const p: any = { id: `plan${n}x${Date.now().toString(36)}`, customer: "Kevin Lazar", cents: 4000, firstDue: "2026-12-05", ended: false, payments: [],
    schedule: { make: "Tesla", model: "Cyber Truck", year: "2026", phone: `+1224523${String(5000 + n).slice(-4)}`, ordinal: 1, weekday: 6, lead: 2, startMonth: "2026-12", enabledAt: "2026-11-09T02:08:31.408Z" }, ...over };
  siteMap.set("owner:cash-maintenance:" + p.id, JSON.stringify(p));
  return p;
}
async function planBooking(p: any, month: string, status = "confirmed") {
  const b = await booking({ id: `monthly-${p.id}-${month}`, status, preferredTime: null, customerPhone: p.schedule.phone });
  return b;
}

(async () => {
  await ensureNotifySchema();
  await sql(`CREATE TABLE IF NOT EXISTS "Booking" ("id" TEXT PRIMARY KEY, "status" TEXT)`);

  console.log("Appointment reminders: customer with no SMS consent and no email");
  await t("Cron runs every 5 minutes → Discord alerted ONCE per appointment reminder", async () => {
    const b = await booking(); const a0 = alerts.length;
    for (let i = 0; i < 6; i++) await notifyBooking(b, "appointment_reminder");
    assert.equal(alerts.length, a0 + 1, "exactly one Discord alert");
    assert.match(alerts.at(-1)!, /Couldn't reach Kevin Lazar — Appointment reminder/);
    const row = (await prisma.$queryRaw`SELECT * FROM "OwnerAlert" WHERE "bookingId"=${b.id}`)[0];
    assert.equal(row.occurrences, 6); assert.equal(row.status, "open");
    assert.equal(smsCalls.filter((c) => c.to === b.customerPhone).length, 0, "no text without consent");
  });

  await t("Mark as contacted → never comes back, even as cron keeps running", async () => {
    const b = await booking(); await notifyBooking(b, "appointment_reminder"); const a0 = alerts.length;
    const row = (await prisma.$queryRaw`SELECT * FROM "OwnerAlert" WHERE "bookingId"=${b.id}`)[0];
    assert.ok(await resolveOwnerAlert(row.id, "contacted", "Owner"));
    for (let i = 0; i < 4; i++) await notifyBooking(b, "appointment_reminder");
    assert.equal(alerts.length, a0); const after = (await prisma.$queryRaw`SELECT * FROM "OwnerAlert" WHERE "id"=${row.id}`)[0];
    assert.equal(after.status, "contacted"); assert.equal(after.resolvedBy, "Owner");
    assert.ok(!(await listOwnerAlerts("open")).some((a) => a.id === row.id));
    assert.equal(await resolveOwnerAlert(row.id, "dismissed", "Owner"), false, "already handled");
  });

  await t("Dismiss → never comes back", async () => {
    const b = await booking(); await notifyBooking(b, "appointment_reminder");
    const row = (await prisma.$queryRaw`SELECT * FROM "OwnerAlert" WHERE "bookingId"=${b.id}`)[0];
    await resolveOwnerAlert(row.id, "dismissed", null); const a0 = alerts.length;
    await notifyBooking(b, "appointment_reminder"); assert.equal(alerts.length, a0);
    assert.equal((await prisma.$queryRaw`SELECT "status" FROM "OwnerAlert" WHERE "id"=${row.id}`)[0].status, "dismissed");
  });

  await t("Rescheduled appointment is a new reminder → may alert once more (new slot)", async () => {
    const b = await booking(); await notifyBooking(b, "appointment_reminder"); const a0 = alerts.length;
    b.preferredTime = "3:00 PM"; await notifyBooking(b, "appointment_reminder"); await notifyBooking(b, "appointment_reminder");
    assert.equal(alerts.length, a0 + 1);
  });

  await t("Two cron runs at the same moment → still one Discord alert", async () => {
    const a0 = alerts.length; const key = `race-${Date.now()}`;
    await Promise.all([1, 2, 3].map(() => alertOwnerOnce({ key, kind: "test", title: "x", text: "race" })));
    assert.equal(alerts.length, a0 + 1); assert.equal((await alertRow(key)).occurrences, 3);
  });

  await t("Alerts for a canceled booking close themselves", async () => {
    const b = await booking(); await notifyBooking(b, "appointment_reminder");
    await setStatus(b, "cancelled");
    const open = await listOwnerAlerts("open"); assert.ok(!open.some((a) => a.bookingId === b.id));
    assert.equal((await prisma.$queryRaw`SELECT "status","resolution" FROM "OwnerAlert" WHERE "bookingId"=${b.id}`)[0].resolution, "booking_cancelled");
  });

  console.log("Per-appointment reminder switch");
  await t("Reminders OFF for one appointment → no reminder, no alert; manual send still possible", async () => {
    const b = await booking(); await setAutomaticReminders(b.id, false, "owner"); const a0 = alerts.length;
    assert.ok((await remindersOffFor([b.id])).has(b.id));
    const r = await notifyBooking(b, "appointment_reminder");
    assert.equal(r.sms.reason, "no_longer_valid"); assert.equal(alerts.length, a0);
    await setAutomaticReminders(b.id, true, "owner"); assert.ok(!(await remindersOffFor([b.id])).has(b.id));
  });

  await t("Eligible customer (SMS consent) still gets the reminder text normally", async () => {
    const b = await booking({ customerName: "Eligible Ella" });
    await recordConsentEvent({ phone: b.customerPhone, action: "opt_in", source: "website_booking_form", disclosureVersion: SMS_DISCLOSURE_VERSION });
    const a0 = alerts.length; const r = await notifyBooking(b, "appointment_reminder");
    assert.equal(r.sms.status, "sent"); assert.equal(alerts.length, a0);
  });

  await t("Customer with email but no consent → reminder by email, no text, no alert", async () => {
    const b = await booking({ customerEmail: "kevin@example.com" }); const a0 = alerts.length, m0 = mail.length;
    const r = await notifyBooking(b, "appointment_reminder");
    assert.equal(r.email.status, "sent"); assert.equal(r.sms.status, "skipped"); assert.equal(mail.length, m0 + 1); assert.equal(alerts.length, a0);
  });

  await t("Queued retry for a canceled booking is dropped, not sent", async () => {
    const b = await booking({ customerName: "Retry Ray" });
    await recordConsentEvent({ phone: b.customerPhone, action: "opt_in", source: "website_booking_form", disclosureVersion: SMS_DISCLOSURE_VERSION });
    smsMode.fail = true; await notifyBooking(b, "appointment_reminder"); smsMode.fail = false;
    await setStatus(b, "cancelled");
    await sql(`UPDATE "NotificationLog" SET "updatedAt"="updatedAt"-INTERVAL '6 minutes' WHERE "bookingId"='${b.id}'`);
    const s0 = smsCalls.length; await retryTemporaryFailures();
    assert.equal(smsCalls.length, s0);
    const row = (await prisma.$queryRaw`SELECT "status","reason" FROM "NotificationLog" WHERE "bookingId"=${b.id} AND "channel"='sms'`)[0];
    assert.equal(row.status, "skipped"); assert.equal(row.reason, "no_longer_valid");
  });

  console.log("Monthly plan reminders");
  await t("Kevin's case: plan booking for the month canceled (replaced by a hand-made one) → plan reminder not sent, no alert", async () => {
    const p = plan(); await planBooking(p, "2026-12", "cancelled"); const a0 = alerts.length;
    assert.equal(await notifyPlan(p, "reminder", "2026-12-05"), "superseded"); assert.equal(alerts.length, a0);
    assert.equal(await notifyPlan(p, "reminder", "2026-12-05"), "superseded");
  });

  await t("Plan customer unreachable → one alert, then marked unreachable (no hourly retries)", async () => {
    const p = plan(); await planBooking(p, "2026-12"); const a0 = alerts.length;
    assert.equal(await notifyPlan(p, "reminder", "2026-12-05"), "unreachable");
    for (let i = 0; i < 5; i++) assert.equal(await notifyPlan(p, "reminder", "2026-12-05"), "unreachable");
    assert.equal(alerts.length, a0 + 1);
  });

  await t("Old 'retry' value from before the fix → resolves to unreachable with at most one alert", async () => {
    const p = plan(); await planBooking(p, "2026-12"); siteMap.set(smsKey(p, "reminder", "2026-12-05"), "retry:1"); const a0 = alerts.length;
    for (let i = 0; i < 4; i++) await notifyPlan(p, "reminder", "2026-12-05");
    assert.ok(alerts.length <= a0 + 1); assert.equal(siteMap.get(smsKey(p, "reminder", "2026-12-05")), "unreachable");
  });

  await t("Plan booking's reminders switched off → plan reminder skipped; plan stays active", async () => {
    const p = plan(); const b = await planBooking(p, "2026-12"); await setAutomaticReminders(b.id, false, "owner");
    assert.equal(await notifyPlan(p, "reminder", "2026-12-05"), "reminders_off");
    assert.equal(JSON.parse(siteMap.get("owner:cash-maintenance:" + p.id)!).ended, false);
    assert.equal(bookings.get(b.id).status, "confirmed");
  });

  await t("Opted-in plan customer → plan reminder texted normally", async () => {
    const p = plan(); await planBooking(p, "2026-12");
    await recordConsentEvent({ phone: p.schedule.phone, action: "opt_in", source: "website_booking_form", disclosureVersion: SMS_DISCLOSURE_VERSION });
    const v = await notifyPlan(p, "reminder", "2026-12-05"); assert.match(v, /^sent:/);
    assert.match(smsCalls.at(-1)!.body, /monthly detail is Saturday, December 5, 2026/);
  });

  await t("Temporary Twilio problem on a plan reminder → retried later (not marked unreachable)", async () => {
    const p = plan(); await planBooking(p, "2026-12");
    await recordConsentEvent({ phone: p.schedule.phone, action: "opt_in", source: "website_booking_form", disclosureVersion: SMS_DISCLOSURE_VERSION });
    smsMode.fail = true; const v = await notifyPlan(p, "reminder", "2026-12-05"); smsMode.fail = false;
    assert.match(v, /^retry:/);
  });

  console.log(`\n${passed} passed, ${failed} failed`);
})();
