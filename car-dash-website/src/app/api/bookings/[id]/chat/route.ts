import { handleVideoAction, messageMedia } from "@/lib/chat-video";
import { attachmentDescription } from "@/lib/video-attachment";
import { getClientIp } from "@/lib/support-security";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentAccountFromRequest, hasStaffPermission } from "@/lib/permissions";
import {
  ensureBookingConversation,
  notifyBookingChatDiscord,
  verifyBookingChatKey,
} from "@/lib/booking-chat";
import { messageDeliveries, notifyTeamMessage } from "@/lib/notify/message-notices";
import { legacyBookingConsent } from "@/lib/notify/consent";
import { chatSmsPreference, enableChatSms } from "@/lib/notify/chat-sms";

function bookingSmsContact(booking: {id:string; customerPhone:string; customerEmail:string; notes:string|null; createdAt:Date}) {
  return {phone:booking.customerPhone,email:booking.customerEmail,createdAt:booking.createdAt,bookingId:booking.id,legacy:legacyBookingConsent(booking)};
}

async function getAccess(request: NextRequest, bookingId: string) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      userId: true,
      serviceName: true,
      serviceMethod: true,
      customerName: true,
      customerEmail: true,
      customerPhone: true,
      vehicleMake: true,
      vehicleModel: true,
      vehicleYear: true,
      vehicleTrim: true,
      preferredDate: true,
      preferredTime: true,
      quotedPrice: true,
      notes: true,
      status: true,
      createdAt: true,
    },
  });

  if (!booking) return null;

  const auth = await getCurrentAccountFromRequest(request);
  if (hasStaffPermission(auth, "bookings")) {
    return { booking, viewer: "staff" as const, authRole: auth?.role || "staff", actor: { id: auth?.id || null, name: auth?.name || null } };
  }

  if (auth && booking.userId === auth.id) {
    return { booking, viewer: "customer" as const, authRole: auth.role, actor: null };
  }

  const key = request.nextUrl.searchParams.get("key");
  if (verifyBookingChatKey(booking.id, booking.customerEmail, key)) {
    return { booking, viewer: "customer" as const, authRole: "guest", actor: null };
  }

  return null;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const allowed = await getAccess(request, id);
    if (!allowed) {
      return NextResponse.json({ error: "Booking chat not found or you do not have access." }, { status: 403 });
    }

    const conversation = await ensureBookingConversation(id);

    const seenAt = new Date();
    await prisma.bookingConversation.update({
      where: { id: conversation.id },
      data:
        allowed.viewer === "customer"
          ? { lastCustomerSeenAt: seenAt }
          : { lastStaffSeenAt: seenAt },
    });

    const refreshed = await prisma.bookingConversation.findUnique({
      where: { id: conversation.id },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });

    const messages = refreshed?.messages || [];
    // Staff see how each of their messages reached the customer (email / text status).
    const deliveries = allowed.viewer === "staff"
      ? await messageDeliveries(messages.filter((m) => m.sender === "team").map((m) => `booking:${m.id}`)).catch(() => ({}))
      : {};
    return NextResponse.json({
      booking: {
        id: allowed.booking.id,
        serviceName: allowed.booking.serviceName,
        serviceMethod: allowed.booking.serviceMethod,
        customerName: allowed.booking.customerName,
        customerEmail: allowed.booking.customerEmail,
        customerPhone: allowed.booking.customerPhone,
        vehicleMake: allowed.booking.vehicleMake,
        vehicleModel: allowed.booking.vehicleModel,
        vehicleYear: allowed.booking.vehicleYear,
        vehicleTrim: allowed.booking.vehicleTrim,
        preferredDate: allowed.booking.preferredDate,
        preferredTime: allowed.booking.preferredTime,
        quotedPrice: allowed.booking.quotedPrice,
        status: allowed.booking.status,
        createdAt: allowed.booking.createdAt,
      },
      messages: allowed.viewer === "staff"
        ? messages.map((m) => ({ ...m, delivery: (deliveries as Record<string, unknown>)[`booking:${m.id}`] || null }))
        : messages,
      lastCustomerSeenAt: refreshed?.lastCustomerSeenAt || null,
      viewer: allowed.viewer,
      authRole: allowed.authRole,
      smsPreference: allowed.viewer === "customer" ? await chatSmsPreference(bookingSmsContact(allowed.booking)) : null,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Booking chat load failed:", error);
    return NextResponse.json({ error: "Could not load booking chat." }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const allowed = await getAccess(request, id);
    if (!allowed) {
      return NextResponse.json({ error: "Booking chat not found or you do not have access." }, { status: 403 });
    }

    const body = await request.json();
    if (body.action === "enableSmsUpdates") {
      if (allowed.viewer !== "customer") return NextResponse.json({ error: "Only the customer may opt in." }, { status: 403 });
      return await enableChatSms(request, body, bookingSmsContact(allowed.booking));
    }
    const message = String(body.message || "").trim().slice(0, 3000);
    const videoAction = await handleVideoAction(body, "booking:" + id);
    if (videoAction) return videoAction;
    let attachments: string[];
    try { attachments = await messageMedia(body.attachments, "booking:" + id); }
    catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid attachment." }, { status: 400 }); }
    if (!message && !attachments.length) {
      return NextResponse.json({ error: "Message required." }, { status: 400 });
    }

    const conversation = await ensureBookingConversation(id);

    const storedMessage = await prisma.bookingMessage.create({
      data: {
        conversationId: conversation.id,
        sender: allowed.viewer === "staff" ? "team" : "customer",
        body: message||attachmentDescription(attachments),
        attachmentsJson:attachments.length?JSON.stringify(attachments):null,
        channel: "web",
      },
    });

    const now = new Date();
    await prisma.bookingConversation.update({
      where: { id: conversation.id },
      data:
        allowed.viewer === "customer"
          ? { lastCustomerSeenAt: now, updatedAt: now }
          : { lastStaffSeenAt: now, updatedAt: now },
    });

    if (allowed.viewer === "customer") {
      await notifyBookingChatDiscord({
        clientIp: getClientIp(request),
        bookingId: allowed.booking.id,
        customerName: allowed.booking.customerName,
        customerEmail: allowed.booking.customerEmail,
        serviceName: allowed.booking.serviceName,
        vehicle: [
          allowed.booking.vehicleYear,
          allowed.booking.vehicleMake,
          allowed.booking.vehicleModel,
          allowed.booking.vehicleTrim,
        ]
          .filter(Boolean)
          .join(" "),
        message,
      });

      return NextResponse.json({ success: true, delivery: "website" });
    }

    // Staff replies: the message stays in this booking conversation, and the customer
    // is notified by email (always) and by text (only with valid SMS consent).
    const notice = await notifyTeamMessage({
      kind: "booking",
      conversationId: allowed.booking.id,
      messageId: storedMessage.id,
      body: storedMessage.body,
      photos: attachments,
      senderName: allowed.actor?.name,
      actorId: allowed.actor?.id,
    });
    if (!notice) return NextResponse.json({ success: true, delivery: "website", warning: "Message saved, but the customer could not be notified." });
    const problem = notice.email.status === "failed" || notice.sms.status === "failed" || (notice.email.status === "skipped" && notice.sms.status !== "sent");
    return NextResponse.json({
      success: true,
      delivery: notice.sms.status === "sent" ? "sms" : notice.email.status === "sent" ? "email" : "website",
      email: notice.email.status, sms: notice.sms.status,
      summary: notice.summary,
      ...(problem ? { warning: `Message saved. ${notice.summary}` } : {}),
    });
  } catch (error) {
    console.error("Booking chat send failed:", error);
    return NextResponse.json({ error: "Could not send booking message." }, { status: 500 });
  }
}
