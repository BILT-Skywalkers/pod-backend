/* 7 Shop a brand: Pod opens the brand's own pages in a live browser, and what it finds can go in your cart */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ChevronRight, Close, Lock } from "../components/Icon.tsx";
import { LiveView } from "../components/LiveView.tsx";
import { PodLogoOnDark } from "../components/PodLogo.tsx";
import { Loading, Notice } from "../components/Status.tsx";
import { Button, ButtonLink, Chip, Screen, TopBar } from "../components/ui.tsx";
import { api, type Brand as BrandInfo, type Cart, type Visit } from "../lib/api.ts";
import { usd } from "../lib/format.ts";
import { useApi } from "../lib/useApi.ts";

type Product = Visit["products"][number];
const isLink = (t: string) => /^\s*(https?:\/\/|www\.)|\.com\//i.test(t);
/** Shopify serves originals at full size unless asked. */
const photo = (url: string) =>
  url.includes("cdn.shopify.com") ? `${url}${url.includes("?") ? "&" : "?"}width=700` : url;

export function Brand() {
  const { id } = useParams();
  const { data, error, load } = useApi<{ brands: BrandInfo[] }>("/brands");
  const [text, setText] = useState("");
  const [visit, setVisit] = useState<Visit | null>(null);
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const brand = data?.brands.find((b) => b.id === id);

  const go = (ask: string) => {
    if (!ask.trim() || opening) return;
    setProblem(null);
    setOpening(true);
    api<Visit>("/brands/visits", "POST", isLink(ask) ? { url: ask.trim() } : { store: id, query: ask.trim() })
      .then(setVisit, (e: Error) => setProblem(e.message))
      .finally(() => setOpening(false));
  };
  if (!brand)
    return (
      <Screen label="Brand" className="scr--pad">
        <TopBar back="/brands" backLabel="Back to brands" title="Brands" />
        {data ? <Notice>We don't have that brand yet.</Notice> : <Loading error={error} retry={load} />}
      </Screen>
    );
  if (visit) {
    const from = data!.brands.find((b) => b.id === visit.store) ?? brand;
    return <Layer brand={from} first={visit} onClose={() => setVisit(null)} />;
  }
  const site = brand.host.replace("www.", "");
  return (
    <Screen label={brand.name} className="scr--pad">
      <TopBar back="/brands" backLabel="Back to brands" title={brand.name} />
      <p className="brand-lead">
        Say what you're after, or paste a product link. Pod opens {site} and finds it while you watch.
      </p>
      <form
        className="prompt__form brand-ask"
        onSubmit={(e) => {
          e.preventDefault();
          go(text);
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          aria-label={`What do you want from ${brand.name}?`}
          placeholder={`Try: ${brand.tries[0]!.toLowerCase()}`}
        />
        <button type="submit" aria-label="Find it" disabled={!text.trim() || opening}>
          <ChevronRight size={18} color="#111111" />
        </button>
      </form>
      <div className="times" style={{ borderBottom: 0 }}>
        {brand.tries.map((t) => (
          <Chip key={t} active={false} onClick={() => go(t)}>
            {t}
          </Chip>
        ))}
      </div>
      {opening && (
        <p className="sub" role="status">
          Opening a browser…
        </p>
      )}
      {problem && <Notice>{problem}</Notice>}
      <a className="brand-out" href={`https://${brand.host}`} target="_blank" rel="noreferrer">
        Or browse {site} yourself
      </a>
    </Screen>
  );
}

const STEP = (v: Visit, name: string) =>
  v.stage === "queued"
    ? "Opening a browser…"
    : v.stage === "choosing"
      ? `Choosing which ${name} pages to open…`
      : "Reading prices and stock from the page…";

function Layer({ brand, first, onClose }: { brand: BrandInfo; first: Visit; onClose: () => void }) {
  const [v, setV] = useState(first);
  const [added, setAdded] = useState<{ name: string; cart: Cart } | null>(null);
  const over = v.stage === "done" || v.stage === "failed";
  useEffect(() => {
    if (over) return;
    const t = setInterval(() => void api<Visit>(`/brands/visits/${first.visit_id}`).then(setV, () => {}), 700);
    return () => clearInterval(t);
  }, [first.visit_id, over]);

  return (
    <div className="screen">
      <main className="scr layer" aria-label={`${brand.name}, live`}>
        <div className="browser-chrome">
          <button type="button" aria-label={`Back to ${brand.name}`} className="icon-btn" onClick={onClose}>
            <Close />
          </button>
          <div className="browser-chrome__title">
            <span className="browser-chrome__name">{brand.name}</span>
            <span className="browser-chrome__url">
              <Lock />
              {brand.host.replace("www.", "")}
            </span>
          </div>
          <span className="icon-btn" />
        </div>
        {!over ? (
          v.watch_url ? (
            <LiveView url={v.watch_url} name={brand.name} />
          ) : (
            <div className="live-view live-view--wait" />
          )
        ) : (
          <div className="finds">
            {v.note && <Notice>{v.note}</Notice>}
            {v.demo && v.products.length > 0 && <p className="sub">Sample products, not from the real site.</p>}
            {v.products.map((p) => (
              <Find
                key={p.source_url}
                p={p}
                brand={brand}
                visit={v.visit_id}
                onAdded={(cart) => setAdded({ name: p.name, cart })}
              />
            ))}
            <Button variant="outline" onClick={onClose}>
              Look for something else
            </Button>
          </div>
        )}
      </main>
      {(!over || added) && (
        <div className="pod-banner on-dark" role="status">
          <div className="pod-banner__row">
            <PodLogoOnDark width={30} height={32} />
            <div style={{ flex: 1 }}>
              <div className="pod-banner__title">
                {added ? `Added ${added.name}` : `Live from ${brand.host.replace("www.", "")}`}
              </div>
              <div className="pod-banner__sub">
                {added ? `${added.cart.count} items in your cart` : STEP(v, brand.name)}
              </div>
            </div>
          </div>
          {added && (
            <ButtonLink to="/cart" variant="yellow" size="md" style={{ marginTop: 12 }}>
              View cart, {usd(added.cart.alone.subtotal_cents + added.cart.brands_cents)}
            </ButtonLink>
          )}
        </div>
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

/** Brands we can open live, for the Brands tab. */
export function LiveBrands({ brands }: { brands: BrandInfo[] }) {
  return (
    <div className="live-brands">
      {brands.map((b) => (
        <Link key={b.id} to={`/brands/${b.id}`} className="card live-brand">
          <span className="live-brand__name">{b.name}</span>
          <span className="sub">{b.blurb}</span>
          <ChevronRight />
        </Link>
      ))}
    </div>
  );
}
