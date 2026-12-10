import type { Metadata } from "next";
import MaintenanceCheckoutForm from "@/components/MaintenanceCheckoutForm";
import { PUBLIC_MAINTENANCE_PLANS, STANDARD_MAINTENANCE_PLAN } from "@/lib/maintenance-plans";

export const metadata: Metadata = {
  title: "Ceramic Maintenance Membership | Car Dash Detailing",
  description: "Choose monthly ceramic maintenance or a coating-safe hand wash every two weeks.",
};

export default function MaintenancePage() {
  return (
    <main className="customer-app min-h-screen text-white">
      <section className="border-b border-white/8">
        <div className="mx-auto max-w-[1280px] px-5 py-16 sm:px-8 sm:py-20 lg:px-12 lg:py-24">
          <p className="text-[10px] font-semibold uppercase tracking-[.24em] text-white/36">Maintenance membership</p>
          <h1 className="mt-5 max-w-4xl text-5xl font-semibold leading-[.9] tracking-[-.065em] sm:text-6xl lg:text-7xl">
            Keep your ceramic-coated car clean between details.
          </h1>
          <p className="mt-6 max-w-2xl text-base leading-8 text-white/48">
            Choose monthly ceramic maintenance or a hand wash every two weeks.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-[1180px] px-5 py-12 sm:px-8 sm:py-16 lg:px-12 lg:py-20">
        <MaintenanceCheckoutForm
          publicPlans={PUBLIC_MAINTENANCE_PLANS}
          planName={STANDARD_MAINTENANCE_PLAN.name}
          description={STANDARD_MAINTENANCE_PLAN.description}
          amountCents={STANDARD_MAINTENANCE_PLAN.amountCents}
        />
        <p className="mt-6 max-w-2xl text-sm leading-6 text-white/55">
          Ethos owners: the every-two-weeks plan is designed for the wash portion of your aftercare.
          The monthly plan alone does not meet Ethos&apos;s wash schedule. Registration, other maintenance
          and documentation are still required. See the{" "}
          <a href="https://ethoscarcare.com/pages/warranty" className="underline underline-offset-2">Ethos warranty terms</a>.
        </p>
      </section>
    </main>
  );
}
