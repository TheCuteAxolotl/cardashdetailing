import assert from "node:assert/strict";
import { DEFAULT_PRICING_PAGES, reducePackagePrices, parsePricingConfig } from "../src/lib/pricing-config";

const expected = {
  packages: [
    { id: "essential", prices: [149, 179, 199] },
    { id: "complete", prices: [239, 269, 299] },
    { id: "signature", prices: [499, 549, 599] },
  ],
  exterior: [
    { id: "maintenance-wash", prices: [69, 79, 99] },
    { id: "full-exterior", prices: [139, 159, 189] },
    { id: "paint-enhancement", prices: [289, 339, 439] },
  ],
  interior: [
    { id: "interior-refresh", prices: [109, 129, 149] },
    { id: "full-interior", prices: [189, 219, 249] },
    { id: "deep-reset", prices: [299, 349, 399] },
  ],
} as const;

for (const kind of ["packages","exterior","interior"] as const) {
  const actual = DEFAULT_PRICING_PAGES[kind].packages;
  assert.equal(actual.length, expected[kind].length);
  for (let i=0; i<actual.length; i++) {
    assert.equal(actual[i].id, expected[kind][i].id);
    assert.deepEqual([actual[i].prices.coupe,actual[i].prices.sedan,actual[i].prices.truckSuv], expected[kind][i].prices);
  }
}

const saved = {
  ...DEFAULT_PRICING_PAGES.interior,
  packages: [{
    ...DEFAULT_PRICING_PAGES.interior.packages[0],
    name: "Owner customized", featured: true,
    prices: {coupe:169, sedan:199.95, truckSuv:299},
  }],
};
const reduced = reducePackagePrices(saved, 10);
assert.deepEqual(reduced.packages[0].prices, {coupe:159,sedan:189.95,truckSuv:289});
assert.equal(reduced.packages[0].name, "Owner customized");
assert.equal(reduced.packages[0].featured, true);
assert.deepEqual(saved.packages[0].prices,{coupe:169,sedan:199.95,truckSuv:299});

const legacy = {
  ...DEFAULT_PRICING_PAGES.packages,
  packages: DEFAULT_PRICING_PAGES.packages.packages.slice(0,2).map((pkg,i) => ({
    ...pkg,
    prices: i===0 ? {coupe:159,sedan:189,truckSuv:199}:{coupe:219,sedan:249,truckSuv:279},
  })),
};
const migrated = parsePricingConfig(JSON.stringify(legacy), DEFAULT_PRICING_PAGES.packages);
assert.equal(migrated, DEFAULT_PRICING_PAGES.packages);
console.log("All nine packages and 27 vehicle prices reflect the current menu; custom menu discounts and legacy migration verified.");

// Older saved menus adopt the approved package inclusions and prices once.
const before = { ...DEFAULT_PRICING_PAGES.packages, interiorSpecialtyRevision: undefined, packages: DEFAULT_PRICING_PAGES.packages.packages.map(pkg => ({ ...pkg, prices: { coupe: 149, sedan: 179, truckSuv: 189 }, features: ["Legacy"] })) };
const upgraded = parsePricingConfig(JSON.stringify(before), DEFAULT_PRICING_PAGES.packages);
assert.equal(upgraded.packages.find(pkg => pkg.id === "complete")?.prices.coupe, 239);
assert.ok(upgraded.packages.find(pkg => pkg.id === "signature")?.features.some(feature => feature.includes("Full carpet shampoo")));
upgraded.packages[0].prices = { coupe: 155, sedan: 185, truckSuv: 205 };
assert.equal(parsePricingConfig(JSON.stringify(upgraded), DEFAULT_PRICING_PAGES.packages).packages[0].prices.coupe, 155);
