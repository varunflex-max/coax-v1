/**
 * Browser-only Razorpay Checkout helper.
 *
 * The server creates the order (see `createRazorpayOrder`) and returns a
 * `keyId` + `orderId`. This module opens the Razorpay modal and resolves with
 * the signed payment fields, which the server must verify via
 * `verifyAndActivateSubscriptionPayment` before any entitlement changes.
 *
 * This file must never be imported from server code: it touches `window`.
 */

const CHECKOUT_SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

export interface RazorpayPaymentResult {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface OpenCheckoutOptions {
  keyId: string;
  orderId: string;
  amountCents: number;
  currency: string;
  description: string;
  prefillEmail?: string;
  prefillName?: string;
}

interface RazorpayFailure {
  error?: {
    description?: string;
    reason?: string;
  };
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, handler: (payload: RazorpayFailure) => void) => void;
}

interface RazorpayConstructorOptions {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  handler: (result: RazorpayPaymentResult) => void;
  modal?: { ondismiss?: () => void };
  prefill?: { email?: string; name?: string };
  theme?: { color?: string };
}

type RazorpayConstructor = new (
  options: RazorpayConstructorOptions,
) => RazorpayInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

let scriptPromise: Promise<void> | null = null;

/** Injects the Razorpay Checkout script exactly once per browser session. */
function loadCheckoutScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(
      new Error("Razorpay Checkout can only be opened in the browser."),
    );
  }
  if (window.Razorpay) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${CHECKOUT_SCRIPT_SRC}"]`,
    );

    const handleLoad = () => resolve();
    const handleError = () => {
      scriptPromise = null;
      reject(
        new Error(
          "Could not load Razorpay Checkout. Check your network connection and try again.",
        ),
      );
    };

    if (existing) {
      existing.addEventListener("load", handleLoad, { once: true });
      existing.addEventListener("error", handleError, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = CHECKOUT_SCRIPT_SRC;
    script.async = true;
    script.addEventListener("load", handleLoad, { once: true });
    script.addEventListener("error", handleError, { once: true });
    document.body.appendChild(script);
  });

  return scriptPromise;
}

/**
 * Opens the Razorpay Checkout modal and resolves with the signed payment
 * result. Rejects when the user dismisses the modal or the payment fails, so
 * callers can show an actionable message instead of silently hanging.
 */
export async function openRazorpayCheckout(
  options: OpenCheckoutOptions,
): Promise<RazorpayPaymentResult> {
  await loadCheckoutScript();

  const Razorpay = window.Razorpay;
  if (!Razorpay) {
    throw new Error("Razorpay Checkout is unavailable in this browser.");
  }

  return new Promise<RazorpayPaymentResult>((resolve, reject) => {
    let settled = false;

    const instance = new Razorpay({
      key: options.keyId,
      order_id: options.orderId,
      amount: options.amountCents,
      currency: options.currency,
      name: "COAX",
      description: options.description,
      prefill: {
        email: options.prefillEmail,
        name: options.prefillName,
      },
      theme: { color: "#0f766e" },
      handler: (result) => {
        settled = true;
        resolve(result);
      },
      modal: {
        ondismiss: () => {
          if (settled) return;
          settled = true;
          reject(
            new Error(
              "Payment window closed before completing. Your card has not been charged.",
            ),
          );
        },
      },
    });

    instance.on("payment.failed", (payload) => {
      if (settled) return;
      settled = true;
      reject(
        new Error(
          payload?.error?.description ??
            "Payment failed. Please try a different payment method.",
        ),
      );
    });

    instance.open();
  });
}
