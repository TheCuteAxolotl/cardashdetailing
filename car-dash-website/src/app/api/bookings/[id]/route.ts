import { refreshBookingLoyalty } from "@/lib/loyalty-sync";
import { KEEP_SERVICE_KEY, replacePricingNoteLines, resolveOwnerPricing } from "@/lib/booking-catalog";
import { loadCatalogSource } from "@/lib/booking-catalog-source";
import { cleanConditionTags, withConditionNotes } from "@/lib/booking-conditions";
import { archiveBooking } from "@/lib/field-history";
import { notifyBooking } from "@/lib/notify/booking-notices";
import type { NotifyResult } from "@/lib/notify/notify";

function confirmationOutcome(result: NotifyResult | null) {
  const failed = { status: "failed", reason: "provider_error" };
  return { confirmationSms: result?.sms || failed, confirmationEmail: result?.email || failed };
}
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getCurrentAccountFromRequest,
  isOwnerAccount,
  hasStaffPermission,
} from "@/lib/permissions";
import { addBookingSystemMessage } from "@/lib/booking-chat";
import {
  activateBookingStatusWithSlotProtection,
  confirmBookingWithDetails,
  BookingSlotConflictError,
  BookingSlotUnavailableError,
  updateBookingScheduleWithSlotProtection,
  updateBookingDetailsWithSlotProtection,
} from "@/lib/booking-slot";
import { formatBookingTime, isDateString, normalizeBookingTime } from "@/lib/booking-availability";
import { replaceBookingOwnerDetails, bookingServiceAddress, bookingOwnerNotes } from "@/lib/booking-owner-details";


export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getCurrentAccountFromRequest(request);

    if (!hasStaffPermission(auth, "bookings")) {
      return NextResponse.json(
        { error: "Not authorized" },
        { status: 403 }
      );
    }

    const body = await request.json();
    const params = await context.params;
    const existing = await prisma.booking.findUnique({ where: { id: params.id } });

    if (!existing) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    if (body.action === "editDetails") {
      // An edit is not a new booking, a status change, or a quote conversion.
      // Keep website consent, source metadata, photo evidence and original customer notes.
      const date = String(body.preferredDate ?? existing.preferredDate ?? "").trim();
      const time = String(body.preferredTime ?? existing.preferredTime ?? "").trim();
      if (!((!date && !time) || (isDateString(date) && normalizeBookingTime(time)))) {
        return NextResponse.json({ error: "Provide both an appointment date and time, or leave both blank for an unscheduled booking." }, { status: 400 });
      }
      if (typeof body.updatedAt === "string" && body.updatedAt &&
          new Date(body.updatedAt).getTime() !== existing.updatedAt.getTime()) {
        return NextResponse.json({ error: "This booking was updated elsewhere. Refresh before saving your changes." }, { status: 409 });
      }
      const clean = (key: string, max: number, fallback: string) =>
        body[key] === undefined ? fallback : String(body[key] ?? "").trim().slice(0, max);
      const customerName = clean("customerName", 150, existing.customerName);
      const serviceName = clean("serviceName", 240, existing.serviceName);
      const customerEmail = clean("customerEmail", 240, existing.customerEmail);
      const customerPhone = clean("customerPhone", 60, existing.customerPhone);
      if (!customerName || !serviceName) {
        return NextResponse.json({ error: "Customer name and service are required." }, { status: 400 });
      }
      if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
        return NextResponse.json({ error: "Enter a valid email address or leave it blank." }, { status: 400 });
      }
      const price = body.quotedPrice === undefined ? existing.quotedPrice :
        body.quotedPrice === "" || body.quotedPrice === null ? null : Number(body.quotedPrice);
      if (price !== null && (typeof price !== "number" || !Number.isFinite(price) || price < 0 || price > 100000)) {
        return NextResponse.json({ error: "Enter a valid booking price." }, { status: 400 });
      }
      const address = String(body.serviceAddress ?? "").trim();
      const ownerNotes = String(body.ownerNotes ?? "").trim();
      if (address.length > 500 || ownerNotes.length > 4000) {
        return NextResponse.json({ error: "Address or notes are too long." }, { status: 400 });
      }
      const nextNotes = replaceBookingOwnerDetails(existing.notes, address, ownerNotes);
      const before = normalizeBookingTime(existing.preferredTime);
      const after = normalizeBookingTime(time);
      const scheduleChanged = (existing.preferredDate || "") !== date || before !== after;
      const booking = await updateBookingDetailsWithSlotProtection(existing.id, {
        customerName, customerEmail, customerPhone,
        serviceName,
        vehicleYear: clean("vehicleYear", 20, existing.vehicleYear),
        vehicleMake: clean("vehicleMake", 100, existing.vehicleMake),
        vehicleModel: clean("vehicleModel", 100, existing.vehicleModel),
        vehicleTrim: clean("vehicleTrim", 100, existing.vehicleTrim || "") || null,
        quotedPrice: price, notes: nextNotes,
      }, date, time);
      if (scheduleChanged) {
        const when = `${date} at ${formatBookingTime(time)}`;
        try {
          await addBookingSystemMessage(booking.id, `Appointment time updated to ${when}.`);
        } catch (error) {
          console.error("Booking chat schedule update failed:", error);
        }
        // Text (if opted in) and email the new time. Consent and the
        // reassigned-number check happen inside the notifier.
        if (booking.status !== "cancelled") {
          try { await notifyBooking(booking, "appointment_rescheduled"); }
          catch (error) { console.error("Booking schedule update notification failed:", error); }
        }
      }
      return NextResponse.json(booking, { status: 200 });
    }

    if (body.action === "confirmWithDetails") {
      const date=String(body.preferredDate||"").trim(), time=String(body.preferredTime||"").trim();
      if(!isDateString(date)||!normalizeBookingTime(time)||!String(body.customerName||"").trim()||!String(body.serviceName||"").trim()) return NextResponse.json({error:"Name, service, date and time are required."},{status:400});
      let price=body.quotedPrice===""||body.quotedPrice==null?null:Number(body.quotedPrice);
      if(price!==null&&(!Number.isFinite(price)||price<0)) return NextResponse.json({error:"Enter a valid price."},{status:400});
      const details: Record<string,string>={};
      for(const field of ["customerName","customerEmail","customerPhone","vehicleMake","vehicleModel","vehicleYear","vehicleTrim","serviceName"]) details[field]=String(body[field]??existing[field as keyof typeof existing]??"").trim().slice(0,240);
      // Preserve original consent, evidence and duration metadata. Choosing a new
      // service, add-ons or price replaces only the saved price lines.
      let notes=existing.notes||"";
      if(body.serviceKey!==undefined&&body.serviceKey!==KEEP_SERVICE_KEY){
        const priced=resolveOwnerPricing(body,await loadCatalogSource());
        if(!priced.ok) return NextResponse.json({error:priced.error},{status:400});
        details.serviceName=priced.serviceName;
        price=priced.quotedPrice;
        notes=replacePricingNoteLines(notes,priced.noteLines);
      }
      if(body.conditionTags!==undefined) notes=withConditionNotes(notes,cleanConditionTags(body.conditionTags));
      const extra=String(body.notes||"").trim().slice(0,2000);
      const updatedNotes = replaceBookingOwnerDetails(
        extra && extra !== notes ? notes + "\nOwner scheduling notes: " + extra : notes,
        body.serviceAddress !== undefined ? String(body.serviceAddress || "").trim().slice(0, 500) : bookingServiceAddress(notes),
        body.notes !== undefined ? extra : bookingOwnerNotes(notes)
      );
      const booking=await confirmBookingWithDetails(existing.id,{...details,quotedPrice:price,notes:updatedNotes},date,time);
      if (booking && existing.status !== "confirmed") {
        let result: NotifyResult | null = null;
        try { result = await notifyBooking(booking, "booking_confirmed"); }
        catch (error) { console.error("Booking confirmation notification failed:", error); }
        return NextResponse.json({ ...booking, ...confirmationOutcome(result) });
      }
      return NextResponse.json(booking);
    }

    const wantsScheduleChange = body.preferredDate !== undefined || body.preferredTime !== undefined;
    if (wantsScheduleChange) {
      const preferredDate = String(body.preferredDate || "").trim();
      const preferredTime = String(body.preferredTime || "").trim();
      if (!isDateString(preferredDate) || !normalizeBookingTime(preferredTime)) {
        return NextResponse.json({ error: "Choose a valid booking date and time." }, { status: 400 });
      }

      const booking = await updateBookingScheduleWithSlotProtection(
        existing.id,
        preferredDate,
        preferredTime
      );
      const when = `${preferredDate} at ${formatBookingTime(preferredTime)}`;

      try {
        await addBookingSystemMessage(booking.id, `Appointment time updated to ${when}.`);
      } catch (error) {
        console.error("Booking schedule chat message failed:", error);
      }

      if (booking.status !== "cancelled") {
        try { await notifyBooking(booking, "appointment_rescheduled"); }
        catch (error) { console.error("Booking reschedule notification failed:", error); }
      }

      return NextResponse.json(booking, { status: 200 });
    }

    const nextStatus = String(body.status || "").trim().toLowerCase();
    if (!["pending", "confirmed", "completed", "cancelled"].includes(nextStatus)) {
      return NextResponse.json({ error: "Invalid booking status" }, { status: 400 });
    }

    const booking = nextStatus === "pending" || nextStatus === "confirmed"
      ? await activateBookingStatusWithSlotProtection(existing.id, nextStatus)
      : await prisma.booking.update({ where: { id: existing.id }, data: { status: nextStatus } });

    if (!booking) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    if (existing.status !== booking.status) {
      try {
        await addBookingSystemMessage(
          booking.id,
          `Booking status changed to ${booking.status[0].toUpperCase() + booking.status.slice(1)}.`
        );
      } catch (error) {
        console.error("Booking chat status message failed:", error);
      }

      const notice = booking.status === "confirmed" ? "booking_confirmed" as const
        : booking.status === "cancelled" ? "appointment_cancelled" as const
        : booking.status === "completed" ? "service_completed" as const : null;
      if (notice) {
        let result: NotifyResult | null = null;
        try { result = await notifyBooking(booking, notice); }
        catch (error) { console.error("Booking status notification failed:", error); }
        if (notice === "booking_confirmed") return NextResponse.json({ ...booking, ...confirmationOutcome(result) });
      }
    }

    if (booking.status === "completed") await refreshBookingLoyalty(booking.id);
    return NextResponse.json(booking, { status: 200 });
  } catch (error) {
    console.error("Error updating booking:", error);
    if (error instanceof BookingSlotConflictError || error instanceof BookingSlotUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }

    return NextResponse.json(
      { error: "Failed to update booking" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getCurrentAccountFromRequest(request);

    // Only the owner can permanently delete bookings.
    if (!auth || !isOwnerAccount(auth)) {
      return NextResponse.json(
        { error: "Owner access required" },
        { status: 403 }
      );
    }

    const params = await context.params;

    const booking = await prisma.booking.findUnique({
      where: { id: params.id },
      select: { id: true, status: true },
    });

    if (!booking) {
      return NextResponse.json(
        { error: "Booking not found" },
        { status: 404 }
      );
    }

    // Keep active requests protected from accidental deletion.
    if (!["completed", "cancelled"].includes(booking.status)) {
      return NextResponse.json(
        { error: "Only completed or cancelled bookings can be deleted." },
        { status: 400 }
      );
    }

    const archived=await prisma.$transaction(tx=>archiveBooking(tx,params.id,auth!));
    if(!archived)return NextResponse.json({error:"Booking changed. Refresh before archiving."},{status:409});

    return NextResponse.json({
      success: true,
      message: "Booking moved to owner history.",
    });
  } catch (error) {
    console.error("Error deleting booking:", error);

    return NextResponse.json(
      { error: "Failed to delete booking" },
      { status: 500 }
    );
  }
}

