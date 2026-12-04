"use client";

import { useEffect, useMemo, useState } from "react";
import NotificationChannelPicker, { defaultChannels, type Channel, type ChannelInfo } from "@/components/NotificationChannelPicker";

type Props = {
  booking: { id: string; customerName: string };
  initialType?: string;
  onClose: () => void;
  onSent?: (message: string) => void;
};

/** One dialog for every manual booking notice: pick what, then how. */
export default function NotifyCustomerDialog({ booking, initialType = "detailer_on_the_way", onClose, onSent }: Props) {
  const [info, setInfo] = useState<ChannelInfo | null>(null);
  const [types, setTypes] = useState<{ type: string; label: string }[]>([]);
  const [type, setType] = useState(initialType);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [eta, setEta] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [verbal, setVerbal] = useState<{script: string; version: string} | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [showVerbal, setShowVerbal] = useState(false);
  const [recordedVerbal, setRecordedVerbal] = useState(false);
  const requestId = useMemo(() => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`, [type]);

  useEffect(() => {
    let alive = true;
    fetch(`/api/bookings/${encodeURIComponent(booking.id)}/notify`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "Couldn't load contact options."); return d; })
      .then((d) => { if (!alive) return; setInfo(d.channels); setTypes(d.types || []); setChannels(defaultChannels(d.channels)); setVerbal(d.verbal || null); setAgreed(false); setShowVerbal(false); setRecordedVerbal(false); })
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Couldn't load contact options."));
    return () => { alive = false; };
  }, [booking.id]);

  async function refreshContactOptions() {
    setRefreshing(true); setError("");
    try {
      const r = await fetch(`/api/bookings/${encodeURIComponent(booking.id)}/notify`, { cache: "no-store" });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "Couldn't refresh contact options.");
      setInfo(data.channels); setTypes(data.types || []); setChannels(defaultChannels(data.channels)); setVerbal(data.verbal || null); setAgreed(false); setShowVerbal(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't refresh contact options.");
    } finally { setRefreshing(false); }
  }

  async function recordPermission() {
    if (!info?.phone || !verbal || !agreed) return;
    setRefreshing(true); setError("");
    try {
      const response = await fetch(`/api/bookings/${encodeURIComponent(booking.id)}/notify`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "record_verbal_permission", phone: info.phone, agreed: true, version: verbal.version }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not record permission.");
      setInfo(data.channels); setChannels(defaultChannels(data.channels)); setVerbal(null);
      setRecordedVerbal(true); setAgreed(false); setShowVerbal(false);
      if (!data.channels.sms.available) setError(data.channels.sms.reason || "Text messaging is unavailable.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not record permission."); }
    finally { setRefreshing(false); }
  }

  const needsEta = type === "service_delay";
  const allowsEta = type === "detailer_on_the_way" || needsEta;

  async function send() {
    setBusy(true); setError("");
    try {
      const r = await fetch(`/api/bookings/${encodeURIComponent(booking.id)}/notify`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, channels, eta: allowsEta ? eta : "", requestId }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Couldn't send.");
      setDone(d.message || "Sent.");
      onSent?.(`${booking.customerName}: ${d.message || "Sent."}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't send.");
    } finally { setBusy(false); }
  }

  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="notify-heading">
      <button type="button" aria-label="Close" onClick={onClose} className="fixed inset-0 cursor-default" />
      <section className="relative z-10 max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/15 bg-[#161616] p-5 text-white shadow-2xl sm:rounded-3xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <h2 id="notify-heading" className="text-xl font-semibold">Notify customer</h2>
          <button type="button" onClick={onClose} className="rounded-lg border border-white/15 px-3 py-1.5 text-white/65" aria-label="Close">✕</button>
        </div>
        {!info && !error && <p className="mt-4 text-sm text-white/60">Checking how this customer can be reached…</p>}
        {info && (
          <div className="mt-4 grid gap-4">
            <label className="text-sm text-white/70">What to send
              <select value={type} onChange={(e) => { setType(e.target.value); setDone(""); }} className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#222] px-3 py-2.5 text-white">
                {types.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
              </select>
            </label>
            {allowsEta && (
              <label className="text-sm text-white/70">{needsEta ? "New arrival time (required)" : "Arrival time (optional)"}
                <input value={eta} onChange={(e) => setEta(e.target.value)} placeholder="e.g. 2:30 PM" className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#222] px-3 py-2.5 text-white" />
              </label>
            )}
            <NotificationChannelPicker info={info} value={channels} onChange={setChannels} />
            {recordedVerbal && info.sms.available && <p role="status" className="text-sm text-emerald-300">Permission recorded. SMS is now selected. Press Send to deliver the notification.</p>}
            {verbal && !info.sms.available && <div className="rounded-xl border border-[#d6b779]/60 bg-[#222] p-3 text-sm text-white">
              <button type="button" onClick={() => setShowVerbal(value => !value)} disabled={busy || refreshing} className="w-full rounded-lg bg-[#d6b779] px-3 py-2.5 font-semibold text-[#171411]">Record customer verbal permission</button>
              {showVerbal && <div className="mt-3 space-y-3">
                <p className="text-xs leading-5 text-white/80">Read to the customer: {verbal.script}</p>
                <label className="flex items-start gap-2 text-xs leading-5"><input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-[#d6b779]" />The customer personally agreed to the disclosure above.</label>
                <button type="button" onClick={() => void recordPermission()} disabled={!agreed || refreshing || busy} className="rounded-lg bg-[#d6b779] px-3 py-2 font-semibold text-[#171411] disabled:opacity-50">{refreshing ? "Saving…" : "Save permission & enable SMS"}</button>
              </div>}
            </div>}
            {!verbal && !info.sms.available && info.phone && ["No documented SMS consent", "Customer did not choose text messages", "Customer opted out of texts"].includes(info.sms.reason) && (
              <div className="rounded-xl border border-white/15 bg-[#222] p-3 text-sm text-white/80">
                <p className="font-semibold">Customer wants appointment texts?</p>
                <p className="mt-1 text-xs leading-5 text-white/65">If the customer wants to receive Car Dash Detailing service texts, ask them to send START from their own phone to your business texting number. Message frequency varies; message and data rates may apply. Reply STOP to opt out or HELP for help. Then refresh here. You can also call the customer to confirm the booking.</p>
                <button type="button" disabled={refreshing || busy} onClick={() => void refreshContactOptions()} className="mt-3 rounded-lg border border-[#d6b779]/60 px-3 py-2 text-xs font-semibold text-[#d6b779] disabled:opacity-50">{refreshing ? "Checking…" : "Refresh consent status"}</button>
              </div>
            )}
          </div>
        )}
        {error && <p role="alert" className="mt-4 rounded-xl border border-red-400/25 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
        {done && <p role="status" className="mt-4 rounded-xl border border-emerald-400/25 bg-emerald-400/10 p-3 text-sm text-emerald-200">{done}</p>}
        <div className="mt-5 flex flex-wrap gap-3">
          {info && !done && (
            <button type="button" onClick={send} disabled={busy || refreshing || !channels.length || (needsEta && !eta.trim())}
              className="rounded-xl bg-[#d6b779] px-5 py-3 text-sm font-bold text-[#171411] disabled:opacity-40">{busy ? "Sending…" : "Send"}</button>
          )}
          <button type="button" onClick={onClose} className="rounded-xl border border-white/15 px-5 py-3 text-sm font-semibold text-white/70">{done ? "Done" : "Cancel"}</button>
        </div>
      </section>
    </div>
  );
}
