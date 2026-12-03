"use client";

import AvailabilityNoticeBar from "@/components/AvailabilityNoticeBar";
import { DEFAULT_AVAILABILITY_NOTICE, noticeExpiry, noticeIsActive, type AvailabilityNotice } from "@/lib/promotions";

const field = "mt-2 w-full rounded-xl border border-white/15 bg-black/40 p-3 text-white";

function prettyLocal(value: string) {
  const [day, time] = value.split("T");
  const d = new Date(`${day}T12:00:00Z`);
  const [h, m] = time.split(":").map(Number);
  const hour = h % 12 || 12;
  return `${new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(d)} at ${hour}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"} CT`;
}

/** Owner controls for the "fully booked" announcement, with live previews. */
export default function AvailabilityNoticeEditor({ value, onChange }: { value: AvailabilityNotice; onChange: (next: AvailabilityNotice) => void }) {
  const set = <K extends keyof AvailabilityNotice>(key: K, v: AvailabilityNotice[K]) => onChange({ ...value, [key]: v });
  const expiry = noticeExpiry(value);
  const live = noticeIsActive(value);

  return (
    <section className="mt-8 rounded-3xl border border-[#d6b779]/30 bg-white/[.04] p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold">Availability announcement</h2>
          <p className="mt-2 text-sm text-white/55">The bar at the very top of every public page. It shows instead of the promotion banner while it’s on.</p>
        </div>
        <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${live ? "bg-emerald-400/15 text-emerald-200" : "bg-white/10 text-white/60"}`}>
          {live ? `Showing · hides ${prettyLocal(expiry)}` : value.enabled ? `Expired ${prettyLocal(expiry)}` : "Turned off"}
        </span>
      </div>

      <div className="mt-5 flex flex-wrap gap-x-6 gap-y-3 text-sm">
        <label className="flex items-center gap-3"><input type="checkbox" checked={value.enabled} onChange={(e) => set("enabled", e.target.checked)} />Show announcement</label>
        <label className="flex items-center gap-3"><input type="checkbox" checked={value.sticky} onChange={(e) => set("sticky", e.target.checked)} />Stay at the top while scrolling</label>
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <label className="text-sm md:col-span-2">Announcement text
          <textarea className={field} rows={2} maxLength={220} value={value.text} onChange={(e) => set("text", e.target.value)} />
          <span className="mt-1.5 block text-xs text-white/45">Use <code>{"{bookedThrough}"}</code> for the fully booked date and <code>{"{reopen}"}</code> for the next day; they update when you change the date.</span>
        </label>
        <label className="text-sm">Fully booked through
          <input type="date" className={field} value={value.bookedThrough} onChange={(e) => e.target.value && set("bookedThrough", e.target.value)} />
        </label>
        <label className="text-sm">Hide automatically at (Chicago time)
          <input type="datetime-local" className={field} value={expiry} onChange={(e) => set("expiresAt", e.target.value)} />
          <span className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-white/45">
            {value.expiresAt ? "Custom time." : "Default: midnight after the fully booked date."}
            {value.expiresAt && <button type="button" className="font-semibold text-[#d6b779]" onClick={() => set("expiresAt", "")}>Use default</button>}
          </span>
        </label>
        <label className="text-sm">Button text
          <input className={field} maxLength={30} value={value.buttonText} onChange={(e) => set("buttonText", e.target.value)} />
        </label>
        <label className="text-sm">Button destination
          <input className={field} value={value.buttonLink} placeholder="/#book" onChange={(e) => set("buttonLink", e.target.value)} />
          <span className="mt-1.5 block text-xs text-white/45">A page on this site, like <code>/#book</code> (opens booking) or <code>/quote</code>.</span>
        </label>
      </div>

      <p className="mt-4 rounded-xl border border-white/10 bg-black/25 p-3 text-xs leading-5 text-white/60">
        This changes the message only. Public booking for December 1–16 stays closed either way, and you can still add bookings on those days yourself.
        To close other days, use Schedule → availability.
      </p>

      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[.16em] text-white/45">Desktop preview</p>
          <div className="overflow-hidden rounded-xl border border-white/10 bg-[#161616]">
            <AvailabilityNoticeBar notice={value} preview />
            <div className="flex h-12 items-center justify-between border-b border-white/10 px-5 text-xs text-white/40"><span className="font-bold tracking-[.12em] text-white/70">CAR DASH</span><span>Prices · Our Work · Reviews · Services</span></div>
            <div className="h-16" />
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[.16em] text-white/45">Phone preview</p>
          <div className="mx-auto w-[340px] max-w-full overflow-hidden rounded-[22px] border border-white/15 bg-[#161616]">
            <div className="cd-notice-phone"><AvailabilityNoticeBar notice={value} preview /></div>
            <div className="flex h-12 items-center justify-between border-b border-white/10 px-4 text-xs text-white/40"><span className="font-bold tracking-[.12em] text-white/70">CAR DASH</span><span>☰</span></div>
            <div className="h-16" />
          </div>
        </div>
      </div>
      <button type="button" onClick={() => onChange(DEFAULT_AVAILABILITY_NOTICE)} className="mt-5 text-sm font-semibold text-[#d6b779]">Reset to the December announcement</button>
    </section>
  );
}
