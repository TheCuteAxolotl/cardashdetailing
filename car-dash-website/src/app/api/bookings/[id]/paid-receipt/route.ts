import { refreshBookingLoyalty } from "@/lib/loyalty-sync";
import { invoiceItemsForBooking } from "@/lib/booking-catalog";
import { ensureBookingReference } from "@/lib/booking-reference";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { notifyInvoice } from "@/lib/notify/invoice-notices";
import { reasonText } from "@/lib/notify/notify";
import { calculateInvoiceTotals, getInvoice, requireOwner, sanitizeInvoiceInput } from "@/lib/invoices";
import type { InvoicePayment, InvoiceRecord } from "@/lib/invoices";
import { getPublicSiteUrl } from "@/lib/twilio-sms";
import { paidReceiptInvoiceId } from "@/lib/paid-receipt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

function payloadForInvoice(invoice: NonNullable<Awaited<ReturnType<typeof getInvoice>>>) {
  return {
    invoice: {
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      status: invoice.status,
      sentAt: invoice.sentAt,
      dueDate: invoice.dueDate,
      payments: invoice.payments,
      totals: calculateInvoiceTotals(invoice),
    },
    link: `${getPublicSiteUrl()}/invoice/${invoice.shareToken}`,
  };
}


function uniqueConflict(error: unknown) {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "P2002");
}

export async function GET(_request: Request, context: Context) {
  if (!(await requireOwner())) return NextResponse.json({ error: "Owner access required" }, { status: 403 });
  const { id } = await context.params;
  const invoice = await getInvoice(paidReceiptInvoiceId(id));
  return NextResponse.json(invoice ? payloadForInvoice(invoice) : { invoice: null }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}

/** Record a payment against one booking invoice, then send a receipt by email and/or text. */
export async function POST(request: Request, context: Context) {
  if (!(await requireOwner())) return NextResponse.json({ error: "Owner access required" }, { status: 403 });
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  if ((origin && origin !== url.origin) || request.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const booking = await prisma.booking.findUnique({ where: { id } });
    if (!booking) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    if (!["confirmed", "completed"].includes(booking.status)) {
      return NextResponse.json({ error: "Only confirmed or completed appointments can have receipts." }, { status: 409 });
    }
    const body = await request.json().catch(() => ({}));
    if (body?.paymentReceived !== true) {
      return NextResponse.json({ error: "Confirm that this payment was actually received." }, { status: 400 });
    }
    // How to send the receipt. Texting still requires the customer's own
    // recorded consent; that is checked by the notifier, not trusted from here.
    const channels = Array.isArray(body?.channels) ? body.channels.filter((c: unknown) => c === "sms" || c === "email") : ["sms", "email"];

    // The client keeps this ID unchanged if saving succeeds but sending fails.
    const requestId = String(body?.paymentId || "").trim();
    if (!/^[a-zA-Z0-9-]{8,48}$/.test(requestId)) {
      return NextResponse.json({ error: "Invalid payment request. Refresh and try again." }, { status: 400 });
    }
    const paymentId = `receipt-payment-${requestId}`;
    const identifier = paidReceiptInvoiceId(id);
    const amount = Number(body?.paidAmount);
    const totalAmount = Number(body?.totalAmount);
    const method = String(body?.method || "").trim();
    const allowedMethods = ["Cash", "Check", "Card (outside website)", "Zelle", "Venmo", "ACH / Bank", "Other"];
    const reference = String(body?.reference || "").trim().slice(0, 120);
    const dueDate = String(body?.dueDate || "").trim();
    const cents = (value: number) =>
      Number.isFinite(value) && value > 0 && value <= 100000
      && Math.abs(Math.round(value * 100) - value * 100) < 0.000001;
    if (!cents(amount)) {
      return NextResponse.json({ error: "Enter the payment actually received in dollars and cents." }, { status: 400 });
    }
    if (!allowedMethods.includes(method)) {
      return NextResponse.json({ error: "Choose a payment method." }, { status: 400 });
    }
    if (dueDate && (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(new Date(`${dueDate}T12:00:00`).getTime()))) {
      return NextResponse.json({ error: "Enter a valid balance due date." }, { status: 400 });
    }

    let invoice: InvoiceRecord | null = null;
    const key = `invoice:${identifier}`;

    // Compare-and-swap avoids lost updates or double charges in owner records
    // when two browser tabs record a payment at nearly the same time.
    for (let attempt = 0; attempt < 5; attempt++) {
      const row = await prisma.siteContent.findUnique({ where: { key } });
      if (!row) {
        if (!cents(totalAmount) || Math.round(amount * 100) > Math.round(totalAmount * 100)) {
          return NextResponse.json({ error: "Enter the full service total. Payment cannot exceed the total." }, { status: 400 });
        }
        const vehicle = [booking.vehicleYear, booking.vehicleMake, booking.vehicleModel, booking.vehicleTrim]
          .filter((part) => part && !/^not specified$/i.test(part)).join(" ");
        const newInvoice = sanitizeInvoiceInput({
          id: identifier,
          invoiceNumber: await ensureBookingReference(id),
          customerName: booking.customerName,
          customerPhone: booking.customerPhone,
          customerEmail: booking.customerEmail,
          assetType: "Vehicle",
          assetDescription: vehicle,
          serviceDate: booking.preferredDate || new Intl.DateTimeFormat("en-CA", {
            timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit",
          }).format(new Date()),
          dueDate: Math.round(amount * 100) < Math.round(totalAmount * 100) ? dueDate : "",
          // Service and each add-on on their own line, adding up to the total charged.
          ...invoiceItemsForBooking(booking.serviceName, booking.notes, totalAmount),
          taxRate: 0,
          notes: "Thank you for choosing Car Dash Detailing.",
          internalInspectionNotes: `Owner reported offline payment received and SMS permission on ${new Date().toISOString()}. Not an independently verified bank transaction.`,
          terms: "Payments are recorded as received. Any remaining balance is still owed.",
          paymentOptions: { check: false, cash: false, online: false, other: false },
          payments: [{ id: paymentId, amount, method, reference: reference || undefined, paidAt: new Date().toISOString() }],
          status: "partial",
          source: `booking-paid:${id}`,
        });
        try {
          await prisma.siteContent.create({ data: { key, value: JSON.stringify(newInvoice) } });
          invoice = newInvoice;
          break;
        } catch (error) {
          if (uniqueConflict(error)) continue;
          throw error;
        }
      }

      let existing: InvoiceRecord;
      try {
        existing = JSON.parse(row.value) as InvoiceRecord;
      } catch {
        return NextResponse.json({ error: "Saved invoice is invalid. Open Invoices to review it." }, { status: 409 });
      }
      if (existing.status === "void") {
        return NextResponse.json({ error: "Cannot receive payment on a void invoice." }, { status: 409 });
      }

      // A repeated submission must never add another payment.
      if (existing.payments.some((payment) => payment.id === paymentId)) {
        invoice = existing;
        break;
      }
      const outstanding = calculateInvoiceTotals(existing).balance;
      if (outstanding <= 0) {
        return NextResponse.json({ error: "This invoice is already fully paid. No additional payment was recorded." }, { status: 409 });
      }
      if (Math.round(amount * 100) > Math.round(outstanding * 100)) {
        return NextResponse.json({ error: `Payment exceeds the remaining balance of $${outstanding.toFixed(2)}.` }, { status: 400 });
      }

      const payments: InvoicePayment[] = [
        ...existing.payments,
        { id: paymentId, amount, method, reference: reference || undefined, paidAt: new Date().toISOString() },
      ];
      const updated = sanitizeInvoiceInput({
        ...existing,
        payments,
        dueDate: Math.round(amount * 100) === Math.round(outstanding * 100) ? "" : dueDate || existing.dueDate,
        status: "partial",
      }, existing);
      const changed = await prisma.siteContent.updateMany({
        where: { key, value: row.value },
        data: { value: JSON.stringify(updated) },
      });
      if (changed.count === 1) {
        invoice = updated;
        break;
      }
    }

    if (!invoice) return NextResponse.json({ error: "Another payment is being saved. Please retry." }, { status: 409 });
    await refreshBookingLoyalty(id);
    const receiptPayment = invoice.payments.find((payment) => payment.id === paymentId);
    if (!receiptPayment) {
      return NextResponse.json({ error: "Payment not found on this invoice." }, { status: 409 });
    }
    const result = payloadForInvoice(invoice);

    // One receipt per payment per channel; the notification log's unique key
    // stops double-clicks, retries or a second tab from sending it twice.
    const latest = await getInvoice(identifier);
    const payment = latest?.payments.find((item) => item.id === paymentId);
    if (!latest || latest.status === "void" || !payment) {
      return NextResponse.json({ error: "Invoice changed. Refresh before sending." }, { status: 409 });
    }
    const delivery = await notifyInvoice(latest, { payment, channels, manual: true });
    const smsSent = delivery.sms.status === "sent" || delivery.sms.status === "duplicate";
    const emailSent = delivery.email.status === "sent" || delivery.email.status === "duplicate";
    if (smsSent || emailSent) {
      // sentAt is the FIRST time anything went out, not proof of full payment.
      for (let attempt = 0; attempt < 5; attempt++) {
        const currentRow = await prisma.siteContent.findUnique({ where: { key } });
        if (!currentRow) break;
        const currentInvoice = JSON.parse(currentRow.value) as InvoiceRecord;
        if (currentInvoice.sentAt) break;
        const updated = { ...currentInvoice, sentAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
        const changed = await prisma.siteContent.updateMany({ where: { key, value: currentRow.value }, data: { value: JSON.stringify(updated) } });
        if (changed.count === 1) break;
      }
    }
    const current = await getInvoice(identifier);
    if (!smsSent && !emailSent) {
      return NextResponse.json({
        error: `Payment saved, but the receipt couldn't be delivered (text: ${reasonText(delivery.sms.reason) || delivery.sms.status}; email: ${reasonText(delivery.email.reason) || delivery.email.status}). You can retry from Notifications.`,
        ...payloadForInvoice(current || latest),
      }, { status: 502 });
    }
    return NextResponse.json({ ...payloadForInvoice(current || latest), smsSent, emailSent, ...(delivery.sms.status === "duplicate" || delivery.email.status === "duplicate" ? { alreadySent: true } : {}) });
  } catch (error) {
    console.error("Booking payment receipt error:", error);
    return NextResponse.json({ error: "Could not create or text the receipt. Check Invoices before retrying." }, { status: 500 });
  }
}

