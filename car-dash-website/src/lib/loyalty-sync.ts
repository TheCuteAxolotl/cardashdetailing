import { createHash, randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { isInvoiceFullyPaid } from "@/lib/paid-receipt";
import type { InvoiceRecord } from "@/lib/invoices";
import type { LoyaltyCard } from "@/lib/loyalty";
import { bookingVehicle, cardMatchesBooking, isAutomaticCard, loyaltyIdentity, matchesBookingReference, mergeBookingIntoCard, type LoyaltyBooking } from "@/lib/loyalty-bookings";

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
    const reviewBookings: {id:string; customer:string; vehicle:string; reason:string}[] = [];
    const now = new Date().toISOString();
    // The first automated import may have made a trim-specific or first-name
    // only duplicate of an older VIN card. Preserve the entire original record
    // under an archive key, then re-evaluate its bookings on the older card.
    if (!bookingId) {
      for (const source of [...cards]) {
        if (!isAutomaticCard(source.card)) continue;
        const bookings = (source.card.bookings || []).map(link => saved.get(link.id));
        if (!bookings.length || bookings.some(b => !b)) continue;
        const all = bookings as Omit<LoyaltyBooking, "reference" | "paid">[];
        const invalid = all.every(b => !bookingVehicle(b as LoyaltyBooking));
        const targets = cards.filter(target => target !== source && !isAutomaticCard(target.card) && all.every(b => cardMatchesBooking(target.card, b as LoyaltyBooking)));
        if (!invalid && targets.length !== 1) continue;
        const reason = invalid ? "Incomplete or multi-vehicle booking; needs separate vehicle details" : "Reconciled automatically with existing vehicle card";
        const archivedValue = JSON.stringify({ card: source.card, reason, mergedInto: targets[0]?.card.id || null, archivedAt: now });
        const archived = await tx.siteContent.updateMany({ where: { key: source.key, value: source.value }, data: { key: "owner:loyalty-archive:" + source.card.id, value: archivedValue } });
        if (!archived.count) throw new Error("Loyalty card changed during historical reconciliation. Retry.");
        cards.splice(cards.indexOf(source), 1);
        changed++;
      }
    }
    for (const b of [...saved.values()].sort((a,b) => String(a.preferredDate || a.createdAt).localeCompare(String(b.preferredDate || b.createdAt)))) {
      const vehicle = bookingVehicle(b as LoyaltyBooking);
      const identity = loyaltyIdentity(b.customerName || "", b.customerPhone || "", vehicle);
      if (!identity) { skipped++; reviewBookings.push({ id:b.id, customer:b.customerName, vehicle:[b.vehicleYear,b.vehicleMake,b.vehicleModel,b.vehicleTrim].filter(Boolean).join(" "), reason:"Missing individual vehicle details, name or phone" }); continue; }
      const invoiceRaw = data.get("invoice:booking-paid-" + b.id);
      let paid = false;
      if (invoiceRaw) { try { paid = isInvoiceFullyPaid(JSON.parse(invoiceRaw) as InvoiceRecord); } catch { /* malformed historical payment needs review */ } }
      const booking: LoyaltyBooking = { ...b, paid, reference: data.get("booking-reference:" + b.id) || b.id };
      const linked = cards.filter(c => c.card.bookings?.some(job => job.id === b.id) || c.card.events.some(e => matchesBookingReference(e, booking)));
      const sameIdentity = cards.filter(c => cardMatchesBooking(c.card, booking));
      const exactVehicle = b.vehicleId ? sameIdentity.filter(c => c.card.vehicleId === b.vehicleId) : [];
      const matches = linked.length ? linked : exactVehicle.length ? exactVehicle : sameIdentity.filter(c => !b.vehicleId || !c.card.vehicleId || c.card.vehicleId === b.vehicleId);
      if (matches.length > 1) { skipped++; reviewBookings.push({id:b.id,customer:b.customerName,vehicle,reason:"Multiple possible vehicle cards"}); continue; }
      let row = matches[0];
      if (row && !cardMatchesBooking(row.card, booking)) { skipped++; reviewBookings.push({id:b.id,customer:b.customerName,vehicle,reason:"Booking identity changed; check the existing linked card"}); continue; }
      if (!row) {
        const naturalKey = loyaltyCardKey(identity);
        const key = cards.some(c => c.key === naturalKey) && b.vehicleId ? loyaltyCardKey(identity + ":" + b.vehicleId) : naturalKey;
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
    return { cards: cards.map(row => row.card), skipped, changed, reviewBookings };
  }, { timeout: 30000 });
}

/** Changes to job/payment records must never fail the underlying operation. The
 * loyalty dashboard also retries/backfills automatically on its next opening. */
export async function refreshBookingLoyalty(bookingId: string) {
  try { await syncBookingLoyalty(bookingId); }
  catch (error) { console.error("Loyalty reconciliation deferred:", bookingId, error); }
}
