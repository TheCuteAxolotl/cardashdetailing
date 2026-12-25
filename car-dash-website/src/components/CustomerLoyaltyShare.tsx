"use client";

import { useState } from "react";

type Portal = { url: string; path: string; qr: string };
const button = "rounded-full border border-white/20 px-4 py-2.5 text-sm disabled:opacity-40";

export default function CustomerLoyaltyShare({ cardId }: { cardId: string }) {
  const [portal, setPortal] = useState<Portal | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  async function issue(rotate = false) {
    if (busy || (rotate && !window.confirm("Replace this customer's QR code? Their old link will stop working."))) return;
    setBusy(true); setStatus("");
    try {
      const response = await fetch("/api/owner/loyalty/portal", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardId, rotate }), cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not prepare the digital card.");
      setPortal(data);
      if (rotate) setStatus("A new QR code is ready. Share the new link with your customer.");
    } catch (error) { setStatus(error instanceof Error ? error.message : "Could not prepare the digital card."); }
    finally { setBusy(false); }
  }
  async function copy() {
    if (!portal) return;
    try { await navigator.clipboard.writeText(portal.url); setStatus("Customer link copied."); }
    catch { setStatus("Could not copy automatically. You can select and copy the link below."); }
  }
  async function share() {
    if (!portal) return;
    if (typeof navigator.share !== "function") return copy();
    try { await navigator.share({ title: "Car Dash Rewards", text: "Your Car Dash loyalty card", url: portal.url }); }
    catch (error) { if (!(error instanceof Error && error.name === "AbortError")) setStatus("Sharing was unavailable. Use Copy link instead."); }
  }
  return <section className="my-6 rounded-xl border border-[#d6b779]/30 bg-[#111] p-4">
    <h3 className="text-lg font-semibold text-[#d6b779]">Customer digital card</h3>
    <p className="mt-2 text-sm text-white/65">One private QR code per customer. Each matched vehicle has its own visits and rewards. Only share the link with the customer.</p>
    {!portal ? <button type="button" disabled={busy} onClick={() => void issue()} className="mt-4 rounded-full bg-[#d6b779] px-5 py-3 text-sm font-bold text-black disabled:opacity-40">{busy ? "Preparing…" : "Get customer QR code"}</button> : <>
      {/* QR is generated locally by the existing qrcode dependency; no external tracking. */}
      <img src={portal.qr} width={216} height={216} alt="Customer's private loyalty access QR code" className="mx-auto my-4 rounded-xl bg-white"/>
      <input aria-label="Private customer loyalty link" readOnly value={portal.url} onFocus={e => e.currentTarget.select()} className="w-full rounded-lg border border-white/20 bg-black/30 p-3 text-xs text-white"/>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => void copy()}>Copy link</button>
        <button type="button" className={button} onClick={() => void share()}>Share card</button>
        <a href={portal.path} target="_blank" rel="noreferrer" className={button}>Open card</a>
        <button type="button" disabled={busy} className={button} onClick={() => void issue(true)}>{busy ? "Working…" : "Reset QR code"}</button>
      </div>
    </>}
    {status && <p role="status" className="mt-3 text-sm text-[#d6b779]">{status}</p>}
  </section>;
}
