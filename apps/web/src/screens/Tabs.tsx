import type { Home, MyPods } from "../api.ts";
import { Icon, Loading, go, usd, useApi } from "../ui.tsx";

const STATE: Record<string, string> = {
  OPEN: "Waiting for your card",
  RETRY: "Card declined",
  HELD: "Card held",
  CHARGED: "Paid",
  PARTLY_REFUNDED: "Partly refunded",
};
export function Orders() {
  const { data, error, load } = useApi<MyPods>("/pods/mine", 3_000);
  if (!data) return <Loading error={error} retry={load} />;
  return (
    <div className="px-5 pt-6 pb-28">
      <h1 className="mb-4 text-2xl font-bold">Orders</h1>
      {!data.pods.length && (
        <p className="text-neutral-600">No open orders. When you join a building cart, it shows up here.</p>
      )}
      <ul className="space-y-3">
        {data.pods.map(({ pod, share }) => (
          <li key={pod.pod_id}>
            <button
              onClick={() => go(`/order/${pod.pod_id}`)}
              className="w-full space-y-2 rounded-2xl border border-neutral-200 p-4 text-left"
            >
              <span className="flex justify-between font-semibold">
                <span>{pod.label}</span>
                <span className="tabular-nums">{usd(share.pay_cents)}</span>
              </span>
              {pod.minimum_cents > 0 && (
                <span className="block h-2 overflow-hidden rounded-full bg-neutral-200">
                  <span
                    className="block h-full rounded-full bg-sun transition-all"
                    style={{ width: `${Math.min(100, (100 * pod.total_cents) / pod.minimum_cents)}%` }}
                  />
                </span>
              )}
              <span className="flex justify-between text-sm text-neutral-500">
                <span>{STATE[share.state]}</span>
                {pod.minimum_cents > 0 && (
                  <span>{pod.needed_cents ? `${usd(pod.needed_cents)} to go` : "Minimum reached"}</span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
export function Account() {
  const { data, error, load } = useApi<Home>("/home");
  if (!data) return <Loading error={error} retry={load} />;
  return (
    <div className="space-y-4 px-5 pt-6 pb-28">
      <h1 className="text-2xl font-bold">Account</h1>
      <div className="rounded-2xl border border-neutral-200 p-4">
        <p className="font-semibold">{data.building}</p>
        <p className="text-sm text-neutral-500">{data.unit}</p>
      </div>
      <p className="flex gap-2 text-sm text-neutral-600">
        <Icon name="account" className="size-5 shrink-0" />
        This is a demo account. Neighbors see a building cart's total, never your items or your name.
      </p>
    </div>
  );
}
