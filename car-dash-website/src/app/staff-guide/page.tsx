import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { getPermissionSnapshotForUser } from "@/lib/permissions";
import StaffGuideClient from "@/components/StaffGuideClient";
import { guideDocuments } from "@/lib/staff-guide-content";

export const dynamic = "force-dynamic";



export default async function StaffGuidePage() {
  const tokenUser = await getCurrentUser();
  if (!tokenUser) redirect("/login");

  const dbUser = await prisma.user.findUnique({
    where: { id: tokenUser.id },
    select: { id: true, email: true, role: true, name: true },
  });
  if (!dbUser) redirect("/login");

  const access = await getPermissionSnapshotForUser(dbUser);
  if (access.role !== "owner" && !access.permissions.includes("staffGuide")) {
    redirect(access.staffAccess ? "/admin/dashboard" : "/dashboard");
  }

  return <StaffGuideClient documents={guideDocuments} isOwner={access.role === "owner"} />;
}
