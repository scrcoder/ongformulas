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
    const user = await getAuthenticatedUser(request);
    if (!user) return jsonResponse(request, { error: "Sign in to manage your subscription." }, 401);

    const subscription = await getSubscriptionRecord(user.id);
    if (!subscription?.stripe_customer_id) {
      return jsonResponse(request, { error: "No Stripe subscription was found for this account." }, 404);
    }
    if (subscription.plan_type === "lifetime") {
      return jsonResponse(request, { error: "Lifetime Pro access does not require subscription management." }, 409);
    }

    const fields = new URLSearchParams({
      customer: subscription.stripe_customer_id,
      return_url: `${requiredEnv("SITE_URL").replace(/\/$/, "")}/`,
    });
    const session = await stripeRequest(
      "billing_portal/sessions",
      fields,
      requiredEnv("STRIPE_SECRET_KEY"),
    );
    if (typeof session.url !== "string") {
      return jsonResponse(request, { error: "Stripe did not return a billing portal URL." }, 502);
    }
    return jsonResponse(request, { url: session.url });
  } catch (error) {
    console.error("Could not create Stripe billing portal session.", error);
    return jsonResponse(
      request,
      { error: error instanceof Error ? error.message : "Could not open billing management." },
      500,
    );
  }
});
