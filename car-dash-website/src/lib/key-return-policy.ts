export const KEY_RETURN_ERROR = "Confirm that the customer's keys were returned (or no keys were received) before completing this job. Refresh the dashboard if the confirmation is not displayed.";

export function keyReturnRequired(isProtectedTransition: boolean, acknowledgement: unknown): boolean {
  return isProtectedTransition && acknowledgement !== true;
}
