"use client";

import { FormEvent, useState } from "react";
import { MAINTENANCE_BILLING, type PUBLIC_MAINTENANCE_PLANS } from "@/lib/maintenance-plans";

export default function MaintenanceCheckoutForm({
  offerToken,
  publicPlans,
  planName,
  description,
  amountCents,
  defaultCustomerName = "",
  defaultCustomerEmail = "",
  defaultCustomerPhone = "",
  lockName = false,
  lockEmail = false,
  lockPhone = false,
}: {
  offerToken?: string | null;
  publicPlans?: typeof PUBLIC_MAINTENANCE_PLANS;
  planName: string;
  description: string;
  amountCents: number;
  defaultCustomerName?: string;
  defaultCustomerEmail?: string;
  defaultCustomerPhone?: string;
  lockName?: boolean;
  lockEmail?: boolean;
  lockPhone?: boolean;
}) {
  const [planId, setPlanId] = useState(publicPlans?.[0].id as (typeof PUBLIC_MAINTENANCE_PLANS)[number]["id"] | undefined);
  const plan = publicPlans?.find((item) => item.id === planId);
  const billing = MAINTENANCE_BILLING[plan?.cadence ?? "monthly"];
  const price = ((plan?.amountCents ?? amountCents) / 100).toFixed(2);
  const [customerName, setCustomerName] = useState(defaultCustomerName);
  const [customerEmail, setCustomerEmail] = useState(defaultCustomerEmail);
  const [customerPhone, setCustomerPhone] = useState(defaultCustomerPhone);
  const [submitting, setSubmitting] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [message, setMessage] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setMessage("");

    try {
      const response = await fetch("/api/maintenance/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offerToken: offerToken || undefined,
          planId: plan?.id,
          customerName,
          customerEmail,
          customerPhone,
          termsAccepted: agreed,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Could not start subscription checkout.");
      if (!payload.url) throw new Error("Stripe did not return a checkout link.");
      window.location.assign(payload.url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not start checkout.");
      setSubmitting(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[.8fr_1.2fr] lg:items-start">
      <aside className="rounded-[22px] border border-white/10 bg-white/[.035] p-6 text-white shadow-[0_24px_80px_rgba(0,0,0,.16)] sm:p-7">
        <p className="text-[10px] font-semibold uppercase tracking-[.22em] text-white/38">Ceramic maintenance</p>
        {publicPlans && (
          <fieldset className="mt-4 grid gap-2" disabled={submitting}>
            <legend className="mb-2 text-sm font-medium text-white/80">Choose your wash schedule</legend>
            {publicPlans.map((item) => (
              <label key={item.id} className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/15 px-4 py-3 text-sm text-white">
                <input type="radio" name="maintenance-plan" value={item.id} checked={planId === item.id}
                  onChange={() => { setPlanId(item.id); setAgreed(false); setMessage(""); }} />
                <span>{item.cadence === "monthly" ? "Monthly" : "Every 2 weeks"} · ${item.amountCents / 100}</span>
              </label>
            ))}
          </fieldset>
        )}
        <h2 className="mt-4 text-3xl font-semibold tracking-[-.045em]">{plan?.name ?? planName}</h2>
        <p className="mt-4 text-sm leading-7 text-white/48">{plan?.description ?? description}</p>
        <div className="mt-7 border-t border-white/10 pt-6">
          <div className="flex items-end gap-2">
            <span className="text-5xl font-semibold tracking-[-.06em]">${price.endsWith(".00") ? price.slice(0, -3) : price}</span>
            <span className="pb-1 text-sm text-white/40">/ {billing.label}</span>
          </div>
          <p className="mt-3 text-xs leading-5 text-white/34">
            Billed {billing.renewal} through Stripe. You can cancel future renewals from your private subscription page.
          </p>
        </div>
      </aside>

      <form onSubmit={submit} className="rounded-[22px] border border-white/10 bg-white/[.028] p-6 text-white shadow-[0_24px_80px_rgba(0,0,0,.14)] sm:p-7">
        <p className="text-[10px] font-semibold uppercase tracking-[.22em] text-white/36">Start membership</p>
        <h3 className="mt-3 text-2xl font-semibold tracking-[-.035em]">Set up your maintenance plan.</h3>
        <p className="mt-2 text-sm leading-6 text-white/42">Enter your details, then Stripe will securely collect your payment method. Wash appointments are arranged separately.</p>

        <div className="mt-6 grid gap-4">
          <label className="text-xs font-semibold text-white/55">
            Name
            <input
              value={customerName}
              onChange={(event) => setCustomerName(event.target.value)}
              readOnly={lockName}
              required
              className="customer-input mt-2 w-full border border-white/10 bg-black/20 px-4 py-3 text-base text-white outline-none read-only:cursor-not-allowed read-only:text-white/55"
            />
          </label>

          <label className="text-xs font-semibold text-white/55">
            Email
            <input
              type="email"
              value={customerEmail}
              onChange={(event) => setCustomerEmail(event.target.value)}
              readOnly={lockEmail}
              required
              className="customer-input mt-2 w-full border border-white/10 bg-black/20 px-4 py-3 text-base text-white outline-none read-only:cursor-not-allowed read-only:text-white/55"
            />
          </label>

          <label className="text-xs font-semibold text-white/55">
            Phone <span className="font-normal text-white/25">(optional)</span>
            <input
              type="tel"
              inputMode="tel"
              value={customerPhone}
              onChange={(event) => setCustomerPhone(event.target.value)}
              readOnly={lockPhone}
              placeholder="(630) 555-0123"
              className="customer-input mt-2 w-full border border-white/10 bg-black/20 px-4 py-3 text-base text-white outline-none placeholder:text-white/20 read-only:cursor-not-allowed read-only:text-white/55"
            />
          </label>
        </div>

        <label className="mt-5 flex items-start gap-3 rounded-2xl border border-white/8 bg-black/15 p-4 text-xs leading-5 text-white/45">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(event) => setAgreed(event.target.checked)}
            className="mt-0.5"
            required
          />
          <span>
            I authorize Car Dash Detailing to charge ${price} {billing.renewal} until I cancel. I agree to the{" "}
            <a href="/terms-and-conditions" target="_blank" rel="noreferrer" className="text-white underline underline-offset-2">Terms and Conditions</a>.
            Canceling stops future renewals after the current billing period.
          </span>
        </label>

        {message && (
          <p className="mt-5 rounded-xl border border-red-400/15 bg-red-500/[.06] px-4 py-3 text-sm text-red-100/80">{message}</p>
        )}

        <button
          type="submit"
          disabled={submitting || !agreed}
          className="mt-6 w-full rounded-full bg-white px-5 py-3.5 text-sm font-semibold text-[#171411] transition hover:bg-[#EFE8E2] disabled:cursor-not-allowed disabled:opacity-45"
        >
          {submitting ? "Opening secure checkout…" : `Subscribe for $${price} / ${billing.label}`}
        </button>
        <p className="mt-4 text-center text-[11px] leading-5 text-white/28">Secure recurring billing is handled by Stripe.</p>
      </form>
    </div>
  );
}
