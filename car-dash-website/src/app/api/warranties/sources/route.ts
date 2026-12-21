import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentAccountFromRequest, hasStaffPermission } from "@/lib/permissions";

export async function GET(request: NextRequest) {
  const auth = await getCurrentAccountFromRequest(request);
  if (!hasStaffPermission(auth,"warranties")) return NextResponse.json({error:"Warranty dashboard access required"},{status:403});
  try {
    const [vehicles, bookings] = await Promise.all([
      prisma.vehicle.findMany({include:{user:{select:{name:true,email:true}}}, orderBy:{createdAt:"desc"}}),
      prisma.booking.findMany({where:{status:{notIn:["cancelled","canceled"]}}, select:{
        id:true,customerName:true,customerEmail:true,vehicleYear:true,vehicleMake:true,
        vehicleModel:true,vehicleTrim:true,preferredDate:true,serviceName:true,status:true
      }, orderBy:{createdAt:"desc"}})
    ]);
    return NextResponse.json([
      ...bookings.filter(b=>b.customerName.trim() && b.vehicleMake.trim() && b.vehicleModel.trim()).map(b=>({
        kind:"booking",id:b.id,year:b.vehicleYear,make:b.vehicleMake,model:b.vehicleModel,trim:b.vehicleTrim,
        customerName:b.customerName,customerEmail:b.customerEmail,date:b.preferredDate,service:b.serviceName,status:b.status,
      })),
      ...vehicles.map(v=>({kind:"vehicle",id:v.id,year:v.year,make:v.make,model:v.model,trim:v.trim,
        customerName:v.user.name,customerEmail:v.user.email,date:null,service:null,status:null})),
    ]);
  } catch(error) {
    console.error("Warranty source load failed",error);
    return NextResponse.json({error:"Could not load warranty sources."},{status:500});
  }
}
