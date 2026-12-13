/* 6 Brands tab: building deals in the canvas's card grid, then the brands you can shop now */
import { useState } from "react";
import { Link } from "react-router-dom";
import { Art } from "../components/Art.tsx";
import { BagRows } from "../components/Bag.tsx";
import { Heart, LinkIcon } from "../components/Icon.tsx";
import { Loading } from "../components/Status.tsx";
import { Chip, ProgressBar, Screen, TabBar } from "../components/ui.tsx";
import { BRAND_CATEGORIES, BRAND_DEALS, type BrandDeal } from "../lib/data.ts";
import type { Brand, Cart } from "../lib/api.ts";
import { useApi } from "../lib/useApi.ts";

type Category = (typeof BRAND_CATEGORIES)[number];

function dealNumbers(d: BrandDeal) {
  if (d.kind === "spend") {
    return {
      need: `Add $${Math.max(0, d.goal - d.building)}`,
      pct: (d.building / d.goal) * 100,
      progress: `$${d.building} of $${d.goal}`,
    };
  }
  return { need: d.cta, pct: (d.booked / d.seats) * 100, progress: d.progressLabel };
}

/** A brand whose items you can shop now. */
function ShopCard({ brand }: { brand: Brand }) {
  return (
    <Link to={`/brands/${brand.id}`} className="brand-card" aria-label={`${brand.name}: ${brand.blurb}. Shop now`}>
      <img src={`/brands/${brand.id}.webp`} alt="" className="brand-card__img" />
      <div className="brand-card__body">
        <span className="brand-card__name">{brand.name}</span>
        <span className="brand-card__offer">{brand.blurb}</span>
        <span className="brand-card__need">Shop now</span>
        <span className="brand-card__progress">From their own site</span>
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
        <ProgressBar percent={pct} color="#FFD60A" height={4} style={{ marginTop: 4 }} />
        <span className="brand-card__progress">{progress}</span>
        <a className="brand-card__visit" href={deal.url} target="_blank" rel="noreferrer">
          Visit {new URL(deal.url).hostname.replace("www.", "")}
        </a>
      </div>
    </div>
  );
}

/** The sample deal the building is nearest to. */
function Feature({ deal }: { deal: BrandDeal }) {
  const { need, pct, progress } = dealNumbers(deal);
  return (
    <a className="feature-card" href={deal.url} target="_blank" rel="noreferrer">
      <span className="feature-card__body">
        <span className="feature-card__label">Closest to unlocking (sample)</span>
        <strong>
          {deal.name} {deal.offer.replace(/ at \$\d+$/, "").toLowerCase()}
        </strong>
        <span className="feature-card__line">{need} and the whole building gets it.</span>
        <ProgressBar percent={pct} height={6} style={{ background: "rgba(17, 17, 17, 0.15)" }} />
        <span className="feature-card__count">{progress}</span>
      </span>
      {(deal.poster ?? deal.image) && <img src={deal.poster ?? deal.image} alt="" />}
    </a>
  );
}

export function Brands() {
  const { data, error, load } = useApi<{ brands: Brand[] }>("/brands");
  const { data: cart } = useApi<Cart>("/cart");
  const [cat, setCat] = useState<Category>("All");
  const { saved, toggle } = useSaved();
  const inCat = (c: string) => cat === "All" || c === cat;
  const live = (data?.brands ?? []).filter((b) => inCat(b.category));
  const deals = BRAND_DEALS.filter((d) => inCat(d.category));
  const closest = [...deals].sort((a, b) => dealNumbers(b).pct - dealNumbers(a).pct)[0];

  const others = deals.filter((d) => d !== closest);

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
      {cart && cart.brand_lines.length > 0 && (
        <div style={{ padding: "0 16px" }}>
          <BagRows cart={cart} />
        </div>
      )}
      {closest && <Feature deal={closest} />}
      {others.length > 0 && (
        <>
          <div className="brands__section">
            <h2 className="t2">All deals</h2>
            <span className="sub">Samples</span>
          </div>
          <div className="brand-grid">
            {others.map((d) => (
              <DealCard key={d.id} deal={d} saved={saved.includes(d.id)} onSave={() => toggle(d.id)} />
            ))}
          </div>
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
            <h2 className="t2">Shop now</h2>
            <span className="sub">Buy in Pod</span>
          </div>
          <div className="brand-grid">
            {live.map((b) => (
              <ShopCard key={b.id} brand={b} />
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
