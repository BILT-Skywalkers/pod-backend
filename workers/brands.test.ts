import { beforeEach, describe, expect, it } from "vitest";
import { createService, type Service } from "../netlify/server/service.ts";
import { SiteRefused, createAdapters, loadConfig, type Adapters } from "../packages/adapters/src/index.ts";
import {
  DEMO_BUILDING,
  DEMO_USER_ID as ME,
  applyRate,
  brandPage,
  optionNames,
  readProduct,
} from "../packages/core/src/index.ts";
import { runBrandVisit } from "./brands.ts";
import { runLifecycle } from "./lifecycle.ts";

let a: Adapters;
let s: Service;
let last: Promise<unknown>;
beforeEach(async () => {
  a = await createAdapters(loadConfig({}));
  s = createService(a, null, undefined, (j) => void (last = runBrandVisit(a, j)));
});
const look = async (ask: Parameters<Service["visitBrand"]>[1]) => {
  const { visit_id } = await s.visitBrand(ME, ask);
  await last;
  return s.brandVisit(ME, visit_id);
};

describe("which pages Pod will open", () => {
  it("takes product pages at our brands and nothing else", () => {
    expect(brandPage("buckmason.com/products/white-tee?variant=1#x")).toEqual({
      store: "buck-mason",
      url: "https://www.buckmason.com/products/white-tee",
    });
    for (const bad of [
      "https://www.buckmason.com/cart",
      "https://www.buckmason.com/products/../cart",
      "https://bellroy.com/products/category/wallets",
      "https://buckmason.com.evil.test/products/x",
      "https://evil.test/products/x",
      "http://169.254.169.254/products/x",
      "javascript:alert(1)",
      "",
    ])
      expect(brandPage(bad), bad).toBeNull();
  });
});

describe("reading a product page", () => {
  const offer = (sku: string, price: unknown, more = {}) => ({ sku, price, priceCurrency: "USD", ...more });
  const page = (offers: unknown, sizes: { label: string; available: boolean }[] = []) => ({
    url: "https://www.buckmason.com/products/tee",
    structured: [
      "not json",
      JSON.stringify({ "@type": "Product", name: "Tee", image: ["https://x.test/a.jpg"], offers }),
    ],
    sizes,
  });
  const read = (p: ReturnType<typeof page>) => readProduct("buck-mason", p, "2026-12-12T00:00:00Z");
  it("uses the size buttons for names and stock, and whole cents for prices", () => {
    const p = read(
      page(
        [offer("a", "48"), offer("b", 48.5, { availability: "https://schema.org/OutOfStock" })],
        [
          { label: "S", available: true },
          { label: "M", available: true },
        ],
      ),
    )!;
    expect(p.options).toMatchObject([
      { label: "S", price_cents: 4800, in_stock: true },
      { label: "M", price_cents: 4850, in_stock: false },
    ]);
  });
  it("names options by what sets them apart", () => {
    expect(optionNames(["Slim Sleeve - Black", "Slim Sleeve - Black Ash"])).toEqual(["Black", "Black Ash"]);
    expect(optionNames(['Sleeve 14" - Navy', 'Sleeve 16" - Navy'])).toEqual(['14" - Navy', '16" - Navy']);
  });
  it("reads nothing when the price, currency or options are unclear", () => {
    expect(read(page([offer("a", "from 48")]))).toBeNull();
    expect(read(page([offer("a", "48", { priceCurrency: "EUR" })]))).toBeNull();
    expect(read(page([offer("a", "48"), offer("b", "48")]))).toBeNull(); // two sizes, no way to tell which is which
  });
});

describe("shopping a brand", () => {
  it("adds what the page showed to the brand's own bag, without touching the grocery order", async () => {
    const before = await s.cart(ME);
    const v = await look({ store: "buck-mason", query: "white slub tee" });
    expect(v).toMatchObject({ stage: "done", demo: true });
    expect(v).not.toHaveProperty("user_id");
    const p = v.products[0]!;
    const c = await s.addFromBrand(ME, v.visit_id, p.source_url, p.options[0]!.id);
    expect(c).toMatchObject({ count: before.count, brands_cents: 4800, alone: before.alone });
    expect((await s.home(ME)).cart.subtotal_cents).toBe(before.alone.subtotal_cents);

    // The hold is for groceries only, and the brand item is still there afterwards.
    const order = await s.makeWhole(ME, "pod_42");
    expect(order.share).toMatchObject({ pay_cents: 2446, subtotal_cents: 2246 });
    expect(order.share.lines).toHaveLength(4);
    expect(await s.cart(ME)).toMatchObject({ count: 0, lines: [], brands_cents: 4800 });
    await expect(s.matches(ME)).rejects.toMatchObject({ code: "empty_cart" });
  });
  it("buys a brand's bag in Pod, on its own, and leaves the groceries alone", async () => {
    const v = await look({ store: "buck-mason", query: "white slub tee" });
    await s.addFromBrand(ME, v.visit_id, v.products[0]!.source_url, "SAMPLE-0");
    const groceries = (await s.cart(ME)).lines;
    const [bag] = (await s.cart(ME)).bags;
    expect(bag).toMatchObject({ store: "buck-mason", total_cents: 4800, tax_cents: 0, ready: true }); // a $48 tee
    await expect(s.checkoutAlone(ME, {}, "bellroy")).rejects.toMatchObject({ code: "empty_cart" });
    const o = await s.checkoutAlone(ME, {}, "buck-mason");
    expect(o).toMatchObject({
      brand: { name: "Buck Mason" },
      share: { state: "HELD", pay_cents: 4800, fee_cents: 0 },
      pod: { label: "Buck Mason order" },
    });
    expect(await s.cart(ME)).toMatchObject({ lines: groceries, brand_lines: [], bags: [] });
    await runLifecycle(a, { building_hash: DEMO_BUILDING.hash, pod_id: o.pod.pod_id, force: true }, async () => {});
    expect(await s.order(ME, o.pod.pod_id)).toMatchObject({
      pod: { status: "CONFIRMED" },
      share: { state: "CHARGED" },
    });
  });
  it("empties only that brand's bag after the Bilt balance preview", async () => {
    const v = await look({ store: "buck-mason", query: "white slub tee" });
    await s.addFromBrand(ME, v.visit_id, v.products[0]!.source_url, "SAMPLE-0");
    const groceries = (await s.cart(ME)).lines;
    let id = "";
    a.biltPay.openPreview = async (x) => {
      id = x.pod_id;
      expect(x.lines).toHaveLength(1);
      return { payment_id: "bilt_s1", url: "https://staging.biltrewards.com/checkout/s1" };
    };
    a.biltPay.getStatus = async () => "paid";
    await s.openBalance(ME, 4800, "buck-mason");
    expect(await s.finishBalance(ME, id)).toMatchObject({ paid: true, amount_cents: 4800 });
    expect(await s.cart(ME)).toMatchObject({ lines: groceries, brand_lines: [] });
  });
  it("refunds a brand order that fails, and puts the items back in the bag", async () => {
    const v = await look({ url: "bellroy.com/products/slim-sleeve-wallet" });
    const p = v.products[0]!;
    await s.addFromBrand(ME, v.visit_id, p.source_url, p.options[0]!.id);
    const before = await s.cart(ME);
    const [bag] = before.bags;
    expect(bag!.tax_cents).toBe(applyRate(bag!.subtotal_cents, 8875)); // wallets are taxed
    const o = await s.checkoutAlone(ME, {}, "bellroy");
    const id = { building_hash: DEMO_BUILDING.hash, pod_id: o.pod.pod_id, force: true };
    await runLifecycle(a, { ...id, drill: "order_fails" }, async () => {});
    expect((await s.order(ME, o.pod.pod_id)).share).toMatchObject({
      state: "REFUNDED",
      refunded_cents: bag!.total_cents,
    });
    expect((await s.cart(ME)).brand_lines).toEqual(before.brand_lines);
  });
  it("reads Gymshark's sizes, and tells Nomad's phone cases apart", () => {
    const image = "https://cdn.example.com/a.jpg";
    const offer = { "@type": "Offer", priceCurrency: "USD", price: 70, availability: "https://schema.org/InStock" };
    const size = (x: string) => ({ "@type": "Product", sku: "B7", mpn: `B7-${x}`, size: x, image, offers: offer });
    const group = {
      "@type": "ProductGroup",
      name: "Apex 4&quot; Leggings",
      color: "teal",
      image: [image],
      hasVariant: [size("xs"), size("s")],
    };
    const gym = readProduct(
      "gymshark",
      { url: "https://www.gymshark.com/products/x", structured: [JSON.stringify(group)], sizes: [] },
      "now",
    );
    expect(gym!.name).toBe('Apex 4" Leggings, Teal');
    expect(gym!.options).toMatchObject([
      { id: "B7-xs", label: "XS", price_cents: 7000, in_stock: true },
      { id: "B7-s", label: "S" },
    ]);
    const phone = {
      "@type": "Product",
      name: "Leather Case",
      color: "Black",
      image,
      offers: [{ ...offer, sku: "N1" }],
    };
    const page = { url: "https://nomadgoods.com/products/x", structured: [JSON.stringify(phone)], sizes: [] };
    const title = "Leather Case - iPhone 18 Pro - Black | NOMAD";
    expect(readProduct("nomad", { ...page, title }, "now")).toMatchObject({
      name: "Leather Case, iPhone 18 Pro, Black",
      options: [{ label: "Black" }],
    });
    expect(readProduct("nomad", page, "now")).toBeNull(); // never sold without saying which phone it fits
  });
  it("won't add something sold out, made up, or found by someone else", async () => {
    const v = await look({ store: "buck-mason", query: "white slub tee" });
    const url = v.products[0]!.source_url;
    await expect(s.addFromBrand(ME, v.visit_id, url, "SAMPLE-2")).rejects.toMatchObject({ code: "sold_out" });
    await expect(s.addFromBrand(ME, v.visit_id, "https://x.test/", "SAMPLE-0")).rejects.toMatchObject({ status: 404 });
    await expect(s.brandVisit("demo-n1", v.visit_id)).rejects.toMatchObject({ status: 404 });
    await expect(s.addFromBrand("demo-n1", v.visit_id, url, "SAMPLE-0")).rejects.toMatchObject({ status: 404 });
  });
  it("opens a pasted link, and refuses other sites", async () => {
    expect((await look({ url: "bellroy.com/products/slim-sleeve-wallet" })).products).toHaveLength(1);
    await expect(s.visitBrand(ME, { url: "https://evil.test/products/x" })).rejects.toMatchObject({ code: "bad_link" });
  });
  it("says so when a visit died instead of waiting forever", async () => {
    const v = await look({ store: "bellroy", query: "wallet" });
    const old = new Date(Date.now() - 4 * 60_000).toISOString();
    await a.store.putVisit({ ...(await a.store.getVisit(ME, v.visit_id))!, stage: "reading", started_at: old });
    expect(await s.brandVisit(ME, v.visit_id)).toMatchObject({ stage: "failed" });
  });
  it("shows a first look right away, then shares it with the next member for a while", async () => {
    let opened = 0;
    const read = a.string.readPages.bind(a.string);
    a.string.readPages = (...x) => (opened++, read(...x));
    const v = await look({ store: "buck-mason" });
    expect(v).toMatchObject({ stage: "done", query: null });
    expect(v.products.length).toBeGreaterThan(2);
    const next = await s.visitBrand("demo-n1", { store: "buck-mason" });
    expect(next).toMatchObject({ stage: "done", products: v.products });
    expect(next.visit_id).not.toBe(v.visit_id);
    expect(opened).toBe(1);
    const p = next.products[0]!;
    expect((await s.addFromBrand("demo-n1", next.visit_id, p.source_url, p.options[0]!.id)).brands_cents).toBe(4800);
    const old = (await a.store.getVisit("shelf", "buck-mason"))!;
    await a.store.putVisit({ ...old, started_at: new Date(Date.now() - 7 * 60 * 60_000).toISOString() });
    await look({ store: "buck-mason" });
    expect(opened).toBe(2);
  });
  it("shows items as they're read, and keeps them if the rest fails", async () => {
    const read = a.string.readPages.bind(a.string);
    const seen: number[] = [];
    const put = a.store.putVisit.bind(a.store);
    a.store.putVisit = (j) => (seen.push(j.products.length), put(j));
    a.string.readPages = async (store, urls, enough) => {
      await read(store, urls.slice(0, 2), enough);
      throw new Error("browser closed");
    };
    const v = await look({ store: "buck-mason" });
    expect(v).toMatchObject({ stage: "done", note: null });
    expect(v.products).toHaveLength(2);
    expect(seen).toEqual([0, 0, 0, 1, 2, 2]);
    expect(await a.store.getVisit("shelf", "buck-mason")).toBeNull(); // a partial look isn't shared
  });
  it("stops when the site refuses, and is capped", async () => {
    a.string.readPages = async () => {
      throw new SiteRefused("403");
    };
    expect(await look({ store: "bellroy", query: "wallet" })).toMatchObject({ stage: "failed", products: [] });
    for (let i = 0; i < 29; i++) await look({ store: "bellroy", query: "wallet" });
    await expect(s.visitBrand(ME, { store: "bellroy", query: "wallet" })).rejects.toMatchObject({ status: 429 });
  });
});
