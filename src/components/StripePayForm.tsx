"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createStripeJs, type StripeCardElement, type StripeJs } from "./stripe-js";

/**
 * Buyer-facing card-confirm step for Stripe TEST mode (orders page,
 * pending_payment purchases only — rendered by the server only when both
 * Stripe test keys are configured; otherwise the mock/legacy Pay button
 * stays exactly as before).
 *
 * Flow:
 *  1. Buyer opens the card form -> POST /api/orders/[id]/payment-intent
 *     creates (or reuses) the PaymentIntent and returns its client secret.
 *  2. Stripe.js mounts a Card Element; the raw card number never touches
 *     SWIM's server.
 *  3. Buyer submits -> stripe.confirmCardPayment(clientSecret, { card }).
 *  4. Only on a `succeeded` PaymentIntent do we POST the existing
 *     { action: "pay" } transition, which re-verifies the intent succeeded
 *     server-side before flipping the order to paid. Any failure before
 *     that point leaves the order pending_payment.
 *
 * Test mode only: use 4242 4242 4242 4242, any future expiry, any CVC.
 */
export default function StripePayForm({ orderId, publishableKey }: { orderId: number; publishableKey: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const stripeRef = useRef<StripeJs | null>(null);
  const cardRef = useRef<StripeCardElement | null>(null);
  const clientSecretRef = useRef<string | null>(null);
  const setupStartedRef = useRef(false);

  useEffect(() => {
    if (!open || setupStartedRef.current) return;
    setupStartedRef.current = true;
    let cancelled = false;
    (async () => {
      setBusy(true); setError(null);
      try {
        const res = await fetch(`/api/orders/${orderId}/payment-intent`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Could not start the Stripe payment (${res.status})`);
        if (!data.clientSecret) throw new Error("Stripe did not return a client secret for this payment");
        clientSecretRef.current = data.clientSecret as string;
        const stripe = await createStripeJs(publishableKey);
        if (cancelled) return;
        stripeRef.current = stripe;
        const card = stripe.elements().create("card", { hidePostalCode: true });
        cardRef.current = card;
        if (mountRef.current) card.mount(mountRef.current);
        setReady(true);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not start the Stripe payment");
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => { cancelled = true; };
  }, [open, orderId, publishableKey]);

  useEffect(() => () => { cardRef.current?.destroy(); }, []);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const stripe = stripeRef.current, card = cardRef.current, clientSecret = clientSecretRef.current;
    if (!stripe || !card || !clientSecret) { setError("The card form is not ready yet"); return; }
    setBusy(true); setError(null);
    try {
      const result = await stripe.confirmCardPayment(clientSecret, { payment_method: { card } });
      if (result.error) { setError(result.error.message || "Stripe declined the test card payment"); return; }
      if (result.paymentIntent?.status !== "succeeded") {
        setError(`Payment did not complete (status: ${result.paymentIntent?.status ?? "unknown"}) — the order has not been paid`);
        return;
      }
      // Card charge confirmed — now the existing pay transition, which
      // verifies the intent succeeded server-side before marking paid.
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "pay" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || `Payment confirmed but marking the order paid failed (${res.status})`); return; }
      router.refresh();
    } catch {
      setError("Network error — are you offline?");
    } finally { setBusy(false); }
  }

  if (!open) {
    return <button type="button" onClick={() => setOpen(true)}>Pay with test card</button>;
  }
  return (
    <form onSubmit={onSubmit} aria-busy={busy} style={{ minWidth: 260, maxWidth: 360 }}>
      <label>
        Card (Stripe test mode)
        <div
          ref={mountRef}
          aria-label="Card details"
          style={{ border: "1px solid #a8a29e", borderRadius: 8, padding: "12px 10px", marginTop: 4, background: "#fff" }}
        />
      </label>
      <p className="muted" style={{ margin: "6px 0" }}>
        Test card 4242 4242 4242 4242 · any future date · any CVC. No real money moves.
      </p>
      <span className="row">
        <button type="submit" disabled={!ready || busy}>{busy ? "Processing…" : "Confirm test payment"}</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => setOpen(false)}>Close</button>
      </span>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  );
}
