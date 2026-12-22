import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentAccountFromRequest, hasStaffPermission } from "@/lib/permissions";
import { ensureWarrantySchema } from "@/lib/warranty-schema";
import { createWarrantyWithReference, getWarrantyReferences } from "@/lib/warranty-reference";

export async function GET(request: NextRequest) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!auth) return NextResponse.json({ error: "Login required" }, { status: 401 });
  try {
    await ensureWarrantySchema();
    const staff = hasStaffPermission(auth, "warranties");
    const warranties = await prisma.warranty.findMany({ where: staff ? {} : { userId: auth.id }, include: { vehicle: true, user: { select: { name: true, email: true } } }, orderBy: { installedAt: "desc" } });
    const references = await getWarrantyReferences(warranties.map(w => w.id));
    // Preserve the original API shape for existing account dashboards. Booking
    // records use an immutable snapshot, even when a booking later changes.
    return NextResponse.json(warranties.map(w => ({
      ...w,
      installerNotes: staff ? w.installerNotes : (references.get(w.id)?.publicInstallerNotes || null),
      lookupNumber: references.get(w.id)?.number ?? null,
      publicInstallerNotes: references.get(w.id)?.publicInstallerNotes ?? "",
      vehicle: w.bookingId ? { year: w.vehicleYear || "", make: w.vehicleMake || "", model: w.vehicleModel || "", trim: w.vehicleTrim } : w.vehicle || {year: "", make: "", model: "", trim: null},
      user: w.bookingId ? { name: w.customerName || "Customer", email: w.customerEmail || "" } : w.user || {name: "Customer", email: ""},
    })));
  } catch (error) {
    console.error("Load warranty records failed:", error);
    return NextResponse.json({ error: "Could not load warranty records." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!hasStaffPermission(auth, "warranties")) return NextResponse.json({ error: "Warranty dashboard access required" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({error: "Invalid warranty details."}, {status: 400});
  const vehicleId = typeof body.vehicleId === "string" ? body.vehicleId.trim() : "";
  const bookingId = typeof body.bookingId === "string" ? body.bookingId.trim() : "";
  const durationYears = Number(body.durationYears);
  const day = String(body.installedAt || "");
  const installedAt = new Date(day + "T12:00:00.000Z");
  const coatingName = String(body.coatingName || "").trim();
  const installerNotes = String(body.installerNotes || "").trim();
  const publicInstallerNotes = typeof body.publicInstallerNotes === "string" ? body.publicInstallerNotes.trim() : "";
  if ((Boolean(vehicleId) === Boolean(bookingId)) || !coatingName || coatingName.length > 200 ||
    !Number.isInteger(durationYears) || durationYears < 1 || durationYears > 25 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(installedAt.getTime()) ||
    installedAt.toISOString().slice(0,10) !== day || installerNotes.length > 8000 || publicInstallerNotes.length > 8000) {
    return NextResponse.json({error: "Select one saved vehicle or booking and provide valid coating, duration and installation date."}, {status: 400});
  }
  try {
    await ensureWarrantySchema();
    const expiresAt = new Date(installedAt);
    expiresAt.setUTCFullYear(expiresAt.getUTCFullYear() + durationYears);
    const details = { coatingName, durationYears, installedAt, expiresAt, installerNotes: installerNotes || null };
    if (bookingId) {
      const booking = await prisma.booking.findUnique({where:{id:bookingId},select:{
        id:true,userId:true,customerName:true,customerEmail:true,vehicleYear:true,
        vehicleMake:true,vehicleModel:true,vehicleTrim:true,status:true
      }});
      if (!booking) return NextResponse.json({error:"Booking not found."},{status:404});
      if (["cancelled","canceled"].includes(booking.status.toLowerCase())) return NextResponse.json({error:"Choose a booking that was not cancelled."},{status:400});
      if (!booking.customerName.trim() || !booking.vehicleMake.trim() || !booking.vehicleModel.trim()) {
        return NextResponse.json({error:"This booking is missing a customer name or vehicle make/model. Update the original booking first."},{status:400});
      }
      // Booking identity is authoritative; a guest never gets assigned an
      // account just because the email resembles a registered account's.
      const warranty = await createWarrantyWithReference({
        ...details, bookingId:booking.id, userId:booking.userId, vehicleId:null,
        customerName:booking.customerName,customerEmail:booking.customerEmail || null,
        vehicleYear:booking.vehicleYear,vehicleMake:booking.vehicleMake,
        vehicleModel:booking.vehicleModel,vehicleTrim:booking.vehicleTrim
      }, publicInstallerNotes);
      return NextResponse.json(warranty,{status:201});
    }
    const vehicle = await prisma.vehicle.findUnique({where:{id:vehicleId}});
    if (!vehicle) return NextResponse.json({error:"Saved vehicle not found."},{status:404});
    const warranty = await createWarrantyWithReference({...details,userId:vehicle.userId,vehicleId:vehicle.id}, publicInstallerNotes);
    return NextResponse.json(warranty,{status:201});
  } catch (error) {
    console.error("Create warranty failed:",error);
    return NextResponse.json({error:"Could not save warranty record."},{status:500});
  }
}

