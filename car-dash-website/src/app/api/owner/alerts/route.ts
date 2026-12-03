import { NextRequest, NextResponse } from "next/server";
import { getCurrentAccountFromRequest, isOwnerAccount } from "@/lib/permissions";
import { listOwnerAlerts, resolveOwnerAlert } from "@/lib/notify/owner-alerts";

export const dynamic = "force-dynamic";

/** Owner alerts (also posted once to Discord): list, dismiss, mark as contacted. */
export async function GET(request: NextRequest) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!isOwnerAccount(auth)) return NextResponse.json({ error: "Owner access required." }, { status: 403 });
  const scope = request.nextUrl.searchParams.get("scope") === "all" ? "all" : "open";
  const alerts = await listOwnerAlerts(scope);
  return NextResponse.json({ alerts }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!isOwnerAccount(auth)) return NextResponse.json({ error: "Owner access required." }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const id = typeof body.id === "string" ? body.id : "";
  const action = body.action === "contacted" ? "contacted" : body.action === "dismiss" ? "dismissed" : null;
  if (!id || !action) return NextResponse.json({ error: "id and action (dismiss | contacted) are required." }, { status: 400 });
  const changed = await resolveOwnerAlert(id, action, auth?.name || auth?.id || null);
  if (!changed) return NextResponse.json({ error: "This alert was already handled." }, { status: 409 });
  return NextResponse.json({ ok: true, status: action });
}
