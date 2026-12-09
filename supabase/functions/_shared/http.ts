import { deno } from "./runtime.ts";

export type AuthenticatedUser = {
  id: string;
  email: string | null;
};

export type SubscriptionRecord = {
  status: string;
  plan_type: "monthly" | "lifetime";
  stripe_customer_id: string;
};

export type SubscriptionUpdate = {
  user_id: string;
  stripe_customer_id: string;
  stripe_subscription_id: string | null;
  stripe_payment_intent_id: string | null;
  plan_type: "monthly" | "lifetime";
  status: string;
  current_period_end: string | null;
  updated_at: string;
};

export function requiredEnv(name: string): string {
  const value = deno.env.get(name);
  if (!value) throw new Error(`Missing required function secret: ${name}`);
  return value;
}

export function jsonResponse(
  request: Request,
  body: Record<string, unknown>,
  status = 200,
): Response {
  const origin = request.headers.get("origin");
  const configuredOrigin = deno.env.get("SITE_URL")?.replace(/\/$/, "");
  const allowedOrigins = new Set([
    configuredOrigin,
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "https://scrcoder.github.io",
  ].filter((value): value is string => Boolean(value)));
  const allowedOrigin = origin && allowedOrigins.has(origin)
    ? origin
    : configuredOrigin || "https://ongformulas.com";

  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Access-Control-Allow-Origin": allowedOrigin,
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Content-Type": "application/json",
      "Vary": "Origin",
    },
  });
}

export function optionsResponse(request: Request): Response {
  return jsonResponse(request, {}, 200);
}

export async function getAuthenticatedUser(request: Request): Promise<AuthenticatedUser | null> {
  const authorization = request.headers.get("authorization");
  if (!authorization) return null;
  const supabaseUrl = requiredEnv("SUPABASE_URL");
  const anonKey = requiredEnv("SUPABASE_ANON_KEY");
  const response = await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: authorization },
  });
  if (!response.ok) return null;
  const user = await response.json() as { id?: unknown; email?: unknown };
  if (typeof user.id !== "string") return null;
  return { id: user.id, email: typeof user.email === "string" ? user.email : null };
}

function adminHeaders(): HeadersInit {
  const serviceRoleKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
  return {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };
}

export async function getSubscriptionRecord(userId: string): Promise<SubscriptionRecord | null> {
  const supabaseUrl = requiredEnv("SUPABASE_URL").replace(/\/$/, "");
  const query = new URLSearchParams({
    select: "status,plan_type,stripe_customer_id",
    user_id: `eq.${userId}`,
    limit: "1",
  });
  const response = await fetch(`${supabaseUrl}/rest/v1/subscriptions?${query}`, {
    headers: adminHeaders(),
  });
  if (!response.ok) throw new Error("Could not check the current subscription.");
  const records = await response.json() as SubscriptionRecord[];
  return records[0] || null;
}

export async function upsertSubscriptionRecord(record: SubscriptionUpdate): Promise<void> {
  const supabaseUrl = requiredEnv("SUPABASE_URL").replace(/\/$/, "");
  const response = await fetch(`${supabaseUrl}/rest/v1/subscriptions?on_conflict=user_id`, {
    method: "POST",
    headers: {
      ...adminHeaders(),
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify(record),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Subscription record update failed: ${detail}`);
  }
}

export async function markLifetimePurchaseRefunded(paymentIntentId: string): Promise<void> {
  const supabaseUrl = requiredEnv("SUPABASE_URL").replace(/\/$/, "");
  const query = new URLSearchParams({
    stripe_payment_intent_id: `eq.${paymentIntentId}`,
    plan_type: "eq.lifetime",
  });
  const response = await fetch(`${supabaseUrl}/rest/v1/subscriptions?${query}`, {
    method: "PATCH",
    headers: {
      ...adminHeaders(),
      Prefer: "return=minimal",
    },
    body: JSON.stringify({ status: "refunded", updated_at: new Date().toISOString() }),
  });
  if (!response.ok) throw new Error("Could not revoke refunded lifetime access.");
}

export async function stripeRequest(
  path: string,
  fields: URLSearchParams,
  secretKey: string,
): Promise<Record<string, unknown>> {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: fields,
  });
  const payload = await response.json() as {
    error?: { message?: string };
    [key: string]: unknown;
  };
  if (!response.ok) {
    throw new Error(payload.error?.message || `Stripe request failed (${response.status}).`);
  }
  return payload;
}

export async function stripeGet(
  path: string,
  secretKey: string,
): Promise<Record<string, unknown>> {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    headers: { Authorization: `Bearer ${secretKey}` },
  });
  const payload = await response.json() as {
    error?: { message?: string };
    [key: string]: unknown;
  };
  if (!response.ok) {
    throw new Error(payload.error?.message || `Stripe request failed (${response.status}).`);
  }
  return payload;
}
