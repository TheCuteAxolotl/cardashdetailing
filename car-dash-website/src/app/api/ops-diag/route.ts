import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/** TEMPORARY read-only diagnostic for one customer's recurring plan (removed after the fix). */
function ok(request: NextRequest) {
  const expected = (process.env.NOTIFY_E2E_TOKEN || "").trim();
  const given = (request.nextUrl.searchParams.get("token") || "").trim();
  if (Date.now() > Date.parse("2026-12-06T06:00:00Z") || expected.length < 24 || given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

export async function GET(request: NextRequest) {
  if (!ok(request)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const name = (request.nextUrl.searchParams.get("name") || "lazar").toLowerCase();
  const like = `%${name}%`;
  const bookings = await prisma.$queryRaw<unknown[]>`
    SELECT "id","status","customerName","customerEmail","customerPhone","serviceName","preferredDate","preferredTime","quotedPrice","userId","createdAt","updatedAt", LEFT(COALESCE("notes",''),300) AS notes
    FROM "Booking" WHERE lower("customerName") LIKE ${like} ORDER BY "preferredDate" ASC NULLS LAST, "createdAt" ASC`;
  const plans = (await prisma.siteContent.findMany({ where: { key: { startsWith: "owner:cash-maintenance:" } }, select: { key: true, value: true, updatedAt: true } }))
    .filter((r) => r.value.toLowerCase().includes(name));
  const planIds = plans.map((p) => p.key.split(":").pop()!);
  const smsKeys = planIds.length ? await prisma.siteContent.findMany({ where: { OR: planIds.map((id) => ({ key: { startsWith: `owner:cash-sms:${id}:` } })) }, select: { key: true, value: true, updatedAt: true } }) : [];
  const logs = await prisma.$queryRaw<unknown[]>`
    SELECT "dedupeKey","type","channel","status","reason","recipient","attempts","bookingId","createdAt","updatedAt"
    FROM "NotificationLog" WHERE lower(COALESCE("customerName",'')) LIKE ${like} ORDER BY "updatedAt" DESC LIMIT 80`;
  const phones = [...new Set((bookings as { customerPhone: string | null }[]).map((b) => (b.customerPhone || "").replace(/\D/g, "").slice(-10)).filter(Boolean))];
  const consent = phones.length ? await prisma.$queryRaw<unknown[]>`
    SELECT "phone","scope","action","source","createdAt" FROM "CommConsentEvent" WHERE right(regexp_replace(COALESCE("phone",''),'\\D','','g'),10) = ANY(${phones}::text[]) ORDER BY "createdAt"` : [];
  const userIds = [...new Set([...(bookings as { userId: string | null }[]).map((b) => b.userId), ...plans.map((p) => (JSON.parse(p.value) as { userId?: string }).userId)].filter(Boolean))] as string[];
  const users = userIds.length ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, email: true } }) : [];
  const allPlansNoEmail = await prisma.$queryRaw<unknown[]>`SELECT count(*)::int AS n FROM "Booking" WHERE "id" LIKE 'monthly-%' AND COALESCE("customerEmail",'')='' AND "status" IN ('confirmed','pending')`;
  return NextResponse.json({ bookings, plans: plans.map((p) => ({ key: p.key, updatedAt: p.updatedAt, plan: JSON.parse(p.value) })), smsKeys, logs, consent, users, openPlanBookingsWithoutEmail: allPlansNoEmail }, { headers: { "Cache-Control": "no-store" } });
}
