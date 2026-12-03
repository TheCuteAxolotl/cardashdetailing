import "server-only";
import { prisma } from "@/lib/prisma";
import { calculateInvoiceTotals, type InvoicePayment, type InvoiceRecord } from "@/lib/invoices";
import { invoiceSmsText, isInvoiceFullyPaid, paymentReceiptSmsText } from "@/lib/paid-receipt";
import { getPublicSiteUrl } from "@/lib/twilio-sms";
import { legacyBookingConsent } from "@/lib/notify/consent";
import { contactChannels } from "@/lib/notify/eligibility";
import { notifyCustomer, type Channel, type NotifyResult } from "@/lib/notify/notify";

const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);

function bookingIdOf(invoice: InvoiceRecord) {
  return invoice.source?.startsWith("booking-paid:") ? invoice.source.slice("booking-paid:".length) : invoice.id.startsWith("booking-paid-") ? invoice.id.slice("booking-paid-".length) : null;
}

async function legacyFor(invoice: InvoiceRecord) {
  const bookingId = bookingIdOf(invoice);
  if (!bookingId) return { bookingId: null, legacy: null };
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, select: { notes: true, createdAt: true } });
  return { bookingId: booking ? bookingId : null, legacy: booking ? legacyBookingConsent(booking) : null };
}

export async function invoiceChannels(invoice: InvoiceRecord) {
  const { legacy } = await legacyFor(invoice);
  return contactChannels({ customerName: invoice.customerName, phone: invoice.customerPhone, email: invoice.customerEmail, legacy });
}

/** Invoice or payment receipt, by text (with consent) and/or email. */
export async function notifyInvoice(invoice: InvoiceRecord, options: {
  payment?: InvoicePayment; channels?: Channel[]; manual?: boolean; actorId?: string | null; requestId?: string; smsBody?: string;
}): Promise<NotifyResult> {
  const { bookingId, legacy } = await legacyFor(invoice);
  const link = `${getPublicSiteUrl()}/invoice/${invoice.shareToken}`;
  const totals = calculateInvoiceTotals(invoice);
  const paid = isInvoiceFullyPaid(invoice);
  const first = String(invoice.customerName || "").trim().split(/\s+/)[0] || "there";
  const isReceipt = Boolean(options.payment);
  const type = isReceipt ? "payment_receipt" as const : "invoice" as const;
  const key = isReceipt
    ? `payment_receipt:${invoice.id}:${options.payment!.id}`
    : `invoice:${invoice.id}:${options.requestId || Math.round(totals.balance * 100)}`;
  const sms = options.smsBody || (isReceipt ? paymentReceiptSmsText(invoice, link, options.payment!) : invoiceSmsText(invoice, link));

  return notifyCustomer({
    type, key,
    customerName: invoice.customerName,
    phone: invoice.customerPhone, email: invoice.customerEmail,
    legacyConsent: legacy, bookingId, invoiceId: invoice.id,
    channels: options.channels, manual: options.manual, actorId: options.actorId,
    sms: { body: sms },
    email_: {
      subject: isReceipt
        ? `Payment received — ${invoice.invoiceNumber}${paid ? " (paid in full)" : ""}`
        : `Your Car Dash Detailing invoice ${invoice.invoiceNumber}`,
      content: {
        preheader: isReceipt ? `We received ${money(options.payment!.amount)}. Thank you!` : `Balance due: ${money(totals.balance)}.`,
        heading: isReceipt ? (paid ? "Paid in full — thank you!" : "Payment received") : "Your invoice",
        greeting: `Hi ${first},`,
        intro: isReceipt
          ? `We received your payment of ${money(options.payment!.amount)}. Your receipt is below.`
          : "Here's your invoice from Car Dash Detailing.",
        rows: [
          { label: "Invoice", value: invoice.invoiceNumber },
          { label: "Vehicle", value: invoice.assetDescription || "" },
          { label: "Service date", value: invoice.serviceDate || "" },
          { label: "Total", value: money(totals.total) },
          { label: "Paid", value: money(totals.paid) },
          { label: "Balance", value: money(totals.balance) },
          ...(isReceipt ? [{ label: "Payment method", value: options.payment!.method || "" }] : []),
          ...(!paid && invoice.dueDate ? [{ label: "Due date", value: invoice.dueDate }] : []),
        ],
        button: { label: isReceipt ? "View receipt" : "View invoice", url: link },
        reference: invoice.invoiceNumber,
      },
    },
  });
}
