import type { Metadata } from "next";
import { Suspense } from "react";
import PreferencesClient from "./PreferencesClient";

export const metadata: Metadata = { title: "Text message preferences · Car Dash Detailing", robots: { index: false, follow: false } };

export default function PreferencesPage() {
  return (
    <main className="min-h-[70vh] px-5 py-16 text-white sm:px-8">
      <div className="mx-auto max-w-xl">
        <h1 className="text-3xl font-semibold tracking-tight">Text message preferences</h1>
        <p className="mt-3 text-sm leading-6 text-white/60">Choose whether Car Dash Detailing can text you about quotes, appointments and payments. Booking confirmations, reminders and service updates always come by email either way.</p>
        <Suspense fallback={<p className="mt-8 text-sm text-white/55">Loading…</p>}><PreferencesClient /></Suspense>
      </div>
    </main>
  );
}
