import { DELETED_MESSAGE } from "../deleted-message";

export type InboundReplyEvidence = { externalSid: string; body: string; createdAt: Date };
const STOP = /^(STOP|STOPALL|UNSUBSCRIBE|CANCEL|END|QUIT|OPTOUT|REVOKE)[.!\s]*$/i;
const CONTROL = /^(HELP|INFO|START|UNSTOP)[.!\s]*$/i;
const REVOCATION = /\b(?:do not|don't|dont|never|stop|please stop)\s+(?:text(?:ing)?|messag(?:e|ing)|contact(?:ing)?)\s+me\b|\b(?:wrong number|remove me|opt me out)\b/i;

/** Inbound proof only authorizes a related, manual reply, never ongoing notifications.
 *  A historical opt-out is not undone by another ordinary inbound message.
 */
export function assessInboundReply(rows: InboundReplyEvidence[], explicitOptInAt: Date | null = null) {
  const valid = rows.filter(row => row.externalSid && row.body.trim() && row.body !== DELETED_MESSAGE);
  const stop = valid.find(row => STOP.test(row.body.trim()) || REVOCATION.test(row.body.trim()));
  if (stop && (!explicitOptInAt || stop.createdAt >= explicitOptInAt)) {
    return { blocked: true, evidence: null } as const;
  }
  const evidence = valid.find(row => !STOP.test(row.body.trim()) && !CONTROL.test(row.body.trim()) && !REVOCATION.test(row.body.trim())) || null;
  return { blocked: false, evidence } as const;
}
