"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import SmsConsentField, { SMS_DISCLOSURE_VERSION } from "@/components/SmsConsentField";

type Prefs = { phone: string | null; hasPhone: boolean; email: string | null; state: string; since: string | null };

export default function PreferencesClient() {
  const token = useSearchParams().get("token");
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/preferences${token ? `?token=${encodeURIComponent(token)}` : ""}`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "Couldn't load your preferences."); return d; })
      .then(setPrefs).catch((e) => setError(e instanceof Error ? e.message : "Couldn't load your preferences."));
  }, [token]);

  async function save(sms: boolean) {
    setBusy(true); setError(""); setDone("");
    try {
      const r = await fetch("/api/preferences", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, sms, agree, disclosureVersion: SMS_DISCLOSURE_VERSION }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Couldn't save.");
      setPrefs((p) => p ? { ...p, state: d.state } : p);
      setDone(sms ? "You're set to receive text updates. Reply STOP anytime to stop." : "Texts are turned off. You'll still get important updates by email.");
      setAgree(false);
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save."); }
    finally { setBusy(false); }
  }

  if (error && !prefs) return <p role="alert" className="mt-8 rounded-xl border border-red-400/25 bg-red-400/10 p-4 text-sm text-red-100">{error}</p>;
  if (!prefs) return <p className="mt-8 text-sm text-white/55">Loading…</p>;
  const on = prefs.state === "opted_in";

  return (
    <div className="mt-8 space-y-5">
      <div className="rounded-2xl border border-white/12 bg-white/[.03] p-5 text-sm">
        <p className="text-white/55">Phone</p><p className="mt-0.5 font-semibold">{prefs.phone || "No phone on file"}</p>
        <p className="mt-3 text-white/55">Email</p><p className="mt-0.5 font-semibold break-all">{prefs.email || "No email on file"}</p>
        <p className="mt-3 text-white/55">Text messages</p>
        <p className={`mt-0.5 font-semibold ${on ? "text-emerald-300" : "text-white/80"}`}>{on ? "On" : prefs.state === "opted_out" ? "Off (you opted out)" : "Off"}</p>
      </div>
      {prefs.hasPhone && (on ? (
        <button type="button" disabled={busy} onClick={() => void save(false)} className="w-full rounded-full border border-white/25 px-6 py-3.5 font-semibold text-white disabled:opacity-50">Stop text messages</button>
      ) : (
        <>
          <SmsConsentField checked={agree} onChange={setAgree} />
          <button type="button" disabled={busy || !agree} onClick={() => void save(true)} className="w-full rounded-full bg-[#d6b779] px-6 py-3.5 font-semibold text-[#171411] disabled:opacity-40">Turn on text updates</button>
        </>
      ))}
      {error && <p role="alert" className="text-sm text-red-200">{error}</p>}
      {done && <p role="status" className="rounded-xl border border-emerald-400/25 bg-emerald-400/10 p-3 text-sm text-emerald-100">{done}</p>}
    </div>
  );
}
