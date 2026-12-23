import "server-only";
import { prisma } from "@/lib/prisma";
import { ensureBookingChatSchema } from "@/lib/booking-chat";
import { ensureGuestQuoteSupport } from "@/lib/quote-guest";
import { phoneHasOptedOut, smsConsentStatus, type SmsConsentStatus } from "./consent";
import { assessInboundReply, type InboundReplyEvidence } from "./reply-policy";

/**
 * Manual replies only. Existing authenticated inbound SMS records are proof of
 * customer-initiated conversation, including records predating this feature.
 * Do not write transactional/marketing opt-in events or change booking preferences.
 */
export async function smsReplyPermission(rawPhone: string | null | undefined, base?: SmsConsentStatus): Promise<SmsConsentStatus> {
  const consent = base || await smsConsentStatus(rawPhone, null);
  const phone = consent.phone;
  if (!phone) return consent;
  if (consent.reason === "opted_out" || await phoneHasOptedOut(phone)) {
    return { ...consent, state: "opted_out", eligible: false, reason: "opted_out" };
  }
  const release = await prisma.siteContent.findUnique({ where: { key: "phone_released_at_" + phone }, select: { value: true } });
  if (!consent.eligible && (consent.reason === "number_released" || Number(release?.value || 0) > 0)) {
    return { ...consent, eligible: false, reason: "number_released" };
  }
  await Promise.all([ensureBookingChatSchema(), ensureGuestQuoteSupport()]);
  const digits = phone.replace(/\D/g, "");
  const variants = digits.length === 11 && digits.startsWith("1") ? [digits, digits.slice(1)] : [digits];
  // Match only the actual stored phone, not account/email associations or web chat.
  // Both the webhook and the Twilio history importer persist inbound MessageSids.
  const rows = await prisma.$queryRaw<InboundReplyEvidence[]>`
    SELECT "externalSid", "body", "createdAt" FROM (
      SELECT "externalSid", "body", "createdAt" FROM "UnmatchedSmsMessage"
      WHERE "direction" = 'inbound' AND "fromPhone" = ${phone}
      UNION ALL
      SELECT m."externalSid", m."body", m."createdAt" FROM "BookingMessage" m
      JOIN "BookingConversation" c ON c."id" = m."conversationId"
      JOIN "Booking" b ON b."id" = c."bookingId"
      WHERE m."sender" = 'customer' AND m."channel" = 'sms'
        AND regexp_replace(COALESCE(b."customerPhone", ''), '[^0-9]', '', 'g') = ANY(${variants}::text[])
      UNION ALL
      SELECT m."externalSid", m."body", m."createdAt" FROM "QuoteMessage" m
      JOIN "QuoteThread" q ON q."id" = m."threadId"
      WHERE m."sender" = 'customer'
        AND regexp_replace(COALESCE(q."guestPhone", ''), '[^0-9]', '', 'g') = ANY(${variants}::text[])
    ) AS inbound
    WHERE "externalSid" ~ '^(SM|MM)[0-9a-fA-F]{32}$'
    ORDER BY "createdAt" DESC`;
  const policy = assessInboundReply(rows, consent.eligible ? consent.at : null);
  if (policy.blocked) return { ...consent, state: "opted_out", eligible: false, reason: "opted_out" };
  if (consent.eligible || !policy.evidence) return consent;
  return { ...consent, eligible: true, reason: "customer_initiated_reply", source: "inbound_sms", at: policy.evidence.createdAt };
}
