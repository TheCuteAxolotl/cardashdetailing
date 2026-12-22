"use client";

import { useEffect, useState } from "react";

type Warranty = {
  id: string;
  bookingId?: string | null;
  lookupNumber?: string | null;
  publicInstallerNotes?: string;
  coatingName: string;
  durationYears: number;
  installedAt: string;
  expiresAt: string;
  vehicle: { year: string; make: string; model: string };
  user: { name: string; email: string };
};

type Source = {
  kind: "booking" | "vehicle";
  date: string | null;
  service: string | null;
  status: string | null;
  id: string;
  year: string;
  make: string;
  model: string;
  trim: string | null;
  customerName: string;
  customerEmail: string;
};

const input = "w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-3 outline-none focus:border-[#6EAEC6]/50";

export default function WarrantyPage() {
  const [items, setItems] = useState<Warranty[]>([]);
  const [sourceId, setSourceId] = useState("");
  const [search, setSearch] = useState("");
  const [sourceKind, setSourceKind] = useState("all");
  const [saving, setSaving] = useState(false);
  const [coating, setCoating] = useState("GYEON Mohs");
  const [years, setYears] = useState("3");
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const [publicNotes, setPublicNotes] = useState("");
  const [lastNumber, setLastNumber] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [msg, setMsg] = useState("");
  const [isOwner, setIsOwner] = useState(false);

  const load = async () => {
    const [warrantyResponse, vehicleResponse, authResponse] = await Promise.all([
      fetch("/api/warranties", { cache: "no-store" }),
      fetch("/api/warranties/sources", { cache: "no-store" }),
      fetch("/api/auth/me", { cache: "no-store" }),
    ]);

    if (warrantyResponse.ok) setItems(await warrantyResponse.json());
    if (vehicleResponse.ok) {
      const list: Source[] = await vehicleResponse.json();
      setSources(list);
      const bookingId = new URLSearchParams(window.location.search).get("booking");
      const matching = list.find(v => v.kind === "booking" && v.id === bookingId);
      if (matching) {
        setSourceId(current => current || "booking:" + matching.id);
        if (matching.date && matching.status === "completed") setDate(matching.date);
      }
    } else setMsg("Could not load saved jobs and vehicles.");
    if (authResponse.ok) {
      const auth = await authResponse.json();
      setIsOwner(auth.user?.role === "owner");
    }
  };

  useEffect(() => {
    load().catch(() => setMsg("Could not load warranty information."));
  }, []);

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !sourceId) return;
    setSaving(true);
    setMsg("");
    try {
    const [kind,id] = sourceId.split(":");
    const response = await fetch("/api/warranties", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(kind === "booking" ? {bookingId:id} : {vehicleId:id}),
        coatingName: coating,
        durationYears: years,
        installedAt: date,
        installerNotes: notes,
        publicInstallerNotes: publicNotes,
      }),
    });
    const payload = await response.json().catch(() => ({}));
    setMsg(response.ok ? "Warranty saved. Share the lookup ID below." : payload.error || "Could not save warranty.");
    if (response.ok) {
      setNotes("");
      setPublicNotes("");
      setLastNumber(payload.lookupNumber || "");
      setSourceId("");
      setDate("");
      if (new URLSearchParams(window.location.search).has("booking")) window.history.replaceState(null,"",window.location.pathname);
      await load();
    }
    } catch { setMsg("Could not save warranty. Check your connection."); }
    finally { setSaving(false); }
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this warranty record?")) return;
    const response = await fetch(`/api/warranties/${id}`, { method: "DELETE" });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      setMsg(payload.error || "Could not delete warranty record.");
      return;
    }
    await load();
  };

  return (
    <main className="min-h-screen bg-[#070707] px-6 py-10 text-white">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-wrap justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[.28em] text-[#6EAEC6]">{isOwner ? "Owner" : "Staff"}</p>
            <h1 className="mt-2 text-4xl font-semibold">Ceramic warranty records</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-white/40">Create coating warranty records from existing jobs or saved vehicles. Customers do not need to register or save a car.</p>
          </div>
          <a href={isOwner ? "/owner/dashboard" : "/admin/dashboard"} className="h-fit rounded-full border border-white/15 px-5 py-3 text-sm">Back</a>
        </div>

        <form onSubmit={add} className="mt-8 grid gap-4 rounded-[28px] border border-white/10 bg-white/[.03] p-6 md:grid-cols-2">
          <div className="md:col-span-2 space-y-3">
            <label className="block text-sm font-semibold">Choose an existing job or saved vehicle</label>
            <div className="grid gap-2 sm:grid-cols-[1fr_180px]">
              <input className={input} aria-label="Search customer or vehicle" placeholder="Search name, email, car or service…" value={search} onChange={e=>setSearch(e.target.value)} />
              <select className={input} aria-label="Source type" value={sourceKind} onChange={e=>setSourceKind(e.target.value)}>
                <option value="all">All sources</option><option value="booking">Jobs / bookings</option><option value="vehicle">Saved vehicles</option>
              </select>
            </div>
            <select className={input} aria-label="Select existing booking or saved vehicle" value={sourceId} onChange={event => {
              setSourceId(event.target.value);
              const selected=sources.find(v=>v.kind+":"+v.id===event.target.value);
              setDate(selected?.kind==="booking"&&selected.status==="completed"&&selected.date ? selected.date : "");
            }} required>
              <option value="">Choose a customer and vehicle</option>
              {sources.filter(v=>v.kind+":"+v.id===sourceId || ((sourceKind==="all"||v.kind===sourceKind)&&[v.customerName,v.customerEmail,v.year,v.make,v.model,v.trim,v.service,v.date].join(" ").toLowerCase().includes(search.toLowerCase().trim()))).map(v=>(
                <option key={v.kind+":"+v.id} value={v.kind+":"+v.id}>{v.customerName} — {v.year} {v.make} {v.model}{v.trim ? " "+v.trim : ""} · {v.kind==="booking" ? [v.date,v.service,v.status].filter(Boolean).join(" / ") : "Saved vehicle"}</option>
              ))}
            </select>
            {sourceId && (()=>{const selected=sources.find(v=>v.kind+":"+v.id===sourceId);return selected ? <div className="rounded-xl bg-[#d6b779]/10 border border-[#d6b779]/25 p-3 text-sm text-[#e8d2a8]">{selected.customerName} · {selected.year} {selected.make} {selected.model} · {selected.kind==="booking" ? "From booking history — no saved vehicle or account required." : "From saved vehicles."} {selected.customerEmail && <span className="block text-white/55">{selected.customerEmail}</span>}</div> : null})()}
            <p className="text-xs text-white/45">Customer and vehicle information is copied from the selected record. Confirm the actual coating and installation date below.</p>
          </div>
          <input required aria-label="Coating system" className={input} value={coating} onChange={(event) => setCoating(event.target.value)} placeholder="Coating system" list="coating-systems" />
          <datalist id="coating-systems">
            <option value="GYEON Mohs" />
            <option value="GYEON Q² Syncro EVO" />
            <option value="Gtechniq CSL + EXO v5" />
            <option value="Ethos Graphene Matrix PRO V3.0" />
          </datalist>
          <select className={input} aria-label="Warranty duration" value={years} onChange={(event) => setYears(event.target.value)}>
            <option value="1">1 year</option>
            <option value="2">2 years</option>
            <option value="3">3 years</option>
            <option value="5">5 years</option>
            <option value="7">7 years</option>
            <option value="8">8 years (legacy)</option>
            <option value="10">10 years (Ethos limited warranty)</option>
          </select>
          { /ethos|graphene matrix/i.test(coating) && <p className="md:col-span-2 text-sm leading-6 text-white/60">Ethos coverage requires VIN registration within 30 days and documented maintenance. <a className="underline" href="https://ethoscarcare.com/pages/warranty" target="_blank" rel="noopener noreferrer">Register with Ethos and review terms</a>. Record the manufacturer warranty ID in the notes once confirmed. This internal record does not activate manufacturer coverage.</p> }
          <label className="text-sm font-semibold">Actual installation date<input required type="date" className={input+" mt-1"} value={date} onChange={(event) => setDate(event.target.value)} /></label>
          <label className="md:col-span-2 text-sm font-semibold">Customer-visible installer notes
            <textarea className={input+" mt-2 min-h-24"} value={publicNotes} onChange={event=>setPublicNotes(event.target.value)} maxLength={8000} placeholder="Coating layers, preparation, care instructions and inspection recommendations" />
            <span className="mt-1 block text-xs font-normal text-white/55">Anyone with the lookup ID can see these notes. Do not include names, contact details, VINs, private notes or payment information.</span>
          </label>
          <label className="md:col-span-2 text-sm font-semibold">Private installer notes (staff only)
            <textarea className={input+" mt-2"} value={notes} onChange={event=>setNotes(event.target.value)} maxLength={8000} placeholder="Optional internal notes" />
          </label>
          <p className="md:col-span-2 text-sm text-white/55">A unique numeric lookup ID is automatically generated when you save. Customers can verify the record without an account.</p>
          <button disabled={saving||!sourceId} className="rounded-full bg-[#6EAEC6] px-6 py-3 font-semibold text-[#0B1822] disabled:opacity-40">{saving?"Saving…":"Create warranty record"}</button>
          {msg && <p className="self-center text-sm text-white/50">{msg}</p>}
        </form>

        {lastNumber && <section className="mt-5 rounded-2xl border border-[#d6b779]/35 bg-[#d6b779]/10 p-5">
          <p className="text-sm font-semibold text-[#d6b779]">New ceramic warranty lookup ID</p>
          <LookupNumber number={lastNumber} />
          <p className="mt-2 text-xs text-white/60">Copy onto the printed aftercare sheet. <a className="underline" href="/ceramic-warranty" target="_blank" rel="noopener noreferrer">Open customer verification</a>.</p>
        </section>}
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {items.map((warranty) => (
            <article key={warranty.id} className="rounded-[26px] border border-white/10 bg-white/[.025] p-6">
              <p className="text-xs uppercase tracking-[.22em] text-[#6EAEC6]">{warranty.durationYears}-year protection</p>
              <h2 className="mt-2 text-2xl font-semibold">{warranty.coatingName}</h2>
              <p className="mt-2 text-white/45">{warranty.vehicle.year} {warranty.vehicle.make} {warranty.vehicle.model}</p>
              <p className="mt-1 text-sm text-white/35">{warranty.user.name} · {warranty.bookingId ? "Job record" : "Saved vehicle"} · expires {new Date(warranty.expiresAt).toLocaleDateString()}</p>
              <WarrantyLookupCard warranty={warranty} onUpdated={load} />
              <button onClick={() => remove(warranty.id)} className="mt-4 text-sm text-red-300">Delete record</button>
            </article>
          ))}
          {!items.length && <p className="rounded-[26px] border border-dashed border-white/10 p-6 text-sm text-white/35">No ceramic warranty records yet.</p>}
        </div>
      </div>
    </main>
  );
}



function LookupNumber({number}:{number:string}) {
  const [copied,setCopied]=useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(number); setCopied(true); }
    catch { setCopied(false); }
  }
  return <div className="mt-2 flex flex-wrap items-center gap-3">
    <span className="select-all break-all font-mono text-lg tracking-wide text-[#e8d2a8]">{number.match(/.{1,5}/g)?.join("-") || number}</span>
    <button type="button" onClick={copy} className="rounded-xl border border-[#d6b779]/40 px-3 py-2 text-xs text-[#e8d2a8]">{copied?"Copied":"Copy ID"}</button>
  </div>;
}
function WarrantyLookupCard({warranty,onUpdated}:{warranty:Warranty;onUpdated:()=>Promise<void>}) {
  const [notes,setNotes]=useState(warranty.publicInstallerNotes || "");
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState("");
  const [number,setNumber]=useState(warranty.lookupNumber || "");
  useEffect(()=>{setNumber(warranty.lookupNumber || "");setNotes(warranty.publicInstallerNotes || "");},[warranty.lookupNumber,warranty.publicInstallerNotes]);
  async function publish(event:React.FormEvent) {
    event.preventDefault();setSaving(true);setMessage("");
    try {
      const response=await fetch(`/api/warranties/${warranty.id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({publicInstallerNotes:notes})});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error || "Could not update lookup.");
      setNumber(data.lookupNumber);setMessage("Customer lookup saved.");await onUpdated();
    } catch(error) {setMessage(error instanceof Error?error.message:"Could not save lookup.");}
    finally {setSaving(false);}
  }
  return <div className="mt-4 border-t border-white/10 pt-4">
    <p className="text-xs font-semibold uppercase tracking-wide text-white/60">Customer lookup ID</p>
    {number?<LookupNumber number={number}/>:<p className="mt-2 text-sm text-white/50">No lookup ID yet. Generate one below.</p>}
    <details className="mt-3">
      <summary className="cursor-pointer text-sm text-[#d6b779]">{number?"Edit customer-visible installation notes":"Generate ID & add customer-visible notes"}</summary>
      <form onSubmit={publish} className="mt-3 space-y-3">
        <textarea aria-label="Customer-visible installer notes" value={notes} onChange={event=>setNotes(event.target.value)} maxLength={8000} className={input+" min-h-24"} placeholder="Notes for the customer" />
        <p className="text-xs text-white/50">Only these notes are shared with anyone who has the ID. Existing private notes are not published.</p>
        <button disabled={saving} className="rounded-xl bg-[#d6b779] px-4 py-2 text-sm font-semibold text-black disabled:opacity-50">{saving?"Saving…":number?"Save public notes":"Generate lookup ID"}</button>
      </form>
    </details>
    {message && <p role="status" className="mt-2 text-sm text-white/70">{message}</p>}
  </div>;
}
