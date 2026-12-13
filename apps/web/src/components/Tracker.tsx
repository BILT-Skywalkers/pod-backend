import type { Order } from "../lib/api.ts";
import { useEffect, useState } from "react";
import { timeOf, usd } from "../lib/format.ts";
import { Check } from "./Icon.tsx";

type Step = {
  name: string;
  /** One word for the Orders tab's progress bars. Delivery has none: the store doesn't report it. */
  short?: string;
  note: string;
  done: boolean;
  countdown?: boolean;
};
type Progress = Pick<Order, "pod" | "share" | "kind" | "brand" | "closes_in_s">;

/** Every step comes from the server. Delivery is only a plan: the store doesn't report it back, so it's never "done". */
export function steps({ pod, share, kind, brand, closes_in_s }: Progress): Step[] {
  const bilt = share.paid_with === "bilt";
  const charged = share.state === "CHARGED" || share.state === "PARTLY_REFUNDED";
  const ordered = pod.status === "ORDERED" || pod.status === "CONFIRMED";
  const full = pod.needed_cents === 0;
  const open = pod.status === "OPEN";
  const all: (Step | false)[] = [
    {
      name: bilt ? "Paid with Bilt" : "Card held",
      short: bilt ? "Paid" : "Held",
      note: usd(share.pay_cents),
      done: true,
    },
    kind === "shared" && {
      name: `${usd(pod.minimum_cents)} minimum`,
      short: "Minimum",
      note: !full
        ? `${usd(pod.needed_cents)} to go`
        : open
          ? `Now ${usd(pod.total_cents)}, still open to join`
          : `Closed at ${usd(pod.total_cents)}`,
      done: full,
    },
    !bilt && {
      name: "Card charged",
      short: "Charged",
      note: charged
        ? usd(share.pay_cents)
        : !open
          ? "Charging now"
          : kind === "shared"
            ? `${timeOf(pod.closes_at, closes_in_s)}, at closing`
            : "When your order is placed",
      done: charged,
      countdown: open && kind === "shared",
    },
    {
      name: "Order placed",
      short: "Ordered",
      note: ordered
        ? brand
          ? "Simulated for this demo"
          : kind === "shared"
            ? "One order for the building"
            : "Your own order"
        : "Right after payment",
      done: ordered,
    },
    brand
      ? { name: "Shipping", note: "Nothing ships in this demo", done: false }
      : { name: "Delivery", note: pod.window, done: false },
  ];
  return all.filter((x) => x !== false);
}

/** Counts down between refreshes. The server sends the seconds, so the phone's clock doesn't matter. */
function Countdown({ seconds }: { seconds: number }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const end = Date.now() + seconds * 1000;
    const tick = () => setLeft(Math.max(0, Math.round((end - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [seconds]);
  return (
    <>
      {left ? `In ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}, when the cart closes` : "Closing now"}
    </>
  );
}

export function Tracker({ order }: { order: Order }) {
  const all = steps(order);
  // Nothing ships for a brand order, so its last step never looks under way.
  const next = order.brand && order.pod.status === "CONFIRMED" ? -1 : all.findIndex((s) => !s.done);
  return (
    <ol className="timeline" aria-label="Order progress">
      {all.map((s, i) => (
        <li
          key={s.name}
          className={`timeline__step ${s.done ? "is-done" : i === next ? "is-current" : "is-upcoming"}`}
          aria-current={i === next ? "step" : undefined}
        >
          <span className="timeline__dot" aria-hidden="true">
            {s.done && <Check size={12} color="#111111" strokeWidth={3.4} />}
          </span>
          <span>
            <span className="timeline__title">
              {s.name}
              {s.done && <span className="sr-only">, done</span>}
            </span>
            <span className="timeline__detail">
              {s.countdown && order.closes_in_s <= 7_200 ? <Countdown seconds={order.closes_in_s} /> : s.note}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** The same steps as a row of bars, for the Orders tab. */
export function TrackerBars({ pod, share }: Pick<Order, "pod" | "share">) {
  const kind = pod.minimum_cents > 0 ? "shared" : "alone";
  const all = steps({ pod, share, kind, brand: null, closes_in_s: 0 }).filter((s) => s.short);
  const next = all.findIndex((s) => !s.done);
  const state = (i: number) => (all[i]!.done ? "is-done" : i === next ? "is-current" : "is-upcoming");
  return (
    <span className="bars" aria-hidden="true">
      {all.map((s, i) => (
        <span key={s.name} className={`bars__step ${state(i)}`}>
          <span className="bars__bar">{i === next && <span className="bars__pulse" />}</span>
          {s.short}
        </span>
      ))}
    </span>
  );
}
