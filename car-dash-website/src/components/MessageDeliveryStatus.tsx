type Delivery = {
  email?: { state: string; detail: string | null; at: string | null; recipient: string | null };
  sms?: { state: string; detail: string | null };
} | null | undefined;

const EMAIL: Record<string, { label: string; tone: string; help: string }> = {
  pending: { label: "Pending", tone: "border-amber-300/40 text-amber-200", help: "Sending, or waiting for an automatic retry" },
  sent: { label: "Sent", tone: "border-sky-300/40 text-sky-200", help: "Gmail accepted the email for delivery" },
  delivered: { label: "Delivered", tone: "border-emerald-300/40 text-emerald-200", help: "The customer's mail server confirmed delivery" },
  bounced: { label: "Bounced", tone: "border-red-300/50 text-red-200", help: "The customer's address rejected the email" },
  failed: { label: "Failed", tone: "border-red-300/50 text-red-200", help: "Could not be sent" },
  not_sent: { label: "Not sent", tone: "border-white/20 text-white/55", help: "No usable email address" },
};

/** Shows how a team message reached the customer, from real provider events. */
export default function MessageDeliveryStatus({ delivery }: { delivery: Delivery }) {
  if (!delivery || (!delivery.email && !delivery.sms)) return null;
  const email = delivery.email ? EMAIL[delivery.email.state] || EMAIL.failed : null;
  const smsState = delivery.sms?.state;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]" aria-label="Delivery status">
      {email && delivery.email && (
        <span title={`${email.help}${delivery.email.recipient ? ` · ${delivery.email.recipient}` : ""}${delivery.email.detail && delivery.email.state !== "sent" ? ` · ${delivery.email.detail}` : ""}`}
          className={`rounded-full border px-2 py-0.5 font-semibold ${email.tone}`}>
          Email: {email.label}
        </span>
      )}
      {smsState && (
        <span title={delivery.sms?.detail || ""} className={`rounded-full border px-2 py-0.5 font-semibold ${smsState === "sent" ? "border-emerald-300/40 text-emerald-200" : smsState === "failed" ? "border-red-300/50 text-red-200" : "border-white/20 text-white/55"}`}>
          Text: {smsState === "sent" ? "Sent" : smsState === "failed" ? "Failed" : smsState === "pending" ? "Pending" : "Not sent (no consent)"}
        </span>
      )}
    </div>
  );
}
