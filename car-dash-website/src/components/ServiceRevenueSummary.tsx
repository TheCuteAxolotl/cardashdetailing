"use client";

import { useState } from "react";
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
  const [showServices, setShowServices] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const visibleRows = showAll ? rows : rows.slice(0, 4);
  return <section aria-label="Service booking value" className="rounded-xl border border-white/10 bg-[#1c1c1c] p-2.5 sm:p-4">
    <div className="flex items-end justify-between gap-2">
      <div className="min-w-0">
        <h3 className="text-[10px] font-semibold leading-tight text-[#d6b779] sm:text-xs">Booked value · {period}</h3>
        <p className="mt-0.5 text-2xl font-bold leading-tight tracking-tight tabular-nums text-[#f4efe5] sm:text-3xl">{calendarMoney(totals.total)}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-xs font-bold tabular-nums text-white/85">{totals.count} {totals.count === 1 ? "job" : "jobs"} booked</p>
        <p className="mt-0.5 text-[10px] leading-tight text-white/55">{totals.unpriced ? totals.unpriced + " price TBD · " : ""}Quoted total</p>
        {rows.length > 0 && <button type="button" aria-expanded={showServices} onClick={()=>setShowServices(previous=>!previous)} className="mt-1 text-[11px] font-semibold text-[#d6b779] underline underline-offset-2">{showServices?"Hide services":"Show services"}</button>}
      </div>
    </div>
    {showServices && rows.length > 0 && <>
      <div className="mt-2 grid grid-cols-2 gap-1.5 lg:grid-cols-4">
        {visibleRows.map(row => <div key={row.label} className="min-w-0 rounded-md border border-white/10 bg-[#242321] px-2 py-1.5 sm:p-2" style={{borderLeftColor:row.color,borderLeftWidth:3}}>
          <p className="flex items-center gap-1 text-[10px] font-semibold leading-tight text-[#e8e1d7] sm:text-xs" title={row.label}><span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{backgroundColor:row.color}}/><span className="min-w-0 break-words">{row.label}</span></p>
          <p className="mt-0.5 text-[10px] tabular-nums leading-tight text-white/65 sm:text-xs">{row.priceLabel}{row.min!==null?" / job":""}{row.unpriced ? " · " + row.unpriced + " TBD" : ""}</p>
          <p className="mt-0.5 text-[11px] font-bold leading-tight tabular-nums text-[#f4efe5] sm:text-sm">{row.count} {row.count === 1 ? "job" : "jobs"} · {calendarMoney(row.total)}</p>
        </div>)}
      </div>
      {rows.length > 4 && <button type="button" aria-expanded={showAll} onClick={()=>setShowAll(previous=>!previous)} className="mt-1.5 block w-full py-1 text-center text-[11px] font-semibold text-[#d6b779]">{showAll?"Show fewer services":"Show "+(rows.length-4)+" more services"}</button>}
    </>}
  </section>;
}
