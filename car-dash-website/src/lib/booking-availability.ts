export const BOOKING_AVAILABILITY_KEY = "bookingAvailabilityConfig";

export const BOOKING_DAY_KEYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

export type BookingDayKey = (typeof BOOKING_DAY_KEYS)[number];

export type BookingDayAvailability = {
  enabled: boolean;
  slots: string[];
};

export type BookingDateOverride = {
  date: string;
  closed: boolean;
  slots: string[];
  note?: string;
};

export type BookingAvailabilityConfig = {
  timezone: string;
  weekly: Record<BookingDayKey, BookingDayAvailability>;
  overrides: BookingDateOverride[];
  /** 2 = Monday–Wednesday hours added (opening December 17, 2026). */
  scheduleVersion?: number;
};

/** Monday–Wednesday open permanently from this date (America/Chicago), 6:00 AM–4:00 PM. */
export const MIDWEEK_OPEN_FROM = "2026-12-17";
export const MIDWEEK_DAYS: BookingDayKey[] = ["monday", "tuesday", "wednesday"];
export const MIDWEEK_HOURS = { start: "06:00", end: "16:00" };
export const BOOKING_SCHEDULE_VERSION = 2;
/** Public online booking is closed on these dates (inclusive). Owner/staff manual bookings are still allowed. */
export const PUBLIC_BLACKOUT = { from: "2026-12-01", to: "2026-12-16" };

export const DEFAULT_BOOKING_HOURS: Record<BookingDayKey, {start:string;end:string}|null> = {
 sunday:{start:"06:00",end:"15:30"},monday:MIDWEEK_HOURS,tuesday:MIDWEEK_HOURS,wednesday:MIDWEEK_HOURS,
 thursday:{start:"08:00",end:"17:00"},friday:{start:"08:00",end:"17:00"},saturday:{start:"08:00",end:"17:00"},
};
export function slotsInRange(start:string,end:string,step=30){
 const a=Number(start.slice(0,2))*60+Number(start.slice(3)),b=Number(end.slice(0,2))*60+Number(end.slice(3));
 const slots:string[]=[];for(let t=a;t<b;t+=step)slots.push(String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0"));return slots;
}
const DEFAULT_SLOT_VALUES = slotsInRange("08:00","16:30");

export const DEFAULT_BOOKING_AVAILABILITY: BookingAvailabilityConfig = {
  timezone: "America/Chicago",
  weekly: {
    sunday: { enabled: true, slots: slotsInRange("06:00","15:30") },
    monday: { enabled: true, slots: slotsInRange(MIDWEEK_HOURS.start, MIDWEEK_HOURS.end) },
    tuesday: { enabled: true, slots: slotsInRange(MIDWEEK_HOURS.start, MIDWEEK_HOURS.end) },
    wednesday: { enabled: true, slots: slotsInRange(MIDWEEK_HOURS.start, MIDWEEK_HOURS.end) },
    thursday: { enabled: true, slots: [...DEFAULT_SLOT_VALUES] },
    friday: { enabled: true, slots: [...DEFAULT_SLOT_VALUES] },
    saturday: { enabled: true, slots: [...DEFAULT_SLOT_VALUES] },
  },
  overrides: [],
  scheduleVersion: 2,
};

export function isDateString(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function normalizeBookingTime(value: string | null | undefined): string | null {
  const raw = String(value || "").trim();
  if (!raw) return null;

  const twentyFourHour = raw.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (twentyFourHour) {
    return `${twentyFourHour[1].padStart(2, "0")}:${twentyFourHour[2]}`;
  }

  const twelveHour = raw.match(/^(1[0-2]|0?\d):([0-5]\d)\s*(AM|PM)$/i);
  if (!twelveHour) return null;

  let hour = Number(twelveHour[1]);
  const minute = twelveHour[2];
  const period = twelveHour[3].toUpperCase();
  if (period === "AM" && hour === 12) hour = 0;
  if (period === "PM" && hour !== 12) hour += 12;
  return `${String(hour).padStart(2, "0")}:${minute}`;
}

export function formatBookingTime(value: string | null | undefined) {
  const normalized = normalizeBookingTime(value);
  if (!normalized) return String(value || "").trim();
  const [hourText, minute] = normalized.split(":");
  const hour = Number(hourText);
  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;
  return `${displayHour}:${minute} ${period}`;
}

function sanitizeSlots(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const normalized = value
    .map((item) => normalizeBookingTime(String(item || "")))
    .filter((item): item is string => Boolean(item));
  return Array.from(new Set(normalized)).sort();
}

export function parseBookingAvailabilityConfig(value: unknown): BookingAvailabilityConfig {
  let parsed: unknown = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      parsed = null;
    }
  }

  const source = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  const weeklySource = source.weekly && typeof source.weekly === "object"
    ? (source.weekly as Record<string, unknown>)
    : {};

  const weekly = {} as Record<BookingDayKey, BookingDayAvailability>;
  for (const day of BOOKING_DAY_KEYS) {
    const fallback = DEFAULT_BOOKING_AVAILABILITY.weekly[day];
    const rawDay = weeklySource[day] && typeof weeklySource[day] === "object"
      ? (weeklySource[day] as Record<string, unknown>)
      : {};
    weekly[day] = {
      enabled: typeof rawDay.enabled === "boolean" && !(Array.isArray(rawDay.slots) && JSON.stringify(sanitizeSlots(rawDay.slots)) === JSON.stringify(["09:00","11:30","14:00","16:30"])) ? rawDay.enabled : fallback.enabled,
      // Migrate the former 9/11:30/2/4:30 defaults without removing owner-customized schedules.
      slots: rawDay.slots === undefined || (Array.isArray(rawDay.slots) && JSON.stringify(sanitizeSlots(rawDay.slots)) === JSON.stringify(["09:00","11:30","14:00","16:30"]))
        ? [...fallback.slots] : sanitizeSlots(rawDay.slots),
    };
  }

  // One-time migration: schedules saved before Monday–Wednesday opened had those days
  // switched off. Turn them on with 6 AM–4 PM; after the owner saves (version 2) their
  // own Monday–Wednesday choices are kept as-is.
  if (Number(source.scheduleVersion || 0) < BOOKING_SCHEDULE_VERSION) {
    for (const day of MIDWEEK_DAYS) {
      if (!weekly[day].enabled || weekly[day].slots.length === 0) {
        weekly[day] = { enabled: true, slots: slotsInRange(MIDWEEK_HOURS.start, MIDWEEK_HOURS.end) };
      }
    }
  }

  const overrides = Array.isArray(source.overrides)
    ? source.overrides
        .map((item): BookingDateOverride | null => {
          if (!item || typeof item !== "object") return null;
          const raw = item as Record<string, unknown>;
          const date = String(raw.date || "").trim();
          if (!isDateString(date)) return null;
          return {
            date,
            closed: Boolean(raw.closed),
            slots: sanitizeSlots(raw.slots),
            note: String(raw.note || "").trim().slice(0, 160) || undefined,
          };
        })
        .filter((item): item is BookingDateOverride => Boolean(item))
        .sort((a, b) => a.date.localeCompare(b.date))
    : [];

  return {
    timezone: typeof source.timezone === "string" && source.timezone.trim()
      ? source.timezone.trim().slice(0, 80)
      : DEFAULT_BOOKING_AVAILABILITY.timezone,
    weekly,
    overrides,
    scheduleVersion: BOOKING_SCHEDULE_VERSION,
  };
}

export function dayKeyForDate(date: string): BookingDayKey | null {
  if (!isDateString(date)) return null;
  const [year, month, day] = date.split("-").map(Number);
  const index = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return BOOKING_DAY_KEYS[index] || null;
}

export function isPublicBlackoutDate(date: string) {
  return date >= PUBLIC_BLACKOUT.from && date <= PUBLIC_BLACKOUT.to;
}

/** Public bookable start times for a date. Order of precedence:
 * 1. fixed public blackout (Dec 1–16) → closed
 * 2. owner's date-specific override (closed day or special hours)
 * 3. recurring weekly hours (Mon–Wed only from MIDWEEK_OPEN_FROM). */
export function configuredSlotsForDate(config: BookingAvailabilityConfig, date: string): string[] {
  if (isPublicBlackoutDate(date)) return [];
  const override = config.overrides.find((item) => item.date === date);
  if (override) return override.closed ? [] : [...override.slots];

  const day = dayKeyForDate(date);
  if (!day) return [];
  if (MIDWEEK_DAYS.includes(day) && date < MIDWEEK_OPEN_FROM) return [];
  const weeklyDay = config.weekly[day];
  return weeklyDay.enabled ? [...weeklyDay.slots] : [];
}

export function isConfiguredBookingSlot(
  config: BookingAvailabilityConfig,
  date: string,
  time: string
) {
  const normalized = normalizeBookingTime(time);
  if (!normalized) return false;
  return configuredSlotsForDate(config, date).includes(normalized);
}

/** Time the whole service must be finished by, in minutes, for public booking.
 * Monday–Wednesday: 4:00 PM hard close. Sunday/Thu–Sat keep their existing rule
 * (latest start + duration). A special-hours override on Mon–Wed ends 30 minutes after its last slot. */
export function closeMinutesForDate(config: BookingAvailabilityConfig, date: string, duration: number) {
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const slots = configuredSlotsForDate(config, date);
  const overridden = config.overrides.some((item) => item.date === date);
  const day = dayKeyForDate(date);
  if (!overridden && day && MIDWEEK_DAYS.includes(day)) return toMin(MIDWEEK_HOURS.end);
  const latest = latestStartForDate(date);
  return latest ? toMin(latest) + duration : Math.max(0, ...slots.map(toMin)) + 30;
}

/** Latest allowed start time; appointments may finish after the advertised last start. */
export function latestStartForDate(date:string){
 const day=dayKeyForDate(date);
 return day==="sunday"?"15:00":day==="thursday"||day==="friday"||day==="saturday"?"16:00":null;
}
export function chicagoNowParts(now=new Date(),timezone="America/Chicago"){
 const parts=new Intl.DateTimeFormat("en-US",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now);
 const get=(type:string)=>parts.find(part=>part.type===type)?.value||"00";
 return {date:get("year")+"-"+get("month")+"-"+get("day"),minutes:Number(get("hour"))*60+Number(get("minute"))};
}
export function isStartInPast(date:string,time:string,timezone="America/Chicago",now=new Date()){
 const current=chicagoNowParts(now,timezone);
 const normalized=normalizeBookingTime(time);
 if(!normalized)return true;
 if(date!==current.date)return date<current.date;
 const start=Number(normalized.slice(0,2))*60+Number(normalized.slice(3));
 return start<=current.minutes;
}
