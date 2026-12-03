import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { BOOKING_AVAILABILITY_KEY, normalizeBookingTime, parseBookingAvailabilityConfig } from "@/lib/booking-availability";
import { notifyBooking } from "@/lib/notify/booking-notices";
import { retryTemporaryFailures } from "@/lib/notify/notify";
import { processEmailBounces } from "@/lib/notify/bounces";
import { remindersOffFor } from "@/lib/notify/owner-alerts";
import {
  appointmentReminderKey,
  DEFAULT_REMINDER_TIMEZONE,
  isDueForReminder,
  reminderDateCandidates,
} from "@/lib/detail-appointment-reminders";

export const dynamic = "force-dynamic";
export const maxDuration = 60;


/**
 * Vercel Cron runs every five minutes. Each due confirmed booking gets ONE
 * reminder per channel for that date/time, even when runs overlap: a text when
 * the customer has current SMS consent, and an email either way.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const now = new Date();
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

    const candidates = await prisma.booking.findMany({
      where: {
        status: "confirmed",
        preferredDate: { in: reminderDateCandidates(now, timezone) },
      },
      orderBy: { preferredTime: "asc" },
    });

    const totals = { candidates: candidates.length, sent: 0, emailOnly: 0, skipped: 0, remindersOff: 0, failed: 0, retried: 0 };
    // Appointments the owner switched reminders off for (the customer's plan stays active).
    const off = await remindersOffFor(candidates.map((c) => c.id));

    for (const candidate of candidates) {
      if (!isDueForReminder(candidate, now, timezone)) { totals.skipped++; continue; }
      if (off.has(candidate.id)) { totals.remindersOff++; continue; }
      const key = appointmentReminderKey(candidate);
      if (!key) { totals.skipped++; continue; }
      // Reminders sent by the previous system used this SiteContent claim.
      const oldClaim = await prisma.siteContent.findUnique({ where: { key }, select: { value: true } });
      if (oldClaim) { totals.skipped++; continue; }
      try {
        // Consent, opt-outs, released numbers and duplicate protection are all
        // checked inside the notifier; the booking is re-read right before
        // sending, so canceled or rescheduled jobs never get the old reminder.
        const result = await notifyBooking(candidate, "appointment_reminder");
        if (result.sms.status === "sent") totals.sent++;
        else if (result.email.status === "sent") totals.emailOnly++;
        else if (result.sms.status === "duplicate" || result.email.status === "duplicate" || result.sms.reason === "no_longer_valid") totals.skipped++;
        else totals.failed++;
      } catch (error) {
        console.error("Appointment reminder failed:", candidate.id, error);
        totals.failed++;
      }
    }

    // Safe retries for notices that hit a temporary problem earlier.
    try { totals.retried = (await retryTemporaryFailures()).resent; }
    catch (error) { console.error("Notification retry sweep failed:", error); }
    try { await processEmailBounces(); }
    catch (error) { console.error("Bounce check failed:", error); }

    return NextResponse.json(totals, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Appointment reminder cron error:", error);
    return NextResponse.json({ error: "Could not process appointment reminders." }, { status: 500 });
  }
}
