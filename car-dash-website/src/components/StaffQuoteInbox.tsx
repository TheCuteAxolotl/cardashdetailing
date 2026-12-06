"use client";
import MessageDeliveryStatus from "@/components/MessageDeliveryStatus";
import DeleteMessageButton from "@/components/DeleteMessageButton";
import BusinessCallButton from "@/components/BusinessCallButton";
import { DELETED_MESSAGE } from "@/lib/deleted-message";
import SendPhotos from "@/components/SendPhotos";

import SmsAttachments from "@/components/SmsAttachments";
import MessagePhotoGallery from "@/components/MessagePhotoGallery";

import NumberInput from "@/components/NumberInput";

import QuoteBookingForm from "@/components/QuoteBookingForm";
import { useEffect, useMemo, useRef, useState } from "react";

type Msg = { externalSid?: string | null; id: string; sender: string; body: string; attachmentsJson: string | null; createdAt: string };
type Thread = {
  id: string;
  subject: string;
  status: string;
  quotedPrice: number | null;
  quoteNotes: string | null;
  lastCustomerSeenAt: string | null;
  user: { name: string; email: string } | null;
  guestName: string | null;
  guestEmail: string | null;
  guestPhone: string | null;
  guestVehicle: string | null;
  vehicle: any;
  service: any;
  messages: Msg[];
};

const input = "w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 outline-none focus:border-[#6EAEC6]/55";

export default function StaffQuoteInbox({ backHref, canDelete = false, category="requests" }: { backHref: string; canDelete?: boolean; category?:"requests"|"messages" }) {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [reply, setReply] = useState("");
  const [price, setPrice] = useState("");
  const [notes, setNotes] = useState("");
  const [msg, setMsg] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [denied,setDenied]=useState(false);
  const [canCall, setCanCall] = useState(false);
  // On phones the list and the chat take turns filling the screen.
  const [mobileView, setMobileView] = useState<"list" | "chat">("list");
  const chatRef = useRef<HTMLElement>(null);

  const openThread = (id: string) => {
    setSelectedId(id);
    setMobileView("chat");
  };

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("thread")) setMobileView("chat");
  }, []);

  useEffect(() => {
    if (mobileView !== "chat" || window.matchMedia("(min-width: 1024px)").matches) return;
    chatRef.current?.scrollIntoView({ block: "start" });
  }, [mobileView, selectedId]);

  const load = async () => {
    const response = await fetch("/api/quotes", { cache: "no-store" });
    if (response.status === 401 || response.status === 403) {
      location.href = "/login";
      return;
    }
    if (!response.ok) return;

    const raw = await response.json();
    const data = raw;
    setThreads(data);
    if (!selectedId && data[0]) {
      const requested = new URLSearchParams(window.location.search).get("thread");
      setSelectedId(data.some((thread: Thread) => thread.id === requested) ? requested! : data[0].id);
    }
    if (selectedId && !data.some((thread: Thread) => thread.id === selectedId)) {
      setSelectedId(data[0]?.id || "");
    }
  };

  useEffect(() => {
    (async () => {
      const response = await fetch("/api/auth/me", { cache: "no-store" });
      if (!response.ok) return window.location.assign("/login");
      const payload = await response.json();
      if (payload.user?.role !== "owner" && !payload.permissions?.includes("quoteChats")) {
        if(category==="messages"){setDenied(true);return;}
        return window.location.assign(payload.staffAccess ? "/admin/dashboard" : "/dashboard");
      }
      setCanCall(payload.user?.role === "owner" || Boolean(payload.permissions?.includes("businessPhone")));
      setAuthorized(true);
    })();
  }, []);

  useEffect(() => {
    if (!authorized) return;
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [selectedId, authorized]);

  const active = useMemo(() => threads.find((thread) => thread.id === selectedId) || null, [threads, selectedId]);
  const readOnly = Boolean(active && active.status === "closed");

  useEffect(() => {
    if (active) {
      setPrice(active.quotedPrice == null ? "" : String(active.quotedPrice));
      setNotes(active.quoteNotes || "");
      setMsg("");
    }
  }, [active?.id]);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!active || !reply.trim() || readOnly) return;

    const response = await fetch(`/api/quotes/${active.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: reply }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setMsg(data.error || "Could not send reply.");
      return;
    }

    setReply("");
    setMsg(data.warning || data.summary || "");
    await load();
  };

  const saveQuote = async () => {
    if (!active) return;
    const response = await fetch(`/api/quotes/${active.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quotedPrice: price, quoteNotes: notes }),
    });
    const data = await response.json().catch(() => ({}));
    setMsg(response.ok ? "Final quote sent." : data.error || "Could not save quote.");
    if (response.ok) await load();
  };

  const setConversation = async (action: "close" | "reopen") => {
    if (!active) return;
    const response = await fetch(`/api/quotes/${active.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await response.json().catch(() => ({}));
    setMsg(response.ok ? (action === "close" ? "Conversation closed." : "Conversation reopened.") : data.error || "Could not update conversation.");
    if (response.ok) await load();
  };

  const deleteChat = async () => {
    if (!active || !canDelete) return;
    const customerName = active.user?.name || active.guestName || "guest customer";
    const okay = window.confirm(`Permanently delete this quote chat with ${customerName}? This cannot be undone.`);
    if (!okay) return;

    setDeleting(true);
    setMsg("");
    try {
      const response = await fetch(`/api/quotes/${active.id}`, { method: "DELETE" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMsg(data.error || "Could not delete quote chat.");
        return;
      }
      setSelectedId("");
      setMobileView("list");
      setMsg("Quote chat deleted permanently.");
      await load();
    } finally {
      setDeleting(false);
    }
  };

  if(denied)return null;
  if (!authorized) {
    return <main className="min-h-screen bg-[#070707] p-10 text-white">Checking quote access…</main>;
  }

  return (
    <main className="min-h-screen bg-[#070707] px-5 py-8 text-white">
      <div className="mx-auto max-w-[1500px]">
        <div className="flex justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[.28em] text-[#6EAEC6]">Sales inbox</p>
            <h1 className="mt-2 text-4xl font-semibold">{category==="messages"?"Quote conversations · Messages":"Quote chats"}</h1>
            <p className="mt-2 text-white/40">Reply, send exact quotes, close conversations, and follow accepted quotes into bookings.</p>
          </div>
          <a href={backHref} className="h-fit rounded-full border border-white/15 px-5 py-3 text-sm">Back</a>
        </div>

        <div className="mt-7 grid gap-5 lg:grid-cols-[340px_1fr]">
          <aside className={`rounded-[26px] border border-white/10 bg-white/[.025] p-3 ${mobileView === "chat" ? "hidden lg:block" : ""}`}>
            {threads.map((thread) => (
              <button
                key={thread.id}
                onClick={() => openThread(thread.id)}
                className={`mb-2 w-full rounded-2xl p-4 text-left ${thread.id === selectedId ? "bg-white text-black" : "hover:bg-white/5"}`}
              >
                <div className="flex justify-between gap-2">
                  <span className="font-semibold">{thread.user?.name || thread.guestName || "Guest quote"}</span>
                  <span className="text-[10px] uppercase opacity-50">{thread.status}</span>
                </div>
                <p className="mt-1 truncate text-sm opacity-55">{thread.subject}</p>
                {thread.quotedPrice && <p className="mt-1 text-xs font-semibold opacity-70">${thread.quotedPrice.toFixed(2)}</p>}
              </button>
            ))}
            {!threads.length && <p className="p-5 text-sm text-white/35">No quote chats yet.</p>}
          </aside>

          <section ref={chatRef} className={`scroll-mt-4 rounded-[26px] border border-white/10 bg-white/[.025] p-5 lg:min-h-[690px] ${mobileView === "list" ? "hidden lg:block" : ""}`}>
            <button type="button" onClick={() => setMobileView("list")} className="mb-4 rounded-full border border-white/15 px-4 py-2 text-sm text-white/70 lg:hidden">
              ← All chats
            </button>
            {active ? (
              <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
                <div>
                  <div className="border-b border-white/10 pb-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-2xl font-semibold">{active.subject}</h2>
                        <p className="mt-1 text-sm text-white/40">
                          {active.user?.name || active.guestName || "Guest customer"} · {active.user?.email || active.guestEmail || "No email"}
                          {active.vehicle ? ` · ${active.vehicle.year} ${active.vehicle.make} ${active.vehicle.model}` : active.guestVehicle ? ` · ${active.guestVehicle}` : ""}
                        </p>
                        <p className="mt-1 text-xs text-white/25">
                          {active.user ? `Customer presence: ${active.lastCustomerSeenAt && Date.now() - new Date(active.lastCustomerSeenAt).getTime() < 90000 ? "currently/recently active" : "offline"}` : `Guest lead${active.guestPhone ? ` · ${active.guestPhone}` : ""}`}
                        </p>
                        {!active.user && (active.guestPhone || active.guestEmail) && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {canCall && active.guestPhone && <BusinessCallButton phoneNumber={active.guestPhone} customerName={active.guestName || "Guest customer"} label="Call from Car Dash" className="rounded-full border border-[#d6b779]/50 px-3 py-1.5 text-xs text-[#e8d2a1] disabled:opacity-40" />}
                            {active.guestPhone && <a href={`sms:${active.guestPhone}`} className="rounded-full border border-white/12 px-3 py-1.5 text-xs text-white/60 hover:border-[#6EAEC6]/40 hover:text-white">Text</a>}
                            {active.guestEmail && <a href={`mailto:${active.guestEmail}`} className="rounded-full border border-white/12 px-3 py-1.5 text-xs text-white/60 hover:border-[#6EAEC6]/40 hover:text-white">Email</a>}
                          </div>
                        )}
                      </div>
                      <span className="rounded-full border border-white/10 px-3 py-1.5 text-xs uppercase text-white/50">{active.status}</span>
                    </div>

                    {active.status === "accepted" && active.quotedPrice && (
                      <p className="mt-4 rounded-2xl border border-emerald-500/20 bg-emerald-500/[.06] p-4 text-sm text-emerald-200">
                        Customer accepted ${active.quotedPrice.toFixed(2)}. Their chat now shows a Book Now button with this exact total.
                      </p>
                    )}
                    {active.status === "booked" && (
                      <p className="mt-4 rounded-2xl border border-emerald-500/20 bg-emerald-500/[.06] p-4 text-sm text-emerald-200">
                        This accepted quote has been converted into a booking. Manage it from Bookings.
                      </p>
                    )}
                    {active.status === "closed" && (
                      <p className="mt-4 rounded-2xl border border-white/10 bg-white/[.03] p-4 text-sm text-white/50">
                        Closed. The customer can read the history but cannot send new messages.
                      </p>
                    )}
                  </div>

                  <div className="space-y-3 py-5">
                    {active.messages.map((message) => {
                      if (message.sender === "system") {
                        return <p key={message.id} className="text-center text-[10px] uppercase tracking-[.16em] text-white/20">{message.body}</p>;
                      }
                      return (
                        <div key={message.id} className={`max-w-[85%] rounded-2xl px-4 py-3 ${message.sender === "team" ? "ml-auto bg-[#6EAEC6] text-[#0B1822]" : "bg-white/8"}`}>
                          <p className="whitespace-pre-wrap text-sm leading-6">{message.body}</p>
                          {canDelete && message.body !== DELETED_MESSAGE && <DeleteMessageButton kind="quote" id={message.id} onDeleted={() => void load()} />}
                          {message.sender === "customer" && <SmsAttachments sid={message.externalSid} body={message.body} />}
                          {message.sender === "team" && <div className="[&_span]:border-[#0B1822]/40 [&_span]:!text-[#0B1822]"><MessageDeliveryStatus delivery={(message as { delivery?: Parameters<typeof MessageDeliveryStatus>[0]["delivery"] }).delivery} /></div>}
                          {message.attachmentsJson && (
                            <MessagePhotoGallery photos={JSON.parse(message.attachmentsJson) as string[]}
                              className="mt-3 grid grid-cols-2 gap-2" thumbnailClassName="max-h-56 w-full rounded-xl object-cover" altPrefix="Customer quote photo" />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {readOnly ? (
                    <div className="border-t border-white/10 pt-4 text-sm text-white/35">
                      {active.status === "booked" ? "This appointment is booked. You can continue messaging here." : "Reopen the conversation before sending another message."}
                    </div>
                  ) : (
                    <form onSubmit={send} className="flex gap-2 border-t border-white/10 pt-4">
                      <textarea rows={3} aria-label="Message" className={input} value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Reply to customer…" />
                      <button className="rounded-full bg-[#6EAEC6] px-5 text-[#0B1822]">Send</button>
                    </form>
                  )}
                </div>

                <aside className="rounded-2xl border border-white/10 bg-black/30 p-4">
                  {!readOnly && <SendPhotos endpoint={`/api/quotes/${active.id}`} onSent={()=>void load()}/>}
                  {!readOnly && <QuoteBookingForm key={active.id} quote={active} onBooked={() => { void load(); setMsg("Quote converted to a confirmed booking. View it in your schedule."); }} />}
                  <p className="text-xs uppercase tracking-[.22em] text-[#6EAEC6]">Final quote</p>
                  <label className="mt-4 block text-xs text-white/45">
                    Exact price
                    <NumberInput type="number" min="1" step="0.01" className={`${input} mt-2`} value={price} onChange={(event) => setPrice(event.target.value)} placeholder="275" />
                  </label>
                  <label className="mt-4 block text-xs text-white/45">
                    Quote notes
                    <textarea className={`${input} mt-2 min-h-28`} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Full interior + exterior detail…" />
                  </label>

                  <button
                    onClick={saveQuote}
                    disabled={active.status === "closed" || active.status === "booked"}
                    className="mt-4 w-full rounded-full bg-[#6EAEC6] px-5 py-3 font-semibold text-[#0B1822] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {active.status === "accepted" ? "Send revised quote" : "Send / update quote"}
                  </button>

                  {active.status === "closed" ? (
                    <button onClick={() => setConversation("reopen")} className="mt-2 w-full rounded-full border border-white/15 px-5 py-3 text-sm">
                      Reopen conversation
                    </button>
                  ) : active.status !== "booked" ? (
                    <button onClick={() => setConversation("close")} className="mt-2 w-full rounded-full border border-white/15 px-5 py-3 text-sm">
                      Close conversation
                    </button>
                  ) : null}

                  {canDelete && (
                    <button
                      onClick={deleteChat}
                      disabled={deleting}
                      className="mt-5 w-full rounded-full border border-red-500/35 bg-red-950/20 px-5 py-3 text-sm font-semibold text-red-300 disabled:opacity-40"
                    >
                      {deleting ? "Deleting…" : "Delete quote chat permanently"}
                    </button>
                  )}

                  {msg && <p className="mt-3 text-xs leading-5 text-white/45">{msg}</p>}
                </aside>
              </div>
            ) : (
              <div className="grid min-h-[600px] place-items-center text-white/30">Choose a conversation.</div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
