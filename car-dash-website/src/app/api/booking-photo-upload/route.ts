import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientIp, hashVisitor } from "@/lib/support-security";
import { MAX_BOOKING_PHOTOS } from "@/lib/booking-photos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Customers attach vehicle photos while booking. Files go straight from the
// phone to Vercel Blob; this route only hands out short-lived upload tokens.
const PER_HOUR = MAX_BOOKING_PHOTOS * 2;
let tableReady: Promise<unknown> | null = null;

function ensureTable() {
  tableReady ??= prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "BookingPhotoUploadLog" ("id" BIGSERIAL PRIMARY KEY, "visitor" TEXT NOT NULL, "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now())`)
    .then(() => prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "BookingPhotoUploadLog_visitor_idx" ON "BookingPhotoUploadLog" ("visitor", "createdAt")`))
    .catch((error) => { tableReady = null; throw error; });
  return tableReady;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as HandleUploadBody;
    const visitor = hashVisitor(getClientIp(request));
    const response = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!/^booking-photos\/[\w-]+\.(jpe?g|png|webp)$/i.test(pathname)) throw new Error("Please upload a JPG, PNG or WebP photo.");
        const blocked = await prisma.blockedVisitor.findUnique({ where: { hash: visitor } });
        if (blocked) throw new Error("Uploads are unavailable from this connection.");
        await ensureTable();
        const rows = await prisma.$queryRawUnsafe<{ n: number }[]>(
          `SELECT count(*)::int AS n FROM "BookingPhotoUploadLog" WHERE "visitor" = $1::text AND "createdAt" > now() - interval '1 hour'`, visitor);
        if ((rows[0]?.n ?? 0) >= PER_HOUR) throw new Error("Too many photos uploaded. Please try again later.");
        await prisma.$executeRawUnsafe(`INSERT INTO "BookingPhotoUploadLog" ("visitor") VALUES ($1::text)`, visitor);
        return {
          allowedContentTypes: ["image/jpeg", "image/png", "image/webp"],
          maximumSizeInBytes: 20 * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async () => {},
    });
    return NextResponse.json(response);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Upload failed" }, { status: 400 });
  }
}
