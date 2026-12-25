import { createHash, randomBytes } from "node:crypto";
import { loyaltyPhone } from "./loyalty-bookings";
import { loyaltyTotals, type LoyaltyCard } from "./loyalty";

export const PORTAL_PREFIX = "loyalty-portal:v1:";
export const validPortalToken = (token: string) => /^[A-Za-z0-9_-]{43}$/.test(token);
export const newPortalToken = () => randomBytes(32).toString("base64url");

export function customerPortalKey(card: Pick<LoyaltyCard, "customer" | "phone">) {
  const name = card.customer.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
  const phone = loyaltyPhone(card.phone);
  if (!name || phone.length < 10 || phone.length > 15) return "";
  return PORTAL_PREFIX + createHash("sha256").update(JSON.stringify([name, phone])).digest("hex");
}

/** Never expose phone, VIN, booking references, staff notes, email or raw ledger entries. */
export function publicVehicleCards(cards: LoyaltyCard[], key: string) {
  if (!key.startsWith(PORTAL_PREFIX)) return [];
  return cards.filter(card => customerPortalKey(card) === key).map(card => {
    const { earned, redeemed, balance, rewards, progress } = loyaltyTotals(card);
    return { vehicle: card.vehicle, earned, redeemed, balance, rewards, progress };
  });
}
