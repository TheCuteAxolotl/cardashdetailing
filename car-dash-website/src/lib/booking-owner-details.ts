import { stripBookingPhotos, extractBookingPhotos, embedBookingPhotos } from "@/lib/booking-photos";

const START = "[[CAR_DASH_OWNER_NOTES]]";
const END = "[[/CAR_DASH_OWNER_NOTES]]";
const ADDRESS_LINE = /^[ \t]*Service address:[ \t]*([^\r\n]*)/gim;
const LEGACY_OWNER_LINE = /^Owner (?:scheduling )?notes:[ \t]*([^\r\n]*)\r?\n?/gim;
const ADDRESS_LEGACY = /^[ \t]*(?:(?:Customer|Owner(?: scheduling)?) notes:[ \t]*)?(?:Address|Customer address|Booking address|Mobile address|Service location|Address \/ owner notes):[ \t]*([^\r\n]*)/gim;
const missing = (value: string) => !value || /^(not specified|none|n\/a|unknown)$/i.test(value);
function streetLike(value: string) {
  return /^\d{1,7}\s+\S/.test(value) && /(?:\b(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|court|ct|way|boulevard|blvd|place|pl|circle|cir|terrace|ter|parkway|pkwy|trail|trl|highway|hwy)\b|\b\d{5}(?:-\d{4})?\b)/i.test(value);
}

export function bookingServiceAddress(notes: string | null | undefined): string {
  const source = stripBookingPhotos(notes).replace(/\[\[CAR_DASH_OWNER_NOTES\]\][\s\S]*?\[\[\/CAR_DASH_OWNER_NOTES\]\]/g, "").replace(/\\r?\\n|\\n/g, "\n");
  const matches = [...source.matchAll(ADDRESS_LINE)];
  const current = matches.at(-1)?.[1].trim() || "";
  if (current === "(cleared)") return "";
  if (!missing(current)) return current;
  const legacy = [...source.matchAll(ADDRESS_LEGACY)].reverse();
  for (const match of legacy) {
    const value = match[1].trim();
    if (!missing(value) && (!/Address \/ owner notes/i.test(match[0]) || streetLike(value))) return value;
  }
  // Older cash-maintenance records stored the address as the first raw line.
  // Only recognize a street-shaped value, not arbitrary customer instructions.
  const first = source.split(/\r?\n/)[0].trim();
  if (streetLike(first)) return first;
  const owner = [...source.matchAll(LEGACY_OWNER_LINE)].reverse().find(m => streetLike(m[1].trim()));
  if (owner) return owner[1].trim();
  const customer = source.match(/^Customer notes:[ \t]*([^\r\n]*)/im)?.[1].trim() || "";
  if (streetLike(customer)) return customer;
  // SMS/email conversion used to put plain address messages in Original message.
  // Do not interpret ordinary conversation or phone numbers as a location.
  const message = source.match(/^Original message:[ \t]*([^\r\n]*)/im)?.[1].trim() || "";
  if (streetLike(message)) return message;
  // Historical manual bookings sometimes put the service location in owner
  // notes. Only recover a specifically labeled or street-shaped first line;
  // customer-facing callers remove private owner notes before using this helper.
  const ownerBlock = bookingOwnerNotes(notes);
  const labeled = ownerBlock.match(/^(?:Service address|Address):[ \t]*([^\r\n]*)/im)?.[1].trim() || "";
  if (!missing(labeled)) return labeled;
  const ownerFirst = ownerBlock.split(/\r?\n/)[0].trim();
  return streetLike(ownerFirst) ? ownerFirst : "";
}

export function bookingOwnerNotes(notes: string | null | undefined): string {
  const text = stripBookingPhotos(notes);
  const start = text.indexOf(START);
  const end = text.indexOf(END, start + START.length);
  if (start >= 0 && end > start) return text.slice(start + START.length, end).trim();
  const old = [...text.matchAll(LEGACY_OWNER_LINE)].map(match => match[1].trim()).filter(Boolean);
  return old.join("\n");
}

/** Remove team-only notes from customer-facing booking payloads.
 * Keep original customer notes, addresses and photo evidence intact. */
export function customerVisibleBookingNotes(notes: string | null | undefined): string | null {
  if (notes == null) return null;
  return notes
    .replace(/\[\[CAR_DASH_OWNER_NOTES\]\][\s\S]*?\[\[\/CAR_DASH_OWNER_NOTES\]\]/g, "")
    .replace(LEGACY_OWNER_LINE, "")
    .trim();
}

/** Update only owner-controlled address/notes. Retain consent, price/duration,
 * original customer notes, discount identifiers, and attached booking photos. */
export function replaceBookingOwnerDetails(
  notes: string | null | undefined,
  address: string,
  ownerNotes: string
): string {
  const photos = extractBookingPhotos(notes);
  let text = stripBookingPhotos(notes);
  text = text.replace(/\[\[CAR_DASH_OWNER_NOTES\]\][\s\S]*?\[\[\/CAR_DASH_OWNER_NOTES\]\]/g, "");
  text = text.replace(LEGACY_OWNER_LINE, "");
  const safeAddress = address.replace(/[\r\n\t]+/g, " ").trim().slice(0, 500);
  text = text.replace(ADDRESS_LINE, "").trim();
  if (safeAddress || bookingServiceAddress(notes) || /Service address: \(cleared\)/i.test(String(notes))) text = [text, `Service address: ${safeAddress || "(cleared)"}`].filter(Boolean).join("\n");
  const safeNotes = ownerNotes.replaceAll(START, "").replaceAll(END, "").trim().slice(0, 4000);
  if (safeNotes) text = [text, `${START}\n${safeNotes}\n${END}`].filter(Boolean).join("\n\n");
  return embedBookingPhotos(text, photos);
}

