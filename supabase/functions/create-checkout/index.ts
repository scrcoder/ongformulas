import {
  getAuthenticatedUser,
  getSubscriptionRecord,
  jsonResponse,
  optionsResponse,
  requiredEnv,
  stripeRequest,
} from "../_shared/http.ts";
import { deno } from "../_shared/runtime.ts";

deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse(request);
  if (request.method !== "POST") return jsonResponse(request, { error: "Method not allowed." }, 405);

  try {
    let requestBody: { plan?: unknown };
    try {
      requestBody = await request.json() as { plan?: unknown };
    } catch {
      return jsonResponse(request, { error: "Choose a valid Pro plan." }, 400);
    }
    if (requestBody.plan !== "monthly" && requestBody.plan !== "lifetime") {
      return jsonResponse(request, { error: "Choose a valid Pro plan." }, 400);
    }
    const plan = requestBody.plan;
    const user = await getAuthenticatedUser(request);
    if (!user) return jsonResponse(request, { error: "Sign in before starting a Pro subscription." }, 401);

    const existing = await getSubscriptionRecord(user.id);
    if (existing && !["canceled", "incomplete_expired", "refunded"].includes(existing.status)) {
      return jsonResponse(
        request,
        { error: "Pro access is already active. Use Manage subscription to update your monthly plan." },
        409,
      );
    }

    const siteUrl = requiredEnv("SITE_URL").replace(/\/$/, "");
    const mode = plan === "monthly" ? "subscription" : "payment";
    const priceId = requiredEnv(plan === "monthly" ? "STRIPE_MONTHLY_PRICE_ID" : "STRIPE_LIFETIME_PRICE_ID");
    const fields = new URLSearchParams({
      mode,
      "line_items[0][price]": priceId,
      "line_items[0][quantity]": "1",
      client_reference_id: user.id,
      "metadata[userId]": user.id,
      "metadata[planType]": plan,
      allow_promotion_codes: "true",
      success_url: `${siteUrl}/?checkout=success`,
      cancel_url: `${siteUrl}/?checkout=cancelled#pricing`,
    });
    if (plan === "monthly") {
      fields.set("subscription_data[metadata][userId]", user.id);
      fields.set("subscription_data[metadata][planType]", plan);
    } else {
      if (!existing?.stripe_customer_id) fields.set("customer_creation", "always");
      fields.set("payment_intent_data[metadata][userId]", user.id);
      fields.set("payment_intent_data[metadata][planType]", plan);
    }
    if (existing?.stripe_customer_id) {
      fields.set("customer", existing.stripe_customer_id);
    } else if (user.email) {
      fields.set("customer_email", user.email);
    }

    const session = await stripeRequest("checkout/sessions", fields, requiredEnv("STRIPE_SECRET_KEY"));
    if (typeof session.url !== "string") {
      return jsonResponse(request, { error: "Stripe did not return a checkout URL." }, 502);
    }
    return jsonResponse(request, { url: session.url });
  } catch (error) {
    console.error("Could not create Stripe Checkout session.", error);
    return jsonResponse(
      request,
      { error: error instanceof Error ? error.message : "Could not start checkout." },
      500,
    );
  }
});
