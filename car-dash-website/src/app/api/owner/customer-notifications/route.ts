import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentAccountFromRequest, isOwnerAccount } from "@/lib/permissions";
import { ensureNotifySchema } from "@/lib/notify/schema";
import { NOTIFICATION_LABELS, reasonText, retryNotification } from "@/lib/notify/notify";
import { recordConsentEvent } from "@/lib/notify/consent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Row = {
  id: string; type: string; channel: string; status: string; reason: string | null; recipient: string | null; delivery: string | null; deliveryDetail: string | null;
  customerName: string | null; bookingId: string | null; quoteId: string | null; invoiceId: string | null;
  manual: boolean; attempts: number; subject: string | null; createdAt: Date; updatedAt: Date; sentAt: Date | null;
};

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return !(request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== request.nextUrl.origin));
}

/** Owner notification center: delivery log with filters, plus summaries. */
export async function GET(request: NextRequest) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!isOwnerAccount(auth)) return NextResponse.json({ error: "Owner access required." }, { status: 403 });
  await ensureNotifySchema();
  const p = request.nextUrl.searchParams;
  const q = (p.get("q") || "").trim().toLowerCase().slice(0, 80);
  const type = p.get("type") || "";
  const channel = p.get("channel") || "";
  const status = p.get("status") || "";
  const bookingId = (p.get("bookingId") || "").trim();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(p.get("from") || "") ? new Date(`${p.get("from")}T00:00:00-06:00`) : new Date(Date.now() - 30 * 86400_000);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(p.get("to") || "") ? new Date(`${p.get("to")}T23:59:59-06:00`) : new Date(Date.now() + 86400_000);
  const like = `%${q}%`;

  const rows = await prisma.$queryRaw<Row[]>`
    SELECT "id","type","channel","status","reason","recipient","customerName","bookingId","quoteId","invoiceId","manual","attempts","subject","createdAt","updatedAt","sentAt","delivery","deliveryDetail"
    FROM "NotificationLog"
    WHERE "createdAt" BETWEEN ${from} AND ${to}
      AND (${type}::text = '' OR "type" = ${type})
      AND (${channel}::text = '' OR "channel" = ${channel})
      AND (${status}::text = '' OR "status" = ${status} OR (${status}::text = 'attention' AND ("status" = 'failed' OR ("status" = 'sending' AND "updatedAt" < CURRENT_TIMESTAMP - INTERVAL '10 minutes'))))
      AND (${bookingId}::text = '' OR "bookingId" = ${bookingId})
      AND (${q}::text = '' OR LOWER(COALESCE("customerName",'')) LIKE ${like} OR LOWER(COALESCE("recipient",'')) LIKE ${like})
    ORDER BY "createdAt" DESC LIMIT 300`;

  const [counts] = await prisma.$queryRaw<{ sent: bigint; failed: bigint; skipped: bigint; pending: bigint }[]>`
    SELECT COUNT(*) FILTER (WHERE "status"='sent')::bigint AS sent, COUNT(*) FILTER (WHERE "status"='failed')::bigint AS failed,
           COUNT(*) FILTER (WHERE "status"='skipped')::bigint AS skipped, COUNT(*) FILTER (WHERE "status"='sending')::bigint AS pending
    FROM "NotificationLog" WHERE "createdAt" > CURRENT_TIMESTAMP - INTERVAL '30 days'`;

  const optedOut = await prisma.$queryRaw<{ phone: string; createdAt: Date; source: string }[]>`
    SELECT DISTINCT ON ("phone") "phone","createdAt","source","action" FROM "CommConsentEvent"
    WHERE "phone" IS NOT NULL AND "scope"='transactional_sms' AND "action" IN ('opt_in','opt_out')
    ORDER BY "phone","createdAt" DESC`.then((list) => (list as unknown as { phone: string; createdAt: Date; source: string; action: string }[]).filter((r) => r.action === "opt_out"));

  const invalid = await prisma.$queryRaw<{ customerName: string | null; recipient: string | null; reason: string; channel: string; createdAt: Date }[]>`
    SELECT DISTINCT ON (COALESCE("recipient","customerName"), "reason") "customerName","recipient","reason","channel","createdAt" FROM "NotificationLog"
    WHERE "reason" IN ('invalid_email','invalid_phone','suppressed','permanent_failure') AND "createdAt" > CURRENT_TIMESTAMP - INTERVAL '60 days'
    ORDER BY COALESCE("recipient","customerName"), "reason", "createdAt" DESC LIMIT 50`;

  // Upcoming automatic reminders: confirmed bookings in the next 48 hours.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
  const twoDays = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date(Date.now() + 2 * 86400_000));
  const upcoming = await prisma.booking.findMany({
    where: { status: "confirmed", preferredDate: { gte: today, lte: twoDays } },
    select: { id: true, customerName: true, preferredDate: true, preferredTime: true, serviceName: true },
    orderBy: [{ preferredDate: "asc" }, { preferredTime: "asc" }], take: 30,
  });

  return NextResponse.json({
    rows: rows.map((r) => ({ ...r, typeLabel: NOTIFICATION_LABELS[r.type as keyof typeof NOTIFICATION_LABELS] || r.type, reasonText: reasonText(r.reason) })),
    counts: { sent: Number(counts?.sent || 0), failed: Number(counts?.failed || 0), skipped: Number(counts?.skipped || 0), pending: Number(counts?.pending || 0) },
    optedOut, invalid: invalid.map((r) => ({ ...r, reasonText: reasonText(r.reason) })), upcoming,
    types: Object.entries(NOTIFICATION_LABELS).map(([value, label]) => ({ value, label })),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

/**
 * Owner actions: retry a failed notice (consent re-checked), record an
 * opt-out the customer asked for by phone or email, or unpause an email
 * address after the customer confirms it. There is deliberately no action
 * that records an opt-in: only the customer can do that.
 */
export async function POST(request: NextRequest) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!isOwnerAccount(auth)) return NextResponse.json({ error: "Owner access required." }, { status: 403 });
  if (!sameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "");
  if (action === "retry") {
    const result = await retryNotification(String(body.id || ""), auth!.id);
    return result.ok ? NextResponse.json({ success: true }) : NextResponse.json({ error: result.error }, { status: 409 });
  }
  if (action === "record_opt_out") {
    const note = String(body.note || "").trim().slice(0, 300);
    if (!note) return NextResponse.json({ error: "Note how the customer asked to stop texts." }, { status: 400 });
    const id = await recordConsentEvent({ phone: String(body.phone || ""), action: "opt_out", source: "owner_recorded_opt_out", actorId: auth!.id, note });
    return id ? NextResponse.json({ success: true }) : NextResponse.json({ error: "Enter a valid phone number." }, { status: 400 });
  }
  if (action === "unsuppress_email") {
    await ensureNotifySchema();
    const email = String(body.email || "").trim().toLowerCase();
    await prisma.$executeRaw`DELETE FROM "EmailSuppression" WHERE "email"=${email}`;
    return NextResponse.json({ success: true });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
