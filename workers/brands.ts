import { SiteRefused, type Adapters } from "../packages/adapters/src/index.ts";
import {
  brand,
  formatUsd,
  readProduct,
  shelf,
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

const SHELF_SIZE = 6;

/** Opens the pages that best fit the request and reads what the brand itself lists. Adds nothing to a cart. */
export async function findAtBrand(
  a: Adapters,
  ask: { store: BrandId; query: string | null; url: string | null; want: number },
  on: { opening?: () => Promise<void>; found?: (products: BrandProduct[]) => void } = {},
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
  await on.opening?.();
  const found: BrandProduct[] = [];
  const raw: unknown[] = [];
  await a.string.readPages(ask.store, urls, (page) => {
    const p = readProduct(ask.store, page, new Date().toISOString());
    raw.push(page);
    // A link they pasted is shown even when it's sold out; a suggestion never is.
    if (p && (ask.url || p.options.some((o) => o.in_stock)) && !found.some((f) => f.name === p.name)) {
      found.push(p);
      on.found?.([...found]);
    }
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
  // One save at a time, so the last one written is always the newest.
  let saving: Promise<unknown> = Promise.resolve();
  const save = (change: Partial<BrandVisit>) => {
    const copy = { ...Object.assign(job, change) };
    return (saving = saving.then(() => a.store.putVisit(copy)));
  };
  const { name, tries } = brand(job.store);
  const browsing = !job.query && !job.url;
  const query = browsing
    ? `A first look at the store: a mix of different kinds of item, such as ${tries.join(", ")}`
    : job.query;
  try {
    await save({ stage: "choosing", demo: a.string.mode === "mock" });
    const products = await findAtBrand(
      a,
      { store: job.store, query, url: job.url, want: job.url ? 1 : browsing ? SHELF_SIZE : 3 },
      {
        opening: async () => void (await save({ stage: "reading" })),
        // A failed save here is caught below, when the next one waits for it.
        found: (products) => void save({ products }).catch(() => {}),
      },
    );
    await save({
      stage: "done",
      products,
      note: products.length
        ? null
        : job.url
          ? "We couldn't read a product on that page."
          : `We didn't find that at ${name}. Try describing it another way.`,
    });
    if (browsing && products.length) await a.store.putVisit({ ...job, ...shelf(job.store) });
  } catch (e) {
    saving = Promise.resolve();
    console.error(e instanceof SiteRefused ? "site refused, needs approval" : "brand visit failed", job.visit_id, e);
    await save({
      // What was already read is still worth showing.
      stage: job.products.length ? "done" : "failed",
      note: job.products.length
        ? null
        : e instanceof SiteRefused
          ? `${name} isn't letting us look right now.`
          : "That didn't work. Try again in a minute.",
    });
  }
  return job;
}
