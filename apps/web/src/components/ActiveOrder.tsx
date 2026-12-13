/* An order under way, with its progress. On Home, in the empty cart and on the Orders tab */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { MyPods } from "../lib/api.ts";
import { timeOf, usd } from "../lib/format.ts";
import { useLivePods } from "../lib/live.ts";
import { useApi } from "../lib/useApi.ts";
import { items } from "./Bag.tsx";
import { ChevronRight } from "./Icon.tsx";
import { delivery, TrackerBars } from "./Tracker.tsx";

export type Mine = MyPods["pods"][number];

const STATE: Record<string, string> = {
  OPEN: "Checking your card",
  RETRY: "Card declined",
  HELD: "Card held",
  CHARGED: "Paid",
  PARTLY_REFUNDED: "Partly refunded",
};
const BILT_STATE: Record<string, string> = {
  ...STATE,
  OPEN: "Finish paying with Bilt",
  RETRY: "Bilt payment not finished",
  HELD: "Paid with Bilt",
  CHARGED: "Paid with Bilt",
};

export const isBrand = (o: Mine) => o.pod.pod_id.startsWith("bag_");
export const count = (o: Mine) => items(o.share.lines.reduce((n, l) => n + l.qty, 0));
const isPlaced = ({ pod }: Mine) => pod.status === "CONFIRMED";
/** Placed, and closed long enough ago that its delivery window is over. */
export const isPast = ({ pod }: Mine) =>
  pod.status === "CONFIRMED" && Date.now() - Date.parse(pod.closes_at) > 12 * 60 * 60 * 1000;
export function Thumb({ order }: { order: Mine }) {
  const first = order.share.lines[0];
  if (!first) return null;
  return (
    <span className="order-thumb">
      <img src={first.brand?.image_url ?? `/products/${first.product_id}.webp`} alt="" />
    </span>
  );
}

export function ActiveOrder({ order, building }: { order: Mine; building?: string }) {
  const { pod, share } = order;
  const placed = isPlaced(order);
  const state = (share.paid_with === "bilt" ? BILT_STATE : STATE)[share.state];
  const until = timeOf(pod.closes_at, (Date.parse(pod.closes_at) - Date.now()) / 1000);
  const sent = delivery({ pod, kind: pod.minimum_cents > 0 ? "shared" : "alone" });
  // The delivery moves on by the clock, not with news from the server.
  const moving = placed && !isBrand(order) && sent !== "dropped";
  const [, tick] = useState(0);
  useEffect(() => {
    if (!moving) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [moving]);
  const closing = pod.status !== "OPEN" && !placed && share.state !== "RETRY";
  const joining = pod.minimum_cents > 0 && pod.status === "OPEN" && share.state === "HELD";
  const status = placed
    ? isBrand(order)
      ? "Ordered. Demo order, nothing ships"
      : sent === "dropped"
        ? "Dropped at your building (demo delivery)."
        : sent === "out"
          ? "Out for delivery (demo delivery)."
          : "Ordered. Next stop, your building."
    : joining
      ? pod.needed_cents
        ? `${usd(pod.needed_cents)} to go. Neighbors can join until ${until}.`
        : "Minimum reached, so your order is going ahead."
      : closing
        ? "Cart locked. Placing the order now."
        : state;
  return (
    <Link to={`/orders/${pod.pod_id}`} className="order-card">
      <span className="order-card__top">
        <span className="order-card__source">
          {isBrand(order)
            ? "Brand order"
            : pod.minimum_cents
              ? `Building cart${building ? `, ${building}` : ""}`
              : "On your own"}
          <ChevronRight color="#111111" />
        </span>
        <strong className="order-card__window">{isBrand(order) ? pod.label : pod.window}</strong>
        <span className="order-card__status" aria-live="polite">
          {status}
        </span>
        {joining && <LocksIn closes_at={pod.closes_at} />}
        <TrackerBars pod={pod} share={share} brand={isBrand(order)} />
      </span>
      <span className="order-card__bottom">
        <Thumb order={order} />
        <strong>
          {count(order)}, {usd(share.pay_cents)}
        </strong>
        {share.saved_cents > 0 && <span className="saved">Saved {usd(share.saved_cents)}</span>}
      </span>
    </Link>
  );
}

/** The last minutes before a cart locks, second by second. */
function LocksIn({ closes_at }: { closes_at: string }) {
  const left = () => Math.max(0, Math.round((Date.parse(closes_at) - Date.now()) / 1000));
  const [s, setS] = useState(left);
  useEffect(() => {
    setS(left());
    const t = setInterval(() => setS(left()), 1000);
    return () => clearInterval(t);
  }, [closes_at]);
  if (s > 600) return null;
  return (
    <strong className="order-card__locks">
      {s ? `Locks in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "Locking now"}
    </strong>
  );
}

/** Grocery orders to keep an eye on: until they're placed, and for a little while after. */
export function ActiveOrders({ onChange }: { onChange?: () => unknown }) {
  const { data, load } = useApi<MyPods>("/pods/mine", 3_000);
  const pods = data?.pods ?? [];
  useLivePods(
    pods.filter((o) => !isPlaced(o)).map((o) => o.pod.pod_id),
    load,
  );
  const shown = pods.filter(
    (o) => !isBrand(o) && (!isPlaced(o) || Date.now() - Date.parse(o.pod.closes_at) < 5 * 60_000),
  );
  // When an order moves on, the cart, savings and open carts on the same screen are out of date too.
  const now = [...pods, ...(data?.ended ?? [])].map((o) => `${o.pod.pod_id}${o.pod.status}${o.share.state}`).join();
  useEffect(() => void (now && onChange?.()), [now]);
  if (!shown.length) return null;
  return (
    <section className="active-orders" aria-label="Your orders under way">
      {[...shown.filter((o) => !isPlaced(o)), ...shown.filter(isPlaced)].map((o) => (
        <ActiveOrder key={o.pod.pod_id} order={o} />
      ))}
    </section>
  );
}
