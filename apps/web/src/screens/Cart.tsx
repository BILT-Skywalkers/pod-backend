/* 2 Cart, make a whole */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { usePay } from "../components/Pay.tsx";
import { BagRows } from "../components/Bag.tsx";
import { Photo } from "../components/Product.tsx";
import { Loading, Notice } from "../components/Status.tsx";
import { ActionStack, Button, ButtonLink, KeyValueRow, PodTip, Screen, TopBar } from "../components/ui.tsx";
import { api, type Cart as CartData } from "../lib/api.ts";
import { usd } from "../lib/format.ts";
import { useApi } from "../lib/useApi.ts";

export function Cart() {
  const navigate = useNavigate();
  const { data: cart, setData, error, load } = useApi<CartData>("/cart");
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
            <PodTip logo={[36, 38]} padding="14px 16px" style={{ marginTop: 18 }}>
              <strong>Skip {usd(a.fees_cents)} in fees.</strong>{" "}
              <span className="muted">Add your order to a cart your neighbors already started.</span>
            </PodTip>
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
                disabled={cart.needs_review || busy}
                onClick={() => void navigate("/cart/whole")}
              >
                Make a whole
              </Button>
              <Button
                variant="outline"
                disabled={cart.needs_review || busy}
                onClick={() =>
                  void start({
                    path: "/cart/checkout-alone",
                    body: {},
                    amount_cents: a.total_cents,
                    charged: "You're charged when your order is placed.",
                  })
                }
              >
                {busy ? "One moment…" : `Check out alone, ${usd(a.total_cents)}`}
              </Button>
            </ActionStack>
          </>
        </>
      )}
    </Screen>
  );
}
