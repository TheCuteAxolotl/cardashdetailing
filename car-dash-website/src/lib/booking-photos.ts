/** Safety cap per booking; the form does not advertise a limit. */
export const MAX_BOOKING_PHOTOS = 100;

/** A legacy inline photo or a photo uploaded to Vercel Blob under booking-photos/. */
export function isBookingPhoto(item: unknown): item is string {
  if (typeof item !== "string") return false;
  if (/^data:image\/(?:jpeg|png|webp);base64,/i.test(item)) return item.length <= 650000;
  try {
    const url = new URL(item);
    return url.protocol === "https:" && url.hostname.endsWith(".public.blob.vercel-storage.com") && url.pathname.startsWith("/booking-photos/") && item.length < 400;
  } catch {
    return false;
  }
}

const START = "[[CAR_DASH_BOOKING_PHOTOS]]";
const END = "[[/CAR_DASH_BOOKING_PHOTOS]]";

export function embedBookingPhotos(notes: string, photos: string[]) {
  const clean = stripBookingPhotos(notes).trim();
  if (!photos.length) return clean;
  return `${clean}${clean ? "\n\n" : ""}${START}${JSON.stringify(photos)}${END}`;
}

export function extractBookingPhotos(notes: string | null | undefined): string[] {
  const value = String(notes || "");
  const start = value.indexOf(START);
  const end = value.indexOf(END, start + START.length);
  if (start < 0 || end < 0) return [];
  try {
    const parsed = JSON.parse(value.slice(start + START.length, end));
    return Array.isArray(parsed)
      ? parsed.filter(isBookingPhoto).slice(0, MAX_BOOKING_PHOTOS)
      : [];
  } catch {
    return [];
  }
}

export function stripBookingPhotos(notes: string | null | undefined) {
  const value = String(notes || "");
  const start = value.indexOf(START);
  const end = value.indexOf(END, start + START.length);
  if (start < 0 || end < 0) return value;
  return `${value.slice(0, start)}${value.slice(end + END.length)}`.trim();
}
