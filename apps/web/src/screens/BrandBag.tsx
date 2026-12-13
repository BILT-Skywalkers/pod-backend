/* 7c A brand's own bag. Checkout is in Pod, and none of it touches the grocery cart */
import { useState } from "react";
import { useParams } from "react-router-dom";
import { bagOf } from "../components/Bag.tsx";
import { usePay } from "../components/Pay.tsx";
import { Loading, Notice } from "../components/Status.tsx";
import { ActionStack, Button, ButtonLink, KeyValueRow, Screen, TopBar } from "../components/ui.tsx";
import { api, type Brand, type Cart } from "../lib/api.ts";
import { usd } from "../lib/format.ts";
import { useApi } from "../lib/useApi.ts";

export function BrandBag() {
  const { id = "" } = useParams();
  const { data: known } = useApi<{ brands: Brand[] }>("/brands");
  const { data: cart, setData, error, load } = useApi<Cart>("/cart");
  const [problem, setProblem] = useState<string | null>(null);
  const { start, busy, sheet } = usePay(setProblem);
  const brand = known?.brands.find((b) => b.id === id);
  const save = (call: Promise<Cart>) =>
    void call.then(
      (c) => {
        setData(c);
        setProblem(null);
      },
      (e: Error) => setProblem(e.message),
    );
  const at = (line: string) => `/cart/items/${encodeURIComponent(line)}`;
  const setQty = (line: string, qty: number) => save(api(at(line), "PATCH", { qty }));

  if (!brand || !cart)
    return (
      <Screen label="Your bag" className="scr--pad">
        <TopBar back="/brands" backLabel="Back to brands" title="Your bag" />
        {known && !brand ? <Notice>We don't have that brand yet.</Notice> : <Loading error={error} retry={load} />}
      </Screen>
    );
  const bag = bagOf(cart, id);
  const site = brand.host.replace("www.", "");
  const price = cart.bags.find((b) => b.store === id);

  return (
    <Screen label={`Your ${brand.name} bag`} className="scr--pad" overlay={sheet}>
      <TopBar back={`/brands/${id}`} backLabel={`Back to ${brand.name}`} title={`Your ${brand.name} bag`} />
      {!bag.count ? (
        <div className="cart-empty">
          <div className="t2">Your {brand.name} bag is empty</div>
          <ButtonLink to={`/brands/${id}`} variant="dark" style={{ marginTop: 8 }}>
            Shop {brand.name}
          </ButtonLink>
        </div>
      ) : (
        <>
          <p className="sub bag-from">Picked from {site}</p>
          {bag.lines.map((l) => (
            <div key={l.product_id} className="bag-line">
              <div className="cart-line">
                <img className="brand-items__photo" src={l.image_url} alt="" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 500 }}>{l.name}</div>
                  {l.option && <div className="sub">{l.option}</div>}
                  <a className="sub bag-line__out" href={l.source_url} target="_blank" rel="noreferrer">
                    See it on {site}
                  </a>
                  {!l.option ? (
                    <select
                      className="choose"
                      aria-label={`${l.choice} for ${l.name}`}
                      value=""
                      onChange={(e) => save(api(`${at(l.product_id)}/option`, "POST", { option_id: e.target.value }))}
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
            </div>
          ))}
          <div className="totals">
            <KeyValueRow label="Bag" value={usd(bag.total_cents)} />
            <KeyValueRow muted label="Sales tax" value={usd(price?.tax_cents ?? 0)} />
            <KeyValueRow muted label="Shipping" value="Not in this demo" />
            <KeyValueRow total label="Total" value={usd(price?.total_cents ?? bag.total_cents)} />
          </div>
          <div className="bag-note">
            <div>
              <strong>Bought on its own</strong>
              <span className="sub">{site}</span>
            </div>
            <p>
              This bag isn't part of your building's groceries, and neighbors never see it. This is a demo checkout:
              payment is in test mode, and {brand.name} doesn't receive the order.
            </p>
          </div>
          {problem && <Notice>{problem}</Notice>}
          {price && !price.ready && (
            <Notice>Check each item, and choose its {brand.choice.toLowerCase()}, first.</Notice>
          )}
          <ActionStack style={{ paddingTop: 18 }}>
            <Button
              variant="yellow"
              disabled={!price?.ready || busy}
              onClick={() =>
                price &&
                void start({
                  path: `/brands/${id}/checkout`,
                  body: {},
                  amount_cents: price.total_cents,
                  title: `${bag.count} ${bag.count === 1 ? "item" : "items"} from ${brand.name}`,
                  detail: "Bought on its own",
                  charged: "You're charged when your order is placed.",
                })
              }
            >
              {busy ? "One moment…" : `Buy with Pod, ${usd(price?.total_cents ?? 0)}`}
            </Button>
            <a href={`https://${brand.host}`} target="_blank" rel="noreferrer" className="btn btn--outline">
              Check out alone on {site}
            </a>
          </ActionStack>
        </>
      )}
    </Screen>
  );
}
