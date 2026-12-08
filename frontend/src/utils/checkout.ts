import type { PaymentSessionResponse } from '../types';

export interface CheckoutVerificationPayload {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}

interface RazorpayHandlerResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (event: string, cb: (payload: { error?: { description?: string } }) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayCheckoutInstance;
  }
}

const CHECKOUT_SCRIPT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

function loadCheckoutScript(): Promise<void> {
  if (typeof window !== 'undefined' && window.Razorpay) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${CHECKOUT_SCRIPT_SRC}"]`
    );

    if (existing) {
      if (window.Razorpay) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Could not load online payment checkout. Check internet connection.')),
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = CHECKOUT_SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error('Could not load online payment checkout. Check internet connection.'));
    document.head.appendChild(script);
  });
}

export async function openOnlineCheckout(
  session: PaymentSessionResponse,
  customerName: string
): Promise<CheckoutVerificationPayload> {
  await loadCheckoutScript();

  const RazorpayConstructor = window.Razorpay;
  if (!RazorpayConstructor) {
    throw new Error('Online payment checkout could not be started on this browser.');
  }

  return new Promise((resolve, reject) => {
    let settled = false;

    const rzp = new RazorpayConstructor({
      key: session.keyId,
      amount: session.amountPaise,
      currency: session.currency,
      name: session.shopName,
      description: `Print Order • Token ${session.token}`,
      order_id: session.razorpayOrderId,
      prefill: {
        name: customerName || 'Customer',
      },
      theme: {
        color: '#1d4ed8',
      },
      handler: (response: RazorpayHandlerResponse) => {
        if (settled) return;
        settled = true;
        resolve({
          razorpayOrderId: response.razorpay_order_id,
          razorpayPaymentId: response.razorpay_payment_id,
          razorpaySignature: response.razorpay_signature,
        });
      },
      modal: {
        ondismiss: () => {
          if (settled) return;
          settled = true;
          reject(new Error('Payment cancelled. You can retry anytime.'));
        },
      },
    });

    rzp.on('payment.failed', (event) => {
      if (settled) return;
      settled = true;
      reject(
        new Error(
          event?.error?.description ||
            'Online payment could not be completed. Please try again.'
        )
      );
    });

    rzp.open();
  });
}
