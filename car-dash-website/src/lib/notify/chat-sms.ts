import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/support-security";
import { normalizePhoneNumber } from "@/lib/twilio-sms";
import { phoneHasOptedOut, recordConsentEvent, SMS_DISCLOSURE_VERSION, smsConsentStatus, type SmsConsentStatus } from "@/lib/notify/consent";

type Contact = {
  phone: string | null; email: string | null; createdAt: Date;
  legacy?: { consent: boolean; at: Date | string | null } | null;
  consent?: SmsConsentStatus;
  bookingId?: string; quoteId?: string;
};

async function chatSmsState(contact: Contact) {
  const phone = normalizePhoneNumber(contact.phone);
  if (!phone) return { phone: null, state: "unavailable", canEnable: false };
  const masked = "•••-•••-" + phone.slice(-4);
  const release = await prisma.siteContent.findUnique({ where: { key: "phone_released_at_" + phone }, select: { value: true } });
  if (Number(release?.value || 0) >= contact.createdAt.getTime()) return { phone: null, state: "unavailable", canEnable: false };
  const status = contact.consent || await smsConsentStatus(phone, contact.legacy);
  if (status.reason === "number_released") return { phone: null, state: "unavailable", canEnable: false };
  if (status.state === "opted_out" || await phoneHasOptedOut(phone)) return { phone: masked, state: "opted_out", canEnable: false };
  if (status.eligible) return { phone: masked, state: "opted_in", canEnable: false };
  return { phone: masked, state: status.state, canEnable: true };
}

export async function chatSmsPreference(contact: Contact) {
  // Consent lookup failure must not prevent the customer from reading their chat.
  return chatSmsState(contact).catch(() => null);
}

export async function enableChatSms(request: NextRequest, body: Record<string, unknown>, contact: Contact) {
  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== request.nextUrl.origin)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  if (body.agree !== true || body.disclosureVersion !== SMS_DISCLOSURE_VERSION) {
    return NextResponse.json({ error: "Please check the box to agree to text updates." }, { status: 400 });
  }
  const current = await chatSmsState(contact);
  if (current.state === "opted_in") return NextResponse.json({ success: true, smsPreference: current });
  if (!current.canEnable) return NextResponse.json({ error: "Text updates cannot be enabled for this number here. If you previously replied STOP, reply START to the business number to resubscribe." }, { status: 409 });
  const phone = normalizePhoneNumber(contact.phone);
  if (!phone) return NextResponse.json({ error: "No valid phone number is on file." }, { status: 400 });
  await recordConsentEvent({
    phone, email: contact.email, action: "opt_in", source: "preference_link",
    disclosureVersion: SMS_DISCLOSURE_VERSION, ip: getClientIp(request),
    userAgent: request.headers.get("user-agent"), bookingId: contact.bookingId, quoteId: contact.quoteId,
    note: "Customer opted in from their authorized web conversation.",
  });
  const updated = await chatSmsState({ ...contact, consent: undefined });
  if (updated.state !== "opted_in") return NextResponse.json({ error: "Text updates could not be enabled. Please check your preferences." }, { status: 409 });
  return NextResponse.json({ success: true, smsPreference: updated });
}
