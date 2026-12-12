import type { Savings as Data } from "../api.ts";
import { Loading, Logo, usd, useApi } from "../ui.tsx";

export function Savings() {
  const { data: s, error, load } = useApi<Data>("/savings");
  if (!s) return <Loading error={error} retry={load} />;
  const max = Math.max(1, ...s.weeks.map((w) => w.cents));
  const row = (k: string, c: number) => (
    <div className="flex justify-between border-b border-neutral-200 py-3">
      <dt className="text-neutral-600">{k}</dt>
      <dd className="font-semibold tabular-nums">{usd(c)}</dd>
    </div>
  );
  return (
    <div className="space-y-6 px-5 pt-6 pb-28">
      <h1 className="text-2xl font-bold">Savings</h1>
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-neutral-500">Saved in {s.month}</p>
          <p className="text-4xl font-bold tabular-nums">{usd(s.saved_cents)}</p>
          {s.pending_cents > 0 && <p className="text-sm text-neutral-500">Includes {usd(s.pending_cents)} pending</p>}
        </div>
        <p className="text-right text-sm font-semibold">
          {s.carts} {s.carts === 1 ? "cart" : "carts"}
          <span className="block font-normal text-neutral-500">{usd(s.per_cart_cents)} per cart</span>
        </p>
      </div>
      <ul aria-label="Savings by week" className="grid auto-cols-fr grid-flow-col gap-3 text-center text-xs">
        {s.weeks.map((w) => (
          <li key={w.label} className="flex flex-col justify-end">
            <span className="mb-1 font-semibold tabular-nums">
              {w.cents > 0 ? usd(w.cents) : <span className="sr-only">Nothing saved</span>}
            </span>
            <span
              className={`mx-auto w-12 rounded-md ${w.cents === 0 ? "bg-neutral-200" : w.current ? "bg-sun" : "bg-ink"}`}
              style={{ height: w.cents ? `${(96 * w.cents) / max}px` : "4px" }}
            />
            <span className="mt-2 text-neutral-500">
              {w.label}
              {w.current && " (now)"}
            </span>
          </li>
        ))}
      </ul>
      <dl className="text-sm">
        {row("Small order fees skipped", s.small_order_skipped_cents)}
        {row("Delivery fees skipped", s.delivery_skipped_cents)}
        {row("Store offer discounts", s.offers_cents)}
      </dl>
      {s.building && (
        <div className="flex items-center justify-between rounded-2xl bg-mist p-4">
          <div>
            <p className="text-sm font-semibold">{s.building.name} saved together</p>
            <p className="text-xs text-neutral-500">
              This month, across {s.building.carts} carts{s.building.demo && " (demo data)"}
            </p>
          </div>
          <p className="font-bold tabular-nums">{usd(s.building.saved_cents)}</p>
        </div>
      )}
      <section>
        <h2 className="font-semibold">Recent</h2>
        <ul>
          {s.recent.map((r) => (
            <li key={r.at} className="flex items-center gap-3 border-b border-neutral-200 py-3">
              <span className="grid size-10 place-items-center rounded-full bg-mist">
                <Logo className="h-5" />
              </span>
              <div className="flex-1">
                <p className="text-sm font-medium">{r.label}</p>
                <p className="text-xs text-neutral-500">
                  {new Date(r.at).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    timeZone: "America/New_York",
                  })}
                  {r.status === "pending" && ", pending"}
                </p>
              </div>
              <p
                className={`text-sm font-semibold tabular-nums ${r.status === "pending" ? "text-neutral-500" : "text-leaf"}`}
              >
                {usd(r.saved_cents)}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
