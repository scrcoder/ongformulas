import { NextResponse } from "next/server";
import { createSupabaseServerClient, hasSupabasePublicConfig } from "@/lib/supabase/server";
import { createStripeClient } from "@/lib/stripe";

export const runtime = "nodejs";

export async function POST() {
  if (!hasSupabasePublicConfig()) {
    return NextResponse.json({ error: "Account services are not configured yet." }, { status: 503 });
  }
  const stripe = createStripeClient();
  if (!stripe) {
    return NextResponse.json({ error: "Billing management is not configured yet." }, { status: 503 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) {
    return NextResponse.json({ error: "Sign in to manage your subscription." }, { status: 401 });
  }

  const { data: subscription, error } = await supabase
    .from("subscriptions")
    .select("stripe_customer_id")
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (error) {
    return NextResponse.json({ error: "Could not load billing details." }, { status: 500 });
  }
  if (!subscription?.stripe_customer_id) {
    return NextResponse.json({ error: "No Stripe subscription was found for this account." }, { status: 404 });
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const session = await stripe.billingPortal.sessions.create({
    customer: subscription.stripe_customer_id,
    return_url: new URL("/", siteUrl).toString(),
  });
  return NextResponse.json({ url: session.url });
}
