import { describe, expect, it } from "vitest";
import { createService } from "../netlify/server/service.ts";
import { createAdapters, loadConfig, sessionBody } from "../packages/adapters/src/index.ts";
import {
  SEED_CATALOG,
  TAXABLE_ITEMS,
  applyRate,
  DEMO_USER_ID,
  quoteTax,
  taxClassOf,
  taxRateForZip,
} from "../packages/core/src/index.ts";

const NYC = taxRateForZip("11201");

describe("sales tax rules", () => {
  it("New York City is 8.875% in every borough", () => {
    for (const zip of ["10001", "10451", "10301", "11201", "11368", "11691"])
      expect(taxRateForZip(zip)).toMatchObject({ rate: 8875, label: "8.875%", known: true });
    expect(taxRateForZip("90210").known).toBe(false);
  });

  it("groceries are exempt; household goods, soda, bottled water and candy are taxed", () => {
    const of = (product_id: string, category: string) => taxClassOf({ product_id, category });
    expect(of("bananas", "produce")).toBe("exempt");
    expect(of("large-eggs", "dairy")).toBe("exempt");
    expect(of("orange-juice", "drinks")).toBe("exempt");
    expect(of("potato-chips", "snacks")).toBe("exempt");
    expect(of("toilet-paper", "household")).toBe("taxable");
    expect(of("cola", "drinks")).toBe("taxable");
    expect(of("spring-water", "drinks")).toBe("taxable");
    expect(of("dark-chocolate-bar", "snacks")).toBe("taxable");
  });

  it("rounds to the nearest cent, half up, in whole cents", () => {
    expect(applyRate(1299, 8875)).toBe(115); // 115.28
    expect(applyRate(400, 8875)).toBe(36); // 35.5 -> 36
    expect(applyRate(0, 8875)).toBe(0);
  });

  it("taxes fees in proportion to the taxable part of the order", () => {
    const lines = [
      { product_id: "toilet-paper", category: "household", qty: 1, unit_price_cents: 1000 },
      { product_id: "bananas", category: "produce", qty: 1, unit_price_cents: 1000 },
    ];
    const t = quoteTax(lines, 200, NYC); // half the order is taxable, so half the $2 fee
    expect(t).toMatchObject({ taxable_items_cents: 1000, items_tax_cents: 89, fees_tax_cents: 9, tax_cents: 98 });
    expect(quoteTax([lines[1]!], 200, NYC).tax_cents).toBe(0);
  });
});

describe("each neighbor pays tax only on their own items", () => {
  it("in the same building cart, one pays tax on toilet paper and the other pays none", async () => {
    const a = await createAdapters(loadConfig({}));
    const s = createService(a, null);
    // The sample resident's cart is all groceries: same price as before, no tax.
    const before = await s.cart(DEMO_USER_ID);
    expect(before.alone).toMatchObject({ tax_cents: 0, total_cents: 3045 });
    expect((await s.matches(DEMO_USER_ID)).best_match).toMatchObject({ you_pay_cents: 2446, you_tax_cents: 0 });

    await s.addItem(DEMO_USER_ID, "toilet-paper", 1);
    const c = await s.cart(DEMO_USER_ID);
    expect(c.lines.find((l) => l.product_id === "toilet-paper")!.taxable).toBe(true);
    expect(c.tax).toMatchObject({ rate: "8.875%", taxable_items_cents: 1299 });
    const m = (await s.matches(DEMO_USER_ID)).best_match!;
    // $12.99 toilet paper -> $1.15, plus tax on its share of the $2 fee ($0.70 of it) -> $0.06
    expect(m.you_tax_cents).toBe(121);
    expect(m.you_pay_cents).toBe(2246 + 1299 + 200 + 121);

    const placed = await s.makeWhole(DEMO_USER_ID, m.pod_id);
    const mine = (await a.store.getShare(placed.pod.pod_id, DEMO_USER_ID))!;
    expect(mine).toMatchObject({ tax_cents: 121, tax_rate: 8875, pay_cents: 3866 });
    expect(placed.share.tax_cents).toBe(121);
    // The neighbors already in that cart keep paying what they agreed to.
    const others = (await a.store.listShares(mine.pod_id)).filter((x) => x.user_id !== DEMO_USER_ID);
    for (const o of others) expect(o.tax_cents ?? 0).toBe(0);
  });

  it("savings still add up, and the ZIP stays on the server", async () => {
    const a = await createAdapters(loadConfig({}));
    const s = createService(a, null);
    await s.addItem(DEMO_USER_ID, "toilet-paper", 1);
    const m = (await s.matches(DEMO_USER_ID)).best_match!;
    for (const x of [await s.cart(DEMO_USER_ID), await s.home(DEMO_USER_ID), await s.matches(DEMO_USER_ID)])
      expect(JSON.stringify(x)).not.toMatch(/11201|"zip"/);
    await s.makeWhole(DEMO_USER_ID, m.pod_id);
    const mine = (await a.store.listLedger(DEMO_USER_ID)).find((e) => e.pod_id === m.pod_id)!;
    expect(mine.saved_cents).toBe(m.saved_cents);
    expect(mine.small_order_skipped_cents + mine.delivery_skipped_cents + mine.offers_cents).toBe(mine.saved_cents);
  });

  it("every taxable item is a real product", () => {
    const ids = new Set(SEED_CATALOG.map((p) => p.product_id));
    for (const id of TAXABLE_ITEMS) expect(ids, id).toContain(id);
  });

  it("a Bilt payment charges exactly what Pod showed, with tax as its own line", async () => {
    const a = await createAdapters(loadConfig({}));
    const s = createService(a, null);
    await s.addItem(DEMO_USER_ID, "toilet-paper", 1);
    const m = (await s.matches(DEMO_USER_ID)).best_match!;
    await s.makeWhole(DEMO_USER_ID, m.pod_id);
    const share = (await a.store.getShare(m.pod_id, DEMO_USER_ID))!;
    const body = sessionBody(share, "shared", "http://localhost:45454/orders/{pod_id}");
    expect(body.lineItems).toContainEqual(expect.objectContaining({ integratorSkuId: "sales-tax", amountCents: 121 }));
    const total = body.lineItems.reduce((n, l) => n + l.amountCents, 0);
    expect(total).toBe(share.pay_cents);
  });

  it("a refund gives the tax back too", async () => {
    const a = await createAdapters(loadConfig({}));
    const s = createService(a, null);
    await s.addItem(DEMO_USER_ID, "toilet-paper", 1);
    const m = (await s.matches(DEMO_USER_ID)).best_match!;
    await s.makeWhole(DEMO_USER_ID, m.pod_id);
    const { runLifecycle } = await import("./lifecycle.ts");
    const { DEMO_BUILDING } = await import("../packages/core/src/index.ts");
    await runLifecycle(
      a,
      { building_hash: DEMO_BUILDING.hash, pod_id: m.pod_id, force: true, drill: "order_fails" },
      async () => {},
    );
    const share = (await a.store.getShare(m.pod_id, DEMO_USER_ID))!;
    expect(share.state).toBe("REFUNDED");
    expect(share.refunded_cents).toBe(share.pay_cents);
    expect(share.refunded_cents).toBe(3866);
  });
});
