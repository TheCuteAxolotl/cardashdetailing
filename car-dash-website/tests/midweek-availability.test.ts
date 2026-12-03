import assert from 'node:assert/strict';
import {
  configuredSlotsForDate,
  closeMinutesForDate,
  latestStartForDate,
  parseBookingAvailabilityConfig,
  isConfiguredBookingSlot,
} from '../src/lib/booking-availability';
import { fitsWithoutOverlap, timeMinutes } from '../src/lib/booking-duration';

// Mirrors the public calendar (/api/availability) and booking validation (booking-slot.ts).
function openSlots(config: ReturnType<typeof parseBookingAvailabilityConfig>, date: string, duration: number, busy: { start: number; duration: number }[] = []) {
  const slots = configuredSlotsForDate(config, date);
  const latest = latestStartForDate(date);
  const close = closeMinutesForDate(config, date, duration);
  return slots.filter(s => (!latest || timeMinutes(s)! <= timeMinutes(latest)!) && fitsWithoutOverlap(timeMinutes(s)!, duration, busy, close));
}

// Production-style saved config from before this change: Mon–Wed switched off, no version.
const legacy = parseBookingAvailabilityConfig(JSON.stringify({
  timezone: 'America/Chicago',
  weekly: {
    sunday: { enabled: true, slots: ['06:00', '07:00', '15:00'] },
    monday: { enabled: false, slots: [] }, tuesday: { enabled: false, slots: [] }, wednesday: { enabled: false, slots: [] },
    thursday: { enabled: true, slots: ['08:00', '12:00', '16:00'] },
    friday: { enabled: true, slots: ['08:00', '12:00', '16:00'] },
    saturday: { enabled: true, slots: ['08:00', '12:00', '16:00'] },
  },
  overrides: [{ date: '2026-12-29', closed: true, slots: [] }],
}));

// 1. Mon–Wed migrated on, 6:00 AM – 3:30 PM starts.
for (const d of ['monday', 'tuesday', 'wednesday'] as const) {
  assert.equal(legacy.weekly[d].enabled, true);
  assert.equal(legacy.weekly[d].slots[0], '06:00');
  assert.equal(legacy.weekly[d].slots.at(-1), '15:30');
}
assert.equal(legacy.scheduleVersion, 2);

// 2. Thursday–Sunday untouched.
assert.deepEqual(legacy.weekly.thursday.slots, ['08:00', '12:00', '16:00']);
assert.deepEqual(legacy.weekly.sunday.slots, ['06:00', '07:00', '15:00']);

// 3. Requested dates are open (Dec 29 has a closed override in this fixture → closed: overrides win).
const config = parseBookingAvailabilityConfig(JSON.stringify({ ...legacy, overrides: [] }));
for (const date of ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-28', '2026-12-29', '2026-12-30']) {
  assert.ok(openSlots(config, date, 180).length > 0, date + ' should be open');
}
assert.deepEqual(configuredSlotsForDate(legacy, '2026-12-29'), [], 'date override closes a recurring Tuesday');

// 4. Dec 1–16 closed for the public, including Mon–Wed and Thu–Sun.
for (let d = 1; d <= 16; d++) {
  const date = `2026-12-${String(d).padStart(2, '0')}`;
  assert.deepEqual(configuredSlotsForDate(config, date), [], date);
}
// Mon–Wed before Dec 17 stays closed even outside the blackout.
assert.deepEqual(configuredSlotsForDate(config, '2026-11-30'), []);
// Recurring weekly in future months.
assert.ok(openSlots(config, '2027-01-04', 180).length > 0);
assert.ok(openSlots(config, '2027-06-16', 180).length > 0);

// 5. Services must finish by 4:00 PM on Mon–Wed.
assert.equal(openSlots(config, '2026-12-21', 180).at(-1), '13:00');
assert.equal(openSlots(config, '2026-12-21', 600).at(-1), '06:00');
assert.deepEqual(openSlots(config, '2026-12-21', 660), [], '11-hour job cannot fit 6–4');
assert.equal(isConfiguredBookingSlot(config, '2026-12-21', '6:00 AM'), true);
assert.equal(isConfiguredBookingSlot(config, '2026-12-21', '4:00 PM'), false);

// 6. Existing appointment blocks overlapping starts (no double booking).
const busy = [{ start: 9 * 60, duration: 180 }];
const open = openSlots(config, '2026-12-22', 120, busy);
assert.ok(!open.includes('09:00') && !open.includes('08:00') && !open.includes('11:30'));
assert.ok(open.includes('06:00') && open.includes('12:00') && open.includes('14:00'));

// 7. Thursday keeps its old close rule (latest start 4 PM, may run past).
assert.ok(openSlots(config, '2026-12-17', 180).includes('16:00'));

// 8. After the owner saves (version 2), turning Monday off is respected.
const saved = parseBookingAvailabilityConfig(JSON.stringify({ ...config, weekly: { ...config.weekly, monday: { enabled: false, slots: [] } } }));
assert.deepEqual(configuredSlotsForDate(saved, '2026-12-21'), []);
assert.ok(configuredSlotsForDate(saved, '2026-12-22').length > 0);

console.log('midweek availability: all checks passed');
