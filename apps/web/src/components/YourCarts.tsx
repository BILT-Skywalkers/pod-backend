/*
 * The building carts this member is already in, on Make a whole and Browse carts.
 * New items can go into one of them ("Add to this cart"). More than one cart shows as a slider.
 */
import { useState } from "react";
import type { Matches } from "../lib/api.ts";
import { closes, usd } from "../lib/format.ts";
import { Button, ButtonLink, ProgressBar } from "./ui.tsx";

type Mine = Matches["yours"][number];

export function YourCarts({
  carts,
  busy,
  onAdd,
}: {
  carts: Matches["yours"];
  busy: boolean;
  onAdd: (c: Mine) => void;
}) {
  const [at, setAt] = useState(0);
  if (!carts.length) return null;
  const many = carts.length > 1;
  return (
    <>
      <h2 className="options-title">{many ? "Your carts" : "Your cart"}</h2>
      <div
        className={`your-carts ${many ? "your-carts--slide" : ""}`}
        onScroll={(e) => {
          const el = e.currentTarget;
          const card = el.firstElementChild as HTMLElement | null;
          if (card) setAt(Math.round(el.scrollLeft / (card.offsetWidth + 12)));
        }}
      >
        {carts.map((c) => (
          <section
            key={c.pod_id}
            className="card open-cart your-cart"
            aria-label={`Your cart, ${c.delivery.day}, ${c.delivery.hours}`}
          >
            <div className="open-cart__top">
              <div>
                <span className="your-cart__badge">YOU'RE IN</span>
                <div className="t2" style={{ marginTop: 8 }}>
                  {c.delivery.day}
                </div>
                <div style={{ marginTop: 2, fontSize: 15 }}>{c.delivery.hours}</div>
              </div>
              <span className="sub">{closes(c.closes_at, c.closes_in_s)}</span>
            </div>
            <ProgressBar
              percent={Math.min(100, (100 * c.total_cents) / c.minimum_cents)}
              height={6}
              color="#FFD60A"
              label="Progress to the minimum"
            />
            <div className="sub open-cart__row">
              <span>
                {usd(c.total_cents)} in cart, {usd(c.your_share_cents)} yours
              </span>
              <span>{c.needed_cents ? `${usd(c.needed_cents)} to go` : "Minimum reached"}</span>
            </div>
            {c.add ? (
              <>
                <p className="sub" style={{ margin: "0 0 12px", fontSize: 13 }}>
                  Your new items join this cart. Your hold becomes {usd(c.add.pay_cents)} in total (
                  {usd(c.add.more_cents)} more), still one fee.
                </p>
                <Button variant="yellow" size="md" disabled={busy} onClick={() => onAdd(c)}>
                  {busy ? "One moment…" : `Add to this cart, +${usd(c.add.more_cents)}`}
                </Button>
              </>
            ) : (
              <>
                <p className="sub" style={{ margin: "0 0 12px", fontSize: 13 }}>
                  {c.paid_with === "bilt"
                    ? "You paid with Bilt, and that payment can't change, so new items go in another cart."
                    : "This cart is closing, so new items go in another cart."}
                </p>
                <ButtonLink to={`/orders/${encodeURIComponent(c.pod_id)}`} variant="outline" size="md">
                  View your order
                </ButtonLink>
              </>
            )}
          </section>
        ))}
      </div>
      {many && (
        <div className="your-carts__dots" aria-hidden="true">
          {carts.map((c, i) => (
            <span key={c.pod_id} className={i === at ? "is-on" : ""} />
          ))}
        </div>
      )}
    </>
  );
}
