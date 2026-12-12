import { useState } from "react";
import { api, type PriceCheck } from "../lib/api.ts";
import { usd } from "../lib/format.ts";
import { useApi } from "../lib/useApi.ts";
import { Notice } from "./Status.tsx";
import { Button } from "./ui.tsx";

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
    <section className="check">
      <h2 className="section-label" style={{ margin: 0 }}>
        Compare with a local store
      </h2>
      {problem && <Notice>{problem}</Notice>}
      {c?.stage === "failed" && <Notice>{c.note}</Notice>}
      {running ? (
        <div className="check">
          <p role="status" className="sub" style={{ margin: 0, fontSize: 14, lineHeight: 1.45 }}>
            {STEP[c.stage](c)}
          </p>
          <div className="check__view">
            {c.watch_url && (
              <iframe
                src={c.watch_url}
                title="Live view of the store, read only"
                sandbox="allow-scripts allow-same-origin"
              />
            )}
          </div>
        </div>
      ) : (
        <>
          {c?.stage === "done" ? (
            <Result c={c} />
          ) : (
            <p className="sub" style={{ margin: 0, fontSize: 14, lineHeight: 1.45 }}>
              We open a nearby grocer's site and look up everything in your cart while you watch. Takes about 30
              seconds.
            </p>
          )}
          <Button variant="outline" onClick={start}>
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
    <div>
      <table className="check__table">
        <thead>
          <tr>
            <th>{c.store_name}</th>
            <th>There</th>
            <th>Pod</th>
          </tr>
        </thead>
        <tbody>
          {c.items.map((i) => (
            <tr key={i.product_id}>
              <td>
                {i.name}
                {i.qty > 1 && ` × ${i.qty}`}
                <span className="sub">
                  {i.found ? (
                    <a href={i.found.url} target="_blank" rel="noreferrer">
                      {i.found.name}
                    </a>
                  ) : (
                    "No close match"
                  )}
                </span>
              </td>
              <td>{i.found ? usd(i.qty * i.found.price_cents) : "–"}</td>
              <td className={i.found ? "" : "muted"}>{usd(i.qty * i.pod_price_cents)}</td>
            </tr>
          ))}
          {found.length > 0 && (
            <tr className="check__total">
              <td>
                {all ? "All items" : `The ${found.length} we could match`}
                <span className="sub">
                  {c.delivery_cents === null
                    ? "Delivery fee not shown"
                    : c.delivery_cents === 0
                      ? "Their delivery is free"
                      : `Their delivery is ${usd(c.delivery_cents)} more`}
                  {c.minimum_cents ? `, ${usd(c.minimum_cents)} minimum` : ""}
                </span>
              </td>
              <td>{usd(c.items_cents)}</td>
              <td>{usd(ours)}</td>
            </tr>
          )}
        </tbody>
      </table>
      <p className="sub" style={{ lineHeight: 1.5 }}>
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
        <a href={c.source_url!} target="_blank" rel="noreferrer">
          {new URL(c.source_url!).hostname.replace("www.", "")}
        </a>
        . Brands and sizes can differ. Pod's prices are demo prices.
        {/* The replay link stops working after an hour. */}
        {c.replay_url && Date.now() - at.getTime() < 55 * 60_000 && (
          <>
            {" "}
            <a href={c.replay_url} target="_blank" rel="noreferrer">
              Watch the recording
            </a>
          </>
        )}
      </p>
    </div>
  );
}
