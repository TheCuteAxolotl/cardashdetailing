import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "./scroll-reveal.css";
import "./editorial-theme.css";
import "./owner-command-center.css";
import "./graphite-theme.css";
import "./glass-theme.css";
import "./owner-studio.css";
import SiteChrome from "@/components/SiteChrome";
import StructuredData from "@/components/StructuredData";
import { localBusinessSchema, SITE_URL } from "@/lib/seo";
import { getSiteContent } from "@/lib/site-content";
import { prisma } from "@/lib/prisma";
import { parsePromotions, PROMOTIONS_KEY } from "@/lib/promotions";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Car Dash Detailing | Mobile Detailing in South Elgin, IL",
    template: "%s | Car Dash Detailing",
  },
  description:
    "Mobile car and marine detailing based in South Elgin, Illinois. Interior detailing, exterior detailing, paint correction, ceramic coatings, and condition-based exact quotes.",
  applicationName: "Car Dash Detailing",
  category: "automotive detailing",
  // Google Search should see a single canonical, stable, crawlable favicon URL.
  // Keep the legacy /favicon.ico route for backward compatibility.
  icons: {
    icon: [{ url: "/favicon.png", type: "image/png", sizes: "64x64" }],
    apple: [{ url: "/favicon.png", type: "image/png", sizes: "64x64" }],
  },
  openGraph: {
    siteName: "Car Dash Detailing",
    type: "website",
    locale: "en_US",
  },
  twitter: { card: "summary_large_image" },
  robots: { index: true, follow: true },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const siteContent = await getSiteContent();
  // Announcement settings are read on the server so the bar renders with the
  // page (no pop-in or layout shift). Falls back to defaults if unavailable.
  const promotions = await prisma.siteContent.findUnique({ where: { key: PROMOTIONS_KEY } })
    .then((row) => parsePromotions(row?.value)).catch(() => parsePromotions(null));

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased bg-[#171411] text-[#F7F5F2]`}
    >
      <body className="editorial-theme flex min-h-screen flex-col bg-[#171411] text-[#F7F5F2]">
        <StructuredData data={localBusinessSchema} />
        <SiteChrome footerBlurb={siteContent.footerBlurb} initialSiteContent={siteContent} initialPromotions={promotions}>{children}</SiteChrome>
      </body>
    </html>
  );
}
