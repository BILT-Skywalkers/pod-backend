/* 2 Cart, make a whole */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { usePay } from "../components/Pay.tsx";
import { BagRows } from "../components/Bag.tsx";
import { PodLogo } from "../components/PodLogo.tsx";
import { Photo } from "../components/Product.tsx";
import { Loading, Notice } from "../components/Status.tsx";
import { ActionStack, Button, ButtonLink, KeyValueRow, Screen, TopBar } from "../components/ui.tsx";
import { api, type Cart as CartData, type Matches } from "../lib/api.ts";
import { usd } from "../lib/format.ts";
import { useApi } from "../lib/useApi.ts";

export function Cart() {
  const navigate = useNavigate();
  const { data: cart, setData, error, load } = useApi<CartData>("/cart");
  // Only for "Save up to": the real most any open cart can save.
  const { data: matches } = useApi<Matches>("/cart/matches");
  const [problem, setProblem] = useState<string | null>(null);
  const { start, busy, sheet } = usePay(setProblem);

  const save = (call: Promise<CartData>) =>
    void call.then(
      (c) => {
        setData(c);
        setProblem(null);
      },
      (e: Error) => setProblem(e.message),
    );
  const setQty = (id: string, qty: number) => save(api(`/cart/items/${encodeURIComponent(id)}`, "PATCH", { qty }));
  const a = cart?.alone;
  const save_cents = matches ? Math.max(matches.best_match?.saved_cents ?? 0, matches.browse.saved_up_to_cents) : 0;

  return (
    <Screen label="Cart" className="scr--pad" overlay={sheet}>
      <TopBar back="/shop" backLabel="Back to shop" title="Cart" />
      {!cart || !a ? (
        <Loading error={error} retry={load} />
      ) : cart.count === 0 ? (
        <div className="cart-empty">
          <div className="t2">Your cart is empty</div>
          <div className="sub" style={{ fontSize: 14 }}>
            Add a few groceries, then pool them with your building.
          </div>
          <ButtonLink to="/shop" variant="dark" style={{ marginTop: 8 }}>
            Shop groceries
          </ButtonLink>
          <BagRows cart={cart} />
        </div>
      ) : (
        <>
          <div style={{ marginTop: 4, fontSize: 13, color: "#6B6B6B" }}>
            {cart.count} {cart.count === 1 ? "item" : "items"} from {cart.store}
          </div>
          <div>
            {cart.lines.map((l) => (
              <div key={l.product_id} className="cart-line">
                <Photo id={l.product_id} category={l.category} box={52} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 500 }}>{l.name}</div>
                  <div className="sub">{l.size}</div>
                  {l.state === "review" && (
                    <button type="button" className="keep" onClick={() => setQty(l.product_id, l.qty)}>
                      Tap to keep
                    </button>
                  )}
                </div>
                <div className="stepper">
                  <button
                    type="button"
                    aria-label={`Remove one ${l.name}`}
                    onClick={() => setQty(l.product_id, l.qty - 1)}
                  >
                    −
                  </button>
                  <span aria-live="polite">{l.qty}</span>
                  <button
                    type="button"
                    aria-label={`Add one ${l.name}`}
                    onClick={() => setQty(l.product_id, l.qty + 1)}
                  >
                    +
                  </button>
                </div>
                <span className="cart-line__price">{usd(l.line_cents)}</span>
              </div>
            ))}
          </div>

          <>
            <div className="totals">
              <KeyValueRow label="Subtotal" value={usd(a.subtotal_cents)} />
              {a.small_order_fee_cents > 0 && (
                <KeyValueRow muted label="Small order fee" value={usd(a.small_order_fee_cents)} />
              )}
              <KeyValueRow muted label="Delivery fee" value={usd(a.delivery_fee_cents)} />
              {a.tax_cents > 0 && <KeyValueRow muted label={`Sales tax (${cart.tax.rate})`} value={usd(a.tax_cents)} />}
              <KeyValueRow total label="Total" value={usd(a.total_cents)} />
            </div>

            <BagRows cart={cart} />
            <div className="fee-callout">
              <strong>
                Skip the fees with <PodLogo width={42} height={44} fill="#FFD60A" />
              </strong>
              <span>
                {save_cents > 0
                  ? `Join your neighbors and save up to ${usd(save_cents)}.`
                  : "Join a cart your neighbors already started."}
              </span>
            </div>
            {problem && (
              <div style={{ marginTop: 12 }}>
                <Notice>{problem}</Notice>
              </div>
            )}
            {cart.needs_review && (
              <div className="card review">
                <span>Check the items Pod added for you.</span>
                <button type="button" className="keep keep--all" onClick={() => save(api("/cart/keep-all", "POST"))}>
                  Keep all
                </button>
              </div>
            )}
            <ActionStack style={{ paddingTop: 18 }}>
              <Button
                variant="yellow"
                className={save_cents > 0 ? "btn--split" : ""}
                disabled={cart.needs_review || busy}
                onClick={() => void navigate("/cart/whole")}
              >
                Make a whole
                {save_cents > 0 && <span className="btn__tag">Save up to {usd(save_cents)}</span>}
              </Button>
              <Button
                variant="outline"
                className={busy ? "" : "btn--split"}
                disabled={cart.needs_review || busy}
                onClick={() =>
                  void start({
                    path: "/cart/checkout-alone",
                    body: {},
                    amount_cents: a.total_cents,
                    title: `${cart.count} ${cart.count === 1 ? "item" : "items"}, on your own`,
                    detail: `${cart.store}, normal fees`,
                    charged: "You're charged when your order is placed.",
                  })
                }
              >
                {busy ? (
                  "One moment…"
                ) : (
                  <>
                    Check out alone <span>{usd(a.total_cents)}</span>
                  </>
                )}
              </Button>
            </ActionStack>
          </>
        </>
      )}
    </Screen>
  );
}
