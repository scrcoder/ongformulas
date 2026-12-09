import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyStripeSignature } from "../supabase/functions/_shared/stripe-signature.ts";

const webhookSecret = "whsec_test_value";

function makeSignature(body: string, timestamp: number) {
  const digest = createHmac("sha256", webhookSecret)
    .update(`${timestamp}.${body}`)
    .digest("hex");
  return `t=${timestamp},v1=${digest}`;
}

describe("Stripe webhook signature verification", () => {
  it("accepts a valid recent signature, including during key rotation", async () => {
    const body = JSON.stringify({ type: "checkout.session.completed" });
    const timestamp = Math.floor(Date.now() / 1000);
    const valid = makeSignature(body, timestamp);

    await expect(
      verifyStripeSignature(body, `t=${timestamp},v1=old-signature,${valid.split(",")[1]}`, webhookSecret),
    ).resolves.toBe(true);
  });

  it("rejects a signature that does not match the request body", async () => {
    const timestamp = Math.floor(Date.now() / 1000);

    await expect(
      verifyStripeSignature("modified body", makeSignature("original body", timestamp), webhookSecret),
    ).resolves.toBe(false);
  });

  it("rejects signatures outside the replay tolerance", async () => {
    const body = JSON.stringify({ type: "charge.refunded" });
    const timestamp = Math.floor(Date.now() / 1000) - 301;

    await expect(
      verifyStripeSignature(body, makeSignature(body, timestamp), webhookSecret),
    ).resolves.toBe(false);
  });
});
