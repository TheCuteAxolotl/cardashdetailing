"use client";
import { useCallback, useEffect, useState } from "react";

type Alert = {
  id: string; kind: string; title: string; detail: string | null; customerName: string | null; bookingId: string | null;
  status: "open" | "dismissed" | "contacted" | "resolved"; occurrences: number; firstAt: string; lastAt: string;
  resolvedAt: string | null; resolvedBy: string | null; resolution: string | null;
};

const when = (v: string | null) => (v ? new Date(v).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const STATUS: Record<string, string> = { dismissed: "Dismissed", contacted: "Contacted", resolved: "Booking canceled" };

/** Alerts that need the owner (each was posted to Discord once). Handled alerts never come back. */
export default function OwnerAlertsPanel() {
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/owner/alerts${showAll ? "?scope=all" : ""}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load alerts.");
      setAlerts(data.alerts); setError("");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not load alerts."); }
  }, [showAll]);
  useEffect(() => { void load(); }, [load]);

  async function act(id: string, action: "dismiss" | "contacted") {
    setBusy(id + action); setError("");
    try {
      const response = await fetch("/api/owner/alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok && response.status !== 409) throw new Error(data.error || "Could not update the alert.");
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update the alert."); }
    finally { setBusy(null); }
  }

  const open = (alerts || []).filter((a) => a.status === "open");
  return (
    <section className="rounded-2xl border border-amber-300/25 bg-[#1f1c15] p-4 sm:p-5" aria-labelledby="alerts-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="alerts-title" className="text-lg font-semibold">Needs attention {open.length ? <span className="ml-1 rounded-full bg-amber-300/20 px-2 py-0.5 text-sm text-amber-100">{open.length}</span> : null}</h2>
          <p className="mt-1 text-xs text-white/50">Each alert is sent to Discord once. Dismiss it or mark the customer as contacted and it won't come back.</p>
        </div>
        <button type="button" onClick={() => setShowAll((v) => !v)} className="rounded-full border border-white/15 px-3 py-1.5 text-xs font-semibold text-white/70">{showAll ? "Show open only" : "Show handled too"}</button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-200">{error}</p>}
      {alerts && !alerts.length && <p className="mt-4 text-sm text-white/55">Nothing needs your attention.</p>}
      <ul className="mt-3 space-y-2">
        {(alerts || []).map((a) => (
          <li key={a.id} className={`rounded-xl border p-3 ${a.status === "open" ? "border-amber-300/25 bg-black/20" : "border-white/10 bg-black/10 opacity-70"}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold">{a.title}</p>
                {a.detail && <p className="mt-0.5 text-sm text-white/60">{a.detail}</p>}
                <p className="mt-1 text-xs text-white/45">
                  {when(a.firstAt)}{a.occurrences > 1 ? ` · came up ${a.occurrences}× (Discord alerted once)` : ""}
                  {a.status !== "open" && ` · ${STATUS[a.status]}${a.resolvedBy ? ` by ${a.resolvedBy}` : ""} ${when(a.resolvedAt)}`}
                </p>
              </div>
              {a.status === "open" && (
                <div className="flex shrink-0 gap-2">
                  <button type="button" disabled={!!busy} onClick={() => act(a.id, "contacted")} className="rounded-full bg-emerald-400/90 px-3 py-1.5 text-xs font-bold text-black disabled:opacity-50">Mark as contacted</button>
                  <button type="button" disabled={!!busy} onClick={() => act(a.id, "dismiss")} className="rounded-full border border-white/20 px-3 py-1.5 text-xs font-semibold text-white/75 disabled:opacity-50">Dismiss</button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
