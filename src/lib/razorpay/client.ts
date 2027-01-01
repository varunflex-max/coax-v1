import { createHmac, timingSafeEqual } from "node:crypto";
import { getServerEnv } from "@/lib/env";
import { AppError } from "@/server/errors/app-error";

const RAZORPAY_API_BASE = "https://api.razorpay.com/v1";
const RAZORPAY_REQUEST_TIMEOUT_MS = 10_000;

function razorpayAuthHeader(keyId: string, keySecret: string): string {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`;
}

/**
 * Sends a server-to-server Razorpay API request with a bounded timeout.
 * Network errors and aborts are mapped to a generic INTERNAL_ERROR so
 * credentials and provider payloads never leak to callers or logs.
 */
async function razorpayApiFetch(
  path: string,
  init: RequestInit,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    RAZORPAY_REQUEST_TIMEOUT_MS,
  );

  try {
    return await fetch(`${RAZORPAY_API_BASE}${path}`, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new AppError("INTERNAL_ERROR", "Razorpay request timed out.");
    }
    throw new AppError(
      "INTERNAL_ERROR",
      "Unable to reach the Razorpay API.",
    );
  } finally {
    clearTimeout(timer);
  }
}

function verifyHmacSha256Hex(params: {
  payload: string;
  secret: string | undefined;
  signatureHeader: string | null | undefined;
}): boolean {
  if (!params.secret || !params.signatureHeader) {
    return false;
  }

  const expectedHex = createHmac("sha256", params.secret)
    .update(params.payload)
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const receivedBuf = Buffer.from(params.signatureHeader.trim(), "utf8");

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return timingSafeEqual(expectedBuf, receivedBuf);
}

/**
 * Verifies Razorpay webhook authenticity using HMAC-SHA256 and timingSafeEqual.
 */
export function verifyRazorpayWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string | null;
  webhookSecret?: string;
}): boolean {
  return verifyHmacSha256Hex({
    payload: params.rawBody,
    secret: params.webhookSecret ?? getServerEnv().RAZORPAY_WEBHOOK_SECRET,
    signatureHeader: params.signatureHeader,
  });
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

  const res = await razorpayApiFetch("/orders", {
    method: "POST",
    headers: {
      Authorization: razorpayAuthHeader(
        env.RAZORPAY_KEY_ID,
        env.RAZORPAY_KEY_SECRET,
      ),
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

  let json: { id?: string };
  try {
    json = (await res.json()) as { id?: string };
  } catch {
    throw new AppError(
      "INTERNAL_ERROR",
      "Unable to read Razorpay order response.",
    );
  }

  if (!json.id) {
    throw new AppError(
      "INTERNAL_ERROR",
      "Unable to read Razorpay order response.",
    );
  }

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

  const res = await razorpayApiFetch(
    `/orders/${encodeURIComponent(orderId)}`,
    {
      method: "GET",
      headers: {
        Authorization: razorpayAuthHeader(
          env.RAZORPAY_KEY_ID,
          env.RAZORPAY_KEY_SECRET,
        ),
      },
    },
  );

  if (!res.ok) {
    // A provider-side failure (404/5xx) is not an auth failure of the caller:
    // mapping it to 401 would stop legitimate retries (e.g. webhook
    // redelivery) and mislead clients. Use a generic 500 instead.
    throw new AppError(
      "INTERNAL_ERROR",
      "Unable to verify Razorpay order details.",
    );
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new AppError(
      "INTERNAL_ERROR",
      "Unable to read Razorpay order details.",
    );
  }

  if (
    !json ||
    typeof json !== "object" ||
    typeof (json as Record<string, unknown>).id !== "string" ||
    typeof (json as Record<string, unknown>).amount !== "number" ||
    !Number.isFinite((json as Record<string, unknown>).amount) ||
    typeof (json as Record<string, unknown>).currency !== "string" ||
    typeof (json as Record<string, unknown>).status !== "string"
  ) {
    throw new AppError(
      "INTERNAL_ERROR",
      "Invalid Razorpay order response shape.",
    );
  }

  return json as RazorpayOrderDetails;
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
  if (!params.orderId || !params.paymentId) {
    return false;
  }

  return verifyHmacSha256Hex({
    payload: `${params.orderId}|${params.paymentId}`,
    secret: params.keySecret ?? getServerEnv().RAZORPAY_KEY_SECRET,
    signatureHeader: params.signature,
  });
}
