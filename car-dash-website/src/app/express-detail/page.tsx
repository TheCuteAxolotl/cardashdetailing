import type { Metadata } from "next";
import { BUSINESS_PHONE, BUSINESS_PHONE_DISPLAY } from "@/lib/constants";
import { pageMetadata } from "@/lib/seo";
import styles from "./express-detail.module.css";
import { getSiteContent } from "@/lib/site-content";
import { parseBookingPricingConfig, undercarriageService, UNDERCARRIAGE_DESCRIPTION } from "@/lib/booking-pricing";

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

export default async function ExpressDetailPage() {
  const content = await getSiteContent();
  const undercarriage = undercarriageService(parseBookingPricingConfig(content.bookingPricingConfig));
  return (
    <main className={`min-h-screen ${styles.page}`}>
      <section className="mx-auto max-w-[1120px] px-5 py-12 sm:px-8 sm:py-20">
        <div className={`border-t-4 pt-7 ${styles.accentRule}`}>
          <h1 className="text-4xl font-semibold leading-[1.05] tracking-[-.05em] sm:text-6xl">Car Dash Express</h1>
          <p className="mt-4 text-xl font-medium sm:text-2xl">A cleaner car. Without the full detail price.</p>
          <p className={`mt-3 max-w-2xl text-base leading-7 ${styles.muted}`}>Affordable mobile cleaning with universal pricing for standard passenger cars, SUVs and pickups. No subscription or previous detail required.</p>
        </div>
        <div className="mt-10 space-y-8">
          {groups.map((group) => (
            <section key={group.heading} aria-label={group.heading} className={`overflow-hidden rounded-2xl border ${styles.group}`}>
              <h2 className={`px-5 py-4 text-lg font-semibold sm:px-7 ${styles.sectionHeading}`}>{group.heading}</h2>
              <div className={`hidden grid-cols-[1fr_8rem_7rem_10rem] items-center gap-4 px-7 py-3 text-sm font-semibold md:grid ${styles.tableHeading}`}>
                <span>Service / what’s included</span><span>Service time</span><span>Price</span><span>Request quote</span>
              </div>
              {group.services.map((service, index) => (
                <article key={service.name} className={`grid gap-4 border-t px-5 py-6 md:grid-cols-[1fr_8rem_7rem_10rem] md:items-center md:px-7 ${styles.service} ${index % 2 ? styles.alternate : ""}`}>
                  <div>
                    <h3 className="text-xl font-semibold tracking-tight">{service.name}</h3>
                    <ul className={`mt-3 list-disc space-y-1 pl-5 text-base leading-6 ${styles.muted}`}>
                      {service.features.map((feature) => <li key={feature}>{feature}</li>)}
                    </ul>
                  </div>
                  <div className={`text-base font-medium ${styles.muted}`}>Up to {service.minutes} min</div>
                  <div className={`text-3xl font-semibold tracking-tight ${styles.price}`}>${service.price}</div>
                  <div className="flex flex-col gap-2">
                    <a href={`/quote?package=${encodeURIComponent("Car Dash Express – " + service.name)}`} className={`inline-flex min-h-11 items-center justify-center rounded-full px-4 py-3 text-sm font-semibold ${styles.quote}`}>Request quote</a>
                    {undercarriage && <a href={`/quote?package=${encodeURIComponent("Car Dash Express – " + service.name + " + " + undercarriage.title + " ($" + undercarriage.price.toFixed(0) + " add-on)")}`} className={`text-center text-xs underline underline-offset-4 ${styles.gold}`}>Add undercarriage +${undercarriage.price.toFixed(0)}</a>}
                  </div>
                </article>
              ))}
            </section>
          ))}
        </div>
        {undercarriage && <section className={`mt-8 rounded-2xl border p-6 sm:p-8 ${styles.info}`}>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div><h2 className="text-2xl font-semibold">{undercarriage.title} <span className={styles.price}>${undercarriage.price.toFixed(0)}</span></h2>
              <p className={`mt-2 max-w-2xl text-sm leading-6 ${styles.muted}`}>{UNDERCARRIAGE_DESCRIPTION} Available standalone or as an Express add-on.</p>
            </div><a href={`/?service=${undercarriage.id}#book`} className={`inline-flex min-h-11 items-center justify-center rounded-full px-5 py-3 text-sm font-semibold ${styles.quote}`}>Book standalone</a>
          </div>
        </section>}
        <section className={`mt-10 rounded-2xl border p-6 sm:p-8 ${styles.info}`}>
          <h2 className="text-2xl font-semibold tracking-tight">How Express works</h2>
          <div className="mt-5 grid gap-6 sm:grid-cols-3">
            <div><h3 className={`font-semibold ${styles.gold}`}>One price</h3><p className={`mt-2 text-base leading-6 ${styles.muted}`}>Same rate for standard passenger cars, SUVs and pickups.</p></div>
            <div><h3 className={`font-semibold ${styles.gold}`}>Your priorities</h3><p className={`mt-2 text-base leading-6 ${styles.muted}`}>We focus on what matters most within your selected service time.</p></div>
            <div><h3 className={`font-semibold ${styles.gold}`}>We come to you</h3><p className={`mt-2 text-base leading-6 ${styles.muted}`}>Mobile cleaning within our South Elgin service area.</p></div>
          </div>
          <p className={`mt-6 border-t pt-4 text-sm leading-6 ${styles.rule} ${styles.muted}`}>Service times are maximums. Express is a refresh, not a full detail. Heavy buildup, extraction, pet hair and stain removal may require additional service.</p>
        </section>
        <div className={`mt-9 flex flex-col gap-4 border-t pt-6 sm:flex-row sm:items-center sm:justify-between ${styles.rule}`}>
          <a href="/car-detailing-packages" className={`font-semibold underline underline-offset-4 ${styles.gold}`}>Looking for a deep clean? View Premium Service.</a>
          <a href={`tel:${BUSINESS_PHONE}`} className={`font-semibold ${styles.gold}`}>Call {BUSINESS_PHONE_DISPLAY}</a>
        </div>
      </section>
    </main>
  );
}
