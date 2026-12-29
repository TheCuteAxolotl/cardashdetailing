export type BookingAddOn = {
  id: string;
  name: string;
  price: number;
  active: boolean;
  durationMinutes?: number;
  quoteRequired?: boolean;
};

export type BookingPricingConfig = {
  interiorSpecialtyRevision?: number;
  undercarriageRevision?: number;
  headlightStandalonePrice: number;
  headlightStandaloneDuration: number;
  serviceDurations: Record<string, number>;
  addOns: BookingAddOn[];
};

export type DiscountType = "percent" | "fixed" | "set_service_price";
export type DiscountScope = "booking" | "shop";

export type DiscountCode = {
  id: string;
  code: string;
  label: string;
  type: DiscountType;
  scope: DiscountScope;
  amount: number;
  active: boolean;
  usageLimit: number | null;
  onePerCustomer: boolean;
  expiresAt: string | null;
  appliesTo: string | null;
};

export const STANDALONE_HEADLIGHT_SERVICE_ID = "__headlight_restoration__";
export const STANDALONE_UNDERCARRIAGE_SERVICE_ID = "__undercarriage_cleaning__";
export const UNDERCARRIAGE_ADD_ON_ID = "underbody";
export const UNDERCARRIAGE_NAME = "Undercarriage Deep Cleaning";
export const UNDERCARRIAGE_DESCRIPTION = "Pre-rinse, professional cleaning solution and a thorough rinse of accessible underbody surfaces to remove road salt, dirt and grime. Same price for all vehicle sizes; no undercoating.";
const UNDERCARRIAGE_DEFAULT: BookingAddOn = { id: UNDERCARRIAGE_ADD_ON_ID, name: UNDERCARRIAGE_NAME, price: 40, durationMinutes: 15, active: true };

export function undercarriageService(pricing: BookingPricingConfig) {
  const item = pricing.addOns.find(addOn => addOn.id === UNDERCARRIAGE_ADD_ON_ID && addOn.active && addOn.price > 0);
  return item ? { id: STANDALONE_UNDERCARRIAGE_SERVICE_ID, title: UNDERCARRIAGE_NAME, price: item.price, pricingType: "fixed" as const } : null;
}

export function isUndercarriageServiceName(name: string | undefined | null) {
  return /^(underbody cleaning|undercarriage cleaning|undercarriage deep cleaning)$/i.test(String(name || "").trim());
}
export const DISCOUNT_CODES_KEY = "discountCodesConfig";

export const DEFAULT_BOOKING_PRICING: BookingPricingConfig = {
  interiorSpecialtyRevision: 1,
  undercarriageRevision: 1,
  headlightStandalonePrice: 99,
  headlightStandaloneDuration: 90,
  serviceDurations: {},
  addOns: [
    { id: "pet-hair", name: "Pet Hair Removal", price: 39, active: true },
    { id: "seat-shampoo", name: "Fabric Seat Shampoo & Extraction", price: 69, durationMinutes: 60, active: true },
    { id: "carpet-extraction", name: "Carpet Shampoo & Extraction", price: 79, durationMinutes: 75, active: true },
    { id: "heavy-stains", name: "Heavy Stain Treatment", price: 49, durationMinutes: 60, active: true },
    { id: "leather-protection", name: "Leather Deep Cleaning & Protection", price: 59, durationMinutes: 45, active: true },
    { id: "steam-cleaning", name: "Targeted Steam Cleaning", price: 39, durationMinutes: 30, active: true },
    { id: "single-seat-extraction", name: "Single Fabric Seat Extraction", price: 29, durationMinutes: 30, active: true },
    { id: "headliner-cleaning", name: "Headliner Cleaning", price: 49, durationMinutes: 45, active: true },
    { id: "salt-stain-removal", name: "Winter Salt Stain Removal", price: 49, durationMinutes: 45, active: true },
    { id: "enzyme-odor", name: "Targeted Enzyme Odor Treatment", price: 59, durationMinutes: 45, active: true },
    { id: "odor-treatment", name: "General Odor Treatment", price: 89, durationMinutes: 90, active: true },
    { id: "odor-smoke", name: "Smoke Odor Treatment", price: 149, durationMinutes: 150, active: true },
    { id: "odor-severe", name: "Severe Odor Restoration (from $199)", price: 199, durationMinutes: 240, quoteRequired: true, active: true },
    { id: "engine-bay", name: "Engine Bay Cleaning", price: 49, active: true },
    { id: "iron-decon", name: "Iron Decontamination", price: 45, active: true },
    { id: "clay-bar", name: "Clay Bar Treatment", price: 59, active: true },
    { id: "hand-wax", name: "Hand Wax", price: 49, active: true },
    { id: "ceramic-sealant", name: "Ceramic Sealant", price: 79, active: true },
    { id: "wheel-coating", name: "Wheel Coating", price: 89, active: true },
    { id: "trim-protection", name: "Exterior Trim Protection", price: 45, active: true },
    { id: "bug-tar", name: "Bug & Tar Removal", price: 35, active: true },
    { ...UNDERCARRIAGE_DEFAULT },
    { id: "headlight-restoration", name: "Headlight Restoration", price: 80, active: true },
  ],
};

/** Do not charge again for specialty work already included in a standard tier. */
export function addOnIncludedInPackage(page: string | undefined, packageId: string | undefined, addOnId: string): boolean {
  const full = (page === "packages" && packageId === "complete") || (page === "interior" && packageId === "full-interior");
  const deep = (page === "packages" && packageId === "signature") || (page === "interior" && packageId === "deep-reset");
  if (page === "packages" && ["essential", "complete", "signature"].includes(packageId || "") && ["hand-wax", "ceramic-sealant"].includes(addOnId)) return true;
  if (page === "packages" && packageId === "signature" && ["iron-decon", "clay-bar"].includes(addOnId)) return true;
  if (full && addOnId === "steam-cleaning") return true;
  return deep && ["steam-cleaning", "seat-shampoo", "single-seat-extraction", "carpet-extraction", "leather-protection"].includes(addOnId);
}

function safeNumber(value: unknown, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}

export function parseBookingPricingConfig(value: string | null | undefined): BookingPricingConfig {
  try {
    const parsed = JSON.parse(value || "") as Partial<BookingPricingConfig>;
    if (!parsed || !Array.isArray(parsed.addOns)) return DEFAULT_BOOKING_PRICING;
    const addOns: BookingAddOn[] = parsed.addOns
      .map((item, index) => ({
        id: String(item?.id || `addon-${index + 1}`).trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-") || `addon-${index + 1}`,
        name: String(item?.name || "Add-On").trim().slice(0, 80),
        price: safeNumber(item?.price, 0),
        active: item?.active !== false,
        durationMinutes: Number.isFinite(Number(item?.durationMinutes)) && Number(item?.durationMinutes) >= 15 && Number(item?.durationMinutes) <= 960
          ? Math.ceil(Number(item.durationMinutes) / 15) * 15 : undefined,
        quoteRequired: item?.quoteRequired === true,
      }))
      .filter((item) => item.name && item.price >= 0);
    if (parsed.interiorSpecialtyRevision !== 1) {
      const revisedIds = ["seat-shampoo", "carpet-extraction", "heavy-stains", "leather-protection", "steam-cleaning", "single-seat-extraction", "headliner-cleaning", "salt-stain-removal", "enzyme-odor"];
      for (const item of DEFAULT_BOOKING_PRICING.addOns.filter(item => revisedIds.includes(item.id))) {
        const index = addOns.findIndex(existing => existing.id === item.id);
        if (index === -1) addOns.push({ ...item });
        else addOns[index] = { ...addOns[index], name: item.name, price: item.price, durationMinutes: addOns[index].durationMinutes ?? item.durationMinutes };
      }
    }
    // Upgrade the legacy $49 odor entry without removing other owner edits.
    const legacy = addOns.find((item) => item.id === "odor-treatment");
    if (legacy && legacy.name === "Odor Treatment" && legacy.price === 49) {
      legacy.name = "General Odor Treatment";
      legacy.price = 89;
    }
    const defaults = DEFAULT_BOOKING_PRICING.addOns.filter((item) => ["odor-treatment", "odor-smoke", "odor-severe"].includes(item.id));
    for (const item of defaults) {
      if (!addOns.some((existing) => existing.id === item.id)) addOns.push({ ...item });
    }
    // Upgrade the existing underbody add-on once, including owner-saved menus.
    // Later owner pricing edits are respected after the revision is saved.
    if (parsed.undercarriageRevision !== 1) {
      const index = addOns.findIndex(item => item.id === UNDERCARRIAGE_ADD_ON_ID);
      if (index < 0) addOns.push({ ...UNDERCARRIAGE_DEFAULT });
      else addOns[index] = { ...UNDERCARRIAGE_DEFAULT, durationMinutes: addOns[index].durationMinutes ?? UNDERCARRIAGE_DEFAULT.durationMinutes };
    }
    // Severe restorations are assessed and quoted individually, not fixed-price booked.
    const severe = addOns.find((item) => item.id === "odor-severe");
    if (severe) severe.quoteRequired = true;
    const rawDurations = parsed.serviceDurations && typeof parsed.serviceDurations === "object" ? parsed.serviceDurations : {};
    const serviceDurations = Object.fromEntries(
      Object.entries(rawDurations).filter(([key, value]) => key.length <= 180 && Number.isFinite(Number(value)) && Number(value) >= 15 && Number(value) <= 960)
        .map(([key, value]) => [key, Math.ceil(Number(value) / 15) * 15])
    );
    return {
      interiorSpecialtyRevision: 1,
      undercarriageRevision: 1,
      headlightStandalonePrice: safeNumber(parsed.headlightStandalonePrice, DEFAULT_BOOKING_PRICING.headlightStandalonePrice),
      headlightStandaloneDuration: Number.isFinite(Number(parsed.headlightStandaloneDuration)) && Number(parsed.headlightStandaloneDuration) >= 15
        ? Math.min(960, Math.ceil(Number(parsed.headlightStandaloneDuration) / 15) * 15)
        : DEFAULT_BOOKING_PRICING.headlightStandaloneDuration,
      serviceDurations,
      addOns,
    };
  } catch {
    return DEFAULT_BOOKING_PRICING;
  }
}

export function normalizeDiscountCode(value: string) {
  return value.trim().toUpperCase().replace(/\s+/g, "").slice(0, 40);
}

export function normalizeDiscountTarget(value: unknown) {
  const target = String(value || "").trim().slice(0, 180);
  if (!target) return null;
  if (/^package:(packages|exterior|interior):[^\s:][^\s]*$/i.test(target)) return target;
  if (/^service:[^\s:][^\s]*$/i.test(target)) return target;
  return null;
}

export function parseDiscountCodes(value: string | null | undefined): DiscountCode[] {
  try {
    const parsed = JSON.parse(value || "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item: any, index) => {
        const type: DiscountType = item?.type === "fixed"
          ? "fixed"
          : item?.type === "set_service_price"
            ? "set_service_price"
            : "percent";
        const amount = safeNumber(item?.amount, 0);
        return {
          id: String(item?.id || `discount-${index + 1}`).slice(0, 80),
          code: normalizeDiscountCode(String(item?.code || "")),
          label: String(item?.label || "").trim().slice(0, 120),
          type,
          scope: item?.scope === "shop" ? "shop" : "booking",
          amount: type === "percent" ? Math.min(amount, 100) : amount,
          active: item?.active !== false,
          usageLimit: Number.isFinite(Number(item?.usageLimit)) && Number(item?.usageLimit) > 0 ? Math.floor(Number(item.usageLimit)) : null,
          onePerCustomer: item?.onePerCustomer === true,
          expiresAt: /^\d{4}-\d{2}-\d{2}$/.test(String(item?.expiresAt || "")) ? String(item.expiresAt) : null,
          appliesTo: normalizeDiscountTarget(item?.appliesTo),
        } as DiscountCode;
      })
      .filter((item) => item.code && item.amount > 0);
  } catch {
    return [];
  }
}

export function discountAppliesToTarget(
  discount: Pick<DiscountCode, "appliesTo" | "scope"> | null | undefined,
  target: string | null | undefined,
) {
  if (discount?.scope === "shop") return false;
  if (!discount?.appliesTo) return true;
  return Boolean(target && discount.appliesTo === target);
}

export function calculateDiscount(
  subtotal: number,
  discount: Pick<DiscountCode, "type" | "amount"> | null | undefined,
  baseServicePrice = subtotal,
) {
  if (!discount || subtotal <= 0) return 0;

  let raw = 0;
  if (discount.type === "percent") {
    raw = subtotal * (discount.amount / 100);
  } else if (discount.type === "fixed") {
    raw = discount.amount;
  } else {
    const servicePrice = Math.max(0, Math.min(subtotal, Number(baseServicePrice) || 0));
    raw = Math.max(0, servicePrice - discount.amount);
  }

  return Math.max(0, Math.min(subtotal, Math.round(raw * 100) / 100));
}

export function describeDiscount(discount: Pick<DiscountCode, "type" | "amount">) {
  if (discount.type === "percent") return `${discount.amount}%`;
  if (discount.type === "set_service_price") return `sets service to $${discount.amount.toFixed(2)}`;
  return `$${discount.amount.toFixed(2)}`;
}

export function getDiscountUsageMarker(code: string) {
  return `Discount: ${normalizeDiscountCode(code)} (`;
}

export function extractDiscountCodeFromBookingNotes(notes: string | null | undefined) {
  if (!notes) return null;
  const line = notes.split("\n").find((entry) => entry.startsWith("Discount: "));
  if (!line) return null;
  const start = "Discount: ".length;
  const end = line.indexOf(" (", start);
  if (end <= start) return null;
  return normalizeDiscountCode(line.slice(start, end));
}

function dateOnlyInChicago(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value || "0000";
  const month = parts.find((part) => part.type === "month")?.value || "00";
  const day = parts.find((part) => part.type === "day")?.value || "00";
  return `${year}-${month}-${day}`;
}

export function isDiscountExpired(discount: Pick<DiscountCode, "expiresAt">, now = new Date()) {
  return Boolean(discount.expiresAt && discount.expiresAt < dateOnlyInChicago(now));
}
