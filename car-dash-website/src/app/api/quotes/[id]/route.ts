import { handleVideoAction, messageMedia } from "@/lib/chat-video";
import { attachmentDescription } from "@/lib/video-attachment";
import { updateQuoteState } from "@/lib/quote-state";
import { getClientIp } from "@/lib/support-security";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getCurrentAccountFromRequest,
  isOwnerAccount,
  hasStaffPermission,
} from "@/lib/permissions";
import { notifyQuoteDiscord } from "@/lib/discord-quotes";
import { notifyCustomer } from "@/lib/notify/notify";
import { getQuoteContact } from "@/lib/quote-sms";
import { chatSmsPreference, enableChatSms } from "@/lib/notify/chat-sms";
import { getPublicSiteUrl } from "@/lib/twilio-sms";
import { getQuoteChatUrl, messageDeliveries, notifyTeamMessage, verifyQuoteChatKey } from "@/lib/notify/message-notices";
import { ensureGuestQuoteSupport } from "@/lib/quote-guest";

async function access(request: NextRequest, id: string, allowKey = false) {
  await ensureGuestQuoteSupport();
  const auth = await getCurrentAccountFromRequest(request);
  const key = allowKey ? request.nextUrl.searchParams.get("key") : null;
  if (!auth && !key) return null;

  const thread = await prisma.quoteThread.findUnique({
    where: { id },
    select: {
      id: true,
      userId: true,
      status: true,
      updatedAt: true,
      quotedPrice: true,
      lastCustomerSeenAt: true,
      guestName: true,
      guestEmail: true,
      guestPhone: true,
      guestVehicle: true,
    },
  });

  if (!thread) return null;
  const staff = Boolean(auth) && hasStaffPermission(auth, "quoteChats");
  if (staff || (auth && thread.userId === auth.id)) return { auth, thread, staff, guest: false };

  // Private link from the customer's email: works without an account or SMS consent.
  if (key) {
    const owner = thread.userId ? await prisma.user.findUnique({ where: { id: thread.userId }, select: { email: true } }) : null;
    const email = owner?.email || thread.guestEmail;
    if (verifyQuoteChatKey(thread.id, email, key)) return { auth: null, thread, staff: false, guest: true };
  }
  return null;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const allowed = await access(request, id, true);
  if (!allowed) return NextResponse.json({ error: "Not authorized" }, { status: 403 });

  if (!allowed.staff) {
    await prisma.quoteThread.update({
      where: { id },
      data: { lastCustomerSeenAt: new Date() },
    });
  }

  const thread = await prisma.quoteThread.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, name: true, email: true } },
      vehicle: true,
      service: true,
      messages: { orderBy: { createdAt: "asc" } },
    },
  });

  if (!thread) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const smsPreference = !allowed.staff ? await getQuoteContact(id).then(contact => contact ? chatSmsPreference({ ...contact, createdAt: thread.createdAt, quoteId: id }) : null).catch(() => null) : null;
  if (allowed.guest) {
    // Guests see the conversation, not account details.
    const { user: _user, guestEmail: _e, guestPhone: _p, guestVisitorHash: _h, ...rest } = thread as typeof thread & { guestVisitorHash?: string | null };
    void _user; void _e; void _p; void _h;
    return NextResponse.json({ ...rest, messages: thread.messages.filter((m) => m.sender !== "system" || !/^SMS contact:/i.test(m.body)), viewer: "guest", smsPreference }, { headers: { "Cache-Control": "private, no-store" } });
  }
  if (allowed.staff) {
    const deliveries = await messageDeliveries(thread.messages.filter((m) => m.sender === "team").map((m) => `quote:${m.id}`)).catch(() => ({} as Record<string, unknown>));
    return NextResponse.json({ ...thread, messages: thread.messages.map((m) => ({ ...m, delivery: (deliveries as Record<string, unknown>)[`quote:${m.id}`] || null })) });
  }
  return NextResponse.json({ ...thread, smsPreference }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const allowed = await access(request, id, true);
  if (!allowed) return NextResponse.json({ error: "Not authorized" }, { status: 403 });

  const body = await request.json();
  if (body.action === "enableSmsUpdates") {
    if (allowed.staff) return NextResponse.json({ error: "Only the customer may opt in." }, { status: 403 });
    const [contact, thread] = await Promise.all([getQuoteContact(id), prisma.quoteThread.findUnique({ where: { id }, select: { createdAt: true } })]);
    if (!contact || !thread) return NextResponse.json({ error: "Contact not found." }, { status: 404 });
    return enableChatSms(request, body, { ...contact, createdAt: thread.createdAt, quoteId: id });
  }
  if (allowed.thread.status === "closed") {
    return NextResponse.json(
      {
        error:
          "This conversation is closed and is now read-only.",
      },
      { status: 409 }
    );
  }

  const message = String(body.message || "").trim().slice(0, 3000);
  const videoAction = await handleVideoAction(body, "quote:" + id);
  if (videoAction) return videoAction;
  let attachments: string[];
  try { attachments = await messageMedia(body.attachments, "quote:" + id); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid attachment." }, { status: 400 }); }

  if (!message && !attachments.length) {
    return NextResponse.json({ error: "Message required" }, { status: 400 });
  }

  const stored = await prisma.quoteMessage.create({
    data: {
      threadId: id,
      sender: allowed.staff ? "team" : "customer",
      body: message || attachmentDescription(attachments),
      attachmentsJson: attachments.length ? JSON.stringify(attachments) : null,
    },
  });

  await prisma.quoteThread.update({
    where: { id },
    data: allowed.staff
      ? { updatedAt: new Date() }
      : { lastCustomerSeenAt: new Date(), updatedAt: new Date() },
  });

  // Discord notifications are sent only for customer activity so owner/admin replies do not spam the channel.
  if (!allowed.staff) {
    const details = await prisma.quoteThread.findUnique({
      where: { id },
      select: {
        id: true,
        subject: true,
        guestName: true,
        guestEmail: true,
        guestVehicle: true,
        user: { select: { name: true, email: true } },
        vehicle: { select: { year: true, make: true, model: true, trim: true } },
        service: { select: { title: true } },
      },
    });

    if (details) {
      await notifyQuoteDiscord({
        clientIp: getClientIp(request),
        title: attachments.length ? "New customer quote reply + attachments" : "New customer quote reply",
        customerName: details.user?.name || details.guestName || "Guest",
        customerEmail: details.user?.email || details.guestEmail || undefined,
        subject: details.subject,
        message: message || attachmentDescription(attachments),
        vehicle: details.vehicle
          ? [details.vehicle.year, details.vehicle.make, details.vehicle.model, details.vehicle.trim]
              .filter(Boolean)
              .join(" ")
          : details.guestVehicle || undefined,
        service: details.service?.title || undefined,
        photoCount: attachments.length,
        threadId: details.id,
      });
    }
  }

  // Staff replies: email always, text only with valid SMS consent. One notice per message.
  if (allowed.staff) {
    const notice = await notifyTeamMessage({
      kind: "quote",
      conversationId: id,
      messageId: stored.id,
      body: stored.body,
      photos: attachments as string[],
      senderName: allowed.auth?.name,
      actorId: allowed.auth?.id,
    });
    if (notice) {
      const problem = notice.email.status === "failed" || notice.sms.status === "failed" || (notice.email.status === "skipped" && notice.sms.status !== "sent");
      return NextResponse.json({ success: true, email: notice.email.status, sms: notice.sms.status, summary: notice.summary, ...(problem ? { warning: `Message saved. ${notice.summary}` } : {}) });
    }
    return NextResponse.json({ success: true, warning: "Message saved, but the customer could not be notified." });
  }

  return NextResponse.json({ success: true });
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const allowed = await access(request, id);
  if (!allowed) return NextResponse.json({ error: "Not authorized" }, { status: 403 });

  const body = await request.json();

  if (allowed.staff) {
    const action = String(body.action || "").trim();

    if (action === "close") {
      if (allowed.thread.status === "booked") {
        return NextResponse.json(
          { error: "Booked quote conversations are already read-only." },
          { status: 409 }
        );
      }
      const updated = await updateQuoteState(id, allowed.thread.updatedAt, { status: "closed" });
      if (!updated) return NextResponse.json({ error: "This quote changed. Refresh before trying again." }, { status: 409 });
      return NextResponse.json(updated);
    }

    if (action === "reopen") {
      if (allowed.thread.status === "booked") {
        return NextResponse.json(
          { error: "A booked quote cannot be reopened. Manage the appointment from Bookings." },
          { status: 409 }
        );
      }
      const updated = await updateQuoteState(id, allowed.thread.updatedAt, { status: allowed.thread.quotedPrice ? "quoted" : "open" });
      if (!updated) return NextResponse.json({ error: "This quote changed. Refresh before trying again." }, { status: 409 });
      return NextResponse.json(updated);
    }

    if (allowed.thread.status === "booked") {
      return NextResponse.json(
        { error: "This accepted quote has already been booked and is locked." },
        { status: 409 }
      );
    }

    const quotedPrice =
      body.quotedPrice === "" || body.quotedPrice == null ? null : Number(body.quotedPrice);

    if (!Number.isFinite(quotedPrice) || !quotedPrice || quotedPrice <= 0) {
      return NextResponse.json(
        { error: "Enter a valid final quote price greater than $0." },
        { status: 400 }
      );
    }

    const updated = await updateQuoteState(id, allowed.thread.updatedAt, {
        status: "quoted",
        quotedPrice,
        quoteNotes: String(body.quoteNotes || "").trim() || null,
        acceptedAt: null,
      });
    if (!updated) return NextResponse.json({ error: "This quote changed. Refresh before trying again." }, { status: 409 });

    // The final quote always goes out: by text when the customer opted in,
    // and by email either way (a quote is a transactional notice).
    try {
      const contact = await getQuoteContact(id);
      if (contact) {
        const guestThread = !allowed.thread.userId;
        const guestEmail = allowed.thread.guestEmail || "";
        const notes = String(body.quoteNotes || "").trim();
        const link = guestThread
          ? `${getPublicSiteUrl()}/register?claimQuoteId=${encodeURIComponent(id)}&email=${encodeURIComponent(guestEmail)}`
          : `${getPublicSiteUrl()}/quote?thread=${encodeURIComponent(id)}`;
        await notifyCustomer({
          type: "quote_sent",
          key: `quote_sent:${id}:${quotedPrice.toFixed(2)}:${new Date(updated.updatedAt).getTime()}`,
          customerName: contact.name, phone: contact.phone, email: contact.email, consent: contact.consent,
          quoteId: id, actorId: allowed.staff ? allowed.auth?.id ?? null : null,
          sms: {
            body: guestThread
              ? `Car Dash Detailing: Your exact quote is $${quotedPrice.toFixed(2)}${notes ? ` — ${notes}` : ""}. Reply to this text to book or ask a question. Want to track it online? ${link}`.slice(0, 1450)
              : `Car Dash Detailing: Your final quote is $${quotedPrice.toFixed(2)}. Review or accept it here: ${link}`,
          },
          email_: {
            subject: `Your Car Dash Detailing quote: $${quotedPrice.toFixed(2)}`,
            content: {
              preheader: `Your exact price is ready: $${quotedPrice.toFixed(2)}.`,
              heading: "Your quote is ready",
              greeting: `Hi ${contact.name.split(" ")[0]},`,
              intro: "Thanks for your patience. Here's your exact price based on the photos and details you sent.",
              rows: [
                { label: "Quote", value: `$${quotedPrice.toFixed(2)}` },
                { label: "Request", value: updated.subject || "" },
                { label: "Notes", value: notes },
              ],
              button: { label: guestThread ? "Review and book" : "Review or accept", url: link },
              ...(contact.email ? { secondary: { label: "Questions? Message us about this quote", url: getQuoteChatUrl(id, contact.email) } } : {}),
              note: "Questions or want to change something? Just reply to this email.",
              reference: id.slice(-8).toUpperCase(),
            },
          },
        });
      }
    } catch (error) { console.error("Quote notification failed:", error); }

    return NextResponse.json(updated);
  }

  if (body.action === "accept") {
    if (allowed.thread.status !== "quoted") {
      return NextResponse.json(
        { error: "Only an active final quote can be accepted." },
        { status: 409 }
      );
    }
    if (!allowed.thread.quotedPrice || allowed.thread.quotedPrice <= 0) {
      return NextResponse.json({ error: "This quote does not have a valid final price." }, { status: 409 });
    }

    const updated = await updateQuoteState(id, allowed.thread.updatedAt, {
        status: "accepted",
        acceptedAt: new Date(),
        lastCustomerSeenAt: new Date(),
      });
    if (!updated) return NextResponse.json({ error: "This quote changed. Refresh before trying again." }, { status: 409 });

    const details = await prisma.quoteThread.findUnique({
      where: { id },
      select: {
        id: true,
        subject: true,
        quotedPrice: true,
        guestName: true,
        guestEmail: true,
        guestVehicle: true,
        user: { select: { name: true, email: true } },
        vehicle: { select: { year: true, make: true, model: true, trim: true } },
        service: { select: { title: true } },
      },
    });

    if (details) {
      await notifyQuoteDiscord({
        clientIp: getClientIp(request),
        title: "Quote accepted",
        customerName: details.user?.name || details.guestName || "Guest",
        customerEmail: details.user?.email || details.guestEmail || undefined,
        subject: details.subject,
        vehicle: details.vehicle
          ? [details.vehicle.year, details.vehicle.make, details.vehicle.model, details.vehicle.trim]
              .filter(Boolean)
              .join(" ")
          : details.guestVehicle || undefined,
        service: details.service?.title || undefined,
        quotedPrice: details.quotedPrice,
        threadId: details.id,
      });
    }

    return NextResponse.json(updated);
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!isOwnerAccount(auth)) {
    return NextResponse.json({ error: "Only the owner can permanently delete quote chats." }, { status: 403 });
  }

  const { id } = await context.params;
  await ensureGuestQuoteSupport();
  const existing = await prisma.quoteThread.findUnique({
    where: { id },
    select: { id: true, subject: true },
  });
  if (!existing) return NextResponse.json({ error: "Quote chat not found." }, { status: 404 });

  await prisma.quoteThread.delete({ where: { id } });
  return NextResponse.json({ success: true, message: "Quote chat deleted permanently." });
}
