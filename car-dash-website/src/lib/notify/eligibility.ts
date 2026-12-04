import "server-only";
import { prisma } from "@/lib/prisma";
import { ensureNotifySchema } from "@/lib/notify/schema";
import { cleanEmail, legacyBookingConsent, smsConsentStatus, type SmsConsentStatus } from "@/lib/notify/consent";
import { isEmailSuppressed } from "@/lib/notify/email";
import { emailConfig } from "@/lib/owner-email";
import { reasonText } from "@/lib/notify/notify";
import { twilioRuntimeInfo } from "@/lib/twilio-sms";

export type PreferenceColor = "green" | "blue" | "red" | "orange" | "gray";

export type ChannelInfo = {
  customerName: string;
  phone: string | null;
  email: string | null;
  preference: { color: PreferenceColor; label: string };
  sms: { available: boolean; reason: string };
  email_: { available: boolean; reason: string };
  call: { available: boolean };
  consent: Pick<SmsConsentStatus, "state" | "at" | "source" | "disclosureVersion" | "optOutAt">;
};

async function recentFailures(phone: string | null, email: string | null) {
  await ensureNotifySchema();
  const rows = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT COUNT(*)::bigint AS n FROM "NotificationLog"
    WHERE "status"='failed' AND "createdAt" > CURRENT_TIMESTAMP - INTERVAL '14 days'
      AND ("recipient" = ${phone} OR "recipient" = ${email})`;
  return Number(rows[0]?.n || 0);
}

/** What the owner sees before any send: which channels work and why not. */
export async function contactChannels(input: {
  customerName: string; phone: string | null; email: string | null;
  legacy?: { consent: boolean; at: Date | string | null } | null;
}): Promise<ChannelInfo> {
  const consent = await smsConsentStatus(input.phone, input.legacy);
  const email = cleanEmail(input.email);
  const suppressed = email ? await isEmailSuppressed(email) : null;
  const gmail = Boolean(await emailConfig());
  const failures = await recentFailures(consent.phone, email);

  const smsAvailable = consent.eligible && twilioRuntimeInfo.configured;
  const emailAvailable = Boolean(email && !suppressed && gmail);
  const smsReason = consent.eligible ? (twilioRuntimeInfo.configured ? "" : "Text messaging isn't configured") : reasonText(consent.reason);
  const emailReason = !email ? "No valid email address" : suppressed ? "Email address bounced and is paused" : !gmail ? "Business Gmail isn't connected (Owner → Email)" : "";

  let preference: ChannelInfo["preference"];
  if (consent.state === "opted_out") preference = { color: "red", label: "SMS opted out" };
  else if (suppressed || failures > 0) preference = { color: "orange", label: "Communication delivery issue" };
  else if (consent.state === "opted_in" && consent.eligible) preference = { color: "green", label: "SMS + Email enabled" };
  else if (consent.state === "not_selected") preference = { color: "blue", label: "Email only — SMS not selected" };
  else preference = { color: "gray", label: "SMS consent unknown or unverified" };

  return {
    customerName: input.customerName,
    phone: consent.phone,
    email,
    preference,
    sms: { available: smsAvailable, reason: smsReason },
    email_: { available: emailAvailable, reason: emailReason },
    call: { available: Boolean(consent.phone) },
    consent: { state: consent.state, at: consent.at, source: consent.source, disclosureVersion: consent.disclosureVersion, optOutAt: consent.optOutAt },
  };
}

export async function bookingChannels(booking: { customerName: string; customerPhone: string; customerEmail: string; notes: string | null; createdAt: Date }) {
  const channels = await contactChannels({
    customerName: booking.customerName, phone: booking.customerPhone, email: booking.customerEmail,
    legacy: legacyBookingConsent(booking),
  });
  // Legacy booking contact only: this opens the device's own messaging app,
  // never the application SMS gateway or a consent enrollment.
  let manualTextAvailable = false;
  if (channels.phone && channels.consent.state === "unknown" && !channels.consent.optOutAt) {
    const released = await prisma.siteContent.findUnique({
      where: { key: "phone_released_at_" + channels.phone },
      select: { value: true },
    });
    manualTextAvailable = !released || Number(released.value) === 0;
  }
  return { ...channels, manualTextAvailable };
}
