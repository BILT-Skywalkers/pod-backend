/* Orders tab: what's under way, then what's done */
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BagRows, items } from "../components/Bag.tsx";
import { ChevronRight } from "../components/Icon.tsx";
import { PodLogo } from "../components/PodLogo.tsx";
import { Loading, Notice } from "../components/Status.tsx";
import { TrackerBars } from "../components/Tracker.tsx";
import { Screen, TabBar } from "../components/ui.tsx";
import { api, type Cart, type MyPods, type Savings } from "../lib/api.ts";
import { day, timeOf, usd } from "../lib/format.ts";
import { useApi } from "../lib/useApi.ts";

type Mine = MyPods["pods"][number];

const STATE: Record<string, string> = {
  OPEN: "Checking your card",
  RETRY: "Card declined",
  HELD: "Card held",
  CHARGED: "Paid",
  PARTLY_REFUNDED: "Partly refunded",
};
const BILT_STATE: Record<string, string> = {
  ...STATE,
  OPEN: "Finish paying with Bilt",
  RETRY: "Bilt payment not finished",
  HELD: "Paid with Bilt",
  CHARGED: "Paid with Bilt",
};

const isBrand = (o: Mine) => o.pod.pod_id.startsWith("bag_");
const count = (o: Mine) => items(o.share.lines.reduce((n, l) => n + l.qty, 0));
/** Placed, and closed long enough ago that its delivery window is over. */
const isPast = ({ pod }: Mine) =>
  pod.status === "CONFIRMED" && Date.now() - Date.parse(pod.closes_at) > 12 * 60 * 60 * 1000;
function Thumb({ order }: { order: Mine }) {
  const first = order.share.lines[0];
  if (!first) return null;
  return (
    <span className="order-thumb">
      <img src={first.brand?.image_url ?? `/products/${first.product_id}.webp`} alt="" />
    </span>
  );
}

function Active({ order, building }: { order: Mine; building?: string }) {
  const { pod, share } = order;
  const placed = pod.status === "CONFIRMED";
  const state = (share.paid_with === "bilt" ? BILT_STATE : STATE)[share.state];
  const until = timeOf(pod.closes_at, (Date.parse(pod.closes_at) - Date.now()) / 1000);
  const joining = pod.minimum_cents > 0 && pod.status === "OPEN" && share.state === "HELD";
  const status = placed
    ? isBrand(order)
      ? "Ordered. Demo order, nothing ships"
      : "Ordered"
    : joining
      ? pod.needed_cents
        ? `${usd(pod.needed_cents)} to go. Neighbors can join until ${until}.`
        : `Minimum reached. Neighbors can join until ${until}.`
      : state;
  return (
    <Link to={`/orders/${pod.pod_id}`} className="order-card">
      <span className="order-card__top">
        <span className="order-card__source">
          {isBrand(order)
            ? "Brand order"
            : pod.minimum_cents
              ? `Building cart${building ? `, ${building}` : ""}`
              : "On your own"}
          <ChevronRight color="#111111" />
        </span>
        <strong className="order-card__window">{isBrand(order) ? pod.label : pod.window}</strong>
        <span className="order-card__status">{status}</span>
        <TrackerBars pod={pod} share={share} brand={isBrand(order)} />
      </span>
      <span className="order-card__bottom">
        <Thumb order={order} />
        <strong>
          {count(order)}, {usd(share.pay_cents)}
        </strong>
        {share.saved_cents > 0 && <span className="saved">Saved {usd(share.saved_cents)}</span>}
      </span>
    </Link>
  );
}

export function Orders() {
  const navigate = useNavigate();
  const { data, error, load } = useApi<MyPods>("/pods/mine", 3_000);
  const { data: cart } = useApi<Cart>("/cart");
  const { data: savings } = useApi<Savings>("/savings");
  const [tab, setTab] = useState<"active" | "past">("active");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const all = data?.pods ?? [];
  const active = all.filter((o) => !isPast(o)).reverse();
  const past = all.filter(isPast).reverse();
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
                <Active key={o.pod.pod_id} order={o} building={savings?.building?.name} />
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
          {!past.length && !earlier.length && <p className="sub">Nothing here yet.</p>}
          {past.map((o) => (
            <div key={o.pod.pod_id} className="past-row">
              <Thumb order={o} />
              <Link to={`/orders/${o.pod.pod_id}`}>
                <strong>{isBrand(o) ? o.pod.label : o.pod.window}</strong>
                <span className="sub">
                  {day(o.pod.closes_at)}, {count(o)}, {usd(o.share.pay_cents)}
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
