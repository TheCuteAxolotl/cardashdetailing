import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { BOOKING_AVAILABILITY_KEY, isStartInPast, normalizeBookingTime, parseBookingAvailabilityConfig } from "@/lib/booking-availability";
import { notifyBooking } from "@/lib/notify/booking-notices";
import { bookingChannels } from "@/lib/notify/eligibility";
import { ensureNotifySchema } from "@/lib/notify/schema";
import { appointmentReminderBody, appointmentReminderKey, DEFAULT_REMINDER_TIMEZONE } from "@/lib/detail-appointment-reminders";
import { getCurrentAccountFromRequest, isOwnerAccount } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

async function priorReminder(key: string) {
  // Old-style claims (before the notification log) and new per-channel rows.
  const old = await prisma.siteContent.findUnique({ where: { key }, select: { value: true } });
  if (old) return old.value.includes("sent") ? "sent" : "processing";
  await ensureNotifySchema();
  const rows = await prisma.$queryRaw<{ status: string }[]>`SELECT "status" FROM "NotificationLog" WHERE "dedupeKey" IN (${key + ":sms"}, ${key + ":email"}) AND "status" IN ('sent','sending')`;
  return rows.length ? (rows.some((r) => r.status === "sent") ? "sent" : "processing") : null;
}

async function getReminderDetails(id: string) {
  const booking = await prisma.booking.findUnique({ where: { id } });
  if (!booking) return { error: "Booking not found.", status: 404 } as const;
  if (booking.status !== "confirmed") {
    return { error: "Reminders can only be sent for confirmed appointments.", status: 409 } as const;
  }
  if (!booking.preferredDate || !normalizeBookingTime(booking.preferredTime)) {
    return { error: "Set the appointment date and time before sending a reminder.", status: 400 } as const;
  }

  const config = await prisma.siteContent.findUnique({
    where: { key: BOOKING_AVAILABILITY_KEY },
    select: { value: true },
  });
  let timezone = parseBookingAvailabilityConfig(config?.value).timezone;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
  } catch {
    timezone = DEFAULT_REMINDER_TIMEZONE;
  }
  if (isStartInPast(booking.preferredDate, booking.preferredTime || "", timezone)) {
    return { error: "This appointment has already started. Change the date/time first.", status: 409 } as const;
  }
  const key = appointmentReminderKey(booking);
  if (!key) return { error: "Appointment date and time are required.", status: 400 } as const;

  return {
    booking,
    key,
    timezone,
    message: appointmentReminderBody(booking, timezone, "manual"),
  };
}

export async function GET(request: NextRequest, context: Context) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!isOwnerAccount(auth)) return NextResponse.json({ error: "Owner access required." }, { status: 403 });

  try {
    const { id } = await context.params;
    const result = await getReminderDetails(id);
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
    const prior = await priorReminder(result.key);
    const channels = await bookingChannels(result.booking);
    return NextResponse.json({
      customerName: result.booking.customerName,
      customerPhone: result.booking.customerPhone,
      customerEmail: result.booking.customerEmail,
      message: result.message,
      channels,
      recordedConsent: channels.sms.available,
      alreadyScheduledOrSent: Boolean(prior),
      priorStatus: prior,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Booking manual reminder preview failed:", error);
    return NextResponse.json({ error: "Could not prepare the reminder preview." }, { status: 500 });
  }
}

export async function POST(request: NextRequest, context: Context) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!isOwnerAccount(auth)) return NextResponse.json({ error: "Owner access required." }, { status: 403 });

  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== request.nextUrl.origin)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const payload = await request.json().catch(() => ({}));
    if (payload.confirmSend !== true) {
      return NextResponse.json({ error: "Please review and confirm the reminder before sending." }, { status: 400 });
    }
    const details = await getReminderDetails(id);
    if ("error" in details) return NextResponse.json({ error: details.error }, { status: details.status });
    if (await priorReminder(details.key) === "sent") {
      return NextResponse.json({ alreadyScheduledOrSent: true, error: "A reminder for this appointment was already sent. Nothing was sent again." }, { status: 409 });
    }
    // The owner picks channels, but texting still requires the customer's own
    // recorded consent. There is no override.
    const requested = Array.isArray(payload.channels) ? payload.channels.filter((c: unknown) => c === "sms" || c === "email") : ["sms", "email"];
    if (!requested.length) return NextResponse.json({ error: "Choose at least one way to send it." }, { status: 400 });
    const result = await notifyBooking(details.booking, "appointment_reminder", { manual: true, actorId: auth?.id || null, channels: requested });
    const sent = [result.sms.status === "sent" && "text", result.email.status === "sent" && "email"].filter(Boolean);
    if (!sent.length) {
      return NextResponse.json({ error: "The reminder couldn't be delivered. See details below, or call the customer.", result }, { status: 502 });
    }
    return NextResponse.json({ success: true, message: `Reminder sent by ${sent.join(" and ")}.`, result, automaticReminderReplaced: true });
  } catch (error) {
    console.error("Booking manual reminder failed:", error);
    return NextResponse.json({ error: "Could not send the reminder. Check Notifications before retrying." }, { status: 500 });
  }
}
