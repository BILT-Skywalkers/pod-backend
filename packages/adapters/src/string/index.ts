import { BRANDS, brand, type BrandId, type PageData } from "../../../core/src/index.ts";

export interface ProductPage {
  url: string;
  title: string;
}
export interface StringClient {
  readonly mode: "mock" | "live";
  /** The product pages a brand lists publicly, with what their addresses say they are. */
  productPages(store: BrandId): Promise<ProductPage[]>;
  /**
   * Opens pages one after another in a real browser and reads them until `enough` says stop. Never clicks, signs in or
   * buys. `watching` gets the live view link once the browser is open.
   */
  readPages(
    store: BrandId,
    urls: string[],
    watching: (url: string) => Promise<void>,
    enough: (page: PageData) => boolean,
  ): Promise<void>;
}
/** The site refused, or String needs approval for it. Never retried: someone has to ask for access. */
export class SiteRefused extends Error {}

/** Made-up pages shaped like the real ones. */
export class MockString implements StringClient {
  readonly mode = "mock" as const;
  async productPages(store: BrandId) {
    const slugs = {
      "buck-mason": ["white-slub-tee", "black-slub-tee", "indigo-slim-jeans", "navy-wool-sweater"],
      bellroy: ["slim-sleeve-wallet", "laptop-sleeve", "everyday-sling"],
    };
    return slugs[store].map((s) => ({
      url: `https://${brand(store).host}/products/${s}`,
      title: s.replaceAll("-", " "),
    }));
  }
  async readPages(...[store, urls, , enough]: Parameters<StringClient["readPages"]>) {
    for (const url of urls) {
      const name = url.split("/").pop()!.replaceAll("-", " ");
      const labels = store === BRANDS[0].id ? ["S", "M", "L"] : ["Black", "Navy"];
      const page: PageData = {
        url,
        structured: [
          JSON.stringify({
            "@type": "Product",
            name: `Sample ${name}`,
            image: `https://${brand(store).host}/sample.jpg`,
            offers: labels.map((l, n) => ({
              sku: `SAMPLE-${n}`,
              name: `Sample ${name} - ${l}`,
              price: "48.00",
              priceCurrency: "USD",
              availability: n === 2 ? "OutOfStock" : "InStock",
            })),
          }),
        ],
        sizes: [],
      };
      if (enough(page)) return;
    }
  }
}
