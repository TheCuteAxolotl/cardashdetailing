"use client";
import NotifyCustomerDialog from "@/components/NotifyCustomerDialog";
import { employeePreview } from "@/lib/workspace-preferences";

import { useEffect, useState } from "react";
import BookingCertificateButton from "@/components/BookingCertificateButton";
import BookingPhotoEvidence from "@/components/BookingPhotoEvidence";
import BusinessCallButton from "@/components/BusinessCallButton";

type Booking = {
  bookingNumber?: string;
  id: string;
  serviceName: string;
  serviceMethod: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYear: string;
  vehicleTrim: string | null;
  preferredDate: string | null;
  preferredTime?: string | null;
  quotedPrice: number | null;
  notes: string | null;
  status: string;
  createdAt: string;
};

export default function AdminBookings() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [message, setMessage] = useState("");
  const [canCall, setCanCall] = useState(false);
  const [arrivalSendingId, setArrivalSendingId] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const response = await fetch("/api/auth/me", { cache: "no-store" });
      if (!response.ok) return window.location.assign("/login");
      const data = await response.json();
      if (data.user.role === "owner" && !employeePreview(data.user)) return window.location.assign("/owner/bookings");
      if (!data.permissions?.includes("bookings")) return window.location.assign(data.staffAccess ? "/admin/dashboard" : "/dashboard");
      setCanCall(data.user.role === "owner" || Boolean(data.permissions?.includes("businessPhone")));
    })();
  }, []);

  const load = async () => {
    const response = await fetch("/api/bookings", { cache: "no-store" });
    if (!response.ok) throw new Error("Failed to load bookings");
    setBookings(await response.json());
  };

  useEffect(() => {
    load().catch(() => setMessage("Could not load bookings.")).finally(() => setLoading(false));
  }, []);

  const updateStatus = async (id: string, status: string) => {
    if (status === "completed" && !window.confirm("RETURN THE CUSTOMER’S KEYS BEFORE LEAVING.\n\nCheck your pockets and equipment. Press OK only if you returned the keys to the customer or their agreed location, or never received any keys. Press Cancel if you still have them.\n\nA completion notice may be sent to the customer.")) return;
    const response = await fetch(`/api/bookings/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (!response.ok) return setMessage("Could not update booking status.");
    await load();
  };

  const [notifyFor, setNotifyFor] = useState<{ booking: Booking; type: string } | null>(null);
  const sendArrivalUpdate = (booking: Booking, mode: "on_the_way" | "eta" | "notify") => {
    setMessage("");
    setNotifyFor({ booking, type: mode === "notify" ? "booking_confirmed" : "detailer_on_the_way" });
  };


  const visible = bookings.filter((b) => filter === "all" || b.status === filter);

  if (loading) return <div className="min-h-screen bg-[#07131B] p-12 text-white">Loading bookings…</div>;

  return (
    <div className="min-h-screen bg-[#07131B] text-white">
      {notifyFor && <NotifyCustomerDialog booking={notifyFor.booking} initialType={notifyFor.type} onClose={() => setNotifyFor(null)} onSent={(text) => setMessage(text)} />}
      <header className="border-b border-[#27404F] bg-[#0B1822]">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-6">
          <div><p className="text-[10px] font-semibold uppercase tracking-[.25em] text-[#6EAEC6]">Staff</p><h1 className="mt-1 text-2xl font-bold">Bookings</h1><p className="text-sm text-white/52">Customer requests, exact totals, status controls, and booking conversations.</p></div>
          <a href="/admin/dashboard" className="rounded-lg bg-[#6EAEC6] px-4 py-2 text-sm font-medium text-[#0B1822]">Back</a>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-10">
        <div className="mb-8 flex flex-wrap gap-2">{["all","pending","confirmed","completed","cancelled"].map((s)=><button key={s} onClick={()=>setFilter(s)} className={`rounded-lg px-4 py-2 text-sm font-medium ${filter===s?"bg-[#6EAEC6] text-[#0B1822]":"bg-[#1B3241]"}`}>{s[0].toUpperCase()+s.slice(1)}</button>)}</div>
        {message && <p className="mb-6 rounded-xl border border-red-800 bg-red-950/30 p-4 text-red-200">{message}</p>}
        <div className="space-y-5">
          {visible.map((b)=>(
            <article key={b.id} className="rounded-3xl border border-[#27404F] bg-[#0B1822] p-6">
              <div className="flex flex-col gap-5 lg:flex-row lg:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-3"><h2 className="text-xl font-semibold">{b.serviceName}</h2><span className="rounded-full border border-[#365262] px-3 py-1 text-xs uppercase text-white/72">{b.status}</span></div>
                  <div className="mt-4 grid gap-2 text-sm text-white/72 sm:grid-cols-2">
                    <p><strong className="text-white">Customer:</strong> {b.customerName}</p>
                    <p><strong className="text-white">Phone:</strong> {b.customerPhone || "Not provided"}</p>
                    <p><strong className="text-white">Email:</strong> <a href={`mailto:${b.customerEmail}`} className="underline">{b.customerEmail}</a></p>
                    <p><strong className="text-white">Vehicle:</strong> {b.vehicleYear} {b.vehicleMake} {b.vehicleModel} {b.vehicleTrim || ""}</p>
                    <p><strong className="text-white">Method:</strong> {b.serviceMethod}</p>
                    <p><strong className="text-white">Preferred:</strong> {b.preferredDate || "Not specified"}{b.preferredTime ? ` · ${b.preferredTime}` : ""}</p>
                    <p><strong className="text-white">Booking total:</strong> <span className="font-semibold text-emerald-300">{b.quotedPrice != null ? `$${b.quotedPrice.toFixed(2)}` : "Legacy booking"}</span></p>
                  </div>
                  <BookingPhotoEvidence notes={b.notes} />
                </div>
                <div className="flex min-w-48 flex-col gap-2">
                  <a className="inline-block underline" href={"/owner/jobs?job=" + encodeURIComponent(b.id)}>Open service record</a><BookingCertificateButton booking={b} />
                  {b.customerPhone ? <a
                    href={`/admin/messages?phone=${encodeURIComponent(b.customerPhone)}&name=${encodeURIComponent(b.customerName || "Customer")}`}
                    className="rounded-lg border border-[#6EAEC6]/30 bg-[#6EAEC6]/10 px-4 py-2 text-center text-sm font-semibold text-[#6EAEC6] transition hover:bg-[#6EAEC6]/18"
                  >
                    Text customer · Full history
                  </a> : <span className="rounded-lg border border-amber-400/25 px-4 py-3 text-center text-sm text-amber-200">Add a customer phone number before texting</span>}
                  {canCall && b.customerPhone && <BusinessCallButton phoneNumber={b.customerPhone} customerName={b.customerName} className="rounded-lg border border-[#d6b779]/50 bg-[#d6b779]/10 px-4 py-2.5 text-sm font-semibold text-[#ead09c] disabled:opacity-40" />}
                  {!['completed', 'cancelled'].includes(b.status) && (
                    <>
                      <button
                        onClick={() => sendArrivalUpdate(b, "on_the_way")}
                        disabled={arrivalSendingId === b.id}
                        className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-4 py-2 text-sm font-semibold text-amber-200 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {arrivalSendingId === b.id ? "Sending…" : "On my way"}
                      </button>
                      <button
                        onClick={() => sendArrivalUpdate(b, "notify")}
                        disabled={arrivalSendingId === b.id}
                        className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-white/80 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Notify customer
                      </button>
                    </>
                  )}
                  <button onClick={()=>updateStatus(b.id,"confirmed")} className="rounded-lg bg-blue-700 px-4 py-2 text-sm">Confirm</button>
                  <button onClick={()=>updateStatus(b.id,"completed")} className="rounded-lg bg-green-700 px-4 py-2 text-sm">Complete</button>
                  <button onClick={()=>updateStatus(b.id,"cancelled")} className="rounded-lg bg-red-800 px-4 py-2 text-sm">Cancel</button>
                </div>
              </div>
            </article>
          ))}
          {!visible.length && <p className="rounded-3xl border border-[#27404F] bg-[#0B1822] p-8 text-white/52">No bookings in this view.</p>}
        </div>
      </main>
    </div>
  );
}
