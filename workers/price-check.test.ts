import { beforeEach, describe, expect, it } from "vitest";
import { createService, type Service } from "../netlify/server/service.ts";
import { SiteRefused, parseListings, parseTerms } from "../packages/adapters/src/string/index.ts";
import { createAdapters, loadConfig, type Adapters } from "../packages/adapters/src/index.ts";
import { DEMO_USER_ID as ME } from "../packages/core/src/index.ts";
import { runPriceCheck } from "./price-check.ts";

let a: Adapters;
let s: Service;
let last: Promise<unknown>;
beforeEach(async () => {
  a = await createAdapters(loadConfig({}));
  s = createService(a, null, undefined, (j) => void (last = runPriceCheck(a, j)));
});
const check = async () => {
  await s.checkPrice(ME);
  await last;
  return (await s.priceCheck(ME)).check!;
};
const visit = (
  results: { name: string; price_cents: number; per_lb: boolean }[][],
  delivery_cents: number | null = 0,
) => ({
  store_name: "Corner",
  store_url: "https://example.com/s",
  minimum_cents: 0,
  delivery_cents,
  results: results.map((listings) => ({ url: "https://example.com/q", listings })),
  replay_url: null,
  demo: false,
});

describe("reading the store's pages", () => {
  it("reads prices only below the search term", () => {
    const page =
      'Poland Spring\n$449 each\nPromoted thing\nSort by\n"oat milk"\nAdd to cart\nLike\n\n$799 each\nOatly Barista - 32 ounces\nAdd to cart\n$1399 each ($13.99/LB)*\nGround Beef\n$1559 per lb*\nChicken Breast\n$99 each\nGum\n$5 each\nNope';
    expect(parseListings(page, "Oat Milk")).toEqual([
      { name: "Oatly Barista - 32 ounces", price_cents: 799, per_lb: false },
      { name: "Ground Beef", price_cents: 1399, per_lb: false },
      { name: "Chicken Breast", price_cents: 1559, per_lb: true },
    ]);
    expect(parseListings(page, "eggs")).toEqual([]);
  });
  it("reads the minimum and delivery fee for the right store", () => {
    const page =
      "Dickson's\nOrder min: $20.00\nLocal delivery: From $11.49 (1.0 mi)\nCorner\n69 2nd Ave\nOrder min: $0.00\nLocal delivery: FREE! (2.7 mi)";
    expect(parseTerms(page, "Dickson's")).toEqual({ minimum_cents: 2000, delivery_cents: 1149 });
    expect(parseTerms(page, "Corner")).toEqual({ minimum_cents: 0, delivery_cents: 0 });
    expect(parseTerms(page, "Elsewhere")).toEqual({ minimum_cents: null, delivery_cents: null });
  });
});

describe("price check", () => {
  it("prices the cart, keeps the source and labels sample data", async () => {
    const c = await check();
    expect(c).toMatchObject({
      stage: "done",
      items_cents: 4 * 649,
      delivery_cents: 599,
      total_cents: 4 * 649 + 599,
      demo: true,
    });
    expect(c.source_url).toBeTruthy();
    expect(Date.parse(c.fetched_at!)).toBeGreaterThan(0);
    expect(c).not.toHaveProperty("zip");
    expect(c).not.toHaveProperty("user_id");
    expect((await s.cart(ME)).count).toBe(4);
  });
  it("gives no total when something is missing, only sold by the pound, or the fee is unknown", async () => {
    const all = a.llm.choose;
    a.llm.choose = async (asks) => asks.map((x) => (x.options.length ? 0 : null));
    const one = (per_lb = false) => [{ name: "x", price_cents: 100, per_lb }];
    a.string.visitStore = async () => visit([one(), one(true), [], one()]);
    const c = await check();
    expect(c).toMatchObject({ items_cents: 200, total_cents: null });
    expect(c.items.map((i) => !!i.found)).toEqual([true, false, false, true]);
    a.string.visitStore = async () => visit([one(), one(), one(), one()], null);
    expect(await check()).toMatchObject({ items_cents: 400, total_cents: null });
    a.llm.choose = all;
  });
  it("says so when the store refuses, and drops the live link", async () => {
    a.string.visitStore = async (_i, watching) => {
      await watching("https://watch");
      throw new SiteRefused("destination_not_allowed");
    };
    expect(await check()).toMatchObject({
      stage: "failed",
      watch_url: null,
      note: expect.stringContaining("isn't letting us"),
    });
  });
  it("runs one at a time, hides a check for a different cart, and has a limit", async () => {
    a.string.visitStore = () => new Promise(() => {});
    const first = await s.checkPrice(ME);
    expect((await s.checkPrice(ME)).check_id).toBe(first.check_id);
    await s.setItem(ME, "bananas", 3);
    expect((await s.priceCheck(ME)).check).toBeNull();
    await expect(s.checkPrice(ME)).rejects.toMatchObject({ code: "still_checking" });
    a.string.visitStore = async () => visit([[], [], [], []]);
    const j = (await a.store.getPriceCheck(ME))!;
    await a.store.putPriceCheck({ ...j, stage: "done" });
    for (let n = 1; n < 12; n++) await check();
    await expect(s.checkPrice(ME)).rejects.toMatchObject({ code: "too_many" });
  });
});
