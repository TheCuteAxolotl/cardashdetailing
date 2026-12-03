export function normalizePhoneNumber(raw: string | null | undefined) {
  const value = String(raw || "").trim(); if (!value) return null;
  const digits = value.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}
export const getPublicSiteUrl = () => "https://cardashdetailing.com";
export const twilioRuntimeInfo = { configured: true };
