# Mobile travel fee rollout

The site calculates one-way driving time server-side using Google Maps Routes API, with legacy Distance Matrix fallback for older enabled projects. The private origin must never be added to the source repository or a `NEXT_PUBLIC_` environment variable.

Production configuration:
- `TRAVEL_FEE_ORIGIN`: private dispatch address, configured as a sensitive server-side Vercel environment variable.
- `GOOGLE_ROUTES_API_KEY`: sensitive server-side key authorized for the Google Maps Routes API (the existing `GOOGLE_PLACES_API_KEY` is the fallback if suitable).
- `NEXTAUTH_SECRET`: existing server-side secret used to sign short-lived address-bound fee quotes.
- `NEXT_PUBLIC_TRAVEL_FEES_ENABLED`: set to `true` only when routing is configured and ready for production; a new build is required. When unset, no automatic travel fees apply and regular online bookings remain available.

Never publish keys or the private dispatch address. Check the public booking review with a valid public address; do not submit a real booking. Confirm fees on both near and far destinations, and confirm an above-threshold service does not incur a fee. If routing becomes unavailable, customers are offered a custom quote instead of receiving a false or guessed fee. Disable the rollout flag and redeploy if provider issues persist.

Run pure policy and provider-mock tests with `npx tsx tests/travel-fee.test.ts`.
