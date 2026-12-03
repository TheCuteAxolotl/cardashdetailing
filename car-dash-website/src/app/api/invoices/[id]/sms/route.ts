import { getCurrentAccountFromRequest, hasStaffPermission } from "@/lib/permissions";
import { isInvoiceFullyPaid } from "@/lib/paid-receipt";
import { NextRequest, NextResponse } from "next/server";
import { getInvoice, saveInvoice } from "@/lib/invoices";
import { getPublicSiteUrl } from "@/lib/twilio-sms";
import { invoiceChannels, notifyInvoice } from "@/lib/notify/invoice-notices";
import { reasonText } from "@/lib/notify/notify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Channels available for this invoice's customer (shown before sending). */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!hasStaffPermission(await getCurrentAccountFromRequest(request), "invoices")) {
    return NextResponse.json({ error: "Permission required" }, { status: 403 });
  }
  const { id } = await context.params;
  const invoice = await getInvoice(id);
  if (!invoice) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
  return NextResponse.json({ channels: await invoiceChannels(invoice) }, { headers: { "Cache-Control": "private, no-store" } });
}

/**
 * Send an invoice by email and/or text. (The path keeps its old name so
 * existing buttons keep working.) Texts go only with the customer's recorded
 * consent; email is always offered for invoices.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getCurrentAccountFromRequest(request);
    if (!hasStaffPermission(auth, "invoices")) return NextResponse.json({ error: "Permission required" }, { status: 403 });

    const { id } = await context.params;
    const invoice = await getInvoice(id);
    if (!invoice) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    if (invoice.status === "void") return NextResponse.json({ error: "Cannot send a void invoice." }, { status: 409 });
    if (!invoice.customerPhone && !invoice.customerEmail) {
      return NextResponse.json({ error: "Add a customer email or phone number first" }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    const link = `${getPublicSiteUrl()}/invoice/${invoice.shareToken}`;
    const channels = Array.isArray(body?.channels) ? body.channels.filter((c: unknown) => c === "sms" || c === "email") : undefined;
    const requestId = String(body?.requestId || `${Date.now()}`).replace(/[^a-zA-Z0-9-]/g, "").slice(0, 60);
    const custom = String(body?.message || "").trim().slice(0, 1200);

    const result = await notifyInvoice(invoice, { channels, manual: true, actorId: auth?.id || null, requestId, smsBody: custom || undefined });
    const smsSent = result.sms.status === "sent";
    const emailSent = result.email.status === "sent";
    if (!smsSent && !emailSent) {
      return NextResponse.json({ error: `Invoice not delivered. Text: ${reasonText(result.sms.reason) || result.sms.status}. Email: ${reasonText(result.email.reason) || result.email.status}.` }, { status: 502 });
    }

    const saved = await saveInvoice({
      ...invoice,
      sentAt: invoice.sentAt || new Date().toISOString(),
      status: invoice.status === "draft" ? "sent" : invoice.status,
    });
    return NextResponse.json({ ok: true, smsSent, emailSent, sid: result.sms.id, invoice: saved, link, receipt: isInvoiceFullyPaid(saved),
      message: `Sent by ${[emailSent && "email", smsSent && "text"].filter(Boolean).join(" and ")}.` });
  } catch (error) {
    console.error("Invoice send error:", error);
    return NextResponse.json({ error: "Could not send the invoice" }, { status: 500 });
  }
}
