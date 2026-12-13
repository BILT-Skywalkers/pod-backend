/* 11 Shops by category  ·  12 Shop storefront (sample local partners; see PARTNER_SHOPS) */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Art } from "../components/Art.tsx";
import { ChevronLeft, Search } from "../components/Icon.tsx";
import { PodLogoOnDark } from "../components/PodLogo.tsx";
import { Notice } from "../components/Status.tsx";
import { Screen, TabBar, TopBar } from "../components/ui.tsx";
import type { Home } from "../lib/api.ts";
import { PARTNER_SHOPS, residentCents, type PartnerShop } from "../lib/data.ts";
import { usd } from "../lib/format.ts";
import { useApi } from "../lib/useApi.ts";

/* Picks stay on this device: partner orders can't go through Bilt Checkout yet. */
type Bag = Record<string, Record<string, number>>;
const KEY = "pod:shop-bag:v1";

function readBag(): Bag {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "{}") as Bag;
  } catch {
    return {};
  }
}

function useShopBag(shopId: string) {
  const [bag, setBag] = useState<Bag>(readBag);
  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(bag));
    } catch {
      /* storage unavailable: picks last until the page closes */
    }
  }, [bag]);
  const qty = bag[shopId] ?? {};
  const change = (itemId: string, by: number) =>
    setBag((b) => {
      const n = Math.max(0, Math.min(50, (b[shopId]?.[itemId] ?? 0) + by));
      return { ...b, [shopId]: { ...b[shopId], [itemId]: n } };
    });
  return { qty, change };
}

const matches = (shop: PartnerShop, q: string) =>
  [shop.name, shop.category, ...shop.items.map((i) => i.name)].some((t) => t.toLowerCase().includes(q));

export function Shops() {
  const { data: home } = useApi<Home>("/home");
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const shops = query ? PARTNER_SHOPS.filter((s) => matches(s, query)) : PARTNER_SHOPS;

  return (
    <Screen label="Shops" className="shops" overlay={<TabBar />}>
      <div className="shops__head">
        <h1 className="t1">Shops</h1>
        <div className="sub" style={{ marginTop: 2, fontSize: 14 }}>
          Local partners near {home?.building ?? "your building"}
        </div>
      </div>
      <label className="search" style={{ marginTop: 12 }}>
        <Search />
        <input
          type="search"
          placeholder="Search shops or items"
          aria-label="Search shops or items"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      <div className="resident-rates on-dark">
        <PodLogoOnDark width={28} height={30} />
        <span>Resident rates. Your building orders together, so local shops price you like a bulk customer.</span>
      </div>
      {shops.length > 0 ? (
        <div className="shop-grid">
          {shops.map((s) => (
            <Link key={s.id} to={`/shops/${s.id}`} className="shop-tile" style={{ background: s.tint }}>
              <Art name={s.art} size={52} />
              <div className="shop-tile__body">
                <span className="shop-tile__category">{s.category}</span>
                <span className="shop-tile__name">{s.name}</span>
                <span className="shop-tile__off">{s.off_pct}% off</span>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="sub shops__empty" role="status">
          No shops or items match "{q.trim()}".
        </div>
      )}
      <p className="sub shops__note">Sample partner shops. Ordering from them isn't live yet.</p>
    </Screen>
  );
}

export function ShopStore() {
  const { id } = useParams();
  const shop = PARTNER_SHOPS.find((s) => s.id === id);
  const { qty, change } = useShopBag(shop?.id ?? "");
  const [told, setTold] = useState(false);

  useEffect(() => {
    if (!told) return;
    const t = setTimeout(() => setTold(false), 4000);
    return () => clearTimeout(t);
  }, [told]);

  if (!shop)
    return (
      <Screen label="Shop" className="scr--pad">
        <TopBar back="/shops" backLabel="Back to shops" title="Shops" />
        <Notice>We don't have that shop yet.</Notice>
      </Screen>
    );

  const count = shop.items.reduce((n, i) => n + (qty[i.id] ?? 0), 0);
  const total = shop.items.reduce((n, i) => n + (qty[i.id] ?? 0) * residentCents(shop, i), 0);

  return (
    <Screen
      label={shop.name}
      className="store"
      overlay={
        count > 0 && (
          <>
            {told && (
              <div className="store-toast" role="status">
                Partner orders aren't live yet. Your {shop.name} picks stay saved here.
              </div>
            )}
            <button type="button" className="view-cart store-cart on-dark" onClick={() => setTold(true)}>
              <span className="view-cart__count">{count}</span>
              <span className="view-cart__label">Your picks</span>
              <span className="view-cart__price">{usd(total)}</span>
            </button>
          </>
        )
      }
    >
      <div className="store__hero" style={{ background: shop.tint }}>
        <Art name={shop.art} size={96} />
        <Link to="/shops" aria-label="Back to shops" className="store__back">
          <ChevronLeft size={20} strokeWidth={2.4} />
        </Link>
      </div>
      <div className="store__intro">
        <div className="store__title">
          <h1 className="t1" style={{ fontSize: 26 }}>
            {shop.name}
          </h1>
          <span className="sub">{shop.distance}</span>
        </div>
        <div className="store__rate">
          <span className="store__badge">{shop.off_pct}% off for residents</span>
          <span className="sub">Prices already include it</span>
        </div>
        <div style={{ marginTop: 10, fontSize: 14 }}>{shop.drop}</div>
      </div>
      <h2 className="store__section">Popular</h2>
      <div className="store__items">
        {shop.items.map((i) => {
          const n = qty[i.id] ?? 0;
          return (
            <div key={i.id} className="store-item">
              <div className="store-item__tile" style={{ background: i.tint }}>
                <Art name={i.art} size={38} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 500 }}>{i.name}</div>
                <div className="store-item__price">
                  <strong>{usd(residentCents(shop, i))}</strong> <s>{usd(i.price_cents)}</s>
                </div>
              </div>
              {n > 0 ? (
                <div className="stepper">
                  <button type="button" aria-label={`Remove one ${i.name}`} onClick={() => change(i.id, -1)}>
                    −
                  </button>
                  <span aria-live="polite">{n}</span>
                  <button type="button" aria-label={`Add one ${i.name}`} onClick={() => change(i.id, 1)}>
                    +
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="store-item__add"
                  aria-label={`Add ${i.name}`}
                  onClick={() => change(i.id, 1)}
                >
                  +
                </button>
              )}
            </div>
          );
        })}
      </div>
      <p className="sub shops__note" style={{ paddingTop: 14 }}>
        Sample shop. Partner orders aren't live yet, so picks stay on this device.
      </p>
    </Screen>
  );
}
