import { appendLoyaltyEvent, type LoyaltyCard } from "./loyalty";

export type LoyaltyBooking = {
  id: string; vehicleId?: string | null; customerName: string; customerPhone: string; vehicleYear: string;
  vehicleMake: string; vehicleModel: string; vehicleTrim?: string | null;
  serviceName: string; preferredDate?: string | null; createdAt: Date | string;
  reference: string; paid: boolean;
};

const normalized = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
export function loyaltyPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
}
export function loyaltyIdentity(customer: string, phone: string, vehicle: string) {
  const p = loyaltyPhone(phone);
  if (p.length < 10 || !normalized(customer) || !normalized(vehicle)) return "";
  return JSON.stringify([normalized(customer), p, normalized(vehicle)]);
}
export function bookingVehicle(booking: LoyaltyBooking) {
  const valid = (part?: string | null) => !!part?.trim() && !/^(?:not specified|unknown|n\/a|none|other)$/i.test(part.trim());
  if (!valid(booking.vehicleMake) || !valid(booking.vehicleModel) || !valid(booking.vehicleYear)) return "";
  return [booking.vehicleYear, booking.vehicleMake, booking.vehicleModel, booking.vehicleTrim].filter(valid).join(" ");
}
const refKey = (ref: string) => ref.trim().toLowerCase();
export function matchesBookingReference(event: { reference: string; bookingId?: string }, booking: LoyaltyBooking) {
  return event.bookingId === booking.id || (!!event.reference && [booking.id, booking.reference, "booking-paid-" + booking.id, "booking-paid:" + booking.id].map(refKey).includes(refKey(event.reference)));
}
export function mergeBookingIntoCard(card: LoyaltyCard, booking: LoyaltyBooking, now: string) {
  const date = booking.preferredDate && /^\d{4}-\d{2}-\d{2}$/.test(booking.preferredDate) ? booking.preferredDate : new Date(booking.createdAt).toISOString().slice(0, 10);
  // Preserve manual opening credits and unreferenced historical visits. Their booking
  // provenance is unknown, so adding a historical punch could double-credit.
  const reversed = new Set(card.events.filter(e => e.type === "void").map(e => e.targetId));
  const previous = card.events.find(e => matchesBookingReference(e, booking));
  const existing = Boolean(previous);
  const manualHistory = card.events.some(e => !reversed.has(e.id) && e.credits > 0 && !e.bookingId && !e.reference && date <= e.date);
  const flag = previous && reversed.has(previous.id) ? "history-review" : existing ? "recorded" : !booking.paid ? "payment-review" : manualHistory ? "history-review" : "recorded";
  let next = card;
  if (!existing && booking.paid && !manualHistory) {
    next = appendLoyaltyEvent(card, {
      id: "booking:" + booking.id, bookingId: booking.id, type: "visit", credits: 1, date,
      service: booking.serviceName, reference: booking.reference || booking.id,
      notes: "Automatically verified from completed work and paid booking invoice.",
      recordedAt: now, actor: "Car Dash · automatic"
    });
  }
  const linked = { id: booking.id, date, service: booking.serviceName, reference: booking.reference || booking.id, state: flag } as const;
  const prior = next.bookings?.find(b => b.id === booking.id);
  if (prior && JSON.stringify(prior) === JSON.stringify(linked)) return next;
  return { ...next, version: next === card ? card.version + 1 : next.version, bookings: [...(next.bookings || []).filter(b => b.id !== booking.id), linked] };
}
