import { prisma } from "@/lib/prisma";

let schemaReady: Promise<void> | null = null;

/** Additive, repeatable upgrade; keep legacy foreign keys, records and indexes. */
export function ensureWarrantySchema() {
  if (!schemaReady) {
    schemaReady = prisma.$executeRaw`
      ALTER TABLE "Warranty"
        ALTER COLUMN "userId" DROP NOT NULL,
        ALTER COLUMN "vehicleId" DROP NOT NULL,
        ADD COLUMN IF NOT EXISTS "bookingId" TEXT,
        ADD COLUMN IF NOT EXISTS "customerName" TEXT,
        ADD COLUMN IF NOT EXISTS "customerEmail" TEXT,
        ADD COLUMN IF NOT EXISTS "vehicleYear" TEXT,
        ADD COLUMN IF NOT EXISTS "vehicleMake" TEXT,
        ADD COLUMN IF NOT EXISTS "vehicleModel" TEXT,
        ADD COLUMN IF NOT EXISTS "vehicleTrim" TEXT
    `.then(() => undefined).catch(error => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}
