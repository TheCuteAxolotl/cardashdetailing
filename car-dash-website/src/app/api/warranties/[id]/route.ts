import { NextRequest, NextResponse } from "next/server";
import { ensureWarrantySchema } from "@/lib/warranty-schema";
import { prisma } from "@/lib/prisma";
import { publishWarrantyReference } from "@/lib/warranty-reference";
import { getCurrentAccountFromRequest, hasStaffPermission } from "@/lib/permissions";
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!hasStaffPermission(auth, "warranties")) return NextResponse.json({ error: "Warranty dashboard access required" }, { status: 403 });
  const { id } = await context.params;
  await ensureWarrantySchema();
  await prisma.warranty.delete({ where: { id } });
  return NextResponse.json({ success: true });
}


export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!hasStaffPermission(auth, "warranties")) return NextResponse.json({ error: "Warranty dashboard access required" }, { status: 403 });
  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  if (!body || typeof body.publicInstallerNotes !== "string" || body.publicInstallerNotes.length > 8000) {
    return NextResponse.json({ error: "Provide customer-visible installation notes (up to 8,000 characters)." }, { status: 400 });
  }
  try {
    await ensureWarrantySchema();
    const reference = await publishWarrantyReference(id, body.publicInstallerNotes.trim());
    if (!reference) return NextResponse.json({ error: "Warranty record not found." }, { status: 404 });
    return NextResponse.json({ lookupNumber: reference.number, publicInstallerNotes: reference.publicInstallerNotes });
  } catch {
    return NextResponse.json({ error: "Could not issue or update the lookup number." }, { status: 500 });
  }
}
