/* 5 Savings */
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "../components/Icon.tsx";
import { Loading } from "../components/Status.tsx";
import { Screen, TabBar } from "../components/ui.tsx";
import type { Savings as Data } from "../lib/api.ts";
import { usd, usdWhole } from "../lib/format.ts";
import { useApi } from "../lib/useApi.ts";

const part = (iso: string, what: Intl.DateTimeFormatOptions) =>
  new Date(iso).toLocaleDateString("en-US", { ...what, timeZone: "America/New_York" });

export function Savings() {
  const { data: s, error, load } = useApi<Data>("/savings");
  if (!s)
    return (
      <Screen label="Savings" className="savings" overlay={<TabBar />}>
        <h1 className="t1">Savings</h1>
        <Loading error={error} retry={load} />
      </Screen>
    );
  const max = Math.max(1, ...s.weeks.map((w) => w.cents));
  const parts = [
    { label: "Small order fees", cents: s.small_order_skipped_cents, color: "ink" },
    { label: "Delivery fees", cents: s.delivery_skipped_cents, color: "yellow" },
    { label: "Resident discounts", cents: s.offers_cents, color: "green" },
  ];
  return (
    <Screen label="Savings" className="savings" overlay={<TabBar />}>
      <h1 className="t1">Savings</h1>
      <section className="savings-hero">
        <div className="savings-hero__top">
          <span className="savings-hero__month">
            <ChevronLeft size={13} color="#BDBDBD" />
            {s.month.slice(0, 3)}
            <ChevronRight size={13} color="#BDBDBD" />
          </span>
          <span>
            {s.carts} {s.carts === 1 ? "cart" : "carts"}
          </span>
        </div>
        <div className="savings-hero__total">{usd(s.saved_cents)}</div>
        <div className="savings-hero__caption">
          saved this month{s.pending_cents > 0 && `, ${usd(s.pending_cents)} still pending`}
        </div>
        <div
          className="week-chart"
          role="img"
          aria-label={`Savings by week: ${s.weeks.map((w) => `${w.label}, ${usd(w.cents)}`).join("; ")}`}
        >
          {s.weeks.map((w) => (
            <div key={w.label} className={`week-chart__col ${w.current ? "is-current" : ""}`}>
              <span className="week-chart__amount">{w.cents > 0 && usdWhole(w.cents)}</span>
              <span
                className={`week-chart__bar ${w.cents ? "" : "is-empty"}`}
                style={{ height: Math.max(4, Math.round((62 * w.cents) / max)) }}
              />
              <span className="week-chart__label">{w.current ? "This week" : w.label}</span>
            </div>
          ))}
        </div>
      </section>

      <div className="stat-row stat-row--savings">
        <div className="stat-card">
          <span className="stat-card__label">Per cart</span>
          <span className="stat-card__value">{usd(s.per_cart_cents)}</span>
          <span className="stat-card__foot">on average</span>
        </div>
        {s.building && (
          <div className="stat-card">
            <span className="stat-card__label">Your building</span>
            <span className="stat-card__value is-green">{usdWhole(s.building.saved_cents)}</span>
            <span className="stat-card__foot">
              {s.building.carts} {s.building.carts === 1 ? "cart" : "carts"}
              {s.building.demo && ", demo data"}
            </span>
          </div>
        )}
      </div>

      <h2 className="t2 savings__section">Where it came from</h2>
      <div className="stack-bar" aria-hidden="true">
        {parts.map((p) => (
          <span key={p.label} className={`is-${p.color}`} style={{ flexGrow: p.cents }} />
        ))}
      </div>
      <ul className="legend">
        {parts.map((p) => (
          <li key={p.label}>
            <span className={`legend__dot is-${p.color}`} />
            <span>{p.label}</span>
            <strong>{usd(p.cents)}</strong>
          </li>
        ))}
      </ul>

      <div className="section-head">
        <h2 className="t2">Recent</h2>
        <Link to="/orders" className="shop__see-all">
          See all
        </Link>
      </div>
      {!s.recent.length && <p className="sub">Your first shared cart will show up here.</p>}
      {s.recent.map((r) => (
        <div key={r.at} className="recent-row">
          <span className="date-tile">
            <span>{part(r.at, { month: "short" })}</span>
            <strong>{part(r.at, { day: "numeric" })}</strong>
          </span>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>{r.label}</div>
            <div className="sub">{r.status === "pending" ? "Pending until the cart closes" : "Ordered"}</div>
          </div>
          <span className="saved" style={{ fontSize: 15, fontWeight: 700 }}>
            {usd(r.saved_cents)}
          </span>
        </div>
      ))}
    </Screen>
  );
}
