/* Orders tab: what's under way, then what's done */
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ActiveOrder, count, isBrand, isPast, Thumb, type Mine } from "../components/ActiveOrder.tsx";
import { BagRows } from "../components/Bag.tsx";
import { PodLogo } from "../components/PodLogo.tsx";
import { Loading, Notice } from "../components/Status.tsx";
import { Screen, TabBar } from "../components/ui.tsx";
import { api, type Cart, type MyPods, type Savings } from "../lib/api.ts";
import { day, usd } from "../lib/format.ts";
import { useApi } from "../lib/useApi.ts";

export function Orders() {
  const navigate = useNavigate();
  const { data, error, load } = useApi<MyPods>("/pods/mine", 3_000);
  const { data: cart } = useApi<Cart>("/cart");
  const { data: savings } = useApi<Savings>("/savings", 5_000);
  const [tab, setTab] = useState<"active" | "past">("active");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const all = data?.pods ?? [];
  const active = all.filter((o) => !isPast(o)).reverse();
  // Every order that was placed, even while it's still on its way.
  const past = all.filter((o) => o.pod.status === "CONFIRMED").reverse();
  const ended = [...(data?.ended ?? [])].reverse();
  // Older carts are only known from the savings history, without their items.
  const earlier = (savings?.recent ?? []).filter(
    (r) => r.status === "saved" && !all.some((o) => o.share.saved_cents === r.saved_cents && o.pod.label === r.label),
  );
  /** Puts the same groceries back in the cart, at today's prices. */
  const reorder = async (o: Mine) => {
    setBusy(true);
    setProblem(null);
    try {
      for (const l of o.share.lines) await api("/cart/items", "POST", { product_id: l.product_id, qty: l.qty });
      void navigate("/cart");
    } catch (e) {
      setProblem((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Screen label="Orders" className="savings" overlay={<TabBar />}>
      <h1 className="t1">Orders</h1>
      <div className="segmented" role="group" aria-label="Show orders">
        {(["active", "past"] as const).map((t) => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t === "active" ? "Active" : "Past"}
          </button>
        ))}
      </div>
      {!data ? (
        <Loading error={error} retry={load} />
      ) : (
        <>
          {tab === "active" && (
            <>
              {!active.length && (
                <p className="sub" style={{ fontSize: 15, lineHeight: 1.45 }}>
                  No open orders. When you join a building cart, it shows up here.
                </p>
              )}
              {active.map((o) => (
                <ActiveOrder key={o.pod.pod_id} order={o} building={savings?.building?.name} />
              ))}
              {cart && <BagRows cart={cart} />}
            </>
          )}
          {tab === "active" && (
            <div className="section-head">
              <h2 className="t2">Past orders</h2>
              <button type="button" className="shop__see-all" onClick={() => setTab("past")}>
                See all
              </button>
            </div>
          )}
          {problem && <Notice>{problem}</Notice>}
          {!past.length && !ended.length && !earlier.length && <p className="sub">Nothing here yet.</p>}
          {past.map((o) => (
            <div key={o.pod.pod_id} className="past-row">
              <Thumb order={o} />
              <Link to={`/orders/${o.pod.pod_id}`}>
                <strong>{isBrand(o) ? o.pod.label : o.pod.window}</strong>
                <span className="sub">
                  {isPast(o) ? day(o.pod.closes_at) : "Ordered"}, {count(o)}, {usd(o.share.pay_cents)}
                </span>
                {o.share.saved_cents > 0 && <span className="saved">Saved {usd(o.share.saved_cents)}</span>}
              </Link>
              {!isBrand(o) && (
                <button type="button" className="pill-btn" disabled={busy} onClick={() => void reorder(o)}>
                  Reorder
                </button>
              )}
            </div>
          ))}
          {ended.map((o) => (
            <div key={o.pod.pod_id} className="past-row">
              <Thumb order={o} />
              <Link to={`/orders/${o.pod.pod_id}`}>
                <strong>{isBrand(o) ? o.pod.label : o.pod.window}</strong>
                <span className="sub">
                  {o.share.state === "REFUNDED" ? "Not ordered. You were refunded" : "Didn't fill. You weren't charged"}
                </span>
              </Link>
            </div>
          ))}
          {earlier.map((r) => (
            <div key={r.at} className="past-row">
              <span className="order-thumb">
                <PodLogo width={24} height={25} strokeWidth={20} fill="#FFD60A" />
              </span>
              <span>
                <strong>{r.label}</strong>
                <span className="sub">{day(r.at)}</span>
                <span className="saved">Saved {usd(r.saved_cents)}</span>
              </span>
            </div>
          ))}
        </>
      )}
    </Screen>
  );
}
