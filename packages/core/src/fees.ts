import { assertCents, sumCents, type Cents } from "./money.ts";

export interface FeeRules {
  small_order_minimum_cents: Cents;
  small_order_fee_cents: Cents;
  delivery_fee_cents: Cents;
  share_fee_cents: Cents;
  /** Share fee once a building cart is big enough for free delivery. */
  free_delivery_share_fee_cents: Cents;
}
export const DEFAULT_FEES: FeeRules = {
  small_order_minimum_cents: 3500,
  small_order_fee_cents: 300,
  delivery_fee_cents: 499,
  share_fee_cents: 200,
  free_delivery_share_fee_cents: 100,
};

export const subtotalCents = (lines: readonly { qty: number; unit_price_cents: number }[]): Cents =>
  sumCents(lines.map((l) => assertCents(l.qty, "qty") * assertCents(l.unit_price_cents, "unit price")));

export interface AloneQuote {
  subtotal_cents: Cents;
  small_order_fee_cents: Cents;
  delivery_fee_cents: Cents;
  fees_cents: Cents;
  total_cents: Cents;
}
export function quoteAlone(subtotal: Cents, r: FeeRules = DEFAULT_FEES): AloneQuote {
  assertCents(subtotal, "subtotal");
  const small = subtotal > 0 && subtotal < r.small_order_minimum_cents ? r.small_order_fee_cents : 0;
  const delivery = subtotal > 0 ? r.delivery_fee_cents : 0;
  return {
    subtotal_cents: subtotal,
    small_order_fee_cents: small,
    delivery_fee_cents: delivery,
    fees_cents: small + delivery,
    total_cents: subtotal + small + delivery,
  };
}

export interface ShareQuote {
  cart_total_after_cents: Cents;
  free_delivery: boolean;
  fee_cents: Cents;
  pay_cents: Cents;
  saved_cents: Cents;
}
export function quoteShare(
  subtotal: Cents,
  pod: { total_cents: Cents; free_delivery_at_cents: Cents | null },
  r: FeeRules = DEFAULT_FEES,
): ShareQuote {
  const after = assertCents(pod.total_cents, "pod total") + assertCents(subtotal, "subtotal");
  const free = pod.free_delivery_at_cents !== null && after >= pod.free_delivery_at_cents;
  const alone = quoteAlone(subtotal, r);
  // Joining never costs more than ordering alone.
  const fee = Math.min(free ? r.free_delivery_share_fee_cents : r.share_fee_cents, alone.fees_cents);
  return {
    cart_total_after_cents: after,
    free_delivery: free,
    fee_cents: fee,
    pay_cents: subtotal + fee,
    saved_cents: alone.fees_cents - fee,
  };
}
/** 1 point per whole dollar paid. */
export const pointsEstimate = (pay: Cents): number => Math.floor(assertCents(pay) / 100);
