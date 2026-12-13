import { SiteRefused, type Adapters } from "../packages/adapters/src/index.ts";
import {
  brand,
  formatUsd,
  readProduct,
  type BrandId,
  type BrandProduct,
  type BrandVisit,
} from "../packages/core/src/index.ts";

export const summary = (p: BrandProduct) => {
  const open = p.options.filter((o) => o.in_stock);
  const from = Math.min(...open.map((o) => o.price_cents));
  // Names can leave out what the thing is: Bellroy's "Slim Sleeve" lives at /products/slim-sleeve-wallet.
  const page = new URL(p.source_url).pathname.split("/").at(-1)!.replaceAll("-", " ");
  return `${p.name} (${page}), ${formatUsd(from)}, ${open.map((o) => o.label).join("/")}`;
};

/** Opens the pages that best fit the request and reads what the brand itself lists. Adds nothing to a cart. */
export async function findAtBrand(
  a: Adapters,
  ask: { store: BrandId; query: string | null; url: string | null; want: number },
  on: { watching: (url: string) => Promise<void>; opening?: (count: number) => Promise<void> },
): Promise<BrandProduct[]> {
  let urls = ask.url ? [ask.url] : [];
  if (ask.query && !ask.url) {
    const all = await a.string.productPages(ask.store);
    urls = (
      await a.llm.shortlist(
        ask.query,
        all.map((p) => p.title),
        ask.want + 3,
      )
    ).map((i) => all[i]!.url);
  }
  if (!urls.length) return [];
  await on.opening?.(Math.min(urls.length, ask.want));
  const found: BrandProduct[] = [];
  const raw: unknown[] = [];
  await a.string.readPages(ask.store, urls, on.watching, (page) => {
    const p = readProduct(ask.store, page, new Date().toISOString());
    raw.push(page);
    // A link they pasted is shown even when it's sold out; a suggestion never is.
    if (p && (ask.url || p.options.some((o) => o.in_stock))) found.push(p);
    return found.length >= ask.want;
  });
  await a.files
    .putJson(`pages/${ask.store}/${crypto.randomUUID()}.json`, { fetched_at: new Date().toISOString(), pages: raw })
    .catch((e) => console.error("page copy not saved", e));
  return found;
}

/** Orders what was found by how well it fits, now that prices and stock are known. */
export async function bestFirst(a: Adapters, query: string, products: BrandProduct[]) {
  if (products.length < 2) return products;
  const order = await a.llm.shortlist(query, products.map(summary), products.length);
  return order.map((i) => products[i]!);
}

export async function runBrandVisit(a: Adapters, job: BrandVisit): Promise<BrandVisit> {
  const save = async (change: Partial<BrandVisit>) => void (await a.store.putVisit(Object.assign(job, change)));
  const name = brand(job.store).name;
  try {
    await save({ stage: "choosing" });
    const products = await findAtBrand(
      a,
      { store: job.store, query: job.query, url: job.url, want: job.url ? 1 : 3 },
      { watching: (watch_url) => save({ stage: "reading", watch_url }) },
    );
    await save({
      stage: "done",
      watch_url: null,
      products,
      demo: a.string.mode === "mock",
      note: products.length
        ? null
        : job.url
          ? "We couldn't read a product on that page."
          : `We didn't find that at ${name}. Try describing it another way.`,
    });
  } catch (e) {
    console.error(e instanceof SiteRefused ? "site refused, needs approval" : "brand visit failed", job.visit_id, e);
    await save({
      stage: "failed",
      watch_url: null,
      note:
        e instanceof SiteRefused
          ? `${name} isn't letting us look right now.`
          : "That didn't work. Try again in a minute.",
    });
  }
  return job;
}
