export type VehicleClass = "coupe" | "sedan" | "truckSuv";

export type PricingPackage = {
  id: string;
  tier: string;
  name: string;
  description: string;
  badge?: string;
  featured?: boolean;
  ctaLabel: string;
  prices: Record<VehicleClass, number>;
  features: string[];
};

export type PricingPageConfig = {
  interiorSpecialtyRevision?: number;
  fullCarInclusionsRevision?: number;
  eyebrow: string;
  title: string;
  body: string;
  priceNote: string;
  packages: PricingPackage[];
};

// Keep the existing internal keys for backward compatibility with saved pricing data,
// but present the vehicle sizes customers actually choose on the current menu.
export const VEHICLE_LABELS: Record<VehicleClass, string> = {
  coupe: "Sedan",
  sedan: "SUV/CRV",
  truckSuv: "Truck/3 Row SUV",
};

export const DEFAULT_PRICING_PAGES: Record<"packages" | "exterior" | "interior", PricingPageConfig> = {
  packages: {
    interiorSpecialtyRevision: 1,
    fullCarInclusionsRevision: 1,
    eyebrow: "Car Detailing Packages",
    title: "Pick the detail that fits your car.",
    body: "Choose your vehicle size, compare what’s included, and pick the level your car actually needs.",
    priceNote: "These prices cover normal vehicle conditions. Steam and extraction depend on material suitability. Heavy pet hair, headliner cleaning, heavy stains, severe odors, biohazards and restoration are add-ons or require a separate quote. Results vary with condition.",
    packages: [
      {
        id: "essential",
        tier: "Essential",
        name: "Essential Detail",
        description: "A thorough inside-and-out detail for maintained vehicles, with interior surface protection, a safe hand wash and ceramic sealant or wax. Interior UV protection and shampooing/extraction are not included.",
        ctaLabel: "Book Essential Detail",
        prices: { coupe: 149, sedan: 179, truckSuv: 199 },
        features: [
          "Thorough interior vacuuming",
          "Seat surface cleaning",
          "Dashboard and center console cleaning",
          "Door panel, door pocket and cupholder cleaning",
          "Cracks and crevices cleaning",
          "Floor mat cleaning",
          "Interior window and mirror cleaning",
          "Interior surface protection with a factory-matte finish on compatible surfaces",
          "Pre-rinse and foam pre-wash",
          "Safe hand contact wash",
          "Wheel and tire cleaning",
          "Exterior window cleaning",
          "Microfiber hand drying",
          "Tire dressing",
          "Ceramic sealant or wax application",
          "Gloss and hydrophobic protection",
        ],
      },
      {
        id: "complete",
        tier: "Full Detail",
        name: "Full Detail",
        description: "For everyday buildup: complete blowout, two-stage vacuuming, targeted shampooing, steam cleaning and spot extraction (not complete extraction), interior UV protection, and a two-stage exterior wash with ceramic sealant or wax.",
        badge: "Most Popular",
        featured: true,
        ctaLabel: "Book Full Detail",
        prices: { coupe: 239, sedan: 269, truckSuv: 299 },
        features: [
          "Complete compressed air blowout",
          "Two-stage vacuuming",
          "Targeted fabric seat shampooing",
          "Targeted carpet shampooing and deep floor mat cleaning",
          "Targeted steam cleaning on compatible surfaces",
          "Spot extraction of carpets and fabric seats (not complete extraction)",
          "Light stain treatment",
          "Leather deep cleaning",
          "Dashboard, center console, cupholders and door pockets detailed",
          "Door panel cleaning",
          "Air vent detailing",
          "Deep cracks and crevices cleaning",
          "Seats and under-seat areas detailed",
          "Trunk or cargo area vacuumed",
          "Moderate crumbs and kid mess cleaned",
          "Light sticker or adhesive removal when possible",
          "Interior surface disinfection on compatible surfaces",
          "Interior window and mirror cleaning",
          "Interior surface protection with a factory-matte finish on compatible surfaces",
          "Interior UV protection on compatible surfaces",
          "Two-stage foam pre-wash",
          "Safe hand contact wash",
          "Wheel and tire deep cleaning",
          "Bug removal",
          "Exterior window cleaning",
          "Microfiber hand drying",
          "Tire dressing",
          "Ceramic sealant or wax application",
          "Gloss and hydrophobic protection",
        ],
      },
      {
        id: "signature",
        tier: "Signature",
        name: "Signature Detail",
        description: "Our most complete detail: full carpet and fabric seat shampooing and extraction where suitable, extensive steam cleaning, interior UV protection, exterior decontamination, one-step polishing and premium ceramic sealant.",
        ctaLabel: "Book Signature Detail",
        prices: { coupe: 499, sedan: 549, truckSuv: 599 },
        features: [
          "Complete compressed air blowout",
          "Two-stage vacuuming",
          "Full fabric seat shampoo and extraction where suitable",
          "Full carpet shampoo and extraction where suitable",
          "Extensive steam cleaning on compatible surfaces",
          "Moderate stain treatment and odor-source cleaning",
          "Leather deep cleaning and protection",
          "Dashboard, center console, cupholders and door pockets deep cleaned",
          "Door panel deep cleaning",
          "Air vent detailing",
          "Deep cracks and crevices cleaning",
          "Floor mat deep cleaning",
          "Seats and under-seat areas detailed",
          "Trunk or cargo area cleaned",
          "Moderate crumbs and kid mess cleaned",
          "Light sticker or adhesive removal when possible",
          "Interior surface disinfection on compatible surfaces",
          "Interior window and mirror cleaning",
          "Interior surface protection with a factory-matte finish on compatible surfaces",
          "Interior UV protection on compatible surfaces",
          "Two-stage foam pre-wash",
          "Safe hand contact wash",
          "Wheel and tire deep cleaning",
          "Bug removal",
          "Chemical iron decontamination",
          "Clay bar treatment",
          "One-step machine polishing (paint enhancement)",
          "Light swirl, haze and oxidation reduction",
          "Paint gloss and clarity enhancement",
          "Panel wipe and final paint inspection",
          "Exterior window cleaning",
          "Microfiber hand drying",
          "Tire dressing",
          "Premium ceramic sealant application",
          "Gloss and hydrophobic protection",
        ],
      },
    ],
  },
  exterior: {
    eyebrow: "Exterior Detailing",
    title: "From a maintenance wash to a full paint enhancement.",
    body: "Choose your vehicle size, then pick how far you want to take the exterior.",
    priceNote: "These prices cover the listed work for your vehicle size. Heavy tar, overspray, oxidation, sanding, or extra correction will need a separate quote.",
    packages: [
      {
        id: "maintenance-wash",
        tier: "Entry",
        name: "Maintenance Wash",
        description: "A paint-safe foam and hand wash with wheels, tires, bug removal and glass. The right choice between full details.",
        ctaLabel: "Book Maintenance Wash",
        prices: { coupe: 69, sedan: 79, truckSuv: 99 },
        features: ["Pre-rinse", "Foam cannon wash", "Contact hand wash", "Wheel faces and tires", "Bug removal", "Exterior glass", "Tire dressing"],
      },
      {
        id: "full-exterior",
        tier: "Best Value",
        name: "Full Exterior Detail",
        description: "Everything in the Maintenance Wash, plus iron decontamination, clay where needed, and a paint sealant that adds gloss and makes the next wash easier.",
        badge: "Most Popular",
        featured: true,
        ctaLabel: "Book Full Exterior Detail",
        prices: { coupe: 139, sedan: 159, truckSuv: 189 },
        features: ["Everything in Maintenance Wash", "Inner wheel cleaning", "Door jamb wipe-down", "Iron decontamination", "Light clay treatment as needed", "Paint sealant", "Trim and tire finish"],
      },
      {
        id: "paint-enhancement",
        tier: "Premium",
        name: "Paint Enhancement Detail",
        description: "Full decontamination, then a one-step machine polish that reduces light swirls and haze, finished with a protective sealant.",
        ctaLabel: "Book Paint Enhancement",
        prices: { coupe: 289, sedan: 339, truckSuv: 439 },
        features: ["Full exterior decontamination", "Clay treatment", "Single-stage machine polishing", "Gloss enhancement", "Light swirl reduction", "Paint sealant", "Final paint inspection"],
      },
    ],
  },
  interior: {
    interiorSpecialtyRevision: 1,
    eyebrow: "Interior Detailing",
    title: "From a quick interior refresh to a deep clean.",
    body: "Choose your vehicle size, then pick how much cleaning the interior actually needs.",
    priceNote: "These prices cover normal conditions for your vehicle size. Steam and extraction depend on material suitability. Heavy pet hair, headliner cleaning and heavy stains are additional services; severe odors, mold, biohazards and extreme contamination require inspection or specialist referral. Results vary.",
    packages: [
      {
        id: "interior-refresh",
        tier: "Entry",
        name: "Interior Refresh",
        description: "A thorough clean for cabins already in good shape: vacuum, dash and console, cupholders and touch points, interior glass and mats.",
        ctaLabel: "Book Interior Refresh",
        prices: { coupe: 109, sedan: 129, truckSuv: 149 },
        features: ["Full vacuum", "Dash and console wipe-down", "Cupholders and touch points", "Interior glass", "Light crevice cleaning", "Floor mats", "Final interior check"],
      },
      {
        id: "full-interior",
        tier: "Best Value",
        name: "Full Interior Detail",
        description: "Thorough interior cleaning with targeted steam, spot carpet and seat shampooing and extraction, light stain treatment and compatible surface protection.",
        badge: "Most Popular",
        featured: true,
        ctaLabel: "Book Full Interior Detail",
        prices: { coupe: 189, sedan: 219, truckSuv: 249 },
        features: ["Everything in Interior Refresh", "Detailed brushing", "Seat cleaning", "Carpet and mat cleaning", "Door panels and jambs", "Vent detailing", "Targeted steam cleaning on compatible surfaces", "Spot carpet and fabric seat shampooing and extraction", "Light stain treatment", "Leather deep cleaning", "Interior UV protection on compatible surfaces"],
      },
      {
        id: "deep-reset",
        tier: "Deep Clean",
        name: "Deep Interior Reset",
        description: "A comprehensive interior reset with full carpet and fabric seat shampooing and extraction, extensive steam cleaning, moderate stain treatment and odor-source cleaning.",
        ctaLabel: "Book Deep Interior Reset",
        prices: { coupe: 299, sedan: 349, truckSuv: 399 },
        features: ["Everything in Full Interior", "Extensive steam cleaning on compatible surfaces", "Full carpet shampoo and extraction", "Full fabric seat shampoo and extraction where suitable", "Moderate stain treatment", "Deep crevice work", "Odor-source cleaning", "Leather cleaning and protection", "Extended detail time"],
      },
    ],
  },
};

/** Applies one flat dollar reduction to every positive vehicle price in a saved
 * page configuration. Never changes package content, IDs, add-ons or discounts. */
export function reducePackagePrices(config: PricingPageConfig, amount: number): PricingPageConfig {
  if (!Number.isFinite(amount) || amount <= 0) return config;
  return {
    ...config,
    packages: config.packages.map(pkg => ({
      ...pkg,
      prices: Object.fromEntries(
        (Object.keys(VEHICLE_LABELS) as VehicleClass[]).map(vehicle => {
          const original = Number(pkg.prices?.[vehicle]);
          return [vehicle, Number.isFinite(original) && original > 0
            ? Math.max(0, Math.round((original - amount) * 100) / 100)
            : original];
        })
      ) as Record<VehicleClass, number>,
    })),
  };
}

function shouldMigrateLegacyPackageMenu(parsed: PricingPageConfig, fallback: PricingPageConfig) {
  if (fallback !== DEFAULT_PRICING_PAGES.packages) return false;
  const ids = new Set(parsed.packages.map((item) => item.id));
  const essential = parsed.packages.find((item) => item.id === "essential");
  const complete = parsed.packages.find((item) => item.id === "complete");
  const currentTwoPackageMenu =
    parsed.packages.length === 2 &&
    ids.has("essential") &&
    ids.has("complete") &&
    essential?.name === "Essential Detail" &&
    complete?.name === "Full Detail" &&
    essential.prices?.coupe === 159 &&
    essential.prices?.sedan === 189 &&
    essential.prices?.truckSuv === 199 &&
    complete.prices?.coupe === 219 &&
    complete.prices?.sedan === 249 &&
    complete.prices?.truckSuv === 279;

  return currentTwoPackageMenu || complete?.name === "Complete Detail";
}

export function parsePricingConfig(value: string | null | undefined, fallback: PricingPageConfig): PricingPageConfig {
  try {
    const parsed = JSON.parse(value || "") as PricingPageConfig;
    if (!parsed || !Array.isArray(parsed.packages)) return fallback;
    if (shouldMigrateLegacyPackageMenu(parsed, fallback)) return DEFAULT_PRICING_PAGES.packages;
    let config = parsed;
    if (fallback.interiorSpecialtyRevision === 1 && parsed.interiorSpecialtyRevision !== 1) {
      // Upgrade the agreed standard menu once; retain custom packages and other settings.
      const updated = parsed.packages.map(pkg => {
        const standard = fallback.packages.find(item => item.id === pkg.id);
        return standard ? { ...pkg, prices: standard.prices, features: standard.features, description: standard.description } : pkg;
      });
      config = { ...parsed, interiorSpecialtyRevision: 1, priceNote: fallback.priceNote, packages: updated };
    }
    if (fallback.fullCarInclusionsRevision === 1 && config.fullCarInclusionsRevision !== 1) {
      // Apply approved inclusions to the three standard full-car packages once.
      // Preserve current prices, custom packages, and other owner-controlled fields.
      config = {
        ...config,
        fullCarInclusionsRevision: 1,
        packages: config.packages.map(pkg => {
          const standard = fallback.packages.find(item => item.id === pkg.id);
          return standard ? { ...pkg, features: standard.features, description: standard.description } : pkg;
        }),
      };
    }
    return config;
  } catch {
    return fallback;
  }
}

export function getPackagePrice(config: PricingPageConfig, packageId: string, vehicleClass: string) {
  const pkg = config.packages.find((item) => item.id === packageId);
  if (!pkg) return null;
  if (!(vehicleClass in VEHICLE_LABELS)) return null;
  const key = vehicleClass as VehicleClass;
  const price = Number(pkg.prices?.[key]);
  if (!Number.isFinite(price) || price <= 0) return null;
  return { pkg, key, price };
}
