"use client";

/**
 * Optional SMS opt-in, shown on every public form that collects a phone number.
 * Unchecked by default and never required: a phone number alone is not consent.
 * Keep this wording identical to SMS_DISCLOSURES in lib/notify/consent.ts.
 */
export const SMS_DISCLOSURE_VERSION = "sms-2026-12-03";

export default function SmsConsentField({ checked, onChange, className = "" }: { checked: boolean; onChange: (value: boolean) => void; className?: string }) {
  return (
    <div className={`sms-consent rounded-2xl border border-white/10 bg-white/[.025] p-4 ${className}`}>
      <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-white/62">
        <input type="checkbox" name="smsConsent" checked={checked} onChange={(event) => onChange(event.target.checked)}
          className="mt-1 h-4 w-4 shrink-0 accent-[#d6b779]" aria-describedby="sms-consent-email-note" />
        <span>
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-[.16em] text-[#d6b779]">Optional · Text message updates</span>
          By checking this box, you agree to receive text messages from Car Dash Detailing regarding your quote requests, appointments, appointment reminders, service updates, and payment confirmations. Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for assistance. Consent is not a condition of purchasing or requesting services. View our{" "}
          <a href="/privacy-policy" target="_blank" rel="noreferrer" className="font-semibold text-[#d6b779] underline underline-offset-2">Privacy Policy</a> and{" "}
          <a href="/terms-and-conditions" target="_blank" rel="noreferrer" className="font-semibold text-[#d6b779] underline underline-offset-2">Terms of Service</a>.
        </span>
      </label>
      <div id="sms-consent-email-note" className="mt-3 border-t border-white/8 pt-3 pl-7 text-xs leading-5 text-white/48">
        <strong className="block text-[13px] font-semibold text-white/78">Prefer not to receive texts?</strong>
        You’ll still receive your booking confirmations, appointment reminders, and important service updates by email.
      </div>
    </div>
  );
}
