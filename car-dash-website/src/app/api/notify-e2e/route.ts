import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { BUSINESS_GMAIL } from "@/lib/gmail-security";
import { withMailbox } from "@/lib/owner-email";
import { ensureGuestQuoteSupport } from "@/lib/quote-guest";
import { normalizePhoneNumber } from "@/lib/twilio-sms";
import { recordConsentEvent, smsConsentStatus, SMS_DISCLOSURE_VERSION } from "@/lib/notify/consent";
import { createQuoteChatKey, messageDeliveries, notifyTeamMessage } from "@/lib/notify/message-notices";
import { processEmailBounces } from "@/lib/notify/bounces";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * TEMPORARY end-to-end check for team-message notifications (removed after verification).
 * Runs the real production path — quote conversation → notifyTeamMessage → Gmail / Twilio —
 * then confirms the email actually arrived in the recipient mailbox (business Gmail alias,
 * read over IMAP), sends a customer reply through the public secure link, and cleans up.
 * Locked behind NOTIFY_E2E_TOKEN and a hard expiry date.
 */
const EXPIRES = Date.parse("2026-12-06T06:00:00Z");

function authorized(request: NextRequest) {
  const expected = (process.env.NOTIFY_E2E_TOKEN || "").trim();
  const given = (request.nextUrl.searchParams.get("token") || "").trim();
  if (Date.now() > EXPIRES || expected.length < 24 || given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function findInMailbox(messageId: string) {
  return withMailbox("inbox", async (client) => {
    const uids = await client.search({ header: { "message-id": messageId } }, { uid: true });
    if (!uids || !uids.length) return null;
    const msg = await client.fetchOne(uids[uids.length - 1], { envelope: true, internalDate: true }, { uid: true });
    return msg ? { uid: uids[uids.length - 1], to: msg.envelope?.to?.map((a) => a.address).join(", "), subject: msg.envelope?.subject, receivedAt: msg.internalDate } : null;
  });
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const p = request.nextUrl.searchParams;
  if (p.get("scenario") === "scan") {
    // Read-only: process any delivery reports now and show recent team-message email states.
    const reports = await processEmailBounces({ force: true }).catch((e) => ({ error: String(e) }));
    const mailerDaemon = await withMailbox("inbox", async (client) => {
      const ids = await client.search({ from: "mailer-daemon", since: new Date(Date.now() - 86400_000) }, { uid: true });
      return (ids || []).length;
    }).catch((e) => String(e));
    const rows = await prisma.$queryRaw<unknown[]>`SELECT "recipient","status","delivery","deliveryDetail","attempts","createdAt" FROM "NotificationLog" WHERE "type"='team_message' AND "channel"='email' ORDER BY "createdAt" DESC LIMIT 5`;
    return NextResponse.json({ reports, mailerDaemonLast24h: mailerDaemon, rows }, { headers: { "Cache-Control": "no-store" } });
  }
  const scenario = p.get("scenario") === "sms" ? "sms" : "no_sms";
  const stamp = Date.now().toString(36);
  const email = `${BUSINESS_GMAIL.replace("@", `+e2e-${scenario}-${stamp}@`)}`;
  const phone = scenario === "sms" ? normalizePhoneNumber(p.get("phone") || "") : null;
  if (scenario === "sms" && !phone) return NextResponse.json({ error: "phone required for sms scenario" }, { status: 400 });

  const report: Record<string, unknown> = { scenario, email, phone };
  report.dbTimezone = (await prisma.$queryRawUnsafe<{ TimeZone: string }[]>(`SHOW timezone`).catch(() => [{ TimeZone: "?" }]))[0];
  await ensureGuestQuoteSupport();
  let addedConsent = false;
  const thread = await prisma.quoteThread.create({
    data: { subject: `E2E notification test (${scenario}) — safe to ignore`, guestName: "E2E Test", guestEmail: email, guestPhone: phone, guestVehicle: "2020 Test Vehicle", status: "open" },
  });
  try {
    if (phone) {
      const before = await smsConsentStatus(phone, null);
      report.consentBefore = before.state;
      if (!before.eligible) {
        await recordConsentEvent({ phone, action: "opt_in", source: "owner_e2e_test", disclosureVersion: SMS_DISCLOSURE_VERSION, quoteId: thread.id, note: "Owner-provided test number for notification check" });
        addedConsent = true;
      }
    }
    const consent = await smsConsentStatus(phone, null);
    report.smsConsentEligible = consent.eligible;

    // 1) Team message, exactly as the dashboard sends it.
    const body = `This is a test reply from the Car Dash dashboard (${scenario === "sms" ? "SMS consent ON" : "no SMS consent"}). Ref ${stamp}.`;
    const message = await prisma.quoteMessage.create({ data: { threadId: thread.id, sender: "team", body } });
    // dry=1: owner chose not to receive a real test text — confirm the text WOULD be sent
    // (consent eligible) but only hand the email to the provider.
    const dry = p.get("dry") === "1";
    report.dryRunText = dry;
    const notice = await notifyTeamMessage({ kind: "quote", conversationId: thread.id, messageId: message.id, body, senderName: "Car Dash Owner", ...(dry ? { channels: ["email" as const] } : {}) });
    report.notify = { email: notice?.email, sms: notice?.sms, summary: notice?.summary };

    // 2) Same message again (double click / retry) must not send twice.
    const again = await notifyTeamMessage({ kind: "quote", conversationId: thread.id, messageId: message.id, body, senderName: "Car Dash Owner", ...(dry ? { channels: ["email" as const] } : {}) });
    report.duplicateCheck = { email: again?.email.status, sms: again?.sms.status };

    // 3) Actual delivery: the email must land in the recipient's inbox.
    const logId = notice?.email.logId;
    let arrived: Awaited<ReturnType<typeof findInMailbox>> = null;
    if (logId) {
      for (let i = 0; i < 12 && !arrived; i++) { await wait(5000); arrived = await findInMailbox(`<notify-${logId}@cardashdetailing.com>`).catch(() => null); }
    }
    report.inboxDelivery = arrived ? { found: true, ...arrived } : { found: false };
    report.reports = await processEmailBounces({ force: true }).catch((e) => ({ error: String(e) }));
    report.dashboardStatus = (await messageDeliveries([`quote:${message.id}`]))[`quote:${message.id}`] || null;

    // 4) Customer replies through the secure website link (no login, no SMS).
    const key = createQuoteChatKey(thread.id, email);
    const origin = request.nextUrl.origin;
    const view = await fetch(`${origin}/api/quotes/${thread.id}?key=${encodeURIComponent(key || "")}`, { cache: "no-store" });
    const viewed = await view.json().catch(() => ({}));
    const reply = await fetch(`${origin}/api/quotes/${thread.id}?key=${encodeURIComponent(key || "")}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: `E2E test customer reply (${stamp}) — please ignore.` }),
    });
    const wrongKey = await fetch(`${origin}/api/quotes/${thread.id}?key=wrong`, { cache: "no-store" });
    const stored = await prisma.quoteMessage.findMany({ where: { threadId: thread.id }, orderBy: { createdAt: "asc" }, select: { sender: true, body: true, externalSid: true } });
    report.customerWebsite = {
      viewStatus: view.status, sawTeamMessage: Array.isArray(viewed.messages) && viewed.messages.some((m: { body: string }) => m.body === body),
      leakedContact: "guestEmail" in viewed || "guestPhone" in viewed,
      replyStatus: reply.status, wrongKeyStatus: wrongKey.status,
      conversation: stored.map((m) => ({ sender: m.sender, sms: Boolean(m.externalSid), body: m.body.slice(0, 80) })),
    };
  } finally {
    if (addedConsent && phone) {
      await recordConsentEvent({ phone, action: "not_selected", source: "owner_e2e_test", quoteId: thread.id, note: "End of notification test" }).catch(() => null);
    }
    if (p.get("keep") !== "1") await prisma.quoteThread.delete({ where: { id: thread.id } }).catch(() => null);
  }
  return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } });
}
