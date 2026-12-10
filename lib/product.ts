export const product = {
  name: "ONG Formulas",
  monthlyDisplayPrice: "$8",
  monthlyBillingPeriod: "month",
  lifetimeDisplayPrice: "$25",
  lifetimeBillingPeriod: "one-time",
  supportEmail: "support@ongformulas.com",
} as const;

export type BillingPlan = "monthly" | "lifetime";
