export const smsCalls: { to: string; body: string }[] = [];
export const smsMode = { fail: false };
export async function sendCustomerSmsWithHistory(input: { to: string; body: string }) {
  // Mirror the real hard gate in twilio-sms: opted-out numbers are never texted.
  const { phoneHasOptedOut } = await import("@/lib/notify/consent");
  if (await phoneHasOptedOut(input.to)) return { sent: false, reason: "opted_out" };
  if (smsMode.fail) return { sent: false, reason: "twilio_error" };
  smsCalls.push(input);
  return { sent: true, sid: "SM" + smsCalls.length };
}
