import assert from "node:assert/strict";
import { DEFAULT_PRICING_PAGES, parsePricingConfig } from "../src/lib/pricing-config";
import { addOnIncludedInPackage } from "../src/lib/booking-pricing";

const config = DEFAULT_PRICING_PAGES.packages;
const [essential, full, signature] = config.packages;
assert.deepEqual(config.packages.map(pkg => Object.values(pkg.prices)), [[149,179,199],[239,269,299],[499,549,599]]);
for (const pkg of config.packages) {
  assert.ok(pkg.features.some(feature => /interior surface protection/i.test(feature)));
  assert.ok(pkg.features.some(feature => /ceramic sealant/i.test(feature)));
  assert.ok(pkg.features.some(feature => /gloss and hydrophobic/i.test(feature)));
}
assert.ok(!essential.features.some(feature => /UV protection|shampoo|extraction/i.test(feature)));
assert.ok(full.features.some(feature => /interior UV protection/i.test(feature)));
assert.ok(full.features.some(feature => /spot extraction.*not complete extraction/i.test(feature)));
assert.ok(full.features.some(feature => /two-stage vacuuming/i.test(feature)));
assert.ok(full.features.some(feature => /targeted fabric seat shampooing/i.test(feature)));
assert.ok(full.features.some(feature => /targeted carpet shampooing/i.test(feature)));
assert.ok(signature.features.some(feature => /full carpet shampoo and extraction/i.test(feature)));
assert.ok(signature.features.some(feature => /full fabric seat shampoo and extraction/i.test(feature)));
assert.ok(signature.features.some(feature => /interior UV protection/i.test(feature)));
assert.ok(signature.features.some(feature => /premium ceramic sealant/i.test(feature)));
assert.ok(signature.features.some(feature => /one-step machine polishing/i.test(feature)));
assert.ok(!signature.features.some(feature => /not complete extraction/i.test(feature)));

const old = {
  ...config, fullCarInclusionsRevision: undefined,
  packages: [...config.packages.map(pkg => ({ ...pkg, prices: {coupe: 123, sedan: 234, truckSuv: 345}, features: ["Old copy"] })),
    { ...essential, id: "custom", features: ["Owner custom service"] }],
};
const updated = parsePricingConfig(JSON.stringify(old), config);
assert.equal(updated.fullCarInclusionsRevision, 1);
for (const [i, pkg] of updated.packages.slice(0,3).entries()) {
  assert.deepEqual(pkg.prices, old.packages[i].prices);
  assert.deepEqual(pkg.features, config.packages[i].features);
}
assert.deepEqual(updated.packages[3], old.packages[3]);
updated.packages[0].features = ["Owner edited later"];
assert.deepEqual(parsePricingConfig(JSON.stringify(updated), config).packages[0].features, ["Owner edited later"]);
const interior = DEFAULT_PRICING_PAGES.interior;
assert.deepEqual(parsePricingConfig(JSON.stringify(interior), interior), interior);

for (const id of ["essential", "complete", "signature"]) {
  assert.equal(addOnIncludedInPackage("packages", id, "ceramic-sealant"), true);
  assert.equal(addOnIncludedInPackage("packages", id, "hand-wax"), true);
}
assert.equal(addOnIncludedInPackage("packages", "complete", "seat-shampoo"), false);
assert.equal(addOnIncludedInPackage("packages", "complete", "carpet-extraction"), false);
assert.equal(addOnIncludedInPackage("packages", "signature", "seat-shampoo"), true);
assert.equal(addOnIncludedInPackage("packages", "signature", "carpet-extraction"), true);
assert.equal(addOnIncludedInPackage("packages", "signature", "iron-decon"), true);
assert.equal(addOnIncludedInPackage("packages", "signature", "clay-bar"), true);
assert.equal(addOnIncludedInPackage("exterior", "maintenance-wash", "ceramic-sealant"), false);
console.log("Full-car inclusions, preserved custom pricing, revision idempotence, and included add-ons verified.");
