/* 7 Shop a brand: items read from the brand's own site, ready to add to your cart */
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { ChevronRight } from "../components/Icon.tsx";
import { PodLogoOnDark } from "../components/PodLogo.tsx";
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
    <Screen label={brand.name} className="scr--pad brand-store" overlay={<AddedBanner added={added} />}>
      <TopBar back="/brands" backLabel="Back to brands" title={brand.name} />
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
      <div className="times" style={{ borderBottom: 0 }}>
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

export function AddedBanner({ added }: { added: Added | null }) {
  if (!added) return null;
  return (
    <div className="pod-banner on-dark" role="status">
      <div className="pod-banner__row">
        <PodLogoOnDark width={30} height={32} />
        <div style={{ flex: 1 }}>
          <div className="pod-banner__title">Added {added.name}</div>
          <div className="pod-banner__sub">
            {added.cart.count} {added.cart.count === 1 ? "item" : "items"} in your cart
          </div>
        </div>
      </div>
      <ButtonLink to="/cart" variant="yellow" size="md" style={{ marginTop: 12 }}>
        View cart, {usd(added.cart.alone.subtotal_cents + added.cart.brands_cents)}
      </ButtonLink>
    </div>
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
  const site = brand.host.replace("www.", "");

  return (
    <div className="finds" aria-busy={!over}>
      {!over && (
        <p className="finds__wait" role="status">
          <span className="agent__dot" aria-hidden="true" />
          {products.length ? "Getting more items…" : `Getting items from ${brand.name}. They'll be here shortly…`}
        </p>
      )}
      {v?.note && <Notice>{v.note}</Notice>}
      {v?.demo && products.length > 0 && <p className="sub">Sample products, not from the real site.</p>}
      {products.map((p) => (
        <Find
          key={p.source_url}
          p={p}
          brand={brand}
          visit={v!.visit_id}
          onAdded={(cart) => onAdded({ name: p.name, cart })}
        />
      ))}
      {!over && (
        <div className="card find find--wait" aria-hidden="true">
          <div />
          <span />
          <span />
        </div>
      )}
      {over && !v.demo && products.length > 0 && (
        <p className="sub">
          Prices and stock from {site}, checked at{" "}
          {new Date(products[0]!.fetched_at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}.
        </p>
      )}
    </div>
  );
}

function Find({
  p,
  brand,
  visit,
  onAdded,
}: {
  p: Product;
  brand: BrandInfo;
  visit: string;
  onAdded: (c: Cart) => void;
}) {
  const [pick, setPick] = useState(p.options.length === 1 ? p.options[0]! : null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const prices = p.options.map((o) => o.price_cents);
  const from = Math.min(...prices);
  const add = () => {
    if (!pick || busy) return;
    setBusy(true);
    setProblem(null);
    api<Cart>(`/brands/visits/${visit}/add`, "POST", { source_url: p.source_url, option_id: pick.id })
      .then(onAdded, (e: Error) => setProblem(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <article className="card find">
      <img src={photo(pick?.image_url ?? p.image_url)} alt={p.name} />
      <div className="find__body">
        <div className="find__head">
          <h2>{p.name}</h2>
          <strong>{pick ? usd(pick.price_cents) : `${from < Math.max(...prices) ? "From " : ""}${usd(from)}`}</strong>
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
        <Button variant="yellow" size="md" disabled={!pick?.in_stock || busy} onClick={add}>
          {pick && !pick.in_stock ? "Sold out" : pick ? "Add to cart" : `Choose a ${brand.choice.toLowerCase()}`}
        </Button>
        <a className="brand-out" href={p.source_url} target="_blank" rel="noreferrer">
          See it on {brand.host.replace("www.", "")}
        </a>
      </div>
    </article>
  );
}
