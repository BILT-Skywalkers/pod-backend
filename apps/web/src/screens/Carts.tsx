/* Every open cart in the building, whether or not the member has groceries yet */
import { ActiveOrders } from "../components/ActiveOrder.tsx";
import { Loading } from "../components/Status.tsx";
import { ButtonLink, ProgressBar, Screen, TabBar, TopBar } from "../components/ui.tsx";
import type { Carts as Data, Home } from "../lib/api.ts";
import { closes, usd } from "../lib/format.ts";
import { useLivePods } from "../lib/live.ts";
import { useApi } from "../lib/useApi.ts";

export function Carts() {
  const { data, error, load } = useApi<Data>("/carts", 3_000);
  const { data: home } = useApi<Home>("/home");
  useLivePods(data?.carts.map((c) => c.pod_id) ?? [], load);
  const shopping = !!home?.cart.count;
  const open = data?.carts.filter((c) => !c.joined) ?? [];
  return (
    <Screen label="Carts in your building" className="scr--pad carts" overlay={<TabBar />}>
      <TopBar back="/shop" backLabel="Back to shop" title="In your building" />
      {!data ? (
        <Loading error={error} retry={load} />
      ) : (
        <>
          <ActiveOrders onChange={load} />
          {open.map((c) => (
            <section key={c.pod_id} className="card open-cart" aria-label={`${c.delivery.day}, ${c.delivery.hours}`}>
              <div className="open-cart__top">
                <div>
                  <div className="t2">{c.delivery.day}</div>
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
                <span>{usd(c.total_cents)} in cart</span>
                <span>{c.needed_cents ? `${usd(c.needed_cents)} to go` : "Minimum reached"}</span>
              </div>
              {c.can_join ? (
                <ButtonLink to={shopping ? "/cart/whole" : "/shop"} variant="dark" size="md">
                  {shopping ? "Add my order" : "Add groceries to join"}
                </ButtonLink>
              ) : (
                <p className="sub">Closing now, so it's too late to join.</p>
              )}
            </section>
          ))}
          {!data.carts.length && (
            <div className="cart-empty">
              <div className="t2">No carts yet</div>
              <div className="sub" style={{ fontSize: 14 }}>
                Start one, and your neighbors can join you.
              </div>
              <ButtonLink to={shopping ? "/cart/whole" : "/shop"} variant="dark" style={{ marginTop: 8 }}>
                {shopping ? "Start a cart" : "Shop groceries"}
              </ButtonLink>
            </div>
          )}
        </>
      )}
    </Screen>
  );
}
