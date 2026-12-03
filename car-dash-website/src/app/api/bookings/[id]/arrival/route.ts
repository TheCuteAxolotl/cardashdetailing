import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentAccountFromRequest, hasStaffPermission } from "@/lib/permissions";
import { notifyBooking } from "@/lib/notify/booking-notices";
import { reasonText } from "@/lib/notify/notify";

/**
 * "On my way" / arrival-time update. Kept for existing buttons; it now goes
 * through the central notifier, so it's texted only with current consent and
 * emailed otherwise. Older screens send no channel list, so both are tried.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getCurrentAccountFromRequest(request);
    if (!hasStaffPermission(auth, "bookings")) return NextResponse.json({ error: "Staff access required." }, { status: 403 });
    const { id } = await context.params;
    const booking = await prisma.booking.findUnique({ where: { id } });
    if (!booking) return NextResponse.json({ error: "Booking not found." }, { status: 404 });

    const payload = await request.json().catch(() => ({}));
    const mode = String(payload.mode || "").trim();
    const eta = String(payload.eta || "").trim().slice(0, 80);
    if (mode !== "on_the_way" && mode !== "eta") return NextResponse.json({ error: "Choose an arrival update type." }, { status: 400 });
    if (mode === "eta" && !eta) return NextResponse.json({ error: "Enter the expected arrival time." }, { status: 400 });
    const channels = Array.isArray(payload.channels) ? payload.channels.filter((c: unknown) => c === "sms" || c === "email") : undefined;
    const requestId = String(payload.requestId || Date.now()).replace(/[^a-zA-Z0-9-]/g, "").slice(0, 60);

    const result = await notifyBooking(booking, "detailer_on_the_way", { channels, eta: eta || undefined, manual: true, actorId: auth?.id || null, uniqueSuffix: `manual-${requestId}` });
    const sent = [result.sms.status === "sent" && "text", result.email.status === "sent" && "email"].filter(Boolean);
    if (!sent.length) {
      return NextResponse.json({ error: `Arrival update not delivered. Text: ${reasonText(result.sms.reason) || result.sms.status}. Email: ${reasonText(result.email.reason) || result.email.status}.` }, { status: 502 });
    }
    return NextResponse.json({ success: true, message: `Arrival update sent by ${sent.join(" and ")}.`, result });
  } catch (error) {
    console.error("Arrival update failed:", error);
    return NextResponse.json({ error: "Could not send the arrival update." }, { status: 500 });
  }
}
