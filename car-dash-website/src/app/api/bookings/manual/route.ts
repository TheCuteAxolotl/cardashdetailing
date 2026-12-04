import { NextRequest, NextResponse } from "next/server";
import {
  BookingSlotConflictError,
  BookingSlotUnavailableError,
  createBookingWithSlotProtection,
} from "@/lib/booking-slot";
import { formatBookingTime, isDateString, normalizeBookingTime } from "@/lib/booking-availability";
import { getCurrentAccountFromRequest, hasStaffPermission } from "@/lib/permissions";
import { replaceBookingOwnerDetails } from "@/lib/booking-owner-details";
import { normalizePhoneNumber } from "@/lib/twilio-sms";
import { verbalSmsEnabled, VERBAL_SMS_SCRIPT, VERBAL_SMS_DISCLOSURE_VERSION, recordManualVerbalConsent } from "@/lib/notify/consent";
import { notifyBooking } from "@/lib/notify/booking-notices";
import { resolveOwnerPricing } from "@/lib/booking-catalog";
import { loadCatalogSource } from "@/lib/booking-catalog-source";
import { cleanConditionTags, withConditionNotes } from "@/lib/booking-conditions";

function clean(value: unknown, max = 300) {
  return String(value || "").trim().slice(0, max);
}

export async function GET(request: NextRequest) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!hasStaffPermission(auth, "bookings")) return NextResponse.json({ error: "Booking access required" }, { status: 403 });
  return NextResponse.json({ enabled: verbalSmsEnabled(), script: VERBAL_SMS_SCRIPT, version: VERBAL_SMS_DISCLOSURE_VERSION }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  try {
    const auth = await getCurrentAccountFromRequest(request);
    if (!hasStaffPermission(auth, "bookings")) {
      return NextResponse.json({ error: "Booking access required" }, { status: 403 });
    }

    const origin = request.headers.get("origin");
    if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== request.nextUrl.origin)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
    const body = await request.json();
    const customerName = clean(body.customerName, 120);
    let serviceName = clean(body.serviceName, 160) || "Outside Booking";
    const preferredDate = clean(body.preferredDate, 10);
    const preferredTime = clean(body.preferredTime, 30);
    const normalizedTime = normalizeBookingTime(preferredTime);

    if (!customerName) {
      return NextResponse.json({ error: "Customer name is required." }, { status: 400 });
    }
    if (!isDateString(preferredDate) || !normalizedTime) {
      return NextResponse.json({ error: "Choose a valid booking date and time." }, { status: 400 });
    }

    const quotedPriceRaw = body.quotedPrice === "" || body.quotedPrice == null ? null : Number(body.quotedPrice);
    let quotedPrice = quotedPriceRaw != null && Number.isFinite(quotedPriceRaw)
      ? Math.max(0, Math.round(quotedPriceRaw * 100) / 100)
      : null;
    // The dashboard form sends a service from the price list (or a custom one),
    // add-ons and a listed or custom price. Older callers still send a plain name and price.
    let priceLines: string[] = [];
    if (body.serviceKey !== undefined) {
      const priced = resolveOwnerPricing(body, await loadCatalogSource());
      if (!priced.ok) return NextResponse.json({ error: priced.error }, { status: 400 });
      serviceName = priced.serviceName;
      quotedPrice = priced.quotedPrice;
      priceLines = priced.noteLines;
    }
    const ownerNotes = clean(body.notes, 2000);
    const customerPhone = clean(body.customerPhone, 60);
    const normalizedPhone = normalizePhoneNumber(customerPhone);
    // Send by email and by SMS when the customer's documented consent permits it.
    const sendConfirmation = body.sendConfirmationSms !== false && body.sendConfirmation !== false;
    if (customerPhone && !normalizedPhone) {
      return NextResponse.json({ error: "Enter a valid customer phone number." }, { status: 400 });
    }
    const verbalYes = body.verbalSmsConsent === true;
    if (verbalYes && (!verbalSmsEnabled() || body.verbalDisclosureVersion !== VERBAL_SMS_DISCLOSURE_VERSION || !normalizedPhone || !auth?.id)) {
      return NextResponse.json({ error: "Verbal consent is unavailable. Uncheck it to save without new SMS permission." }, { status: 400 });
    }
    const baseNotes = [
      ...priceLines,
      "Booking source: Added manually from the Car Dash dashboard",
      `Scheduled: ${preferredDate} at ${formatBookingTime(normalizedTime)}`,
      "SMS consent: See communication consent history (manual booking)",
    ].filter(Boolean).join("\n");
    const conditionTags = cleanConditionTags(body.conditionTags);
    const notes = replaceBookingOwnerDetails(conditionTags.length ? withConditionNotes(baseNotes, conditionTags) : baseNotes, clean(body.serviceAddress, 500), ownerNotes);

    const booking = await createBookingWithSlotProtection({
      userId: null,
      vehicleId: null,
      serviceName,
      serviceMethod: "mobile",
      customerName,
      customerEmail: clean(body.customerEmail, 240),
      customerPhone,
      vehicleMake: clean(body.vehicleMake, 100) || "Not specified",
      vehicleModel: clean(body.vehicleModel, 100) || "Not specified",
      vehicleYear: clean(body.vehicleYear, 20) || "Not specified",
      vehicleTrim: clean(body.vehicleTrim, 100) || null,
      preferredDate,
      preferredTime,
      quotedPrice,
      notes,
      status: "confirmed",
    });

    let verbalConsentRecorded = false;
    if (verbalYes && normalizedPhone && auth?.id) {
      try {
        verbalConsentRecorded = await recordManualVerbalConsent({ phone: normalizedPhone, bookingId: booking.id, actorId: auth.id, disclosureVersion: body.verbalDisclosureVersion });
      } catch (error) { console.error("Could not record verbal SMS consent:", error); }
    }
    // A confirmed manual booking is saved even if sending fails. Report each
    // channel's real result so the dashboard never claims a failed send worked.
    let confirmationSms: { status: "sent" | "failed" | "skipped"; reason?: string } = { status: "skipped", reason: "disabled" };
    let confirmationEmail: { status: "sent" | "failed" | "skipped"; reason?: string } = { status: "skipped", reason: "disabled" };
    if (sendConfirmation) {
      try {
        const result = await notifyBooking(booking, "booking_confirmed", { manual: true, actorId: auth?.id || null, verbalEnrollment: verbalConsentRecorded });
        const map = (r: { status: string; reason?: string }) => ({ status: (r.status === "duplicate" ? "sent" : r.status) as "sent" | "failed" | "skipped", reason: r.reason });
        confirmationSms = map(result.sms);
        confirmationEmail = map(result.email);
      } catch (error) {
        console.error("Manual booking confirmation failed:", error);
        confirmationSms = { status: "failed", reason: "provider_error" };
        confirmationEmail = { status: "failed", reason: "provider_error" };
      }
    }

    return NextResponse.json({ booking, confirmationSms, confirmationEmail, verbalConsentRecorded }, { status: 201 });
  } catch (error) {
    console.error("Manual booking creation failed:", error);
    if (error instanceof BookingSlotConflictError || error instanceof BookingSlotUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    return NextResponse.json({ error: "Could not add the booking." }, { status: 500 });
  }
}
