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
type Progress = Pick<Order, "pod" | "share" | "kind" | "closes_in_s"> & { brand: unknown };

/**
 * Every finished step comes from the server. The last two are only the plan: the store doesn't report deliveries back,
 * so they're never shown as done.
 */
export function steps({ pod, share, kind, brand, closes_in_s }: Progress, dropoff = "your building"): Step[] {
  const bilt = share.paid_with === "bilt";
  const charged = bilt || share.state === "CHARGED" || share.state === "PARTLY_REFUNDED";
  const ordered = pod.status === "ORDERED" || pod.status === "CONFIRMED";
  const full = pod.needed_cents === 0;
  const open = pod.status === "OPEN";
  const pay = usd(share.pay_cents);
  const closing = timeOf(pod.closes_at, closes_in_s);
  const delivery: Step[] = brand
    ? [{ name: "Shipping", note: "Nothing ships in this demo", done: false }]
    : [
        { name: "Out for delivery", note: `Planned with Gopuff, ${pod.window}`, done: false },
        { name: "Dropped at your building", short: "Dropped", note: dropoff, done: false },
      ];
  if (kind === "shared")
    return [
      { name: "Joined the cart", short: "Joined", note: `${pay} ${bilt ? "paid with Bilt" : "held"}`, done: true },
      {
        name: "Minimum reached",
        short: full ? "Minimum hit" : "Minimum",
        note: !full
          ? `${usd(pod.needed_cents)} to go of ${usd(pod.minimum_cents)}`
          : `${usd(pod.total_cents)}${open ? " so far" : ""}, past the ${usd(pod.minimum_cents)} minimum`,
        done: full,
      },
      {
        name: "Cart locks",
        short: open ? `Locks ${closing.replace(":00", "")}` : "Locked",
        note: ordered
          ? `${charged ? `${pay} ${bilt ? "paid" : "charged"}, one` : "One"} order placed for the building`
          : open
            ? `${closing}, neighbors can join until then`
            : charged
              ? "Paid, placing the order"
              : "Charging your card and placing the order",
        done: ordered,
        countdown: open,
      },
      ...delivery,
    ];
  return [
    { name: bilt ? "Paid with Bilt" : "Card held", short: bilt ? "Paid" : "Held", note: pay, done: true },
    {
      name: "Order placed",
      short: "Ordered",
      note: ordered
        ? `${charged ? `${pay} ${bilt ? "paid" : "charged"}. ` : ""}${brand ? "Simulated for this demo" : "Your own order"}`
        : `In a moment${bilt ? "" : ", when your card is charged"}`,
      done: ordered,
    },
    ...delivery,
  ];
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
  const all = steps(order, order.dropoff);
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
export function TrackerBars({ pod, share, brand }: Pick<Order, "pod" | "share"> & { brand: boolean }) {
  const kind = pod.minimum_cents > 0 ? "shared" : "alone";
  const closes_in_s = Math.max(0, (Date.parse(pod.closes_at) - Date.now()) / 1000);
  const all = steps({ pod, share, kind, brand, closes_in_s }).filter((s) => s.short);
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
