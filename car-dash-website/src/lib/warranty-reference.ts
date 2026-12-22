import { randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ensureWarrantySchema } from "@/lib/warranty-schema";

const recordKey = (id: string) => `ceramic-warranty-record:${id}`;
const lookupKey = (number: string) => `ceramic-warranty-lookup:${number}`;
export type WarrantyReference = { number: string; publicInstallerNotes: string };

export function normalizeWarrantyNumber(value: string) {
  return value.trim().replace(/[\s-]/g, "");
}
export function isWarrantyNumber(value: string) {
  return /^[1-9][0-9]{19}$/.test(value);
}
export function newWarrantyNumber() {
  return String(randomInt(1, 10)) + Array.from({ length: 19 }, () => randomInt(0, 10)).join("");
}
function parseReference(value: string): WarrantyReference | null {
  try {
    const data = JSON.parse(value);
    if (typeof data.number !== "string" || !isWarrantyNumber(data.number) || typeof data.publicInstallerNotes !== "string") return null;
    return { number: data.number, publicInstallerNotes: data.publicInstallerNotes };
  } catch { return null; }
}
const collision = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

/** The unique SiteContent keys reserve each random number and its reverse
 * mapping atomically, using the same established storage as booking numbers. */
export async function createWarrantyWithReference(data: Prisma.WarrantyUncheckedCreateInput, publicInstallerNotes: string) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const reference = { number: newWarrantyNumber(), publicInstallerNotes };
    try {
      return await prisma.$transaction(async tx => {
        const warranty = await tx.warranty.create({ data });
        await tx.siteContent.create({ data: { key: lookupKey(reference.number), value: warranty.id } });
        await tx.siteContent.create({ data: { key: recordKey(warranty.id), value: JSON.stringify(reference) } });
        return { ...warranty, lookupNumber: reference.number, publicInstallerNotes };
      });
    } catch (error) { if (!collision(error)) throw error; }
  }
  throw new Error("Could not reserve a unique ceramic warranty number.");
}

/** Authorized staff may issue a number for an older warranty or explicitly
 * update customer-visible notes. Never copy legacy internal notes automatically. */
export async function publishWarrantyReference(id: string, publicInstallerNotes: string) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await prisma.$transaction(async tx => {
        const warranty = await tx.warranty.findUnique({ where: { id }, select: { id: true } });
        if (!warranty) return null;
        const existing = await tx.siteContent.findUnique({ where: { key: recordKey(id) } });
        if (existing) {
          const ref = parseReference(existing.value);
          if (!ref) throw new Error("Invalid stored warranty reference.");
          const updated = { ...ref, publicInstallerNotes };
          await tx.siteContent.update({ where: { key: recordKey(id) }, data: { value: JSON.stringify(updated) } });
          return updated;
        }
        const reference = { number: newWarrantyNumber(), publicInstallerNotes };
        await tx.siteContent.create({ data: { key: lookupKey(reference.number), value: id } });
        await tx.siteContent.create({ data: { key: recordKey(id), value: JSON.stringify(reference) } });
        return reference;
      });
    } catch (error) { if (!collision(error)) throw error; }
  }
  throw new Error("Could not reserve a unique ceramic warranty number.");
}
export async function getWarrantyReferences(ids: string[]) {
  if (!ids.length) return new Map<string, WarrantyReference>();
  const rows = await prisma.siteContent.findMany({ where: { key: { in: ids.map(recordKey) } }, select: { key: true, value: true } });
  const refs = new Map<string, WarrantyReference>();
  for (const row of rows) {
    const ref = parseReference(row.value);
    if (ref) refs.set(row.key.slice("ceramic-warranty-record:".length), ref);
  }
  return refs;
}

/** Public lookup. Explicit allowlist only; no name, email, address, VIN,
 * booking identifiers or private installer notes are returned. */
export async function lookupCeramicWarranty(number: string) {
  if (!isWarrantyNumber(number)) return null;
  const forward = await prisma.siteContent.findUnique({ where: { key: lookupKey(number) }, select: { value: true } });
  if (!forward) return null;
  const reverse = await prisma.siteContent.findUnique({ where: { key: recordKey(forward.value) }, select: { value: true } });
  const reference = reverse && parseReference(reverse.value);
  if (!reference || reference.number !== number) return null;
  await ensureWarrantySchema();
  const warranty = await prisma.warranty.findUnique({
    where: { id: forward.value },
    select: {
      bookingId: true, vehicleYear: true, vehicleMake: true, vehicleModel: true, vehicleTrim: true,
      vehicle: { select: { year: true, make: true, model: true, trim: true } },
      coatingName: true, durationYears: true, installedAt: true, expiresAt: true, status: true,
    },
  });
  if (!warranty) return null; // deleted/revoked entries must never display stale records
  const vehicle = warranty.bookingId
    ? [warranty.vehicleYear, warranty.vehicleMake, warranty.vehicleModel, warranty.vehicleTrim]
    : [warranty.vehicle?.year, warranty.vehicle?.make, warranty.vehicle?.model, warranty.vehicle?.trim];
  return {
    kind: "ceramic" as const, number,
    vehicle: vehicle.filter(part => part && !/^not specified$/i.test(part)).join(" "),
    coatingName: warranty.coatingName, durationYears: warranty.durationYears,
    installedAt: warranty.installedAt.toISOString().slice(0, 10),
    expiresAt: warranty.expiresAt.toISOString().slice(0, 10),
    status: warranty.status,
    installerNotes: reference.publicInstallerNotes,
  };
}
