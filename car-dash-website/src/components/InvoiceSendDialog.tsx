"use client";

import { useEffect, useMemo, useState } from "react";
import NotificationChannelPicker, { defaultChannels, type Channel, type ChannelInfo } from "@/components/NotificationChannelPicker";

/** Pick how to send an invoice (email and/or text) with eligibility shown first. */
export default function InvoiceSendDialog({ invoiceId, invoiceNumber, onClose, onSent }: {
  invoiceId: string; invoiceNumber: string; onClose: () => void; onSent: (message: string) => void;
}) {
  const [info, setInfo] = useState<ChannelInfo | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestId = useMemo(() => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`, []);

  useEffect(() => {
    fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/sms`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "Couldn't load contact options."); return d; })
      .then((d) => { setInfo(d.channels); setChannels(defaultChannels(d.channels)); })
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load contact options."));
  }, [invoiceId]);

  async function send() {
    setBusy(true); setError("");
    try {
      const r = await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/sms`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channels, requestId }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Couldn't send.");
      onSent(`${d.receipt ? "PAID receipt" : `Invoice ${invoiceNumber}`} ${d.message ? d.message.toLowerCase() : "sent."}`);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't send.");
    } finally { setBusy(false); }
  }

  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="invoice-send-heading">
      <button type="button" aria-label="Close" onClick={onClose} className="fixed inset-0 cursor-default" />
      <section className="relative z-10 w-full max-w-lg rounded-t-3xl border border-white/15 bg-[#161616] p-5 text-white shadow-2xl sm:rounded-3xl sm:p-6">
        <h2 id="invoice-send-heading" className="text-xl font-semibold">Send {invoiceNumber}</h2>
        <div className="mt-4">{info ? <NotificationChannelPicker info={info} value={channels} onChange={setChannels} /> : !error && <p className="text-sm text-white/60">Checking how this customer can be reached…</p>}</div>
        {error && <p role="alert" className="mt-4 rounded-xl border border-red-400/25 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
        <div className="mt-5 flex gap-3">
          <button type="button" onClick={send} disabled={busy || !channels.length} className="rounded-xl bg-[#d6b779] px-5 py-3 text-sm font-bold text-[#171411] disabled:opacity-40">{busy ? "Sending…" : "Send"}</button>
          <button type="button" onClick={onClose} className="rounded-xl border border-white/15 px-5 py-3 text-sm font-semibold text-white/70">Cancel</button>
        </div>
      </section>
    </div>
  );
}
