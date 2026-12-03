import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentAccountFromRequest, isOwnerAccount } from "@/lib/permissions";
import { automaticRemindersOff, setAutomaticReminders } from "@/lib/notify/owner-alerts";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

/** Owner switch: automatic reminders for ONE appointment. Recurring plans stay active. */
export async function GET(request: NextRequest, context: Context) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!isOwnerAccount(auth)) return NextResponse.json({ error: "Owner access required." }, { status: 403 });
  const { id } = await context.params;
  const booking = await prisma.booking.findUnique({ where: { id }, select: { id: true } });
  if (!booking) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  return NextResponse.json({ enabled: !(await automaticRemindersOff(id)) }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(request: NextRequest, context: Context) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!isOwnerAccount(auth)) return NextResponse.json({ error: "Owner access required." }, { status: 403 });
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  if (typeof body.enabled !== "boolean") return NextResponse.json({ error: "enabled must be true or false." }, { status: 400 });
  const booking = await prisma.booking.findUnique({ where: { id }, select: { id: true } });
  if (!booking) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  await setAutomaticReminders(id, body.enabled, auth?.id || null);
  return NextResponse.json({ enabled: body.enabled });
}
