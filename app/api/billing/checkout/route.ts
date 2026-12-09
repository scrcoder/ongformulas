import { NextResponse } from "next/server";
import { createSupabaseServerClient, hasSupabasePublicConfig } from "@/lib/supabase/server";
import { createStripeClient, hasStripeCheckoutConfig } from "@/lib/stripe";

export const runtime = "nodejs";

export async function POST() {
  if (!hasSupabasePublicConfig()) {
    return NextResponse.json({ error: "Account services are not configured yet." }, { status: 503 });
  }
  if (!hasStripeCheckoutConfig()) {
    return NextResponse.json({ error: "Pro checkout is not configured yet." }, { status: 503 });
  }

  const stripe = createStripeClient();
  if (!stripe) {
    return NextResponse.json({ error: "Pro checkout is not configured yet." }, { status: 503 });
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return NextResponse.json({ error: "Sign in before starting a Pro subscription." }, { status: 401 });
  }

  const { data: existingSubscription, error: subscriptionError } = await supabase
    .from("subscriptions")
    .select("status,stripe_customer_id")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (subscriptionError) {
    return NextResponse.json({ error: "Could not check the current subscription." }, { status: 500 });
  }
  if (
    existingSubscription &&
    !["canceled", "incomplete_expired"].includes(existingSubscription.status)
  ) {
    return NextResponse.json(
      { error: "A subscription already exists. Use Manage subscription to update it." },
      { status: 409 },
    );
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: process.env.STRIPE_PRO_PRICE_ID!, quantity: 1 }],
    ...(existingSubscription?.stripe_customer_id
      ? { customer: existingSubscription.stripe_customer_id }
      : { customer_email: data.user.email || undefined }),
    client_reference_id: data.user.id,
    metadata: { userId: data.user.id },
    subscription_data: { metadata: { userId: data.user.id } },
    allow_promotion_codes: true,
    success_url: new URL("/?checkout=success", siteUrl).toString(),
    cancel_url: new URL("/?checkout=cancelled", siteUrl).toString(),
  });

  if (!session.url) {
    return NextResponse.json({ error: "Stripe did not return a checkout URL." }, { status: 502 });
  }
  return NextResponse.json({ url: session.url });
}
