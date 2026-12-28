// Rollout gate: keep existing bookings working until the production mapping
// API has been enabled and verified. Set at build time for both website and API.
export const TRAVEL_FEES_ENABLED = process.env.NEXT_PUBLIC_TRAVEL_FEES_ENABLED === "true";

// Shared eligibility; amounts are calculated exclusively on the server.
// Use the selected vehicle's regular package/service price, not add-ons or coupons.
// An accepted custom quote is already an agreed total.
export function needsTravelFee(basePrice: number | null, acceptedQuote: boolean) {
  return !acceptedQuote && basePrice != null && Number.isFinite(basePrice) && basePrice > 0 && basePrice <= 209;
}
