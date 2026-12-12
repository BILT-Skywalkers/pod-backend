import { useState } from "react";
import { api, type PriceCheck } from "./api.ts";
import { Button, Notice, usd, useApi } from "./ui.tsx";

type Check = NonNullable<PriceCheck["check"]>;
const STEP: Record<Check["stage"], (c: Check) => string> = {
  queued: () => "Opening a browser…",
  opening: () => "Finding the store…",
  searching: (c) => `Looking for ${c.looking_for?.toLowerCase() ?? "your items"}…`,
  matching: () => "Matching what we found…",
  done: () => "Done",
  failed: () => "Stopped",
};

/** Prices the cart at a real local store, in a browser the member can watch. */
export function StoreCheck() {
  const [watching, setWatching] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { data, setData } = useApi<PriceCheck>("/price-check", watching ? 1_000 : 10_000);
  const c = data?.check;
  const running = !!c && c.stage !== "done" && c.stage !== "failed";
  if (running !== watching) setWatching(running);

  const start = () => {
    setProblem(null);
    api<Check>("/price-check", "POST").then(
      (check) => setData({ check }),
      (e: Error) => setProblem(e.message),
    );
  };
  return (
    <section className="space-y-3">
      <h2 className="font-semibold">Compare with a local store</h2>
      {problem && <Notice>{problem}</Notice>}
      {c?.stage === "failed" && <Notice>{c.note}</Notice>}
      {running ? (
        <div className="space-y-2">
          <p role="status" className="text-sm text-neutral-600">
            {STEP[c.stage](c)}
          </p>
          <div className="aspect-[4/3] overflow-hidden rounded-2xl border border-neutral-200 bg-mist">
            {c.watch_url && (
              <iframe
                src={c.watch_url}
                title="Live view of the store, read only"
                sandbox="allow-scripts allow-same-origin"
                className="size-full border-0"
              />
            )}
          </div>
        </div>
      ) : (
        <>
          {c?.stage === "done" ? (
            <Result c={c} />
          ) : (
            <p className="text-sm text-neutral-600">
              We open a nearby grocer's site and look up everything in your cart while you watch. Takes about 30
              seconds.
            </p>
          )}
          <Button tone="line" onClick={start}>
            {c?.stage === "done" ? "Check again" : "Check prices live"}
          </Button>
        </>
      )}
    </section>
  );
}

function Result({ c }: { c: Check }) {
  const found = c.items.filter((i) => i.found);
  const ours = found.reduce((sum, i) => sum + i.qty * i.pod_price_cents, 0);
  const at = new Date(c.fetched_at!);
  const all = found.length === c.items.length;
  return (
    <div className="text-sm">
      <table className="w-full">
        <thead className="text-left text-neutral-500">
          <tr>
            <th className="pb-2 pr-3 font-normal">{c.store_name}</th>
            <th className="pb-2 pr-3 text-right align-bottom font-normal">There</th>
            <th className="pb-2 text-right align-bottom font-normal">Pod</th>
          </tr>
        </thead>
        <tbody className="align-top tabular-nums">
          {c.items.map((i) => (
            <tr key={i.product_id} className="border-t border-neutral-200">
              <td className="py-2 pr-3">
                {i.name}
                {i.qty > 1 && ` × ${i.qty}`}
                <span className="block text-xs text-neutral-500">
                  {i.found ? (
                    <a href={i.found.url} target="_blank" rel="noreferrer" className="underline">
                      {i.found.name}
                    </a>
                  ) : (
                    "No close match"
                  )}
                </span>
              </td>
              <td className="py-2 pr-3 text-right">{i.found ? usd(i.qty * i.found.price_cents) : "–"}</td>
              <td className={`py-2 text-right ${i.found ? "" : "text-neutral-400"}`}>
                {usd(i.qty * i.pod_price_cents)}
              </td>
            </tr>
          ))}
          {found.length > 0 && (
            <tr className="border-t border-ink font-semibold">
              <td className="py-2 pr-3">
                {all ? "All items" : `The ${found.length} we could match`}
                <span className="block text-xs font-normal text-neutral-500">
                  {c.delivery_cents === null
                    ? "Delivery fee not shown"
                    : c.delivery_cents === 0
                      ? "Their delivery is free"
                      : `Their delivery is ${usd(c.delivery_cents)} more`}
                  {c.minimum_cents ? `, ${usd(c.minimum_cents)} minimum` : ""}
                </span>
              </td>
              <td className="py-2 pr-3 text-right">{usd(c.items_cents)}</td>
              <td className="py-2 text-right">{usd(ours)}</td>
            </tr>
          )}
        </tbody>
      </table>
      <p className="mt-2 text-xs leading-relaxed text-neutral-500">
        {c.demo ? "Sample prices, not a real store. " : ""}
        Read{" "}
        {at.toLocaleString("en-US", {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          timeZone: "America/New_York",
        })}{" "}
        from{" "}
        <a href={c.source_url!} target="_blank" rel="noreferrer" className="underline">
          {new URL(c.source_url!).hostname.replace("www.", "")}
        </a>
        . Brands and sizes can differ. Pod's prices are demo prices.
        {/* The replay link stops working after an hour. */}
        {c.replay_url && Date.now() - at.getTime() < 55 * 60_000 && (
          <>
            {" "}
            <a href={c.replay_url} target="_blank" rel="noreferrer" className="underline">
              Watch the recording
            </a>
          </>
        )}
      </p>
    </div>
  );
}
