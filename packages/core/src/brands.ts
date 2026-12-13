import { z } from "zod";
import { decimalToCents } from "./money.ts";
import type { CartLine } from "./types.ts";

/**
 * Brands whose product pages Pod may open. Each one's robots.txt allows product pages, and its terms had no rule
 * against automated visits when checked on Dec 12, 2026. Don't add one without checking both.
 */
export const BRANDS = [
  {
    id: "buck-mason",
    name: "Buck Mason",
    host: "www.buckmason.com",
    // Its sitemap keeps sold-out products, so use the pages that list what's on sale.
    lists: [
      { url: "https://www.buckmason.com/collections/mens-all", label: "men's" },
      { url: "https://www.buckmason.com/collections/womens-all", label: "women's" },
    ],
    sells: "men's and women's clothing: tees, shirts, jeans, sweaters, sweats, jackets, belts and shoes",
    category: "Fashion",
    blurb: "Tees, denim and sweaters",
    choice: "Size",
    tries: ["White slub tee", "Dark selvedge jeans", "Wool sweater for a gift"],
  },
  {
    id: "bellroy",
    name: "Bellroy",
    host: "bellroy.com",
    lists: [{ url: "https://bellroy.com/sitemap.xml", label: null }],
    sells: "wallets, bags, backpacks, slings, travel pouches, key holders, and phone and laptop cases",
    category: "Tech",
    blurb: "Wallets, bags and tech cases",
    choice: "Color",
    tries: ["Slim leather wallet", "Laptop sleeve", "Small everyday sling"],
  },
] as const;
export type BrandId = (typeof BRANDS)[number]["id"];
export const BrandIdSchema = z.enum(["buck-mason", "bellroy"]);
export const brand = (id: BrandId) => BRANDS.find((b) => b.id === id)!;

/** Where the last first look at a brand is kept, so the next member who opens it sees items at once. */
export const shelf = (store: BrandId) => ({ user_id: "shelf", visit_id: store });

export interface BrandOption {
  id: string;
  label: string;
  price_cents: number;
  in_stock: boolean;
  image_url: string;
}
/** A product exactly as the brand's own page listed it. */
export interface BrandProduct {
  store: BrandId;
  name: string;
  image_url: string;
  options: BrandOption[];
  source_url: string;
  fetched_at: string;
}

/** The clean address of a product page at one of our brands, or null for anything else. */
export function brandPage(text: string): { store: BrandId; url: string } | null {
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`);
  } catch {
    return null;
  }
  const bare = (h: string) => h.toLowerCase().replace(/^www\./, "");
  const b = BRANDS.find((x) => bare(x.host) === bare(u.hostname));
  const path = /^\/products\/[a-z0-9][a-z0-9-]*\/?$/i.exec(u.pathname)?.[0].replace(/\/$/, "");
  // Query strings are dropped: Buck Mason's robots.txt disallows them, and the page is the same without.
  return b && path ? { store: b.id, url: `https://${b.host}${path}` } : null;
}

/** What the browser brings back from a product page: its own structured data, and the size buttons. */
export interface PageData {
  url: string;
  structured: string[];
  sizes: { label: string; available: boolean }[];
}
const Image = z.union([z.string(), z.array(z.string()).min(1)]).transform((x) => (typeof x === "string" ? x : x[0]!));
const Offer = z.object({
  price: z.union([z.string(), z.number()]),
  priceCurrency: z.literal("USD"),
  availability: z.string().default("InStock"),
  sku: z.string().min(1).max(80),
  name: z.string().optional(),
  image: Image.optional(),
});
const Structured = z.object({
  "@type": z.string().regex(/^product$/i),
  name: z.string().min(1).max(160),
  image: Image,
  offers: z.union([z.array(Offer).min(1).max(120), Offer.transform((o) => [o])]),
});
const https = (u: string) => /^https:\/\//.test(u);

/** What sets each name apart: "Slim Sleeve - Navy" beside "Slim Sleeve - Tan" reads as "Navy". */
export function optionNames(names: string[]): string[] {
  const words = names.map((n) => n.split(" "));
  let same = 0;
  // Stops a word early so that "Black" beside "Black Ash" keeps its name.
  while (words.every((w) => w.length > same + 1 && w[same] === words[0]![same])) same++;
  const dash = words[0]!.slice(0, same).lastIndexOf("-");
  if (dash >= 0) same = dash + 1;
  return words.map((w) =>
    w
      .slice(names.length > 1 ? same : 0)
      .join(" ")
      .replace(/^- /, ""),
  );
}

/** Reads a product from its page's structured data. Null when anything about the price is unclear. */
export function readProduct(store: BrandId, page: PageData, fetched_at: string): BrandProduct | null {
  for (const text of page.structured) {
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      continue;
    }
    const r = Structured.safeParse(json);
    if (!r.success || !https(r.data.image)) continue;
    const { name, image, offers } = r.data;
    // Buck Mason's offers don't name their size, but its size buttons are in the same order.
    const sized = page.sizes.length === offers.length;
    const names = offers.every((o) => o.name) ? optionNames(offers.map((o) => o.name!)) : null;
    const options = offers.map((o, n): BrandOption | null => {
      if (!/^\d{1,5}(\.\d{1,2})?$/.test(String(o.price))) return null;
      const price_cents = decimalToCents(String(o.price));
      if (!price_cents) return null;
      const size = sized ? page.sizes[n]! : null;
      const label = size?.label ?? (offers.length === 1 ? "One size" : names?.[n]);
      if (!label) return null;
      return {
        id: o.sku,
        label: label.slice(0, 60),
        price_cents,
        in_stock: /InStock$/i.test(o.availability) && (size?.available ?? true),
        image_url: o.image && https(o.image) ? o.image : image,
      };
    });
    if (options.some((o) => !o)) continue;
    return {
      store,
      name,
      image_url: image,
      options: options as BrandOption[],
      source_url: page.url,
      fetched_at,
    };
  }
  return null;
}

/** The option the member's words point to, or the only one there is. Never a guess: null means ask. */
export function pickOption(p: BrandProduct, said: string | null): BrandOption | null {
  const stocked = p.options.filter((o) => o.in_stock);
  if (p.options.length === 1) return stocked[0] ?? null;
  const want = said?.trim().toLowerCase();
  return (want && stocked.find((o) => o.label.toLowerCase() === want)) || null;
}

/** A cart line for a brand product, at the price its page showed. With no option chosen yet, the price is the lowest. */
export function brandLine(
  p: BrandProduct,
  option: BrandOption | null,
  how: Pick<CartLine, "state" | "added_by" | "added_at">,
): CartLine {
  const stocked = p.options.filter((o) => o.in_stock);
  const from = Math.min(...(stocked.length ? stocked : p.options).map((o) => o.price_cents));
  const slug = p.source_url.split("/").pop()!;
  return {
    product_id: `${p.store}~${slug}${option ? `~${option.id}` : ""}`.slice(0, 200),
    qty: 1,
    unit_price_cents: option?.price_cents ?? from,
    ...how,
    brand: {
      store: p.store,
      name: p.name,
      option,
      options: p.options,
      image_url: option?.image_url ?? p.image_url,
      source_url: p.source_url,
      fetched_at: p.fetched_at,
    },
  };
}
