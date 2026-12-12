export interface Listing {
  name: string;
  price_cents: number;
  per_lb: boolean;
}
export interface StoreTerms {
  minimum_cents: number | null;
  /** 0 is free. Null when the page doesn't say. */
  delivery_cents: number | null;
}
export interface StoreVisit extends StoreTerms {
  store_name: string;
  store_url: string;
  /** One per item asked for, in order. */
  results: { url: string; listings: Listing[] }[];
  /** A recording of the visit, when there is one. */
  replay_url: string | null;
  demo: boolean;
}
export interface StringClient {
  readonly mode: "mock" | "live";
  /** Looks items up at a real store, for delivery to a ZIP code. `watching` gets the live view link once it's open. */
  visitStore(
    i: { zip: string; searches: string[] },
    watching: (url: string) => Promise<void>,
    searching: (n: number) => Promise<void>,
  ): Promise<StoreVisit>;
}
/** The site refused, or String needs approval for it. Never retried: someone has to ask for access. */
export class SiteRefused extends Error {}

/** "$799 each" is how the page text reads: the cents are superscript. The "($13.99/LB)" beside some prices confirms it. */
const PRICE = /^\$(\d+)(\d{2}) (each|per lb)\b/;
/** Reads a Mercato search page's text. Everything above the quoted search term is menus and promotions. */
export function parseListings(text: string, search: string): Listing[] {
  const lines = text.split("\n").map((l) => l.trim());
  const start = lines.findIndex((l) => l.toLowerCase() === `"${search.toLowerCase()}"`);
  if (start < 0) return [];
  const out: Listing[] = [];
  for (let i = start + 1; i < lines.length && out.length < 12; i++) {
    const m = PRICE.exec(lines[i]!);
    if (!m) continue;
    const name = lines.slice(i + 1, i + 4).find((l) => l && !l.startsWith("$"));
    if (name) out.push({ name, price_cents: Number(m[1]) * 100 + Number(m[2]), per_lb: m[3] === "per lb" });
  }
  return out;
}
const money = (s: string | undefined) => {
  const m = /^\$(\d+)\.(\d{2})/.exec(s ?? "");
  return m ? Number(m[1]) * 100 + Number(m[2]) : null;
};
/** Reads one store's order minimum and delivery fee from the results page for a ZIP code. */
export function parseTerms(text: string, store: string): StoreTerms {
  const at = text.indexOf(store);
  const near = at < 0 ? "" : text.slice(at, at + 400);
  const delivery = /Local delivery:\s*(?:From\s*)?(FREE|\$\d+\.\d{2})/i.exec(near)?.[1];
  return {
    minimum_cents: money(/Order min:\s*(\$\d+\.\d{2})/.exec(near)?.[1]),
    delivery_cents: delivery?.toUpperCase() === "FREE" ? 0 : money(delivery),
  };
}

export class MockString implements StringClient {
  readonly mode = "mock" as const;
  async visitStore(i: { searches: string[] }): Promise<StoreVisit> {
    return {
      store_name: "Sample store",
      store_url: "https://example.com/",
      minimum_cents: 0,
      delivery_cents: 599,
      results: i.searches.map((name) => ({
        url: "https://example.com/",
        listings: [{ name, price_cents: 649, per_lb: false }],
      })),
      replay_url: null,
      demo: true,
    };
  }
}
