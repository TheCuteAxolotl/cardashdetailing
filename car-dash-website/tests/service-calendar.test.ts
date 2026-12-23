import assert from "node:assert/strict";
import { bookedTotals, bookingPriceLabel, serviceBreakdown, serviceCategory, serviceColor, serviceLabel } from "../src/lib/service-calendar";

const booking = (id: string, serviceName: string, quotedPrice: number | null, status = "confirmed") => ({ id, serviceName, quotedPrice, status });
assert.equal(serviceCategory("Full Detail — Sedan").key, "full");
assert.equal(serviceCategory("Full Interior Detail — SUV/CRV").key, "interior");
assert.equal(serviceCategory("Full Exterior Detail — Sedan").key, "exterior");
assert.equal(serviceCategory("5-Year Ceramic Coating").key, "ceramic");
assert.equal(serviceCategory("2-Step Paint Correction").key, "paint");
assert.equal(serviceCategory("Ceramic Maintenance Wash").key, "maintenance");
assert.equal(serviceCategory("Express Full Detail").key, "express");
assert.equal(serviceLabel("Full Detail — Truck/3 Row SUV"), "Full Detail");
assert.equal(serviceColor(booking("one", "Full Detail", 100), {one: "#123456"}), "#123456");
assert.equal(serviceColor(booking("one", "Full Detail", 100), {one: "bad"}), serviceCategory("Full Detail").color);
const rows = [
  booking("one", "Full Detail — Sedan", 219.25),
  booking("two", "Full Detail — SUV/CRV", 249.5, "completed"),
  booking("three", "Full Interior Detail", null),
  booking("four", "Exterior Detail", 0),
  booking("five", "Ceramic Coating", 999, "pending"),
  booking("six", "Paint Correction", 299, "cancelled"),
];
assert.deepEqual(bookedTotals(rows), { count: 4, total: 468.75, unpriced: 1 });
assert.equal(bookingPriceLabel(rows[2]), "Price TBD");
assert.equal(bookingPriceLabel(rows[3]), "$0");
const breakdown = serviceBreakdown(rows);
assert.equal(breakdown.length, 3);
assert.equal(breakdown[0].label, "Full Detail");
assert.equal(breakdown[0].count, 2);
assert.equal(breakdown[0].priceLabel, "$219.25–$249.50");
assert.equal(breakdown[0].total, 468.75);
assert.equal(breakdown.find(row => row.label === "Full Interior Detail")?.unpriced, 1);
console.log("Service calendar calculation checks passed");
