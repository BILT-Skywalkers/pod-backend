import { chromium } from "playwright-core";
import { z } from "zod";
import { brand, brandPage, type BrandId } from "../../../core/src/index.ts";
import { SiteRefused, type ProductPage, type StringClient } from "./index.ts";

// Only the workers import this file, so Playwright never reaches the web server's bundle.
const API = "https://browser.usestring.ai/v1";
const Session = z.object({ id: z.string(), cdpUrl: z.string(), watchUrl: z.string() });
const pages = new Map<BrandId, { at: number; urls: ProductPage[] }>();
const FRESH_MS = 6 * 60 * 60_000;

export class LiveString implements StringClient {
  readonly mode = "live" as const;
  private headers: Record<string, string>;
  constructor(apiKey?: string) {
    if (!apiKey) throw new Error("STRING_MODE=live needs STRING_API_KEY");
    this.headers = { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" };
  }
  private async call(method: string, path: string, body?: unknown) {
    const r = await fetch(API + path, {
      method,
      headers: this.headers,
      ...(body !== undefined && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!r.ok) {
      const text = (await r.text()).slice(0, 300);
      throw r.status === 403 ? new SiteRefused(text) : new Error(`String ${r.status}: ${text}`);
    }
    return r.status === 204 ? null : r.json();
  }

  async productPages(store: BrandId) {
    const known = pages.get(store);
    if (known && Date.now() - known.at < FRESH_MS) return known.urls;
    const found = new Map<string, ProductPage>();
    for (const list of brand(store).lists) {
      const r = await fetch(list.url, { signal: AbortSignal.timeout(15_000) });
      if (r.status === 401 || r.status === 403) throw new SiteRefused(`${list.url} answered ${r.status}`);
      if (!r.ok) throw new Error(`${list.url} answered ${r.status}`);
      for (const [, path] of (await r.text()).matchAll(/(\/products\/[a-z0-9-]+)["<]/g)) {
        const url = `https://${brand(store).host}${path}`;
        const name = path!.slice("/products/".length).replaceAll("-", " ");
        if (!found.has(url)) found.set(url, { url, title: list.label ? `${name} (${list.label})` : name });
      }
    }
    const urls = [...found.values()];
    if (!urls.length) throw new Error(`${store} lists no products`);
    pages.set(store, { at: Date.now(), urls });
    return urls;
  }

  async readPages(...[store, urls, watching, enough]: Parameters<StringClient["readPages"]>) {
    const s = Session.parse(
      await this.call("POST", "/sessions", {
        timeout: "2m",
        // If the site asks whether we're a person, we stop rather than have String answer for us.
        solve: "off",
      }),
    );
    try {
      await watching(s.watchUrl);
      const browser = await chromium.connectOverCDP(s.cdpUrl);
      const context = browser.contexts()[0]!;
      const page = context.pages()[0] ?? (await context.newPage());
      page.setDefaultTimeout(15_000);
      await page.setViewportSize({ width: 390, height: 640 });
      for (const url of urls) {
        const r = await page.goto(url, { waitUntil: "domcontentloaded" });
        if (r && (r.status() === 401 || r.status() === 403)) throw new SiteRefused(`${url} answered ${r.status()}`);
        // Sold-out products stay in the sitemap for a while, and redirects can lead off the product or the site.
        const landed = brandPage(page.url());
        if (!r?.ok() || landed?.store !== store) continue;
        await page
          .locator('script[type="application/ld+json"]')
          .first()
          .waitFor({ state: "attached" })
          .catch(() => {});
        await page.waitForTimeout(1_200); // lets the photos load for whoever is watching
        const read = await page.evaluate(() => ({
          structured: [...document.querySelectorAll('script[type="application/ld+json"]')].map(
            (x) => x.textContent ?? "",
          ),
          // Buck Mason labels its size buttons "Select size M" or "Size M not available".
          sizes: [...document.querySelectorAll("button[aria-label]")].flatMap((b) => {
            const m = /^(?:Select size (.+)|Size (.+) not available)$/.exec(b.getAttribute("aria-label") ?? "");
            return m ? [{ label: (m[1] ?? m[2])!, available: !!m[1] }] : [];
          }),
        }));
        if (enough({ url: landed.url, ...read })) break;
      }
      await browser.close();
    } finally {
      await this.call("DELETE", `/sessions/${s.id}`).catch((e) => console.error("session not ended", s.id, e));
    }
  }
}
