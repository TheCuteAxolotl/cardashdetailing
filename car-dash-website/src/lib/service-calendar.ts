// Shared owner-only calendar presentation and booked-value calculations.
// Service color is independent of workflow status; explicit owner overrides win.
export const SERVICE_COLORS = [
  { key: "full", label: "Full / combination details", color: "#d6b779" },
  { key: "interior", label: "Interior details", color: "#65b99a" },
  { key: "exterior", label: "Exterior details", color: "#aab4bf" },
  { key: "ceramic", label: "Ceramic coatings", color: "#82b7ef" },
  { key: "paint", label: "Paint correction", color: "#e9a76e" },
  { key: "maintenance", label: "Maintenance", color: "#56c8cb" },
  { key: "express", label: "Express details", color: "#c099f2" },
  { key: "other", label: "Other services", color: "#ea8eab" },
] as const;

export function serviceLabel(value?: string | null): string {
  return (value || "Other service").trim().replace(/\s+[—–-]\s+(?:sedan|coupe|suv\/crv|truck\/3 row suv|truck\/suv|suv|truck)$/i, "").trim() || "Other service";
}

export function serviceCategory(value?: string | null) {
  const name = serviceLabel(value).toLowerCase();
  // More specific names must precede generic "full" and "detail" matches.
  const key = /maintenance|biweekly|bi-weekly|every two weeks/.test(name) ? "maintenance"
    : /\bceramic\b.*\b(coating|coat|warranty)\b|\b(coating|coat)\b.*\bceramic\b|\b(3|5|7|8|9|10)[ -]?(year|yr)\b/.test(name) ? "ceramic"
    : /paint (correction|enhancement)|\b[123][ -]?step\b|polish/.test(name) ? "paint"
    : /\bexpress\b/.test(name) ? "express"
    : /interior.*exterior|exterior.*interior|\b(full|signature|essential|premium|complete) (car )?detail\b/.test(name) ? "full"
    : /interior|seat shampoo|carpet|extraction|pet hair|odor|headliner/.test(name) ? "interior"
    : /exterior|hand wash|\bwash\b|wheel|headlight|engine bay|wax|sealant|undercarriage|underbody/.test(name) ? "exterior"
    : /\bceramic\b|\bcoating\b/.test(name) ? "ceramic"
    : "other";
  return SERVICE_COLORS.find(category => category.key === key)!;
}

type CalendarBooking = { id: string; serviceName?: string | null; status?: string | null; quotedPrice?: number | null };
export function serviceColor(booking: CalendarBooking, overrides: Record<string, string> = {}): string {
  const override = overrides[booking.id];
  return override && /^#[0-9a-f]{6}$/i.test(override) ? override : serviceCategory(booking.serviceName).color;
}

export function isCancelled(booking: CalendarBooking): boolean {
  return ["cancelled", "canceled"].includes(String(booking.status || "").toLowerCase());
}
export function isBooked(booking: CalendarBooking): boolean {
  return ["confirmed", "completed", "accepted", "approved"].includes(String(booking.status || "").toLowerCase());
}

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2 });
export function calendarMoney(value: number): string {
  return Number.isInteger(value) ? currency.format(value) : value.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export function bookingPrice(booking: CalendarBooking): number | null {
  const value = booking.quotedPrice;
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}
export function bookingPriceLabel(booking: CalendarBooking): string {
  const value = bookingPrice(booking);
  return value === null ? "Price TBD" : calendarMoney(value);
}
export function bookedTotals(bookings: CalendarBooking[]) {
  const booked = bookings.filter(isBooked);
  let cents = 0, unpriced = 0;
  for (const booking of booked) {
    const price = bookingPrice(booking);
    if (price === null) unpriced++;
    else cents += Math.round(price * 100);
  }
  return { count: booked.length, total: cents / 100, unpriced };
}

export function serviceBreakdown(bookings: CalendarBooking[]) {
  const groups = new Map<string, { label: string; color: string; count: number; cents: number; min: number | null; max: number | null; unpriced: number }>();
  for (const booking of bookings.filter(isBooked)) {
    const label = serviceLabel(booking.serviceName);
    const key = label.toLowerCase();
    const group = groups.get(key) || { label, color: serviceCategory(label).color, count: 0, cents: 0, min: null, max: null, unpriced: 0 };
    group.count++;
    const price = bookingPrice(booking);
    if (price === null) group.unpriced++;
    else {
      group.cents += Math.round(price * 100);
      group.min = group.min === null ? price : Math.min(group.min, price);
      group.max = group.max === null ? price : Math.max(group.max, price);
    }
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.cents - a.cents || a.label.localeCompare(b.label)).map(group => ({
    ...group,
    total: group.cents / 100,
    priceLabel: group.min === null || group.max === null ? "Price TBD" : group.min === group.max ? calendarMoney(group.min) : calendarMoney(group.min) + "–" + calendarMoney(group.max),
  }));
}
