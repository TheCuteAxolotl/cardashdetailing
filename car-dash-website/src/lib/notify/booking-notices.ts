import "server-only";
import type { Booking } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatBookingTime, normalizeBookingTime } from "@/lib/booking-availability";
import { bookingServiceAddress } from "@/lib/booking-owner-details";
import { getBookingChatUrl } from "@/lib/booking-chat";
import { ensureBookingReference } from "@/lib/booking-reference";
import { appointmentReminderBody, appointmentReminderKey, DEFAULT_REMINDER_TIMEZONE } from "@/lib/detail-appointment-reminders";
import { legacyBookingConsent } from "@/lib/notify/consent";
import { notifyCustomer, type Channel, type NotificationType, type NotifyResult } from "@/lib/notify/notify";
import type { EmailRow } from "@/lib/notify/templates";

export type BookingNoticeType = Extract<NotificationType,
  "booking_request_received" | "booking_confirmed" | "appointment_reminder" | "appointment_rescheduled" |
  "appointment_cancelled" | "detailer_on_the_way" | "service_delay" | "service_completed">;

function oneLine(value: string | null | undefined) {
  return String(value || "").replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
}
function vehicleOf(b: Booking) {
  return [b.vehicleYear, b.vehicleMake, b.vehicleModel, b.vehicleTrim].map(oneLine).filter((v) => v && !/^not specified$/i.test(v)).join(" ");
}
function dateOf(b: Booking) {
  if (!b.preferredDate || !/^\d{4}-\d{2}-\d{2}$/.test(b.preferredDate)) return "To be scheduled";
  return new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${b.preferredDate}T12:00:00Z`));
}
function money(value: number | null) {
  return value !== null && Number.isFinite(value) && value > 0 ? `$${value.toFixed(2)}` : "";
}
/** The appointment slot a notice is about, so a reschedule gets fresh notices. */
function slotOf(b: Booking) {
  return `${b.preferredDate || "none"}T${normalizeBookingTime(b.preferredTime) || "none"}`;
}

/**
 * Builds and sends one booking notice through the central notifier.
 * Dedupe keys include the appointment slot where it matters, so the same
 * notice is never sent twice for the same appointment, but a rescheduled
 * appointment gets its own confirmation and reminder.
 */
export async function notifyBooking(booking: Booking, type: BookingNoticeType, options: {
  channels?: Channel[]; manual?: boolean; actorId?: string | null; eta?: string; retry?: boolean; uniqueSuffix?: string; verbalEnrollment?: boolean;
} = {}): Promise<NotifyResult> {
  const first = oneLine(booking.customerName).split(" ")[0] || "there";
  const chatUrl = getBookingChatUrl(booking.id, booking.customerEmail, Boolean(booking.userId));
  let reference = "";
  try { reference = await ensureBookingReference(booking.id); } catch { reference = booking.id.slice(-8).toUpperCase(); }
  const when = `${dateOf(booking)} at ${formatBookingTime(booking.preferredTime)} (CT)`;
  const address = oneLine(bookingServiceAddress(booking.notes));
  const vehicle = vehicleOf(booking);
  const total = money(booking.quotedPrice);
  const service = oneLine(booking.serviceName);
  const rows: EmailRow[] = [
    { label: "Service", value: service },
    { label: "Vehicle", value: vehicle },
    { label: "Date & time", value: booking.preferredDate ? when : "To be scheduled" },
    { label: "Location", value: address },
    { label: "Total", value: total },
  ];
  const slot = slotOf(booking);

  let key = `${type}:${booking.id}:${slot}`;
  let sms = "";
  let subject = "";
  let heading = "";
  let intro = "";
  let note: string | undefined;
  let stillValid: (() => Promise<boolean>) | undefined;
  const statusIs = (status: string) => async () => {
    const current = await prisma.booking.findUnique({ where: { id: booking.id }, select: { status: true, preferredDate: true, preferredTime: true } });
    return Boolean(current && current.status === status && current.preferredDate === booking.preferredDate
      && normalizeBookingTime(current.preferredTime) === normalizeBookingTime(booking.preferredTime));
  };

  switch (type) {
    case "booking_request_received":
      key = `${type}:${booking.id}`;
      sms = `Car Dash Detailing: We received your booking request for ${service}${total ? ` (${total})` : ""}${booking.preferredDate ? `, requested for ${when}` : ""}. We'll let you know when it's confirmed. Booking chat: ${chatUrl}`;
      subject = "We received your booking request — Car Dash Detailing";
      heading = "Booking request received";
      intro = "Thanks for booking with Car Dash Detailing. We'll review your request and confirm your appointment shortly.";
      break;
    case "booking_confirmed":
      sms = `Car Dash Detailing: Your ${service} appointment is confirmed for ${when}.${total ? ` Total: ${total}.` : ""}${address ? ` Location: ${address}.` : ""} Reply with questions. Booking chat: ${chatUrl}`;
      subject = `Confirmed: ${service} on ${dateOf(booking)}`;
      heading = "Your appointment is confirmed";
      intro = "You're all set. We bring our own water and power, so there's nothing to prepare beyond clear access to the vehicle.";
      note = "Please remove personal valuables before we arrive. Need to change anything? Reply to this email or use your booking chat.";
      stillValid = statusIs("confirmed");
      break;
    case "appointment_reminder": {
      const reminderKey = appointmentReminderKey(booking);
      key = reminderKey || `${type}:${booking.id}:${slot}`;
      sms = appointmentReminderBody(booking, DEFAULT_REMINDER_TIMEZONE, options.manual ? "manual" : "automatic");
      subject = `Reminder: your Car Dash appointment ${options.manual ? "is coming up" : "is in about 2 hours"}`;
      heading = options.manual ? "Your appointment is coming up" : "See you in about 2 hours";
      intro = "Just a quick reminder about your upcoming detail.";
      note = "Please remove personal valuables and make sure the vehicle is accessible.";
      // Automatic reminders also respect the per-appointment "reminders off" switch.
      stillValid = options.manual ? statusIs("confirmed") : async () => {
        if (!(await statusIs("confirmed")())) return false;
        return !(await prisma.siteContent.findUnique({ where: { key: `booking-reminders-off:${booking.id}` }, select: { key: true } }));
      };
      break;
    }
    case "appointment_rescheduled":
      sms = `Car Dash Detailing: Your ${service} appointment was moved to ${when}. Reply with questions. Booking chat: ${chatUrl}`;
      subject = `Updated: your appointment is now ${dateOf(booking)}`;
      heading = "Your appointment time changed";
      intro = `Your ${service} appointment has a new date and time.`;
      stillValid = async () => {
        const current = await prisma.booking.findUnique({ where: { id: booking.id }, select: { status: true, preferredDate: true, preferredTime: true } });
        return Boolean(current && current.status !== "cancelled" && current.preferredDate === booking.preferredDate && normalizeBookingTime(current.preferredTime) === normalizeBookingTime(booking.preferredTime));
      };
      break;
    case "appointment_cancelled":
      sms = `Car Dash Detailing: Your ${service} booking for ${when} has been canceled. Reply if you'd like to reschedule. Booking chat: ${chatUrl}`;
      subject = "Your Car Dash appointment was canceled";
      heading = "Appointment canceled";
      intro = `Your ${service} appointment has been canceled. If you'd like to pick a new time, just reply to this email.`;
      stillValid = async () => (await prisma.booking.findUnique({ where: { id: booking.id }, select: { status: true } }))?.status === "cancelled";
      break;
    case "detailer_on_the_way":
      key = `${type}:${booking.id}:${slot}:${options.uniqueSuffix || "now"}`;
      sms = options.eta
        ? `Car Dash Detailing: Your detailer is on the way and should arrive around ${oneLine(options.eta).slice(0, 80)}. See you soon!`
        : "Car Dash Detailing: Your detailer is on the way. See you soon!";
      subject = "Your Car Dash detailer is on the way";
      heading = "Your detailer is on the way";
      intro = options.eta ? `We expect to arrive around ${oneLine(options.eta).slice(0, 80)}.` : "We're headed to you now.";
      break;
    case "service_delay":
      key = `${type}:${booking.id}:${slot}:${options.uniqueSuffix || "now"}`;
      sms = `Car Dash Detailing: We're running a little behind${options.eta ? ` and now expect to arrive around ${oneLine(options.eta).slice(0, 80)}` : ""}. Sorry for the wait!`;
      subject = "Quick update: we're running a little behind";
      heading = "We're running a little behind";
      intro = options.eta ? `Our new arrival estimate is ${oneLine(options.eta).slice(0, 80)}. Thanks for your patience.` : "Thanks for your patience. We'll be there as soon as we can.";
      break;
    case "service_completed":
      key = `${type}:${booking.id}`;
      sms = `Car Dash Detailing: Your ${service} is complete.${total ? ` Total: ${total}.` : ""} Thank you for choosing Car Dash Detailing! Questions? Reply to this text. Booking chat: ${chatUrl}`;
      subject = "Your detail is complete — thank you!";
      heading = "Your detail is complete";
      intro = "Thank you for choosing Car Dash Detailing. If anything isn't right, reply to this email and we'll make it right.";
      stillValid = async () => (await prisma.booking.findUnique({ where: { id: booking.id }, select: { status: true } }))?.status === "completed";
      break;
  }
  if (type === "booking_confirmed" && options.verbalEnrollment) sms += "\nYou agreed to receive Car Dash Detailing service texts. Message frequency varies; message and data rates may apply.";
  if (options.uniqueSuffix && !["detailer_on_the_way", "service_delay"].includes(type)) key += `:${options.uniqueSuffix}`;

  return notifyCustomer({
    type, key,
    customerName: booking.customerName,
    phone: booking.customerPhone,
    email: booking.customerEmail,
    legacyConsent: legacyBookingConsent(booking),
    bookingId: booking.id,
    channels: options.channels, manual: options.manual, actorId: options.actorId, retry: options.retry,
    alertOnFailure: type === "booking_confirmed",
    stillValid,
    sms: { body: sms },
    email_: {
      subject,
      content: {
        preheader: intro, heading, greeting: `Hi ${first},`, intro, rows, note, reference,
        button: { label: "Open booking chat", url: chatUrl },
      },
    },
  });
}

/** Reminder sweep shared by cron: due confirmed bookings, one notice per slot. */
export { appointmentReminderKey };
