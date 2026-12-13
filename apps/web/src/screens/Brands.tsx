/* 6 Brands tab */
import { useState } from "react";
import { Art } from "../components/Art.tsx";
import { Loading } from "../components/Status.tsx";
import { Chip, ProgressBar, Screen, TabBar } from "../components/ui.tsx";
import { BRAND_CATEGORIES, BRAND_DEALS, type BrandDeal } from "../lib/data.ts";
import type { Brand } from "../lib/api.ts";
import { useApi } from "../lib/useApi.ts";
import { LiveBrands } from "./Brand.tsx";

function dealNumbers(d: BrandDeal) {
  if (d.kind === "spend") {
    return {
      need: `Spend $${Math.max(0, d.goal - d.building)}`,
      pct: (d.building / d.goal) * 100,
      progress: `Building at $${d.building} of $${d.goal}`,
    };
  }
  return { need: d.cta, pct: (d.booked / d.seats) * 100, progress: d.progressLabel };
}

function BrandCard({ deal }: { deal: BrandDeal }) {
  const { need, pct, progress } = dealNumbers(deal);
  return (
    <div className="brand-card">
      {deal.image ? (
        <img
          src={deal.image}
          alt=""
          className="brand-card__img"
          style={{ objectPosition: deal.imagePosition ?? "center" }}
        />
      ) : (
        <div className="brand-card__img brand-card__art" style={{ background: deal.tint }}>
          <Art name={deal.art} size={64} />
        </div>
      )}
      <div className="brand-card__body">
        <span className="brand-card__name">{deal.name}</span>
        <span className="brand-card__offer">{deal.offer}</span>
        <span className="brand-card__need">{need}</span>
        <ProgressBar percent={pct} height={4} style={{ marginTop: 4 }} />
        <span className="brand-card__progress">{progress}</span>
      </div>
    </div>
  );
}

export function Brands() {
  const { data, error, load } = useApi<{ brands: Brand[] }>("/brands");
  const [cat, setCat] = useState<(typeof BRAND_CATEGORIES)[number]>("All");
  const deals = cat === "All" ? BRAND_DEALS : BRAND_DEALS.filter((d) => d.category === cat);

  return (
    <Screen label="Brands" className="brands" overlay={<TabBar />}>
      <div className="brands__head">
        <h1 className="t1">Brands</h1>
      </div>
      <div className="brands__section">
        <span style={{ fontSize: 15, fontWeight: 600 }}>Shop live</span>
        <span className="sub">Straight from their sites</span>
      </div>
      {data ? <LiveBrands brands={data.brands} /> : <Loading error={error} retry={load} />}
      <div className="brands__section" style={{ marginTop: 8 }}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>Building deals</span>
        <span className="sub">Sample deals, coming later</span>
      </div>
      <div className="chips" role="group" aria-label="Filter deals">
        {BRAND_CATEGORIES.map((c) => (
          <Chip key={c} active={c === cat} onClick={() => setCat(c)}>
            {c}
          </Chip>
        ))}
      </div>
      {deals.length > 0 ? (
        <div className="brand-grid">
          {deals.map((d) => (
            <BrandCard key={d.id} deal={d} />
          ))}
        </div>
      ) : (
        <div className="brands__empty">
          <div style={{ fontSize: 15, fontWeight: 600 }}>No {cat.toLowerCase()} deals yet</div>
        </div>
      )}
    </Screen>
  );
}
