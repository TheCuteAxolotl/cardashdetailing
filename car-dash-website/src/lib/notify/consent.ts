import "server-only";
import { randomUUID, createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { normalizePhoneNumber } from "@/lib/twilio-sms";
import { ensureNotifySchema } from "@/lib/notify/schema";

/** The exact wording shown next to the checkbox. Bump the version whenever
 * the text changes; each opt-in stores which version the customer saw. */
export const SMS_DISCLOSURE_VERSION = "sms-2026-12-03";
export const SMS_DISCLOSURES: Record<string, string> = {
  [SMS_DISCLOSURE_VERSION]:
    "By checking this box, you agree to receive text messages from Car Dash Detailing regarding your quote requests, appointments, appointment reminders, service updates, and payment confirmations. Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for assistance. Consent is not a condition of purchasing or requesting services. View our Privacy Policy and Terms of Service.",
};


export const VERBAL_SMS_DISCLOSURE_VERSION = "sms-verbal-2026-12-03";
export const VERBAL_SMS_SCRIPT = "Would you like Car Dash Detailing to text you about your quotes, appointments, booking confirmations, reminders, service updates and payment confirmations? Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for assistance. Consent is optional and is not required to book. Privacy Policy: https://cardashdetailing.com/privacy-policy. Terms: https://cardashdetailing.com/terms-and-conditions. Do you agree? Please answer yes or no.";
SMS_DISCLOSURES[VERBAL_SMS_DISCLOSURE_VERSION] = VERBAL_SMS_SCRIPT;

export function verbalSmsEnabled() {
  return process.env.SMS_VERBAL_OPT_IN_APPROVED !== "false";
}

export async function recordManualVerbalConsent(input: { phone: string; bookingId?: string; actorId: string; disclosureVersion: string }) {
  if (!verbalSmsEnabled() || input.disclosureVersion !== VERBAL_SMS_DISCLOSURE_VERSION) return false;
  const phone = normalizePhoneNumber(input.phone);
  if (!phone) return false;
  await ensureNotifySchema();
  const id = randomUUID();
  const inserted = await prisma.$executeRaw`
    INSERT INTO "CommConsentEvent" ("id","phone","scope","action","source","disclosureVersion","bookingId","actorId","note")
    SELECT ${id}, ${phone}, 'transactional_sms', 'opt_in', 'manual_verbal_opt_in', ${VERBAL_SMS_DISCLOSURE_VERSION}, ${input.bookingId || null}, ${input.actorId}, 'Customer personally answered yes to the verbal disclosure.'
    WHERE NOT EXISTS (SELECT 1 FROM "CommConsentEvent" WHERE "phone" = ${phone} AND "scope" = 'transactional_sms' AND "action" = 'opt_out')
      AND NOT EXISTS (SELECT 1 FROM "SiteContent" WHERE "key" = ${"phone_released_at_" + phone})`;
  return inserted > 0;
}

export type ConsentAction = "opt_in" | "opt_out" | "not_selected";
export type ConsentSource =
  | "website_quote_form" | "website_booking_form" | "preference_link"
  | "manual_verbal_opt_in" | "sms_stop_keyword" | "sms_start_keyword" | "provider_unsubscribed" | "owner_recorded_opt_out" | "owner_e2e_test";

export type SmsState = "opted_in" | "not_selected" | "opted_out" | "unknown";

export type SmsConsentStatus = {
  phone: string | null;
  state: SmsState;
  eligible: boolean;
  reason: string;
  at: Date | null;
  source: string | null;
  disclosureVersion: string | null;
  optOutAt: Date | null;
};

export async function recordConsentEvent(input: {
  phone?: string | null;
  email?: string | null;
  action: ConsentAction;
  source: ConsentSource;
  scope?: "transactional_sms" | "marketing_sms" | "marketing_email";
  disclosureVersion?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  bookingId?: string | null;
  quoteId?: string | null;
  actorId?: string | null;
  note?: string | null;
}) {
  const phone = normalizePhoneNumber(input.phone);
  const email = cleanEmail(input.email);
  if (!phone && !email) return null;
  // An opt-in is only valid with the exact disclosure the customer saw.
  if (input.action === "opt_in" && input.source !== "sms_start_keyword" && !SMS_DISCLOSURES[input.disclosureVersion || ""]) {
    throw new Error("Opt-in requires a known disclosure version.");
  }
  await ensureNotifySchema();
  const id = randomUUID();
  await prisma.$executeRaw`
    INSERT INTO "CommConsentEvent" ("id","phone","email","scope","action","source","disclosureVersion","ip","userAgent","bookingId","quoteId","actorId","note")
    VALUES (${id}, ${phone}, ${email}, ${input.scope || "transactional_sms"}, ${input.action}, ${input.source},
            ${input.disclosureVersion || null}, ${(input.ip || "").slice(0, 80) || null}, ${(input.userAgent || "").slice(0, 300) || null},
            ${input.bookingId || null}, ${input.quoteId || null}, ${input.actorId || null}, ${(input.note || "").slice(0, 500) || null})`;
  return id;
}

export function cleanEmail(value: unknown) {
  const email = String(value || "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 200 ? email : null;
}

type LatestRow = { action: ConsentAction; source: string; disclosureVersion: string | null; createdAt: Date };

/**
 * Current transactional-SMS status for one phone number.
 * - The newest ledger event wins (opt-in, opt-out or "not selected").
 * - `legacy` covers bookings/quotes saved before the ledger existed, where the
 *   form recorded "SMS consent: Yes" in the booking itself. It counts only if
 *   nothing newer exists in the ledger, and an opt-out always beats it.
 * - Missing information is never treated as consent.
 * - If the number was released (customer said it's no longer theirs) after
 *   consent was given, the consent no longer applies to whoever has it now.
 */
export async function smsConsentStatus(
  rawPhone: string | null | undefined,
  legacy?: { consent: boolean; at: Date | string | null } | null,
): Promise<SmsConsentStatus> {
  const phone = normalizePhoneNumber(rawPhone);
  const base: SmsConsentStatus = { phone, state: "unknown", eligible: false, reason: "no_consent_record", at: null, source: null, disclosureVersion: null, optOutAt: null };
  if (!phone) return { ...base, reason: "invalid_phone" };
  await ensureNotifySchema();
  const rows = await prisma.$queryRaw<LatestRow[]>`
    SELECT "action","source","disclosureVersion","createdAt" FROM "CommConsentEvent"
    WHERE "phone" = ${phone} AND "scope" = 'transactional_sms'
      AND ("source" <> 'manual_verbal_opt_in' OR NOT EXISTS (
        SELECT 1 FROM "CommConsentEvent" WHERE "phone" = ${phone} AND "scope" = 'transactional_sms' AND "action" = 'opt_out'
      ))
    ORDER BY "createdAt" DESC LIMIT 20`;
  const latest = rows[0];
  const lastOptOut = rows.find((row) => row.action === "opt_out")?.createdAt || null;
  const legacyAt = legacy?.at ? new Date(legacy.at) : null;
  const legacyUsable = Boolean(legacy && legacyAt && Number.isFinite(legacyAt.getTime()) && (!latest || legacyAt > latest.createdAt));

  let state: SmsState = "unknown";
  let at: Date | null = null;
  let source: string | null = null;
  let version: string | null = null;
  if (legacyUsable) {
    state = legacy!.consent ? "opted_in" : "not_selected";
    at = legacyAt; source = "legacy_booking_record";
  } else if (latest) {
    state = latest.action === "opt_in" ? "opted_in" : latest.action === "opt_out" ? "opted_out" : "not_selected";
    at = latest.createdAt; source = latest.source; version = latest.disclosureVersion;
  }
  // A legacy "yes" can never override a later STOP.
  if (state === "opted_in" && lastOptOut && at && lastOptOut > at) { state = "opted_out"; at = lastOptOut; }

  const result = { ...base, state, at, source, disclosureVersion: version, optOutAt: lastOptOut };
  if (state !== "opted_in") return { ...result, reason: state === "opted_out" ? "opted_out" : state === "not_selected" ? "sms_not_selected" : "no_consent_record" };

  const release = await prisma.siteContent.findUnique({ where: { key: "phone_released_at_" + phone }, select: { value: true } });
  const releasedAt = Number(release?.value || 0);
  if (releasedAt > 0 && at && at.getTime() <= releasedAt) return { ...result, eligible: false, reason: "number_released" };
  return { ...result, eligible: true, reason: "ok" };
}

/** True when this number has opted out (used as a hard stop for every text). */
export async function phoneHasOptedOut(rawPhone: string | null | undefined) {
  const phone = normalizePhoneNumber(rawPhone);
  if (!phone) return false;
  await ensureNotifySchema();
  const rows = await prisma.$queryRaw<{ action: string }[]>`
    SELECT "action" FROM "CommConsentEvent"
    WHERE "phone" = ${phone} AND "scope" = 'transactional_sms' AND "action" IN ('opt_in','opt_out')
      AND ("source" <> 'manual_verbal_opt_in' OR NOT EXISTS (
        SELECT 1 FROM "CommConsentEvent" WHERE "phone" = ${phone} AND "scope" = 'transactional_sms' AND "action" = 'opt_out'
      ))
    ORDER BY "createdAt" DESC LIMIT 1`;
  return rows[0]?.action === "opt_out";
}

/** Legacy consent recorded in booking notes before the ledger existed. */
export function legacyBookingConsent(booking: { notes: string | null; createdAt: Date | string }) {
  const notes = booking.notes || "";
  // Older staff-entered bookings marked "Yes" on the customer's behalf. That is
  // not the customer's own documented opt-in, so it doesn't count.
  if (/SMS consent source:\s*Manually booked by staff/i.test(notes)) return null;
  const yes = /(?:^|\n)SMS consent:\s*Yes(?:\n|$)/i.test(notes);
  const no = /(?:^|\n)SMS consent:\s*No(?:\n|$)/i.test(notes);
  if (!yes && !no) return null;
  return { consent: yes, at: booking.createdAt };
}

/* ---------- Secure preference links ---------- */

function prefSecret() {
  return (process.env.NEXTAUTH_SECRET || process.env.JWT_SECRET || "").trim();
}

/** Signed link token for one phone/email pair. Valid for 180 days. */
export function preferenceToken(phone: string | null, email: string | null, issuedAt = Date.now()) {
  const secret = prefSecret();
  if (!secret) return null;
  const payload = Buffer.from(JSON.stringify({ p: normalizePhoneNumber(phone) || "", e: cleanEmail(email) || "", t: issuedAt })).toString("base64url");
  const sig = createHmac("sha256", secret).update(`prefs:${payload}`).digest("base64url");
  return `${payload}.${sig}`;
}

export function readPreferenceToken(token: string | null | undefined) {
  const secret = prefSecret();
  const [payload, sig] = String(token || "").split(".");
  if (!secret || !payload || !sig) return null;
  const expected = createHmac("sha256", secret).update(`prefs:${payload}`).digest("base64url");
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { p: string; e: string; t: number };
    if (!data.t || Date.now() - data.t > 180 * 86400_000) return null;
    return { phone: data.p || null, email: data.e || null };
  } catch { return null; }
}
