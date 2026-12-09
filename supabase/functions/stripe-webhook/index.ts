import {
  jsonResponse,
  getSubscriptionRecord,
  markLifetimePurchaseRefunded,
  requiredEnv,
  stripeGet,
  upsertSubscriptionRecord,
  type SubscriptionUpdate,
} from "../_shared/http.ts";
import { deno } from "../_shared/runtime.ts";
import { verifyStripeSignature } from "../_shared/stripe-signature.ts";

type StripeSubscription = {
  id: string;
  customer: unknown;
  status: string;
  metadata?: Record<string, unknown>;
  current_period_end?: unknown;
  items?: unknown;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function isStripeSubscription(value: unknown): value is StripeSubscription {
  const record = asRecord(value);
  const customer = asRecord(record?.customer);
  return Boolean(
    record &&
      typeof record.id === "string" &&
      typeof record.status === "string" &&
      (typeof record.customer === "string" ||
        (customer && typeof customer.id === "string")),
  );
}

function stripeObjectId(value: unknown): string | null {
  if (typeof value === "string") return value;
  const record = asRecord(value);
  return typeof record?.id === "string" ? record.id : null;
}

function subscriptionPeriodEnd(subscription: StripeSubscription): number {
  const items = asRecord(subscription.items)?.data;
  const itemEnds = Array.isArray(items)
    ? items.map((item) => asRecord(item)?.current_period_end)
        .filter((value): value is number => typeof value === "number")
    : [];
  const topLevelEnd = typeof subscription.current_period_end === "number"
    ? subscription.current_period_end
    : 0;
  return Math.max(topLevelEnd, ...itemEnds);
}

async function saveSubscription(subscription: StripeSubscription, userId: string | null) {
  if (!userId) return;
  const existing = await getSubscriptionRecord(userId);
  if (existing?.plan_type === "lifetime" && existing.status === "active") return;
  const currentPeriodEnd = subscriptionPeriodEnd(subscription);
  if (!currentPeriodEnd) throw new Error("Subscription has no current period end.");
  const customerId = stripeObjectId(subscription.customer);
  if (!customerId) throw new Error("Subscription has no Stripe customer.");
  const record: SubscriptionUpdate = {
    user_id: userId,
    stripe_customer_id: customerId,
    stripe_subscription_id: subscription.id,
    stripe_payment_intent_id: null,
    plan_type: "monthly",
    status: subscription.status,
    current_period_end: new Date(currentPeriodEnd * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  };
  await upsertSubscriptionRecord(record);
}

async function saveLifetimePurchase(session: Record<string, unknown>) {
  const metadata = asRecord(session.metadata);
  const userId = typeof metadata?.userId === "string"
    ? metadata.userId
    : typeof session.client_reference_id === "string"
      ? session.client_reference_id
      : null;
  const customerId = stripeObjectId(session.customer);
  const paymentIntentId = stripeObjectId(session.payment_intent);
  if (!userId || !customerId) {
    throw new Error("Lifetime checkout is missing its account or customer details.");
  }
  const record: SubscriptionUpdate = {
    user_id: userId,
    stripe_customer_id: customerId,
    stripe_subscription_id: null,
    stripe_payment_intent_id: paymentIntentId,
    plan_type: "lifetime",
    status: "active",
    current_period_end: null,
    updated_at: new Date().toISOString(),
  };
  await upsertSubscriptionRecord(record);
}

deno.serve(async (request) => {
  if (request.method !== "POST") return new Response("Method not allowed.", { status: 405 });
  let body: string;
  try {
    body = await request.text();
  } catch {
    return new Response("Could not read webhook body.", { status: 400 });
  }

  let validSignature = false;
  try {
    const signature = request.headers.get("stripe-signature");
    if (signature) {
      validSignature = await verifyStripeSignature(
        body,
        signature,
        requiredEnv("STRIPE_WEBHOOK_SECRET"),
      );
    }
  } catch (error) {
    console.error("Stripe webhook signature verification failed.", error);
    return new Response("Webhook is not configured.", { status: 503 });
  }
  if (!validSignature) return new Response("Invalid Stripe signature.", { status: 400 });

  try {
    const event = asRecord(JSON.parse(body));
    const eventType = event?.type;
    const eventData = asRecord(event?.data);
    const object = asRecord(eventData?.object);
    if (
      eventType === "checkout.session.completed" &&
      object?.mode === "subscription"
    ) {
      const subscriptionId = stripeObjectId(object.subscription);
      if (subscriptionId) {
        const subscription = await stripeGet(
          `subscriptions/${encodeURIComponent(subscriptionId)}`,
          requiredEnv("STRIPE_SECRET_KEY"),
        );
        if (!isStripeSubscription(subscription)) {
          throw new Error("Stripe returned an invalid subscription.");
        }
        const metadata = asRecord(object.metadata);
        const userId = typeof metadata?.userId === "string"
          ? metadata.userId
          : typeof object.client_reference_id === "string" ? object.client_reference_id : null;
        await saveSubscription(subscription, userId);
      }
    } else if (
      (eventType === "checkout.session.completed" ||
        eventType === "checkout.session.async_payment_succeeded") &&
      object?.mode === "payment" &&
      (object.payment_status === "paid" || object.payment_status === "no_payment_required") &&
      asRecord(object.metadata)?.planType === "lifetime"
    ) {
      await saveLifetimePurchase(object);
    } else if (eventType === "charge.refunded") {
      const paymentIntentId = stripeObjectId(object?.payment_intent);
      if (paymentIntentId) await markLifetimePurchaseRefunded(paymentIntentId);
    } else if (
      eventType === "customer.subscription.created" ||
      eventType === "customer.subscription.updated" ||
      eventType === "customer.subscription.deleted"
    ) {
      if (isStripeSubscription(object)) {
        const userId = typeof object.metadata?.userId === "string"
          ? object.metadata.userId
          : null;
        await saveSubscription(object, userId);
      }
    }
  } catch (error) {
    console.error("Stripe webhook processing failed.", error);
    return new Response("Subscription update failed.", { status: 500 });
  }

  return jsonResponse(request, { received: true });
});
