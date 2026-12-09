export const product = {
  name: "ONG Formulas",
  monthlyDisplayPrice: "$15",
  monthlyBillingPeriod: "month",
  lifetimeDisplayPrice: "$75",
  lifetimeBillingPeriod: "one-time",
  supportEmail: "support@ongformulas.com",
} as const;

export type BillingPlan = "monthly" | "lifetime";
