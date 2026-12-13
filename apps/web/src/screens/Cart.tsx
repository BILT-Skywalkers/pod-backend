/* 2 Cart, make a whole */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { usePay } from "../components/Pay.tsx";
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
  const groceries = cart?.lines.reduce((n, l) => n + l.qty, 0) ?? 0;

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
        </div>
      ) : (
        <>
          {groceries > 0 && (
            <div style={{ marginTop: 4, fontSize: 13, color: "#6B6B6B" }}>
              {groceries} {groceries === 1 ? "item" : "items"} from {cart.store}
            </div>
          )}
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

          <BrandItems cart={cart} setQty={setQty} save={save} />
          {groceries === 0 && problem && <Notice>{problem}</Notice>}
          {groceries === 0 ? (
            <ActionStack style={{ paddingTop: 18 }}>
              <ButtonLink to="/shop" variant="dark">
                Shop groceries
              </ButtonLink>
            </ActionStack>
          ) : (
            <>
              <div className="totals">
                <KeyValueRow label="Subtotal" value={usd(a.subtotal_cents)} />
                {a.small_order_fee_cents > 0 && (
                  <KeyValueRow muted label="Small order fee" value={usd(a.small_order_fee_cents)} />
                )}
                <KeyValueRow muted label="Delivery fee" value={usd(a.delivery_fee_cents)} />
                {a.tax_cents > 0 && (
                  <KeyValueRow muted label={`Sales tax (${cart.tax.rate})`} value={usd(a.tax_cents)} />
                )}
                <KeyValueRow
                  total
                  label={cart.brand_lines.length ? "Grocery total" : "Total"}
                  value={usd(a.total_cents)}
                />
              </div>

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
                  onClick={() => void start({ path: "/cart/checkout-alone", body: {}, amount_cents: a.total_cents })}
                >
                  {busy ? "One moment…" : `Check out alone, ${usd(a.total_cents)}`}
                </Button>
              </ActionStack>
            </>
          )}
        </>
      )}
    </Screen>
  );
}

/** Items from brands' own sites. They share the cart, but Pod can't order them yet, so they stay out of the card hold. */
function BrandItems({
  cart,
  setQty,
  save,
}: {
  cart: CartData;
  setQty: (id: string, qty: number) => void;
  save: (call: Promise<CartData>) => void;
}) {
  if (!cart.brand_lines.length) return null;
  return (
    <section className="brand-items">
      <h2 className="section-label" style={{ margin: 0 }}>
        From brands
      </h2>
      {cart.brand_lines.map((l) => (
        <div key={l.product_id} className="cart-line">
          <img className="brand-items__photo" src={l.image_url} alt="" loading="lazy" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 500 }}>{l.name}</div>
            <div className="sub">
              {l.store_name}
              {l.option && `, ${l.option}`}
            </div>
            <a className="sub brand-items__link" href={l.source_url} target="_blank" rel="noreferrer">
              Buy on their site
            </a>
            {!l.option ? (
              <select
                className="choose"
                aria-label={`${l.choice} for ${l.name}`}
                value=""
                onChange={(e) =>
                  save(
                    api(`/cart/items/${encodeURIComponent(l.product_id)}/option`, "POST", {
                      option_id: e.target.value,
                    }),
                  )
                }
              >
                <option value="" disabled>
                  Choose a {l.choice.toLowerCase()}
                </option>
                {l.options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}, {usd(o.price_cents)}
                  </option>
                ))}
              </select>
            ) : (
              l.state === "review" && (
                <button type="button" className="keep" onClick={() => setQty(l.product_id, l.qty)}>
                  Tap to keep
                </button>
              )
            )}
          </div>
          <div className="stepper">
            <button type="button" aria-label={`Remove one ${l.name}`} onClick={() => setQty(l.product_id, l.qty - 1)}>
              −
            </button>
            <span aria-live="polite">{l.qty}</span>
            <button type="button" aria-label={`Add one ${l.name}`} onClick={() => setQty(l.product_id, l.qty + 1)}>
              +
            </button>
          </div>
          <span className="cart-line__price">{usd(l.line_cents)}</span>
        </div>
      ))}
      <p className="sub" style={{ margin: "10px 0 0", lineHeight: 1.45 }}>
        {usd(cart.brands_cents)} of brand items. Pod can't order these yet, so they aren't part of your card hold.
      </p>
    </section>
  );
}
