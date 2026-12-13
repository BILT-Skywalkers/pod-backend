/* 3 Carts that fit you */
import { useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Search } from "../components/Icon.tsx";
import { usePay } from "../components/Pay.tsx";
import { Loading, Notice } from "../components/Status.tsx";
import { Button, Chip, Screen, TopBar } from "../components/ui.tsx";
import type { Matches } from "../lib/api.ts";
import { closes, usd } from "../lib/format.ts";
import { useLivePods } from "../lib/live.ts";
import { useApi } from "../lib/useApi.ts";

const stay = (min: number) => (min % 60 ? `${min} minutes` : min === 60 ? "1 hour" : `${min / 60} hours`);

export function MakeAWhole() {
  const { data: m, error, load } = useApi<Matches>("/cart/matches", 5_000);
  useLivePods(m ? [m.best_match, ...m.open_carts].flatMap((o) => o?.pod_id ?? []) : [], load);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const { start, busy, sheet } = usePay((message) => {
    setProblem(message);
    void load();
  });

  if (!m)
    return (
      <Screen label="Make a whole" className="scr--pad">
        <TopBar back="/cart" backLabel="Back to cart" title="Make a whole" />
        <Loading error={error} retry={load} />
      </Screen>
    );

  const pay = (path: string, body: object, amount_cents: number, detail: string) => {
    if (busy) return;
    setProblem(null);
    void start({
      path,
      body,
      amount_cents,
      detail,
      title: `Your ${usd(m.cart_subtotal_cents)} order`,
      was_cents: m.alone.total_cents,
    });
  };
  const times = (choices: Matches["new_cart"]["choices"]) =>
    open && (
      <div className="times">
        {choices.map((c) => (
          <Chip
            key={c.id}
            active={false}
            onClick={() => pay("/cart/schedule", { window: c.id }, c.you_pay_cents, `New cart, ${c.label}`)}
          >
            {c.label}
          </Chip>
        ))}
      </div>
    );
  const b = m.best_match;
  const full = b ? Math.max(b.minimum_cents, b.cart_total_after_cents) : 1;

  return (
    <Screen label="Make a whole" className="scr--pad" overlay={sheet}>
      <TopBar back="/cart" backLabel="Back to cart" title="Make a whole" />
      <div style={{ marginTop: 8, fontSize: 15, color: "#6B6B6B" }}>
        Your order is {usd(m.cart_subtotal_cents)}.{" "}
        {b
          ? "These carts nearby can take it and drop your fees."
          : "No open cart fits right now, so pick a time and start one."}
      </div>
      {problem && (
        <div style={{ marginTop: 12 }}>
          <Notice>{problem}</Notice>
        </div>
      )}

      {b && (
        <section className="card best-match" aria-label="Best match">
          <div className="best-match__top">
            <span className="best-match__badge">BEST MATCH</span>
            <span className="sub">{closes(b.closes_at, b.closes_in_s)}</span>
          </div>
          <div className="best-match__main">
            <div>
              <div className="t2">{b.label}</div>
              <div className="sub" style={{ marginTop: 4, fontSize: 14 }}>
                {b.building}, your building
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div className="t2">{usd(b.saved_cents)}</div>
              <div className="sub">saved</div>
            </div>
          </div>
          <div style={{ marginTop: 14 }}>
            <div
              className="split-bar"
              role="img"
              aria-label={`${usd(b.from_neighbors_cents)} from neighbors plus ${usd(b.you_add_cents)} from you, of a ${usd(b.minimum_cents)} minimum`}
            >
              <div style={{ width: `${(100 * b.from_neighbors_cents) / full}%`, background: "#111111" }} />
              <div style={{ width: `${(100 * b.you_add_cents) / full}%`, background: "#FFD60A" }} />
            </div>
            <div className="sub split-bar__legend">
              <span>{usd(b.from_neighbors_cents)} from neighbors</span>
              <span>+ {usd(b.you_add_cents)} from you</span>
            </div>
            {b.needed_after_cents > 0 && (
              <div className="sub" style={{ marginTop: 8 }}>
                {usd(b.needed_after_cents)} to go after you join. If it doesn't fill, you aren't charged.
              </div>
            )}
          </div>
          <div className="best-match__pay">
            <span className="muted">You pay{b.you_tax_cents > 0 ? `, incl. ${usd(b.you_tax_cents)} tax` : ""}</span>
            <span>
              <strong>{usd(b.you_pay_cents)}</strong> <s className="muted">{usd(m.alone.total_cents)}</s>
            </span>
          </div>
          <Button
            variant="yellow"
            style={{ marginTop: 14 }}
            disabled={busy}
            onClick={() => pay("/cart/make-whole", { pod_id: b.pod_id }, b.you_pay_cents, `Building cart, ${b.window}`)}
          >
            {busy ? "One moment…" : "Add my order"}
          </Button>
        </section>
      )}

      <h2 className="options-title">Other options</h2>
      <div className="option-tiles">
        <Link to="/cart/browse" className="option-tile">
          <span className="option-tile__icon">
            <Search color="#111111" />
          </span>
          <strong>Browse other carts</strong>
          <span>
            {m.browse.carts.length
              ? `${m.browse.carts.length} open in your building. Save up to ${usd(m.browse.saved_up_to_cents)}`
              : "Pick a date and time that suits you"}
          </span>
        </Link>
        {m.new_cart.choices.length > 0 && (
          <button type="button" className="option-tile" aria-expanded={open} onClick={() => setOpen(!open)}>
            <span className="option-tile__icon">
              <Plus />
            </span>
            <strong>Start a new cart</strong>
            <span>
              {m.new_cart.closes_when_full
                ? `Ordered soon after it reaches $35.00, within ${stay(m.new_cart.open_minutes)}`
                : `Neighbors can join for ${stay(m.new_cart.open_minutes)}`}
            </span>
          </button>
        )}
      </div>
      {times(m.new_cart.choices)}
    </Screen>
  );
}
