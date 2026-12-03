export type Promotion = {
  id: string;
  title: string;
  enabled: boolean;
  scope: "all" | "category" | "package" | "service" | "addon";
  target: string;
  type: "percent" | "fixed";
  amount: number;
  startsAt: string;
  endsAt: string;
};
/** "Fully booked" announcement shown above the site header. */
export type AvailabilityNotice = {
  enabled: boolean;
  /** Supports {bookedThrough} and {reopen}, e.g. "December 16th" / "December 17th". */
  text: string;
  /** Last fully booked day, YYYY-MM-DD. */
  bookedThrough: string;
  buttonText: string;
  buttonLink: string;
  sticky: boolean;
  /** Chicago local time "YYYY-MM-DDTHH:MM". Empty = midnight after bookedThrough. */
  expiresAt: string;
};
export type PromotionSettings = {
  bannerEnabled: boolean;
  bannerText: string;
  bannerLink: string;
  promotions: Promotion[];
  availabilityNotice: AvailabilityNotice;
};
export const DEFAULT_AVAILABILITY_NOTICE: AvailabilityNotice = {
  enabled: true,
  text: "Due to high demand, we’re fully booked through {bookedThrough}. Reserve your appointment for {reopen} or later!",
  bookedThrough: "2026-12-16",
  buttonText: "Book Now",
  buttonLink: "/#book",
  sticky: true,
  expiresAt: "",
};
export const PROMOTIONS_KEY = "publicPromotionsConfig";
export const DEFAULT_PROMOTIONS: PromotionSettings = {
  bannerEnabled: false, bannerText: "", bannerLink: "/#prices", promotions: [], availabilityNotice: DEFAULT_AVAILABILITY_NOTICE
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export function parseAvailabilityNotice(value: unknown): AvailabilityNotice {
  if (!value || typeof value !== "object") return DEFAULT_AVAILABILITY_NOTICE;
  const v = value as Record<string, unknown>;
  const text = String(v.text ?? "").replace(/\s+/g, " ").trim().slice(0, 220);
  const link = String(v.buttonLink ?? "").trim();
  return {
    enabled: v.enabled !== false,
    text: text || DEFAULT_AVAILABILITY_NOTICE.text,
    bookedThrough: DAY.test(String(v.bookedThrough)) ? String(v.bookedThrough) : DEFAULT_AVAILABILITY_NOTICE.bookedThrough,
    buttonText: String(v.buttonText ?? "").trim().slice(0, 30) || DEFAULT_AVAILABILITY_NOTICE.buttonText,
    buttonLink: /^\/(?!\/)/.test(link) || /^https:\/\/(www\.)?cardashdetailing\.com(\/|$)/.test(link) ? link.slice(0, 180) : DEFAULT_AVAILABILITY_NOTICE.buttonLink,
    sticky: v.sticky !== false,
    expiresAt: LOCAL.test(String(v.expiresAt)) ? String(v.expiresAt) : "",
  };
}

function addDay(day: string) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
function prettyDay(day: string) {
  const d = new Date(`${day}T12:00:00Z`);
  const n = d.getUTCDate();
  const suffix = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th";
  return new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(d) + " " + n + suffix;
}

/** When the notice disappears, as Chicago local "YYYY-MM-DDTHH:MM". */
export function noticeExpiry(notice: AvailabilityNotice) {
  return notice.expiresAt || `${addDay(notice.bookedThrough)}T00:00`;
}
export function chicagoLocalNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}
export function noticeIsActive(notice: AvailabilityNotice, now = new Date()) {
  return notice.enabled && chicagoLocalNow(now) < noticeExpiry(notice);
}
export function noticeMessage(notice: AvailabilityNotice) {
  return notice.text.replace(/\{bookedThrough\}/g, prettyDay(notice.bookedThrough)).replace(/\{reopen\}/g, prettyDay(addDay(notice.bookedThrough)));
}
export function parsePromotions(raw: string | null | undefined): PromotionSettings {
  try {
    const value = JSON.parse(raw || "{}");
    return {
      bannerEnabled: value.bannerEnabled === true,
      bannerText: String(value.bannerText || "").slice(0, 120),
      bannerLink: /^\/(?!\/)/.test(String(value.bannerLink || "")) ? String(value.bannerLink).slice(0, 180) : "/#prices",
      promotions: Array.isArray(value.promotions) ? value.promotions.slice(0, 100).map((p: any) => ({
        id: String(p.id || "").slice(0, 80),
        title: String(p.title || "").slice(0, 100),
        enabled: p.enabled === true,
        scope: ["all","category","package","service","addon"].includes(p.scope) ? p.scope : "all",
        target: String(p.target || "").slice(0, 180),
        type: p.type === "fixed" ? "fixed" : "percent",
        amount: Number(p.amount),
        startsAt: String(p.startsAt || "").slice(0, 10),
        endsAt: String(p.endsAt || "").slice(0, 10),
      })).filter((p: Promotion) => p.id && Number.isFinite(p.amount) && p.amount > 0 && (p.type === "fixed" || p.amount <= 100)) : [],
      availabilityNotice: parseAvailabilityNotice(value.availabilityNotice),
    };
  } catch { return DEFAULT_PROMOTIONS; }
}
function chicagoDay(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-US",{timeZone:"America/Chicago",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  const part=(s:string)=>parts.find(p=>p.type===s)?.value || "";
  return part("year")+"-"+part("month")+"-"+part("day");
}
export function matchingPromotion(settings: PromotionSettings, category: string, itemId: string, itemType: "package" | "service" | "addon", now = new Date()) {
  const day=chicagoDay(now);
  const matches=settings.promotions.filter(p=>p.enabled && (!p.startsAt || p.startsAt<=day) && (!p.endsAt || p.endsAt>=day) &&
    (p.scope==="all" || (p.scope==="category" && p.target===category) || (p.scope===itemType && (p.target===category+":"+itemId || p.target===itemType+":"+itemId || p.target===itemId))));
  // One non-stacking promotion. Owner-created order wins.
  return matches[0] || null;
}
export function promotionalPrice(original: number, promotion: Promotion | null) {
  if (!promotion || !Number.isFinite(original) || original <= 0) return original;
  const savings=promotion.type==="percent" ? original*promotion.amount/100 : promotion.amount;
  return Math.round(Math.max(0,original-savings)*100)/100;
}
