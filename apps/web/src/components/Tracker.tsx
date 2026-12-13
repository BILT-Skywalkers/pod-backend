import type { Order } from "../lib/api.ts";
import { useEffect, useState } from "react";
import { timeOf, usd } from "../lib/format.ts";

type Step = { name: string; note: string; done: boolean; countdown?: boolean };

/** Every step comes from the server. Delivery is only a plan: the store doesn't report it back, so it's never "done". */
export function steps({ pod, share, kind, brand, closes_in_s }: Order): Step[] {
  const bilt = share.paid_with === "bilt";
  const charged = share.state === "CHARGED" || share.state === "PARTLY_REFUNDED";
  const ordered = pod.status === "ORDERED" || pod.status === "CONFIRMED";
  const full = pod.needed_cents === 0;
  const open = pod.status === "OPEN";
  const all: (Step | false)[] = [
    { name: bilt ? "Paid with Bilt" : "Card held", note: usd(share.pay_cents), done: true },
    kind === "shared" && {
      name: `${usd(pod.minimum_cents)} minimum`,
      note: !full
        ? `${usd(pod.needed_cents)} to go`
        : open
          ? `Now ${usd(pod.total_cents)}, still open to join`
          : `Closed at ${usd(pod.total_cents)}`,
      done: full,
    },
    !bilt && {
      name: "Card charged",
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
  const next = all.findIndex((s) => !s.done);
  return (
    <ol className="tracker" aria-label="Order progress">
      {all.map((s, i) => (
        <li
          key={s.name}
          className={s.done ? "is-done" : i === next ? "is-next" : ""}
          aria-current={i === next ? "step" : undefined}
        >
          <span className="tracker__dot" aria-hidden="true" />
          <span className="tracker__name">
            {s.name}
            {s.done && <span className="sr-only">, done</span>}
          </span>
          <span className="tracker__note">
            {s.countdown && order.closes_in_s <= 7_200 ? <Countdown seconds={order.closes_in_s} /> : s.note}
          </span>
        </li>
      ))}
    </ol>
  );
}
