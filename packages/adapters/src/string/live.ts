import { chromium } from "playwright-core";
import { z } from "zod";
import { SiteRefused, parseListings, parseTerms, type StoreVisit, type StringClient } from "./index.ts";

// Only the scrape worker imports this file, so Playwright never reaches the web server's bundle.
const API = "https://browser.usestring.ai/v1";
const SITE = "https://www.mercato.com";
const STORE = { name: "East Village Farm & Grocery", path: "/shop/east-village-farm-grocery" };
const Session = z.object({ id: z.string(), cdpUrl: z.string(), watchUrl: z.string() });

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

  /** Walks the store the way a shopper would: ZIP code first, then one search at a time. Never adds to a cart. */
  async visitStore(...[i, watching, searching]: Parameters<StringClient["visitStore"]>): Promise<StoreVisit> {
    const s = Session.parse(
      await this.call("POST", "/sessions", {
        timeout: "3m",
        record: true,
        // If the store asks whether we're a person, we stop rather than have String answer for us.
        solve: "off",
      }),
    );
    let visit: StoreVisit;
    try {
      await watching(s.watchUrl);
      const browser = await chromium.connectOverCDP(s.cdpUrl);
      const context = browser.contexts()[0]!;
      const page = context.pages()[0] ?? (await context.newPage());
      page.setDefaultTimeout(20_000);
      const open = async (url: string) => {
        const r = await page.goto(url, { waitUntil: "domcontentloaded" });
        if (r && (r.status() === 401 || r.status() === 403)) throw new SiteRefused(`${url} answered ${r.status()}`);
      };
      const text = () => page.locator("body").innerText();

      await open(SITE);
      const zip = page.locator("input[name=postalCode]:visible").first();
      // The form ignores input until its script has loaded, so try again if nothing happens.
      for (let n = 0; n < 4 && !page.url().includes("/store-results"); n++) {
        await zip.fill(i.zip).catch(() => {});
        await zip.press("Enter").catch(() => {});
        await page.waitForURL("**/store-results**", { timeout: 4_000 }).catch(() => {});
      }
      await page.getByText(STORE.name).first().waitFor();
      const terms = parseTerms(await text(), STORE.name);

      const results: StoreVisit["results"] = [];
      for (const [n, search] of i.searches.entries()) {
        await searching(n);
        const url = `${SITE}${STORE.path}?${new URLSearchParams({ keywords: search })}`;
        await open(url);
        let listings = parseListings(await text(), search);
        for (let t = 0; t < 12 && !listings.length; t++) {
          await page.waitForTimeout(700);
          listings = parseListings(await text(), search);
        }
        results.push({ url, listings });
      }
      visit = {
        store_name: STORE.name,
        store_url: SITE + STORE.path,
        ...terms,
        results,
        replay_url: null,
        demo: false,
      };
      await browser.close();
    } finally {
      await this.call("DELETE", `/sessions/${s.id}`).catch((e) => console.error("session not ended", s.id, e));
    }
    const link = await this.call("POST", `/sessions/${s.id}/links`, { type: "replay" }).catch(() => null);
    return { ...visit, replay_url: z.object({ url: z.string() }).safeParse(link).data?.url ?? null };
  }
}
