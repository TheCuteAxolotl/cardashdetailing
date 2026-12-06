import { type NextRequest, NextResponse } from "next/server";
import { getCurrentAccountFromRequest, hasStaffPermission } from "@/lib/permissions";
import { guideDocuments } from "@/lib/staff-guide-content";
import { renderStaffGuidePdf } from "@/lib/staff-guide-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!hasStaffPermission(auth, "staffGuide")) {
    return NextResponse.json({error: "Staff Guide access required"}, {status: auth ? 403 : 401, headers: {"Cache-Control": "private, no-store"}});
  }
  const doc = guideDocuments.find(item => item.id === request.nextUrl.searchParams.get("guide"));
  if (!doc) return NextResponse.json({error: "Guide not found"}, {status: 404, headers: {"Cache-Control": "private, no-store"}});
  const bytes = renderStaffGuidePdf(doc);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'inline; filename="car-dash-' + doc.id + '.pdf"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
