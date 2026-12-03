import {messagePhotos,mmsPhotoUrls} from "@/lib/message-photos";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ensureBookingChatSchema } from "@/lib/booking-chat";
import { getCurrentAccountFromRequest, hasStaffPermission } from "@/lib/permissions";
import { normalizePhoneNumber, sendTransactionalSms } from "@/lib/twilio-sms";
import { smsConsentStatus } from "@/lib/notify/consent";
import { notifyTeamMessage } from "@/lib/notify/message-notices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const auth = await getCurrentAccountFromRequest(request);
    if (!hasStaffPermission(auth, "smsInbox")) {
      return NextResponse.json({ error: "Staff access required." }, { status: 403 });
    }

    await ensureBookingChatSchema();

    const payload = await request.json().catch(() => ({}));
    const phone = normalizePhoneNumber(String(payload.phone || ""));
    const message = String(payload.message || "").trim().slice(0, 3000);

    const attachments=messagePhotos(payload.attachments);
    if (!phone) {
      return NextResponse.json({ error: "A valid phone number is required." }, { status: 400 });
    }
    if (!message && !attachments.length) {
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
    if (consent.reason === "opted_out") {
      return NextResponse.json({ error: "This customer replied STOP and can't be texted. Email them from their booking or quote instead." }, { status: 409 });
    }
    if (!consent.eligible && !customerTextedUs) {
      return NextResponse.json({ error: "This number hasn't agreed to texts and hasn't texted us. Message them from their booking or quote so they get an email instead." }, { status: 409 });
    }

    const sms = await sendTransactionalSms({
      to: phone,
      body: `Car Dash Detailing: ${message}`,
      includeOptOutLine: false,
      mediaUrls: await mmsPhotoUrls(attachments),
    });

    if (!sms.sent || !sms.sid) {
      return NextResponse.json(
        { error: "The text could not be sent through Twilio." },
        { status: 502 }
      );
    }

    const linked=await prisma.quoteThread.findFirst({where:{guestPhone:phone,status:{not:"closed"}},orderBy:{updatedAt:"desc"}});
    if(linked){
      const stored=await prisma.quoteMessage.create({data:{threadId:linked.id,sender:"team",body:message||"Photo attachment",attachmentsJson:attachments.length?JSON.stringify(attachments):null,externalSid:sms.sid}});
      await prisma.quoteThread.update({where:{id:linked.id},data:{updatedAt:new Date()}});
      // Already texted. Customers without SMS consent (who texted us first) also get the email.
      const notice = await notifyTeamMessage({ kind: "quote", conversationId: linked.id, messageId: stored.id, body: stored.body, photos: attachments, senderName: auth?.name, actorId: auth?.id, channels: ["email"] }).catch((error) => { console.error("Quote email after SMS reply failed:", error); return null; });
      return NextResponse.json({success:true,delivery:"sms",message:stored,summary:`Text sent · ${notice?.email.status === "sent" ? "email sent (customer hasn't opted in to texts)" : notice?.email.status === "failed" ? "email failed" : notice?.email.reason === "not_requested" ? "no email (customer opted in to texts)" : "no email on file"}.`});
    }
    const stored = await prisma.unmatchedSmsMessage.create({
      data: {
        fromPhone: latestInbound?.toPhone || "Car Dash Detailing",
        toPhone: phone,
        body: message||"Photo attachment",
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
