"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { BUSINESS_PHONE, BUSINESS_PHONE_DISPLAY, OWNER_EMAIL } from "@/lib/constants";

type User = { id: string; name: string; email: string; role: string };

const mainLinks = [
  ["/#prices", "Prices"],
  ["/gallery", "Our Work"],
  ["/reviews", "Reviews"],
] as const;

const HOME_LOGO = "/favicon.png";

const detailingLinks = [
  ["/car-detailing-packages", "Premium Service", "Premium interior + exterior detailing packages."],
  ["/express-detail", "Express Detail", "Time-based cleaning at a universal price."],
  ["/interior-detailing", "Interior detailing", "Interior-only cleaning and restoration."],
  ["/exterior-detailing", "Exterior detailing", "Wash, decontamination and protection."],
  ["/paint-correction", "Paint correction", "Swirl, haze and defect reduction."],
] as const;

const specialtyLinks = [
  ["/ceramic-coatings", "Ceramic coating", "Long-term paint protection."],
  ["/ceramic-warranty", "Ceramic warranty lookup", "Find your coating record using your ID."],
  ["/maintenance", "Ceramic maintenance", "$60 monthly or every two weeks."],
  ["/marine-detailing", "Marine detailing", "Boat cleaning, correction and protection."],
] as const;

const moreLinks = [
  ["/shop", "Shop", "Car Dash merchandise and gifts."],
  ["/about", "About", "How Car Dash works."],
  ["/products-we-use", "Products", "Products and systems used on your vehicle."],
  ["/faq", "FAQ", "Answers before you book."],
  ["/contact", "Contact", "Call, text or send a message."],
  ["/quote", "Exact quote", "Get a price for your specific vehicle."],
  ["/gift-cards", "Gift cards", "Check a gift card balance or purchase one."],
] as const;

export default function SiteHeader() {
  const [user, setUser] = useState<User | null>(null);
  const [staffAccess, setStaffAccess] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileServiceOpen, setMobileServiceOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  // Keeps the menu on screen while its closing animation plays.
  const [menuMounted, setMenuMounted] = useState(false);
  useEffect(() => {
    if (menuOpen) { setMenuMounted(true); return; }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => { setMenuMounted(false); setMobileServiceOpen(false); setMobileMoreOpen(false); }, reduce ? 0 : 240);
    return () => window.clearTimeout(timer);
  }, [menuOpen]);
  const [desktopMenu, setDesktopMenu] = useState<"service" | "more" | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (response) => (response.ok ? response.json() : null))
      .then((data) => {
        setUser(data?.user || null);
        setStaffAccess(Boolean(data?.staffAccess));
      })
      .catch(() => {
        setUser(null);
        setStaffAccess(false);
      });
  }, [pathname]);

  useEffect(() => {
    setDesktopMenu(null);
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.body.classList.toggle("mobile-nav-open", menuOpen);
    if (!menuOpen) return () => document.body.classList.remove("mobile-nav-open");

    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previous;
      document.body.classList.remove("mobile-nav-open");
    };
  }, [menuOpen]);

  const owner = Boolean(user && (user.role === "owner" || user.email.toLowerCase() === OWNER_EMAIL.toLowerCase()));
  const staff = Boolean(user && !owner && staffAccess);

  const openMenu = (menu: "service" | "more") => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setDesktopMenu(menu);
  };

  const closeMenu = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setDesktopMenu(null), 120);
  };

  // Escape closes whichever menu is open and returns focus to its button.
  useEffect(() => {
    if (!desktopMenu && !menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (desktopMenu) {
        document.getElementById(`desktop-${desktopMenu}-button`)?.focus();
        setDesktopMenu(null);
      }
      if (menuOpen) {
        setMenuOpen(false);
        document.getElementById("mobile-menu-button")?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [desktopMenu, menuOpen]);

  const openSupport = () => {
    window.dispatchEvent(new Event("open-support"));
    setMenuOpen(false);
  };

  return (
    <>
      <header className="mobile-site-header sticky top-0 z-50 border-b border-black/[.07] bg-[#faf9f7]/92 text-[#111] shadow-[0_10px_30px_rgba(23,20,17,.035)] backdrop-blur-2xl">
        <div className="mx-auto flex h-[76px] max-w-[1440px] items-center justify-between gap-2 px-5 sm:px-8 lg:gap-6">
          <a href="/" aria-label="Car Dash Detailing home" className="group flex shrink-0 items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-full border border-black/[.08] bg-white shadow-[0_6px_18px_rgba(23,20,17,.06)] transition-transform duration-300 group-hover:scale-[1.03]"><img src={HOME_LOGO} alt="" width={40} height={40} className="h-9 w-9 rounded-full object-contain" /></span>
            <div className="hidden min-[445px]:block leading-none">
              <span className="block text-[14px] font-bold tracking-[.1em]">CAR DASH</span>
              <span className="mt-1.5 block text-[8px] font-semibold uppercase tracking-[.22em] text-black/38">Mobile detailing</span>
            </div>
          </a>

          <nav className="hidden items-center gap-6 text-[12px] font-medium tracking-[.01em] text-black/65 lg:flex" aria-label="Main navigation">
            {mainLinks.map(([href, label]) => (
              <a key={href} href={href} className="border-b border-transparent py-2 hover:border-black hover:text-black">{label}</a>
            ))}

            <div className="relative" onMouseEnter={() => openMenu("service")} onMouseLeave={closeMenu} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) closeMenu(); }}>
              <button id="desktop-service-button" type="button" aria-expanded={desktopMenu === "service"} aria-controls="desktop-service-menu" onClick={() => setDesktopMenu(desktopMenu === "service" ? null : "service")} className="flex items-center gap-1.5 border-b border-transparent py-2 hover:border-black hover:text-black">
                Services
                <svg viewBox="0 0 20 20" fill="none" className={`h-3.5 w-3.5 transition-transform ${desktopMenu === "service" ? "rotate-180" : ""}`}><path d="m5.5 7.5 4.5 4.5 4.5-4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
              <div id="desktop-service-menu" className={`absolute left-1/2 top-full w-[390px] -translate-x-1/2 pt-5 transition-[opacity,transform,visibility] duration-200 ${desktopMenu === "service" ? "visible pointer-events-auto translate-y-0 opacity-100" : "invisible pointer-events-none -translate-y-1 opacity-0"}`}>
                <div className="max-h-[calc(100dvh-140px)] overflow-y-auto rounded-2xl border border-black/[.08] bg-white/96 p-2 shadow-[0_22px_60px_rgba(23,20,17,.14)] backdrop-blur-xl">
                  <p className="px-3 pb-2 pt-2 text-[9px] font-semibold uppercase tracking-[.16em] text-black/35">Detailing</p>
                  {[...detailingLinks, ...specialtyLinks].map(([href, label, description]) => (
                    <a key={href} href={href} className="block rounded-md px-3 py-3 hover:bg-black/[.035]">
                      <span className="block text-sm font-semibold text-[#111]">{label}</span>
                      <span className="mt-1 block text-xs leading-5 text-black/42">{description}</span>
                    </a>
                  ))}
                </div>
              </div>
            </div>

            <div className="relative" onMouseEnter={() => openMenu("more")} onMouseLeave={closeMenu} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) closeMenu(); }}>
              <button id="desktop-more-button" type="button" aria-expanded={desktopMenu === "more"} aria-controls="desktop-more-menu" onClick={() => setDesktopMenu(desktopMenu === "more" ? null : "more")} className="flex items-center gap-1.5 border-b border-transparent py-2 hover:border-black hover:text-black">
                More
                <svg viewBox="0 0 20 20" fill="none" className={`h-3.5 w-3.5 transition-transform ${desktopMenu === "more" ? "rotate-180" : ""}`}><path d="m5.5 7.5 4.5 4.5 4.5-4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
              <div id="desktop-more-menu" className={`absolute left-1/2 top-full w-[330px] -translate-x-1/2 pt-5 transition-[opacity,transform,visibility] duration-200 ${desktopMenu === "more" ? "visible pointer-events-auto translate-y-0 opacity-100" : "invisible pointer-events-none -translate-y-1 opacity-0"}`}>
                <div className="rounded-2xl border border-black/[.08] bg-white/96 p-2 shadow-[0_22px_60px_rgba(23,20,17,.14)] backdrop-blur-xl">
                  {moreLinks.map(([href, label, description]) => (
                    <a key={href} href={href} className="block rounded-md px-3 py-3 hover:bg-black/[.035]">
                      <span className="block text-sm font-semibold text-[#111]">{label}</span>
                      <span className="mt-1 block text-xs leading-5 text-black/42">{description}</span>
                    </a>
                  ))}
                  <button onClick={openSupport} className="block w-full rounded-md px-3 py-3 text-left hover:bg-black/[.035]">
                    <span className="block text-sm font-semibold text-[#111]">Support</span>
                    <span className="mt-1 block text-xs leading-5 text-black/42">Open the website support chat.</span>
                  </button>
                </div>
              </div>
            </div>
          </nav>

          <div className="hidden items-center gap-4 lg:flex">
            <a href={user ? "/dashboard" : "/login"} className="inline-flex items-center gap-1.5 text-xs font-semibold text-black/65 hover:text-black"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-4 w-4" aria-hidden="true"><circle cx="10" cy="6.75" r="3.25"/><path d="M3.75 16.5c.9-3 3.3-4.5 6.25-4.5s5.35 1.5 6.25 4.5" strokeLinecap="round"/></svg>{user ? "My account" : "Log in"}</a>
            {staff && <a href="/admin/dashboard" className="text-xs font-medium text-black/55 hover:text-black">Staff</a>}
            {owner && <a href="/owner/dashboard" className="text-xs font-medium text-black/55 hover:text-black">Owner</a>}
            <a href="/quote" className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full border border-[#d6b779]/60 px-3 text-xs font-semibold text-[#e5c995] hover:border-[#e5c995]">Request a Quote</a>
            <a href="/#book" className="rounded-full bg-[#111] px-5 py-2.5 text-xs font-semibold text-white shadow-[0_8px_24px_rgba(23,20,17,.12)] hover:bg-black">Book now</a>
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <a href="/quote" className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full border border-[#d6b779]/60 px-3 text-xs font-semibold text-[#e5c995] hover:border-[#e5c995]">Request a Quote</a>
            <a href="/#book" className="rounded-full bg-[#171411] px-4 py-2.5 text-xs font-bold text-white">Book now</a>
            <button id="mobile-menu-button" type="button" onClick={() => setMenuOpen(!menuOpen)} aria-expanded={menuOpen} aria-controls="car-dash-mobile-menu" className="grid h-10 w-10 place-items-center rounded-full border border-black/10 bg-white shadow-sm" aria-label={menuOpen ? "Close menu" : "Open menu"}>
            <svg viewBox="0 0 24 24" fill="none" className="menu-icon h-5 w-5" data-open={menuOpen} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path className="menu-icon-top" d="M4 7h16"/><path className="menu-icon-mid" d="M4 12h16"/><path className="menu-icon-bottom" d="M4 17h16"/></svg>
            </button>
          </div>
        </div>

        <div className="border-t border-white/10 bg-neutral-950">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 px-3 sm:px-8">
            <span className="hidden text-xs tracking-wide text-neutral-400 sm:block">South Elgin, Illinois · Mobile detailing</span>
            <a href={`tel:${BUSINESS_PHONE}`} aria-label={`Call Car Dash at ${BUSINESS_PHONE_DISPLAY}`} className="inline-flex min-h-11 items-center px-3 text-base font-bold text-[#e5c995] hover:underline">
              {BUSINESS_PHONE_DISPLAY}
            </a>
            <a href={user ? "/dashboard" : "/login"} className="inline-flex min-h-11 items-center gap-2 px-3 text-sm font-semibold text-neutral-100 hover:text-[#e5c995] lg:hidden">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-4 w-4" aria-hidden="true"><circle cx="10" cy="6.75" r="3.25"/><path d="M3.75 16.5c.9-3 3.3-4.5 6.25-4.5s5.35 1.5 6.25 4.5" strokeLinecap="round"/></svg>
              {user ? "My account" : "Log in"}
            </a>
          </div>
        </div>

        {menuMounted && (
          <div id="car-dash-mobile-menu" data-state={menuOpen ? "open" : "closed"} inert={!menuOpen} className="mobile-menu-panel border-t border-black/[.08] bg-[#faf9f7] lg:hidden">
            <div className="mm-scroll mx-auto max-h-[calc(100vh-105px)] max-w-[1440px] overflow-y-auto px-5 py-5 sm:px-8">
              <section className="mm-quick" aria-labelledby="mm-quick-title">
                <p id="mm-quick-title" className="mm-label">Quick book</p>
                <div className="mm-quick-grid">
                  {[
                    ["/?pricingPage=packages#book", "Full detail", "Inside + out"],
                    ["/?pricingPage=interior#book", "Interior", "Cabin only"],
                    ["/?pricingPage=exterior#book", "Exterior", "Wash + protect"],
                  ].map(([href, label, note]) => (
                    <a key={href} href={href} onClick={() => setMenuOpen(false)} className="mm-tile">
                      <span className="mm-tile-title">{label}</span>
                      <span className="mm-tile-note">{note}</span>
                      <svg viewBox="0 0 20 20" className="mm-tile-arrow" aria-hidden="true"><path d="M5 10h10M11 6l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    </a>
                  ))}
                </div>
                <a href="/quote" onClick={() => setMenuOpen(false)} className="mm-quote">Not sure what you need? <span>Request a quote</span></a>
              </section>
              <nav className="mm-nav" aria-label="Mobile navigation">
                {mainLinks.map(([href, label]) => (
                  <a key={href} href={href} className="mm-row" onClick={() => setMenuOpen(false)}>
                    <span>{label}</span>
                    <svg viewBox="0 0 20 20" className="mm-chevron" aria-hidden="true"><path d="m8 5 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  </a>
                ))}
                <button type="button" onClick={() => { setMobileServiceOpen(!mobileServiceOpen); setMobileMoreOpen(false); }} aria-expanded={mobileServiceOpen} aria-controls="mobile-services-links" className="mm-row"><span>Services</span><PlusMinus open={mobileServiceOpen} /></button>
                <div id="mobile-services-links" className="mobile-sub" data-open={mobileServiceOpen} inert={!mobileServiceOpen}><div className="mobile-sub-inner"><div className="mm-sub">{[...detailingLinks, ...specialtyLinks].map(([href,label]) => <a key={href} href={href} className="mm-sub-link" onClick={() => setMenuOpen(false)}>{label}</a>)}</div></div></div>
                <button type="button" onClick={() => { setMobileMoreOpen(!mobileMoreOpen); setMobileServiceOpen(false); }} aria-expanded={mobileMoreOpen} aria-controls="mobile-more-links" className="mm-row"><span>More</span><PlusMinus open={mobileMoreOpen} /></button>
                <div id="mobile-more-links" className="mobile-sub" data-open={mobileMoreOpen} inert={!mobileMoreOpen}><div className="mobile-sub-inner"><div className="mm-sub">{moreLinks.map(([href,label]) => <a key={href} href={href} className="mm-sub-link" onClick={() => setMenuOpen(false)}>{label}</a>)}<button type="button" onClick={openSupport} className="mm-sub-link">Support chat</button></div></div></div>
              </nav>
              <div className="mm-actions">
                <a href="/#book" className="mm-primary" onClick={() => setMenuOpen(false)}>Book a detail</a>
                <div className="mm-secondary-row">
                  <a href={user ? "/dashboard" : "/login"} className="mm-secondary">{user ? "My account" : "Log in"}</a>
                  {staff && <a href="/admin/dashboard" className="mm-secondary">Staff</a>}
                  {owner && <a href="/owner/dashboard" className="mm-secondary">Owner</a>}
                </div>
              </div>
            </div>
          </div>
        )}
      </header>
    </>
  );
}

/** A plus whose upright bar folds away into a minus when its section opens. */
function PlusMinus({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className="plus-minus h-4 w-4" data-open={open} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <path d="M3 8h10" />
      <path className="plus-minus-bar" d="M8 3v10" />
    </svg>
  );
}
