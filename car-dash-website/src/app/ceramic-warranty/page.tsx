import type { Metadata } from "next";
import CeramicRecordLookup from "@/components/CeramicRecordLookup";

export const metadata: Metadata = {
  title: "Ceramic warranty lookup",
  description: "Look up your Car Dash ceramic coating installation using the 20-digit ID on your aftercare sheet.",
  robots: { index: false, follow: false },
};
export default function CeramicWarrantyPage() {
  return <CeramicRecordLookup ceramicOnly />;
}
