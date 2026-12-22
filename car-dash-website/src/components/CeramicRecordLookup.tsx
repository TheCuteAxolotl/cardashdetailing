"use client";
import { useState, type FormEvent } from "react";
import styles from "./CeramicRecordLookup.module.css";
type ServiceResult = { kind: "service"; number: string; serviceDate: string | null; vehicle: string; services: string[] };
type CeramicResult = { kind: "ceramic"; number: string; vehicle: string; coatingName: string; durationYears: number; installedAt: string; expiresAt: string; status: string; installerNotes: string };
type Result = ServiceResult | CeramicResult;
const formatDate = (value: string) => {
  const date = new Date(value.slice(0,10)+"T12:00:00Z");
  return Number.isNaN(date.getTime()) ? "Not recorded" : new Intl.DateTimeFormat("en-US",{month:"long",day:"numeric",year:"numeric",timeZone:"UTC"}).format(date);
};
export default function CeramicRecordLookup({ ceramicOnly = false }: { ceramicOnly?: boolean }) {
  const [number, setNumber] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function lookup(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setResult(null); setError("");
    const submittedNumber = ceramicOnly ? number.trim().replace(/[\s-]/g, "") : number;
    if (ceramicOnly && !/^[1-9][0-9]{19}$/.test(submittedNumber)) { setError("Enter the full 20-digit ceramic warranty ID from your aftercare sheet."); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/service-lookup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ number: submittedNumber }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to look up service.");
      if (ceramicOnly && data.kind !== "ceramic") throw new Error("This number is not a ceramic coating record.");
      setResult(data);
    } catch (error) { setError(error instanceof Error ? error.message : "Please try again."); }
    finally { setBusy(false); }
  }
  return <main className={styles.page}>
    <div className="mx-auto max-w-3xl px-5 py-10 sm:py-16">
    <a href="/" className={styles.brand}><img src="/favicon.png" alt="" width="38" height="38" className="rounded-md"/><span>CAR DASH DETAILING</span></a>
    <p className={`${styles.gold} mt-12 text-xs font-semibold uppercase tracking-[.22em]`}>{ceramicOnly ? "Ceramic coating" : "Service verification"}</p>
    <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">{ceramicOnly ? "Look up your ceramic warranty" : "Verify your service or ceramic coating"}</h1>
    <p className={`${styles.muted} mt-4 leading-7`}>{ceramicOnly ? "Enter the 20-digit ID on your ceramic coating aftercare sheet to view your installation record, protection period and installer notes. No account required." : "Enter the booking or invoice number on your receipt, or the 20-digit ceramic warranty ID on your aftercare sheet. No account is required."}</p>
    <form onSubmit={lookup} className={`${styles.panel} mt-8 space-y-4 rounded-2xl border p-5 sm:p-7`}>
      <label htmlFor="booking-number" className="block text-sm font-semibold">{ceramicOnly ? "Ceramic warranty ID" : "Booking, invoice or ceramic warranty ID"}</label>
      <input id="booking-number" value={number} onChange={event => setNumber(event.target.value)} required maxLength={ceramicOnly ? 40 : 80} inputMode={ceramicOnly ? "numeric" : "text"} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder={ceramicOnly ? "00000-00000-00000-00000" : "CD-… or 20-digit ceramic ID"} aria-describedby="lookup-help" className={`${styles.input} w-full rounded-xl border px-4 py-4 font-mono`} />
      <p id="lookup-help" className={`${styles.muted} text-sm`}>{ceramicOnly ? "Numbers can be entered with or without hyphens." : "Use the number printed on your Car Dash documents."}</p>
      <button disabled={busy} className={`${styles.button} w-full rounded-xl px-6 py-4 font-semibold disabled:opacity-50 sm:w-auto`}>{busy ? "Looking up…" : ceramicOnly ? "Find my ceramic record" : "Verify record"}</button>
    </form>
    {error && <p role="alert" className={`${styles.error} mt-5 rounded-xl border p-4 text-sm`}>{error}</p>}
    <div aria-live="polite">{result?.kind === "service" && <section className={`${styles.panel} mt-8 rounded-2xl border p-5 sm:p-7`}>
      <p className={`${styles.gold} text-sm font-semibold`}>Verified · Service completed</p>
      <h2 className="mt-4 text-2xl">{result.vehicle || "Vehicle detail"}</h2>
      <p className="mt-3 break-all font-mono text-sm">{result.number}</p>
      <p className="mt-3">Service date: {result.serviceDate || "Not recorded"}</p>
      <h3 className="mt-6 font-semibold">Services performed</h3>
      <ul className={`${styles.muted} mt-3 list-disc space-y-3 pl-5`}>{result.services.map((service, i) => <li key={i}>{service}</li>)}</ul>
    </section>}
    {result?.kind === "ceramic" && <section className={`${styles.panel} mt-8 rounded-2xl border p-5 sm:p-7`}>
      <p className={`${styles.gold} text-sm font-semibold`}>Verified · Ceramic coating record</p>
      <h2 className="mt-4 text-2xl">{result.coatingName}</h2>
      <p className={`${styles.muted} mt-2`}>{result.vehicle || "Vehicle ceramic coating"}</p>
      <p className={`${styles.gold} mt-3 break-all font-mono text-sm`}>{result.number.match(/.{1,5}/g)?.join("-") || result.number}</p>
      <dl className="mt-6 grid gap-4 sm:grid-cols-2">
        <div><dt className={`${styles.muted} text-xs`}>Installation date</dt><dd className="mt-1 font-semibold">{formatDate(result.installedAt)}</dd></div>
        <div><dt className={`${styles.muted} text-xs`}>Recorded protection term</dt><dd className="mt-1 font-semibold">{result.durationYears} {result.durationYears===1?"year":"years"}</dd></div>
        <div><dt className={`${styles.muted} text-xs`}>Recorded end date</dt><dd className="mt-1 font-semibold">{formatDate(result.expiresAt)}</dd></div>
        <div><dt className={`${styles.muted} text-xs`}>Record status</dt><dd className="mt-1 capitalize font-semibold">{result.status === "active" && Date.parse(result.expiresAt+"T23:59:59Z")<Date.now()?"Recorded term ended":result.status}</dd></div>
      </dl>
      <div className={`${styles.rule} mt-6 border-t pt-5`}>
        <h3 className="font-semibold">Installer notes & aftercare</h3>
        <p className={`${styles.muted} mt-3 whitespace-pre-wrap break-words leading-7`}>{result.installerNotes || "No customer-facing installation notes have been added."}</p>
      </div>
      <p className={`${styles.muted} mt-6 text-xs leading-5`}>This verifies a Car Dash installation record. Manufacturer coverage and actual coating durability depend on the product, written warranty terms, registration and maintenance.</p>
      <a href="/maintenance" className={`${styles.secondary} mt-5 inline-block rounded-xl border px-4 py-3 text-sm font-semibold`}>Explore ceramic maintenance</a>
    </section>}</div>
    <div className={`${styles.muted} mt-8 flex flex-wrap items-center justify-between gap-4 text-sm`}><p>Need help? <a href="tel:+12243443451" className={`${styles.gold} underline`}>224-344-3451</a></p><a className={`${styles.gold} underline`} href={ceramicOnly ? "/service-lookup" : "/ceramic-warranty"}>{ceramicOnly ? "Verify a booking or invoice" : "Ceramic warranty lookup"}</a></div>
    </div>
  </main>;
}

