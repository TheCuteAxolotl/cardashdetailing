"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import BookingDetailsEditor, { type EditableBooking } from "@/components/BookingDetailsEditor";
import type { OwnerScheduleTask } from "@/lib/owner-schedule";
import { StudioIcon, type StudioIconName } from "./icons";

type Activity = { id: string; kind: string; title: string; detail: string; href: string; time: string };
type Props = {
  owner: boolean;
  permissions: string[];
  recording: boolean;
  name: string;
  counts: Record<string, number>;
  onCreate: () => void;
  onShowDetails: () => void;
};

const TZ = "America/Chicago";
const chicagoDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const asDate = (day: string) => new Date(day + "T12:00:00");
const dayKey = (date: Date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
const shift = (day: string, amount: number) => { const date = asDate(day); date.setDate(date.getDate() + amount); return dayKey(date); };
const money = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
const minutesOf = (value?: string | null) => {
  const text = String(value || "").trim();
  const match = text.match(/^(\d{1,2}):(\d{2})\s*(am|pm)?/i);
  if (!match) return null;
  let hours = Number(match[1]);
  const suffix = match[3]?.toLowerCase();
  if (suffix === "pm" && hours < 12) hours += 12;
  if (suffix === "am" && hours === 12) hours = 0;
  return hours * 60 + Number(match[2]);
};
const timeLabel = (value?: string | null) => {
  const minutes = minutesOf(value);
  if (minutes === null) return value ? String(value) : "Any time";
  const hours = Math.floor(minutes / 60);
  return `${hours % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${hours >= 12 ? "PM" : "AM"}`;
};
const nowMinutes = () => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "numeric", hour12: false }).formatToParts(new Date());
  const pick = (type: string) => Number(parts.find(part => part.type === type)?.value || 0);
  return (pick("hour") % 24) * 60 + pick("minute");
};
const ago = (value: string) => {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return "";
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
  return minutes < 1 ? "now" : minutes < 60 ? `${minutes}m` : minutes < 1440 ? `${Math.floor(minutes / 60)}h` : new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric" });
};
const vehicle = (b: EditableBooking) => [b.vehicleYear, b.vehicleMake, b.vehicleModel].filter(Boolean).join(" ");
const status = (b: EditableBooking) => (b.status || "").toLowerCase().replace(/[ _-]+/g, " ").trim();
const isCancelled = (b: EditableBooking) => /^cancel/.test(status(b));
const isDone = (b: EditableBooking) => status(b) === "completed";
const isLive = (b: EditableBooking) => /^(in progress|started|active)$/.test(status(b));
const isPending = (b: EditableBooking) => /^(pending|requested)$/.test(status(b));

function StatusPill({ booking }: { booking: EditableBooking }) {
  if (booking.fieldWork?.state === "awaiting_review") return <span className="sd-pill" data-tone="violet">Needs review</span>;
  if (isDone(booking)) return <span className="sd-pill" data-tone="muted">Done</span>;
  if (isLive(booking)) return <span className="sd-pill" data-tone="green">In progress</span>;
  if (isPending(booking)) return <span className="sd-pill" data-tone="amber">Confirm</span>;
  return <span className="sd-pill" data-tone="blue">Confirmed</span>;
}

function greeting(name: string) {
  const hour = Math.floor(nowMinutes() / 60);
  const first = name.trim().split(/\s+/)[0] || "";
  const part = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return first && !/^(owner|staff)$/i.test(first) ? `${part}, ${first}` : part;
}

export default function OwnerToday({ owner, permissions, recording, name, counts, onCreate, onShowDetails }: Props) {
  const [today, setToday] = useState(chicagoDay);
  const [selected, setSelected] = useState(today);
  const [bookings, setBookings] = useState<EditableBooking[]>([]);
  const [tasks, setTasks] = useState<OwnerScheduleTask[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState("");
  const [editor, setEditor] = useState<EditableBooking | null>(null);
  const [completing, setCompleting] = useState<string | null>(null);
  const [completeError, setCompleteError] = useState<{ id: string; message: string } | null>(null);
  const busy = useRef(false);
  const canBook = owner || permissions.includes("bookings");
  const bookingsPath = owner ? "/owner/bookings" : "/admin/bookings";

  const load = useCallback(async () => {
    if (!canBook) { setLoaded(true); return; }
    const [bookingResult, plannerResult, activityResult] = await Promise.allSettled([
      fetch("/api/bookings", { cache: "no-store" }).then(r => { if (!r.ok) throw Error(); return r.json(); }),
      owner ? fetch("/api/owner-schedule", { cache: "no-store" }).then(r => (r.ok ? r.json() : null)) : Promise.resolve(null),
      fetch("/api/owner/activity", { cache: "no-store" }).then(r => (r.ok ? r.json() : null)),
    ]);
    if (bookingResult.status === "fulfilled" && Array.isArray(bookingResult.value)) {
      setBookings(bookingResult.value);
      setError("");
      setUpdated(new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }));
    } else setError("Bookings couldn't load. Check your connection and try again.");
    if (plannerResult.status === "fulfilled" && Array.isArray(plannerResult.value?.tasks)) setTasks(plannerResult.value.tasks);
    if (activityResult.status === "fulfilled" && Array.isArray(activityResult.value?.alerts)) setActivity(activityResult.value.alerts);
    setToday(chicagoDay());
    setLoaded(true);
  }, [canBook, owner]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 60000);
    const focus = () => { void load(); };
    window.addEventListener("focus", focus);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", focus); };
  }, [load]);

  const active = useMemo(() => bookings.filter(b => !isCancelled(b)), [bookings]);
  const byTime = (a: EditableBooking, b: EditableBooking) => (minutesOf(a.preferredTime) ?? 9999) - (minutesOf(b.preferredTime) ?? 9999);
  const todays = useMemo(() => active.filter(b => b.preferredDate === today).sort(byTime), [active, today]);
  const dayJobs = useMemo(() => active.filter(b => b.preferredDate === selected).sort(byTime), [active, selected]);
  const dayTasks = owner ? tasks.filter(task => task.date === selected && !task.completed) : [];
  const now = nowMinutes();
  const nextUp = todays.find(b => !isDone(b) && (isLive(b) || (minutesOf(b.preferredTime) ?? 0) >= now - 30)) || null;
  const upcoming = useMemo(() => active.filter(b => b.preferredDate && b.preferredDate > today && !isDone(b))
    .sort((a, b) => (a.preferredDate || "").localeCompare(b.preferredDate || "") || byTime(a, b)).slice(0, 4), [active, today]);

  const weekStart = shift(today, -asDate(today).getDay());
  const weekEnd = shift(weekStart, 6);
  const week = active.filter(b => b.preferredDate && b.preferredDate >= weekStart && b.preferredDate <= weekEnd);
  const stripStart = shift(selected, -asDate(selected).getDay());
  const strip = Array.from({ length: 7 }, (_, i) => shift(stripStart, i));

  const pending = active.filter(isPending).length;
  const review = active.filter(b => b.fieldWork?.state === "awaiting_review").length;
  const overdue = owner ? tasks.filter(task => !task.completed && task.date < today).length : 0;
  type Attention = { label: string; count: number; href: string; icon: StudioIconName; tone: string };
  const attentionAll: Attention[] = [
    { label: pending === 1 ? "booking to confirm" : "bookings to confirm", count: pending, href: bookingsPath, icon: "calendar", tone: "amber" },
    { label: counts["/owner/messages"] === 1 ? "unread text" : "unread texts", count: counts["/owner/messages"] || 0, href: owner ? "/owner/messages" : "/admin/messages", icon: "message", tone: "blue" },
    { label: counts["/owner/quotes"] === 1 ? "quote reply" : "quote replies", count: counts["/owner/quotes"] || 0, href: owner ? "/owner/quotes" : "/admin/quotes", icon: "quote", tone: "blue" },
    { label: review === 1 ? "job to review" : "jobs to review", count: owner ? review : 0, href: "/owner/inspection", icon: "check", tone: "violet" },
    { label: counts["/owner/calls"] === 1 ? "missed call" : "missed calls", count: counts["/owner/calls"] || 0, href: "/owner/calls", icon: "phone", tone: "red" },
    { label: overdue === 1 ? "overdue task" : "overdue tasks", count: overdue, href: "/owner/schedule", icon: "clock", tone: "red" },
    { label: counts["/owner/support"] === 1 ? "support reply" : "support replies", count: counts["/owner/support"] || 0, href: owner ? "/owner/support" : "/admin/support", icon: "help", tone: "blue" },
  ];
  const attention = attentionAll.filter(item => item.count > 0);

  const canComplete = (b: EditableBooking) => owner && !recording && /^(confirmed|in progress|started|active)$/.test(status(b));
  async function complete(b: EditableBooking) {
    if (!canComplete(b) || busy.current) return;
    if (b.fieldWork && b.fieldWork.state !== "approved") return;
    if (!window.confirm("RETURN THE CUSTOMER’S KEYS BEFORE LEAVING.\n\nCheck your pockets and equipment. Press OK only if you returned the keys to the customer or their agreed location, or never received any keys. Press Cancel if you still have them.\n\nMark this appointment complete? This may send the usual service-completed notification. Payment status will not change.")) return;
    busy.current = true; setCompleting(b.id); setCompleteError(null);
    try {
      const response = await fetch("/api/bookings/" + encodeURIComponent(b.id), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "completed" }) });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw Error(result?.error || "Could not mark this appointment complete.");
      setBookings(list => list.map(item => item.id === b.id ? { ...item, status: "completed" } : item));
      await load();
    } catch (err) {
      setCompleteError({ id: b.id, message: err instanceof Error ? err.message : "Could not mark this appointment complete. Try again." });
    } finally { busy.current = false; setCompleting(null); }
  }

  const who = (b: EditableBooking) => recording ? "Customer" : b.customerName || "Customer";
  const mapsUrl = (address: string) => "https://maps.apple.com/?q=" + encodeURIComponent(address);

  type Shortcut = { href: string; label: string; icon: StudioIconName; show: boolean };
  const shortcutAll: Shortcut[] = [
    { href: "/owner/crm", label: "Customers", icon: "people", show: owner },
    { href: "/owner/detail-builder", label: "Estimate", icon: "calc", show: owner || permissions.includes("estimateTools") },
    { href: "/owner/invoices", label: "Invoices", icon: "receipt", show: owner || permissions.includes("invoices") },
    { href: "/owner/loyalty", label: "Loyalty", icon: "heart", show: owner || permissions.includes("loyalty") },
    { href: "/owner/maintenance/cash", label: "Monthly plans", icon: "repeat", show: owner || permissions.includes("maintenance") },
    { href: "/owner/analytics", label: "Analytics", icon: "chart", show: owner || permissions.includes("analytics") },
    { href: "/owner/services", label: "Services", icon: "sliders", show: owner || permissions.includes("services") },
    { href: "/owner/gallery", label: "Photos", icon: "image", show: owner || permissions.includes("gallery") },
  ];
  const shortcuts = shortcutAll.filter(item => item.show).slice(0, 8);

  const dateLine = asDate(today).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const jobsLeft = todays.filter(b => !isDone(b)).length;

  return (
    <div className="sd-today">
      <header className="sd-today-head">
        <div>
          <p className="sd-eyebrow">{dateLine}</p>
          <h2>{greeting(name)}</h2>
          <p className="sd-sub">
            {!loaded ? "Loading your day…" : todays.length === 0 ? "No jobs on the schedule today." : jobsLeft === 0 ? `All ${todays.length} of today's jobs are done.` : `${jobsLeft} of ${todays.length} ${todays.length === 1 ? "job" : "jobs"} left today.`}
          </p>
        </div>
        <div className="sd-today-actions">
          <button type="button" className="sd-ghost-button" onClick={() => void load()} title={updated ? `Updated ${updated}` : "Refresh"}><StudioIcon name="refresh" size={15} /> <span className="sd-hide-mobile">Refresh</span></button>
          {owner && <a href="/owner/bookings?create=1" className="sd-primary"><StudioIcon name="plus" size={16} /> New booking</a>}
          {!owner && <button type="button" className="sd-primary" onClick={onCreate}><StudioIcon name="plus" size={16} /> Create</button>}
        </div>
      </header>

      {error && <div role="alert" className="sd-alert">{error}<button type="button" onClick={() => void load()}>Try again</button></div>}
      {recording && <div className="sd-alert sd-alert-quiet"><StudioIcon name="eye-off" size={16} /> Customer names, phones and addresses are hidden.<button type="button" onClick={onShowDetails}>Show details</button></div>}

      <section className="sd-attention" aria-label="Needs your attention">
        {loaded && attention.length === 0 && (
          <div className="sd-attention-clear"><StudioIcon name="check" size={18} /> You're all caught up. Nothing is waiting on you.</div>
        )}
        {attention.map(item => (
          <a key={item.href + item.label} href={item.href} className="sd-attention-item" data-tone={item.tone}>
            <span className="sd-attention-icon"><StudioIcon name={item.icon} size={18} /></span>
            <span><strong>{item.count}</strong> {item.label}</span>
            <StudioIcon name="chevron" size={15} />
          </a>
        ))}
      </section>

      <div className="sd-today-grid">
        <div className="sd-col">
          {nextUp && selected === today && (
            <section className="sd-card sd-next" aria-label="Next job">
              <div className="sd-next-top">
                <span className="sd-eyebrow">{isLive(nextUp) ? "Happening now" : "Next up"}</span>
                <StatusPill booking={nextUp} />
              </div>
              <div className="sd-next-main">
                <div className="sd-next-time">{timeLabel(nextUp.preferredTime)}</div>
                <div className="sd-next-info">
                  <strong>{who(nextUp)}</strong>
                  <span>{nextUp.serviceName}</span>
                  {vehicle(nextUp) && <span className="sd-muted"><StudioIcon name="car" size={14} /> {vehicle(nextUp)}</span>}
                  {!recording && nextUp.serviceAddress && <span className="sd-muted"><StudioIcon name="pin" size={14} /> {nextUp.serviceAddress}</span>}
                </div>
              </div>
              <div className="sd-next-actions">
                {!recording && nextUp.serviceAddress && <a className="sd-chip-button" href={mapsUrl(nextUp.serviceAddress)} target="_blank" rel="noreferrer"><StudioIcon name="pin" size={15} /> Directions</a>}
                {!recording && nextUp.customerPhone && <a className="sd-chip-button" href={"tel:" + nextUp.customerPhone}><StudioIcon name="phone" size={15} /> Call</a>}
                {!recording && nextUp.customerPhone && <a className="sd-chip-button" href={"sms:" + nextUp.customerPhone}><StudioIcon name="message" size={15} /> Text</a>}
                {!recording && <button type="button" className="sd-chip-button" onClick={() => setEditor(nextUp)}><StudioIcon name="list" size={15} /> Details</button>}
              </div>
            </section>
          )}

          <section className="sd-card" aria-label="Schedule">
            <div className="sd-card-head">
              <div>
                <h3>{selected === today ? "Today's schedule" : asDate(selected).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}</h3>
                <p className="sd-muted">{dayJobs.length} {dayJobs.length === 1 ? "job" : "jobs"}{dayTasks.length ? ` · ${dayTasks.length} ${dayTasks.length === 1 ? "task" : "tasks"}` : ""}</p>
              </div>
              <div className="sd-stepper">
                <button type="button" aria-label="Previous day" onClick={() => setSelected(day => shift(day, -1))}><StudioIcon name="chevron-left" size={16} /></button>
                <button type="button" onClick={() => setSelected(today)} disabled={selected === today}>Today</button>
                <button type="button" aria-label="Next day" onClick={() => setSelected(day => shift(day, 1))}><StudioIcon name="chevron" size={16} /></button>
              </div>
            </div>
            <div className="sd-week" role="group" aria-label="Pick a day">
              {strip.map(day => {
                const count = active.filter(b => b.preferredDate === day).length;
                const date = asDate(day);
                return (
                  <button key={day} type="button" onClick={() => setSelected(day)} aria-pressed={day === selected} data-today={day === today || undefined}
                    aria-label={`${date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}, ${count} ${count === 1 ? "job" : "jobs"}`}>
                    <small>{date.toLocaleDateString("en-US", { weekday: "narrow" })}</small>
                    <span>{date.getDate()}</span>
                    <i>{Array.from({ length: Math.min(count, 3) }, (_, i) => <b key={i} />)}</i>
                  </button>
                );
              })}
            </div>

            <div className="sd-jobs">
              {!loaded && <div className="sd-skeleton" />}
              {loaded && !dayJobs.length && !dayTasks.length && (
                <div className="sd-empty">
                  <StudioIcon name="calendar" size={22} />
                  <p>Nothing scheduled{selected === today ? " today" : ""}.</p>
                  {owner && <a href="/owner/bookings?create=1" className="sd-link">Add a booking</a>}
                </div>
              )}
              {dayJobs.map(b => (
                <div key={b.id} className="sd-job" data-done={isDone(b) || undefined}>
                  <button type="button" className="sd-job-main" onClick={() => !recording && setEditor(b)} disabled={recording}>
                    <span className="sd-job-time">{timeLabel(b.preferredTime)}</span>
                    <span className="sd-job-body">
                      <strong>{who(b)}</strong>
                      <span>{b.serviceName}{vehicle(b) ? ` · ${vehicle(b)}` : ""}</span>
                      {b.fieldWork && (b.fieldWork.lead || b.fieldWork.team) && <span className="sd-muted">{[b.fieldWork.team, b.fieldWork.lead].filter(Boolean).join(" · ")}</span>}
                    </span>
                    <span className="sd-job-side">
                      <StatusPill booking={b} />
                      {!recording && Number(b.quotedPrice) > 0 && <span className="sd-job-price">{money(Number(b.quotedPrice))}</span>}
                    </span>
                  </button>
                  {canComplete(b) && (
                    <div className="sd-job-actions">
                      {b.fieldWork && b.fieldWork.state !== "approved"
                        ? <a href={"/owner/jobs?job=" + encodeURIComponent(b.id)} className="sd-chip-button">Open job workflow</a>
                        : <button type="button" className="sd-chip-button" data-tone="green" disabled={completing !== null} onClick={() => void complete(b)}><StudioIcon name="check" size={15} /> {completing === b.id ? "Saving…" : "Mark complete"}</button>}
                    </div>
                  )}
                  {completeError?.id === b.id && <p role="alert" className="sd-error">{completeError.message}</p>}
                </div>
              ))}
              {dayTasks.map(task => (
                <a key={task.id} href={"/owner/schedule?editTask=" + encodeURIComponent(task.id)} className="sd-job sd-task">
                  <span className="sd-job-main">
                    <span className="sd-job-time">{task.time ? timeLabel(task.time) : "Task"}</span>
                    <span className="sd-job-body"><strong>{task.title}</strong><span className="sd-muted">Private task</span></span>
                  </span>
                </a>
              ))}
            </div>
            <div className="sd-card-foot">
              <a href={owner ? "/owner/schedule" : bookingsPath} className="sd-link">Open full schedule <StudioIcon name="arrow" size={14} /></a>
            </div>
          </section>
        </div>

        <aside className="sd-col">
          <section className="sd-card" aria-label="This week">
            <div className="sd-card-head"><h3>This week</h3><a href={owner ? "/owner/analytics" : bookingsPath} className="sd-link">Details</a></div>
            <div className="sd-stats">
              <div><small>Jobs</small><strong>{loaded ? week.length : "—"}</strong></div>
              <div><small>Booked value</small><strong>{loaded && !recording ? money(week.reduce((sum, b) => sum + Math.max(0, Number(b.quotedPrice) || 0), 0)) : "—"}</strong></div>
              <div><small>Completed</small><strong>{loaded ? week.filter(isDone).length : "—"}</strong></div>
              <div><small>To confirm</small><strong>{loaded ? pending : "—"}</strong></div>
            </div>
            <p className="sd-footnote">Booked value is estimated from quotes, not collected payments.</p>
          </section>

          {upcoming.length > 0 && (
            <section className="sd-card" aria-label="Coming up">
              <div className="sd-card-head"><h3>Coming up</h3><a href={bookingsPath} className="sd-link">All bookings</a></div>
              <div className="sd-mini-list">
                {upcoming.map(b => (
                  <button key={b.id} type="button" className="sd-mini" onClick={() => !recording && setEditor(b)} disabled={recording}>
                    <span className="sd-mini-date"><small>{asDate(b.preferredDate!).toLocaleDateString("en-US", { month: "short" })}</small>{asDate(b.preferredDate!).getDate()}</span>
                    <span className="sd-mini-body"><strong>{who(b)}</strong><span>{timeLabel(b.preferredTime)} · {b.serviceName}</span></span>
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="sd-card" aria-label="Recent activity">
            <div className="sd-card-head"><h3>Recent activity</h3>{owner && <a href="/owner/messages" className="sd-link">Inbox</a>}</div>
            <div className="sd-mini-list">
              {!activity.length && <p className="sd-muted sd-pad">{loaded ? "No new customer activity." : "Loading…"}</p>}
              {activity.slice(0, 5).map(item => (
                <a key={item.id} href={item.href} className="sd-activity">
                  <span className="sd-activity-dot" data-kind={item.kind} />
                  <span className="sd-mini-body"><strong>{recording ? "New " + item.kind : item.title}</strong>{!recording && <span>{item.detail}</span>}</span>
                  <time>{ago(item.time)}</time>
                </a>
              ))}
            </div>
          </section>

          {shortcuts.length > 0 && (
            <section className="sd-card" aria-label="Shortcuts">
              <div className="sd-card-head"><h3>Shortcuts</h3></div>
              <div className="sd-shortcuts">
                {shortcuts.map(item => (
                  <a key={item.href} href={item.href}><StudioIcon name={item.icon} size={19} /><span>{item.label}</span></a>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>

      {editor && !recording && canBook && <BookingDetailsEditor key={editor.id} booking={editor} onClose={() => setEditor(null)} onSaved={load} />}
    </div>
  );
}
