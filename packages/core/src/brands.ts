import { z } from "zod";
import { decimalToCents } from "./money.ts";
import type { CartLine } from "./types.ts";

/**
 * Brands whose product pages Pod may open. Each one's robots.txt allows product pages, and its terms had no rule
 * against automated visits when checked on Dec 12 and 13, 2026. Don't add one without checking both.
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
  {
    id: "gymshark",
    name: "Gymshark",
    host: "www.gymshark.com",
    lists: [
      { url: "https://www.gymshark.com/collections/all-products/womens", label: "women's" },
      { url: "https://www.gymshark.com/collections/all-products/mens", label: "men's" },
      { url: "https://www.gymshark.com/collections/leggings/womens", label: "women's" },
      { url: "https://www.gymshark.com/collections/t-shirts-tops/mens", label: "men's" },
      { url: "https://www.gymshark.com/collections/accessories", label: null },
    ],
    sells: "gym and running clothes: leggings, sports bras, shorts, training tops, hoodies, gym bags and water bottles",
    category: "Fashion",
    blurb: "Leggings, tops and gym gear",
    choice: "Size",
    tries: ["Black leggings", "Men's training tee", "Gym shorts"],
  },
  {
    id: "nomad",
    name: "Nomad",
    host: "nomadgoods.com",
    // Its sitemap starts with cases for phones from years ago, so use the pages of what's on sale.
    lists: [
      { url: "https://nomadgoods.com/collections/phone-cases", label: null },
      { url: "https://nomadgoods.com/collections/power", label: null },
      { url: "https://nomadgoods.com/collections/wallets", label: null },
      { url: "https://nomadgoods.com/collections/bands", label: null },
    ],
    sells: "leather iPhone cases, USB-C chargers and cables, charging stands, Apple Watch bands and tracking cards",
    category: "Tech",
    blurb: "Phone cases, chargers and bands",
    choice: "Color",
    tries: ["iPhone 18 Pro leather case", "USB-C charger", "Apple Watch band"],
  },
] as const;
export type BrandId = (typeof BRANDS)[number]["id"];
export const BrandIdSchema = z.enum(["buck-mason", "bellroy", "gymshark", "nomad"]);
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
  title?: string;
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
  size: z.string().min(1).max(40).optional(),
});
/** Gymshark lists each size as its own product in a group, and only the part number tells the sizes apart. */
const Group = z.object({
  "@type": z.literal("ProductGroup"),
  hasVariant: z
    .array(z.looseObject({ mpn: z.string().min(1), size: z.string(), image: Image, offers: z.looseObject({}) }))
    .min(1),
});
const ungroup = (json: unknown) => {
  const g = Group.safeParse(json);
  if (!g.success) return json;
  return {
    ...(json as object),
    "@type": "Product",
    offers: g.data.hasVariant.map((v) => ({ ...v.offers, sku: v.mpn, size: v.size, image: v.image })),
  };
};
const Structured = z.object({
  "@type": z.string().regex(/^product$/i),
  name: z.string().min(1).max(160),
  image: Image,
  color: z.string().min(1).max(40).optional(),
  offers: z.union([z.array(Offer).min(1).max(120), Offer.transform((o) => [o])]),
});
/** Some pages write names in HTML, as in 4&quot; shorts. */
const ENTITIES: Record<string, string> = { quot: '"', "#34": '"', apos: "'", "#39": "'", amp: "&" };
const plain = (s: string) => s.replace(/&(quot|#34|apos|#39|amp);/g, (_, e: string) => ENTITIES[e]!);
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
    const r = Structured.safeParse(ungroup(json));
    if (!r.success || !https(r.data.image)) continue;
    const { image, offers, color } = r.data;
    let name = plain(r.data.name);
    // Nomad's data calls every phone's case the same thing. Only the page title says which phone it fits.
    if (store === "nomad") name = (page.title ?? "").replace(/\s*\|\s*NOMAD\s*$/i, "").replaceAll(" - ", ", ");
    // Gymshark gives each color its own page, and leaves the color out of the name.
    if (store === "gymshark" && color) name += `, ${color[0]!.toUpperCase()}${color.slice(1)}`;
    if (!name || new Set(offers.map((o) => o.sku)).size !== offers.length) continue;
    // Buck Mason's offers don't name their size, but its size buttons are in the same order.
    const sized = page.sizes.length === offers.length;
    const names = offers.every((o) => o.name) ? optionNames(offers.map((o) => o.name!)) : null;
    const options = offers.map((o, n): BrandOption | null => {
      if (!/^\d{1,5}(\.\d{1,2})?$/.test(String(o.price))) return null;
      const price_cents = decimalToCents(String(o.price));
      if (!price_cents) return null;
      const size = sized ? page.sizes[n]! : null;
      const label =
        size?.label ??
        o.size?.toUpperCase() ??
        (offers.length > 1 ? names?.[n] : store === "nomad" && color ? color : "One size");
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
