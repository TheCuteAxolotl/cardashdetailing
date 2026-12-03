import "server-only";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { alertOwner } from "@/lib/notify/notify";
import { ensureNotifySchema } from "@/lib/notify/schema";

/**
 * Owner alerts with persistent de-duplication.
 *
 * Every alert has a stable key (e.g. `unreachable:<reminder key>`). The first time a key
 * is seen it is stored and posted to Discord; later occurrences only bump a counter, so
 * cron jobs running every few minutes can never repeat the same Discord message. Once the
 * owner dismisses an alert or marks the customer as contacted, it stays closed for good.
 */

export type OwnerAlertStatus = "open" | "dismissed" | "contacted" | "resolved";
export type OwnerAlertRow = {
  id: string; key: string; kind: string; title: string; detail: string | null; customerName: string | null;
  bookingId: string | null; status: OwnerAlertStatus; occurrences: number; firstAt: Date; lastAt: Date;
  resolvedAt: Date | null; resolvedBy: string | null; resolution: string | null;
};

let ready: Promise<void> | null = null;
export function ensureOwnerAlertSchema() {
  ready ??= (async () => {
    await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "OwnerAlert" (
      "id" TEXT PRIMARY KEY,
      "key" TEXT NOT NULL UNIQUE,
      "kind" TEXT NOT NULL,
      "title" TEXT NOT NULL,
      "detail" TEXT,
      "customerName" TEXT,
      "bookingId" TEXT,
      "status" TEXT NOT NULL DEFAULT 'open',
      "occurrences" INTEGER NOT NULL DEFAULT 1,
      "firstAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "lastAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "resolvedAt" TIMESTAMP(3),
      "resolvedBy" TEXT,
      "resolution" TEXT,
      CONSTRAINT "OwnerAlert_status_check" CHECK ("status" IN ('open','dismissed','contacted','resolved'))
    )`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "OwnerAlert_status_idx" ON "OwnerAlert"("status","lastAt" DESC)`);
  })().catch((error) => { ready = null; throw error; });
  return ready;
}

/**
 * Posts to Discord only the first time this key is seen. Returns true when Discord was notified.
 * Safe under concurrent cron runs: the unique key decides which run "wins".
 */
export async function alertOwnerOnce(input: {
  key: string; kind: string; title: string; text: string; detail?: string | null; customerName?: string | null; bookingId?: string | null;
}) {
  try {
    await ensureOwnerAlertSchema();
    const rows = await prisma.$queryRaw<{ inserted: boolean }[]>`
      INSERT INTO "OwnerAlert" ("id","key","kind","title","detail","customerName","bookingId")
      VALUES (${randomUUID()}, ${input.key.slice(0, 500)}, ${input.kind}, ${input.title.slice(0, 300)}, ${input.detail?.slice(0, 1000) || null},
              ${input.customerName || null}, ${input.bookingId || null})
      ON CONFLICT ("key") DO UPDATE SET "occurrences" = "OwnerAlert"."occurrences" + 1, "lastAt" = CURRENT_TIMESTAMP
      RETURNING (xmax = 0) AS inserted`;
    if (!rows[0]?.inserted) return false;
  } catch (error) {
    // If the alert table is unavailable, fall back to a plain alert rather than staying silent.
    console.error("Owner alert de-duplication unavailable:", error);
  }
  await alertOwner(input.text);
  return true;
}

export async function listOwnerAlerts(scope: "open" | "all" = "open", limit = 100) {
  await ensureOwnerAlertSchema();
  // Alerts about canceled bookings no longer need action.
  await prisma.$executeRaw`
    UPDATE "OwnerAlert" a SET "status"='resolved', "resolution"='booking_cancelled', "resolvedAt"=CURRENT_TIMESTAMP
    FROM "Booking" b WHERE a."bookingId" = b."id" AND a."status"='open' AND b."status"='cancelled'`;
  return scope === "open"
    ? prisma.$queryRaw<OwnerAlertRow[]>`SELECT * FROM "OwnerAlert" WHERE "status"='open' ORDER BY "lastAt" DESC LIMIT ${limit}::int`
    : prisma.$queryRaw<OwnerAlertRow[]>`SELECT * FROM "OwnerAlert" ORDER BY "lastAt" DESC LIMIT ${limit}::int`;
}

export async function resolveOwnerAlert(id: string, action: "dismissed" | "contacted", actor: string | null) {
  await ensureOwnerAlertSchema();
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "OwnerAlert" SET "status"=${action}, "resolvedAt"=CURRENT_TIMESTAMP, "resolvedBy"=${actor}, "resolution"=${action}
    WHERE "id"=${id} AND "status"='open' RETURNING "id"`;
  return rows.length > 0;
}

/* ------------------------------------------------------------------ */
/* Per-appointment automatic reminder switch (the plan stays active).  */
/* ------------------------------------------------------------------ */

const reminderOffKey = (bookingId: string) => `booking-reminders-off:${bookingId}`;

export async function automaticRemindersOff(bookingId: string) {
  return Boolean(await prisma.siteContent.findUnique({ where: { key: reminderOffKey(bookingId) }, select: { key: true } }));
}

export async function remindersOffFor(bookingIds: string[]) {
  if (!bookingIds.length) return new Set<string>();
  const rows = await prisma.siteContent.findMany({ where: { key: { in: bookingIds.map(reminderOffKey) } }, select: { key: true } });
  return new Set(rows.map((r) => r.key.slice("booking-reminders-off:".length)));
}

export async function setAutomaticReminders(bookingId: string, enabled: boolean, actor: string | null) {
  const key = reminderOffKey(bookingId);
  if (enabled) {
    await prisma.siteContent.deleteMany({ where: { key } });
  } else {
    const value = JSON.stringify({ at: new Date().toISOString(), by: actor });
    await prisma.siteContent.upsert({ where: { key }, create: { key, value }, update: { value } });
    // Nothing still queued for this appointment should go out.
    await ensureNotifySchema();
    await prisma.$executeRaw`
      UPDATE "NotificationLog" SET "status"='skipped', "reason"='reminders_off', "updatedAt"=CURRENT_TIMESTAMP
      WHERE "bookingId"=${bookingId} AND "type"='appointment_reminder' AND "status"='failed'`;
  }
}
