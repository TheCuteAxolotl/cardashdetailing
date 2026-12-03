export const mail: { to: string; subject: string }[] = [];
export const mailMode = { connected: true, fail: 0 as number };
export async function emailConfig() { return mailMode.connected ? { encrypted: "x", connectedAt: "" } : null; }
export async function gmailPassword() { return "pw"; }
export function smtpClient() {
  return { close() {}, async sendMail(m: any) {
    if (mailMode.fail) { const e: any = new Error("smtp " + mailMode.fail); e.responseCode = mailMode.fail; throw e; }
    mail.push({ to: m.to, subject: m.subject }); return { messageId: "<m" + mail.length + ">", rejected: [] };
  } };
}
export async function withMailbox() { return []; }
