"use client";

import { useMemo, useState } from "react";
import type { StaffGuideDocument, StaffGuideSection } from "@/lib/staff-guide-content";
export type { StaffGuideSection } from "@/lib/staff-guide-content";

export default function StaffGuideClient({ documents, sections, isOwner }: { documents?: StaffGuideDocument[]; sections?: StaffGuideSection[]; isOwner: boolean; permissions?: string[] }) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const available = documents || (sections || []).map(s => ({id:s.id,title:s.title,category:s.eyebrow,summary:s.summary,sections:[s]}));
    const needle = query.trim().toLowerCase();
    return available.filter(doc => !needle || [
      doc.title, doc.category, doc.summary,
      ...doc.sections.flatMap(s => [s.title, s.summary, ...s.points, ...(s.scripts || []).flatMap(script => [script.label, script.text])]),
    ].join(" ").toLowerCase().includes(needle));
  }, [documents, sections, query]);

  return (
    <main className="min-h-screen bg-[#171411] text-[#F7F5F2]">
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-8 sm:py-10">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.25em] text-[#D6B779]">Car Dash · Internal training</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Staff Guide</h1>
            <p className="mt-2 text-sm text-white/55">Choose a guide to open its PDF.</p>
          </div>
          <a href={isOwner ? "/owner/dashboard" : "/admin/dashboard"} className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-white/75 hover:border-[#D6B779]">Back to dashboard</a>
        </header>
        <label htmlFor="guide-search" className="sr-only">Search guides</label>
        <input id="guide-search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a guide..." className="mt-5 w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm outline-none focus:border-[#D6B779]"/>
        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3">
          {filtered.map(doc => (
            <a id={doc.id} key={doc.id} href={"/api/staff-guide/pdf?guide=" + encodeURIComponent(doc.id)} target="_blank" rel="noopener noreferrer" className="group flex min-h-32 flex-col justify-between gap-2 rounded-2xl border border-white/10 bg-white/[.045] p-3.5 transition hover:border-[#D6B779]/70 hover:bg-[#D6B779]/10 focus-visible:outline-2 focus-visible:outline-[#D6B779] sm:p-5">
              <div className="flex items-center justify-between text-[#D6B779]">
                <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></svg>
                <span className="text-[10px] font-semibold tracking-wider">PDF ↗</span>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-white/45">{doc.category}</p>
                <h2 className="mt-1 text-sm font-semibold leading-snug sm:text-base">{doc.title}</h2>
              </div>
            </a>
          ))}
        </div>
        {!filtered.length && <p className="mt-8 text-center text-sm text-white/50">No guides matched your search.</p>}
      </div>
    </main>
  );
}
