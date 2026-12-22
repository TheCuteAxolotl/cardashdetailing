"use client";
import { useState, type FormEvent } from "react";
type ServiceResult = { kind: "service"; number: string; serviceDate: string | null; vehicle: string; services: string[] };
type CeramicResult = { kind: "ceramic"; number: string; vehicle: string; coatingName: string; durationYears: number; installedAt: string; expiresAt: string; status: string; installerNotes: string };
type Result = ServiceResult | CeramicResult;
const formatDate = (value: string) => {
  const date = new Date(value.slice(0,10)+"T12:00:00Z");
  return Number.isNaN(date.getTime()) ? "Not recorded" : new Intl.DateTimeFormat("en-US",{month:"long",day:"numeric",year:"numeric",timeZone:"UTC"}).format(date);
};
export default function ServiceLookup() {
  const [number, setNumber] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function lookup(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setResult(null);
    try {
      const response = await fetch("/api/service-lookup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ number }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to look up service.");
      setResult(data);
    } catch (error) { setError(error instanceof Error ? error.message : "Please try again."); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto min-h-screen max-w-3xl px-5 py-16 text-white">
    <a href="/" className="text-sm text-[#d6b779]">CAR DASH DETAILING</a>
    <p className="mt-16 text-xs uppercase tracking-[.25em] text-[#d6b779]">Service verification</p>
    <h1 className="mt-4 text-4xl font-semibold">Verify your service or ceramic coating</h1>
    <p className="mt-5 leading-7 text-white/65">Enter the booking or invoice number on your receipt, or the 20-digit ceramic warranty ID on your aftercare sheet. No account is required.</p>
    <form onSubmit={lookup} className="mt-8 space-y-4">
      <label htmlFor="booking-number" className="block text-sm font-semibold">Booking, invoice or ceramic warranty ID</label>
      <input id="booking-number" value={number} onChange={event => setNumber(event.target.value)} required maxLength={80} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="CD-… or 20-digit ceramic ID" className="w-full rounded-xl border border-[#d6b779]/40 bg-white/5 px-4 py-4 font-mono text-white" />
      <button disabled={busy} className="rounded-xl bg-[#d6b779] px-6 py-4 font-semibold text-[#171411] disabled:opacity-50">{busy ? "Looking up…" : "Verify record"}</button>
    </form>
    {error && <p role="alert" className="mt-6 text-amber-200">{error}</p>}
    <div aria-live="polite">{result?.kind === "service" && <section className="mt-10 rounded-2xl border border-[#d6b779]/40 bg-white/5 p-6">
      <p className="text-sm font-semibold text-[#d6b779]">Verified · Service completed</p>
      <h2 className="mt-4 text-2xl">{result.vehicle || "Vehicle detail"}</h2>
      <p className="mt-3 break-all font-mono text-sm">{result.number}</p>
      <p className="mt-3">Service date: {result.serviceDate || "Not recorded"}</p>
      <h3 className="mt-6 font-semibold">Services performed</h3>
      <ul className="mt-3 list-disc space-y-3 pl-5 text-white/75">{result.services.map((service, i) => <li key={i}>{service}</li>)}</ul>
    </section>}
    {result?.kind === "ceramic" && <section className="mt-10 rounded-2xl border border-[#d6b779]/40 bg-white/5 p-6">
      <p className="text-sm font-semibold text-[#d6b779]">Verified · Ceramic coating record</p>
      <h2 className="mt-4 text-2xl">{result.coatingName}</h2>
      <p className="mt-2 text-white/65">{result.vehicle || "Vehicle ceramic coating"}</p>
      <p className="mt-3 break-all font-mono text-sm text-[#d6b779]">{result.number.match(/.{1,5}/g)?.join("-") || result.number}</p>
      <dl className="mt-6 grid gap-4 sm:grid-cols-2">
        <div><dt className="text-xs text-white/55">Installation date</dt><dd className="mt-1 font-semibold">{formatDate(result.installedAt)}</dd></div>
        <div><dt className="text-xs text-white/55">Recorded protection term</dt><dd className="mt-1 font-semibold">{result.durationYears} {result.durationYears===1?"year":"years"}</dd></div>
        <div><dt className="text-xs text-white/55">Recorded end date</dt><dd className="mt-1 font-semibold">{formatDate(result.expiresAt)}</dd></div>
        <div><dt className="text-xs text-white/55">Record status</dt><dd className="mt-1 capitalize font-semibold">{result.status === "active" && Date.parse(result.expiresAt+"T23:59:59Z")<Date.now()?"Recorded term ended":result.status}</dd></div>
      </dl>
      <div className="mt-6 border-t border-white/10 pt-5">
        <h3 className="font-semibold">Installer notes & aftercare</h3>
        <p className="mt-3 whitespace-pre-wrap break-words text-white/75">{result.installerNotes || "No customer-facing installation notes have been added."}</p>
      </div>
      <p className="mt-6 text-xs leading-5 text-white/55">This verifies a Car Dash installation record. Manufacturer coverage and actual coating durability depend on the product, written warranty terms, registration and maintenance.</p>
      <a href="/maintenance" className="mt-5 inline-block rounded-xl border border-[#d6b779]/40 px-4 py-3 text-sm font-semibold text-[#d6b779]">Explore ceramic maintenance</a>
    </section>}</div>
    <p className="mt-8 text-sm text-white/60">Need help? <a href="tel:+12243443451" className="text-[#d6b779] underline">224-344-3451</a></p>
  </main>;
}

