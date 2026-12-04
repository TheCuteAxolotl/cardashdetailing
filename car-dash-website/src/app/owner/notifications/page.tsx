"use client";
import OwnerAlertsPanel from "@/components/OwnerAlertsPanel";

import { useCallback, useEffect, useState } from "react";
import { PreferenceBadge, type ChannelInfo } from "@/components/NotificationChannelPicker";

type Row = {
  id: string; type: string; typeLabel: string; channel: "sms" | "email"; status: string; reason: string | null; reasonText: string; delivery?: string | null; deliveryDetail?: string | null;
  recipient: string | null; customerName: string | null; bookingId: string | null; manual: boolean; attempts: number;
  createdAt: string; sentAt: string | null; updatedAt: string;
};
type Data = {
  rows: Row[];
  counts: { sent: number; failed: number; skipped: number; pending: number };
  optedOut: { phone: string; createdAt: string; source: string }[];
  invalid: { customerName: string | null; recipient: string | null; reasonText: string; channel: string; createdAt: string }[];
  upcoming: { id: string; customerName: string; preferredDate: string; preferredTime: string; serviceName: string }[];
  types: { value: string; label: string }[];
};
type Contact = {
  channels: ChannelInfo & { consent: { state: string; at: string | null; source: string | null; disclosureVersion: string | null; optOutAt: string | null } };
  lastSms: string | null; lastEmail: string | null; failed: number;
  consentHistory: { action: string; source: string; disclosureVersion: string | null; createdAt: string; note: string | null; ip: string | null }[];
  history: { id: string; typeLabel: string; channel: string; status: string; reasonText: string; createdAt: string; manual: boolean }[];
};

const field = "rounded-xl border border-white/15 bg-[#1f1f1f] px-3 py-2.5 text-sm text-white outline-none focus:border-[#d6b779]";
const when = (value: string | null) => value ? new Date(value).toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
const SOURCE: Record<string, string> = {
  website_quote_form: "Website quote form", website_booking_form: "Website booking form", preference_link: "Customer preference link",
  sms_stop_keyword: "Replied STOP", sms_start_keyword: "Replied START", provider_unsubscribed: "Carrier reported unsubscribed",
  manual_verbal_opt_in: "Customer verbal permission (staff recorded)", owner_recorded_opt_out: "Owner recorded opt-out", legacy_booking_record: "Older website booking (before consent log)",
};
const STATE: Record<string, string> = { opted_in: "Opted in", opted_out: "Opted out", not_selected: "Didn't select texts", unknown: "No record" };
const ACTION: Record<string, string> = { opt_in: "Opted in", opt_out: "Opted out", not_selected: "Didn't select texts" };
const STATUS_STYLE: Record<string, string> = {
  sent: "bg-emerald-400/15 text-emerald-200", failed: "bg-red-400/15 text-red-200", skipped: "bg-white/10 text-white/60", sending: "bg-amber-400/15 text-amber-200",
};

export default function OwnerNotificationsPage() {
  const [data, setData] = useState<Data | null>(null);
  const [filters, setFilters] = useState({ q: "", type: "", channel: "", status: "", from: "", to: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [lookup, setLookup] = useState("");
  const [contact, setContact] = useState<Contact | null>(null);
  const [contactError, setContactError] = useState("");

  const load = useCallback(async () => {
    setError("");
    const params = new URLSearchParams((Object.entries(filters) as [string, string][]).filter(([, v]) => v));
    const r = await fetch(`/api/owner/customer-notifications?${params}`, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setError(d.error || "Couldn't load notifications."); return; }
    setData(d);
  }, [filters]);
  useEffect(() => { void load(); }, [load]);

  async function retry(id: string) {
    setBusy(id);
    const r = await fetch("/api/owner/customer-notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "retry", id }) });
    const d = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) setError(d.error || "Retry failed."); else void load();
  }

  async function openContact(value: string) {
    setContactError(""); setContact(null);
    const v = value.trim(); if (!v) return;
    const param = v.includes("@") ? `email=${encodeURIComponent(v)}` : `phone=${encodeURIComponent(v)}`;
    const r = await fetch(`/api/owner/customer-notifications/contact?${param}`, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) setContactError(d.error || "Couldn't load that customer."); else { setContact(d); setLookup(v); }
  }

  async function contactAction(action: "record_opt_out" | "unsuppress_email") {
    if (!contact) return;
    let note = "";
    if (action === "record_opt_out") {
      note = window.prompt("How did the customer ask to stop texts? (e.g. 'Asked by phone call on Dec 3')")?.trim() || "";
      if (!note) return;
    } else if (!window.confirm("Only unpause after the customer confirms this email address is correct. Continue?")) return;
    const r = await fetch("/api/owner/customer-notifications", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, phone: contact.channels.phone, email: contact.channels.email, note }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) setContactError(d.error || "Couldn't save."); else void openContact(lookup);
  }

  return (
    <main className="cd-notify min-h-screen px-4 py-6 text-white sm:px-7">
      <div className="mx-auto max-w-7xl space-y-5">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Notifications & consent</h1>
          <p className="mt-1.5 text-sm text-white/60">Every confirmation, reminder, invoice and receipt sent to customers, by text and email — and who has agreed to texts.</p>
        </header>

        <OwnerAlertsPanel />

        {data && (
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Last 30 days">
            {([["Sent", data.counts.sent, "text-emerald-200"], ["Failed", data.counts.failed, "text-red-200"], ["Pending", data.counts.pending, "text-amber-200"], ["Not sent (no consent/contact)", data.counts.skipped, "text-white/70"]] as const).map(([label, n, tone]) => (
              <div key={label} className="rounded-2xl border border-white/12 bg-[#1b1b1a] p-4">
                <p className="text-xs text-white/55">{label} · 30 days</p>
                <p className={`mt-1 text-2xl font-semibold ${tone}`}>{n}</p>
              </div>
            ))}
          </section>
        )}

        <section className="rounded-2xl border border-white/12 bg-[#1b1b1a] p-4 sm:p-5" aria-labelledby="lookup-title">
          <h2 id="lookup-title" className="text-lg font-semibold">Customer communication preferences</h2>
          <form onSubmit={(e) => { e.preventDefault(); void openContact(lookup); }} className="mt-3 flex flex-wrap gap-2">
            <input value={lookup} onChange={(e) => setLookup(e.target.value)} placeholder="Phone number or email" aria-label="Customer phone or email" className={`${field} min-w-0 flex-1`} />
            <button className="rounded-xl bg-[#d6b779] px-4 py-2.5 text-sm font-bold text-[#171411]">Look up</button>
          </form>
          {contactError && <p role="alert" className="mt-3 text-sm text-red-200">{contactError}</p>}
          {contact && (
            <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
              <div className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-base font-semibold">{contact.channels.customerName}</p>
                  <PreferenceBadge preference={contact.channels.preference} />
                </div>
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-white/80">
                  <dt className="text-white/50">Phone</dt><dd>{contact.channels.phone || "—"}</dd>
                  <dt className="text-white/50">Email</dt><dd className="break-all">{contact.channels.email || "—"}</dd>
                  <dt className="text-white/50">SMS consent</dt><dd>{STATE[contact.channels.consent.state] || "No record"}</dd>
                  <dt className="text-white/50">Consent date</dt><dd>{when(contact.channels.consent.at)}</dd>
                  <dt className="text-white/50">Source</dt><dd>{SOURCE[contact.channels.consent.source || ""] || contact.channels.consent.source || "—"}</dd>
                  <dt className="text-white/50">Disclosure</dt><dd>{contact.channels.consent.disclosureVersion || "—"}</dd>
                  <dt className="text-white/50">Opt-out date</dt><dd>{when(contact.channels.consent.optOutAt)}</dd>
                  <dt className="text-white/50">Last text</dt><dd>{when(contact.lastSms)}</dd>
                  <dt className="text-white/50">Last email</dt><dd>{when(contact.lastEmail)}</dd>
                  <dt className="text-white/50">Failed sends</dt><dd>{contact.failed}</dd>
                  <dt className="text-white/50">Email status</dt><dd>{contact.channels.email_.available ? "OK" : contact.channels.email_.reason}</dd>
                </dl>
                <div className="mt-4 flex flex-wrap gap-2">
                  {contact.channels.phone && contact.channels.consent.state !== "opted_out" && <button type="button" onClick={() => void contactAction("record_opt_out")} className="rounded-lg border border-red-400/30 px-3 py-2 text-xs font-semibold text-red-200">Record opt-out request</button>}
                  {contact.channels.email_.reason.includes("bounced") && <button type="button" onClick={() => void contactAction("unsuppress_email")} className="rounded-lg border border-white/20 px-3 py-2 text-xs font-semibold text-white/80">Unpause email</button>}
                </div>
                <p className="mt-3 text-xs leading-5 text-white/45">Texting can only be turned on by the customer (website form, the preference link in their emails, or replying START). Staff can't mark anyone as opted in.</p>
              </div>
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-white/80">Consent history</h3>
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {contact.consentHistory.length ? contact.consentHistory.map((c, i) => (
                      <li key={i} className="rounded-lg bg-white/[.04] px-3 py-2"><strong className="text-white/90">{ACTION[c.action] || c.action}</strong> · {SOURCE[c.source] || c.source} · {when(c.createdAt)}{c.disclosureVersion ? ` · ${c.disclosureVersion}` : ""}{c.note ? <span className="block text-white/50">{c.note}</span> : null}</li>
                    )) : <li className="text-white/50">No consent events recorded yet.</li>}
                  </ul>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white/80">Communication history</h3>
                  <ul className="mt-2 max-h-72 space-y-1.5 overflow-y-auto text-xs">
                    {contact.history.length ? contact.history.map((h) => (
                      <li key={h.id} className="flex items-center justify-between gap-2 rounded-lg bg-white/[.04] px-3 py-2">
                        <span>{h.typeLabel} · {h.channel === "sms" ? "Text" : "Email"} · {when(h.createdAt)}{h.reasonText ? <span className="block text-white/50">{h.reasonText}</span> : null}</span>
                        <span className={`rounded-full px-2 py-0.5 ${STATUS_STYLE[h.status] || ""}`}>{h.status}</span>
                      </li>
                    )) : <li className="text-white/50">Nothing sent yet.</li>}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-white/12 bg-[#1b1b1a] p-4 sm:p-5" aria-labelledby="log-title">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="log-title" className="text-lg font-semibold">Delivery log</h2>
            <button type="button" onClick={() => void load()} className="text-xs font-semibold text-[#d6b779]">Refresh</button>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <input value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} placeholder="Customer, phone or email" aria-label="Search" className={`${field} sm:col-span-3 lg:col-span-2`} />
            <select value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value })} aria-label="Type" className={field}>
              <option value="">All types</option>{data?.types.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <select value={filters.channel} onChange={(e) => setFilters({ ...filters, channel: e.target.value })} aria-label="Channel" className={field}>
              <option value="">Text & email</option><option value="sms">Text</option><option value="email">Email</option>
            </select>
            <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} aria-label="Status" className={field}>
              <option value="">Any status</option><option value="attention">Needs attention</option><option value="sent">Sent</option><option value="failed">Failed</option><option value="sending">Pending</option><option value="skipped">Not sent</option>
            </select>
            <div className="flex gap-2">
              <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} aria-label="From" className={`${field} min-w-0 flex-1`} />
              <input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} aria-label="To" className={`${field} min-w-0 flex-1`} />
            </div>
          </div>
          {error && <p role="alert" className="mt-3 rounded-xl border border-red-400/25 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
          <ul className="mt-4 divide-y divide-white/8">
            {data && !data.rows.length && <li className="py-8 text-center text-sm text-white/50">Nothing matches these filters.</li>}
            {data?.rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm">
                {(() => {
                  // Emails show the provider-reported state; texts show the send result.
                  const label = r.channel === "email" && r.delivery ? r.delivery
                    : r.status === "sending" ? "pending" : r.status === "skipped" ? "not sent" : r.status;
                  const tones: Record<string, string> = { delivered: STATUS_STYLE.sent, sent: "bg-sky-400/15 text-sky-200", pending: STATUS_STYLE.sending, bounced: STATUS_STYLE.failed, failed: STATUS_STYLE.failed };
                  const tone = tones[label] || STATUS_STYLE[r.status] || "";
                  return <span title={r.deliveryDetail || ""} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${tone}`}>{label}</span>;
                })()}
                <span className="min-w-0 flex-1">
                  <button type="button" onClick={() => r.recipient && void openContact(r.recipient)} className="font-semibold text-white hover:text-[#d6b779]">{r.customerName || r.recipient || "Customer"}</button>
                  <span className="text-white/60"> · {r.typeLabel} · {r.channel === "sms" ? "Text" : "Email"}{r.manual ? " · sent by staff" : ""}</span>
                  {r.reasonText && <span className="block text-xs text-white/50">{r.reasonText}{r.attempts > 1 ? ` · ${r.attempts} attempts` : ""}</span>}
                </span>
                <span className="text-xs text-white/50">{when(r.createdAt)}</span>
                {r.status === "failed" && <button type="button" disabled={busy === r.id} onClick={() => void retry(r.id)} className="rounded-lg border border-[#d6b779]/40 px-3 py-1.5 text-xs font-semibold text-[#ead09b] disabled:opacity-40">{busy === r.id ? "Retrying…" : "Retry"}</button>}
              </li>
            ))}
          </ul>
        </section>

        {data && (
          <div className="grid gap-5 lg:grid-cols-3">
            <section className="rounded-2xl border border-white/12 bg-[#1b1b1a] p-4">
              <h2 className="text-base font-semibold">Upcoming automatic reminders</h2>
              <p className="mt-1 text-xs text-white/50">Sent about 2 hours before each confirmed appointment.</p>
              <ul className="mt-3 space-y-1.5 text-sm">
                {data.upcoming.length ? data.upcoming.map((b) => <li key={b.id} className="rounded-lg bg-white/[.04] px-3 py-2">{b.customerName} · {b.preferredDate} {b.preferredTime}<span className="block text-xs text-white/50">{b.serviceName}</span></li>) : <li className="text-white/50">None in the next 2 days.</li>}
              </ul>
            </section>
            <section className="rounded-2xl border border-white/12 bg-[#1b1b1a] p-4">
              <h2 className="text-base font-semibold">Opted out of texts</h2>
              <ul className="mt-3 space-y-1.5 text-sm">
                {data.optedOut.length ? data.optedOut.map((o) => <li key={o.phone}><button type="button" onClick={() => void openContact(o.phone)} className="w-full rounded-lg bg-white/[.04] px-3 py-2 text-left">{o.phone}<span className="block text-xs text-white/50">{SOURCE[o.source] || o.source} · {when(o.createdAt)}</span></button></li>) : <li className="text-white/50">No one has opted out.</li>}
              </ul>
            </section>
            <section className="rounded-2xl border border-white/12 bg-[#1b1b1a] p-4">
              <h2 className="text-base font-semibold">Invalid or bouncing contact info</h2>
              <ul className="mt-3 space-y-1.5 text-sm">
                {data.invalid.length ? data.invalid.map((v, i) => <li key={i} className="rounded-lg bg-white/[.04] px-3 py-2">{v.customerName || v.recipient || "Customer"}<span className="block text-xs text-white/50">{v.reasonText} · {when(v.createdAt)}</span></li>) : <li className="text-white/50">All contact info looks good.</li>}
              </ul>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
