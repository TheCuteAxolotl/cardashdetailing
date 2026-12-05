"use client";

import { useState } from "react";
import SmsConsentField, { SMS_DISCLOSURE_VERSION } from "@/components/SmsConsentField";

export type ChatSmsPreference = { phone: string | null; state: string; canEnable: boolean };

export default function ChatSmsOptIn({ endpoint, preference, onSaved }: {
  endpoint: string; preference?: ChatSmsPreference | null; onSaved: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  if (!preference || !preference.phone) return null;
  async function enable() {
    if (!agree || busy) return;
    setBusy(true); setError("");
    try {
      const r = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "enableSmsUpdates", agree: true, disclosureVersion: SMS_DISCLOSURE_VERSION }) });
      const result = await r.json().catch(() => ({}));
      if (!r.ok || result.smsPreference?.state !== "opted_in") throw Error(result.error || "Could not enable text updates.");
      setSaved(true); setExpanded(false); setAgree(false); onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not enable text updates. Try again."); }
    finally { setBusy(false); }
  }
  const enabled = preference.state === "opted_in";
  return <section aria-label="Text message preferences" className="mt-4 rounded-2xl border border-[#d6b779]/30 bg-[#d6b779]/[.06] p-4 text-sm">
    <p className="font-semibold text-[#d6b779]">{enabled ? "✓ Text updates enabled" : "Get notified by text"}</p>
    {enabled ? <p role="status" className="mt-1 text-xs leading-5 text-white/70">{saved ? "You're subscribed! " : ""}New replies and service updates can now be sent to {preference.phone}. Email updates continue. Reply STOP anytime.</p>
      : preference.state === "opted_out" ? <p className="mt-1 text-xs leading-5 text-white/65">Text updates are off. If you previously replied STOP, reply START to the Car Dash Detailing business number to resubscribe. You'll still receive email updates.</p>
      : preference.canEnable && <>
        <p className="mt-1 text-xs leading-5 text-white/70">Get new replies and appointment updates on your phone ({preference.phone}), in addition to email. Completely optional.</p>
        {!expanded ? <button type="button" onClick={() => setExpanded(true)} className="mt-3 min-h-11 rounded-full bg-[#d6b779] px-5 py-2.5 font-semibold text-[#17140f]">Enable text notifications</button> :
          <div className="mt-3 space-y-3">
            <SmsConsentField checked={agree} onChange={setAgree} />
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={!agree || busy} onClick={() => void enable()} className="min-h-11 rounded-full bg-[#d6b779] px-5 py-2.5 font-semibold text-[#17140f] disabled:opacity-40">{busy ? "Saving…" : "Turn on text updates"}</button>
              <button type="button" disabled={busy} onClick={() => { setExpanded(false); setAgree(false); setError(""); }} className="min-h-11 rounded-full border border-white/20 px-4 py-2.5 text-white/75">Keep email only</button>
            </div>
          </div>}
        {error && <p role="alert" className="mt-2 text-xs text-red-200">{error}</p>}
      </>}
  </section>;
}
