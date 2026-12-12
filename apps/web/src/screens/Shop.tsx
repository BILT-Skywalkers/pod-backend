import { useEffect, useState } from "react";
import { api, type Cart, type Home, type Product } from "../api.ts";
import { PromptBar } from "../prompt.tsx";
import { Art, Icon, Loading, Logo, Notice, ProductTile, go, usd, useApi } from "../ui.tsx";

export function Shop() {
  const { data: home, setData, error, load } = useApi<Home>("/home", 15_000);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [results, setResults] = useState<Product[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const searching = q.trim() !== "" || category !== null;

  useEffect(() => {
    if (!searching) return setResults(null);
    let current = true;
    const t = setTimeout(() => {
      api<{ products: Product[] }>(`/search?q=${encodeURIComponent(q)}${category ? `&category=${category}` : ""}`).then(
        (r) => {
          if (current) {
            setResults(r.products);
            setProblem(null);
          }
        },
        (e: Error) => {
          if (current) setProblem(e.message);
        },
      );
    }, 150);
    return () => {
      current = false;
      clearTimeout(t);
    };
  }, [q, category, searching]);

  if (!home) return <Loading error={error} retry={load} />;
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
  const tile = (p: Product) => (
    <ProductTile key={p.product_id} p={p} qty={home.cart.qty[p.product_id] ?? 0} onAdd={() => void add(p)} />
  );

  return (
    <div className="space-y-5 px-5 pt-5 pb-40">
      <header className="flex items-center gap-3">
        <Logo className="h-9" />
        <div>
          <p className="text-xs text-neutral-500">Deliver to</p>
          <h1 className="text-sm font-semibold">
            {home.building}, {home.unit}
          </h1>
        </div>
      </header>
      <label className="flex items-center gap-3 rounded-xl bg-mist px-4 focus-within:outline-2 focus-within:outline-ink">
        <Icon name="search" className="size-5 text-neutral-500" />
        <span className="sr-only">Search groceries</span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search groceries"
          className="h-12 w-full bg-transparent outline-none"
        />
      </label>
      <PromptBar onDone={() => void load()} />
      {problem && <Notice>{problem}</Notice>}
      {!searching && (
        <section className="grid grid-cols-[1.2fr_1fr] gap-3">
          <button onClick={() => go("/cart")} className="rounded-2xl bg-ink p-4 text-left text-white">
            <Logo className="mb-2 h-8" />
            <p className="text-sm font-semibold">
              {home.open_carts} {home.open_carts === 1 ? "cart" : "carts"} open in your building
            </p>
            <p className="mt-1 text-xs text-neutral-300">Join one at checkout</p>
          </button>
          <button onClick={() => go("/savings")} className="rounded-2xl border border-neutral-200 p-4 text-left">
            <p className="flex justify-between text-xs text-neutral-500">
              Saved in {home.saved.month}
              <Icon name="next" className="size-4" />
            </p>
            <p className="my-1 text-2xl font-bold text-leaf tabular-nums">{usd(home.saved.cents)}</p>
            <p className="text-xs text-neutral-500">{home.saved.carts} shared carts</p>
          </button>
        </section>
      )}
      <nav aria-label="Categories" className="-mx-5 flex gap-4 overflow-x-auto px-5 pb-1">
        {home.categories.map((c) => (
          <button
            key={c.slug}
            aria-pressed={category === c.slug}
            onClick={() => setCategory(category === c.slug ? null : c.slug)}
            className="w-17 shrink-0 text-center text-xs font-medium"
          >
            <Art
              icon={c.slug}
              category={c.slug}
              className={`mb-1.5 aspect-square w-full ${category === c.slug ? "outline-2 outline-ink" : ""}`}
            />
            {c.label}
          </button>
        ))}
      </nav>
      {searching ? (
        <section aria-live="polite">
          {results?.length === 0 ? (
            <p className="py-8 text-center text-neutral-500">Nothing matches. Try a simpler word.</p>
          ) : (
            <div className="grid grid-cols-3 gap-x-3 gap-y-5">{results?.map(tile)}</div>
          )}
        </section>
      ) : (
        <section>
          <h2 className="mb-3 text-lg font-bold">Buy it again</h2>
          <div className="grid grid-cols-3 gap-x-3 gap-y-5">{home.buy_again.map(tile)}</div>
        </section>
      )}
      {home.cart.count > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] mx-auto max-w-md bg-linear-to-t from-white via-white px-5 pt-4 pb-3">
          <button
            onClick={() => go("/cart")}
            className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-ink px-4 font-semibold text-white"
          >
            <span className="grid size-7 place-items-center rounded-full bg-white text-sm text-ink">
              {home.cart.count}
            </span>
            View cart<span className="ml-auto tabular-nums">{usd(home.cart.subtotal_cents)}</span>
          </button>
        </div>
      )}
    </div>
  );
}
