/* 7c A brand's own bag. Checkout is on the brand's site, so none of this touches the grocery cart or the card hold */
import { useState } from "react";
import { useParams } from "react-router-dom";
import { bagOf } from "../components/Bag.tsx";
import { Loading, Notice } from "../components/Status.tsx";
import { ActionStack, ButtonLink, KeyValueRow, Screen, TopBar } from "../components/ui.tsx";
import { api, type Brand, type Cart } from "../lib/api.ts";
import { usd } from "../lib/format.ts";
import { useApi } from "../lib/useApi.ts";

export function BrandBag() {
  const { id = "" } = useParams();
  const { data: known } = useApi<{ brands: Brand[] }>("/brands");
  const { data: cart, setData, error, load } = useApi<Cart>("/cart");
  const [problem, setProblem] = useState<string | null>(null);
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
  const only = bag.lines.length === 1 ? bag.lines[0]! : null;

  return (
    <Screen label={`Your ${brand.name} bag`} className="scr--pad">
      <TopBar back={`/brands/${id}`} backLabel={`Back to ${brand.name}`} title={`${brand.name} bag`} />
      {!bag.count ? (
        <div className="cart-empty">
          <div className="t2">Your {brand.name} bag is empty</div>
          <ButtonLink to={`/brands/${id}`} variant="dark" style={{ marginTop: 8 }}>
            Shop {brand.name}
          </ButtonLink>
        </div>
      ) : (
        <>
          {bag.lines.map((l) => (
            <div key={l.product_id} className="bag-line">
              <div className="cart-line">
                <img className="brand-items__photo" src={l.image_url} alt="" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 500 }}>{l.name}</div>
                  {l.option && <div className="sub">{l.option}</div>}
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
              {!only && (
                <a className="btn btn--outline btn--md" href={l.source_url} target="_blank" rel="noreferrer">
                  Buy on {site}
                </a>
              )}
            </div>
          ))}
          <div className="totals">
            <KeyValueRow total label="Total" value={usd(bag.total_cents)} />
          </div>
          <p className="sub" style={{ margin: "10px 0 0", lineHeight: 1.45 }}>
            {only
              ? `Opens this item on ${site}. Pick ${only.option ? `"${only.option}"${only.qty > 1 ? `, quantity ${only.qty},` : ""}` : `your ${only.choice.toLowerCase()}`} and pay there.`
              : `Each button opens that item on ${site}, where you pick the same ${brand.choice.toLowerCase()} and pay.`}{" "}
            {brand.name} adds any tax and shipping. Pod doesn't charge you for brand items.
          </p>
          {problem && <Notice>{problem}</Notice>}
          <ActionStack style={{ paddingTop: 18 }}>
            {only && (
              <a className="btn btn--yellow" href={only.source_url} target="_blank" rel="noreferrer">
                Buy on {site}, {usd(bag.total_cents)}
              </a>
            )}
            <ButtonLink to={`/brands/${id}`} variant="outline">
              Keep shopping {brand.name}
            </ButtonLink>
          </ActionStack>
        </>
      )}
    </Screen>
  );
}
