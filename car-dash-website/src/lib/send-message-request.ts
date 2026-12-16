/** Direct SMS: only prompt when the server has no current permission on file.
 * An affirmative response records the customer's actual agreement, never an
 * automatic opt-in. The server remains authoritative for STOP and released numbers.
 */
export async function sendMessageRequest(endpoint: string, payload: Record<string, unknown>) {
  const post = (body: Record<string, unknown>) => fetch(endpoint, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  let response = await post(payload);
  let data = await response.json().catch(() => ({}));
  const permission = data.consentRequired;
  if (endpoint === "/api/sms/unmatched/reply" && response.status === 409 &&
      typeof permission?.script === "string" && typeof permission?.version === "string") {
    const agreed = window.confirm("Record customer permission once\n\n" + permission.script +
      "\n\nSelect OK only if this customer personally answered yes to this disclosure. Cancel if they have not agreed.");
    if (!agreed) throw new Error("Text not sent. Customer permission has not been recorded.");
    response = await post({ ...payload, verbalPermission: { agreed: true, version: permission.version } });
    data = await response.json().catch(() => ({}));
  }
  if (!response.ok) throw new Error(data.error || "Could not send message.");
  return data;
}
