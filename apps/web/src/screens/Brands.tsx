/* 6 Brands tab */
import { useState } from "react";
import { Link } from "react-router-dom";
import { Art } from "../components/Art.tsx";
import { LinkIcon } from "../components/Icon.tsx";
import { Chip, ProgressBar, Screen, TabBar } from "../components/ui.tsx";
import { BRAND_CATEGORIES, BRAND_DEALS, type BrandDeal } from "../lib/data.ts";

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
  const card = (
    <>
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
    </>
  );
  // Zara is the one sample flow; the other cards only show what a deal looks like.
  if (deal.id !== "zara") return <div className="brand-card">{card}</div>;
  return (
    <Link to="/brands/zara" className="brand-card" aria-label={`${deal.name}: ${deal.offer}. ${need}. ${progress}`}>
      {card}
    </Link>
  );
}

export function Brands() {
  const [cat, setCat] = useState<(typeof BRAND_CATEGORIES)[number]>("All");
  const deals = cat === "All" ? BRAND_DEALS : BRAND_DEALS.filter((d) => d.category === cat);

  return (
    <Screen label="Brands" className="brands" overlay={<TabBar />}>
      <div className="brands__head">
        <h1 className="t1">Brands</h1>
        <Link to="/brands/link" aria-label="Paste a cart link" className="icon-btn">
          <LinkIcon />
        </Link>
      </div>
      <div className="sub" style={{ padding: "6px 16px 0" }}>
        Preview with sample deals. Open Zara to try the flow. Nothing is ordered or charged here yet.
      </div>
      <div className="chips" role="group" aria-label="Filter brands">
        {BRAND_CATEGORIES.map((c) => (
          <Chip key={c} active={c === cat} onClick={() => setCat(c)}>
            {c}
          </Chip>
        ))}
      </div>
      <div className="brands__section">
        <span style={{ fontSize: 15, fontWeight: 600 }}>Least you need to spend</span>
        <span className="sub">Your building helps</span>
      </div>
      {deals.length > 0 ? (
        <div className="brand-grid">
          {deals.map((d) => (
            <BrandCard key={d.id} deal={d} />
          ))}
        </div>
      ) : (
        <div className="brands__empty">
          <div style={{ fontSize: 15, fontWeight: 600 }}>No {cat.toLowerCase()} deals in your building yet</div>
          <div className="sub" style={{ fontSize: 14 }}>
            Shopping a brand we don't list? Paste your cart link and Pod starts a building cart for it.
          </div>
          <Link to="/brands/link" className="btn btn--dark" style={{ marginTop: 8 }}>
            Paste a cart link
          </Link>
        </div>
      )}
    </Screen>
  );
}
