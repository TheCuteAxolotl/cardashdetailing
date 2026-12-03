import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentAccountFromRequest, isOwnerAccount } from "@/lib/permissions";
import { ensureNotifySchema } from "@/lib/notify/schema";
import { cleanEmail, legacyBookingConsent, SMS_DISCLOSURES } from "@/lib/notify/consent";
import { contactChannels } from "@/lib/notify/eligibility";
import { NOTIFICATION_LABELS, reasonText } from "@/lib/notify/notify";
import { normalizePhoneNumber } from "@/lib/twilio-sms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** One customer's communication profile: status, consent history, history. */
export async function GET(request: NextRequest) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!isOwnerAccount(auth)) return NextResponse.json({ error: "Owner access required." }, { status: 403 });
  await ensureNotifySchema();
  const p = request.nextUrl.searchParams;
  let phone = normalizePhoneNumber(p.get("phone"));
  let email = cleanEmail(p.get("email"));
  let name = "Customer";
  let legacy: { consent: boolean; at: Date | string | null } | null = null;
  const bookingId = (p.get("bookingId") || "").trim();
  if (bookingId) {
    const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
    phone = normalizePhoneNumber(booking.customerPhone); email = cleanEmail(booking.customerEmail); name = booking.customerName;
    legacy = legacyBookingConsent(booking);
  } else if (phone || email) {
    const booking = await prisma.booking.findFirst({
      where: { OR: [...(phone ? [{ customerPhone: { contains: phone.slice(-10) } }] : []), ...(email ? [{ customerEmail: { equals: email, mode: "insensitive" as const } }] : [])] },
      orderBy: { createdAt: "desc" },
    });
    if (booking) { name = booking.customerName; email = email || cleanEmail(booking.customerEmail); phone = phone || normalizePhoneNumber(booking.customerPhone); legacy = legacyBookingConsent(booking); }
  }
  if (!phone && !email) return NextResponse.json({ error: "Enter a phone number or email." }, { status: 400 });

  const channels = await contactChannels({ customerName: name, phone, email, legacy });
  const consentHistory = await prisma.$queryRaw<{ action: string; source: string; disclosureVersion: string | null; createdAt: Date; note: string | null; ip: string | null }[]>`
    SELECT "action","source","disclosureVersion","createdAt","note","ip" FROM "CommConsentEvent"
    WHERE ("phone" = ${phone} OR "email" = ${email}) ORDER BY "createdAt" DESC LIMIT 50`;
  const history = await prisma.$queryRaw<{ id: string; type: string; channel: string; status: string; reason: string | null; createdAt: Date; sentAt: Date | null; manual: boolean }[]>`
    SELECT "id","type","channel","status","reason","createdAt","sentAt","manual" FROM "NotificationLog"
    WHERE "recipient" = ${phone} OR "recipient" = ${email} ORDER BY "createdAt" DESC LIMIT 100`;
  const lastSms = history.find((h) => h.channel === "sms" && h.status === "sent")?.sentAt || null;
  const lastEmail = history.find((h) => h.channel === "email" && h.status === "sent")?.sentAt || null;
  const failed = history.filter((h) => h.status === "failed").length;

  return NextResponse.json({
    channels, lastSms, lastEmail, failed,
    consentHistory: consentHistory.map((c) => ({ ...c, disclosureKnown: Boolean(c.disclosureVersion && SMS_DISCLOSURES[c.disclosureVersion]) })),
    history: history.map((h) => ({ ...h, typeLabel: NOTIFICATION_LABELS[h.type as keyof typeof NOTIFICATION_LABELS] || h.type, reasonText: reasonText(h.reason) })),
  }, { headers: { "Cache-Control": "private, no-store" } });
}
