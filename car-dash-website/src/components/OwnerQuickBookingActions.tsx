"use client";

import { useMemo, useState } from "react";
import type { EditableBooking } from "@/components/BookingDetailsEditor";
import NotifyCustomerDialog from "@/components/NotifyCustomerDialog";
import BookingReminderDialog from "@/components/BookingReminderDialog";
import BookingPaidReceiptDialog from "@/components/BookingPaidReceiptDialog";
import BookingCertificateButton from "@/components/BookingCertificateButton";
import DetailReport from "@/components/DetailReport";
import BusinessCallButton from "@/components/BusinessCallButton";
import { bookingServiceAddress } from "@/lib/booking-owner-details";
import { useOwnerScreenPrivacy, safeCustomerText } from "@/lib/owner-screen-privacy";

const btn = "min-h-10 rounded-lg border border-white/15 bg-white/[.04] px-3 py-2 text-center text-xs font-semibold text-[#eee2d0] disabled:opacity-40 hover:border-[#d6b779]/50";
const gold = btn + " border-[#d6b779]/40 bg-[#d6b779]/10 text-[#f1d6a0]";
type Dialog = {booking:EditableBooking; kind:"arrival"|"notify"|"reminder"|"receipt"};
type Props = {bookings:EditableBooking[];today:string;loaded:boolean;onEdit:(b:EditableBooking)=>void;onRefresh:()=>Promise<void>|void};
export default function OwnerQuickBookingActions({bookings,today,loaded,onEdit,onRefresh}:Props) {
  const {recording,aliases} = useOwnerScreenPrivacy();
  const [query,setQuery] = useState("");
  const [filter,setFilter] = useState("active");
  const [selected,setSelected] = useState("");
  const [dialog,setDialog] = useState<Dialog|null>(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [error,setError] = useState("");
  const sorted = useMemo(()=>[...bookings].sort((a,b)=>{
    const rank=(v:EditableBooking)=>v.preferredDate===today?0:v.preferredDate&&v.preferredDate>=today?1:2;
    return rank(a)-rank(b)||(a.preferredDate||"9999").localeCompare(b.preferredDate||"9999")||(a.preferredTime||"99:99").localeCompare(b.preferredTime||"99:99");
  }),[bookings,today]);
  const matches = sorted.filter(b=>{
    const terminal=["completed","cancelled","canceled"].includes((b.status||"").toLowerCase());
    return (filter==="all"|| (filter==="active"&&!terminal) || (filter==="history"&&terminal)) &&
      [b.customerName,b.serviceName,b.vehicleYear,b.vehicleMake,b.vehicleModel,b.preferredDate,b.status,b.bookingNumber].join(" ").toLowerCase().includes(query.toLowerCase().trim());
  });
  const booking=matches.find(b=>b.id===selected)||matches[0];
  const status=(booking?.status||"").toLowerCase();
  const terminal=["completed","cancelled","canceled"].includes(status);
  const address=booking ? bookingServiceAddress(booking.notes) : "";
  async function change(action:"completed"|"cancelled"|"confirmed"|"archive") {
    if(!booking||busy||recording) return;
    const b=booking;
    const desc=action==="archive"?"Archive this booking? It will be available in change history.":action==="cancelled"?"Cancel this booking? A cancellation notice may be sent to the customer.":action==="confirmed"?"Confirm this booking and notify the customer?":"RETURN THE CUSTOMER’S KEYS BEFORE LEAVING.\n\nCheck your pockets and equipment. Press OK only if you returned the keys to the customer or their agreed location, or never received any keys. Press Cancel if you still have them.\n\nMark this booking completed? A completion notice may be sent to the customer.";
    if(!window.confirm(desc+"\n\n"+b.customerName+" · "+b.serviceName)) return;
    setBusy(true);setMessage("");setError("");
    try{
      const r=await fetch("/api/bookings/"+encodeURIComponent(b.id),action==="archive"?{method:"DELETE"}:{
        method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({status:action})
      });
      const data=await r.json().catch(()=>({}));
      if(!r.ok) throw new Error(data.error||"Could not update booking.");
      setMessage(action==="archive"?"Booking archived.":"Booking marked "+action+".");
      await onRefresh();
      setSelected("");
    }catch(e){setError(e instanceof Error?e.message:"Could not update booking.");}
    finally{setBusy(false);}
  }
  function choose(kind:Dialog["kind"]){if(booking&&!recording){setError("");setMessage("");setDialog({booking,kind});}}
  // Nothing identifying is rendered in Recording mode, including open dialogs.
  if(recording) return null;
  return <section className="bg-[#141413] px-3 py-3 text-[#f5eee4] sm:px-6">
    <details className="mx-auto max-w-[1720px] rounded-2xl border border-[#d6b779]/30 bg-[#201f1e]">
      <summary className="cursor-pointer list-inside px-4 py-3 text-sm font-semibold text-[#e8cf9e]">Booking quick actions <span className="ml-2 text-xs font-normal text-[#b8ada0]">{loaded ? matches.length+" matching bookings" : "Loading…"}</span></summary>
      <div className="space-y-3 border-t border-white/10 p-4">
        <div className="grid gap-2 sm:grid-cols-[1fr_160px]">
          <input className="min-w-0 rounded-lg border border-white/15 bg-[#151514] px-3 py-2 text-sm" aria-label="Find booking" placeholder="Search customer, car, date or booking…" value={query} onChange={e=>{setQuery(e.target.value);setSelected("");setMessage("");setError("");}}/>
          <select className="rounded-lg border border-white/15 bg-[#151514] px-3 py-2 text-sm" aria-label="Booking filter" value={filter} onChange={e=>{setFilter(e.target.value);setSelected("");setMessage("");setError("");}}>
            <option value="active">Active / upcoming</option><option value="all">All bookings</option><option value="history">Completed / cancelled</option>
          </select>
        </div>
        <select className="w-full rounded-lg border border-[#d6b779]/40 bg-[#151514] px-3 py-3 text-sm" aria-label="Select booking" value={booking?.id||""} onChange={e=>{setSelected(e.target.value);setMessage("");setError("");}} disabled={busy||!matches.length}>
          {matches.length ? matches.map(b=><option key={b.id} value={b.id}>{safeCustomerText(b.customerName,aliases)} · {b.preferredDate||"Unscheduled"} {b.preferredTime||""} · {safeCustomerText(b.serviceName,aliases)} · {b.status}</option>) : <option value="">No matching bookings</option>}
        </select>
        {booking&&<div key={booking.id} className="space-y-3">
          <div className="flex flex-wrap justify-between gap-2 text-sm"><span className="font-semibold">{safeCustomerText(booking.customerName,aliases)} · {booking.vehicleYear} {booking.vehicleMake} {booking.vehicleModel}</span><span className="capitalize text-[#d6b779]">{booking.status||"Pending"}</span></div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            <button type="button" className={gold} disabled={busy} onClick={()=>onEdit(booking)}>Edit booking / date</button>
            {!terminal&&<><button type="button" className={gold} disabled={busy} onClick={()=>choose("arrival")}>On my way</button><button type="button" className={btn} disabled={busy} onClick={()=>choose("notify")}>Notify customer</button></>}
            {status==="confirmed"&&<button type="button" className={btn} disabled={busy} onClick={()=>choose("reminder")}>Reminders</button>}
            {booking.customerPhone&&<><a className={btn} href={"/owner/messages?phone="+encodeURIComponent(booking.customerPhone)+"&name="+encodeURIComponent(booking.customerName)}>Text customer</a><BusinessCallButton phoneNumber={booking.customerPhone} customerName={booking.customerName} className={btn}/></>}
            {address&&<a className={btn} href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(address)} target="_blank" rel="noopener noreferrer">Directions</a>}
            {["confirmed","completed"].includes(status)&& (booking.customerPhone||booking.customerEmail)&&<button type="button" className={btn} disabled={busy} onClick={()=>choose("receipt")}>Create receipt</button>}
            {status==="pending"&&<><button type="button" className={gold} disabled={busy||!booking.preferredDate||!booking.preferredTime} onClick={()=>void change("confirmed")}>Confirm booking</button><a className={btn} href={"/owner/bookings?convert="+encodeURIComponent(booking.id)}>Convert with details</a></>}
            {!terminal&&<><button type="button" className={btn+" text-emerald-200"} disabled={busy} onClick={()=>void change("completed")}>Complete</button><button type="button" className={btn+" text-red-200"} disabled={busy} onClick={()=>void change("cancelled")}>Cancel booking</button></>}
            {terminal&&<button type="button" className={btn+" text-red-200"} disabled={busy} onClick={()=>void change("archive")}>Archive booking</button>}
            {status!=="cancelled"&&status!=="canceled"&&<a className={btn} href={"/owner/warranties?booking="+encodeURIComponent(booking.id)}>Ceramic warranty</a>}
            <BookingCertificateButton booking={{...booking,status:booking.status||""}}/>
            <DetailReport booking={booking}/>
          </div>
          {busy&&<p role="status" className="text-xs text-[#d6b779]">Updating booking…</p>}
          {message&&<p role="status" className="text-sm text-emerald-200">{message}</p>}
          {error&&<p role="alert" className="text-sm text-red-200">{error}</p>}
        </div>}
      </div>
    </details>
    {dialog?.kind==="arrival"||dialog?.kind==="notify"?<NotifyCustomerDialog key={dialog.booking.id+dialog.kind} booking={dialog.booking} initialType={dialog.kind==="arrival"?"detailer_on_the_way":"booking_confirmed"} onClose={()=>setDialog(null)} onSent={setMessage}/>:null}
    {dialog?.kind==="reminder"&&<BookingReminderDialog key={dialog.booking.id} booking={dialog.booking} onClose={()=>setDialog(null)}/>}
    {dialog?.kind==="receipt"&&<BookingPaidReceiptDialog key={dialog.booking.id} booking={dialog.booking} onClose={()=>setDialog(null)}/>}
  </section>;
}
