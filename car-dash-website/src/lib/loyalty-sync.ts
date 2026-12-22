import { createHash, randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { isInvoiceFullyPaid } from "@/lib/paid-receipt";
import type { InvoiceRecord } from "@/lib/invoices";
import type { LoyaltyCard } from "@/lib/loyalty";
import { bookingVehicle, loyaltyIdentity, matchesBookingReference, mergeBookingIntoCard, type LoyaltyBooking } from "@/lib/loyalty-bookings";

export const LOYALTY_PREFIX = "owner:loyalty:";
export function loyaltyCardKey(identity: string) {
  return LOYALTY_PREFIX + "vehicle:" + createHash("sha256").update(identity).digest("hex");
}

/** Backfill historical work, or reconcile one recent booking. No credit for
 * cancelled, unfinished, free or unverified payments. Old card keys stay intact. */
export async function syncBookingLoyalty(bookingId?: string) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('car-dash-loyalty-sync'))::text`;
    const where = {
      ...(bookingId ? { id: bookingId } : {}),
      OR: [{ status: "completed" }, { status: "confirmed", detailJob: { is: { state: { in: ["awaiting_review", "approved"] } } } }],
    };
    const live = await tx.booking.findMany({ where, select: {
      id: true, vehicleId: true, customerName: true, customerPhone: true, vehicleYear: true, vehicleMake: true,
      vehicleModel: true, vehicleTrim: true, serviceName: true, preferredDate: true, createdAt: true,
    } });
    // Archive snapshots retain completed bookings even when removed from the active calendar.
    // Project only the small fields we need, never copy photos/messages from archives.
    const archived = bookingId ? [] : await tx.$queryRaw<{value: string}[]>`
      WITH archives AS MATERIALIZED (
        SELECT value::jsonb AS doc FROM "SiteContent"
        WHERE key LIKE 'deleted-record:v1:%'
      )
      SELECT jsonb_build_object(
        'id', doc->'snapshot'->'id',
        'vehicleId', doc->'snapshot'->'vehicleId',
        'customerName', doc->'snapshot'->'customerName',
        'customerPhone', doc->'snapshot'->'customerPhone',
        'vehicleYear', doc->'snapshot'->'vehicleYear',
        'vehicleMake', doc->'snapshot'->'vehicleMake',
        'vehicleModel', doc->'snapshot'->'vehicleModel',
        'vehicleTrim', doc->'snapshot'->'vehicleTrim',
        'serviceName', doc->'snapshot'->'serviceName',
        'preferredDate', doc->'snapshot'->'preferredDate',
        'createdAt', doc->'snapshot'->'createdAt')::text AS value
      FROM archives WHERE doc->>'kind' = 'booking'
      AND doc->>'restoredAt' IS NULL
      AND doc->'snapshot'->>'status' = 'completed'`;
    const saved = new Map<string, Omit<LoyaltyBooking, "reference" | "paid">>();
    for (const row of archived) { const b = JSON.parse(row.value); if (b.id) saved.set(b.id, b); }
    for (const b of live) saved.set(b.id, b);
    const ids = [...saved.keys()];
    const rows = await tx.siteContent.findMany({ where: { OR: [
      { key: { startsWith: LOYALTY_PREFIX } },
      { key: { in: ids.flatMap(id => ["invoice:booking-paid-" + id, "booking-reference:" + id]) } }
    ] }, select: { key: true, value: true } });
    const data = new Map(rows.map(row => [row.key, row.value]));
    const cards = rows.filter(row => row.key.startsWith(LOYALTY_PREFIX)).map(row => ({ ...row, card: JSON.parse(row.value) as LoyaltyCard }));
    let skipped = 0, changed = 0;
    const now = new Date().toISOString();
    for (const b of [...saved.values()].sort((a,b) => String(a.preferredDate || a.createdAt).localeCompare(String(b.preferredDate || b.createdAt)))) {
      const vehicle = bookingVehicle(b as LoyaltyBooking);
      const identity = loyaltyIdentity(b.customerName || "", b.customerPhone || "", vehicle);
      if (!identity) { skipped++; continue; }
      const invoiceRaw = data.get("invoice:booking-paid-" + b.id);
      let paid = false;
      if (invoiceRaw) { try { paid = isInvoiceFullyPaid(JSON.parse(invoiceRaw) as InvoiceRecord); } catch { /* malformed historical payment needs review */ } }
      const booking: LoyaltyBooking = { ...b, paid, reference: data.get("booking-reference:" + b.id) || b.id };
      const linked = cards.filter(c => c.card.bookings?.some(job => job.id === b.id) || c.card.events.some(e => matchesBookingReference(e, booking)));
      const sameIdentity = cards.filter(c => loyaltyIdentity(c.card.customer, c.card.phone, c.card.vehicle) === identity);
      const exactVehicle = b.vehicleId ? sameIdentity.filter(c => c.card.vehicleId === b.vehicleId) : [];
      const matches = linked.length ? linked : exactVehicle.length ? exactVehicle : sameIdentity.filter(c => !b.vehicleId || !c.card.vehicleId || c.card.vehicleId === b.vehicleId);
      if (matches.length > 1) { skipped++; continue; }
      let row = matches[0];
      if (row && loyaltyIdentity(row.card.customer, row.card.phone, row.card.vehicle) !== identity) { skipped++; continue; }
      if (!row) {
        const key = loyaltyCardKey(sameIdentity.length && b.vehicleId ? identity + ":" + b.vehicleId : identity);
        const card: LoyaltyCard = { id: randomUUID(), vin: "", vehicleId: b.vehicleId || undefined, customer: b.customerName, phone: b.customerPhone, vehicle, createdAt: now, version: 1, events: [] };
        const next = mergeBookingIntoCard(card, booking, now);
        const value = JSON.stringify(next);
        await tx.siteContent.create({ data: { key, value } });
        row = { key, value, card: next }; cards.push(row); changed++;
      } else {
        const merged = mergeBookingIntoCard(row.card, booking, now);
        const next = b.vehicleId && !merged.vehicleId
          ? { ...merged, vehicleId: b.vehicleId, version: merged === row.card ? merged.version + 1 : merged.version }
          : merged;
        if (next === row.card) continue;
        const value = JSON.stringify(next);
        const result = await tx.siteContent.updateMany({ where: { key: row.key, value: row.value }, data: { value } });
        if (!result.count) throw new Error("Loyalty card changed during sync. Retry.");
        row.value = value; row.card = next; changed++;
      }
    }
    return { cards: cards.map(row => row.card), skipped, changed };
  }, { timeout: 30000 });
}

/** Changes to job/payment records must never fail the underlying operation. The
 * loyalty dashboard also retries/backfills automatically on its next opening. */
export async function refreshBookingLoyalty(bookingId: string) {
  try { await syncBookingLoyalty(bookingId); }
  catch (error) { console.error("Loyalty reconciliation deferred:", bookingId, error); }
}
