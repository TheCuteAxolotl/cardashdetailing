export const STANDARD_MAINTENANCE_PLAN = {
  id: "standard-ceramic-maintenance",
  name: "Ceramic Maintenance",
  description: "Monthly ceramic maintenance with Car Dash Detailing.",
  amountCents: 6000,
  cadence: "monthly",
} as const;

export const TWO_WEEK_MAINTENANCE_PLAN = {
  id: "two-week-ceramic-maintenance",
  name: "Ceramic Maintenance Every 2 Weeks",
  description: "A coating-safe hand wash every 14 days. Keep a dated service record for each completed wash.",
  amountCents: 6000,
  cadence: "every-two-weeks",
} as const;

export const PUBLIC_MAINTENANCE_PLANS = [STANDARD_MAINTENANCE_PLAN, TWO_WEEK_MAINTENANCE_PLAN] as const;
export type MaintenanceCadence = (typeof PUBLIC_MAINTENANCE_PLANS)[number]["cadence"];

export const MAINTENANCE_BILLING = {
  monthly: { label: "month", renewal: "monthly", interval: "month", intervalCount: 1 },
  "every-two-weeks": { label: "2 weeks", renewal: "every two weeks", interval: "week", intervalCount: 2 },
} as const;

export function getPublicMaintenancePlan(id: unknown) {
  if (id === undefined) return STANDARD_MAINTENANCE_PLAN;
  return PUBLIC_MAINTENANCE_PLANS.find((plan) => plan.id === id);
}
