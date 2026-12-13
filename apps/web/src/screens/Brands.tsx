/* 6 Brands tab: building deals in the canvas's card grid, then the live brands Pod can open */
import { useState } from "react";
import { Link } from "react-router-dom";
import { Art, type ArtKey } from "../components/Art.tsx";
import { Heart, LinkIcon } from "../components/Icon.tsx";
import { Loading } from "../components/Status.tsx";
import { Chip, ProgressBar, Screen, TabBar } from "../components/ui.tsx";
import { BRAND_CATEGORIES, BRAND_DEALS, type BrandDeal } from "../lib/data.ts";
import type { Brand } from "../lib/api.ts";
import { useApi } from "../lib/useApi.ts";

type Category = (typeof BRAND_CATEGORIES)[number];

const LIVE_ART: Record<string, { art: ArtKey; tint: string }> = {
  "buck-mason": { art: "tee", tint: "#ECE7DF" },
  bellroy: { art: "wallet", tint: "#F3E6DA" },
};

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

/** A brand Pod can open right now: tapping it starts a live visit to the brand's own site. */
function LiveCard({ brand }: { brand: Brand }) {
  const look = LIVE_ART[brand.id] ?? { art: "tee" as const, tint: "#EDEDED" };
  const site = brand.host.replace("www.", "");
  return (
    <Link to={`/brands/${brand.id}`} className="brand-card" aria-label={`${brand.name}: ${brand.blurb}. Shop live`}>
      <div className="brand-card__img brand-card__art" style={{ background: look.tint }}>
        <Art name={look.art} size={64} />
        <span className="brand-card__tag brand-card__tag--live">Live</span>
      </div>
      <div className="brand-card__body">
        <span className="brand-card__name">{brand.name}</span>
        <span className="brand-card__offer">{brand.blurb}</span>
        <span className="brand-card__need">Shop live</span>
        <span className="brand-card__progress">Pod opens {site} for you</span>
      </div>
    </Link>
  );
}

const SAVED = "pod.saved-brands";
/** Hearted brands, kept on this device only. */
function useSaved() {
  const [saved, setSaved] = useState<string[]>(() => {
    try {
      const x: unknown = JSON.parse(localStorage.getItem(SAVED) ?? "[]");
      return Array.isArray(x) ? x.filter((id) => typeof id === "string") : [];
    } catch {
      return [];
    }
  });
  const toggle = (id: string) => {
    const next = saved.includes(id) ? saved.filter((x) => x !== id) : [...saved, id];
    setSaved(next);
    try {
      localStorage.setItem(SAVED, JSON.stringify(next));
    } catch {
      // Private browsing can refuse storage; the heart still works until the page closes.
    }
  };
  return { saved, toggle };
}

/** A sample building deal: what pooling a brand order will look like. */
function DealCard({ deal, saved, onSave }: { deal: BrandDeal; saved: boolean; onSave: () => void }) {
  const { need, pct, progress } = dealNumbers(deal);
  return (
    <div
      className="brand-card"
      role="group"
      aria-label={`Sample deal. ${deal.name}: ${deal.offer}. ${need}. ${progress}`}
    >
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
      {!deal.banner && (
        <button
          type="button"
          className="brand-card__save"
          aria-label={`Save ${deal.name}`}
          aria-pressed={saved}
          onClick={onSave}
        >
          <span>
            <Heart filled={saved} />
          </span>
        </button>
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
  const [cat, setCat] = useState<Category>("All");
  const { saved, toggle } = useSaved();
  const inCat = (c: string) => cat === "All" || c === cat;
  const live = (data?.brands ?? []).filter((b) => inCat(b.category));
  const deals = BRAND_DEALS.filter((d) => inCat(d.category));

  return (
    <Screen label="Brands" className="brands" overlay={<TabBar />}>
      <div className="brands__head">
        <h1 className="t1">Brands</h1>
        <Link to="/brands/link" aria-label="Paste a product link" className="icon-btn">
          <LinkIcon />
        </Link>
      </div>
      <div className="chips" role="group" aria-label="Filter brands">
        {BRAND_CATEGORIES.map((c) => (
          <Chip key={c} active={c === cat} onClick={() => setCat(c)}>
            {c}
          </Chip>
        ))}
      </div>
      {deals.length > 0 && (
        <>
          <div className="brands__section">
            <span style={{ fontSize: 15, fontWeight: 600 }}>Least you need to spend</span>
            <span className="sub">Your building helps</span>
          </div>
          <div className="brand-grid">
            {deals.map((d) => (
              <DealCard key={d.id} deal={d} saved={saved.includes(d.id)} onSave={() => toggle(d.id)} />
            ))}
          </div>
          <p className="brands__note">Sample deals for this demo, not offers from these brands.</p>
        </>
      )}
      {!data && (
        <div style={{ padding: "14px 12px 0" }}>
          <Loading error={error} retry={load} />
        </div>
      )}
      {live.length > 0 && (
        <>
          <div className="brands__section">
            <span style={{ fontSize: 15, fontWeight: 600 }}>Shop live</span>
            <span className="sub">Straight from their sites</span>
          </div>
          <div className="brand-grid">
            {live.map((b) => (
              <LiveCard key={b.id} brand={b} />
            ))}
          </div>
        </>
      )}
      {data && live.length + deals.length === 0 && (
        <div className="brands__empty">
          <div style={{ fontSize: 15, fontWeight: 600 }}>No {cat.toLowerCase()} brands yet</div>
          <Link to="/brands/link" className="sub" style={{ fontSize: 14, textDecoration: "underline" }}>
            Paste a product link instead
          </Link>
        </div>
      )}
    </Screen>
  );
}
