import { useState, type ReactNode } from "react";
import type { Matches as Data } from "../api.ts";
import { StoreCheck } from "../storecheck.tsx";
import { usePay } from "../pay.tsx";
import { useLivePods } from "../live.ts";
import { Button, Header, Icon, Loading, Notice, usd, useApi } from "../ui.tsx";

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });

export function Matches() {
  const { data: m, error, load } = useApi<Data>("/cart/matches", 5_000);
  useLivePods(m ? [m.best_match, ...m.open_carts].flatMap((o) => o?.pod_id ?? []) : [], load);
  const [problem, setProblem] = useState<string | null>(null);
  const { start, busy, sheet } = usePay((message) => {
    setProblem(message);
    void load();
  });
  const [open, setOpen] = useState<string | null>(null);
  if (!m)
    return (
      <>
        <Header title="Make a whole" back="/cart" />
        <Loading error={error} retry={load} />
      </>
    );

  const pay = (path: string, body: object, amount_cents: number) => {
    setProblem(null);
    void start({ path, body, amount_cents });
  };
  const join = (o: { pod_id: string; you_pay_cents: number }) =>
    pay("/cart/make-whole", { pod_id: o.pod_id }, o.you_pay_cents);
  const b = m.best_match;

  const row = (
    id: string,
    icon: ReactNode,
    title: string,
    sub: ReactNode,
    saved: string,
    onClick: () => void,
    choices?: { id: string; label: string; you_pay_cents: number }[],
  ) => (
    <li key={id} className="border-b border-neutral-200">
      <button
        disabled={busy}
        aria-expanded={choices ? open === id : undefined}
        onClick={onClick}
        className="flex w-full items-center gap-3 py-4 text-left disabled:opacity-50"
      >
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-mist">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title}</span>
          <span className="block text-sm leading-snug text-neutral-500">{sub}</span>
        </span>
        <span className="text-right text-sm font-semibold">
          {saved}
          <span className="block text-xs font-normal text-neutral-500">saved</span>
        </span>
        <Icon name="next" className="size-4 text-neutral-400" />
      </button>
      {choices && open === id && (
        <div className="flex flex-wrap gap-2 pb-4">
          {choices.map((c) => (
            <button
              key={c.id}
              disabled={busy}
              onClick={() => pay("/cart/schedule", { window: c.id }, c.you_pay_cents)}
              className="min-h-11 rounded-full border border-neutral-300 px-4 text-sm font-medium"
            >
              {c.label}
            </button>
          ))}
        </div>
      )}
    </li>
  );
  const toggle = (id: string) => () => setOpen(open === id ? null : id);

  return (
    <div className="pb-10">
      {sheet}
      <Header title="Make a whole" back="/cart" />
      <div className="space-y-5 px-5">
        <p className="text-sm text-neutral-600">
          Your order is {usd(m.cart_subtotal_cents)}.{" "}
          {b
            ? "These carts nearby can take it and drop your fees."
            : "No open cart fits right now, so pick a time and start one."}
        </p>
        {problem && <Notice>{problem}</Notice>}
        {b && (
          <section className="space-y-3 rounded-2xl border-2 border-ink p-4">
            <div className="flex items-center justify-between text-sm">
              <span className="rounded-md bg-sun px-2 py-1 text-xs font-bold tracking-wide">BEST MATCH</span>
              <span className="text-neutral-500">Closes {time(b.closes_at)}</span>
            </div>
            <div className="flex justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">{b.label}</h2>
                <p className="text-sm text-neutral-500">{b.building}, your building</p>
              </div>
              <p className="text-right text-lg font-bold tabular-nums">
                {usd(b.saved_cents)}
                <span className="block text-xs font-normal text-neutral-500">saved</span>
              </p>
            </div>
            <div
              className="flex h-2 overflow-hidden rounded-full bg-neutral-200"
              role="img"
              aria-label={`${usd(b.cart_total_after_cents)} of the ${usd(b.minimum_cents)} minimum with your order`}
            >
              <span
                className="bg-ink transition-all"
                style={{
                  width: `${(100 * b.from_neighbors_cents) / Math.max(b.minimum_cents, b.cart_total_after_cents)}%`,
                }}
              />
              <span
                className="bg-sun transition-all"
                style={{ width: `${(100 * b.you_add_cents) / Math.max(b.minimum_cents, b.cart_total_after_cents)}%` }}
              />
            </div>
            <div className="flex justify-between text-xs text-neutral-500">
              <span>{usd(b.from_neighbors_cents)} from neighbors</span>
              <span>+ {usd(b.you_add_cents)} from you</span>
            </div>
            {b.needed_after_cents > 0 && (
              <p className="text-sm">
                {usd(b.needed_after_cents)} to go after you join. If it doesn't fill, you aren't charged.
              </p>
            )}
            <div className="flex justify-between">
              <span className="text-neutral-600">You pay</span>
              <span className="font-bold tabular-nums">
                {usd(b.you_pay_cents)}{" "}
                <s className="text-sm font-normal text-neutral-400">{usd(m.alone.total_cents)}</s>
              </span>
            </div>
            <Button disabled={busy} onClick={() => join(b)}>
              {busy ? "Placing your hold…" : "Add my order"}
            </Button>
          </section>
        )}
        <section>
          <h2 className="font-semibold">Other options</h2>
          <ul>
            {m.open_carts.map((o) =>
              row(
                o.pod_id,
                <Ring pct={Math.min(1, o.total_cents / o.minimum_cents)} />,
                o.label,
                <>
                  Your building, {o.window}
                  <br />
                  {usd(o.total_cents)} in cart{o.free_delivery ? ", free delivery with you" : ""}
                </>,
                usd(o.saved_cents),
                () => join(o),
              ),
            )}
            {m.schedule.choices.length > 0 &&
              row(
                "schedule",
                <Icon name="calendar" className="size-5" />,
                "Schedule for later",
                "We match you to a cart for that time",
                `Up to ${usd(m.schedule.saved_up_to_cents)}`,
                toggle("schedule"),
                m.schedule.choices,
              )}
            {m.new_cart.choices.length > 0 &&
              row(
                "new",
                <Icon name="plus" className="size-5" />,
                "Start a new cart",
                "Neighbors see the total, not your items",
                `Up to ${usd(m.new_cart.saved_up_to_cents)}`,
                toggle("new"),
                m.new_cart.choices,
              )}
          </ul>
        </section>
        <StoreCheck />
      </div>
    </div>
  );
}
const Ring = ({ pct }: { pct: number }) => (
  <svg viewBox="0 0 24 24" aria-hidden className="size-6 -rotate-90" fill="none" strokeWidth="4">
    <circle cx="12" cy="12" r="9" stroke="#d4d4d4" />
    <circle cx="12" cy="12" r="9" stroke="#111" pathLength={1} strokeDasharray={`${pct} 1`} />
  </svg>
);
export { time };
