"use client";

import { FormEvent, useEffect, useState } from "react";
import SitePhoto from "@/components/SitePhoto";
import { BUSINESS_PHONE, BUSINESS_PHONE_DISPLAY } from "@/lib/constants";

const PORTAL_FEATURES = [
  "Upcoming bookings and appointment times",
  "Quotes, invoices and messages with us",
  "Your vehicles and loyalty rewards",
];

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [claimQuoteId, setClaimQuoteId] = useState("");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setClaimQuoteId(q.get("claimQuoteId") || "");
    const prefillEmail = q.get("email");
    if (prefillEmail) setEmail(prefillEmail);
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    // Read straight from the form: iPhone and password-manager autofill can
    // fill the boxes without React noticing, which left the state empty.
    const form = new FormData(event.currentTarget);
    const submittedEmail = String(form.get("email") ?? email).trim();
    const submittedPassword = String(form.get("password") ?? password);
    setEmail(submittedEmail);
    setPassword(submittedPassword);
    if (!submittedEmail || !submittedPassword) {
      setError("Enter your email and password.");
      return;
    }
    setLoading(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: submittedEmail, password: submittedPassword }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Login failed");
        return;
      }

      if (claimQuoteId && data.user.role !== "owner" && !data.staffAccess) {
        const claim = await fetch("/api/quotes/claim", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ quoteId: claimQuoteId }),
        });
        if (claim.ok) return window.location.assign(`/quote?thread=${encodeURIComponent(claimQuoteId)}`);
      }

      if (data.user.role === "owner") window.location.assign("/owner/dashboard");
      else if (data.staffAccess) window.location.assign("/admin/dashboard");
      else window.location.assign("/dashboard");
    } catch (err) {
      setError("An error occurred. Please try again.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const registerHref = claimQuoteId
    ? `/register?claimQuoteId=${encodeURIComponent(claimQuoteId)}&email=${encodeURIComponent(email)}`
    : "/register";

  const inputClass =
    "customer-input w-full border border-white/12 bg-white/[.04] px-4 py-3 text-[15px] text-white placeholder-white/30 outline-none transition focus:border-[#C0AB9A]/70 focus:bg-white/[.06]";

  return (
    <div className="customer-app grid min-h-screen text-white lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel (desktop) */}
      <aside className="relative hidden overflow-hidden lg:block">
        <SitePhoto category="hero" fallbackCategory="gallery" className="absolute inset-0 h-full w-full" alt="" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(23,20,17,.55)_0%,rgba(23,20,17,.35)_40%,rgba(23,20,17,.92)_100%)]" />
        <div className="relative flex h-full flex-col justify-between p-12 xl:p-16">
          <a href="/" className="flex w-fit items-center gap-3">
            <img src="/favicon.png" alt="" className="h-10 w-10 rounded-full border border-white/15 bg-black/30 p-1" />
            <span className="text-sm font-semibold tracking-[.16em]">CAR DASH</span>
          </a>
          <div className="max-w-md">
            <p className="text-[11px] font-semibold uppercase tracking-[.24em] text-[#C0AB9A]">Mobile detailing · South Elgin, IL</p>
            <h2 className="mt-4 text-4xl font-semibold leading-[1.1] tracking-[-.03em] xl:text-5xl">Everything for your car, in one place.</h2>
            <ul className="mt-8 space-y-3 text-[15px] text-white/75">
              {PORTAL_FEATURES.map((item) => (
                <li key={item} className="flex items-start gap-3">
                  <svg viewBox="0 0 20 20" fill="none" className="mt-0.5 h-5 w-5 shrink-0 text-[#C0AB9A]" aria-hidden="true">
                    <circle cx="10" cy="10" r="9" stroke="currentColor" strokeOpacity=".45" />
                    <path d="M6 10.2l2.6 2.6L14 7.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </aside>

      {/* Sign-in panel */}
      <main className="flex min-h-screen flex-col px-6 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <a href="/" className="flex items-center gap-2.5 lg:invisible">
            <img src="/favicon.png" alt="" className="h-9 w-9 rounded-full border border-white/12 bg-white/5 p-1" />
            <span className="text-sm font-semibold tracking-[.14em]">CAR DASH</span>
          </a>
          <a href="/" className="flex items-center gap-1.5 text-sm text-white/55 transition hover:text-white">
            <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true"><path d="M12 5l-5 5 5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            Back to site
          </a>
        </div>

        <div className="flex flex-1 items-center justify-center py-12">
          <div className="w-full max-w-[400px]">
            <p className="text-[11px] font-semibold uppercase tracking-[.24em] text-[#C0AB9A]">Customer account</p>
            <h1 className="mt-3 text-[34px] font-semibold leading-tight tracking-[-.03em]">Sign in</h1>
            <p className="mt-2 text-[15px] leading-relaxed text-white/55">Welcome back. Sign in to manage your bookings, quotes and vehicles.</p>

            {error && (
              <div role="alert" className="mt-6 flex items-start gap-3 rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-100">
                <svg viewBox="0 0 20 20" fill="none" className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true">
                  <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="1.5" />
                  <path d="M10 6v4.5M10 13.5v.01" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </svg>
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-8 space-y-5">
              <div>
                <label htmlFor="login-email" className="mb-2 block text-sm font-medium text-white/80">Email address</label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  inputMode="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className={inputClass}
                  placeholder="you@example.com"
                  required
                />
              </div>

              <div>
                <label htmlFor="login-password" className="mb-2 block text-sm font-medium text-white/80">Password</label>
                <div className="relative">
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className={`${inputClass} pr-16`}
                    placeholder="Enter your password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute inset-y-0 right-0 flex items-center px-4 text-xs font-semibold uppercase tracking-[.1em] text-white/50 transition hover:text-white"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#d6b779] py-3.5 text-[15px] font-semibold text-[#101010] shadow-[0_12px_30px_rgba(0,0,0,.25)] transition hover:bg-[#e4c587] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading && (
                  <svg viewBox="0 0 24 24" className="h-4 w-4 animate-spin" fill="none" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
                    <path d="M21 12a9 9 0 00-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                  </svg>
                )}
                {loading ? "Signing in…" : "Sign in"}
              </button>
            </form>

            <div className="my-8 flex items-center gap-4 text-xs uppercase tracking-[.18em] text-white/35">
              <span className="h-px flex-1 bg-white/10" />
              New to Car Dash?
              <span className="h-px flex-1 bg-white/10" />
            </div>

            <a
              href={registerHref}
              className="flex w-full items-center justify-center rounded-xl border border-white/15 py-3.5 text-[15px] font-semibold text-white/90 transition hover:border-white/30 hover:bg-white/[.04]"
            >
              Create an account
            </a>

            <p className="mt-8 text-center text-sm text-white/45">
              Trouble signing in? Call or text{" "}
              <a href={`tel:${BUSINESS_PHONE}`} className="whitespace-nowrap font-medium text-[#C0AB9A] hover:text-[#EFE8E2]">{BUSINESS_PHONE_DISPLAY}</a>
            </p>
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-white/35">
          <span>© {new Date().getFullYear()} Car Dash Detailing</span>
          <a href="/privacy-policy" className="hover:text-white/70">Privacy</a>
          <a href="/terms-and-conditions" className="hover:text-white/70">Terms</a>
        </footer>
      </main>
    </div>
  );
}
