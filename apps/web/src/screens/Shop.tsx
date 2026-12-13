/* 1 Shop (Home tab) */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronRight, Search } from "../components/Icon.tsx";
import { ActiveOrders } from "../components/ActiveOrder.tsx";
import { InfoSheet } from "../components/InfoSheet.tsx";
import { PodLogo } from "../components/PodLogo.tsx";
import { Photo, tint } from "../components/Product.tsx";
import { AiShopper } from "../components/PromptBar.tsx";
import { Loading, Notice } from "../components/Status.tsx";
import { Button, Screen, TabBar } from "../components/ui.tsx";
import { api, type Cart, type Home, type Product } from "../lib/api.ts";
import { usd } from "../lib/format.ts";
import { useApi } from "../lib/useApi.ts";

const CATEGORY_PHOTO: Record<string, string> = {
  produce: "strawberries",
  dairy: "whole-milk",
  bakery: "sourdough-loaf",
  household: "paper-towels",
  pantry: "penne",
  drinks: "orange-juice",
  snacks: "potato-chips",
  frozen: "cheese-pizza",
};

export function Shop() {
  const { data: home, setData, error, load } = useApi<Home>("/home", 5_000);
  const [address, setAddress] = useState(false);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [results, setResults] = useState<Product[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const searching = q.trim() !== "" || category !== null || all;

  useEffect(() => {
    if (!searching) return setResults(null);
    let current = true;
    const t = setTimeout(() => {
      api<{ products: Product[] }>(`/search?q=${encodeURIComponent(q)}${category ? `&category=${category}` : ""}`).then(
        (r) => {
          if (!current) return;
          setResults(r.products);
          setProblem(null);
        },
        (e: Error) => current && setProblem(e.message),
      );
    }, 150);
    return () => {
      current = false;
      clearTimeout(t);
    };
  }, [q, category, searching]);

  if (!home)
    return (
      <Screen label="Shop" overlay={<TabBar />}>
        <Loading error={error} retry={load} />
      </Screen>
    );

  const add = (p: Product) =>
    api<Cart>("/cart/items", "POST", { product_id: p.product_id }).then(
      (c) => {
        setProblem(null);
        setData(
          (h) =>
            h && {
              ...h,
              cart: {
                count: c.count,
                subtotal_cents: c.alone.subtotal_cents,
                qty: Object.fromEntries(c.lines.map((l) => [l.product_id, l.qty])),
              },
            },
        );
      },
      (e: Error) => setProblem(e.message),
    );
  const item = (p: Product) => {
    const n = home.cart.qty[p.product_id] ?? 0;
    return (
      <div key={p.product_id} className="again-item">
        <div className="again-item__tile" style={{ background: tint(p.category) }}>
          <img src={`/products/${p.product_id}.webp`} alt="" loading="lazy" />
          <button
            type="button"
            className={`again-item__add ${n > 0 ? "is-in" : ""}`}
            aria-label={n > 0 ? `${p.name}, ${n} in cart. Add one more` : `Add ${p.name}`}
            onClick={() => void add(p)}
          >
            {n > 0 ? n : "+"}
          </button>
        </div>
        <div className="again-item__price">{usd(p.price_cents)}</div>
        <div className="again-item__name">{p.name}</div>
        {searching && <div className="sub again-item__size">{p.size}</div>}
      </div>
    );
  };
  const signOut = () =>
    api("/auth/logout", "POST").then(
      () => {
        // Nothing this person saved in the browser carries over to the next one.
        localStorage.clear();
        sessionStorage.clear();
        window.location.replace("/sign-in");
      },
      (e: Error) => {
        setAddress(false);
        setProblem(e.message);
      },
    );
  /** Shows the whole store, or goes back from a search. */
  const seeAll = () => {
    setAll(!searching);
    setCategory(null);
    setQ("");
  };
  const heading = q.trim()
    ? "Results"
    : category
      ? home.categories.find((c) => c.slug === category)?.label
      : all
        ? "All groceries"
        : home.is_new
          ? "Start with the basics"
          : "Buy it again";

  return (
    <Screen
      label="Shop"
      className="shop"
      overlay={
        <>
          {home.cart.count > 0 && (
            <Link to="/cart" className="view-cart on-dark">
              <span className="view-cart__count">{home.cart.count}</span>
              <span className="view-cart__label">View cart</span>
              <span className="view-cart__price">{usd(home.cart.subtotal_cents)}</span>
            </Link>
          )}
          <TabBar />
          {address && (
            <InfoSheet
              title="Your address"
              onClose={() => setAddress(false)}
              action={
                <Button variant="outline" onClick={() => void signOut()}>
                  Sign out
                </Button>
              }
            >
              <p>
                {home.building}, {home.unit}.{" "}
                {home.demo_account ? "This is the sample building." : "It comes from your Bilt lease."} Pod only shows
                carts from your own building, so it can't be changed here.
              </p>
            </InfoSheet>
          )}
          <AiShopper auto={home.auto} raised={home.cart.count > 0} onDone={() => void load()} />
        </>
      }
    >
      <div className="shop__head">
        <button type="button" className="deliver-to" onClick={() => setAddress(true)}>
          <span className="sub" style={{ fontSize: 12 }}>
            Deliver to
          </span>
          <span className="deliver-to__address">
            {home.building}, {home.unit} <ChevronDown />
          </span>
        </button>
        <PodLogo width={40} height={42} fill="#FFD60A" />
      </div>

      <label className="search">
        <Search />
        <input
          type="search"
          placeholder="Search groceries"
          aria-label="Search groceries"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      {problem && (
        <div style={{ padding: "12px 16px 0" }}>
          <Notice>{problem}</Notice>
        </div>
      )}

      {!searching && (
        <div className="shop__active">
          <ActiveOrders onChange={load} />
        </div>
      )}
      {!searching && (
        <div className="stat-row">
          <Link to="/carts" className="stat-card stat-card--wide">
            <span className="stat-card__label">
              In your building <ChevronRight color="#111111" />
            </span>
            <span className="stat-card__value is-amber">
              {home.open_carts ? `${home.open_carts} ${home.open_carts === 1 ? "cart" : "carts"} open` : "No carts yet"}
            </span>
            <span className="stat-card__foot">{home.open_carts ? "Join one at checkout" : "Start one"}</span>
          </Link>
          <Link to="/savings" className="stat-card">
            <span className="stat-card__label">
              Saved in {home.saved.month} <ChevronRight color="#111111" />
            </span>
            <span className="stat-card__value is-green">{usd(home.saved.cents)}</span>
            <span className="stat-card__foot">
              {home.saved.carts} shared {home.saved.carts === 1 ? "cart" : "carts"}
            </span>
          </Link>
        </div>
      )}

      <div className="shop__section-head">
        <span className="t2">Categories</span>
        <button type="button" className="shop__see-all" onClick={seeAll}>
          See all
        </button>
      </div>
      <div className="categories" role="group" aria-label="Categories">
        {home.categories.map((c) => (
          <button
            key={c.slug}
            type="button"
            className={`category ${category === c.slug ? "is-active" : ""}`}
            aria-pressed={category === c.slug}
            onClick={() => setCategory(category === c.slug ? null : c.slug)}
          >
            <Photo id={CATEGORY_PHOTO[c.slug]!} category={c.slug} box={62} />
            {c.label}
          </button>
        ))}
      </div>

      <div className="shop__section-head">
        <span className="t2">{heading}</span>
        <button type="button" className="shop__see-all" onClick={seeAll}>
          {searching ? "Clear" : "See all"}
        </button>
      </div>
      {searching ? (
        <div className="shop__grid" aria-live="polite">
          {results?.map(item)}
          {results?.length === 0 && <div className="sub again-empty">Nothing matches. Try a simpler word.</div>}
        </div>
      ) : (
        <div className="shop__grid">{home.buy_again.map(item)}</div>
      )}
    </Screen>
  );
}
