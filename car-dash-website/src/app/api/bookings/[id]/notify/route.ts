import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentAccountFromRequest, hasStaffPermission } from "@/lib/permissions";
import { notifyBooking, type BookingNoticeType } from "@/lib/notify/booking-notices";
import { bookingChannels } from "@/lib/notify/eligibility";
import { NOTIFICATION_LABELS, reasonText, type Channel } from "@/lib/notify/notify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MANUAL_TYPES: BookingNoticeType[] = ["booking_confirmed", "appointment_rescheduled", "detailer_on_the_way", "service_delay", "service_completed", "appointment_cancelled"];

type Context = { params: Promise<{ id: string }> };

/** Channels the customer can be reached on, shown before any manual send. */
export async function GET(request: NextRequest, context: Context) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!hasStaffPermission(auth, "bookings")) return NextResponse.json({ error: "Staff access required." }, { status: 403 });
  const { id } = await context.params;
  const booking = await prisma.booking.findUnique({ where: { id } });
  if (!booking) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  const channels = await bookingChannels(booking);
  return NextResponse.json({
    channels,
    types: MANUAL_TYPES.map((type) => ({ type, label: NOTIFICATION_LABELS[type] })),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

/**
 * Manual sends use the same notifier as automation: consent is re-checked on
 * the server, so a text can't go to someone who hasn't opted in, whatever the
 * browser sends. `requestId` makes double-clicks harmless.
 */
export async function POST(request: NextRequest, context: Context) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!hasStaffPermission(auth, "bookings")) return NextResponse.json({ error: "Staff access required." }, { status: 403 });
  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== request.nextUrl.origin)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const type = String(body.type || "") as BookingNoticeType;
  if (!MANUAL_TYPES.includes(type)) return NextResponse.json({ error: "Choose a notification type." }, { status: 400 });
  const channels: Channel[] = Array.isArray(body.channels) ? body.channels.filter((c: unknown) => c === "sms" || c === "email") : [];
  if (!channels.length) return NextResponse.json({ error: "Choose at least one way to send it." }, { status: 400 });
  const requestId = String(body.requestId || "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 60);
  if (!requestId) return NextResponse.json({ error: "Missing request id." }, { status: 400 });
  const eta = String(body.eta || "").trim().slice(0, 80);
  if (type === "service_delay" && !eta) return NextResponse.json({ error: "Enter the new arrival time." }, { status: 400 });

  const booking = await prisma.booking.findUnique({ where: { id } });
  if (!booking) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  if (type === "appointment_cancelled" && booking.status !== "cancelled") return NextResponse.json({ error: "Cancel the booking first." }, { status: 409 });
  if (type === "service_completed" && booking.status !== "completed") return NextResponse.json({ error: "Mark the booking complete first." }, { status: 409 });
  if (type === "booking_confirmed" && booking.status !== "confirmed") return NextResponse.json({ error: "Confirm the booking first." }, { status: 409 });

  const result = await notifyBooking(booking, type, { channels, manual: true, actorId: auth?.id || null, eta: eta || undefined, uniqueSuffix: `manual-${requestId}` });
  const sent = [result.email.status === "sent" && "email", result.sms.status === "sent" && "text"].filter(Boolean) as string[];
  const duplicate = result.email.status === "duplicate" || result.sms.status === "duplicate";
  const problems = (["email", "sms"] as const)
    .filter((c) => channels.includes(c) && (result[c].status === "failed" || result[c].status === "skipped"))
    .map((c) => `${c === "sms" ? "Text" : "Email"}: ${reasonText(result[c].reason) || result[c].status}`);
  if (!sent.length && !duplicate) return NextResponse.json({ error: `Nothing was delivered. ${problems.join(" · ")}`, result }, { status: 502 });
  return NextResponse.json({ success: true, message: duplicate && !sent.length ? "Already sent." : `Sent by ${sent.join(" and ")}.${problems.length ? ` ${problems.join(" · ")}` : ""}`, result });
}
