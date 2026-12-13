/* Orders tab: carts you're in right now */
import { Link } from "react-router-dom";
import { Loading } from "../components/Status.tsx";
import { ProgressBar, Screen, TabBar } from "../components/ui.tsx";
import type { MyPods } from "../lib/api.ts";
import { usd } from "../lib/format.ts";
import { useApi } from "../lib/useApi.ts";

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
export function Orders() {
  const { data, error, load } = useApi<MyPods>("/pods/mine", 3_000);
  return (
    <Screen label="Orders" className="savings" overlay={<TabBar />}>
      <h1 className="t1">Orders</h1>
      {!data ? (
        <Loading error={error} retry={load} />
      ) : (
        <>
          {!data.pods.length && (
            <p className="sub" style={{ fontSize: 15, lineHeight: 1.45 }}>
              No open orders. When you join a building cart, it shows up here.
            </p>
          )}
          {data.pods.map(({ pod, share }) => (
            <Link key={pod.pod_id} to={`/orders/${pod.pod_id}`} className="card order-card">
              <span className="kv" style={{ fontWeight: 600 }}>
                <span>{pod.label}</span>
                <span>{usd(share.pay_cents)}</span>
              </span>
              {pod.minimum_cents > 0 && (
                <ProgressBar
                  percent={(100 * pod.total_cents) / pod.minimum_cents}
                  height={6}
                  color="#FFD60A"
                  label="Progress to the minimum"
                />
              )}
              <span className="kv sub">
                <span>
                  {pod.status === "CONFIRMED"
                    ? "Ordered"
                    : (share.paid_with === "bilt" ? BILT_STATE : STATE)[share.state]}
                </span>
                {pod.status === "CONFIRMED" ? (
                  <span>{pod.pod_id.startsWith("bag_") ? pod.window : `Delivery ${pod.window}`}</span>
                ) : (
                  pod.minimum_cents > 0 && (
                    <span>{pod.needed_cents ? `${usd(pod.needed_cents)} to go` : "Minimum reached"}</span>
                  )
                )}
              </span>
            </Link>
          ))}
        </>
      )}
    </Screen>
  );
}
