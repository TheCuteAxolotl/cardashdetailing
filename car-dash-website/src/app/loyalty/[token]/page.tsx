import type { Metadata } from "next";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import type { LoyaltyCard } from "@/lib/loyalty";
import { PORTAL_PREFIX, publicVehicleCards, validPortalToken } from "@/lib/loyalty-portal";
import { SITE_URL } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Car Dash Rewards",
  description: "Your digital vehicle loyalty card.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  applicationName: "Car Dash Rewards",
  appleWebApp: { capable: true, title: "Car Dash Rewards", statusBarStyle: "black" },
};

export default async function CustomerLoyaltyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let cards: ReturnType<typeof publicVehicleCards> = [];
  let unavailable = false;
  if (validPortalToken(token)) {
    try {
      const portal = await prisma.siteContent.findFirst({ where: { key: { startsWith: PORTAL_PREFIX }, value: token }, select: { key: true } });
      if (portal) {
        const rows = await prisma.siteContent.findMany({ where: { key: { startsWith: "owner:loyalty:" } }, select: { value: true } });
        cards = publicVehicleCards(rows.map(row => JSON.parse(row.value) as LoyaltyCard), portal.key);
      }
    } catch { unavailable = true; }
  }
  const qr = cards.length ? await QRCode.toDataURL(SITE_URL + "/loyalty/" + token, { width: 320, margin: 4, errorCorrectionLevel: "M" }) : "";
  return <main className="min-h-screen bg-[#111] px-4 py-8 text-[#f4efe5] sm:py-12">
    <div className="mx-auto max-w-md">
      <header className="mb-7 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3"><img src="/favicon.png" width={44} height={44} alt="" className="rounded-xl"/>
          <div><p className="text-sm font-bold tracking-[.19em] text-[#d6b779]">CAR DASH</p><p className="text-xs text-white/65">Detailing · Rewards</p></div></div>
        <a href="/" className="text-xs text-white/65 underline">Website</a>
      </header>
      <h1 className="font-serif text-4xl">Your loyalty cards</h1>
      <p className="mb-6 mt-2 text-sm leading-6 text-white/65">Every four completed, paid details on the same vehicle earn one free Essential Detail.</p>
      {!cards.length ? <div className="rounded-2xl border border-white/15 bg-[#191919] p-6"><h2 className="text-xl font-semibold">{unavailable ? "Temporarily unavailable" : "Card not available"}</h2><p className="mt-2 text-sm text-white/65">{unavailable ? "Please refresh and try again." : "Ask Car Dash for your current private loyalty link."}</p><a href="/" className="mt-4 inline-block text-[#d6b779] underline">Contact Car Dash</a></div> : <>
        <div className="space-y-4">{cards.map((card, i) => <article key={i} className="rounded-3xl border border-[#d6b779]/45 bg-gradient-to-br from-[#29251c] via-[#1a1917] to-[#111] p-5 shadow-lg sm:p-6">
          <p className="text-xs uppercase tracking-wider text-[#d6b779]">Vehicle loyalty</p>
          <h2 className="mt-2 text-xl font-semibold">{card.vehicle}</h2>
          <div className="my-6 grid grid-cols-4 gap-3" aria-label={Math.min(card.balance,4) + " out of 4 verified visits"}>
            {[1, 2, 3, 4].map(n => <span key={n} className={"grid aspect-square place-items-center rounded-full border text-lg font-bold " + (card.balance >= n ? "border-[#d6b779] bg-[#d6b779] text-[#111]" : "border-white/25 text-white/50")}>{card.balance >= n ? "✓" : n}</span>)}
          </div>
          <p className="text-lg font-semibold text-[#d6b779]">{card.rewards > 0 ? card.rewards + " free Essential Detail" + (card.rewards > 1 ? "s" : "") + " ready" : (4-card.progress) + " more paid detail" + (card.progress === 3 ? "" : "s") + " until your reward"}</p>
          <p className="mt-2 text-xs text-white/65">{card.earned} verified visits · {card.redeemed} rewards used</p>
          {card.rewards > 0 && <p className="mt-3 text-xs text-white/75">Show your QR code to Car Dash to verify and redeem your reward.</p>}
        </article>)}</div>
        <section className="mt-6 rounded-2xl border border-white/15 bg-[#191919] p-5 text-center">
          <h2 className="text-lg font-semibold">Your personal QR code</h2>
          <img src={qr} width={220} height={220} alt="Your loyalty card access QR code" className="mx-auto my-4 rounded-xl bg-white"/>
          <p className="text-sm text-white/65">Show this when visiting Car Dash. Keep your link private; anyone with it can view your reward progress.</p>
        </section>
        <a href="/#book" className="mt-5 block rounded-full bg-[#d6b779] py-3.5 text-center font-bold text-[#111]">Book your next detail</a>
        <a href={"/loyalty/" + token} className="mt-3 block rounded-full border border-white/25 py-3 text-center text-sm">Refresh reward balance</a>
        <details className="mt-6 rounded-2xl border border-white/15 p-4 text-sm leading-6 text-white/75">
          <summary className="cursor-pointer font-semibold text-[#f4efe5]">Save to your phone</summary>
          <p className="mt-2"><strong>iPhone:</strong> Open this page in Safari, tap Share, select Add to Home Screen, then Add. Enable Open as Web App if shown.</p>
          <p className="mt-2"><strong>Android:</strong> Open in Chrome, use the menu and choose Add to Home screen or Install.</p>
          <p className="mt-2 text-xs text-white/55">This is a free web card, not an Apple Wallet pass. Reopen the card or refresh to see updated visits.</p>
        </details>
      </>}
    </div>
  </main>;
}
