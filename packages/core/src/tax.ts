/**
 * Sales tax, by product and by the building's ZIP code. Money stays in integer cents; rates are integers in
 * 1/1000ths of a percent (8.875% = 8875), so nothing goes through a float.
 *
 * New York (2026): 4% state + 4.875% NYC (4.5% city, 0.375% MCTD) = 8.875% in all five boroughs.
 * Food for home is exempt; soft drinks, bottled water, candy and household goods are taxable. Delivery and other
 * charges on a sale are taxed in proportion to the taxable part of the order. This is an approximation for the
 * demo, not tax advice; a live launch would use a tax service (e.g. Stripe Tax, Avalara) per item and address.
 */
import { assertCents, type Cents } from "./money.ts";
import type { Category } from "./types.ts";

export type TaxClass = "exempt" | "taxable";
/** Rate in 1/1000ths of a percent: 8875 = 8.875%. */
export type RateMilliPct = number;

/** Categories that are taxable as a whole. Everything else is food for home and exempt, unless listed below. */
const TAXABLE_CATEGORIES = new Set<Category>(["household"]);
/** Taxable items inside otherwise exempt categories: soft drinks, bottled water, sports drinks, candy. */
export const TAXABLE_ITEMS = new Set([
  "sparkling-water",
  "spring-water",
  "cola",
  "diet-cola",
  "ginger-ale",
  "lemonade",
  "cranberry-juice", // juice cocktail, under 70% juice
  "kombucha",
  "sports-drink",
  "dark-chocolate-bar",
]);
export const taxClassOf = (p: { product_id: string; category: Category | string }): TaxClass =>
  TAXABLE_CATEGORIES.has(p.category as Category) || TAXABLE_ITEMS.has(p.product_id) ? "taxable" : "exempt";

/** New York doesn't tax clothing or shoes under $110 an item. Everything else brands sell is taxable. */
const CLOTHING_EXEMPT_UNDER: Cents = 11_000;
export const brandTaxClass = (sells_clothing: boolean, unit_price_cents: Cents): TaxClass =>
  sells_clothing && unit_price_cents < CLOTHING_EXEMPT_UNDER ? "exempt" : "taxable";

/** NYC ZIP prefixes (Manhattan, Bronx, Staten Island, Brooklyn, Queens). All at 8.875%. */
const NYC_PREFIXES = ["100", "101", "102", "103", "104", "110", "111", "112", "113", "114", "116"];
const NYC_RATE: RateMilliPct = 8875;
export interface TaxRate {
  zip: string;
  rate: RateMilliPct;
  label: string;
  /** False when the ZIP isn't in the table; then NYC's rate, the highest in the state, is used. */
  known: boolean;
}
/** The rate where the groceries are delivered (New York taxes by delivery address). */
export function taxRateForZip(zip: string | undefined | null): TaxRate {
  const z = (zip ?? "").trim().slice(0, 5);
  const known = /^\d{5}$/.test(z) && NYC_PREFIXES.some((p) => z.startsWith(p));
  const rate = NYC_RATE;
  return { zip: z, rate, known, label: `${(rate / 1000).toFixed(3).replace(/0+$/, "").replace(/\.$/, "")}%` };
}

/** Round half up: tax on cents × rate / 100,000. */
export const applyRate = (cents: Cents, rate: RateMilliPct): Cents =>
  Math.floor((assertCents(cents, "taxable amount") * rate + 50_000) / 100_000);

export interface TaxQuote {
  /** Taxable item total. */
  taxable_items_cents: Cents;
  /** Tax on the member's own taxable items. */
  items_tax_cents: Cents;
  /** Tax on the taxable share of the member's fees. */
  fees_tax_cents: Cents;
  tax_cents: Cents;
  rate: TaxRate;
}
/**
 * One member's tax: their own taxable items, plus their fees taxed in the same proportion as their items.
 * Each neighbor pays tax only on what they bought, never on someone else's toilet paper.
 */
export function quoteTax(
  lines: readonly { product_id: string; category: Category | string; qty: number; unit_price_cents: number }[],
  fee_cents: Cents,
  rate: TaxRate,
): TaxQuote {
  let subtotal = 0;
  let taxable = 0;
  for (const l of lines) {
    const amount = assertCents(l.qty, "qty") * assertCents(l.unit_price_cents, "unit price");
    subtotal += amount;
    if (taxClassOf(l) === "taxable") taxable += amount;
  }
  assertCents(fee_cents, "fee");
  const items_tax = applyRate(taxable, rate.rate);
  const taxableFees = subtotal > 0 ? Math.floor((fee_cents * taxable) / subtotal) : 0;
  const fees_tax = applyRate(taxableFees, rate.rate);
  return {
    taxable_items_cents: taxable,
    items_tax_cents: items_tax,
    fees_tax_cents: fees_tax,
    tax_cents: items_tax + fees_tax,
    rate,
  };
}
