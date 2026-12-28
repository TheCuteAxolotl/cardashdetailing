// Shared eligibility; amounts are calculated exclusively on the server.
// Use the selected vehicle's regular package/service price, not add-ons or coupons.
// An accepted custom quote is already an agreed total.
export function needsTravelFee(basePrice: number | null, acceptedQuote: boolean) {
  return !acceptedQuote && basePrice != null && Number.isFinite(basePrice) && basePrice > 0 && basePrice <= 209;
}
