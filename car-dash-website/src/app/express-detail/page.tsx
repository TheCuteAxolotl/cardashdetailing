import type { Metadata } from "next";
import { BUSINESS_PHONE, BUSINESS_PHONE_DISPLAY } from "@/lib/constants";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Express Detail | Affordable Mobile Car Cleaning",
  description: "Car Dash Express in South Elgin: convenient, time-based mobile cleaning from $49. Universal pricing for standard passenger vehicles.",
  path: "/express-detail",
  keywords: ["express detail South Elgin", "mobile car cleaning South Elgin", "affordable car detailing Fox Valley"],
});

const groups = [
  {
    heading: "Interior or exterior",
    services: [
      { name: "Express Exterior", minutes: 30, price: 49, features: ["Foam pre-wash and hand wash", "Wheel and tire cleaning", "Exterior glass", "Microfiber drying"] },
      { name: "Express Interior", minutes: 45, price: 59, features: ["Vacuum and compressed air cleaning", "Dashboard, console and door panels", "Floor mat cleaning", "Interior glass"] },
    ],
  },
  {
    heading: "Interior + exterior",
    services: [
      { name: "Essential Maintenance", minutes: 60, price: 79, features: ["Exterior hand wash, wheels and tires", "Interior vacuum and compressed air", "Surface wipe-down and floor mats", "Interior and exterior glass"] },
      { name: "Premium Maintenance", minutes: 90, price: 119, features: ["Everything in Essential Maintenance", "Extra crevice and leather surface cleaning", "Cupholders and door jambs", "Interior UV and exterior spray paint protection", "Tire dressing"] },
    ],
  },
] as const;

export default function ExpressDetailPage() {
  return (
    <main className="min-h-screen bg-[#faf9f7] text-[#171411]">
      <section className="mx-auto max-w-[1120px] px-5 py-12 sm:px-8 sm:py-20">
        <div className="border-t-4 border-[#d6b779] pt-7">
          <h1 className="text-4xl font-semibold leading-[1.05] tracking-[-.05em] sm:text-6xl">Car Dash Express</h1>
          <p className="mt-4 text-xl font-medium sm:text-2xl">A cleaner car. Without the full detail price.</p>
          <p className="mt-3 max-w-2xl text-base leading-7 text-black/65">Affordable mobile cleaning with universal pricing for standard passenger cars, SUVs and pickups. No subscription or previous detail required.</p>
        </div>
        <div className="mt-10 space-y-8">
          {groups.map((group) => (
            <section key={group.heading} aria-label={group.heading} className="overflow-hidden rounded-2xl border border-black/10 bg-white">
              <h2 className="bg-[#202427] px-5 py-4 text-lg font-semibold text-white sm:px-7">{group.heading}</h2>
              <div className="hidden grid-cols-[1fr_8rem_7rem_10rem] items-center gap-4 bg-[#f2f3f2] px-7 py-3 text-sm font-semibold text-black/65 md:grid">
                <span>Service / what’s included</span><span>Service time</span><span>Price</span><span>Request quote</span>
              </div>
              {group.services.map((service, index) => (
                <article key={service.name} className={"grid gap-4 border-t border-black/10 px-5 py-6 md:grid-cols-[1fr_8rem_7rem_10rem] md:items-center md:px-7 " + (index % 2 ? "bg-[#faf5e7]" : "bg-white")}>
                  <div>
                    <h3 className="text-xl font-semibold tracking-tight">{service.name}</h3>
                    <ul className="mt-3 list-disc space-y-1 pl-5 text-base leading-6 text-black/65">
                      {service.features.map((feature) => <li key={feature}>{feature}</li>)}
                    </ul>
                  </div>
                  <div className="text-base font-medium text-black/70">Up to {service.minutes} min</div>
                  <div className="text-3xl font-semibold tracking-tight">${service.price}</div>
                  <a href={`/quote?package=${encodeURIComponent("Car Dash Express – " + service.name)}`} className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#171411] px-4 py-3 text-sm font-semibold text-white hover:bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a8760f]">Request quote</a>
                </article>
              ))}
            </section>
          ))}
        </div>
        <section className="mt-10 rounded-2xl bg-[#f1f1ef] p-6 sm:p-8">
          <h2 className="text-2xl font-semibold tracking-tight">How Express works</h2>
          <div className="mt-5 grid gap-6 sm:grid-cols-3">
            <div><h3 className="font-semibold text-[#85600c]">One price</h3><p className="mt-2 text-base leading-6 text-black/65">Same rate for standard passenger cars, SUVs and pickups.</p></div>
            <div><h3 className="font-semibold text-[#85600c]">Your priorities</h3><p className="mt-2 text-base leading-6 text-black/65">We focus on what matters most within your selected service time.</p></div>
            <div><h3 className="font-semibold text-[#85600c]">We come to you</h3><p className="mt-2 text-base leading-6 text-black/65">Mobile cleaning within our South Elgin service area.</p></div>
          </div>
          <p className="mt-6 border-t border-black/10 pt-4 text-sm leading-6 text-black/65">Service times are maximums. Express is a refresh, not a full detail. Heavy buildup, extraction, pet hair and stain removal may require additional service.</p>
        </section>
        <div className="mt-9 flex flex-col gap-4 border-t border-black/10 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <a href="/car-detailing-packages" className="font-semibold underline underline-offset-4">Looking for a deep clean? View Premium Service.</a>
          <a href={`tel:${BUSINESS_PHONE}`} className="font-semibold">Call {BUSINESS_PHONE_DISPLAY}</a>
        </div>
      </section>
    </main>
  );
}
