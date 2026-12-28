import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// Never import this module from a client component. The private dispatch origin
// and provider credentials are runtime environment variables, not source code.
const ANCHORS = [[12, 0], [20, 1000], [30, 2500], [35, 3500], [40, 4000], [45, 5000], [50, 6000]] as const;
const QUOTE_TTL = 30 * 60 * 1000;
const VERSION = 1;
// A deliberately limited diagnostic code, safe to log without addresses, keys,
// full provider URLs or response bodies.
export class TravelRoutingError extends Error {
  readonly code: string;
  constructor(code: string) { super("Travel routing unavailable"); this.code = code; }
}
export const TRAVEL_FEE_UNAVAILABLE = "We couldn't calculate travel for that address. Check the full street address and try again, or request a custom quote.";

export function travelFeeCents(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) throw new Error("Invalid route duration");
  const minutes = Math.ceil(seconds / 60);
  if (minutes <= ANCHORS[0][0]) return 0;
  for (let i = 1; i < ANCHORS.length; i++) {
    const [from, low] = ANCHORS[i - 1];
    const [to, high] = ANCHORS[i];
    if (minutes <= to) return Math.round(low + ((minutes - from) / (to - from)) * (high - low));
  }
  return 6000;
}

export function normalizeTravelAddress(value: string) {
  return value.replace(/\s+/g, " ").trim().slice(0, 500);
}
function addressHash(address: string) {
  return createHash("sha256").update(normalizeTravelAddress(address).toLowerCase()).digest("hex");
}
function sign(payload: string, secret: string) {
  return createHmac("sha256", secret).update("car-dash-travel-fee:" + payload).digest("base64url");
}
function configuredSecret() {
  const secret = (process.env.TRAVEL_FEE_SIGNING_SECRET || process.env.NEXTAUTH_SECRET || process.env.JWT_SECRET || "").trim();
  if (!secret) throw new Error("Travel fee signing is unavailable");
  return secret;
}

export function createTravelFeeQuote(address: string, seconds: number, now = Date.now(), secret = configuredSecret()) {
  const cents = travelFeeCents(seconds);
  const expiresAt = now + QUOTE_TTL;
  const payload = Buffer.from(JSON.stringify({ v: VERSION, addressHash: addressHash(address), cents, expiresAt })).toString("base64url");
  return { fee: cents / 100, token: payload + "." + sign(payload, secret), expiresAt };
}

// Only accept a fresh server-signed quote bound to the submitted address.
export function verifyTravelFeeQuote(token: string, address: string, now = Date.now(), secret?: string): number | null {
  try {
    if (token.length > 1024) return null;
    const [payload, signature, ...rest] = token.split(".");
    if (!payload || !signature || rest.length) return null;
    const actual = Buffer.from(signature, "base64url");
    const expected = Buffer.from(sign(payload, secret || configuredSecret()), "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    const q = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (q.v !== VERSION || q.addressHash !== addressHash(address) ||
        !Number.isSafeInteger(q.cents) || q.cents < 0 || q.cents > 6000 ||
        !Number.isSafeInteger(q.expiresAt) || q.expiresAt <= now || q.expiresAt > now + QUOTE_TTL) return null;
    return q.cents / 100;
  } catch {
    return null;
  }
}

type GeocodedWaypoint = { partialMatch?: boolean; geocoderStatus?: { code?: number }; type?: string[] };
type RoutesResponse = { routes?: { duration?: string }[]; geocodingResults?: { destination?: GeocodedWaypoint } };

export async function drivingSeconds(address: string, fetcher: typeof fetch = fetch) {
  const origin = process.env.TRAVEL_FEE_ORIGIN?.trim();
  const key = (process.env.GOOGLE_ROUTES_API_KEY || process.env.GOOGLE_PLACES_API_KEY || "").trim();
  if (!origin || !key) throw new TravelRoutingError("missing-routing-configuration");
  // Baseline road-driving time (not transient traffic), so identical services
  // do not fluctuate with traffic while the customer is booking.
  const response = await fetcher("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": "routes.duration,geocodingResults.destination",
    },
    body: JSON.stringify({ origin: { address: origin }, destination: { address: normalizeTravelAddress(address) }, travelMode: "DRIVE", routingPreference: "TRAFFIC_UNAWARE" }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    let reason = "http-" + response.status;
    const body = await response.json().catch(() => null) as { error?: { details?: { reason?: string }[] } } | null;
    const allowed = ["API_KEY_SERVICE_BLOCKED", "SERVICE_DISABLED", "BILLING_DISABLED", "API_KEY_INVALID", "API_KEY_HTTP_REFERRER_BLOCKED", "API_KEY_IP_ADDRESS_BLOCKED", "CONSUMER_INVALID"];
    const known = body?.error?.details?.find(detail => allowed.includes(detail.reason || ""))?.reason;
    if (known) reason = known;
    // Older enabled Maps projects can still use the legacy Distance Matrix API.
    // Only fall back on authorization/API availability errors, not bad addresses.
    if (response.status !== 403 && response.status !== 404) throw new TravelRoutingError("routes-" + reason);
    const query = new URLSearchParams({ origins: origin, destinations: normalizeTravelAddress(address), mode: "driving", key });
    const legacy = await fetcher("https://maps.googleapis.com/maps/api/distancematrix/json?" + query, {
      cache: "no-store", signal: AbortSignal.timeout(8000),
    });
    if (!legacy.ok) throw new TravelRoutingError("routes-" + reason + "-legacy-http-" + legacy.status);
    const data = await legacy.json() as { status?: string; destination_addresses?: string[]; rows?: { elements?: { status?: string; duration?: { value?: number } }[] }[] };
    const element = data.rows?.[0]?.elements?.[0];
    const seconds = element?.duration?.value;
    // A city-only or unmatched geocode cannot be used for fixed-price travel.
    if (data.status !== "OK") {
      const legacyReason = ["REQUEST_DENIED", "OVER_DAILY_LIMIT", "OVER_QUERY_LIMIT", "INVALID_REQUEST", "UNKNOWN_ERROR"].includes(data.status || "") ? data.status : "invalid-status";
      throw new TravelRoutingError("routes-" + reason + "-legacy-" + legacyReason);
    }
    if (element?.status !== "OK" || !/^\d/.test(data.destination_addresses?.[0] || "") || typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) throw new TravelRoutingError("legacy-unmatched-address");
    return seconds;
  }
  const data = await response.json() as RoutesResponse;
  const destination = data.geocodingResults?.destination;
  if (destination?.partialMatch || (destination?.geocoderStatus?.code ?? 0) !== 0 ||
      (destination?.type?.length && !destination.type.some(type => ["street_address", "premise", "subpremise", "establishment", "point_of_interest"].includes(type)))) throw new TravelRoutingError("unmatched-address");
  const duration = data.routes?.[0]?.duration;
  if (!duration || !/^\d+(?:\.\d+)?s$/.test(duration)) throw new TravelRoutingError("no-valid-route");
  return Number(duration.slice(0, -1));
}
