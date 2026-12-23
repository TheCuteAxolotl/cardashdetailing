"use client";

import { SERVICE_COLORS, bookedTotals, calendarMoney, serviceBreakdown } from "@/lib/service-calendar";
import type { EditableBooking } from "@/components/BookingDetailsEditor";

export function ServiceColorLegend() {
  return <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-white/65" aria-label="Service color legend">
    {SERVICE_COLORS.map(item => <span key={item.key} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{backgroundColor:item.color}}/>{item.label}</span>)}
    <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 shrink-0 rounded-full border border-dashed border-white/70"/>Tasks and custom colors may vary</span>
  </div>;
}
export default function ServiceRevenueSummary({ bookings, period }: { bookings: EditableBooking[]; period: string }) {
  const totals = bookedTotals(bookings);
  const rows = serviceBreakdown(bookings);
  return <section aria-label="Service booking value" className="rounded-2xl border border-white/10 bg-[#1c1c1c] p-3 sm:p-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h3 className="text-xs font-semibold text-[#d6b779]">Booked value · {period}</h3>
        <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums text-[#f4efe5]">{calendarMoney(totals.total)}</p>
        <p className="mt-1 text-xs text-white/60">{totals.count} {totals.count === 1 ? "job" : "jobs"} booked{totals.unpriced ? " · " + totals.unpriced + " price TBD" : ""}</p>
      </div>
      <p className="text-[11px] text-white/55">Confirmed & completed · quoted, not collected</p>
    </div>
    {rows.length > 0 ? <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-3 xl:grid-cols-4">
      {rows.map(row => <div key={row.label} className="min-w-0 rounded-xl border border-white/10 bg-[#242321] p-3" style={{borderLeftColor:row.color,borderLeftWidth:3}}>
        <p className="flex items-start gap-1.5 text-xs font-semibold leading-4 text-[#e8e1d7]"><span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{backgroundColor:row.color}}/>{row.label}</p>
        <p className="mt-1 text-xs tabular-nums text-white/65">{row.priceLabel}{row.min!==null?" per job":""}{row.unpriced ? " · " + row.unpriced + " TBD" : ""}</p>
        <p className="mt-2 text-sm font-bold tabular-nums text-[#f4efe5] sm:text-base">{row.count} {row.count === 1 ? "job" : "jobs"} · {calendarMoney(row.total)}</p>
      </div>)}
    </div> : <p className="mt-3 text-xs text-white/55">No confirmed or completed bookings in this period.</p>}
    <p className="mt-3 text-[11px] text-white/55">Per-job prices reflect actual saved quotes, including any vehicle size, add-ons or discounts.</p>
  </section>;
}
