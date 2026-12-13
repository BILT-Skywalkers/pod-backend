/* Each brand has its own bag, apart from the grocery cart: the brand sells and ships it, not the building */
import { Link } from "react-router-dom";
import type { Cart } from "../lib/api.ts";
import { usd } from "../lib/format.ts";
import { ChevronRight } from "./Icon.tsx";

export function bagOf(cart: Cart, store: string) {
  const lines = cart.brand_lines.filter((l) => l.store === store);
  return {
    lines,
    count: lines.reduce((n, l) => n + l.qty, 0),
    total_cents: lines.reduce((n, l) => n + l.line_cents, 0),
  };
}
export const items = (n: number) => `${n} ${n === 1 ? "item" : "items"}`;

/** A way back to each brand's bag. Shows nothing when they're all empty. */
export function BagRows({ cart }: { cart: Cart }) {
  const stores = [...new Map(cart.brand_lines.map((l) => [l.store, l.store_name]))];
  return stores.map(([id, name]) => {
    const bag = bagOf(cart, id);
    return (
      <Link key={id} to={`/brands/${id}/bag`} className="bag-row">
        <img src={bag.lines[0]!.image_url} alt="" />
        <span>
          <strong>Your {name} bag</strong>
          <span className="sub">
            {items(bag.count)}, {usd(bag.total_cents)}. Bought separately
          </span>
        </span>
        <ChevronRight size={18} color="#6B6B6B" />
      </Link>
    );
  });
}
