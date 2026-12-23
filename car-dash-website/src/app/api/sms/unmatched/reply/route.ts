import { handleVideoAction, messageMedia } from "@/lib/chat-video";
import { attachmentDescription } from "@/lib/video-attachment";
import { videoLinks, smallMmsVideoUrls } from "@/lib/chat-video";
import { isChatVideo } from "@/lib/video-attachment";
import {mmsPhotoUrls} from "@/lib/message-photos";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ensureBookingChatSchema } from "@/lib/booking-chat";
import { getCurrentAccountFromRequest, hasStaffPermission } from "@/lib/permissions";
import { normalizePhoneNumber, sendTransactionalSms } from "@/lib/twilio-sms";
import { smsConsentStatus, phoneHasOptedOut, recordManualVerbalConsent, verbalSmsEnabled, VERBAL_SMS_SCRIPT, VERBAL_SMS_DISCLOSURE_VERSION } from "@/lib/notify/consent";
import { notifyTeamMessage } from "@/lib/notify/message-notices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const auth = await getCurrentAccountFromRequest(request);
    if (!hasStaffPermission(auth, "smsInbox")) {
      return NextResponse.json({ error: "Staff access required." }, { status: 403 });
    }

    const origin = request.headers.get("origin");
    if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== request.nextUrl.origin)) {
      return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
    }
    await ensureBookingChatSchema();

    const payload = await request.json().catch(() => ({}));
    const phone = normalizePhoneNumber(String(payload.phone || ""));
    const message = String(payload.message || "").trim().slice(0, 3000);

    if (!phone) {
      return NextResponse.json({ error: "A valid phone number is required." }, { status: 400 });
    }
    const videoAction = await handleVideoAction(payload, "sms:" + phone);
    if (videoAction) return videoAction;
    if (!message && !(Array.isArray(payload.attachments) && payload.attachments.length)) {
      return NextResponse.json({ error: "Message required." }, { status: 400 });
    }

    const latestInbound = await prisma.unmatchedSmsMessage.findFirst({
      where: { fromPhone: phone, direction: "inbound" },
      orderBy: { createdAt: "desc" },
      select: { toPhone: true },
    });

    // Texting needs valid SMS consent, or the customer texting us first (a reply in a
    // conversation they started). STOP always wins (also enforced in twilio-sms).
    const consent = await smsConsentStatus(phone, null);
    const customerTextedUs = Boolean(latestInbound) || Boolean(await prisma.quoteMessage.findFirst({
      where: { sender: "customer", externalSid: { not: null }, thread: { guestPhone: phone } }, select: { id: true },
    }));
    if (consent.reason === "opted_out" || await phoneHasOptedOut(phone)) {
      return NextResponse.json({ error: "This customer replied STOP and can't be texted. Email them from their booking or quote instead." }, { status: 409 });
    }
    // A released number cannot be used on the strength of an old conversation.
    const release = await prisma.siteContent.findUnique({ where: { key: "phone_released_at_" + phone }, select: { value: true } });
    if (!consent.eligible && (consent.reason === "number_released" || Number(release?.value || 0) > 0)) {
      return NextResponse.json({ error: "This number was released. Verify the customer's current number and have them opt in directly." }, { status: 409 });
    }
    let recordedPermission = false;
    if (!consent.eligible && !customerTextedUs) {
      const canRecord = Boolean(auth?.id) && verbalSmsEnabled() && !consent.optOutAt && ["unknown", "not_selected"].includes(consent.state);
      if (!canRecord) {
        return NextResponse.json({ error: "Texting is unavailable for this number. Ask the customer to opt in directly or use email." }, { status: 409 });
      }
      if (payload.verbalPermission?.agreed !== true || payload.verbalPermission?.version !== VERBAL_SMS_DISCLOSURE_VERSION) {
        return NextResponse.json({ error: "Customer permission is not on file.", consentRequired: { script: VERBAL_SMS_SCRIPT, version: VERBAL_SMS_DISCLOSURE_VERSION } }, { status: 409 });
      }
      recordedPermission = await recordManualVerbalConsent({ phone, actorId: auth!.id, disclosureVersion: payload.verbalPermission.version });
      if (!recordedPermission || !(await smsConsentStatus(phone, null)).eligible) {
        return NextResponse.json({ error: "Permission could not be recorded. Check the customer's communication preferences." }, { status: 409 });
      }
    }

    let attachments: string[];
    try { attachments = await messageMedia(payload.attachments, "sms:" + phone); }
    catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid attachment." }, { status: 400 }); }
    const links = videoLinks(attachments);
    const sms = await sendTransactionalSms({
      to: phone,
      body: `Car Dash Detailing: ${message || attachmentDescription(attachments)}` + (links.length ? "\nView video: " + links.join("\n") : ""),
      includeOptOutLine: recordedPermission,
      mediaUrls: [...await mmsPhotoUrls(attachments.filter(item => !isChatVideo(item))), ...await smallMmsVideoUrls(attachments)],
    });

    if (!sms.sent || !sms.sid) {
      return NextResponse.json(
        { error: "The text could not be sent through Twilio." },
        { status: 502 }
      );
    }

    const linked=await prisma.quoteThread.findFirst({where:{guestPhone:phone,status:{not:"closed"}},orderBy:{updatedAt:"desc"}});
    if(linked){
      const stored=await prisma.quoteMessage.create({data:{threadId:linked.id,sender:"team",body:message||attachmentDescription(attachments),attachmentsJson:attachments.length?JSON.stringify(attachments):null,externalSid:sms.sid}});
      await prisma.quoteThread.update({where:{id:linked.id},data:{updatedAt:new Date()}});
      // Already texted; also email the quote customer so the reply reaches them either way.
      const notice = await notifyTeamMessage({ kind: "quote", conversationId: linked.id, messageId: stored.id, body: stored.body, photos: attachments, senderName: auth?.name, actorId: auth?.id, channels: ["email"] }).catch((error) => { console.error("Quote email after SMS reply failed:", error); return null; });
      return NextResponse.json({success:true,delivery:"sms",message:stored,summary:`Text sent · ${notice?.email.status === "sent" ? "email sent" : notice?.email.status === "failed" ? "email failed" : "no email on file"}.`});
    }
    const stored = await prisma.unmatchedSmsMessage.create({
      data: {
        fromPhone: latestInbound?.toPhone || "Car Dash Detailing",
        toPhone: phone,
        body: message||attachmentDescription(attachments),
        attachmentsJson:attachments.length?JSON.stringify(attachments):null,
        direction: "outbound",
        externalSid: sms.sid,
      },
    });

    return NextResponse.json({ success: true, delivery: "sms", message: stored });
  } catch (error) {
    console.error("Direct unmatched SMS reply failed:", error);
    return NextResponse.json({ error: "Could not send this text message." }, { status: 500 });
  }
}
