import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentAccountFromRequest } from "@/lib/permissions";
import { getClientIp } from "@/lib/support-security";
import { normalizePhoneNumber } from "@/lib/twilio-sms";
import { cleanEmail, readPreferenceToken, recordConsentEvent, SMS_DISCLOSURE_VERSION, smsConsentStatus } from "@/lib/notify/consent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Who the request is about: a signed link from an email, or the signed-in
 * customer's own verified phone. Nobody can change someone else's settings. */
async function subject(request: NextRequest, token: string | null) {
  if (token) {
    const data = readPreferenceToken(token);
    return data ? { phone: normalizePhoneNumber(data.phone), email: cleanEmail(data.email) } : null;
  }
  const auth = await getCurrentAccountFromRequest(request);
  if (!auth) return null;
  const linked = await prisma.siteContent.findFirst({ where: { key: { startsWith: "verified_phone_" }, value: auth.id }, select: { key: true } });
  return { phone: linked ? normalizePhoneNumber(linked.key.slice("verified_phone_".length)) : null, email: cleanEmail(auth.email) };
}

function mask(phone: string | null) {
  return phone ? `(•••) •••-${phone.slice(-4)}` : null;
}

export async function GET(request: NextRequest) {
  const who = await subject(request, request.nextUrl.searchParams.get("token"));
  if (!who) return NextResponse.json({ error: "This link has expired. Use the link in your most recent email, or sign in." }, { status: 401 });
  const status = await smsConsentStatus(who.phone);
  return NextResponse.json({
    phone: mask(who.phone), hasPhone: Boolean(who.phone), email: who.email,
    state: status.state, since: status.at, disclosureVersion: SMS_DISCLOSURE_VERSION,
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== request.nextUrl.origin)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  const body = await request.json().catch(() => ({}));
  const who = await subject(request, typeof body.token === "string" ? body.token : null);
  if (!who) return NextResponse.json({ error: "This link has expired." }, { status: 401 });
  if (!who.phone) return NextResponse.json({ error: "No phone number is linked here." }, { status: 400 });
  const wantsTexts = body.sms === true;
  if (wantsTexts && (body.agree !== true || body.disclosureVersion !== SMS_DISCLOSURE_VERSION)) {
    return NextResponse.json({ error: "Check the box to agree to text messages." }, { status: 400 });
  }
  await recordConsentEvent({
    phone: who.phone, email: who.email,
    action: wantsTexts ? "opt_in" : "opt_out",
    source: "preference_link",
    disclosureVersion: wantsTexts ? SMS_DISCLOSURE_VERSION : null,
    ip: getClientIp(request), userAgent: request.headers.get("user-agent"),
  });
  const status = await smsConsentStatus(who.phone);
  return NextResponse.json({ success: true, state: status.state });
}
