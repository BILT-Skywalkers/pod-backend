/* 5 Savings */
import { PodLogo } from "../components/PodLogo.tsx";
import { Loading } from "../components/Status.tsx";
import { DetailRow, Screen, TabBar } from "../components/ui.tsx";
import type { Savings as Data } from "../lib/api.ts";
import { day, usd, usdWhole } from "../lib/format.ts";
import { useApi } from "../lib/useApi.ts";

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
  return (
    <Screen label="Savings" className="savings" overlay={<TabBar />}>
      <h1 className="t1">Savings</h1>
      <div className="savings__summary">
        <div>
          <div className="sub" style={{ fontSize: 14 }}>
            Saved in {s.month}
          </div>
          <div className="savings__total">{usd(s.saved_cents)}</div>
          {s.pending_cents > 0 && <div className="sub">Includes {usd(s.pending_cents)} pending</div>}
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: 15, fontWeight: 600 }}>
            {s.carts} {s.carts === 1 ? "cart" : "carts"}
          </div>
          <div className="sub">{usd(s.per_cart_cents)} per cart</div>
        </div>
      </div>

      <div
        className="week-chart"
        role="img"
        aria-label={`Savings by week: ${s.weeks.map((w) => `${w.label}, ${usd(w.cents)}`).join("; ")}`}
      >
        {s.weeks.map((w) => (
          <div key={w.label} className="week-chart__col">
            <span className="week-chart__amount">{w.cents > 0 ? usd(w.cents) : ""}</span>
            <div
              className="week-chart__bar"
              style={{
                height: w.cents ? Math.max(4, (92 * w.cents) / max) : 4,
                background: w.cents === 0 ? "#EDEDED" : w.current ? "#FFD60A" : "#111111",
              }}
            />
            <span className="sub" style={{ fontSize: 11 }}>
              {w.label}
              {w.current && " (now)"}
            </span>
          </div>
        ))}
      </div>

      <div style={{ marginTop: 18 }}>
        <DetailRow label="Small order fees skipped" compact>
          {usd(s.small_order_skipped_cents)}
        </DetailRow>
        <DetailRow label="Delivery fees skipped" compact>
          {usd(s.delivery_skipped_cents)}
        </DetailRow>
        <DetailRow label="Store offer discounts" compact>
          {usd(s.offers_cents)}
        </DetailRow>
      </div>

      {s.building && (
        <div className="building-savings">
          <div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>{s.building.name} saved together</div>
            <div className="sub">
              This month, across {s.building.carts} carts{s.building.demo && " (demo data)"}
            </div>
          </div>
          <span style={{ fontSize: 17, fontWeight: 700 }}>{usdWhole(s.building.saved_cents)}</span>
        </div>
      )}

      <h2 className="section-label" style={{ margin: "16px 0 0" }}>
        Recent
      </h2>
      {!s.recent.length && <p className="sub">Your first shared cart will show up here.</p>}
      {s.recent.map((r) => (
        <div key={r.at} className="recent-row">
          <div className="recent-row__icon">
            <PodLogo width={22} height={23} strokeWidth={20} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 500 }}>{r.label}</div>
            <div className="sub">
              {day(r.at)}
              {r.status === "pending" && ", pending"}
            </div>
          </div>
          <span style={{ fontSize: 15, fontWeight: 600, color: r.status === "pending" ? "#6B6B6B" : "#14804A" }}>
            {usd(r.saved_cents)}
          </span>
        </div>
      ))}
    </Screen>
  );
}
