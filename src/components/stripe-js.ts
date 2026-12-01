/**
 * Minimal Stripe.js (https://js.stripe.com/v3/) loader + the slice of its
 * API the orders page uses. Deliberately dependency-free: SWIM does not
 * need @stripe/stripe-js / @stripe/react-stripe-js for a single Card
 * Element confirm flow, so no package is added and no key ever ships in
 * the bundle — the publishable TEST key is passed in at runtime from the
 * server-rendered orders page (STRIPE_PUBLISHABLE_KEY, pk_test_ only;
 * see src/services/stripe.ts).
 */

export interface StripeCardElement {
  mount(el: HTMLElement): void;
  unmount(): void;
  destroy(): void;
}

export interface StripeElements {
  create(type: "card", options?: Record<string, unknown>): StripeCardElement;
}

export interface StripeConfirmResult {
  error?: { message?: string };
  paymentIntent?: { id: string; status: string };
}

export interface StripeJs {
  elements(): StripeElements;
  confirmCardPayment(
    clientSecret: string,
    data: { payment_method: { card: StripeCardElement } },
  ): Promise<StripeConfirmResult>;
}

type StripeFactory = (publishableKey: string) => StripeJs;

declare global {
  interface Window {
    Stripe?: StripeFactory;
  }
}

const STRIPE_JS_SRC = "https://js.stripe.com/v3/";
let scriptPromise: Promise<StripeFactory> | null = null;

/** Load Stripe.js once (shared across orders/forms); rejects if it cannot load. */
export function loadStripeJs(): Promise<StripeFactory> {
  if (typeof window === "undefined") return Promise.reject(new Error("Stripe.js is browser-only"));
  if (window.Stripe) return Promise.resolve(window.Stripe);
  if (!scriptPromise) {
    scriptPromise = new Promise<StripeFactory>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = STRIPE_JS_SRC;
      script.async = true;
      script.onload = () => (window.Stripe ? resolve(window.Stripe) : reject(new Error("Stripe.js loaded without window.Stripe")));
      script.onerror = () => {
        scriptPromise = null; // allow a later retry (e.g. transient offline)
        reject(new Error("Could not load Stripe.js — check your connection and try again"));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

/** Build a Stripe.js instance for a publishable key using the shared loader. */
export async function createStripeJs(publishableKey: string): Promise<StripeJs> {
  const factory = await loadStripeJs();
  return factory(publishableKey);
}
