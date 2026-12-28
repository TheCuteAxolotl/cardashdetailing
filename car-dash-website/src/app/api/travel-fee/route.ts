import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientIp, hashVisitor } from "@/lib/support-security";
import { createTravelFeeQuote, drivingSeconds, normalizeTravelAddress, TRAVEL_FEE_UNAVAILABLE, TravelRoutingError } from "@/lib/travel-fee";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

// Per-instance protection against accidental repeats and abusive lookup bursts.
const requests = new Map<string, { count: number; expires: number }>();
function rateLimited(key: string, now = Date.now()) {
  for (const [id, entry] of requests) if (entry.expires <= now) requests.delete(id);
  const entry = requests.get(key);
  if (entry) { entry.count++; return entry.count > 12; }
  if (requests.size >= 10000) return true;
  requests.set(key, { count: 1, expires: now + 10 * 60 * 1000 });
  return false;
}

export async function POST(request: NextRequest) {
  try {
    if (request.headers.get("sec-fetch-site") === "cross-site" || !request.headers.get("content-type")?.includes("application/json")) {
      return NextResponse.json({ error: "Invalid travel lookup." }, { status: 400, headers });
    }
    const length = Number(request.headers.get("content-length") || 0);
    if (length > 4096) return NextResponse.json({ error: TRAVEL_FEE_UNAVAILABLE }, { status: 400, headers });
    const visitor = hashVisitor(getClientIp(request));
    if (rateLimited(visitor)) return NextResponse.json({ error: "Too many travel lookups. Please try again in a few minutes." }, { status: 429, headers });
    if (await prisma.blockedVisitor.findUnique({ where: { hash: visitor } })) return NextResponse.json({ error: "Travel lookups are unavailable from this connection." }, { status: 403, headers });
    const body = await request.json();
    const address = typeof body?.address === "string" && body.address.length <= 500 ? normalizeTravelAddress(body.address) : "";
    if (!/^\d{1,7}\s+\S/.test(address) || address.length < 10) return NextResponse.json({ error: "Enter your full street address, city and state." }, { status: 400, headers });
    const seconds = await drivingSeconds(address);
    return NextResponse.json(createTravelFeeQuote(address, seconds), { headers });
  } catch (error) {
    // Never log provider error bodies, request URLs, credentials, or the dispatch address.
    console.warn("Travel fee lookup unavailable:", error instanceof TravelRoutingError ? error.code : "unexpected-error");
    return NextResponse.json({ error: TRAVEL_FEE_UNAVAILABLE }, { status: 503, headers });
  }
}
