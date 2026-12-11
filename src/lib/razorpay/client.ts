import { createHmac, timingSafeEqual } from "crypto";
import { getServerEnv } from "@/lib/env";
import { AppError } from "@/server/errors/app-error";

/**
 * Verifies Razorpay webhook authenticity using HMAC-SHA256 and timingSafeEqual.
 */
export function verifyRazorpayWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string | null;
  webhookSecret?: string;
}): boolean {
  const secret = params.webhookSecret ?? getServerEnv().RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !params.signatureHeader) {
    return false;
  }

  const expectedHex = createHmac("sha256", secret)
    .update(params.rawBody)
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const receivedBuf = Buffer.from(params.signatureHeader.trim(), "utf8");

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return timingSafeEqual(expectedBuf, receivedBuf);
}

/**
 * Creates a USD Razorpay order using server-only credentials.
 * Fails explicitly if RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are not configured.
 */
export async function createRazorpayOrder(params: {
  amountUsd: number;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<{ orderId: string; keyId: string; amountCents: number; currency: "USD" }> {
  const env = getServerEnv();
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    throw new AppError(
      "INTERNAL_ERROR",
      "Razorpay USD billing credentials are not configured on the server.",
    );
  }

  const amountCents = Math.round(params.amountUsd * 100);
  const auth = Buffer.from(
    `${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`,
  ).toString("base64");

  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountCents,
      currency: "USD",
      receipt: params.receipt,
      notes: params.notes ?? {},
    }),
  });

  if (!res.ok) {
    throw new AppError(
      "INTERNAL_ERROR",
      "Unable to initiate Razorpay USD checkout order.",
    );
  }

  const json = (await res.json()) as { id: string };
  return {
    orderId: json.id,
    keyId: env.RAZORPAY_KEY_ID,
    amountCents,
    currency: "USD",
  };
}

export interface RazorpayOrderDetails {
  id: string;
  amount: number;
  currency: string;
  status: string;
  notes?: Record<string, string>;
}

/**
 * Fetches an authoritative Razorpay order by ID using server-only credentials.
 */
export async function fetchRazorpayOrder(
  orderId: string,
): Promise<RazorpayOrderDetails> {
  const env = getServerEnv();
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    throw new AppError(
      "INTERNAL_ERROR",
      "Razorpay USD billing credentials are not configured on the server.",
    );
  }

  const auth = Buffer.from(
    `${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`,
  ).toString("base64");

  const res = await fetch(
    `https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}`,
    {
      method: "GET",
      headers: { Authorization: `Basic ${auth}` },
    },
  );

  if (!res.ok) {
    throw new AppError(
      "UNAUTHORIZED",
      "Unable to verify Razorpay order details.",
    );
  }

  return (await res.json()) as RazorpayOrderDetails;
}

/**
 * Verifies Razorpay checkout payment signature (order_id|payment_id) server-side.
 * Never trusts client-supplied payment-success claims without HMAC-SHA256 verification.
 */
export function verifyRazorpayPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string | null | undefined;
  keySecret?: string;
}): boolean {
  const secret = params.keySecret ?? getServerEnv().RAZORPAY_KEY_SECRET;
  if (!secret || !params.signature || !params.orderId || !params.paymentId) {
    return false;
  }

  const expectedHex = createHmac("sha256", secret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const receivedBuf = Buffer.from(params.signature.trim(), "utf8");

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return timingSafeEqual(expectedBuf, receivedBuf);
}
