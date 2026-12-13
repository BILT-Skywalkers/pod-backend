/* 7 Shop a brand: items read from the brand's own site, ready to add to that brand's bag */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useParams } from "react-router-dom";
import { bagOf, items } from "../components/Bag.tsx";
import { Bag as BagIcon, ChevronRight, Close, Lock, More } from "../components/Icon.tsx";
import { Loading, Notice } from "../components/Status.tsx";
import { Button, ButtonLink, Chip, Screen, TopBar } from "../components/ui.tsx";
import { api, type Brand as BrandInfo, type Cart, type Visit } from "../lib/api.ts";
import { usd } from "../lib/format.ts";
import { useApi } from "../lib/useApi.ts";

type Product = Visit["products"][number];
export interface Added {
  name: string;
  cart: Cart;
}
const isLink = (t: string) => /^\s*(https?:\/\/|www\.)|\.com\//i.test(t);
/** Shopify serves originals at full size unless asked. */
const photo = (url: string) =>
  url.includes("cdn.shopify.com") ? `${url}${url.includes("?") ? "&" : "?"}width=700` : url;

export function Brand() {
  const { id } = useParams();
  const { data, error, load } = useApi<{ brands: BrandInfo[] }>("/brands");
  const brand = data?.brands.find((b) => b.id === id);
  if (!brand)
    return (
      <Screen label="Brand" className="scr--pad">
        <TopBar back="/brands" backLabel="Back to brands" title="Brands" />
        {data ? <Notice>We don't have that brand yet.</Notice> : <Loading error={error} retry={load} />}
      </Screen>
    );
  return <Store key={brand.id} brand={brand} brands={data!.brands} />;
}

function Store({ brand, brands }: { brand: BrandInfo; brands: BrandInfo[] }) {
  const [text, setText] = useState("");
  /** What's on screen: null is the first look, before anyone searches. */
  const [asked, setAsked] = useState<string | null>(null);
  const [visit, setVisit] = useState<Visit | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [added, setAdded] = useState<Added | null>(null);
  const latest = useRef(0);

  const go = (ask: string | null) => {
    const n = ++latest.current;
    setAsked(ask);
    setVisit(null);
    setProblem(null);
    const body = ask === null ? { store: brand.id } : isLink(ask) ? { url: ask } : { store: brand.id, query: ask };
    api<Visit>("/brands/visits", "POST", body).then(
      (v) => n === latest.current && setVisit(v),
      (e: Error) => n === latest.current && setProblem(e.message),
    );
  };
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    go(null);
  });

  return (
    <Screen label={brand.name} className="scr--pad brand-store" overlay={<BagBanner brand={brand} added={added} />}>
      <BrandBar brand={brand} />
      <BrandHero brand={brand} />
      <form
        className="prompt__form brand-ask"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) go(text.trim());
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={120}
          aria-label={`Search ${brand.name}`}
          placeholder={`Search ${brand.name}`}
        />
        <button type="submit" aria-label="Search" disabled={!text.trim()}>
          <ChevronRight size={18} color="#111111" />
        </button>
      </form>
      <div className="brand-chips">
        {[null, ...brand.tries].map((t) => (
          <Chip
            key={t ?? "all"}
            active={asked === t}
            onClick={() => {
              setText("");
              go(t);
            }}
          >
            {t ?? "All"}
          </Chip>
        ))}
      </div>
      {problem ? (
        <Notice>{problem}</Notice>
      ) : (
        <Finds
          key={visit?.visit_id ?? "waiting"}
          brand={(visit && brands.find((b) => b.id === visit.store)) ?? brand}
          first={visit}
          onAdded={setAdded}
        />
      )}
    </Screen>
  );
}

/** The brand's own banner, from its website. */
export function BrandHero({ brand }: { brand: BrandInfo }) {
  return (
    <div className="brand-hero">
      <img src={`/brands/${brand.id}.webp`} alt="" />
      <p>{brand.blurb}</p>
    </div>
  );
}

/** The top of the in-app browser. */
export function BrandBar({ brand }: { brand: BrandInfo }) {
  return (
    <div className="brand-bar">
      <Link to="/brands" className="icon-btn" aria-label="Back to brands">
        <Close />
      </Link>
      <div>
        <strong>{brand.name}</strong>
        <span>
          <Lock /> {brand.host.replace("www.", "")}
        </span>
      </div>
      <a
        href={`https://${brand.host}`}
        target="_blank"
        rel="noreferrer"
        className="icon-btn"
        aria-label={`Open ${brand.name}'s own site`}
      >
        <More />
      </a>
    </div>
  );
}

/** Pod's bag for this brand: a card while you shop, and a sheet when something lands in it. */
export function BagBanner({ brand, added }: { brand: BrandInfo; added: Added | null }) {
  const { data } = useApi<Cart>("/cart");
  const [seen, setSeen] = useState<Added | null>(null);
  const cart = added?.cart ?? data;
  if (!cart) return null;
  const bag = bagOf(cart, brand.id);
  if (added && added !== seen && bag.count)
    return (
      <div className="found-sheet" role="status">
        <button type="button" className="sheet__grip" aria-label="Keep shopping" onClick={() => setSeen(added)} />
        <div className="found-sheet__row">
          <img src={(bag.lines.find((l) => l.name === added.name) ?? bag.lines[0]!).image_url} alt="" />
          <div>
            <strong>Added to your bag</strong>
            <span className="sub">
              {items(bag.count)}, {usd(bag.total_cents)}
            </span>
          </div>
        </div>
        <div className="found-sheet__note">
          <strong>{added.name}</strong>
          Bought on its own in Pod. Your neighbors never see it.
        </div>
        <ButtonLink to={`/brands/${brand.id}/bag`} variant="yellow">
          Review my bag
        </ButtonLink>
      </div>
    );
  const card = (
    <>
      <span className="bag-pill__icon">
        <BagIcon />
      </span>
      <span className="bag-pill__text">
        <strong>{bag.count ? `Your ${brand.name} bag` : `Buy ${brand.name} in Pod`}</strong>
        {bag.count ? items(bag.count) : "Shop as usual. Pod keeps your bag."}
      </span>
      <span className="bag-pill__total">Bag {bag.count ? usd(bag.total_cents) : "$0"}</span>
    </>
  );
  return bag.count ? (
    <Link to={`/brands/${brand.id}/bag`} className="bag-pill">
      {card}
    </Link>
  ) : (
    <div className="bag-pill">{card}</div>
  );
}

/** A visit's items, shown as they come in. `first` is null while the visit is still being started. */
export function Finds({
  brand,
  first,
  onAdded,
}: {
  brand: BrandInfo;
  first: Visit | null;
  onAdded: (a: Added) => void;
}) {
  const [v, setV] = useState(first);
  const over = v?.stage === "done" || v?.stage === "failed";
  const id = first?.visit_id;
  useEffect(() => {
    if (!id || over) return;
    const t = setInterval(() => void api<Visit>(`/brands/visits/${id}`).then(setV, () => {}), 700);
    return () => clearInterval(t);
  }, [id, over]);
  const products = v?.products ?? [];
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Product | null>(null);
  // A pasted link is one product, so go straight to its sizes.
  const only = over && products.length === 1 && !v?.query ? products[0]! : null;
  useEffect(() => {
    if (only) setOpen(only);
  }, [only?.source_url]);
  const site = brand.host.replace("www.", "");

  return (
    <div className="finds" aria-busy={!over} ref={list}>
      {!over && (
        <p className="finds__wait" role="status">
          <span className="agent__dot" aria-hidden="true" />
          {products.length ? "Getting more items…" : `Getting items from ${brand.name}. They'll be here shortly…`}
        </p>
      )}
      {v?.note && <Notice>{v.note}</Notice>}
      {v?.demo && products.length > 0 && <p className="sub">Sample products, not from the real site.</p>}
      <div className="finds__grid">
        {products.map((p) => (
          <button key={p.source_url} type="button" className="find" onClick={() => setOpen(p)}>
            <img src={photo(p.image_url)} alt="" />
            <span className="find__name">{p.name}</span>
            <span className="find__price">{priceOf(p)}</span>
            {p.options.length > 1 && (
              <span className="find__more">
                {inStock(p) === 1 ? `1 ${brand.choice.toLowerCase()}` : `${inStock(p)} ${brand.choice.toLowerCase()}s`}{" "}
                in stock
              </span>
            )}
          </button>
        ))}
        {!over &&
          Array.from({ length: Math.max(1, 4 - products.length) }, (_, i) => (
            <div key={i} className="find find--wait" aria-hidden="true">
              <div />
              <span />
              <span />
            </div>
          ))}
      </div>
      {open &&
        createPortal(
          <Pick
            p={open}
            brand={brand}
            visit={v!.visit_id}
            onClose={() => setOpen(null)}
            onAdded={(cart) => {
              setOpen(null);
              onAdded({ name: open.name, cart });
            }}
          />,
          list.current!.closest(".screen")!,
        )}
      {over && !v.demo && products.length > 0 && (
        <p className="sub">
          Prices and stock from {site}, checked at{" "}
          {new Date(products[0]!.fetched_at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}.{" "}
          <a href={`https://${brand.host}`} target="_blank" rel="noreferrer">
            Visit {site}
          </a>
        </p>
      )}
    </div>
  );
}

const inStock = (p: Product) => p.options.filter((o) => o.in_stock).length;
function priceOf(p: Product) {
  const prices = p.options.map((o) => o.price_cents);
  const from = Math.min(...prices);
  return `${from < Math.max(...prices) ? "From " : ""}${usd(from)}`;
}

/** One product: choose a size or color, then add it. */
function Pick({
  p,
  brand,
  visit,
  onClose,
  onAdded,
}: {
  p: Product;
  brand: BrandInfo;
  visit: string;
  onClose: () => void;
  onAdded: (c: Cart) => void;
}) {
  const [pick, setPick] = useState(p.options.length === 1 ? p.options[0]! : null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    sheet.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const add = () => {
    if (!pick || busy) return;
    setBusy(true);
    setProblem(null);
    api<Cart>(`/brands/visits/${visit}/add`, "POST", { source_url: p.source_url, option_id: pick.id }).then(
      onAdded,
      (e: Error) => {
        setProblem(e.message);
        setBusy(false);
      },
    );
  };
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pick-title"
      className="scrim scrim--sheet"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="sheet" ref={sheet} tabIndex={-1}>
        <button type="button" className="icon-btn pick__close" aria-label="Close" onClick={onClose}>
          <Close />
        </button>
        <img className="pick__photo" src={photo(pick?.image_url ?? p.image_url)} alt={p.name} />
        <div className="pick__head">
          <div>
            <span className="sub">{brand.name}</span>
            <h2 id="pick-title">{p.name}</h2>
          </div>
          <strong>{pick ? usd(pick.price_cents) : priceOf(p)}</strong>
        </div>
        {p.options.length > 1 && (
          <div className="find__options" role="group" aria-label={brand.choice}>
            {p.options.map((o) => (
              <button
                key={o.id}
                type="button"
                className={`chip ${pick?.id === o.id ? "chip--active" : ""}`}
                aria-pressed={pick?.id === o.id}
                disabled={!o.in_stock}
                aria-label={o.in_stock ? o.label : `${o.label}, sold out`}
                onClick={() => setPick(o)}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
        {problem && <Notice>{problem}</Notice>}
        <Button variant="yellow" disabled={!pick?.in_stock || busy} onClick={add}>
          {pick && !pick.in_stock ? "Sold out" : pick ? "Add to bag" : `Choose a ${brand.choice.toLowerCase()}`}
        </Button>
        <a className="brand-out" href={p.source_url} target="_blank" rel="noreferrer">
          See it on {brand.host.replace("www.", "")}
        </a>
      </div>
    </div>
  );
}
