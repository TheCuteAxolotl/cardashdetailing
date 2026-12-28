import assert from "node:assert/strict";
import { needsTravelFee } from "../src/lib/travel-fee-policy";
import { travelFeeCents, createTravelFeeQuote, verifyTravelFeeQuote, drivingSeconds } from "../src/lib/travel-fee";

async function main() {
  for (const [minutes, cents] of [[0,0],[12,0],[13,125],[16,500],[19,875],[20,1000],[25,1750],[30,2500],[32,2900],[35,3500],[37,3700],[40,4000],[41,4200],[45,5000],[49,5800],[50,6000],[90,6000]]) {
    assert.equal(travelFeeCents(minutes * 60), cents);
  }
  assert.equal(travelFeeCents(12 * 60 + 1), 125);
  assert.throws(() => travelFeeCents(-1));
  assert.throws(() => travelFeeCents(NaN));
  assert.throws(() => travelFeeCents(Infinity));
  let previous = 0;
  for (let minute = 0; minute <= 100; minute++) {
    const fee = travelFeeCents(minute * 60);
    assert.ok(fee >= previous && fee <= 6000);
    previous = fee;
  }
  assert.equal(needsTravelFee(209, false), true);
  assert.equal(needsTravelFee(209.01, false), false);
  assert.equal(needsTravelFee(49, false), true);
  assert.equal(needsTravelFee(199, true), false);
  assert.equal(needsTravelFee(null, false), false);

  const address = "100 Test Street, Test City, IL";
  const secret = "test-key";
  const now = 1000000;
  const quote = createTravelFeeQuote(address, 25 * 60, now, secret);
  assert.equal(quote.fee, 17.5);
  assert.equal(verifyTravelFeeQuote(quote.token, address, now, secret), 17.5);
  assert.equal(verifyTravelFeeQuote(quote.token, "100  Test Street, Test City, IL", now, secret), 17.5);
  assert.equal(verifyTravelFeeQuote(quote.token, "200 Test Street, Test City, IL", now, secret), null);
  assert.equal(verifyTravelFeeQuote(quote.token, address, quote.expiresAt, secret), null);
  assert.equal(verifyTravelFeeQuote(quote.token, address, now, "wrong-key"), null);
  const [payload, signature] = quote.token.split(".");
  const data = JSON.parse(Buffer.from(payload, "base64url").toString());
  assert.deepEqual(Object.keys(data).sort(), ["addressHash", "cents", "expiresAt", "v"]);
  assert.equal(verifyTravelFeeQuote(Buffer.from(JSON.stringify({...data, cents: 0})).toString("base64url")+"."+signature, address, now, secret), null);

  process.env.TRAVEL_FEE_ORIGIN = "200 Dispatch Street, Test City, IL";
  process.env.GOOGLE_ROUTES_API_KEY = "test-maps-key";
  let calls = 0;
  const mockedFetch: typeof fetch = async (url, init) => {
    calls++;
    assert.equal(url, "https://routes.googleapis.com/directions/v2:computeRoutes");
    assert.equal(init?.method, "POST");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.travelMode, "DRIVE");
    assert.equal(body.routingPreference, "TRAFFIC_UNAWARE");
    assert.equal(body.origin.address, process.env.TRAVEL_FEE_ORIGIN);
    assert.equal(body.destination.address, address);
    return Response.json({ routes: [{ duration: "1500s" }], geocodingResults: { destination: { type: ["street_address"] } } });
  };
  assert.equal(await drivingSeconds(address, mockedFetch), 1500);
  assert.equal(calls, 1);
  await assert.rejects(() => drivingSeconds(address, async () => Response.json({ routes: [] })));
  await assert.rejects(() => drivingSeconds(address, async () => Response.json({ routes: [{ duration: "1500s" }], geocodingResults: { destination: { partialMatch: true } } })));
  await assert.rejects(() => drivingSeconds(address, async () => Response.json({}, { status: 500 })));
  let fallbackCalls = 0;
  assert.equal(await drivingSeconds(address, async () => ++fallbackCalls === 1
    ? Response.json({}, {status:403})
    : Response.json({status:"OK", destination_addresses:[address], rows:[{elements:[{status:"OK",duration:{value:1500}}]}]})), 1500);
  await assert.rejects(() => drivingSeconds(address, async () => Response.json({}, { status: 403 })));
  console.log("Travel fee: thresholds, interpolation, cap, exemptions, signed address-bound quotes, expiration, route requests and failures passed.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
