import { NextResponse } from "next/server";
import { createSupabaseServerClient, hasSupabasePublicConfig } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET() {
  if (!hasSupabasePublicConfig()) {
    return NextResponse.json({ isPro: false, status: "not_configured" });
  }

  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) {
    return NextResponse.json({ isPro: false, status: "signed_out" });
  }

  const { data, error } = await supabase
    .from("subscriptions")
    .select("status,current_period_end")
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: "Could not read the subscription status." }, { status: 500 });
  }

  const status = data?.status || "free";
  return NextResponse.json({
    isPro: status === "active" || status === "trialing",
    status,
    currentPeriodEnd: data?.current_period_end || null,
  });
}
