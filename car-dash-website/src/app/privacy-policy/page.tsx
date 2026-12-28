import type { Metadata } from "next";
import { BUSINESS_EMAIL, pageMetadata } from "@/lib/seo";
import { BUSINESS_PHONE, BUSINESS_PHONE_DISPLAY } from "@/lib/constants";

export const metadata: Metadata = pageMetadata({
  title: 'Privacy Policy',
  description: 'Privacy Policy for Car Dash Detailing, including quote requests, accounts, SMS consent, bookings, support, and data retention.',
  path: '/privacy-policy',
});

const effectiveDate = "December 3, 2026";

export default function PrivacyPolicyPage() {
  return (
    <section className="legal-luxury px-5 py-20 text-white sm:px-8 lg:px-10">
      <div className="mx-auto max-w-4xl">
        <p className="text-[10px] font-semibold uppercase tracking-[.24em] text-white/36">Legal · Car Dash</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-[-.04em] sm:text-5xl">Privacy Policy</h1>
        <p className="mt-4 text-sm text-white/45">Effective {effectiveDate}</p>

        <div className="legal-copy mt-12 space-y-0 text-[15px] leading-7 text-white/64">
          <section className="legal-section">
            <h2 className="text-xl font-semibold text-white">Overview</h2>
            <p className="mt-3">
              Car Dash Detailing respects your privacy. This Privacy Policy explains what information we collect through
              cardashdetailing.com, how we use it, and the choices available to you when you request a quote, book a service,
              create an account, use support or quote chat, or otherwise contact us.
            </p>
          </section>

          <section className="legal-section">
            <h2 className="text-xl font-semibold text-white">Information we collect</h2>
            <p className="mt-3">
              Depending on how you use the website, we may collect information such as your name, email address, phone number,
              account information, vehicle details, service selections, appointment preferences, service address, quote, booking-chat, and support
              messages, photos you choose to upload, booking history, and other information you provide to us. We may also collect
              limited technical and security information needed to operate and protect the website, such as authentication data,
              device or browser information, and network identifiers used for fraud or abuse prevention.
            </p>
          </section>

          <section className="legal-section">
            <h2 className="text-xl font-semibold text-white">How we use information</h2>
            <p className="mt-3">
              We use information to provide and improve our detailing services, respond to quote and support requests, manage
              customer accounts and saved vehicles, schedule and manage bookings, communicate about appointments, maintain service
              and warranty records, prevent abuse, troubleshoot the website, and comply with legal obligations.
            </p>
          </section>

          <section className="legal-section">
            <h2 className="text-xl font-semibold text-white">SMS and mobile information</h2>
            <p className="mt-3">
              If you separately opt in to SMS, Car Dash Detailing may send transactional or customer-care text messages related to
              your quote requests, appointments, appointment reminders, service updates, and payment confirmations. We keep a record
              of when and how you opted in or out. Message frequency varies. Message and data rates may apply. Reply STOP
              to opt out or HELP for help.
            </p>
            <p className="mt-3">
              Mobile information, including phone numbers and SMS opt-in data or consent, will not be sold or shared with third
              parties or affiliates for their marketing or promotional purposes. We may share information with service providers
              that help us deliver requested communications or operate our services, but text messaging originator opt-in data and
              consent will not be shared with third parties for their own marketing.
            </p>
          </section>

          <section className="legal-section">
            <h2 className="text-xl font-semibold text-white">Service providers</h2>
            <p className="mt-3">
              We may use service providers to host the website, store data, deliver email or SMS communications, process website
              requests, or provide other infrastructure. When you review an applicable mobile booking, we send the service address to our mapping provider (Google Maps) to estimate travel and calculate the fee. These providers may process information only as needed to perform services
              for Car Dash Detailing and are subject to their own privacy and security obligations.
            </p>
          </section>

          <section className="legal-section">
            <h2 className="text-xl font-semibold text-white">Cookies and authentication</h2>
            <p className="mt-3">
              The website may use cookies or similar browser storage that are necessary for features such as account login,
              authentication, security, and site preferences. We do not use SMS consent as a condition of purchasing or requesting
              a service.
            </p>
          </section>

          <section className="legal-section">
            <h2 className="text-xl font-semibold text-white">Data retention and security</h2>
            <p className="mt-3">
              We retain information for as long as reasonably necessary to provide services, maintain business and warranty records,
              resolve disputes, enforce agreements, and meet legal obligations. We use reasonable administrative and technical
              safeguards, but no internet service or storage system can be guaranteed to be completely secure.
            </p>
          </section>

          <section className="legal-section">
            <h2 className="text-xl font-semibold text-white">Your choices</h2>
            <p className="mt-3">
              You may choose not to opt in to SMS and can still request or purchase services. Without SMS consent, we send booking
              confirmations, appointment reminders, and important service updates by email. If you have opted in to SMS, you can
              reply STOP to unsubscribe at any time, or use the &quot;Text message preferences&quot; link in any of our emails. You may contact us to ask questions about your information or request updates
              to information you have provided, subject to legal and recordkeeping requirements.
            </p>
            <p className="mt-3">
              Signed-in customers can also permanently delete their account from the Account page. Account deletion removes the
              account and data directly linked to it. Information submitted outside the account system, such as certain support
              requests or public reviews, may be retained when needed for legitimate business, security, or legal purposes.
            </p>
          </section>

          <section className="legal-section">
            <h2 className="text-xl font-semibold text-white">Changes to this policy</h2>
            <p className="mt-3">
              We may update this Privacy Policy as our services or legal requirements change. The effective date at the top of this
              page will show when the policy was last updated.
            </p>
          </section>

          <section className="legal-section">
            <h2 className="text-xl font-semibold text-white">Contact us</h2>
            <p className="mt-3">
              Questions about this Privacy Policy can be sent to{" "}
              <a className="text-[#6EAEC6] hover:text-[#6EAEC6]" href={`mailto:${BUSINESS_EMAIL}`}>
                cardashdetailing.il@gmail.com
              </a>{" "}
              or by calling{" "}
              <a className="text-[#6EAEC6] hover:text-[#6EAEC6]" href={`tel:${BUSINESS_PHONE}`}>{BUSINESS_PHONE_DISPLAY}</a>.
            </p>
          </section>
        </div>
      </div>
    </section>
  );
}

