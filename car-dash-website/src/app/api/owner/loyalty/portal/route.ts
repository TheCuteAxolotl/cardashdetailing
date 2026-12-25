import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { getCurrentAccountFromRequest, hasStaffPermission } from "@/lib/permissions";
import type { LoyaltyCard } from "@/lib/loyalty";
import { customerPortalKey, newPortalToken } from "@/lib/loyalty-portal";
import { SITE_URL } from "@/lib/seo";

export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: NextRequest) {
  try {
    const account = await getCurrentAccountFromRequest(request);
    if (!hasStaffPermission(account, "loyalty")) return reply({ error: "Loyalty card permission required" }, 403);
    if (request.headers.get("sec-fetch-site") === "cross-site") return reply({ error: "Invalid request origin" }, 403);
    const body = await request.json().catch(() => null);
    if (typeof body?.cardId !== "string" || body.cardId.length > 80) return reply({ error: "Select a valid loyalty card." }, 400);
    const rows = await prisma.siteContent.findMany({ where: { key: { startsWith: "owner:loyalty:" } }, select: { value: true } });
    const card = rows.map(row => JSON.parse(row.value) as LoyaltyCard).find(card => card.id === body.cardId);
    if (!card) return reply({ error: "Loyalty card not found." }, 404);
    const key = customerPortalKey(card);
    if (!key) return reply({ error: "A complete customer name and phone number are required." }, 400);
    const token = newPortalToken();
    // Upsert preserves the same random code for all vehicles in this customer group.
    const row = await prisma.siteContent.upsert({
      where: { key }, create: { key, value: token },
      update: body.rotate === true ? { value: token } : {},
      select: { value: true },
    });
    const path = "/loyalty/" + row.value;
    const url = SITE_URL + path;
    const qr = await QRCode.toDataURL(url, { width: 320, margin: 4, errorCorrectionLevel: "M" });
    return reply({ url, path, qr });
  } catch {
    return reply({ error: "Could not prepare the digital card. Please try again." }, 500);
  }
}
