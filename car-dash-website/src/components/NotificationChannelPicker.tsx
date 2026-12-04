"use client";

export type ChannelInfo = {
  customerName: string;
  phone: string | null;
  email: string | null;
  preference: { color: "green" | "blue" | "red" | "orange" | "gray"; label: string };
  sms: { available: boolean; reason: string };
  email_: { available: boolean; reason: string };
  call: { available: boolean };
  manualTextAvailable?: boolean;
};
export type Channel = "sms" | "email";

const DOT: Record<ChannelInfo["preference"]["color"], string> = {
  green: "bg-emerald-400", blue: "bg-sky-400", red: "bg-red-400", orange: "bg-orange-400", gray: "bg-white/40",
};

export function PreferenceBadge({ preference }: { preference: ChannelInfo["preference"] }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold text-white/80">
      <span className={`h-2 w-2 rounded-full ${DOT[preference.color]}`} aria-hidden="true" />
      {preference.label}
    </span>
  );
}

/**
 * Shown before every manual notification: the customer's preference, which
 * channels can be used, and why the others can't. Unavailable channels can't
 * be selected, so the owner can never text someone without consent.
 */
export default function NotificationChannelPicker({ info, value, onChange }: { info: ChannelInfo; value: Channel[]; onChange: (next: Channel[]) => void }) {
  const toggle = (channel: Channel, on: boolean) => onChange(on ? [...new Set([...value, channel])] : value.filter((c) => c !== channel));
  const row = (channel: Channel, label: string, detail: string | null, available: boolean, reason: string) => (
    <label className={`flex items-start gap-3 rounded-xl border p-3 text-sm ${available ? "cursor-pointer border-white/15 bg-white/[.03]" : "border-white/8 bg-transparent opacity-70"}`}>
      <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#d6b779]" disabled={!available}
        checked={available && value.includes(channel)} onChange={(event) => toggle(channel, event.target.checked)} />
      <span className="min-w-0">
        <span className="block font-semibold text-white">{label}{detail ? <span className="ml-1 font-normal text-white/55">· {detail}</span> : null}</span>
        {!available && <span className="mt-0.5 block text-xs text-amber-200/90">Unavailable — {reason}</span>}
      </span>
    </label>
  );
  return (
    <div className="rounded-2xl border border-white/12 bg-black/20 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-white">{info.customerName}</p>
        <PreferenceBadge preference={info.preference} />
      </div>
      <div className="mt-3 grid gap-2">
        {row("email", "Send email", info.email, info.email_.available, info.email_.reason)}
        {row("sms", "Send text message", info.phone, info.sms.available, info.sms.reason)}
        {info.manualTextAvailable && info.phone && !info.sms.available && (
          <div className="rounded-xl border border-[#d6b779]/50 bg-white/[.03] p-3">
            <a href={`sms:${info.phone}`} className="flex min-h-11 items-center justify-between gap-2 rounded-lg bg-[#d6b779] px-3 py-2 text-sm font-semibold text-[#171411]">
              Text customer manually <span aria-hidden="true">↗</span>
            </a>
            <p className="mt-2 text-xs leading-5 text-white/75">
              Use only for an expected booking-related message when the customer requested a text and you know this is their current number. Opens your device’s Messages app using your own texting number. Nothing is sent automatically or marked as delivered, and SMS preferences stay unchanged.
            </p>
          </div>
        )}
        {info.call.available && info.phone && (
          <a href={`tel:${info.phone}`} className="flex items-center justify-between rounded-xl border border-white/10 p-3 text-sm font-semibold text-white/85 hover:border-white/25">
            Call customer <span className="font-normal text-white/55">{info.phone}</span>
          </a>
        )}
      </div>
    </div>
  );
}

export function defaultChannels(info: ChannelInfo): Channel[] {
  return [info.email_.available && "email", info.sms.available && "sms"].filter(Boolean) as Channel[];
}
