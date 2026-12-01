import Link from "next/link";
import ApiForm from "@/components/ApiForm";
import StripePayForm from "@/components/StripePayForm";
import { listOrders } from "@/services/commerce";
import { fmt } from "@/services/constants";
import { requirePageUser } from "@/services/page-auth";
import { getStripePublishableKey, isStripeCardPayConfigured, isStripeConfigured } from "@/services/stripe";
const Act = ({ id, action, label }: { id: number; action: string; label: string }) => (
  <ApiForm action={`/api/orders/${id}`} className="inline"><input type="hidden" name="action" value={action} /><button>{label}</button></ApiForm>);
export default async function Orders() {
  const u = await requirePageUser("/orders");
  const { purchases, sales } = await listOrders(u);
  // Card-confirm step runs only when BOTH test keys are configured
  // (publishable key available to the browser + secret key server-side).
  // Otherwise the existing pay flow below is unchanged: mock pay with no
  // key, or the legacy "Pay (test card)" button with only a secret key.
  const publishableKey = getStripePublishableKey();
  const cardPay = isStripeCardPayConfigured() && publishableKey ? publishableKey : null;
  const feeLine = (o: { delivery_method: string; shipping_cents: number; tax_cents: number; platform_fee_cents: number }) =>
    `${o.delivery_method}${o.shipping_cents ? ` · ship ${fmt(o.shipping_cents)}` : ""}${o.tax_cents ? ` · tax ${fmt(o.tax_cents)}` : ""} · fee ${fmt(o.platform_fee_cents)}`;
  return (<><h1>Orders</h1>{cardPay
    ? <p className="mock">Stripe TEST mode is on — paying a purchase opens a card form (test card 4242 4242 4242 4242) and the order flips to paid only after Stripe confirms the charge. No real money moves on staging.</p>
    : <p className="mock">Payments are MOCKED until Stripe test keys are configured — then &quot;Pay&quot; requires a confirmed test-card charge. No real money moves on staging.</p>}
    <h2>Purchases</h2>{purchases.length === 0 ? <p className="muted">No purchases yet.</p> : <table><tbody>{purchases.map((o) => <tr key={o.id} data-testid={`order-${o.id}`}><td>#{o.id} <Link href={`/listings/${o.listing_id}`}>{o.title}</Link></td><td>{fmt(o.total_cents)}{o.promo_code ? ` (${o.promo_code} −${fmt(o.discount_cents)})` : ""}<br /><span className="muted">{feeLine(o)}</span></td><td className="status">{o.status}</td>
      <td>{o.status === "pending_payment" && <>{cardPay
        ? <><StripePayForm orderId={o.id} publishableKey={cardPay} /> <Act id={o.id} action="cancel" label="Cancel" /></>
        : <><Act id={o.id} action="pay" label={isStripeConfigured() ? "Pay (test card)" : "Pay (mock)"} /> <Act id={o.id} action="cancel" label="Cancel" /></>}</>}{o.status === "shipped" && <Act id={o.id} action="confirm" label="Confirm delivery" />}</td></tr>)}</tbody></table>}
    <h2>Sales</h2>{sales.length === 0 ? <p className="muted">No sales yet.</p> : <table><tbody>{sales.map((o) => <tr key={o.id}><td>#{o.id} {o.title}</td><td>{fmt(o.total_cents)}<br /><span className="muted">{feeLine(o)}</span></td><td>{o.status}</td>
      <td>{o.status === "paid" && <><Act id={o.id} action="ship" label="Mark shipped" /> <Act id={o.id} action="cancel" label="Cancel + mock refund" /></>}{o.status === "pending_payment" && <Act id={o.id} action="cancel" label="Cancel" />}</td></tr>)}</tbody></table>}
  </>);
}
