import assert from "node:assert/strict";
import { DEFAULT_BOOKING_PRICING, parseBookingPricingConfig, undercarriageService, STANDALONE_UNDERCARRIAGE_SERVICE_ID, UNDERCARRIAGE_ADD_ON_ID, UNDERCARRIAGE_NAME } from "../src/lib/booking-pricing";
import { catalogServices, catalogAddOns, resolveOwnerPricing, VEHICLE_CLASSES } from "../src/lib/booking-catalog";
import { recommendedServiceMinutes, totalBookingMinutes } from "../src/lib/booking-duration";

const key = `service:${STANDALONE_UNDERCARRIAGE_SERVICE_ID}`;
const legacy = JSON.stringify({ interiorSpecialtyRevision: 1, headlightStandalonePrice: 119, addOns: [
  {id: "underbody", name: "Underbody Cleaning", price: 30, active: true},
  {id: "pet-hair", name: "Pet Hair Removal", price: 42, active: true},
] });
const parsed = parseBookingPricingConfig(legacy);
assert.equal(parsed.addOns.filter(x => x.id === UNDERCARRIAGE_ADD_ON_ID).length, 1);
assert.equal(parsed.addOns.find(x => x.id === UNDERCARRIAGE_ADD_ON_ID)?.price, 40);
assert.equal(parsed.addOns.find(x => x.id === "pet-hair")?.price, 42);
assert.equal(parsed.headlightStandalonePrice, 119);
assert.equal(undercarriageService(DEFAULT_BOOKING_PRICING)?.price, 40);
assert.equal(undercarriageService(parsed)?.title, UNDERCARRIAGE_NAME);
const missing = parseBookingPricingConfig(JSON.stringify({addOns: []}));
assert.equal(undercarriageService(missing)?.price, 40);
const source = {bookingPricingConfig: legacy};
for (const vehicleClass of VEHICLE_CLASSES) {
  assert.equal(catalogServices(source, vehicleClass).find(s=>s.key === key)?.price, 40);
  assert.deepEqual(catalogAddOns(source, key), []);
  const result = resolveOwnerPricing({vehicleClass, serviceKey: key, addOnIds: []}, source);
  assert.ok(result.ok);
  assert.equal(result.quotedPrice, 40);
  assert.equal(result.serviceName, UNDERCARRIAGE_NAME);
  assert.ok(result.noteLines.includes("Add-ons: None"));
  assert.ok(result.noteLines.includes("Estimated duration minutes: 30"));
  assert.equal(resolveOwnerPricing({vehicleClass, serviceKey: key, addOnIds: [UNDERCARRIAGE_ADD_ON_ID]}, source).ok, false);
  const packageService = catalogServices(source, vehicleClass).find(s => s.key.startsWith("package:"))!;
  const addOn = resolveOwnerPricing({vehicleClass, serviceKey: packageService.key, addOnIds: [UNDERCARRIAGE_ADD_ON_ID]}, source);
  assert.ok(addOn.ok);
  assert.equal(addOn.quotedPrice, packageService.price + 40);
}
assert.equal(recommendedServiceMinutes(key, UNDERCARRIAGE_NAME), 30);
assert.equal(totalBookingMinutes(UNDERCARRIAGE_NAME, [], 30), 30);
const revised = parseBookingPricingConfig(JSON.stringify({...parsed, addOns: parsed.addOns.map(x => x.id === UNDERCARRIAGE_ADD_ON_ID ? {...x, price: 45} : x)}));
assert.equal(undercarriageService(revised)?.price, 45);
assert.equal(undercarriageService(parseBookingPricingConfig(JSON.stringify({...parsed, addOns: parsed.addOns.filter(x=>x.id !== UNDERCARRIAGE_ADD_ON_ID)}))), null);
console.log("Undercarriage tests passed: legacy price upgrade, all vehicle classes, standalone/no add-ons, package add-on, timing and owner price edits.");
