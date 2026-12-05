"use client";
import SendPhotos from "@/components/SendPhotos";
import ChatSmsOptIn, { type ChatSmsPreference } from "@/components/ChatSmsOptIn";
import MessagePhotoGallery from "@/components/MessagePhotoGallery";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";

type Message = { id: string; sender: string; body: string; attachmentsJson?: string | null; createdAt: string };
type Thread = {
  id: string; subject: string; status: string; quotedPrice: number | null; quoteNotes?: string | null; guestVehicle?: string | null;
  vehicle?: { year?: string | null; make?: string | null; model?: string | null; trim?: string | null } | null;
  service?: { title?: string | null } | null;
  messages: Message[];
  smsPreference?: ChatSmsPreference | null;
};

/** Customer side of a quote conversation, opened from the secure link in our email. No login or SMS needed. */
export default function QuoteChatPage() {
  const params = useParams<{ id: string }>();
  const id = String(params?.id || "");
  const [key, setKey] = useState<string | null>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [loading, setLoading] = useState(true);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => { setKey(new URLSearchParams(window.location.search).get("key") || ""); }, []);
  const endpoint = useMemo(() => (id && key !== null ? `/api/quotes/${encodeURIComponent(id)}${key ? `?key=${encodeURIComponent(key)}` : ""}` : ""), [id, key]);

  const load = useCallback(async (quiet = false) => {
    if (!endpoint) return;
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(response.status === 403 ? "This link isn't valid anymore. Use the newest email from Car Dash Detailing, or sign in." : data.error || "Could not load this conversation.");
      setThread(data); setError("");
    } catch (err) {
      if (!quiet) setThread(null);
      setError(err instanceof Error ? err.message : "Could not load this conversation.");
    } finally { if (!quiet) setLoading(false); }
  }, [endpoint]);

  useEffect(() => {
    if (!endpoint) return;
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(true); }, 8000);
    return () => window.clearInterval(timer);
  }, [endpoint, load]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [thread?.messages.length]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const message = reply.trim();
    if (!message || !endpoint || sending) return;
    setSending(true); setError(""); setNotice("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not send your message.");
      setReply(""); setNotice("Sent. We'll reply here and by email.");
      await load(true);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not send your message."); }
    finally { setSending(false); }
  }

  if (loading || key === null) {
    return <main className="customer-app grid min-h-screen place-items-center text-white"><p className="text-sm text-white/50">Loading your conversation…</p></main>;
  }
  if (!thread) {
    return (
      <main className="customer-app grid min-h-screen place-items-center px-5 text-white">
        <div className="max-w-md rounded-3xl border border-white/10 bg-white/[.03] p-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-[.24em] text-[#d6b779]">Quote conversation</p>
          <h1 className="mt-3 text-2xl font-semibold">Conversation unavailable</h1>
          <p className="mt-3 text-sm leading-6 text-white/55">{error}</p>
          <p className="mt-5 text-sm text-white/55">Need help? Call <a className="underline" href="tel:+12243443451">(224) 344-3451</a>.</p>
        </div>
      </main>
    );
  }

  const vehicle = thread.vehicle ? [thread.vehicle.year, thread.vehicle.make, thread.vehicle.model, thread.vehicle.trim].filter(Boolean).join(" ") : thread.guestVehicle || "";
  const closed = thread.status === "closed";
  const visible = thread.messages.filter((m) => m.sender !== "system");

  return (
    <main className="customer-app min-h-screen px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[.26em] text-[#d6b779]">Car Dash Detailing</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-[-.02em]">Your quote conversation</h1>
        <p className="mt-2 text-sm text-white/55">{[thread.service?.title || thread.subject, vehicle].filter(Boolean).join(" · ")}</p>
        {thread.quotedPrice != null && <p className="mt-3 inline-block rounded-full border border-[#d6b779]/40 px-4 py-1.5 text-sm">Quote: <strong>${thread.quotedPrice.toFixed(2)}</strong></p>}

        <ChatSmsOptIn endpoint={endpoint} preference={thread.smsPreference} onSaved={() => void load(true)} />
        <section className="mt-6 rounded-3xl border border-white/10 bg-white/[.03] p-4 sm:p-6">
          <div className="space-y-3">
            {visible.length ? visible.map((m) => {
              const mine = m.sender === "customer";
              let photos: string[] = [];
              try { const parsed = JSON.parse(m.attachmentsJson || "[]"); photos = Array.isArray(parsed) ? parsed : []; } catch { /* ignore */ }
              return (
                <div key={m.id} className={`max-w-[88%] rounded-2xl px-4 py-3 ${mine ? "ml-auto bg-[#d6b779] text-[#17140f]" : "border border-white/10 bg-white/[.06]"}`}>
                  <p className="text-[11px] font-semibold opacity-70">{mine ? "You" : "Car Dash Detailing"}</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm leading-6">{m.body}</p>
                  {photos.length > 0 && <MessagePhotoGallery photos={photos} className="mt-2 flex flex-wrap gap-2" thumbnailClassName="max-h-48 max-w-full rounded-lg object-contain" altPrefix="Quote photo" />}
                  <p className="mt-1.5 text-[10px] opacity-55">{new Date(m.createdAt).toLocaleString()}</p>
                </div>
              );
            }) : <p className="py-10 text-center text-sm text-white/45">No messages yet.</p>}
            <div ref={bottomRef} />
          </div>

          {error && <p role="alert" className="mt-4 rounded-2xl border border-red-500/25 bg-red-500/[.08] p-3 text-sm text-red-200">{error}</p>}
          {notice && <p role="status" className="mt-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/[.08] p-3 text-sm text-emerald-200">{notice}</p>}

          {closed ? (
            <p className="mt-5 border-t border-white/10 pt-4 text-sm text-white/55">This conversation is closed. Call <a className="underline" href="tel:+12243443451">(224) 344-3451</a> if you need anything.</p>
          ) : (
            <>
              <form onSubmit={send} className="mt-5 flex gap-2 border-t border-white/10 pt-4">
                <label className="min-w-0 flex-1"><span className="sr-only">Your message</span>
                  <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={2} maxLength={3000} placeholder="Write a reply…"
                    className="w-full resize-none rounded-2xl border border-white/15 bg-black/30 px-4 py-3 text-base text-white outline-none focus:border-[#d6b779]/60" />
                </label>
                <button disabled={sending || !reply.trim()} className="self-end rounded-full bg-[#d6b779] px-5 py-3 text-sm font-semibold text-[#17140f] disabled:opacity-50">{sending ? "Sending…" : "Send"}</button>
              </form>
              {endpoint && <SendPhotos endpoint={endpoint} onSent={() => void load(true)} />}
            </>
          )}
        </section>
        <p className="mt-4 text-xs leading-5 text-white/40">This private link only opens your conversation. No account or text messages needed — we'll email you when we reply.</p>
      </div>
    </main>
  );
}
