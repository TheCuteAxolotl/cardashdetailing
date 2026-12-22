import PricingMediaStrip from "@/components/PricingMediaStrip";
import SitePhoto from "@/components/SitePhoto";

const coatingPackages = [
  {
    id: "3-year",
    eyebrow: "3-year protection",
    name: "GYEON Mohs",
    description: "A solid long-term coating if you want more gloss, easier washing, and strong chemical and water resistance.",
    prices: { sedan: 599, suv: 749, truck: 799 },
    imageCategory: "ceramic-3-year",
    featured: false,
    features: [
      "Full exterior detail",
      "Chemical decontamination and clay treatment as needed",
      "Dedicated coating prep and panel wipe",
      "GYEON Mohs ceramic coating",
      "Final coating inspection and care guidance",
    ],
  },
  {
    id: "5-year",
    eyebrow: "5-year protection",
    name: "Gtechniq CSL + EXO v5",
    description: "For cars that need more paint correction first. We sharpen up the finish, then lock it in with long-term ceramic protection.",
    prices: { sedan: 899, suv: 1049, truck: 1149 },
    imageCategory: "ceramic-5-year",
    featured: true,
    features: [
      "Full exterior detail",
      "Chemical and mechanical decontamination",
      "2-step paint correction",
      "Gtechniq Crystal Serum Light base coating",
      "Gtechniq EXO v5 top coating",
      "Final coating inspection and care guidance",
    ],
  },
  {
    id: "10-year",
    eyebrow: "Up to 10-year elite protection",
    name: "Ethos Graphene Matrix PRO V3.0",
    description: "Our flagship graphene ceramic coating for a deep, glossy finish, easier maintenance and up to 10 years of manufacturer-rated protection with proper care.",
    prices: { sedan: 1299, suv: 1449, truck: 1599 },
    imageCategory: "ceramic-10-year",
    featured: false,
    features: [
      "Full exterior detail",
      "Chemical and mechanical decontamination",
      "Two-step paint correction where appropriate; additional correction quoted separately",
      "Dedicated coating prep and panel wipe",
      "Ethos Graphene Matrix PRO V3.0 application",
      "Final inspection under professional lighting",
      "Car Dash coating certificate and aftercare instructions",
      "Assistance with Ethos VIN warranty registration",
      "Limited manufacturer warranty, subject to registration and documented maintenance",
    ],
  },
] as const;

const priceRows = [
  ["Sedan", "sedan"],
  ["SUV/CRV", "suv"],
  ["Truck/3 Row SUV", "truck"],
] as const;

export default function CeramicCoatingsPage() {
  return (
    <main className="min-h-screen bg-[#EEF7F5] text-[#111]">
      <section className="border-b border-black/8 bg-[#f5f4f1] sm:px-5 lg:px-8">
        <div className="public-hero-shell mx-auto grid max-w-[1440px] gap-7 overflow-hidden bg-white px-5 py-10 sm:my-5 sm:px-8 sm:py-14 lg:my-7 lg:grid-cols-[.9fr_1.1fr] lg:items-stretch lg:px-10">
          <div className="flex flex-col justify-center py-3 lg:py-8">
            <p className="text-xs font-bold uppercase tracking-[.22em] text-[#6EAEC6]">Ceramic coating</p>
            <h1 className="mt-3 text-5xl font-semibold leading-[.94] tracking-[-.06em] sm:text-7xl">Protection starts with the paint underneath.</h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-black/52">Every coating package starts with a full exterior detail and proper prep. Higher levels add more paint correction and longer-lasting protection.</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <a href="#coating-packages" className="rounded-full bg-[#111] px-5 py-3 text-sm font-semibold text-white">See packages</a>
              <a href="/quote?package=Ceramic%20Coating" className="rounded-full bg-[#6EAEC6] px-5 py-3 text-sm font-semibold text-white">Get exact quote</a>
              <a href="/#book" className="rounded-full border border-black/12 px-5 py-3 text-sm font-semibold">Book</a>
              <a href="/ceramic-warranty" className="rounded-full border border-black/12 px-5 py-3 text-sm font-semibold">Look up your ceramic warranty</a>
            </div>
          </div>
          <div className="public-hero-media relative min-h-[320px] overflow-hidden bg-black sm:min-h-[420px]">
            <SitePhoto category="ceramic-coatings-hero" fallbackCategory="hero" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
          </div>
        </div>
      </section>

      <section id="coating-packages" className="mx-auto max-w-7xl scroll-mt-28 px-5 py-12 sm:px-8 sm:py-16">
        <div className="mb-8 max-w-3xl">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-[#6EAEC6]">Ceramic packages</p>
          <h2 className="mt-2 text-4xl font-semibold tracking-[-.05em] sm:text-5xl">Pick the protection level that makes sense for your car.</h2>
          <p className="mt-4 text-sm leading-7 text-black/52">These are starting prices. Paint condition, vehicle size, old coatings, oxidation, sanding, or extra correction can change the final quote. We’ll confirm that with you before we start.</p>
        </div>

        <div className="grid gap-5 lg:grid-cols-3">
          {coatingPackages.map((pkg) => (
            <article key={pkg.id} className={`overflow-hidden rounded-[28px] border ${pkg.featured ? "border-[#6EAEC6]/45 bg-white shadow-[0_22px_60px_rgba(0,0,0,.08)]" : "border-black/10 bg-white"}`}>
              <div className="relative h-52 overflow-hidden bg-black">
                <SitePhoto category={pkg.imageCategory} fallbackCategory="ceramic-coatings-hero" className="absolute inset-0 h-full w-full object-cover" alt={pkg.name} />
                <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/5 to-transparent" />
                <div className="absolute inset-x-5 bottom-5 flex items-end justify-between gap-4 text-white">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[.18em] text-white/65">{pkg.eyebrow}</p>
                    <h3 className="mt-1 text-2xl font-semibold tracking-[-.035em]">{pkg.name}</h3>
                  </div>
                  {pkg.featured && <span className="rounded-full bg-white px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.12em] text-[#111]">Most popular</span>}
                </div>
              </div>

              <div className="p-5 sm:p-6">
                <p className="min-h-20 text-sm leading-6 text-black/52">{pkg.description}</p>

                <div className="mt-5 overflow-hidden rounded-2xl border border-black/10 bg-[#F7F7F5]">
                  {priceRows.map(([label, key], index) => (
                    <div key={key} className={`flex items-center justify-between gap-4 px-4 py-3.5 ${index ? "border-t border-black/8" : ""}`}>
                      <span className="text-sm font-medium text-black/58">{label}</span>
                      <strong className="text-base">Starting ${pkg.prices[key]}</strong>
                    </div>
                  ))}
                </div>

                <div className="mt-5 grid gap-2">
                  {pkg.features.map((feature) => (
                    <p key={feature} className="flex gap-3 text-sm leading-6 text-black/58">
                      <span className="mt-0.5 text-[#6EAEC6]">✓</span>
                      <span>{feature}</span>
                    </p>
                  ))}
                </div>

                <a href={`/quote?package=${encodeURIComponent(pkg.name)}`} className="mt-6 inline-flex w-full justify-center rounded-full bg-[#111] px-5 py-3 text-sm font-bold text-white">Get exact quote</a>
              </div>
            </article>
          ))}
        </div>

        <div className="mt-8 rounded-[24px] border border-black/10 bg-[#111] p-6 text-white sm:p-7">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#6EAEC6]">Ethos 10-year limited manufacturer warranty</p>
          <p className="mt-3 max-w-4xl text-sm leading-7 text-white/55">The Elite package uses a coating rated by Ethos for up to 10 years. This is not an unconditional Car Dash guarantee. Register the vehicle with Ethos within 30 days of application, document hand washing every 1–2 weeks with a coating-safe pH-neutral shampoo, use a compatible topper every 4–6 weeks, perform iron/fallout decontamination every six months, and complete the annual warranty check-in. Keep the vehicle dry for 12–24 hours after application, allow three days for full cure, and avoid washing for seven days. Coverage is subject to the manufacturer’s current terms and exclusions. We can assist with registration and maintenance planning.</p>
          <a href="https://ethoscarcare.com/pages/warranty" target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex rounded-full border border-white/15 px-4 py-2.5 text-sm font-semibold">Read Ethos warranty terms and register</a>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 pb-12 sm:px-8 sm:pb-16">
        <PricingMediaStrip category="ceramic-results" />
      </section>

      <section className="border-y border-black/8 bg-[#111] text-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-12 sm:px-8 lg:grid-cols-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.2em] text-[#6EAEC6]">What ceramic coating does</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-.04em]">More gloss, easier maintenance, stronger chemical resistance, and long-term paint protection.</h2>
          </div>
          <div>
            <p className="text-sm leading-7 text-white/48">A ceramic coating won’t make the paint scratch-proof, and you’ll still need to wash the car. The finish underneath matters, which is why we handle correction and prep before the coating goes on.</p>
            <a href="/paint-correction" className="mt-5 inline-flex rounded-full border border-white/15 px-4 py-2.5 text-sm font-semibold">Learn about paint correction</a>
          </div>
        </div>
      </section>
    </main>
  );
}
