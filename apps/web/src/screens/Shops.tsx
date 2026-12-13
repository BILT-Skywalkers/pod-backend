/* 11 Shops by category  ·  12 Shop storefront (sample local partners; see PARTNER_SHOPS) */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Clock, Search, Tag } from "../components/Icon.tsx";
import { InfoSheet } from "../components/InfoSheet.tsx";
import { Notice } from "../components/Status.tsx";
import { Screen, TabBar, TopBar } from "../components/ui.tsx";
import { PARTNER_SHOPS, residentCents, type PartnerShop } from "../lib/data.ts";
import { usd } from "../lib/format.ts";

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

/** Sample drops: every morning at 8, for orders in by 10 the night before, New York time. */
function nextDrop(at = new Date()) {
  const [h, min] = at
    .toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/New_York" })
    .split(":")
    .map(Number) as [number, number];
  const tonight = h < 22;
  const left = ((tonight ? 22 : 46) - h) * 60 - min;
  const when = new Date(at.getTime() + 2 * 86_400_000);
  return {
    tonight,
    day: tonight ? "Tomorrow" : when.toLocaleDateString("en-US", { weekday: "long", timeZone: "America/New_York" }),
    left: `${Math.floor(left / 60)}h ${left % 60}m`,
  };
}

export function Shops() {
  const drop = nextDrop();
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const shops = query ? PARTNER_SHOPS.filter((s) => matches(s, query)) : PARTNER_SHOPS;

  return (
    <Screen label="Shops" className="shops" overlay={<TabBar />}>
      <div className="shops__head">
        <h1 className="t1">My shops</h1>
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
      {!query && (
        <>
          <section className="drop-card">
            <div>
              <div className="drop-card__label">Next building drop (sample)</div>
              <div className="drop-card__when">{drop.day}, 8 AM</div>
              <div>Order by 10 PM {drop.tonight ? "tonight" : "tomorrow"}</div>
            </div>
            <span className="drop-card__timer">
              <Clock /> {drop.left} left
            </span>
          </section>
          <h2 className="t2 shops__section">Categories</h2>
          <div className="cat-grid">
            {PARTNER_SHOPS.map((s) => (
              <Link key={s.id} to={`/shops/${s.id}`} className="cat-tile" style={{ background: s.tint }}>
                <img src={s.icon} alt="" />
                <span>
                  <strong>{s.category}</strong>
                  <span>Up to {s.off_pct}% off</span>
                </span>
              </Link>
            ))}
          </div>
        </>
      )}
      <div className="section-head section-head--pad">
        <h2 className="t2">{query ? "Results" : "Partner shops"}</h2>
        <span className="sub">Samples</span>
      </div>
      <p className="shops__notice">
        <Tag />
        <span>
          Residents get special prices at partner shops. <span className="sub">Ordering isn't live yet.</span>
        </span>
      </p>
      <div className="shop-list">
        {shops.map((s) => (
          <Link key={s.id} to={`/shops/${s.id}`} className="shop-row">
            <img className="shop-row__photo" src={s.photo} alt="" />
            <span className="shop-row__text">
              <strong>{s.name}</strong>
              <span className="sub">
                {s.category}, {s.distance}
              </span>
              <span className="shop-row__off">{s.off_pct}% off</span>
            </span>
            <ChevronRight />
          </Link>
        ))}
        {shops.length > 0 && (
          <p className="sub shops__credit">
            Photos from{" "}
            <a href="/shops-photos/CREDITS.txt" target="_blank" rel="noreferrer">
              Wikimedia Commons
            </a>
          </p>
        )}
        {!shops.length && (
          <p className="sub" role="status">
            No shops or items match "{q.trim()}".
          </p>
        )}
      </div>
    </Screen>
  );
}

export function ShopStore() {
  const { id } = useParams();
  const shop = PARTNER_SHOPS.find((s) => s.id === id);
  const { qty, change } = useShopBag(shop?.id ?? "");
  const [open, setOpen] = useState(false);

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
            <button type="button" className="view-cart store-cart on-dark" onClick={() => setOpen(true)}>
              <span className="view-cart__count">{count}</span>
              <span className="view-cart__label">View cart</span>
              <span className="view-cart__price">{usd(total)}</span>
            </button>
            {open && (
              <InfoSheet title={`Your ${shop.name} picks`} onClose={() => setOpen(false)}>
                {shop.items
                  .filter((i) => qty[i.id])
                  .map((i) => (
                    <div key={i.id} className="cart-line">
                      <span style={{ flex: 1 }}>{i.name}</span>
                      <div className="stepper">
                        <button type="button" aria-label={`Remove one ${i.name}`} onClick={() => change(i.id, -1)}>
                          −
                        </button>
                        <span aria-live="polite">{qty[i.id]}</span>
                        <button type="button" aria-label={`Add one ${i.name}`} onClick={() => change(i.id, 1)}>
                          +
                        </button>
                      </div>
                      <span className="cart-line__price">{usd(qty[i.id]! * residentCents(shop, i))}</span>
                    </div>
                  ))}
                <p>This is a sample shop. Partner orders aren't live yet, so your picks stay on this device.</p>
              </InfoSheet>
            )}
          </>
        )
      }
    >
      <div className="store__hero">
        <img src={shop.photo} alt="" />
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
                <img src={i.photo} alt="" className={i.photo.startsWith("/shops-photos") ? "is-scene" : ""} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 500 }}>{i.name}</div>
                <div className="store-item__price">
                  <strong>{usd(residentCents(shop, i))}</strong> <s>{usd(i.price_cents)}</s>
                </div>
              </div>
              <button
                type="button"
                className={`store-item__add ${n > 0 ? "is-in" : ""}`}
                aria-label={n > 0 ? `${i.name}, ${n} in cart. Add one more` : `Add ${i.name}`}
                onClick={() => change(i.id, 1)}
              >
                {n > 0 ? n : "+"}
              </button>
            </div>
          );
        })}
      </div>
      <p className="sub shops__note" style={{ paddingTop: 14 }}>
        Sample shop. Partner orders aren't live yet.
      </p>
    </Screen>
  );
}
