import { keyReturnRequired, KEY_RETURN_ERROR } from "@/lib/key-return-policy";
import { bookingServiceAddress } from "@/lib/booking-owner-details";
import { refreshBookingLoyalty } from "@/lib/loyalty-sync";
import { NextRequest, NextResponse } from "next/server";
import { archiveDeletion } from "@/lib/deletion-history";
import { readTeams } from "@/lib/detailer-teams";
import { prisma } from "@/lib/prisma";
import { notifyJobDiscord, type JobDiscordEvent } from "@/lib/discord-jobs";
import {
  getPermissionSnapshotForUser,
  resolvePermissionSnapshot,
  isOwnerAccount,
} from "@/lib/permissions";
import {
  ensureJobs,
  jobAccount,
  JobError,
  jobResponseError,
  lockedJob,
  photoMetadata,
  saveJob,
  noStore,
} from "@/lib/jobs";
import {
  emptyJobData,
  JOB_CHECKS,
  isEditable,
  transitionError,
  type JobRow,
} from "@/lib/job-workflow";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  try {
    const account = await jobAccount(req);
    const owner = isOwnerAccount(account);
    await ensureJobs();
    const roster = (await readTeams()).teams;
    const teams = roster.filter(t => owner || t.memberIds.includes(account.id));
    const teamIds = teams.map(t => t.id);
    const jobs = owner
      ? await prisma.$queryRaw<
          JobRow[]
        >`SELECT * FROM "DetailJob" ORDER BY "updatedAt" DESC`
      : await prisma.$queryRaw<
          JobRow[]
        >`SELECT * FROM "DetailJob" WHERE "assigneeId"=${account.id} OR data->>'teamId' = ANY(${teamIds}::text[]) ORDER BY "updatedAt" DESC`;
    const bookings = await prisma.booking.findMany({
      where: owner ? {} : { id: { in: jobs.map((j) => j.id) } },
      select: {
        id: true,
        customerName: true,
        serviceName: true,
        vehicleYear: true,
        vehicleMake: true,
        vehicleModel: true,
        vehicleTrim: true,
        preferredDate: true,
        preferredTime: true,
        status: true,
        notes: true,
      },
      orderBy: { preferredDate: "asc" },
    });
    const users = owner
      ? await prisma.user.findMany({
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            customRoleAssignments: { include: { role: true } },
            permissionOverrides: true,
          },
        })
      : [];
    const employees = (
      await Promise.all(
        users.map(async (u) => ({
          ...u,
          permissions: resolvePermissionSnapshot({
            email: u.email,
            role: u.role,
            assignments: u.customRoleAssignments,
            overrides: u.permissionOverrides,
          }).permissions,
        })),
      )
    )
      .filter((u) => u.permissions.includes("assignedJobs"))
      .map(({ id, name, email, role }) => ({ id, name, email, role }));
    return NextResponse.json(
      {
        owner,
        teams: teams.map(({id,name}) => ({id,name})),
        employeeId: account.id,
        employees,
        jobs: jobs.map((j) => ({
          ...j,
          missingPhotos: [],
          assigneeName:
            users.find((u) => u.id === j.assigneeId)?.name ||
            (j.assigneeId === account.id
              ? account.name
              : "Assigned teammate"),
          assigneeActive: owner
            ? employees.some((u) => u.id === j.assigneeId)
            : true,
        })),
        bookings: bookings.map(({ notes, ...b }) => ({
          ...b,
          address: bookingServiceAddress(notes),
        })),
        asOf: new Date().toISOString(),
      },
      { headers: noStore },
    );
  } catch (e) {
    return jobResponseError(e);
  }
}
export async function POST(req: NextRequest) {
  try {
    const account = await jobAccount(req, true);
    if (!isOwnerAccount(account))
      throw new JobError("Owner access required.", 403);
    const b = await req.json();
    const id = String(b.bookingId || "");
    const assigneeId = String(b.assigneeId || "");
    const booking = await prisma.booking.findUnique({ where: { id } });
    if (!booking || booking.status !== "confirmed")
      throw new JobError(
        "Only confirmed bookings can be assigned. Confirm the booking separately first.",
      );
    const user = await prisma.user.findUnique({ where: { id: assigneeId } });
    if (
      !user ||
      !(await getPermissionSnapshotForUser(user)).permissions.includes(
        "assignedJobs",
      )
    )
      throw new JobError("Choose an employee with Assigned jobs access.");
    const data = emptyJobData();
    if (b.teamId && !(await readTeams()).teams.some(t => t.id === b.teamId)) throw new JobError("Choose an existing team.");
    data.teamId = String(b.teamId || "");
    data.instructions = String(b.instructions || "")
      .trim()
      .slice(0, 5000);
    data.history.push({
      at: new Date().toISOString(),
      actor: account.name,
      action: "Assigned job",
      note: user.name,
    });
    await ensureJobs();
    const count =
      await prisma.$executeRaw`INSERT INTO "DetailJob" ("id","assigneeId","data") VALUES (${id},${assigneeId},${JSON.stringify(data)}::jsonb) ON CONFLICT ("id") DO NOTHING`;
    if (!count)
      throw new JobError(
        "This booking already has a job. Refresh to open it.",
        409,
      );
    return NextResponse.json(
      { success: true },
      { status: 201, headers: noStore },
    );
  } catch (e) {
    return jobResponseError(e);
  }
}
export async function PATCH(req: NextRequest) {
  try {
    const account = await jobAccount(req, true);
    const owner = isOwnerAccount(account);
    const b = await req.json();
    await ensureJobs();
    const notification = await prisma.$transaction(async (tx): Promise<JobDiscordEvent | null> => {
      const job = await lockedJob(tx, String(b.id || ""), account, b.version);
      const snapshot={version:job.version+1,state:job.state,assigneeId:job.assigneeId,data:structuredClone(job.data)};
      const booking = await tx.booking.findUnique({
        where: { id: job.id },
        select: {
          status: true,
          customerName: true,
          serviceName: true,
          vehicleYear: true,
          vehicleMake: true,
          vehicleModel: true,
          vehicleTrim: true,
        },
      });
      if (!booking || !["confirmed", "completed"].includes(booking.status))
        throw new JobError(
          "Work is blocked while the booking is cancelled or awaiting confirmation.",
        );
      const action = String(b.action || "");
      if (keyReturnRequired(["submit", "approve"].includes(action), b.keyReturnConfirmed)) {
        throw new JobError(KEY_RETURN_ERROR, 409);
      }
      if (owner && ["manage","save"].includes(action) && typeof b.teamId === "string") {
        if (b.teamId && !(await readTeams(tx)).teams.some(t => t.id === b.teamId)) throw new JobError("Choose an existing team.");
        job.data.teamId = b.teamId;
      }
      if (action === "save") {
        if (!isEditable(job.state))
          throw new JobError(
            "Submitted and approved jobs are locked. Return or reopen the job first.",
          );
        job.data.damageNotes = String(b.damageNotes || "")
          .trim()
          .slice(0, 5000);
        job.data.workNotes = String(b.workNotes || "")
          .trim()
          .slice(0, 5000);
        job.data.checks = Array.isArray(b.checks)
          ? JOB_CHECKS.filter((c) => b.checks.includes(c))
          : [];
        if (owner) {
          const targetId = String(b.assigneeId || job.assigneeId);
          if (targetId !== job.assigneeId) {
            const user = await tx.user.findUnique({ where: { id: targetId } });
            if (
              !user ||
              !(await getPermissionSnapshotForUser(user,tx)).permissions.includes(
                "assignedJobs",
              )
            )
              throw new JobError("Choose an active detailer.");
            job.data.history.push({
              at: new Date().toISOString(),
              actor: account.name,
              action: "Reassigned job",
              note: user.name,
            });
            job.assigneeId = targetId;
          }
          job.data.instructions = String(
            b.instructions ?? job.data.instructions,
          )
            .trim()
            .slice(0, 5000);
        }
        await saveJob(
          tx,
          job,
          account.name,
          "Updated work notes and checklist",
          JSON.stringify({
            damageNotes: job.data.damageNotes,
            workNotes: job.data.workNotes,
            checks: job.data.checks,
          }),
        );
      } else if (action === "manage") {
        if (!owner) throw new JobError("Only the owner can assign work.", 403);
        if (!isEditable(job.state))
          throw new JobError("Return or reopen the job before reassigning it.");
        const user = await tx.user.findUnique({
          where: { id: String(b.assigneeId || "") },
        });
        if (
          !user ||
          !(await getPermissionSnapshotForUser(user,tx)).permissions.includes(
            "assignedJobs",
          )
        )
          throw new JobError("Choose an active detailer.");
        job.assigneeId = user.id;
        job.data.instructions = String(b.instructions || "")
          .trim()
          .slice(0, 5000);
        await saveJob(
          tx,
          job,
          account.name,
          "Updated assignment / instructions",
          user.name,
        );
      } else {
        if (action === "start" || action === "submit") {
          // Save any notes/checks entered just before the Start/Finish tap.
          job.data.damageNotes = String(b.damageNotes ?? job.data.damageNotes).trim().slice(0, 5000);
          job.data.workNotes = String(b.workNotes ?? job.data.workNotes).trim().slice(0, 5000);
          job.data.checks = Array.isArray(b.checks)
            ? JOB_CHECKS.filter((c) => b.checks.includes(c))
            : job.data.checks;
        }
        const error = transitionError(
          job.state,
          action,
          owner,
          job.data,
          await photoMetadata(tx, job.id),
        );
        if (error) throw new JobError(error);
        const feedback = String(b.feedback || "")
          .trim()
          .slice(0, 5000);
        if ((action === "return" || action === "reopen") && !feedback)
          throw new JobError("Describe what needs attention.");
        if (action === "start") {
          job.state = "in_progress";
          const start = new Date().toISOString();
          job.data.intervals ??= [];
          if(!job.data.intervals.length && job.data.startedAt) {
            const end=job.data.history.find(h=>h.action==="submit")?.at;
            if(end)job.data.intervals.push({start:job.data.startedAt,end,startedBy:""});
          }
          job.data.intervals.push({start,end:null,startedBy:account.id});
          job.data.startedAt ||= start;
          job.data.finishedAt = null;
        }
        if (action === "submit") {
          job.state = "awaiting_review";
          job.data.finishedAt = new Date().toISOString();
          const interval=job.data.intervals?.at(-1);
          if(interval && !interval.end){interval.end=job.data.finishedAt;interval.finishedBy=account.id;}
        }
        if (action === "approve") job.state = "approved";
        if (action === "return" || action === "reopen") {
          job.state = "needs_touch_up";
          job.data.finishedAt = null;
          job.data.checks = [];
          job.data.feedback = feedback;
        }
        await saveJob(tx, job, account.name, action, feedback);
      }
      // Only successful Start/Finish transitions emit events. Other edits never notify.
      await archiveDeletion(tx,{kind:"job-edit",entityId:job.id,actor:account,scope:"job",summary:booking.serviceName+" · "+action,snapshot});
      if (action !== "start" && action !== "submit") return null;
      const detailer = await tx.user.findUnique({
        where: { id: job.assigneeId },
        select: { name: true },
      });
      const occurredAt = action === "start" ? job.data.startedAt : job.data.finishedAt;
      if (!occurredAt) return null;
      return {
        action,
        jobId: job.id,
        actorName: account.name,
        detailerName: detailer?.name || account.name,
        customerName: booking.customerName,
        vehicle: [
          booking.vehicleYear,
          booking.vehicleMake,
          booking.vehicleModel,
          booking.vehicleTrim,
        ].filter(Boolean).join(" "),
        serviceName: booking.serviceName,
        occurredAt,
        startedAt: job.data.startedAt || null,
      };
    });
    // Send after commit so a failed or rolled-back job update cannot trigger Discord.
    // Webhook errors are logged but must not undo the completed job action.
    if (notification) await notifyJobDiscord(notification);
    if (["submit", "approve"].includes(String(b.action))) await refreshBookingLoyalty(String(b.id || b.bookingId || ""));
    return NextResponse.json({ success: true }, { headers: noStore });
  } catch (e) {
    return jobResponseError(e);
  }
}

